from datetime import datetime, timedelta
from typing import Any, Dict

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.mail import send_email
from app.models import models

PENDING_ACTIVITY_STATUSES = {"not_started", "in_progress"}
REMINDER_DUE_SOON_KEY = "deadline_reminder_due_soon_for"
REMINDER_OVERDUE_LAST_DATE_KEY = "deadline_reminder_overdue_last_date"
REMINDER_ENABLED_KEY = "assignment_reminder_enabled"
REMINDER_INTERVAL_MINUTES_KEY = "assignment_reminder_interval_minutes"
REMINDER_DUE_SOON_WINDOW_HOURS_KEY = "assignment_reminder_due_soon_window_hours"
REMINDER_LAST_RUN_AT_KEY = "assignment_reminder_last_run_at"

DEFAULT_REMINDER_CONFIG = {
    "enabled": False,
    "interval_minutes": 60,
    "due_soon_window_hours": 24,
    "last_run_at": None,
}


def _metadata_dict(raw_metadata: Any) -> Dict[str, Any]:
    if isinstance(raw_metadata, dict):
        return dict(raw_metadata)
    return {}


def _safe_int(value: Any, fallback: int, minimum: int, maximum: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        parsed = fallback
    return max(minimum, min(maximum, parsed))


def _safe_bool(value: Any, fallback: bool) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {"1", "true", "yes", "y", "on", "enabled"}:
            return True
        if normalized in {"0", "false", "no", "n", "off", "disabled"}:
            return False
    return fallback


def _parse_iso_datetime(raw_value: Any) -> datetime | None:
    if raw_value is None:
        return None
    text = str(raw_value).strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
        return parsed.replace(tzinfo=None) if parsed.tzinfo else parsed
    except Exception:
        return None


def reminder_config_from_settings(raw_settings: Any) -> Dict[str, Any]:
    settings_dict = raw_settings if isinstance(raw_settings, dict) else {}
    enabled = _safe_bool(settings_dict.get(REMINDER_ENABLED_KEY), DEFAULT_REMINDER_CONFIG["enabled"])
    interval_minutes = _safe_int(
        settings_dict.get(REMINDER_INTERVAL_MINUTES_KEY),
        DEFAULT_REMINDER_CONFIG["interval_minutes"],
        minimum=15,
        maximum=24 * 60,
    )
    due_soon_window_hours = _safe_int(
        settings_dict.get(REMINDER_DUE_SOON_WINDOW_HOURS_KEY),
        DEFAULT_REMINDER_CONFIG["due_soon_window_hours"],
        minimum=1,
        maximum=7 * 24,
    )
    last_run_at = _parse_iso_datetime(settings_dict.get(REMINDER_LAST_RUN_AT_KEY))
    return {
        "enabled": enabled,
        "interval_minutes": interval_minutes,
        "due_soon_window_hours": due_soon_window_hours,
        "last_run_at": last_run_at.isoformat() if last_run_at else None,
    }


def apply_reminder_config_to_settings(raw_settings: Any, config_payload: Dict[str, Any]) -> Dict[str, Any]:
    settings_dict = dict(raw_settings) if isinstance(raw_settings, dict) else {}
    normalized = reminder_config_from_settings(config_payload)
    settings_dict[REMINDER_ENABLED_KEY] = normalized["enabled"]
    settings_dict[REMINDER_INTERVAL_MINUTES_KEY] = normalized["interval_minutes"]
    settings_dict[REMINDER_DUE_SOON_WINDOW_HOURS_KEY] = normalized["due_soon_window_hours"]
    if normalized.get("last_run_at"):
        settings_dict[REMINDER_LAST_RUN_AT_KEY] = normalized["last_run_at"]
    return settings_dict


def _normalized_due_iso(due_at: datetime) -> str:
    return due_at.replace(microsecond=0).isoformat()


def _pick_reminder_type(
    *,
    due_at: datetime,
    metadata: Dict[str, Any],
    now: datetime,
    due_soon_window_hours: int,
) -> str | None:
    due_soon_cutoff = now + timedelta(hours=max(1, int(due_soon_window_hours)))
    due_iso = _normalized_due_iso(due_at)
    today_text = now.date().isoformat()

    if due_at < now:
        if str(metadata.get(REMINDER_OVERDUE_LAST_DATE_KEY) or "") == today_text:
            return None
        return "overdue"

    if due_at <= due_soon_cutoff:
        if str(metadata.get(REMINDER_DUE_SOON_KEY) or "") == due_iso:
            return None
        return "due_soon"

    return None


def _mark_reminder_sent(
    *,
    metadata: Dict[str, Any],
    due_at: datetime,
    now: datetime,
    reminder_type: str,
) -> Dict[str, Any]:
    updated = dict(metadata)
    if reminder_type == "due_soon":
        updated[REMINDER_DUE_SOON_KEY] = _normalized_due_iso(due_at)
        return updated

    updated[REMINDER_OVERDUE_LAST_DATE_KEY] = now.date().isoformat()
    return updated


def _status_label(raw_status: str | None) -> str:
    normalized = str(raw_status or "").strip().lower()
    if normalized == "not_started":
        return "Not Started"
    if normalized == "in_progress":
        return "In Progress"
    return normalized.replace("_", " ").title() or "Pending"


def _add_university_log(
    *,
    db: Session,
    tenant_id: int,
    actor_user_id: int | None,
    event_type: str,
    entity_type: str,
    entity_id: int,
    description: str,
    metadata_fields: Dict[str, Any],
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


def _process_course_reminders(
    db: Session,
    *,
    tenant_id: int,
    due_soon_window_hours: int,
    dry_run: bool,
    actor_user_id: int | None,
    now: datetime,
) -> Dict[str, Any]:
    counters: Dict[str, Any] = {"checked": 0, "sent": 0, "failed": 0, "skipped": 0}
    due_soon_cutoff = now + timedelta(hours=max(1, int(due_soon_window_hours)))

    rows = (
        db.query(
            models.UniversityStudentCourseActivity,
            models.UniversityCourseAssignment,
            models.User,
            models.Course,
            models.UniversityCohort,
        )
        .join(
            models.UniversityCourseAssignment,
            models.UniversityCourseAssignment.id == models.UniversityStudentCourseActivity.assignment_id,
        )
        .join(models.User, models.User.id == models.UniversityStudentCourseActivity.student_id)
        .join(models.Course, models.Course.id == models.UniversityCourseAssignment.course_id)
        .join(models.UniversityCohort, models.UniversityCohort.id == models.UniversityCourseAssignment.cohort_id)
        .filter(
            models.UniversityStudentCourseActivity.tenant_id == tenant_id,
            models.UniversityStudentCourseActivity.status.in_(tuple(PENDING_ACTIVITY_STATUSES)),
            models.User.tenant_id == tenant_id,
            models.UniversityCourseAssignment.tenant_id == tenant_id,
            models.UniversityCourseAssignment.status == "active",
            models.UniversityCourseAssignment.due_at.isnot(None),
            models.UniversityCourseAssignment.due_at <= due_soon_cutoff,
        )
        .all()
    )

    for activity, assignment, student, course, cohort in rows:
        counters["checked"] += 1
        due_at = assignment.due_at
        if due_at is None:
            counters["skipped"] += 1
            continue

        metadata = _metadata_dict(activity.metadata_fields)
        reminder_type = _pick_reminder_type(
            due_at=due_at,
            metadata=metadata,
            now=now,
            due_soon_window_hours=due_soon_window_hours,
        )
        if not reminder_type:
            counters["skipped"] += 1
            continue

        timing_line = (
            f"This deadline is due on {due_at.strftime('%d %b %Y, %I:%M %p UTC')}."
            if reminder_type == "due_soon"
            else f"The deadline passed on {due_at.strftime('%d %b %Y, %I:%M %p UTC')}."
        )
        subject = "Reminder: Pending Course Deadline"
        body = (
            f"Hello {student.first_name or 'Student'},\n\n"
            f"Your assigned course \"{course.title}\" for cohort {cohort.code} is still {_status_label(activity.status)}.\n"
            f"{timing_line}\n\n"
            "Please complete it in your student portal."
        )

        if dry_run:
            counters["sent"] += 1
            continue
        if not student.email:
            counters["failed"] += 1
            continue

        email_ok = send_email(
            student.email,
            subject,
            body,
            student.first_name or "",
            f"{settings.FRONTEND_URL}/courses",
            "Open Student Portal",
            int(activity.tenant_id) if activity.tenant_id is not None else None,
        )
        if not email_ok:
            counters["failed"] += 1
            continue

        activity.metadata_fields = _mark_reminder_sent(
            metadata=metadata,
            due_at=due_at,
            now=now,
            reminder_type=reminder_type,
        )
        _add_university_log(
            db=db,
            tenant_id=int(activity.tenant_id),
            actor_user_id=actor_user_id,
            event_type=f"course_deadline_{reminder_type}_reminder_sent",
            entity_type="assignment",
            entity_id=int(assignment.id),
            description=f"Course deadline reminder sent to {student.email} ({reminder_type})",
            metadata_fields={
                "student_id": int(student.id),
                "assignment_id": int(assignment.id),
                "course_id": int(course.id),
                "due_at": due_at.isoformat(),
                "status": str(activity.status or ""),
                "reminder_type": reminder_type,
            },
        )
        db.add(activity)
        counters["sent"] += 1

    return counters


def _process_assessment_reminders(
    db: Session,
    *,
    tenant_id: int,
    due_soon_window_hours: int,
    dry_run: bool,
    actor_user_id: int | None,
    now: datetime,
) -> Dict[str, Any]:
    counters: Dict[str, Any] = {"checked": 0, "sent": 0, "failed": 0, "skipped": 0}
    due_soon_cutoff = now + timedelta(hours=max(1, int(due_soon_window_hours)))

    rows = (
        db.query(
            models.UniversityStudentAssessmentActivity,
            models.UniversityAssessmentAssignment,
            models.User,
            models.Assessment,
            models.UniversityCohort,
        )
        .join(
            models.UniversityAssessmentAssignment,
            models.UniversityAssessmentAssignment.id == models.UniversityStudentAssessmentActivity.assignment_id,
        )
        .join(models.User, models.User.id == models.UniversityStudentAssessmentActivity.student_id)
        .join(models.Assessment, models.Assessment.id == models.UniversityAssessmentAssignment.assessment_id)
        .join(models.UniversityCohort, models.UniversityCohort.id == models.UniversityAssessmentAssignment.cohort_id)
        .filter(
            models.UniversityStudentAssessmentActivity.tenant_id == tenant_id,
            models.UniversityStudentAssessmentActivity.status.in_(tuple(PENDING_ACTIVITY_STATUSES)),
            models.User.tenant_id == tenant_id,
            models.UniversityAssessmentAssignment.tenant_id == tenant_id,
            models.UniversityAssessmentAssignment.status == "active",
            models.UniversityAssessmentAssignment.due_at.isnot(None),
            models.UniversityAssessmentAssignment.due_at <= due_soon_cutoff,
        )
        .all()
    )

    for activity, assignment, student, assessment, cohort in rows:
        counters["checked"] += 1
        due_at = assignment.due_at
        if due_at is None:
            counters["skipped"] += 1
            continue

        metadata = _metadata_dict(activity.metadata_fields)
        reminder_type = _pick_reminder_type(
            due_at=due_at,
            metadata=metadata,
            now=now,
            due_soon_window_hours=due_soon_window_hours,
        )
        if not reminder_type:
            counters["skipped"] += 1
            continue

        timing_line = (
            f"This deadline is due on {due_at.strftime('%d %b %Y, %I:%M %p UTC')}."
            if reminder_type == "due_soon"
            else f"The deadline passed on {due_at.strftime('%d %b %Y, %I:%M %p UTC')}."
        )
        subject = "Reminder: Pending Assessment Deadline"
        body = (
            f"Hello {student.first_name or 'Student'},\n\n"
            f"Your assigned assessment \"{assessment.title}\" for cohort {cohort.code} is still {_status_label(activity.status)}.\n"
            f"{timing_line}\n\n"
            "Please complete it in your student portal."
        )

        if dry_run:
            counters["sent"] += 1
            continue
        if not student.email:
            counters["failed"] += 1
            continue

        email_ok = send_email(
            student.email,
            subject,
            body,
            student.first_name or "",
            f"{settings.FRONTEND_URL}/assessments",
            "Open Student Portal",
            int(activity.tenant_id) if activity.tenant_id is not None else None,
        )
        if not email_ok:
            counters["failed"] += 1
            continue

        activity.metadata_fields = _mark_reminder_sent(
            metadata=metadata,
            due_at=due_at,
            now=now,
            reminder_type=reminder_type,
        )
        _add_university_log(
            db=db,
            tenant_id=int(activity.tenant_id),
            actor_user_id=actor_user_id,
            event_type=f"assessment_deadline_{reminder_type}_reminder_sent",
            entity_type="assessment_assignment",
            entity_id=int(assignment.id),
            description=f"Assessment deadline reminder sent to {student.email} ({reminder_type})",
            metadata_fields={
                "student_id": int(student.id),
                "assignment_id": int(assignment.id),
                "assessment_id": int(assessment.id),
                "due_at": due_at.isoformat(),
                "status": str(activity.status or ""),
                "reminder_type": reminder_type,
            },
        )
        db.add(activity)
        counters["sent"] += 1

    return counters


def send_pending_assignment_deadline_reminders(
    db: Session,
    *,
    tenant_id: int,
    due_soon_window_hours: int = 24,
    dry_run: bool = False,
    actor_user_id: int | None = None,
    commit: bool = True,
) -> Dict[str, Any]:
    now = datetime.utcnow()

    course_summary = _process_course_reminders(
        db,
        tenant_id=tenant_id,
        due_soon_window_hours=due_soon_window_hours,
        dry_run=dry_run,
        actor_user_id=actor_user_id,
        now=now,
    )
    assessment_summary = _process_assessment_reminders(
        db,
        tenant_id=tenant_id,
        due_soon_window_hours=due_soon_window_hours,
        dry_run=dry_run,
        actor_user_id=actor_user_id,
        now=now,
    )

    if not dry_run and commit:
        db.commit()

    total_sent = int(course_summary["sent"]) + int(assessment_summary["sent"])
    total_failed = int(course_summary["failed"]) + int(assessment_summary["failed"])

    return {
        "success": True,
        "dry_run": bool(dry_run),
        "generated_at": now.isoformat(),
        "due_soon_window_hours": int(due_soon_window_hours),
        "course": course_summary,
        "assessment": assessment_summary,
        "total_sent": total_sent,
        "total_failed": total_failed,
    }


def run_enabled_tenant_assignment_reminders(db: Session) -> Dict[str, Any]:
    now = datetime.utcnow()
    processed = 0
    skipped = 0
    failed_tenants = 0
    total_sent = 0
    total_failed = 0
    tenant_summaries: list[Dict[str, Any]] = []

    configs = db.query(models.InstanceConfig).all()
    for config in configs:
        tenant_id = int(config.tenant_id or 0)
        if not tenant_id:
            skipped += 1
            continue
        reminder_config = reminder_config_from_settings(config.settings)
        if not reminder_config["enabled"]:
            skipped += 1
            continue

        interval_minutes = int(reminder_config["interval_minutes"])
        last_run_at = _parse_iso_datetime(reminder_config.get("last_run_at"))
        if last_run_at and (now - last_run_at) < timedelta(minutes=interval_minutes):
            skipped += 1
            continue

        try:
            window_hours = int(reminder_config["due_soon_window_hours"])
            summary = send_pending_assignment_deadline_reminders(
                db,
                tenant_id=tenant_id,
                due_soon_window_hours=window_hours,
                dry_run=False,
                actor_user_id=None,
                commit=False,
            )
            settings_payload = dict(config.settings or {})
            settings_payload[REMINDER_LAST_RUN_AT_KEY] = now.isoformat()
            config.settings = settings_payload
            db.add(config)
            db.commit()

            processed += 1
            total_sent += int(summary.get("total_sent", 0) or 0)
            total_failed += int(summary.get("total_failed", 0) or 0)
            tenant_summaries.append(
                {
                    "tenant_id": tenant_id,
                    "due_soon_window_hours": window_hours,
                    "total_sent": int(summary.get("total_sent", 0) or 0),
                    "total_failed": int(summary.get("total_failed", 0) or 0),
                }
            )
        except Exception as exc:
            db.rollback()
            failed_tenants += 1
            tenant_summaries.append(
                {
                    "tenant_id": tenant_id,
                    "error": str(exc),
                }
            )

    return {
        "processed_tenants": processed,
        "skipped_tenants": skipped,
        "failed_tenants": failed_tenants,
        "total_sent": total_sent,
        "total_failed": total_failed,
        "tenants": tenant_summaries,
        "ran_at": now.isoformat(),
    }
