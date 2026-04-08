from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
import uuid
import os
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from fastapi_cache import FastAPICache
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.clerk import clerk_is_configured, send_clerk_invitation
from app.core.mail import send_email
from app.core.security import enforce_password_policy, get_current_admin, hash_password
from app.database import get_db
from app.models import models
from app.schemas.schemas import BatchDeleteSchema, BatchUpdateSchema, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/api", tags=["users"], dependencies=[Depends(get_current_admin)])


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


CANDIDATE_STATUS_VALUES = {"invited", "activated", "in_progress", "active", "expired"}
LEGACY_CANDIDATE_STATUS_MAP = {
    "pending": "in_progress",
    "inactive": "expired",
}
ADMIN_USER_TYPE = "admin"
STUDENT_USER_TYPE = "student"
LEGACY_STUDENT_USER_TYPE = "candidate"
DEFAULT_USER_TYPE = STUDENT_USER_TYPE
ALLOWED_PROFILE_PHOTO_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
MAX_PROFILE_PHOTO_SIZE_BYTES = 5 * 1024 * 1024


def _public_metadata(raw_metadata: Any) -> Dict[str, Any]:
    payload = dict(raw_metadata or {})
    if not settings.EXPOSE_MAGIC_LINK_TOKEN:
        payload.pop("magic_token", None)
    return payload


def _has_internal_email_service() -> bool:
    if bool(settings.RESEND_API_KEY):
        return True
    return bool(
        settings.SMTP_HOST
        and settings.SMTP_PORT
        and settings.SMTP_USER
        and settings.SMTP_PASSWORD
    )


def _normalize_user_type(raw_value: Any) -> str:
    normalized = str(raw_value or DEFAULT_USER_TYPE).strip().lower() or DEFAULT_USER_TYPE
    if normalized == LEGACY_STUDENT_USER_TYPE:
        return STUDENT_USER_TYPE
    return normalized


def _is_student_user_type(raw_value: Any) -> bool:
    normalized = str(raw_value or "").strip().lower()
    return normalized in {STUDENT_USER_TYPE, LEGACY_STUDENT_USER_TYPE}


def _public_user_type(raw_value: Any) -> str:
    normalized = _normalize_user_type(raw_value)
    return STUDENT_USER_TYPE if _is_student_user_type(normalized) else normalized


def _count_admins(db: Session, tenant_id: int, exclude_user_ids: set[int] | None = None) -> int:
    query = db.query(models.User).filter(
        models.User.tenant_id == tenant_id,
        models.User.user_type.ilike(ADMIN_USER_TYPE),
    )
    if exclude_user_ids:
        query = query.filter(~models.User.id.in_(exclude_user_ids))
    return int(query.count() or 0)


def _enforce_single_admin_assignment(db: Session, tenant_id: int, target_user_id: int | None = None) -> None:
    query = db.query(models.User).filter(
        models.User.tenant_id == tenant_id,
        models.User.user_type.ilike(ADMIN_USER_TYPE),
    )
    if target_user_id is not None:
        query = query.filter(models.User.id != target_user_id)
    if query.first():
        raise HTTPException(
            status_code=400,
            detail="Each instance can have exactly one admin user. Demote the existing admin first.",
        )


def _enforce_admin_will_remain(
    db: Session,
    tenant_id: int,
    removing_admin_ids: set[int],
) -> None:
    if not removing_admin_ids:
        return
    remaining_admins = _count_admins(db, tenant_id, exclude_user_ids=removing_admin_ids)
    if remaining_admins <= 0:
        raise HTTPException(
            status_code=400,
            detail="Each instance must retain one admin user. Assign another admin before this action.",
        )


def _parse_iso_datetime(raw_value: Any) -> datetime | None:
    if not raw_value:
        return None
    try:
        text = str(raw_value).strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        parsed = datetime.fromisoformat(text)
        return parsed.replace(tzinfo=None) if parsed.tzinfo else parsed
    except Exception:
        return None


def _canonical_candidate_status(raw_status: str | None) -> str | None:
    if raw_status is None:
        return None
    normalized = str(raw_status).strip().lower()
    if not normalized:
        return None
    if normalized in CANDIDATE_STATUS_VALUES:
        return normalized
    if normalized in LEGACY_CANDIDATE_STATUS_MAP:
        return LEGACY_CANDIDATE_STATUS_MAP[normalized]
    return None


def _derive_candidate_status(user: models.User, now: datetime) -> str:
    metadata = dict(user.metadata_fields or {})
    onboarding = dict(user.onboarding or {})
    raw_status = str(user.status or "").strip().lower()
    status = _canonical_candidate_status(raw_status) or raw_status

    onboarding_completed = bool(onboarding.get("onboarding_completed"))
    onboarding_step_raw = onboarding.get("onboarding_step")
    try:
        onboarding_step = int(onboarding_step_raw) if onboarding_step_raw is not None else 0
    except (TypeError, ValueError):
        onboarding_step = 0

    clicked_at = (
        _parse_iso_datetime(metadata.get("magic_link_clicked_at"))
        or _parse_iso_datetime(metadata.get("activated_at"))
    )
    invited_at = _parse_iso_datetime(metadata.get("invited_at"))
    explicit_expires_at = _parse_iso_datetime(metadata.get("magic_link_expires_at"))
    expires_at = explicit_expires_at or (invited_at + timedelta(days=7) if invited_at else None)

    # Completion always wins.
    if onboarding_completed or status == "active":
        return "active"

    # If onboarding has begun but not completed, this is "In Progress".
    if onboarding_step > 0:
        return "in_progress"

    # Link clicked but onboarding not started yet -> "Activated".
    if clicked_at:
        return "activated"

    # Invite expired before click.
    if expires_at and now >= expires_at:
        return "expired"

    # Fall back to explicit status if already canonical.
    if status in CANDIDATE_STATUS_VALUES:
        return status

    return "invited"


def _normalized_user_status(user: models.User, now: datetime) -> str:
    if not _is_student_user_type(user.user_type):
        return str(user.status or "active").strip().lower() or "active"
    return _derive_candidate_status(user, now)


@router.get("/users")
def list_users(
    page: int = 1,
    page_size: int = 10,
    search: Optional[str] = None,
    status: Optional[str] = None,
    date_filter: Optional[str] = None,
    user_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    normalized_status = _canonical_candidate_status(status) if status else None

    query = db.query(models.User).filter(models.User.tenant_id == tenant_id)
    if search:
        query = query.filter(
            (models.User.first_name.ilike(f"%{search}%"))
            | (models.User.email.ilike(f"%{search}%"))
        )
    if user_type:
        normalized_user_type = _normalize_user_type(user_type)
        if normalized_user_type == STUDENT_USER_TYPE:
            query = query.filter(
                func.lower(func.coalesce(models.User.user_type, "")).in_(
                    (STUDENT_USER_TYPE, LEGACY_STUDENT_USER_TYPE)
                )
            )
        else:
            query = query.filter(func.lower(func.coalesce(models.User.user_type, "")) == normalized_user_type)
    if date_filter:
        now = datetime.utcnow()
        if date_filter == "today":
            start = datetime(now.year, now.month, now.day)
            query = query.filter(models.User.created_at >= start)
        elif date_filter == "week":
            query = query.filter(models.User.created_at >= now - timedelta(days=7))
        elif date_filter == "month":
            query = query.filter(models.User.created_at >= now - timedelta(days=30))
        elif date_filter == "year":
            query = query.filter(models.User.created_at >= now - timedelta(days=365))

    # BRD-aligned lifecycle statuses are partially metadata/onboarding derived.
    # For status-filtered requests, materialize first and filter after normalization.
    if normalized_status:
        users = query.order_by(models.User.id.desc()).all()
    else:
        users = (
            query.order_by(models.User.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )

    mapped_users = []
    normalized_rows_updated = False
    now = datetime.utcnow()
    for user in users:
        normalized_user_status = _normalized_user_status(user, now)
        if _is_student_user_type(user.user_type) and (user.status or "").strip().lower() != normalized_user_status:
            user.status = normalized_user_status
            normalized_rows_updated = True

        if normalized_status and normalized_user_status != normalized_status:
            continue

        user_dict = {
            column.name: getattr(user, column.name)
            for column in user.__table__.columns
            if column.name not in {"password_hash", "tenant_id"}
        }
        user_dict["user_type"] = _public_user_type(user.user_type)
        user_dict["role"] = _public_user_type(user.user_type)
        user_dict["username"] = user.email.split("@")[0] if user.email else "user"
        user_dict["metadata"] = _public_metadata(user.metadata_fields)
        user_dict["status"] = normalized_user_status
        mapped_users.append(user_dict)

    if normalized_rows_updated:
        db.commit()

    if normalized_status:
        total = len(mapped_users)
        start_idx = max((page - 1) * page_size, 0)
        end_idx = start_idx + page_size
        mapped_users = mapped_users[start_idx:end_idx]
    else:
        total = query.count()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": mapped_users,
    }


@router.get("/users/{user_id}", response_model=UserOut)
def get_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    normalized_user_status = _normalized_user_status(user, datetime.utcnow())
    if _is_student_user_type(user.user_type) and (user.status or "").strip().lower() != normalized_user_status:
        user.status = normalized_user_status
        db.commit()

    user_dict = {
        column.name: getattr(user, column.name)
        for column in user.__table__.columns
        if column.name not in {"password_hash", "tenant_id"}
    }
    user_dict["user_type"] = _public_user_type(user.user_type)
    user_dict["role"] = _public_user_type(user.user_type)
    user_dict["username"] = user.email.split("@")[0] if user.email else "user"
    user_dict["metadata"] = _public_metadata(user.metadata_fields)
    user_dict["status"] = normalized_user_status
    return user_dict


@router.post("/users")
def create_user(
    user: UserCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    user_data = user.dict()

    password = user_data.pop("password", None)
    if password:
        enforce_password_policy(str(password))
        user_data["password_hash"] = hash_password(password)

    target_user_type = _normalize_user_type(user_data.get("user_type"))
    user_data["user_type"] = target_user_type

    if target_user_type == ADMIN_USER_TYPE:
        _enforce_single_admin_assignment(db, tenant_id)

    if target_user_type == STUDENT_USER_TYPE:
        canonical_status = _canonical_candidate_status(user_data.get("status"))
        user_data["status"] = canonical_status or "invited"

    normalized_email = str(user_data.get("email") or "").strip().lower()
    if not normalized_email:
        raise HTTPException(status_code=400, detail="Email is required")
    user_data["email"] = normalized_email

    existing = (
        db.query(models.User)
        .filter(
            models.User.tenant_id == tenant_id,
            func.lower(func.coalesce(models.User.email, "")) == normalized_email,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    db_user = models.User(tenant_id=tenant_id, **user_data)
    db.add(db_user)
    db.commit()
    db.refresh(db_user)

    FastAPICache.clear(namespace="fastapi-cache")

    return {
        "success": True,
        "id": db_user.id,
        "email": db_user.email,
        "first_name": db_user.first_name,
        "last_name": db_user.last_name,
        "role": _public_user_type(db_user.user_type),
    }


@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    user: UserUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")

    update_data = user.dict(exclude_none=True)

    if "email" in update_data:
        normalized_email = str(update_data.get("email") or "").strip().lower()
        if not normalized_email:
            raise HTTPException(status_code=400, detail="Email cannot be empty")
        existing = (
            db.query(models.User)
            .filter(
                models.User.tenant_id == tenant_id,
                func.lower(func.coalesce(models.User.email, "")) == normalized_email,
                models.User.id != db_user.id,
            )
            .first()
        )
        if existing:
            raise HTTPException(status_code=400, detail="Email already registered")
        update_data["email"] = normalized_email
    if "password" in update_data:
        password = update_data.pop("password")
        if password:
            enforce_password_policy(str(password))
            update_data["password_hash"] = hash_password(password)

    target_user_type = _normalize_user_type(update_data.get("user_type") or db_user.user_type)
    update_data["user_type"] = target_user_type

    was_admin = _normalize_user_type(db_user.user_type) == ADMIN_USER_TYPE
    is_promoting_to_admin = target_user_type == ADMIN_USER_TYPE
    is_demoting_admin = was_admin and target_user_type != ADMIN_USER_TYPE

    if is_promoting_to_admin:
        _enforce_single_admin_assignment(db, tenant_id, db_user.id)
    if is_demoting_admin:
        _enforce_admin_will_remain(db, tenant_id, {db_user.id})

    if target_user_type == STUDENT_USER_TYPE and "status" in update_data:
        canonical_status = _canonical_candidate_status(update_data.get("status"))
        if canonical_status:
            update_data["status"] = canonical_status

    for key, value in update_data.items():
        setattr(db_user, key, value)

    db.commit()

    FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if db_user:
        if _normalize_user_type(db_user.user_type) == ADMIN_USER_TYPE:
            _enforce_admin_will_remain(db, tenant_id, {db_user.id})
        db.delete(db_user)
        db.commit()
        FastAPICache.clear(namespace="fastapi-cache")
        return {"success": True}
    raise HTTPException(status_code=404, detail="User not found")


@router.post("/users/{user_id}/photo")
async def upload_user_photo(
    user_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")

    extension = Path(file.filename or "").suffix.strip().lower()
    if extension not in ALLOWED_PROFILE_PHOTO_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, JPEG, WEBP, and GIF images are supported.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Profile photo file is empty.")
    if len(content) > MAX_PROFILE_PHOTO_SIZE_BYTES:
        raise HTTPException(status_code=400, detail="Profile photo must be 5MB or smaller.")

    static_root = Path(__file__).resolve().parents[2] / "static"
    profile_dir = static_root / "uploads" / "profiles"
    profile_dir.mkdir(parents=True, exist_ok=True)

    next_file_name = f"user_{user_id}_{uuid.uuid4().hex}{extension}"
    next_file_path = profile_dir / next_file_name
    next_file_path.write_bytes(content)

    previous_photo_url = str(db_user.profile_photo_url or "").strip()
    if "/uploads/profiles/" in previous_photo_url:
        previous_name = previous_photo_url.split("/uploads/profiles/", 1)[1].split("?", 1)[0]
        previous_file_path = profile_dir / os.path.basename(previous_name)
        if previous_file_path.exists():
            try:
                previous_file_path.unlink()
            except Exception:
                pass

    # Persist a backend-static relative path so frontend can resolve it reliably.
    photo_url = f"/static/uploads/profiles/{next_file_name}"
    db_user.profile_photo_url = photo_url
    db.commit()
    FastAPICache.clear(namespace="fastapi-cache")

    return {"success": True, "url": photo_url}


@router.get("/candidates/{candidate_id}")
def get_candidate(
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    user = (
        db.query(models.User)
        .filter(
            models.User.id == candidate_id,
            func.lower(func.coalesce(models.User.user_type, "")).in_(
                (STUDENT_USER_TYPE, LEGACY_STUDENT_USER_TYPE)
            ),
            models.User.tenant_id == tenant_id,
        )
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Candidate not found")

    normalized_user_status = _normalized_user_status(user, datetime.utcnow())
    if (user.status or "").strip().lower() != normalized_user_status:
        user.status = normalized_user_status
        db.commit()

    user_dict = {
        column.name: getattr(user, column.name)
        for column in user.__table__.columns
        if column.name not in {"password_hash", "tenant_id"}
    }
    user_dict["user_type"] = _public_user_type(user.user_type)
    user_dict["role"] = _public_user_type(user.user_type)
    user_dict["username"] = user.email.split("@")[0] if user.email else "user"
    user_dict["metadata"] = _public_metadata(user.metadata_fields)
    user_dict["status"] = normalized_user_status

    resume_payload = dict(user.resume or {}) if isinstance(user.resume, dict) else {}
    latest_resume_upload = (
        db.query(models.ResumeUploadLog)
        .filter(
            models.ResumeUploadLog.tenant_id == tenant_id,
            models.ResumeUploadLog.email == user.email,
            models.ResumeUploadLog.status.in_(["success", "duplicate"]),
        )
        .order_by(models.ResumeUploadLog.created_at.desc(), models.ResumeUploadLog.id.desc())
        .first()
    )
    if not resume_payload and latest_resume_upload:
        resume_payload = {
            "filename": latest_resume_upload.filename,
            "upload_date": latest_resume_upload.created_at.isoformat() if latest_resume_upload.created_at else None,
            "file_size": None,
            "url": None,
        }
    if resume_payload:
        upload_date_value = resume_payload.get("upload_date")
        if isinstance(upload_date_value, datetime):
            resume_payload["upload_date"] = upload_date_value.isoformat()
        elif upload_date_value is not None:
            resume_payload["upload_date"] = str(upload_date_value)
        user_dict["resume"] = resume_payload
    else:
        user_dict["resume"] = None

    cohort_rows = (
        db.query(models.UniversityCohortMembership, models.UniversityCohort)
        .join(models.UniversityCohort, models.UniversityCohort.id == models.UniversityCohortMembership.cohort_id)
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohortMembership.user_id == user.id,
        )
        .order_by(models.UniversityCohortMembership.joined_at.desc(), models.UniversityCohortMembership.id.desc())
        .all()
    )
    cohorts: List[Dict[str, Any]] = [
        {
            "id": cohort.id,
            "code": cohort.code,
            "name": cohort.name,
            "department": cohort.department,
            "program": cohort.program,
            "semester": cohort.semester,
            "batch": cohort.batch,
            "section": cohort.section,
            "role": membership.role,
            "joined_at": membership.joined_at.isoformat() if membership.joined_at else None,
        }
        for membership, cohort in cohort_rows
    ]

    course_rows = (
        db.query(
            models.UniversityStudentCourseActivity,
            models.UniversityCourseAssignment,
            models.Course,
            models.UniversityCohort,
        )
        .join(
            models.UniversityCourseAssignment,
            models.UniversityCourseAssignment.id == models.UniversityStudentCourseActivity.assignment_id,
        )
        .join(models.Course, models.Course.id == models.UniversityCourseAssignment.course_id)
        .join(models.UniversityCohort, models.UniversityCohort.id == models.UniversityCourseAssignment.cohort_id)
        .filter(
            models.UniversityStudentCourseActivity.tenant_id == tenant_id,
            models.UniversityStudentCourseActivity.student_id == user.id,
        )
        .order_by(
            models.UniversityStudentCourseActivity.last_activity_at.desc(),
            models.UniversityStudentCourseActivity.updated_at.desc(),
            models.UniversityStudentCourseActivity.id.desc(),
        )
        .all()
    )
    course_items: List[Dict[str, Any]] = []
    for activity, assignment, course, cohort in course_rows:
        course_items.append(
            {
                "activity_id": activity.id,
                "assignment_id": assignment.id,
                "course_id": course.id,
                "title": course.title,
                "status": activity.status,
                "progress_percent": int(activity.progress_percent or 0),
                "started_at": activity.started_at.isoformat() if activity.started_at else None,
                "completed_at": activity.completed_at.isoformat() if activity.completed_at else None,
                "last_activity_at": activity.last_activity_at.isoformat() if activity.last_activity_at else None,
                "due_at": assignment.due_at.isoformat() if assignment.due_at else None,
                "mandatory": bool(assignment.mandatory),
                "cohort": {
                    "id": cohort.id,
                    "code": cohort.code,
                    "name": cohort.name,
                    "department": cohort.department,
                    "program": cohort.program,
                },
            }
        )

    total_course_assignments = len(course_items)
    completed_course_assignments = sum(1 for item in course_items if item["status"] == "completed")
    in_progress_course_assignments = sum(1 for item in course_items if item["status"] == "in_progress")
    not_started_course_assignments = sum(1 for item in course_items if item["status"] == "not_started")
    average_course_progress = (
        round(sum(int(item["progress_percent"]) for item in course_items) / total_course_assignments, 1)
        if total_course_assignments > 0
        else 0
    )

    assessment_rows = (
        db.query(
            models.UniversityStudentAssessmentActivity,
            models.UniversityAssessmentAssignment,
            models.Assessment,
            models.UniversityCohort,
        )
        .join(
            models.UniversityAssessmentAssignment,
            models.UniversityAssessmentAssignment.id == models.UniversityStudentAssessmentActivity.assignment_id,
        )
        .join(models.Assessment, models.Assessment.id == models.UniversityAssessmentAssignment.assessment_id)
        .join(models.UniversityCohort, models.UniversityCohort.id == models.UniversityAssessmentAssignment.cohort_id)
        .filter(
            models.UniversityStudentAssessmentActivity.tenant_id == tenant_id,
            models.UniversityStudentAssessmentActivity.student_id == user.id,
        )
        .order_by(
            models.UniversityStudentAssessmentActivity.last_activity_at.desc(),
            models.UniversityStudentAssessmentActivity.updated_at.desc(),
            models.UniversityStudentAssessmentActivity.id.desc(),
        )
        .all()
    )
    assessment_items: List[Dict[str, Any]] = []
    for activity, assignment, assessment, cohort in assessment_rows:
        assessment_items.append(
            {
                "activity_id": activity.id,
                "assignment_id": assignment.id,
                "assessment_id": assessment.id,
                "title": assessment.title,
                "status": activity.status,
                "progress_percent": int(activity.progress_percent or 0),
                "started_at": activity.started_at.isoformat() if activity.started_at else None,
                "completed_at": activity.completed_at.isoformat() if activity.completed_at else None,
                "last_activity_at": activity.last_activity_at.isoformat() if activity.last_activity_at else None,
                "due_at": assignment.due_at.isoformat() if assignment.due_at else None,
                "mandatory": bool(assignment.mandatory),
                "cohort": {
                    "id": cohort.id,
                    "code": cohort.code,
                    "name": cohort.name,
                    "department": cohort.department,
                    "program": cohort.program,
                },
            }
        )

    total_assessment_assignments = len(assessment_items)
    completed_assessment_assignments = sum(1 for item in assessment_items if item["status"] == "completed")
    in_progress_assessment_assignments = sum(1 for item in assessment_items if item["status"] == "in_progress")
    not_started_assessment_assignments = sum(1 for item in assessment_items if item["status"] == "not_started")
    average_assessment_progress = (
        round(sum(int(item["progress_percent"]) for item in assessment_items) / total_assessment_assignments, 1)
        if total_assessment_assignments > 0
        else 0
    )

    user_dict["student_academics"] = {
        "cohorts": cohorts,
        "courses": {
            "summary": {
                "total": total_course_assignments,
                "completed": completed_course_assignments,
                "in_progress": in_progress_course_assignments,
                "not_started": not_started_course_assignments,
                "average_progress_percent": average_course_progress,
            },
            "items": course_items,
        },
        "assessments": {
            "summary": {
                "total": total_assessment_assignments,
                "completed": completed_assessment_assignments,
                "in_progress": in_progress_assessment_assignments,
                "not_started": not_started_assessment_assignments,
                "average_progress_percent": average_assessment_progress,
            },
            "items": assessment_items,
        },
    }
    return user_dict


@router.post("/candidates/{candidate_id}/regenerate-qr")
def regenerate_candidate_qr(
    candidate_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    user = (
        db.query(models.User)
        .filter(models.User.id == candidate_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Candidate not found")

    token = str(uuid.uuid4())
    expires_at = datetime.utcnow() + timedelta(days=7)
    magic_token = models.MagicToken(
        token=token,
        email=user.email,
        tenant_id=tenant_id,
        expires_at=expires_at,
    )
    db.add(magic_token)

    metadata = dict(user.metadata_fields or {})
    metadata["magic_token"] = token
    metadata["invited"] = True
    invited_at = datetime.utcnow()
    metadata["invited_at"] = invited_at.isoformat()
    metadata["magic_link_expires_at"] = (invited_at + timedelta(days=7)).isoformat()
    metadata.pop("magic_link_clicked_at", None)
    metadata.pop("activated_at", None)
    metadata.pop("magic_link_expired_at", None)
    user.metadata_fields = metadata
    user.status = "invited"
    db.commit()
    login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
    display_name = (user.first_name or user.email.split("@")[0] if user.email else "User").strip()
    subject = "Your Magic Login Link"
    body = (
        f"Hello {display_name},\n\nUse the link below to log in to your dashboard:\n\n{login_url}\n\n"
        "This link expires in 7 days."
    )
    internal_email_available = _has_internal_email_service()
    if internal_email_available:
        background_tasks.add_task(
            send_email,
            user.email,
            subject,
            body,
            display_name,
            login_url,
            "Access Dashboard",
            tenant_id,
        )
    if clerk_is_configured():
        background_tasks.add_task(
            send_clerk_invitation,
            user.email,
            {"source": "candidate_regenerate_qr", "invited": True, "candidate_id": user.id},
            settings.CLERK_REDIRECT_URL,
            None,
            tenant_id,
            not internal_email_available,
        )
    elif not internal_email_available:
        background_tasks.add_task(
            send_email,
            user.email,
            subject,
            body,
            display_name,
            login_url,
            "Access Dashboard",
            tenant_id,
        )

    response: Dict[str, Any] = {"success": True, "message": "Login link regenerated."}
    if settings.EXPOSE_MAGIC_LINK_TOKEN:
        response["token"] = token
    return response


@router.post("/candidates/{candidate_id}/reset-login")
def reset_candidate_login(
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    user = (
        db.query(models.User)
        .filter(models.User.id == candidate_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Candidate not found")

    if user.metadata_fields:
        metadata = dict(user.metadata_fields)
        metadata.pop("magic_token", None)
        metadata.pop("invited", None)
        user.metadata_fields = metadata

    db.query(models.MagicToken).filter(
        models.MagicToken.email == user.email,
        models.MagicToken.tenant_id == tenant_id,
    ).delete(synchronize_session=False)
    db.commit()

    return {"success": True, "message": "Login access has been reset."}


@router.post("/users/batch-update")
async def batch_update_users(
    batch: BatchUpdateSchema,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    if not batch.ids:
        raise HTTPException(status_code=400, detail="At least one user id is required.")

    data = dict(batch.data or {})
    selected_users = (
        db.query(models.User)
        .filter(models.User.id.in_(batch.ids), models.User.tenant_id == tenant_id)
        .all()
    )
    found_ids = {user.id for user in selected_users}
    missing_ids = [user_id for user_id in batch.ids if user_id not in found_ids]
    if missing_ids:
        raise HTTPException(status_code=404, detail=f"Users not found for ids: {missing_ids}")

    if "status" in data:
        canonical_status = _canonical_candidate_status(data.get("status"))
        if canonical_status:
            data["status"] = canonical_status
    if "user_type" in data:
        target_user_type = _normalize_user_type(data.get("user_type"))
        data["user_type"] = target_user_type
        if target_user_type == ADMIN_USER_TYPE:
            if len(found_ids) != 1:
                raise HTTPException(
                    status_code=400,
                    detail="Exactly one user can be assigned admin in a batch update.",
                )
            target_id = next(iter(found_ids))
            _enforce_single_admin_assignment(db, tenant_id, target_id)
        else:
            selected_admin_ids = {
                user.id for user in selected_users if _normalize_user_type(user.user_type) == ADMIN_USER_TYPE
            }
            _enforce_admin_will_remain(db, tenant_id, selected_admin_ids)

    db.query(models.User).filter(
        models.User.id.in_(batch.ids),
        models.User.tenant_id == tenant_id,
    ).update(data, synchronize_session=False)
    db.commit()
    await FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True, "count": len(batch.ids)}


@router.post("/users/batch-delete")
async def batch_delete_users(
    batch: BatchDeleteSchema,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    if not batch.ids:
        raise HTTPException(status_code=400, detail="At least one user id is required.")

    selected_users = (
        db.query(models.User)
        .filter(models.User.id.in_(batch.ids), models.User.tenant_id == tenant_id)
        .all()
    )
    selected_admin_ids = {
        user.id for user in selected_users if _normalize_user_type(user.user_type) == ADMIN_USER_TYPE
    }
    _enforce_admin_will_remain(db, tenant_id, selected_admin_ids)

    db.query(models.User).filter(
        models.User.id.in_(batch.ids),
        models.User.tenant_id == tenant_id,
    ).delete(synchronize_session=False)
    db.commit()
    await FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True, "count": len(batch.ids)}
