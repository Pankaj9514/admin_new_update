from datetime import datetime, timedelta
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from fastapi_cache import FastAPICache
from sqlalchemy import Date, cast, func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_current_admin
from app.database import get_db
from app.models import models

router = APIRouter(tags=["dashboard"], dependencies=[Depends(get_current_admin)])

ACTIVE_STATUS_VALUES = {"active", "activated"}
INVITED_STATUS_VALUES = {"invited"}
IN_PROGRESS_STATUS_VALUES = {"in_progress", "pending"}
EXPIRED_STATUS_VALUES = {"expired", "inactive"}
STUDENT_USER_TYPES = {"student", "candidate"}


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


@router.post('/api/admin/reset')
def reset_database(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    if not settings.ENABLE_ADMIN_RESET_ENDPOINT:
        raise HTTPException(status_code=404, detail="Not found")

    tenant_id = _tenant_id_from_user(current_user)

    db.query(models.MagicToken).filter(models.MagicToken.tenant_id == tenant_id).delete()
    db.query(models.ResumeUploadLog).filter(models.ResumeUploadLog.tenant_id == tenant_id).delete()
    db.query(models.FeatureToggleAuditLog).filter(models.FeatureToggleAuditLog.tenant_id == tenant_id).delete()
    db.query(models.FinanceRecord).filter(models.FinanceRecord.tenant_id == tenant_id).delete()
    db.query(models.UserProfile).filter(models.UserProfile.tenant_id == tenant_id).delete()
    db.query(models.UseCase).filter(models.UseCase.tenant_id == tenant_id).delete()
    db.query(models.Category).filter(models.Category.tenant_id == tenant_id).delete()
    db.query(models.User).filter(models.User.tenant_id == tenant_id, models.User.id != current_user.id).delete()
    db.commit()

    FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True, "message": "Tenant data cleared successfully"}


def _full_name(first_name: str | None, last_name: str | None, email: str | None) -> str:
    name = f"{first_name or ''} {last_name or ''}".strip()
    if name:
        return name
    if email:
        return email.split("@")[0]
    return "Unknown user"


def _normalize_gender(gender: str | None, display_name: str | None = None) -> str:
    normalized = (gender or "").strip().lower()
    if normalized in {"female", "f", "girl", "woman"}:
        return "female"
    if normalized in {"male", "m", "boy", "man"}:
        return "male"

    first = (display_name or "").strip().split(" ")[0].lower()
    common_female_names = {"nishita", "megha", "sakshi", "khushi", "raki", "sneha", "priya", "pooja", "kavya"}
    if first in common_female_names:
        return "female"
    return "male"


@router.get('/api/dashboard/stats')
def get_dashboard_stats(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    normalized_status = func.lower(func.coalesce(models.User.status, ""))

    total = db.query(func.count(models.User.id)).filter(models.User.tenant_id == tenant_id).scalar() or 0
    active = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, normalized_status.in_(tuple(ACTIVE_STATUS_VALUES)))
        .scalar()
        or 0
    )
    invited = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, normalized_status.in_(tuple(INVITED_STATUS_VALUES)))
        .scalar()
        or 0
    )
    in_progress = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, normalized_status.in_(tuple(IN_PROGRESS_STATUS_VALUES)))
        .scalar()
        or 0
    )
    expired = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, normalized_status.in_(tuple(EXPIRED_STATUS_VALUES)))
        .scalar()
        or 0
    )
    # Keep backward-compatible aggregate keys used by older UI widgets.
    pending = invited + in_progress
    inactive = expired

    now = datetime.now()
    thirty_days_ago = now - timedelta(days=30)

    daily_results = (
        db.query(
            cast(models.User.created_at, Date).label('day'),
            func.count(models.User.id).label('count')
        )
        .filter(models.User.tenant_id == tenant_id, models.User.created_at >= thirty_days_ago)
        .group_by('day')
        .all()
    )

    daily_map = {result.day.strftime('%Y-%m-%d'): result.count for result in daily_results}

    users_by_day = []
    for i in range(30):
        day = now - timedelta(days=29 - i)
        date_str = day.strftime('%Y-%m-%d')
        users_by_day.append({
            'date': date_str,
            'name': day.strftime('%b %d'),
            'value': daily_map.get(date_str, 0),
        })

    daily_course_results = (
        db.query(
            cast(models.Course.created_at, Date).label('day'),
            func.count(models.Course.id).label('count')
        )
        .filter(models.Course.tenant_id == tenant_id, models.Course.created_at >= thirty_days_ago)
        .group_by('day')
        .all()
    )
    daily_course_map = {result.day.strftime('%Y-%m-%d'): result.count for result in daily_course_results}

    daily_assessment_results = (
        db.query(
            cast(models.Assessment.created_at, Date).label('day'),
            func.count(models.Assessment.id).label('count')
        )
        .filter(models.Assessment.tenant_id == tenant_id, models.Assessment.created_at >= thirty_days_ago)
        .group_by('day')
        .all()
    )
    daily_assessment_map = {result.day.strftime('%Y-%m-%d'): result.count for result in daily_assessment_results}

    daily_category_results = (
        db.query(
            cast(models.Category.created_at, Date).label('day'),
            func.count(models.Category.id).label('count')
        )
        .filter(models.Category.tenant_id == tenant_id, models.Category.created_at >= thirty_days_ago)
        .group_by('day')
        .all()
    )
    daily_category_map = {result.day.strftime('%Y-%m-%d'): result.count for result in daily_category_results}

    daily_use_case_results = (
        db.query(
            cast(models.UseCase.created_at, Date).label('day'),
            func.count(models.UseCase.id).label('count')
        )
        .filter(models.UseCase.tenant_id == tenant_id, models.UseCase.created_at >= thirty_days_ago)
        .group_by('day')
        .all()
    )
    daily_use_case_map = {result.day.strftime('%Y-%m-%d'): result.count for result in daily_use_case_results}

    platform_activity_by_day = []
    for i in range(30):
        day = now - timedelta(days=29 - i)
        date_str = day.strftime('%Y-%m-%d')
        users_count = daily_map.get(date_str, 0)
        courses_count = daily_course_map.get(date_str, 0)
        assessments_count = daily_assessment_map.get(date_str, 0)
        categories_count = daily_category_map.get(date_str, 0)
        use_cases_count = daily_use_case_map.get(date_str, 0)
        platform_activity_by_day.append({
            'date': date_str,
            'name': day.strftime('%b %d'),
            'users': users_count,
            'courses': courses_count,
            'assessments': assessments_count,
            'categories': categories_count,
            'useCases': use_cases_count,
            'total': users_count + courses_count + assessments_count + categories_count + use_cases_count,
        })

    start_of_today = now.replace(hour=0, minute=0, second=0, microsecond=0)

    daily_upload_results = (
        db.query(
            cast(models.ResumeUploadLog.created_at, Date).label('day'),
            func.count(models.ResumeUploadLog.id).label('count')
        )
        .filter(models.ResumeUploadLog.tenant_id == tenant_id, models.ResumeUploadLog.created_at >= thirty_days_ago)
        .group_by('day')
        .all()
    )

    daily_upload_map = {result.day.strftime('%Y-%m-%d'): result.count for result in daily_upload_results}

    resume_uploads_by_day = []
    for i in range(30):
        day = now - timedelta(days=29 - i)
        date_str = day.strftime('%Y-%m-%d')
        resume_uploads_by_day.append({
            'date': date_str,
            'name': day.strftime('%b %d'),
            'value': daily_upload_map.get(date_str, 0),
        })

    resume_uploads_today = (
        db.query(func.count(models.ResumeUploadLog.id))
        .filter(models.ResumeUploadLog.tenant_id == tenant_id, models.ResumeUploadLog.created_at >= start_of_today)
        .scalar()
        or 0
    )

    resume_uploads_last_7_days = (
        db.query(func.count(models.ResumeUploadLog.id))
        .filter(models.ResumeUploadLog.tenant_id == tenant_id, models.ResumeUploadLog.created_at >= now - timedelta(days=7))
        .scalar()
        or 0
    )

    resume_uploads_last_30_days = (
        db.query(func.count(models.ResumeUploadLog.id))
        .filter(models.ResumeUploadLog.tenant_id == tenant_id, models.ResumeUploadLog.created_at >= thirty_days_ago)
        .scalar()
        or 0
    )

    first_of_this_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    first_of_last_month = (first_of_this_month - timedelta(days=1)).replace(day=1)

    new_this_month = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, models.User.created_at >= first_of_this_month)
        .scalar()
        or 0
    )
    new_last_month = (
        db.query(func.count(models.User.id))
        .filter(
            models.User.tenant_id == tenant_id,
            models.User.created_at >= first_of_last_month,
            models.User.created_at < first_of_this_month,
        )
        .scalar()
        or 0
    )

    new_this_week = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, models.User.created_at >= now - timedelta(days=7))
        .scalar()
        or 0
    )

    growth = ((new_this_month - new_last_month) / new_last_month * 100) if new_last_month > 0 else 0

    total_categories = (
        db.query(func.count(models.Category.id))
        .filter(models.Category.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    total_use_cases = (
        db.query(func.count(models.UseCase.id))
        .filter(models.UseCase.tenant_id == tenant_id)
        .scalar()
        or 0
    )

    total_courses = (
        db.query(func.count(models.Course.id))
        .filter(models.Course.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    total_assessments = (
        db.query(func.count(models.Assessment.id))
        .filter(models.Assessment.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    total_university_cohorts = (
        db.query(func.count(models.UniversityCohort.id))
        .filter(models.UniversityCohort.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    total_university_course_assignments = (
        db.query(func.count(models.UniversityCourseAssignment.id))
        .filter(models.UniversityCourseAssignment.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    total_university_assessment_assignments = (
        db.query(func.count(models.UniversityAssessmentAssignment.id))
        .filter(models.UniversityAssessmentAssignment.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    total_university_assignments = total_university_course_assignments + total_university_assessment_assignments

    seven_days_ago = now - timedelta(days=7)
    enrollments_count = (
        db.query(func.count(models.User.id))
        .filter(
            models.User.tenant_id == tenant_id,
            func.lower(func.coalesce(models.User.user_type, "")).in_(tuple(STUDENT_USER_TYPES)),
            models.User.created_at >= seven_days_ago,
        )
        .scalar()
        or 0
    )
    submissions_count = (
        db.query(func.count(models.ResumeUploadLog.id))
        .filter(models.ResumeUploadLog.tenant_id == tenant_id, models.ResumeUploadLog.created_at >= seven_days_ago)
        .scalar()
        or 0
    )
    course_updates_count = (
        db.query(func.count(models.Course.id))
        .filter(models.Course.tenant_id == tenant_id, models.Course.updated_at >= seven_days_ago)
        .scalar()
        or 0
    ) + (
        db.query(func.count(models.Assessment.id))
        .filter(models.Assessment.tenant_id == tenant_id, models.Assessment.updated_at >= seven_days_ago)
        .scalar()
        or 0
    )

    recent_activity_entries: List[tuple[datetime, Dict[str, Any]]] = []

    recent_users = (
        db.query(models.User)
        .filter(models.User.tenant_id == tenant_id)
        .order_by(models.User.created_at.desc(), models.User.id.desc())
        .limit(200)
        .all()
    )

    users_by_email: Dict[str, Any] = {}
    for user in recent_users:
        email = (user.email or "").strip()
        if not email:
            continue
        email_key = email.lower()
        if email_key not in users_by_email:
            users_by_email[email_key] = user

    recent_uploads = (
        db.query(models.ResumeUploadLog)
        .filter(models.ResumeUploadLog.tenant_id == tenant_id)
        .order_by(models.ResumeUploadLog.created_at.desc(), models.ResumeUploadLog.id.desc())
        .limit(200)
        .all()
    )

    users_by_id: Dict[int, models.User] = {int(user.id): user for user in recent_users}

    def push_activity(
        *,
        created_at: datetime | None,
        event_id: str,
        title: str,
        detail: str,
        actor: str | None = None,
        email: str | None = None,
        gender: str | None = None,
        avatar_seed: str | None = None,
        profile_photo_url: str | None = None,
    ) -> None:
        if created_at is None:
            return
        normalized_email = (email or "").strip()
        resolved_actor = (actor or "").strip() or (normalized_email.split("@")[0] if normalized_email else "System")
        resolved_avatar = (avatar_seed or normalized_email or resolved_actor).strip() or "system"
        recent_activity_entries.append(
            (
                created_at,
                {
                    "id": event_id,
                    "type": "users",
                    "actor": resolved_actor,
                    "email": normalized_email or "system@growqr.local",
                    "gender": _normalize_gender(gender, resolved_actor),
                    "activityTitle": title,
                    "activityDetail": detail,
                    "createdAt": created_at.isoformat(),
                    "avatarSeed": resolved_avatar,
                    "profilePhotoUrl": (profile_photo_url or "").strip() or None,
                },
            )
        )

    for user in recent_users:
        email = (user.email or "").strip()
        normalized_user_type = (user.user_type or "student").strip().lower()
        is_student = normalized_user_type in STUDENT_USER_TYPES
        user_type = ("student" if is_student else normalized_user_type).title()
        event_title = "Enrolled Student" if is_student else "Account Created"
        push_activity(
            created_at=user.created_at,
            event_id=f"user-{user.id}",
            title=event_title,
            detail=f"{user_type} • Status: {(user.status or 'active').title()}",
            actor=_full_name(user.first_name, user.last_name, email),
            email=email,
            gender=user.gender,
            avatar_seed=email,
            profile_photo_url=user.profile_photo_url,
        )

    for upload in recent_uploads:
        email = (upload.email or "").strip()
        matched_user = users_by_email.get(email.lower()) if email else None
        actor = _full_name(
            matched_user.first_name if matched_user else None,
            matched_user.last_name if matched_user else None,
            email,
        )
        if upload.candidate_name and (not actor or actor == (email.split("@")[0] if email else "")):
            actor = upload.candidate_name.strip()
        push_activity(
            created_at=upload.created_at,
            event_id=f"submission-{upload.id}",
            title="Submitted Resume",
            detail=f"{(upload.filename or 'Resume Upload')} • {(upload.status or 'unknown').title()}",
            actor=actor,
            email=email,
            gender=matched_user.gender if matched_user else None,
            avatar_seed=email or (upload.candidate_name or ""),
            profile_photo_url=matched_user.profile_photo_url if matched_user else None,
        )

    recent_courses = (
        db.query(models.Course)
        .filter(models.Course.tenant_id == tenant_id)
        .order_by(models.Course.updated_at.desc(), models.Course.id.desc())
        .limit(40)
        .all()
    )
    for course in recent_courses:
        push_activity(
            created_at=course.updated_at or course.created_at,
            event_id=f"course-{course.id}-{int((course.updated_at or course.created_at).timestamp()) if (course.updated_at or course.created_at) else course.id}",
            title="Course Updated",
            detail=f"{course.title} • {(course.status or 'draft').title()}",
            actor="Content Team",
            email=(current_user.email or "").strip(),
            avatar_seed=f"course-{course.id}",
        )

    recent_assessment_records = (
        db.query(models.Assessment)
        .filter(models.Assessment.tenant_id == tenant_id)
        .order_by(models.Assessment.updated_at.desc(), models.Assessment.id.desc())
        .limit(40)
        .all()
    )
    for assessment in recent_assessment_records:
        push_activity(
            created_at=assessment.updated_at or assessment.created_at,
            event_id=f"assessment-{assessment.id}-{int((assessment.updated_at or assessment.created_at).timestamp()) if (assessment.updated_at or assessment.created_at) else assessment.id}",
            title="Assessment Updated",
            detail=f"{assessment.title} • {(assessment.status or 'draft').title()}",
            actor="Assessment Team",
            email=(current_user.email or "").strip(),
            avatar_seed=f"assessment-{assessment.id}",
        )

    recent_finance_records = (
        db.query(models.FinanceRecord)
        .filter(models.FinanceRecord.tenant_id == tenant_id)
        .order_by(models.FinanceRecord.occurred_at.desc(), models.FinanceRecord.id.desc())
        .limit(40)
        .all()
    )
    for record in recent_finance_records:
        amount_label = f"{record.currency or 'INR'} {float(record.amount or 0):,.2f}"
        push_activity(
            created_at=record.occurred_at or record.created_at,
            event_id=f"finance-{record.id}",
            title="Finance Record Logged",
            detail=f"{(record.record_type or 'payment').title()} • {amount_label} • {(record.status or 'completed').title()}",
            actor="Finance",
            email=(current_user.email or "").strip(),
            avatar_seed=f"finance-{record.id}",
        )

    feature_logs = (
        db.query(models.FeatureToggleAuditLog)
        .filter(models.FeatureToggleAuditLog.tenant_id == tenant_id)
        .order_by(models.FeatureToggleAuditLog.created_at.desc(), models.FeatureToggleAuditLog.id.desc())
        .limit(40)
        .all()
    )
    for log in feature_logs:
        changed_by = users_by_id.get(int(log.changed_by_user_id)) if log.changed_by_user_id else None
        old_state = "On" if bool(log.old_enabled) else "Off"
        new_state = "On" if bool(log.new_enabled) else "Off"
        push_activity(
            created_at=log.created_at,
            event_id=f"feature-{log.id}",
            title="Feature Toggle Updated",
            detail=f"{log.feature_key} • {old_state} → {new_state}",
            actor=_full_name(
                changed_by.first_name if changed_by else None,
                changed_by.last_name if changed_by else None,
                changed_by.email if changed_by else None,
            )
            if changed_by
            else "System",
            email=(changed_by.email if changed_by else (current_user.email or "")).strip(),
            gender=changed_by.gender if changed_by else None,
            avatar_seed=(changed_by.email if changed_by else f"feature-{log.id}") or f"feature-{log.id}",
            profile_photo_url=changed_by.profile_photo_url if changed_by else None,
        )

    domain_requests = (
        db.query(models.DomainRequest)
        .filter(models.DomainRequest.tenant_id == tenant_id)
        .order_by(models.DomainRequest.updated_at.desc(), models.DomainRequest.id.desc())
        .limit(30)
        .all()
    )
    for request in domain_requests:
        requester = users_by_id.get(int(request.requested_by_user_id)) if request.requested_by_user_id else None
        push_activity(
            created_at=request.updated_at or request.submitted_at,
            event_id=f"domain-{request.id}",
            title="Domain Request Updated",
            detail=f"{request.domain} • {(request.status or 'submitted').title()}",
            actor=_full_name(
                requester.first_name if requester else None,
                requester.last_name if requester else None,
                requester.email if requester else None,
            )
            if requester
            else "Ops",
            email=(requester.email if requester else (current_user.email or "")).strip(),
            gender=requester.gender if requester else None,
            avatar_seed=(requester.email if requester else f"domain-{request.id}") or f"domain-{request.id}",
            profile_photo_url=requester.profile_photo_url if requester else None,
        )

    university_logs = (
        db.query(models.UniversityActivityLog)
        .filter(models.UniversityActivityLog.tenant_id == tenant_id)
        .order_by(models.UniversityActivityLog.created_at.desc(), models.UniversityActivityLog.id.desc())
        .limit(40)
        .all()
    )
    # Ensure we can resolve actor + subject user photos even if they are not in the
    # recent user slice loaded above.
    university_related_user_ids: set[int] = set()
    for event in university_logs:
        if event.actor_user_id:
            try:
                university_related_user_ids.add(int(event.actor_user_id))
            except Exception:
                pass
        metadata = event.metadata_fields if isinstance(event.metadata_fields, dict) else {}
        for key in ("student_id", "user_id", "target_user_id", "subject_user_id"):
            raw_value = metadata.get(key)
            if raw_value in (None, ""):
                continue
            try:
                university_related_user_ids.add(int(raw_value))
            except Exception:
                continue

    if university_related_user_ids:
        related_users = (
            db.query(models.User)
            .filter(
                models.User.tenant_id == tenant_id,
                models.User.id.in_(list(university_related_user_ids)),
            )
            .all()
        )
        for related_user in related_users:
            users_by_id[int(related_user.id)] = related_user

    for event in university_logs:
        actor_user = users_by_id.get(int(event.actor_user_id)) if event.actor_user_id else None
        metadata = event.metadata_fields if isinstance(event.metadata_fields, dict) else {}
        subject_user_id = None
        for key in ("student_id", "user_id", "target_user_id", "subject_user_id"):
            raw_value = metadata.get(key)
            if raw_value in (None, ""):
                continue
            try:
                subject_user_id = int(raw_value)
                break
            except Exception:
                continue
        subject_user = users_by_id.get(subject_user_id) if subject_user_id else None
        display_photo_url = (
            (subject_user.profile_photo_url if subject_user and subject_user.profile_photo_url else None)
            or (actor_user.profile_photo_url if actor_user and actor_user.profile_photo_url else None)
        )
        title = (event.event_type or "university_event").replace("_", " ").title()
        push_activity(
            created_at=event.created_at,
            event_id=f"uni-{event.id}",
            title=title,
            detail=event.description or title,
            actor=_full_name(
                actor_user.first_name if actor_user else None,
                actor_user.last_name if actor_user else None,
                actor_user.email if actor_user else None,
            )
            if actor_user
            else "Academic Ops",
            email=(actor_user.email if actor_user else (current_user.email or "")).strip(),
            gender=actor_user.gender if actor_user else None,
            avatar_seed=(actor_user.email if actor_user else f"uni-{event.id}") or f"uni-{event.id}",
            profile_photo_url=display_photo_url,
        )

    recent_activity_entries.sort(key=lambda item: item[0], reverse=True)
    recent_activity = [item for _, item in recent_activity_entries[:20]]

    return {
        'totalUsers': total,
        'activeUsers': active,
        'invitedUsers': invited,
        'inProgressUsers': in_progress,
        'expiredUsers': expired,
        'pendingUsers': pending,
        'inactiveUsers': inactive,
        'totalCategories': total_categories,
        'totalUseCases': total_use_cases,
        'totalCourses': total_courses,
        'totalAssessments': total_assessments,
        'totalUniversityCohorts': total_university_cohorts,
        'totalUniversityCourseAssignments': total_university_course_assignments,
        'totalUniversityAssessmentAssignments': total_university_assessment_assignments,
        'totalUniversityAssignments': total_university_assignments,
        'newUsersThisMonth': new_this_month,
        'newUsersLastMonth': new_last_month,
        'newUsersThisWeek': new_this_week,
        'userGrowthPercent': growth,
        'usersByDay': users_by_day,
        'platformActivityByDay': platform_activity_by_day,
        'resumeUploadsToday': resume_uploads_today,
        'resumeUploadsLast7Days': resume_uploads_last_7_days,
        'resumeUploadsLast30Days': resume_uploads_last_30_days,
        'resumeUploadsByDay': resume_uploads_by_day,
        'usersByStatus': [
            {'name': 'Invited', 'value': invited, 'color': 'hsl(24, 95%, 53%)'},
            {'name': 'In Progress', 'value': in_progress, 'color': 'hsl(38, 92%, 50%)'},
            {'name': 'Active', 'value': active, 'color': 'hsl(142, 76%, 36%)'},
            {'name': 'Expired', 'value': expired, 'color': 'hsl(240, 5%, 65%)'},
        ],
        'activitySummary': {
            'enrollments': enrollments_count,
            'submissions': submissions_count,
            'courseUpdates': course_updates_count,
        },
        'recentActivity': recent_activity,
        'revenueData': [],
        'trafficSources': [],
    }
