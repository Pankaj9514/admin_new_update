from datetime import datetime, timedelta
from typing import Any, Dict, List

from fastapi import APIRouter, Depends
from fastapi_cache import FastAPICache
from sqlalchemy import Date, cast, func
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models import models

router = APIRouter(tags=["dashboard"], dependencies=[Depends(get_current_user)])


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


@router.post('/api/admin/reset')
def reset_database(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)

    db.query(models.MagicToken).filter(models.MagicToken.tenant_id == tenant_id).delete()
    db.query(models.ResumeUploadLog).filter(models.ResumeUploadLog.tenant_id == tenant_id).delete()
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
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)

    total = db.query(func.count(models.User.id)).filter(models.User.tenant_id == tenant_id).scalar() or 0
    active = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, models.User.status == 'active')
        .scalar()
        or 0
    )
    pending = (
        db.query(func.count(models.User.id))
        .filter(models.User.tenant_id == tenant_id, models.User.status == 'pending')
        .scalar()
        or 0
    )
    inactive = total - active - pending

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

    total_courses = total_use_cases
    total_assessments = (
        db.query(func.count(models.ResumeUploadLog.id))
        .filter(
            models.ResumeUploadLog.tenant_id == tenant_id,
            models.ResumeUploadLog.status.in_(["success", "duplicate"]),
        )
        .scalar()
        or 0
    )

    seven_days_ago = now - timedelta(days=7)
    enrollments_count = (
        db.query(func.count(models.User.id))
        .filter(
            models.User.tenant_id == tenant_id,
            models.User.user_type == "candidate",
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
        db.query(func.count(models.UseCase.id))
        .filter(models.UseCase.tenant_id == tenant_id, models.UseCase.created_at >= seven_days_ago)
        .scalar()
        or 0
    ) + (
        db.query(func.count(models.Category.id))
        .filter(models.Category.tenant_id == tenant_id, models.Category.created_at >= seven_days_ago)
        .scalar()
        or 0
    )

    recent_activity: List[Dict[str, Any]] = []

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

    seen_emails = set()

    for upload in recent_uploads:
        email = (upload.email or "").strip()
        if not email:
            continue

        email_key = email.lower()
        if email_key in seen_emails:
            continue
        seen_emails.add(email_key)

        matched_user = users_by_email.get(email_key)
        actor = _full_name(
            matched_user.first_name if matched_user else None,
            matched_user.last_name if matched_user else None,
            email,
        )
        if not actor or actor == email.split("@")[0]:
            actor = (upload.candidate_name or actor or email.split("@")[0]).strip()

        upload_status = (upload.status or "unknown").title()
        recent_activity.append({
            "id": f"submission-{upload.id}",
            "type": "users",
            "actor": actor,
            "email": email,
            "gender": _normalize_gender(matched_user.gender if matched_user else None, actor),
            "activityTitle": "Submitted Assessment",
            "activityDetail": f"{(upload.filename or 'Resume Upload')} • {upload_status}",
            "createdAt": upload.created_at.isoformat() if upload.created_at else None,
            "avatarSeed": email,
        })

        if len(recent_activity) >= 12:
            break

    if len(recent_activity) < 12:
        for user in recent_users:
            email = (user.email or "").strip()
            if not email:
                continue

            email_key = email.lower()
            if email_key in seen_emails:
                continue
            seen_emails.add(email_key)

            actor = _full_name(user.first_name, user.last_name, user.email)
            recent_activity.append({
                "id": f"user-{user.id}",
                "type": "users",
                "actor": actor,
                "email": email,
                "gender": _normalize_gender(user.gender, actor),
                "activityTitle": "Account Created",
                "activityDetail": f"Status: {(user.status or 'active').title()}",
                "createdAt": user.created_at.isoformat() if user.created_at else None,
                "avatarSeed": email,
            })

            if len(recent_activity) >= 12:
                break

    return {
        'totalUsers': total,
        'activeUsers': active,
        'pendingUsers': pending,
        'inactiveUsers': inactive,
        'totalCategories': total_categories,
        'totalUseCases': total_use_cases,
        'totalCourses': total_courses,
        'totalAssessments': total_assessments,
        'newUsersThisMonth': new_this_month,
        'newUsersLastMonth': new_last_month,
        'newUsersThisWeek': new_this_week,
        'userGrowthPercent': growth,
        'usersByDay': users_by_day,
        'resumeUploadsToday': resume_uploads_today,
        'resumeUploadsLast7Days': resume_uploads_last_7_days,
        'resumeUploadsLast30Days': resume_uploads_last_30_days,
        'resumeUploadsByDay': resume_uploads_by_day,
        'usersByStatus': [
            {'name': 'Active', 'value': active, 'color': 'hsl(142, 76%, 36%)'},
            {'name': 'Pending', 'value': pending, 'color': 'hsl(38, 92%, 50%)'},
            {'name': 'Inactive', 'value': inactive, 'color': 'hsl(240, 5%, 65%)'},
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
