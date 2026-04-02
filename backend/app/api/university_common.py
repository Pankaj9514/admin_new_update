from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import models

MEMBERSHIP_ROLES = {"student", "teacher", "principal"}
REACTION_VALUES = {"thumbs_up", "thumbs_down"}
ACTIVITY_STATUS_VALUES = {"not_started", "in_progress", "completed"}
ADMIN_PRINCIPAL_ROLES = {"admin", "principal"}
STUDENT_USER_TYPES = {"student", "candidate"}


def tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


def user_role(current_user: models.User) -> str:
    return str(current_user.user_type or "").strip().lower()


def require_admin_or_principal(current_user: models.User) -> None:
    if user_role(current_user) not in ADMIN_PRINCIPAL_ROLES:
        raise HTTPException(status_code=403, detail="Admin/Principal access is required")


def validate_assigned_teacher(db: Session, tenant_id: int, teacher_id: Optional[int]) -> Optional[models.User]:
    if teacher_id is None:
        return None
    teacher = (
        db.query(models.User)
        .filter(models.User.id == teacher_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not teacher:
        raise HTTPException(status_code=404, detail="Assigned teacher not found")
    teacher_role = str(teacher.user_type or "").strip().lower()
    if teacher_role not in {"teacher", "admin", "principal"}:
        raise HTTPException(
            status_code=400,
            detail="Assigned teacher must have teacher, principal, or admin role",
        )
    return teacher


def is_student_user(user: models.User) -> bool:
    return str(user.user_type or "").strip().lower() in STUDENT_USER_TYPES


def provision_student_assignment_activities(
    db: Session,
    *,
    tenant_id: int,
    cohort_id: int,
    student_id: int,
) -> dict:
    """Ensure student has activity rows for all active course/assessment assignments in cohort."""
    created_course = 0
    created_assessment = 0

    course_assignment_ids = [
        row.id
        for row in db.query(models.UniversityCourseAssignment.id)
        .filter(
            models.UniversityCourseAssignment.tenant_id == tenant_id,
            models.UniversityCourseAssignment.cohort_id == cohort_id,
            models.UniversityCourseAssignment.status == "active",
        )
        .all()
    ]
    if course_assignment_ids:
        existing_course_ids = {
            row.assignment_id
            for row in db.query(models.UniversityStudentCourseActivity.assignment_id)
            .filter(
                models.UniversityStudentCourseActivity.tenant_id == tenant_id,
                models.UniversityStudentCourseActivity.student_id == student_id,
                models.UniversityStudentCourseActivity.assignment_id.in_(course_assignment_ids),
            )
            .all()
        }
        for assignment_id in course_assignment_ids:
            if assignment_id in existing_course_ids:
                continue
            db.add(
                models.UniversityStudentCourseActivity(
                    tenant_id=tenant_id,
                    assignment_id=assignment_id,
                    student_id=student_id,
                    status="not_started",
                    progress_percent=0,
                )
            )
            created_course += 1

    assessment_assignment_ids = [
        row.id
        for row in db.query(models.UniversityAssessmentAssignment.id)
        .filter(
            models.UniversityAssessmentAssignment.tenant_id == tenant_id,
            models.UniversityAssessmentAssignment.cohort_id == cohort_id,
            models.UniversityAssessmentAssignment.status == "active",
        )
        .all()
    ]
    if assessment_assignment_ids:
        existing_assessment_ids = {
            row.assignment_id
            for row in db.query(models.UniversityStudentAssessmentActivity.assignment_id)
            .filter(
                models.UniversityStudentAssessmentActivity.tenant_id == tenant_id,
                models.UniversityStudentAssessmentActivity.student_id == student_id,
                models.UniversityStudentAssessmentActivity.assignment_id.in_(assessment_assignment_ids),
            )
            .all()
        }
        for assignment_id in assessment_assignment_ids:
            if assignment_id in existing_assessment_ids:
                continue
            db.add(
                models.UniversityStudentAssessmentActivity(
                    tenant_id=tenant_id,
                    assignment_id=assignment_id,
                    student_id=student_id,
                    status="not_started",
                    progress_percent=0,
                )
            )
            created_assessment += 1

    return {
        "course_activities_created": created_course,
        "assessment_activities_created": created_assessment,
    }


def parse_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    text = str(value).strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
        return parsed.replace(tzinfo=None) if parsed.tzinfo else parsed
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid datetime format. Use ISO format.") from exc


def log_activity(
    db: Session,
    tenant_id: int,
    actor_user_id: Optional[int],
    event_type: str,
    description: str,
    entity_type: Optional[str] = None,
    entity_id: Optional[int] = None,
    metadata_fields: Optional[dict] = None,
) -> None:
    db.add(
        models.UniversityActivityLog(
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
            event_type=event_type,
            entity_type=entity_type,
            entity_id=entity_id,
            description=description,
            metadata_fields=metadata_fields or None,
        )
    )
