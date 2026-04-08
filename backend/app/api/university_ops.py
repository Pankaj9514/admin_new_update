import csv
import re
from datetime import datetime
from io import StringIO
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.university_common import (
    ACTIVITY_STATUS_VALUES,
    MEMBERSHIP_ROLES,
    REACTION_VALUES,
    is_student_user as _is_student_user,
    log_activity as _log_activity,
    parse_datetime as _parse_datetime,
    provision_student_assignment_activities as _provision_student_assignment_activities,
    require_admin_or_principal as _require_admin_or_principal,
    tenant_id_from_user as _tenant_id_from_user,
    user_role as _user_role,
    validate_assigned_teacher as _validate_assigned_teacher,
)
from app.core.assignment_reminders import (
    DEFAULT_REMINDER_CONFIG,
    REMINDER_LAST_RUN_AT_KEY,
    apply_reminder_config_to_settings,
    reminder_config_from_settings,
    send_pending_assignment_deadline_reminders,
)
from app.core.security import get_current_staff
from app.database import get_db
from app.models import models
from app.schemas.schemas import (
    UniversityAssessmentAssignmentCreate,
    UniversityCohortCreate,
    UniversityCohortMembershipCreate,
    UniversityCohortUpdate,
    UniversityCourseAssignmentCreate,
    UniversityStudentAssessmentActivityUpdate,
    UniversityStudentCourseActivityUpdate,
    UniversityTeacherAssessmentReviewCreate,
    UniversityTeacherReviewCreate,
)

router = APIRouter(
    prefix="/api/university",
    tags=["university"],
    dependencies=[Depends(get_current_staff)],
)

EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
DEFAULT_INSTANCE_NAME = "GrowQR Instance"


def _ensure_instance_config(db: Session, tenant_id: int) -> models.InstanceConfig:
    config = (
        db.query(models.InstanceConfig)
        .filter(models.InstanceConfig.tenant_id == tenant_id)
        .order_by(models.InstanceConfig.id.asc())
        .first()
    )
    if config:
        return config

    config = models.InstanceConfig(
        tenant_id=tenant_id,
        name=DEFAULT_INSTANCE_NAME,
        branding={},
        settings={},
    )
    db.add(config)
    db.commit()
    db.refresh(config)
    return config


@router.get("/cohorts")
def list_cohorts(
    search: Optional[str] = None,
    status: Optional[str] = None,
    department: Optional[str] = None,
    program: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    query = db.query(models.UniversityCohort).filter(models.UniversityCohort.tenant_id == tenant_id)

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            models.UniversityCohort.name.ilike(term)
            | models.UniversityCohort.code.ilike(term)
            | models.UniversityCohort.department.ilike(term)
            | models.UniversityCohort.program.ilike(term)
        )
    if status and status != "all":
        query = query.filter(models.UniversityCohort.status == status.strip().lower())
    if department:
        query = query.filter(models.UniversityCohort.department.ilike(department.strip()))
    if program:
        query = query.filter(models.UniversityCohort.program.ilike(program.strip()))

    return query.order_by(models.UniversityCohort.created_at.desc(), models.UniversityCohort.id.desc()).all()


@router.post("/cohorts")
def create_cohort(
    payload: UniversityCohortCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    _require_admin_or_principal(current_user)
    tenant_id = _tenant_id_from_user(current_user)
    data = payload.dict()

    code = str(data.get("code") or "").strip().upper()
    if not code:
        raise HTTPException(status_code=400, detail="Cohort code is required")
    data["code"] = code
    data["status"] = str(data.get("status") or "active").strip().lower()

    existing = (
        db.query(models.UniversityCohort)
        .filter(
            models.UniversityCohort.tenant_id == tenant_id,
            func.lower(models.UniversityCohort.code) == code.lower(),
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Cohort code already exists in this tenant")

    cohort = models.UniversityCohort(tenant_id=tenant_id, **data)
    db.add(cohort)
    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="cohort_created",
        entity_type="cohort",
        entity_id=None,
        description=f"Cohort created: {cohort.code} - {cohort.name}",
    )
    db.commit()
    db.refresh(cohort)
    return cohort


@router.put("/cohorts/{cohort_id}")
def update_cohort(
    cohort_id: int,
    payload: UniversityCohortUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    _require_admin_or_principal(current_user)
    tenant_id = _tenant_id_from_user(current_user)
    cohort = (
        db.query(models.UniversityCohort)
        .filter(models.UniversityCohort.id == cohort_id, models.UniversityCohort.tenant_id == tenant_id)
        .first()
    )
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    updates = payload.dict(exclude_unset=True)
    if "code" in updates and updates["code"] is not None:
        updates["code"] = str(updates["code"]).strip().upper()
    if "status" in updates and updates["status"] is not None:
        updates["status"] = str(updates["status"]).strip().lower()

    for key, value in updates.items():
        setattr(cohort, key, value)

    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="cohort_updated",
        entity_type="cohort",
        entity_id=cohort.id,
        description=f"Cohort updated: {cohort.code} - {cohort.name}",
    )
    db.commit()
    db.refresh(cohort)
    return cohort


@router.get("/cohorts/{cohort_id}/memberships")
def list_cohort_memberships(
    cohort_id: int,
    role: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    cohort = (
        db.query(models.UniversityCohort)
        .filter(models.UniversityCohort.id == cohort_id, models.UniversityCohort.tenant_id == tenant_id)
        .first()
    )
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    query = (
        db.query(models.UniversityCohortMembership, models.User)
        .join(models.User, models.User.id == models.UniversityCohortMembership.user_id)
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohortMembership.cohort_id == cohort_id,
        )
    )
    if role and role.strip().lower() in MEMBERSHIP_ROLES:
        query = query.filter(models.UniversityCohortMembership.role == role.strip().lower())

    rows = query.order_by(models.UniversityCohortMembership.created_at.desc()).all()
    return [
        {
            "id": membership.id,
            "cohort_id": membership.cohort_id,
            "user_id": membership.user_id,
            "role": membership.role,
            "joined_at": membership.joined_at,
            "user": {
                "id": user.id,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "email": user.email,
                "user_type": user.user_type,
                "status": user.status,
            },
        }
        for membership, user in rows
    ]


@router.post("/cohorts/{cohort_id}/memberships")
def add_cohort_membership(
    cohort_id: int,
    payload: UniversityCohortMembershipCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    _require_admin_or_principal(current_user)
    tenant_id = _tenant_id_from_user(current_user)
    role = str(payload.role or "student").strip().lower()
    if role not in MEMBERSHIP_ROLES:
        raise HTTPException(status_code=400, detail="Invalid role. Use student, teacher, or principal")

    cohort = (
        db.query(models.UniversityCohort)
        .filter(models.UniversityCohort.id == cohort_id, models.UniversityCohort.tenant_id == tenant_id)
        .first()
    )
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    user = (
        db.query(models.User)
        .filter(models.User.id == payload.user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found in this tenant")

    if role == "student" and not _is_student_user(user):
        raise HTTPException(status_code=400, detail="Selected user must have student role for student membership")

    existing = (
        db.query(models.UniversityCohortMembership)
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohortMembership.cohort_id == cohort_id,
            models.UniversityCohortMembership.user_id == payload.user_id,
            models.UniversityCohortMembership.role == role,
        )
        .first()
    )
    if existing:
        provision_summary = {"course_activities_created": 0, "assessment_activities_created": 0}
        if role == "student":
            provision_summary = _provision_student_assignment_activities(
                db=db,
                tenant_id=tenant_id,
                cohort_id=cohort_id,
                student_id=user.id,
            )
            if (
                int(provision_summary.get("course_activities_created", 0) or 0) > 0
                or int(provision_summary.get("assessment_activities_created", 0) or 0) > 0
            ):
                db.commit()
        return {
            "success": True,
            "id": existing.id,
            "message": "Membership already exists",
            **provision_summary,
        }

    membership = models.UniversityCohortMembership(
        tenant_id=tenant_id,
        cohort_id=cohort_id,
        user_id=payload.user_id,
        role=role,
    )
    db.add(membership)
    provision_summary = {"course_activities_created": 0, "assessment_activities_created": 0}
    if role == "student":
        provision_summary = _provision_student_assignment_activities(
            db=db,
            tenant_id=tenant_id,
            cohort_id=cohort_id,
            student_id=user.id,
        )
    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="cohort_membership_added",
        entity_type="cohort",
        entity_id=cohort_id,
        description=f"{role.title()} assigned to cohort {cohort.code}: {user.email}",
        metadata_fields={
            "user_id": user.id,
            "role": role,
            **provision_summary,
        },
    )
    db.commit()
    db.refresh(membership)
    return membership


@router.post("/cohorts/{cohort_id}/memberships/bulk-enroll")
async def bulk_enroll_students_to_cohort(
    cohort_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    _require_admin_or_principal(current_user)
    tenant_id = _tenant_id_from_user(current_user)

    cohort = (
        db.query(models.UniversityCohort)
        .filter(models.UniversityCohort.id == cohort_id, models.UniversityCohort.tenant_id == tenant_id)
        .first()
    )
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    filename = str(file.filename or "").strip()
    if not filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported for bulk enrollment")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded CSV is empty")

    try:
        csv_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            csv_text = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(status_code=400, detail="CSV must be UTF-8 encoded") from exc

    reader = csv.DictReader(StringIO(csv_text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV header row is missing")

    def _normalize_csv_key(value: str | None) -> str:
        return re.sub(r"[^a-z0-9]+", "", str(value or "").strip().lower())

    normalized_headers = {_normalize_csv_key(header) for header in reader.fieldnames}
    has_email_column = "email" in normalized_headers or "studentemail" in normalized_headers
    has_user_id_column = "userid" in normalized_headers
    if not has_email_column and not has_user_id_column:
        provided = ", ".join([str(header).strip() for header in reader.fieldnames if str(header or "").strip()]) or "(none)"
        raise HTTPException(
            status_code=400,
            detail=(
                "CSV must include at least one of these columns: email (or student_email) or user_id. "
                f"Provided columns: {provided}"
            ),
        )

    results = []
    created_count = 0
    duplicate_count = 0
    failed_count = 0
    total_course_activities_created = 0
    total_assessment_activities_created = 0

    for row_index, row in enumerate(reader, start=2):
        normalized_row = {
            _normalize_csv_key(column): str(value or "").strip()
            for column, value in row.items()
            if column is not None
        }
        if not any(value for value in normalized_row.values()):
            # Skip completely blank rows in CSV.
            continue

        email = str(normalized_row.get("email") or normalized_row.get("studentemail") or "").strip().lower()
        raw_user_id = str(normalized_row.get("userid") or "").strip()
        first_name = str(normalized_row.get("firstname") or normalized_row.get("givenname") or "").strip()
        last_name = str(normalized_row.get("lastname") or normalized_row.get("surname") or "").strip()
        full_name = str(normalized_row.get("name") or normalized_row.get("fullname") or "").strip()
        phone = str(normalized_row.get("phone") or normalized_row.get("phonenumber") or "").strip()

        if full_name and not first_name:
            name_parts = [part for part in re.split(r"\s+", full_name) if part]
            if name_parts:
                first_name = name_parts[0]
                if len(name_parts) > 1 and not last_name:
                    last_name = " ".join(name_parts[1:])

        user_id = None
        if raw_user_id:
            try:
                user_id = int(raw_user_id)
            except ValueError:
                failed_count += 1
                results.append(
                    {
                        "row": row_index,
                        "email": email or None,
                        "user_id": None,
                        "status": "failed",
                        "message": "Invalid user_id value",
                    }
                )
                continue

        if user_id is None and not email:
            if has_email_column and has_user_id_column:
                message = "Missing value: provide either email or user_id"
            elif has_email_column:
                message = "Missing required value in email column"
            else:
                message = "Missing required value in user_id column"
            failed_count += 1
            results.append(
                {
                    "row": row_index,
                    "email": None,
                    "user_id": None,
                    "status": "failed",
                    "message": message,
                }
            )
            continue

        if email and not EMAIL_PATTERN.match(email):
            failed_count += 1
            results.append(
                {
                    "row": row_index,
                    "email": email,
                    "user_id": user_id,
                    "status": "failed",
                    "message": "Invalid email format",
                }
            )
            continue

        user_query = db.query(models.User).filter(models.User.tenant_id == tenant_id)
        if user_id is not None:
            user_query = user_query.filter(models.User.id == user_id)
        else:
            user_query = user_query.filter(func.lower(func.coalesce(models.User.email, "")) == email)

        user = user_query.first()
        created_new_user = False
        if not user:
            if user_id is not None:
                failed_count += 1
                results.append(
                    {
                        "row": row_index,
                        "email": email or None,
                        "user_id": user_id,
                        "status": "failed",
                        "message": "User not found in this tenant",
                    }
                )
                continue

            existing_any_tenant = (
                db.query(models.User)
                .filter(func.lower(func.coalesce(models.User.email, "")) == email)
                .first()
            )
            if existing_any_tenant and int(existing_any_tenant.tenant_id or 0) != tenant_id:
                failed_count += 1
                results.append(
                    {
                        "row": row_index,
                        "email": email,
                        "user_id": None,
                        "status": "failed",
                        "message": "Email already exists in another tenant",
                    }
                )
                continue

            fallback_local = re.sub(r"[._-]+", " ", email.split("@")[0]).strip()
            fallback_first_name = (fallback_local.split(" ")[0] if fallback_local else "Student").strip().title()
            fallback_last_name = " ".join(fallback_local.split(" ")[1:]).strip().title() if fallback_local else ""

            user = models.User(
                tenant_id=tenant_id,
                first_name=(first_name or fallback_first_name or "Student"),
                last_name=(last_name or fallback_last_name or None),
                email=email,
                phone=(phone or None),
                user_type="student",
                status="invited",
                metadata_fields={
                    "source": "university_bulk_enrollment_csv",
                    "cohort_id": cohort_id,
                },
            )
            db.add(user)
            db.flush()
            created_new_user = True

        if not _is_student_user(user):
            failed_count += 1
            results.append(
                {
                    "row": row_index,
                    "email": user.email,
                    "user_id": user.id,
                    "status": "failed",
                    "message": "User is not a student",
                }
            )
            continue

        existing = (
            db.query(models.UniversityCohortMembership)
            .filter(
                models.UniversityCohortMembership.tenant_id == tenant_id,
                models.UniversityCohortMembership.cohort_id == cohort_id,
                models.UniversityCohortMembership.user_id == user.id,
                models.UniversityCohortMembership.role == "student",
            )
            .first()
        )
        if existing:
            provision_summary = _provision_student_assignment_activities(
                db=db,
                tenant_id=tenant_id,
                cohort_id=cohort_id,
                student_id=user.id,
            )
            total_course_activities_created += int(provision_summary.get("course_activities_created", 0) or 0)
            total_assessment_activities_created += int(provision_summary.get("assessment_activities_created", 0) or 0)
            duplicate_count += 1
            results.append(
                {
                    "row": row_index,
                    "email": user.email,
                    "user_id": user.id,
                    "status": "duplicate",
                    "membership_id": existing.id,
                    "message": "Student is already enrolled in this cohort",
                    **provision_summary,
                }
            )
            continue

        membership = models.UniversityCohortMembership(
            tenant_id=tenant_id,
            cohort_id=cohort_id,
            user_id=user.id,
            role="student",
        )
        db.add(membership)
        db.flush()

        provision_summary = _provision_student_assignment_activities(
            db=db,
            tenant_id=tenant_id,
            cohort_id=cohort_id,
            student_id=user.id,
        )
        total_course_activities_created += int(provision_summary.get("course_activities_created", 0) or 0)
        total_assessment_activities_created += int(provision_summary.get("assessment_activities_created", 0) or 0)

        created_count += 1
        results.append(
            {
                "row": row_index,
                "email": user.email,
                "user_id": user.id,
                "status": "created",
                "membership_id": membership.id,
                "message": (
                    "Student account created and enrolled successfully"
                    if created_new_user
                    else "Student enrolled successfully"
                ),
                **provision_summary,
            }
        )

    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="cohort_bulk_enrollment",
        entity_type="cohort",
        entity_id=cohort.id,
        description=f"Bulk enrollment processed for cohort {cohort.code}: {created_count} created, {duplicate_count} duplicates, {failed_count} failed",
        metadata_fields={
            "total_rows": len(results),
            "created": created_count,
            "duplicates": duplicate_count,
            "failed": failed_count,
            "course_activities_created": total_course_activities_created,
            "assessment_activities_created": total_assessment_activities_created,
            "filename": filename or None,
        },
    )

    db.commit()

    return {
        "success": True,
        "summary": {
            "total_rows": len(results),
            "created": created_count,
            "duplicates": duplicate_count,
            "failed": failed_count,
            "course_activities_created": total_course_activities_created,
            "assessment_activities_created": total_assessment_activities_created,
        },
        "results": results,
    }


@router.get("/assignments")
def list_assignments(
    cohort_id: Optional[int] = None,
    course_id: Optional[int] = None,
    teacher_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    query = (
        db.query(models.UniversityCourseAssignment, models.UniversityCohort, models.Course, models.User)
        .join(models.UniversityCohort, models.UniversityCohort.id == models.UniversityCourseAssignment.cohort_id)
        .join(models.Course, models.Course.id == models.UniversityCourseAssignment.course_id)
        .outerjoin(models.User, models.User.id == models.UniversityCourseAssignment.assigned_teacher_id)
        .filter(models.UniversityCourseAssignment.tenant_id == tenant_id)
    )
    if cohort_id:
        query = query.filter(models.UniversityCourseAssignment.cohort_id == cohort_id)
    if course_id:
        query = query.filter(models.UniversityCourseAssignment.course_id == course_id)
    if teacher_id:
        query = query.filter(models.UniversityCourseAssignment.assigned_teacher_id == teacher_id)

    rows = query.order_by(models.UniversityCourseAssignment.assigned_at.desc()).all()
    return [
        {
            "id": assignment.id,
            "cohort_id": assignment.cohort_id,
            "course_id": assignment.course_id,
            "assigned_teacher_id": assignment.assigned_teacher_id,
            "due_at": assignment.due_at,
            "mandatory": assignment.mandatory,
            "status": assignment.status,
            "assigned_at": assignment.assigned_at,
            "metadata_fields": assignment.metadata_fields or {},
            "cohort": {
                "id": cohort.id,
                "code": cohort.code,
                "name": cohort.name,
                "department": cohort.department,
                "program": cohort.program,
                "semester": cohort.semester,
                "batch": cohort.batch,
                "section": cohort.section,
            },
            "course": {
                "id": course.id,
                "title": course.title,
                "status": course.status,
                "version": course.version,
            },
            "teacher": (
                {
                    "id": teacher.id,
                    "first_name": teacher.first_name,
                    "last_name": teacher.last_name,
                    "email": teacher.email,
                }
                if teacher
                else None
            ),
        }
        for assignment, cohort, course, teacher in rows
    ]


@router.post("/assignments")
def create_assignment(
    payload: UniversityCourseAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    _require_admin_or_principal(current_user)
    tenant_id = _tenant_id_from_user(current_user)

    cohort = (
        db.query(models.UniversityCohort)
        .filter(models.UniversityCohort.id == payload.cohort_id, models.UniversityCohort.tenant_id == tenant_id)
        .first()
    )
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    course = (
        db.query(models.Course)
        .filter(models.Course.id == payload.course_id, models.Course.tenant_id == tenant_id)
        .first()
    )
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    teacher_id = payload.assigned_teacher_id
    _validate_assigned_teacher(db=db, tenant_id=tenant_id, teacher_id=teacher_id)

    assignment = models.UniversityCourseAssignment(
        tenant_id=tenant_id,
        cohort_id=payload.cohort_id,
        course_id=payload.course_id,
        assigned_by_user_id=int(current_user.id),
        assigned_teacher_id=teacher_id,
        due_at=_parse_datetime(payload.due_at),
        mandatory=bool(payload.mandatory if payload.mandatory is not None else True),
        metadata_fields=payload.metadata_fields or None,
    )
    db.add(assignment)
    db.flush()

    student_memberships = (
        db.query(models.UniversityCohortMembership)
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohortMembership.cohort_id == payload.cohort_id,
            models.UniversityCohortMembership.role == "student",
        )
        .all()
    )
    for membership in student_memberships:
        db.add(
            models.UniversityStudentCourseActivity(
                tenant_id=tenant_id,
                assignment_id=assignment.id,
                student_id=membership.user_id,
                status="not_started",
                progress_percent=0,
            )
        )
    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="course_assigned",
        entity_type="assignment",
        entity_id=assignment.id,
        description=f"Course '{course.title}' assigned to cohort {cohort.code}",
        metadata_fields={"cohort_id": cohort.id, "course_id": course.id},
    )
    db.commit()
    db.refresh(assignment)
    return assignment


@router.get("/assignments/{assignment_id}/activity")
def list_assignment_activity(
    assignment_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    assignment = (
        db.query(models.UniversityCourseAssignment)
        .filter(models.UniversityCourseAssignment.id == assignment_id, models.UniversityCourseAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")

    rows = (
        db.query(models.UniversityStudentCourseActivity, models.User)
        .join(models.User, models.User.id == models.UniversityStudentCourseActivity.student_id)
        .filter(
            models.UniversityStudentCourseActivity.tenant_id == tenant_id,
            models.UniversityStudentCourseActivity.assignment_id == assignment_id,
        )
        .order_by(models.UniversityStudentCourseActivity.updated_at.desc())
        .all()
    )
    return [
        {
            "id": activity.id,
            "student_id": activity.student_id,
            "status": activity.status,
            "progress_percent": activity.progress_percent,
            "started_at": activity.started_at,
            "completed_at": activity.completed_at,
            "last_activity_at": activity.last_activity_at,
            "metadata_fields": activity.metadata_fields or {},
            "student": {
                "id": user.id,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "email": user.email,
            },
        }
        for activity, user in rows
    ]


@router.post("/assignments/{assignment_id}/activity")
def upsert_assignment_activity(
    assignment_id: int,
    payload: UniversityStudentCourseActivityUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    assignment = (
        db.query(models.UniversityCourseAssignment)
        .filter(models.UniversityCourseAssignment.id == assignment_id, models.UniversityCourseAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")

    student = (
        db.query(models.User)
        .filter(models.User.id == payload.student_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    activity = (
        db.query(models.UniversityStudentCourseActivity)
        .filter(
            models.UniversityStudentCourseActivity.tenant_id == tenant_id,
            models.UniversityStudentCourseActivity.assignment_id == assignment_id,
            models.UniversityStudentCourseActivity.student_id == payload.student_id,
        )
        .first()
    )
    if not activity:
        activity = models.UniversityStudentCourseActivity(
            tenant_id=tenant_id,
            assignment_id=assignment_id,
            student_id=payload.student_id,
            status="not_started",
            progress_percent=0,
        )
        db.add(activity)

    if payload.status is not None:
        normalized_status = str(payload.status).strip().lower()
        if normalized_status not in ACTIVITY_STATUS_VALUES:
            raise HTTPException(status_code=400, detail="Invalid status")
        activity.status = normalized_status

    if payload.progress_percent is not None:
        activity.progress_percent = max(0, min(100, int(payload.progress_percent)))
    if payload.metadata_fields is not None:
        activity.metadata_fields = payload.metadata_fields

    now = datetime.utcnow()
    activity.last_activity_at = now
    if activity.status == "in_progress" and activity.started_at is None:
        activity.started_at = now
    if activity.status == "completed":
        activity.completed_at = now
        activity.progress_percent = max(activity.progress_percent, 100)

    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="student_progress_updated",
        entity_type="assignment",
        entity_id=assignment_id,
        description=f"Progress updated for {student.email}: {activity.status} ({activity.progress_percent}%)",
        metadata_fields={"student_id": student.id, "status": activity.status, "progress_percent": activity.progress_percent},
    )
    db.commit()
    db.refresh(activity)
    return activity


@router.get("/assignments/{assignment_id}/reviews")
def list_assignment_reviews(
    assignment_id: int,
    student_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    assignment = (
        db.query(models.UniversityCourseAssignment)
        .filter(models.UniversityCourseAssignment.id == assignment_id, models.UniversityCourseAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")

    reviews = (
        db.query(models.UniversityTeacherReview)
        .filter(
            models.UniversityTeacherReview.tenant_id == tenant_id,
            models.UniversityTeacherReview.assignment_id == assignment_id,
            *( [models.UniversityTeacherReview.student_id == student_id] if student_id else [] ),
        )
        .order_by(models.UniversityTeacherReview.updated_at.desc())
        .all()
    )

    teacher_ids = {review.teacher_id for review in reviews}
    student_ids = {review.student_id for review in reviews}
    users = (
        db.query(models.User)
        .filter(models.User.tenant_id == tenant_id, models.User.id.in_(list(teacher_ids | student_ids)))
        .all()
        if reviews
        else []
    )
    user_map = {user.id: user for user in users}

    return [
        {
            "id": review.id,
            "assignment_id": review.assignment_id,
            "student_id": review.student_id,
            "teacher_id": review.teacher_id,
            "reaction": review.reaction,
            "note": review.note,
            "created_at": review.created_at,
            "updated_at": review.updated_at,
            "student": {
                "id": user_map[review.student_id].id,
                "first_name": user_map[review.student_id].first_name,
                "last_name": user_map[review.student_id].last_name,
                "email": user_map[review.student_id].email,
            }
            if review.student_id in user_map
            else None,
            "teacher": {
                "id": user_map[review.teacher_id].id,
                "first_name": user_map[review.teacher_id].first_name,
                "last_name": user_map[review.teacher_id].last_name,
                "email": user_map[review.teacher_id].email,
            }
            if review.teacher_id in user_map
            else None,
        }
        for review in reviews
    ]


@router.post("/assignments/{assignment_id}/reviews")
def upsert_teacher_review(
    assignment_id: int,
    payload: UniversityTeacherReviewCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    role = _user_role(current_user)
    if role not in {"teacher", "admin", "principal"}:
        raise HTTPException(status_code=403, detail="Teacher/Admin/Principal access is required")

    assignment = (
        db.query(models.UniversityCourseAssignment)
        .filter(models.UniversityCourseAssignment.id == assignment_id, models.UniversityCourseAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")

    student = (
        db.query(models.User)
        .filter(models.User.id == payload.student_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    reaction = str(payload.reaction or "thumbs_up").strip().lower()
    if reaction not in REACTION_VALUES:
        raise HTTPException(status_code=400, detail="Invalid reaction. Use thumbs_up or thumbs_down")

    review = (
        db.query(models.UniversityTeacherReview)
        .filter(
            models.UniversityTeacherReview.tenant_id == tenant_id,
            models.UniversityTeacherReview.assignment_id == assignment_id,
            models.UniversityTeacherReview.student_id == payload.student_id,
            models.UniversityTeacherReview.teacher_id == int(current_user.id),
        )
        .first()
    )
    if not review:
        review = models.UniversityTeacherReview(
            tenant_id=tenant_id,
            assignment_id=assignment_id,
            student_id=payload.student_id,
            teacher_id=int(current_user.id),
            reaction=reaction,
            note=(payload.note or "").strip() or None,
        )
        db.add(review)
    else:
        review.reaction = reaction
        review.note = (payload.note or "").strip() or None

    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="teacher_review_updated",
        entity_type="assignment",
        entity_id=assignment_id,
        description=f"Teacher review set for {student.email}: {reaction}",
        metadata_fields={"student_id": student.id, "reaction": reaction},
    )
    db.commit()
    db.refresh(review)
    return review


@router.get("/assessment-assignments")
def list_assessment_assignments(
    cohort_id: Optional[int] = None,
    assessment_id: Optional[int] = None,
    teacher_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    query = (
        db.query(models.UniversityAssessmentAssignment, models.UniversityCohort, models.Assessment, models.User)
        .join(models.UniversityCohort, models.UniversityCohort.id == models.UniversityAssessmentAssignment.cohort_id)
        .join(models.Assessment, models.Assessment.id == models.UniversityAssessmentAssignment.assessment_id)
        .outerjoin(models.User, models.User.id == models.UniversityAssessmentAssignment.assigned_teacher_id)
        .filter(models.UniversityAssessmentAssignment.tenant_id == tenant_id)
    )
    if cohort_id:
        query = query.filter(models.UniversityAssessmentAssignment.cohort_id == cohort_id)
    if assessment_id:
        query = query.filter(models.UniversityAssessmentAssignment.assessment_id == assessment_id)
    if teacher_id:
        query = query.filter(models.UniversityAssessmentAssignment.assigned_teacher_id == teacher_id)

    rows = query.order_by(models.UniversityAssessmentAssignment.assigned_at.desc()).all()
    return [
        {
            "id": assignment.id,
            "cohort_id": assignment.cohort_id,
            "assessment_id": assignment.assessment_id,
            "assigned_teacher_id": assignment.assigned_teacher_id,
            "due_at": assignment.due_at,
            "mandatory": assignment.mandatory,
            "status": assignment.status,
            "assigned_at": assignment.assigned_at,
            "metadata_fields": assignment.metadata_fields or {},
            "cohort": {
                "id": cohort.id,
                "code": cohort.code,
                "name": cohort.name,
                "department": cohort.department,
                "program": cohort.program,
                "semester": cohort.semester,
                "batch": cohort.batch,
                "section": cohort.section,
            },
            "assessment": {
                "id": assessment.id,
                "title": assessment.title,
                "status": assessment.status,
                "version": assessment.version,
            },
            "teacher": (
                {
                    "id": teacher.id,
                    "first_name": teacher.first_name,
                    "last_name": teacher.last_name,
                    "email": teacher.email,
                }
                if teacher
                else None
            ),
        }
        for assignment, cohort, assessment, teacher in rows
    ]


@router.post("/assessment-assignments")
def create_assessment_assignment(
    payload: UniversityAssessmentAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    _require_admin_or_principal(current_user)
    tenant_id = _tenant_id_from_user(current_user)

    cohort = (
        db.query(models.UniversityCohort)
        .filter(models.UniversityCohort.id == payload.cohort_id, models.UniversityCohort.tenant_id == tenant_id)
        .first()
    )
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    assessment = (
        db.query(models.Assessment)
        .filter(models.Assessment.id == payload.assessment_id, models.Assessment.tenant_id == tenant_id)
        .first()
    )
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found")

    teacher_id = payload.assigned_teacher_id
    _validate_assigned_teacher(db=db, tenant_id=tenant_id, teacher_id=teacher_id)

    assignment = models.UniversityAssessmentAssignment(
        tenant_id=tenant_id,
        cohort_id=payload.cohort_id,
        assessment_id=payload.assessment_id,
        assigned_by_user_id=int(current_user.id),
        assigned_teacher_id=teacher_id,
        due_at=_parse_datetime(payload.due_at),
        mandatory=bool(payload.mandatory if payload.mandatory is not None else True),
        metadata_fields=payload.metadata_fields or None,
    )
    db.add(assignment)
    db.flush()

    student_memberships = (
        db.query(models.UniversityCohortMembership)
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohortMembership.cohort_id == payload.cohort_id,
            models.UniversityCohortMembership.role == "student",
        )
        .all()
    )
    for membership in student_memberships:
        db.add(
            models.UniversityStudentAssessmentActivity(
                tenant_id=tenant_id,
                assignment_id=assignment.id,
                student_id=membership.user_id,
                status="not_started",
                progress_percent=0,
            )
        )
    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="assessment_assigned",
        entity_type="assessment_assignment",
        entity_id=assignment.id,
        description=f"Assessment '{assessment.title}' assigned to cohort {cohort.code}",
        metadata_fields={"cohort_id": cohort.id, "assessment_id": assessment.id},
    )
    db.commit()
    db.refresh(assignment)
    return assignment


@router.get("/assessment-assignments/{assignment_id}/activity")
def list_assessment_assignment_activity(
    assignment_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    assignment = (
        db.query(models.UniversityAssessmentAssignment)
        .filter(models.UniversityAssessmentAssignment.id == assignment_id, models.UniversityAssessmentAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assessment assignment not found")

    rows = (
        db.query(models.UniversityStudentAssessmentActivity, models.User)
        .join(models.User, models.User.id == models.UniversityStudentAssessmentActivity.student_id)
        .filter(
            models.UniversityStudentAssessmentActivity.tenant_id == tenant_id,
            models.UniversityStudentAssessmentActivity.assignment_id == assignment_id,
        )
        .order_by(models.UniversityStudentAssessmentActivity.updated_at.desc())
        .all()
    )
    return [
        {
            "id": activity.id,
            "student_id": activity.student_id,
            "status": activity.status,
            "progress_percent": activity.progress_percent,
            "started_at": activity.started_at,
            "completed_at": activity.completed_at,
            "last_activity_at": activity.last_activity_at,
            "metadata_fields": activity.metadata_fields or {},
            "student": {
                "id": user.id,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "email": user.email,
            },
        }
        for activity, user in rows
    ]


@router.post("/assessment-assignments/{assignment_id}/activity")
def upsert_assessment_assignment_activity(
    assignment_id: int,
    payload: UniversityStudentAssessmentActivityUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    assignment = (
        db.query(models.UniversityAssessmentAssignment)
        .filter(models.UniversityAssessmentAssignment.id == assignment_id, models.UniversityAssessmentAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assessment assignment not found")

    student = (
        db.query(models.User)
        .filter(models.User.id == payload.student_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    activity = (
        db.query(models.UniversityStudentAssessmentActivity)
        .filter(
            models.UniversityStudentAssessmentActivity.tenant_id == tenant_id,
            models.UniversityStudentAssessmentActivity.assignment_id == assignment_id,
            models.UniversityStudentAssessmentActivity.student_id == payload.student_id,
        )
        .first()
    )
    if not activity:
        activity = models.UniversityStudentAssessmentActivity(
            tenant_id=tenant_id,
            assignment_id=assignment_id,
            student_id=payload.student_id,
            status="not_started",
            progress_percent=0,
        )
        db.add(activity)

    if payload.status is not None:
        normalized_status = str(payload.status).strip().lower()
        if normalized_status not in ACTIVITY_STATUS_VALUES:
            raise HTTPException(status_code=400, detail="Invalid status")
        activity.status = normalized_status

    if payload.progress_percent is not None:
        activity.progress_percent = max(0, min(100, int(payload.progress_percent)))
    if payload.metadata_fields is not None:
        activity.metadata_fields = payload.metadata_fields

    now = datetime.utcnow()
    activity.last_activity_at = now
    if activity.status == "in_progress" and activity.started_at is None:
        activity.started_at = now
    if activity.status == "completed":
        activity.completed_at = now
        activity.progress_percent = max(activity.progress_percent, 100)

    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="assessment_progress_updated",
        entity_type="assessment_assignment",
        entity_id=assignment_id,
        description=f"Assessment progress updated for {student.email}: {activity.status} ({activity.progress_percent}%)",
        metadata_fields={"student_id": student.id, "status": activity.status, "progress_percent": activity.progress_percent},
    )
    db.commit()
    db.refresh(activity)
    return activity


@router.get("/assessment-assignments/{assignment_id}/reviews")
def list_assessment_assignment_reviews(
    assignment_id: int,
    student_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    assignment = (
        db.query(models.UniversityAssessmentAssignment)
        .filter(models.UniversityAssessmentAssignment.id == assignment_id, models.UniversityAssessmentAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assessment assignment not found")

    reviews = (
        db.query(models.UniversityTeacherAssessmentReview)
        .filter(
            models.UniversityTeacherAssessmentReview.tenant_id == tenant_id,
            models.UniversityTeacherAssessmentReview.assignment_id == assignment_id,
            *([models.UniversityTeacherAssessmentReview.student_id == student_id] if student_id else []),
        )
        .order_by(models.UniversityTeacherAssessmentReview.updated_at.desc())
        .all()
    )

    teacher_ids = {review.teacher_id for review in reviews}
    student_ids = {review.student_id for review in reviews}
    users = (
        db.query(models.User)
        .filter(models.User.tenant_id == tenant_id, models.User.id.in_(list(teacher_ids | student_ids)))
        .all()
        if reviews
        else []
    )
    user_map = {user.id: user for user in users}

    return [
        {
            "id": review.id,
            "assignment_id": review.assignment_id,
            "student_id": review.student_id,
            "teacher_id": review.teacher_id,
            "reaction": review.reaction,
            "note": review.note,
            "created_at": review.created_at,
            "updated_at": review.updated_at,
            "student": {
                "id": user_map[review.student_id].id,
                "first_name": user_map[review.student_id].first_name,
                "last_name": user_map[review.student_id].last_name,
                "email": user_map[review.student_id].email,
            }
            if review.student_id in user_map
            else None,
            "teacher": {
                "id": user_map[review.teacher_id].id,
                "first_name": user_map[review.teacher_id].first_name,
                "last_name": user_map[review.teacher_id].last_name,
                "email": user_map[review.teacher_id].email,
            }
            if review.teacher_id in user_map
            else None,
        }
        for review in reviews
    ]


@router.post("/assessment-assignments/{assignment_id}/reviews")
def upsert_assessment_teacher_review(
    assignment_id: int,
    payload: UniversityTeacherAssessmentReviewCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    role = _user_role(current_user)
    if role not in {"teacher", "admin", "principal"}:
        raise HTTPException(status_code=403, detail="Teacher/Admin/Principal access is required")

    assignment = (
        db.query(models.UniversityAssessmentAssignment)
        .filter(models.UniversityAssessmentAssignment.id == assignment_id, models.UniversityAssessmentAssignment.tenant_id == tenant_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Assessment assignment not found")

    student = (
        db.query(models.User)
        .filter(models.User.id == payload.student_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    reaction = str(payload.reaction or "thumbs_up").strip().lower()
    if reaction not in REACTION_VALUES:
        raise HTTPException(status_code=400, detail="Invalid reaction. Use thumbs_up or thumbs_down")

    review = (
        db.query(models.UniversityTeacherAssessmentReview)
        .filter(
            models.UniversityTeacherAssessmentReview.tenant_id == tenant_id,
            models.UniversityTeacherAssessmentReview.assignment_id == assignment_id,
            models.UniversityTeacherAssessmentReview.student_id == payload.student_id,
            models.UniversityTeacherAssessmentReview.teacher_id == int(current_user.id),
        )
        .first()
    )
    if not review:
        review = models.UniversityTeacherAssessmentReview(
            tenant_id=tenant_id,
            assignment_id=assignment_id,
            student_id=payload.student_id,
            teacher_id=int(current_user.id),
            reaction=reaction,
            note=(payload.note or "").strip() or None,
        )
        db.add(review)
    else:
        review.reaction = reaction
        review.note = (payload.note or "").strip() or None

    _log_activity(
        db=db,
        tenant_id=tenant_id,
        actor_user_id=int(current_user.id),
        event_type="assessment_review_updated",
        entity_type="assessment_assignment",
        entity_id=assignment_id,
        description=f"Assessment review set for {student.email}: {reaction}",
        metadata_fields={"student_id": student.id, "reaction": reaction},
    )
    db.commit()
    db.refresh(review)
    return review


@router.get("/reports/overview")
def get_university_overview(
    cohort_id: Optional[int] = None,
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)

    course_assignments_query = db.query(models.UniversityCourseAssignment).filter(
        models.UniversityCourseAssignment.tenant_id == tenant_id
    )
    assessment_assignments_query = db.query(models.UniversityAssessmentAssignment).filter(
        models.UniversityAssessmentAssignment.tenant_id == tenant_id
    )
    if cohort_id:
        course_assignments_query = course_assignments_query.filter(models.UniversityCourseAssignment.cohort_id == cohort_id)
        assessment_assignments_query = assessment_assignments_query.filter(models.UniversityAssessmentAssignment.cohort_id == cohort_id)

    course_assignment_ids = [row.id for row in course_assignments_query.all()]
    assessment_assignment_ids = [row.id for row in assessment_assignments_query.all()]

    course_activities_query = db.query(models.UniversityStudentCourseActivity).filter(
        models.UniversityStudentCourseActivity.tenant_id == tenant_id
    )
    assessment_activities_query = db.query(models.UniversityStudentAssessmentActivity).filter(
        models.UniversityStudentAssessmentActivity.tenant_id == tenant_id
    )
    course_reviews_query = db.query(models.UniversityTeacherReview).filter(models.UniversityTeacherReview.tenant_id == tenant_id)
    assessment_reviews_query = db.query(models.UniversityTeacherAssessmentReview).filter(
        models.UniversityTeacherAssessmentReview.tenant_id == tenant_id
    )
    if course_assignment_ids:
        course_activities_query = course_activities_query.filter(models.UniversityStudentCourseActivity.assignment_id.in_(course_assignment_ids))
        course_reviews_query = course_reviews_query.filter(models.UniversityTeacherReview.assignment_id.in_(course_assignment_ids))
    else:
        course_activities_query = course_activities_query.filter(models.UniversityStudentCourseActivity.id == -1)
        course_reviews_query = course_reviews_query.filter(models.UniversityTeacherReview.id == -1)

    if assessment_assignment_ids:
        assessment_activities_query = assessment_activities_query.filter(
            models.UniversityStudentAssessmentActivity.assignment_id.in_(assessment_assignment_ids)
        )
        assessment_reviews_query = assessment_reviews_query.filter(
            models.UniversityTeacherAssessmentReview.assignment_id.in_(assessment_assignment_ids)
        )
    else:
        assessment_activities_query = assessment_activities_query.filter(models.UniversityStudentAssessmentActivity.id == -1)
        assessment_reviews_query = assessment_reviews_query.filter(models.UniversityTeacherAssessmentReview.id == -1)

    cohorts_count = (
        db.query(func.count(models.UniversityCohort.id))
        .filter(models.UniversityCohort.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    assignments_count = len(course_assignment_ids)
    assessment_assignments_count = len(assessment_assignment_ids)
    students_count = (
        db.query(func.count(func.distinct(models.UniversityCohortMembership.user_id)))
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohortMembership.role == "student",
        )
        .scalar()
        or 0
    )
    teachers_count = (
        db.query(func.count(func.distinct(models.UniversityCohortMembership.user_id)))
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohortMembership.role == "teacher",
        )
        .scalar()
        or 0
    )

    status_counts = {
        "not_started": int(course_activities_query.filter(models.UniversityStudentCourseActivity.status == "not_started").count())
        + int(assessment_activities_query.filter(models.UniversityStudentAssessmentActivity.status == "not_started").count()),
        "in_progress": int(course_activities_query.filter(models.UniversityStudentCourseActivity.status == "in_progress").count())
        + int(assessment_activities_query.filter(models.UniversityStudentAssessmentActivity.status == "in_progress").count()),
        "completed": int(course_activities_query.filter(models.UniversityStudentCourseActivity.status == "completed").count())
        + int(assessment_activities_query.filter(models.UniversityStudentAssessmentActivity.status == "completed").count()),
    }
    reaction_counts = {
        "thumbs_up": int(course_reviews_query.filter(models.UniversityTeacherReview.reaction == "thumbs_up").count())
        + int(assessment_reviews_query.filter(models.UniversityTeacherAssessmentReview.reaction == "thumbs_up").count()),
        "thumbs_down": int(course_reviews_query.filter(models.UniversityTeacherReview.reaction == "thumbs_down").count())
        + int(assessment_reviews_query.filter(models.UniversityTeacherAssessmentReview.reaction == "thumbs_down").count()),
    }

    recent_activity = (
        db.query(models.UniversityActivityLog)
        .filter(models.UniversityActivityLog.tenant_id == tenant_id)
        .order_by(models.UniversityActivityLog.created_at.desc())
        .limit(limit)
        .all()
    )

    return {
        "summary": {
            "cohorts": int(cohorts_count),
            "assignments": int(assignments_count),
            "assessment_assignments": int(assessment_assignments_count),
            "total_assignments": int(assignments_count + assessment_assignments_count),
            "students": int(students_count),
            "teachers": int(teachers_count),
        },
        "progress": status_counts,
        "reviews": reaction_counts,
        "recent_activity": [
            {
                "id": activity.id,
                "event_type": activity.event_type,
                "entity_type": activity.entity_type,
                "entity_id": activity.entity_id,
                "description": activity.description,
                "created_at": activity.created_at,
                "metadata_fields": activity.metadata_fields or {},
            }
            for activity in recent_activity
        ],
    }


@router.get("/reminders/config")
def get_reminder_config(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    config = _ensure_instance_config(db, tenant_id)
    reminder_config = reminder_config_from_settings(config.settings)
    return {
        "enabled": bool(reminder_config["enabled"]),
        "interval_minutes": int(reminder_config["interval_minutes"]),
        "due_soon_window_hours": int(reminder_config["due_soon_window_hours"]),
        "last_run_at": reminder_config.get("last_run_at"),
    }


@router.put("/reminders/config")
def update_reminder_config(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    config = _ensure_instance_config(db, tenant_id)

    current = reminder_config_from_settings(config.settings)
    merged_payload = {
        "enabled": payload.get("enabled", current["enabled"]),
        "interval_minutes": payload.get("interval_minutes", current["interval_minutes"]),
        "due_soon_window_hours": payload.get("due_soon_window_hours", current["due_soon_window_hours"]),
        "last_run_at": current.get("last_run_at"),
    }

    config.settings = apply_reminder_config_to_settings(config.settings, merged_payload)
    db.add(config)
    db.commit()
    db.refresh(config)

    reminder_config = reminder_config_from_settings(config.settings)
    return {
        "success": True,
        "enabled": bool(reminder_config["enabled"]),
        "interval_minutes": int(reminder_config["interval_minutes"]),
        "due_soon_window_hours": int(reminder_config["due_soon_window_hours"]),
        "last_run_at": reminder_config.get("last_run_at"),
    }


@router.post("/reminders/pending")
def send_pending_deadline_reminders(
    due_soon_window_hours: int | None = Query(None, ge=1, le=168),
    dry_run: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_staff),
):
    tenant_id = _tenant_id_from_user(current_user)
    config = _ensure_instance_config(db, tenant_id)
    reminder_config = reminder_config_from_settings(config.settings)
    effective_window_hours = int(due_soon_window_hours or reminder_config.get("due_soon_window_hours") or DEFAULT_REMINDER_CONFIG["due_soon_window_hours"])
    summary = send_pending_assignment_deadline_reminders(
        db,
        tenant_id=tenant_id,
        due_soon_window_hours=effective_window_hours,
        dry_run=dry_run,
        actor_user_id=int(current_user.id),
        commit=False,
    )
    if not dry_run:
        current_settings = dict(config.settings or {})
        current_settings[REMINDER_LAST_RUN_AT_KEY] = datetime.utcnow().isoformat()
        config.settings = current_settings
        db.add(config)
        db.commit()
    return summary
