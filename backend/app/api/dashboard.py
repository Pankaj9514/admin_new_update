from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from fastapi_cache import FastAPICache
from sqlalchemy import Date, case, cast, distinct, func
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

    cohort_rows = (
        db.query(
            models.UniversityCohort.id.label("id"),
            models.UniversityCohort.code.label("code"),
            models.UniversityCohort.name.label("name"),
            models.UniversityCohort.program.label("program"),
            models.UniversityCohort.department.label("department"),
        )
        .filter(models.UniversityCohort.tenant_id == tenant_id)
        .all()
    )
    student_membership_rows = (
        db.query(
            models.UniversityCohortMembership.cohort_id.label("cohort_id"),
            func.count(distinct(models.UniversityCohortMembership.user_id)).label("students"),
        )
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            func.lower(func.coalesce(models.UniversityCohortMembership.role, "")) == "student",
        )
        .group_by(models.UniversityCohortMembership.cohort_id)
        .all()
    )
    student_membership_map = {int(row.cohort_id): int(row.students or 0) for row in student_membership_rows}

    cohort_course_assignment_rows = (
        db.query(
            models.UniversityCourseAssignment.cohort_id.label("cohort_id"),
            func.count(models.UniversityCourseAssignment.id).label("count"),
        )
        .filter(models.UniversityCourseAssignment.tenant_id == tenant_id)
        .group_by(models.UniversityCourseAssignment.cohort_id)
        .all()
    )
    cohort_course_assignment_map = {int(row.cohort_id): int(row.count or 0) for row in cohort_course_assignment_rows}

    cohort_assessment_assignment_rows = (
        db.query(
            models.UniversityAssessmentAssignment.cohort_id.label("cohort_id"),
            func.count(models.UniversityAssessmentAssignment.id).label("count"),
        )
        .filter(models.UniversityAssessmentAssignment.tenant_id == tenant_id)
        .group_by(models.UniversityAssessmentAssignment.cohort_id)
        .all()
    )
    cohort_assessment_assignment_map = {
        int(row.cohort_id): int(row.count or 0) for row in cohort_assessment_assignment_rows
    }

    student_cohort_bubble_data: List[Dict[str, Any]] = []
    for row in cohort_rows:
        cohort_id = int(row.id)
        students = int(student_membership_map.get(cohort_id, 0))
        course_assignments = int(cohort_course_assignment_map.get(cohort_id, 0))
        assessment_assignments = int(cohort_assessment_assignment_map.get(cohort_id, 0))
        assignment_load = course_assignments + assessment_assignments
        if students <= 0 and assignment_load <= 0:
            continue

        student_cohort_bubble_data.append(
            {
                "id": cohort_id,
                "label": f"{row.code} • {row.name}",
                "code": row.code,
                "name": row.name,
                "program": row.program,
                "department": row.department,
                "students": students,
                "courseAssignments": course_assignments,
                "assessmentAssignments": assessment_assignments,
                "assignmentLoad": assignment_load,
                "x": assignment_load,
                "y": students,
                "z": max(8, students + (assignment_load * 2)),
            }
        )
    student_cohort_bubble_data.sort(key=lambda item: (item["students"], item["assignmentLoad"]), reverse=True)

    course_rows = (
        db.query(
            models.Course.id.label("id"),
            models.Course.title.label("title"),
            models.Course.category.label("category"),
        )
        .filter(models.Course.tenant_id == tenant_id)
        .all()
    )
    course_assignment_rows = (
        db.query(
            models.UniversityCourseAssignment.course_id.label("course_id"),
            func.count(models.UniversityCourseAssignment.id).label("assignments"),
            func.count(distinct(models.UniversityCourseAssignment.cohort_id)).label("cohorts"),
        )
        .filter(models.UniversityCourseAssignment.tenant_id == tenant_id)
        .group_by(models.UniversityCourseAssignment.course_id)
        .all()
    )
    course_assignment_map = {int(row.course_id): int(row.assignments or 0) for row in course_assignment_rows}
    course_cohort_map = {int(row.course_id): int(row.cohorts or 0) for row in course_assignment_rows}

    course_student_rows = (
        db.query(
            models.UniversityCourseAssignment.course_id.label("course_id"),
            func.count(distinct(models.UniversityStudentCourseActivity.student_id)).label("students"),
            func.sum(
                case(
                    (
                        func.lower(func.coalesce(models.UniversityStudentCourseActivity.status, ""))
                        == "completed",
                        1,
                    ),
                    else_=0,
                )
            ).label("completed"),
        )
        .join(
            models.UniversityStudentCourseActivity,
            models.UniversityStudentCourseActivity.assignment_id == models.UniversityCourseAssignment.id,
            isouter=True,
        )
        .filter(models.UniversityCourseAssignment.tenant_id == tenant_id)
        .group_by(models.UniversityCourseAssignment.course_id)
        .all()
    )
    course_students_map = {int(row.course_id): int(row.students or 0) for row in course_student_rows}
    course_completed_map = {int(row.course_id): int(row.completed or 0) for row in course_student_rows}

    student_course_bubble_data: List[Dict[str, Any]] = []
    for row in course_rows:
        course_id = int(row.id)
        assignments = int(course_assignment_map.get(course_id, 0))
        cohorts = int(course_cohort_map.get(course_id, 0))
        students = int(course_students_map.get(course_id, 0))
        completed = int(course_completed_map.get(course_id, 0))
        if assignments <= 0 and students <= 0:
            continue

        completion_rate = round((completed / students) * 100, 1) if students > 0 else 0.0
        student_course_bubble_data.append(
            {
                "id": course_id,
                "label": row.title,
                "title": row.title,
                "category": row.category,
                "students": students,
                "cohorts": cohorts,
                "assignments": assignments,
                "completed": completed,
                "completionRate": completion_rate,
                "x": max(1, cohorts),
                "y": students,
                "z": max(8, students + completed),
            }
        )
    student_course_bubble_data.sort(key=lambda item: (item["students"], item["cohorts"]), reverse=True)

    student_rows = (
        db.query(
            models.User.id.label("id"),
            models.User.first_name.label("first_name"),
            models.User.last_name.label("last_name"),
            models.User.email.label("email"),
        )
        .filter(
            models.User.tenant_id == tenant_id,
            func.lower(func.coalesce(models.User.user_type, "")).in_(tuple(STUDENT_USER_TYPES)),
        )
        .all()
    )
    student_metrics: Dict[int, Dict[str, Any]] = {}
    for row in student_rows:
        student_id = int(row.id)
        email = (row.email or "").strip()
        student_metrics[student_id] = {
            "id": student_id,
            "name": _full_name(row.first_name, row.last_name, email),
            "email": email,
            "cohortLabel": "Unassigned cohort",
            "courseTotal": 0,
            "courseCompleted": 0,
            "assessmentTotal": 0,
            "assessmentCompleted": 0,
            "progressSum": 0,
            "progressCount": 0,
            "reviewUp": 0,
            "reviewDown": 0,
            "totalAssignments": 0,
            "completedAssignments": 0,
        }

    student_cohorts_map: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    cohort_membership_rows = (
        db.query(
            models.UniversityCohortMembership.user_id.label("student_id"),
            models.UniversityCohort.id.label("cohort_id"),
            models.UniversityCohort.code.label("code"),
            models.UniversityCohort.name.label("name"),
            models.UniversityCohortMembership.joined_at.label("joined_at"),
        )
        .join(
            models.UniversityCohort,
            models.UniversityCohort.id == models.UniversityCohortMembership.cohort_id,
        )
        .filter(
            models.UniversityCohortMembership.tenant_id == tenant_id,
            models.UniversityCohort.tenant_id == tenant_id,
            func.lower(func.coalesce(models.UniversityCohortMembership.role, "")) == "student",
        )
        .all()
    )
    for row in cohort_membership_rows:
        student_id = int(row.student_id)
        if student_id not in student_metrics:
            continue
        cohort_entry = {
            "id": int(row.cohort_id),
            "label": f"{row.code} • {row.name}",
            "joinedAt": row.joined_at,
        }
        student_cohorts_map[student_id].append(cohort_entry)

    for student_id, cohorts in student_cohorts_map.items():
        if not cohorts:
            continue
        cohorts.sort(
            key=lambda entry: entry["joinedAt"] or datetime.min,
            reverse=True,
        )
        student_metrics[student_id]["cohortLabel"] = cohorts[0]["label"]

    course_performance_map: Dict[int, Dict[str, Any]] = {}
    course_activity_rows = (
        db.query(
            models.UniversityStudentCourseActivity.student_id.label("student_id"),
            models.UniversityStudentCourseActivity.status.label("status"),
            models.UniversityStudentCourseActivity.progress_percent.label("progress_percent"),
            models.UniversityCourseAssignment.course_id.label("course_id"),
            models.Course.title.label("course_title"),
        )
        .join(
            models.UniversityCourseAssignment,
            models.UniversityCourseAssignment.id == models.UniversityStudentCourseActivity.assignment_id,
        )
        .join(models.Course, models.Course.id == models.UniversityCourseAssignment.course_id)
        .filter(
            models.UniversityStudentCourseActivity.tenant_id == tenant_id,
            models.UniversityCourseAssignment.tenant_id == tenant_id,
            models.Course.tenant_id == tenant_id,
        )
        .all()
    )
    for row in course_activity_rows:
        student_id = int(row.student_id)
        metrics = student_metrics.get(student_id)
        if not metrics:
            continue
        status = str(row.status or "").strip().lower()
        progress_percent = max(0, min(100, int(row.progress_percent or 0)))

        metrics["courseTotal"] += 1
        metrics["totalAssignments"] += 1
        metrics["progressSum"] += progress_percent
        metrics["progressCount"] += 1
        if status == "completed":
            metrics["courseCompleted"] += 1
            metrics["completedAssignments"] += 1

        course_id = int(row.course_id)
        course_entry = course_performance_map.get(course_id)
        if not course_entry:
            course_entry = {
                "id": course_id,
                "label": row.course_title,
                "students": set(),
                "progressSum": 0,
                "count": 0,
                "completed": 0,
            }
            course_performance_map[course_id] = course_entry
        course_entry["students"].add(student_id)
        course_entry["progressSum"] += progress_percent
        course_entry["count"] += 1
        if status == "completed":
            course_entry["completed"] += 1

    assessment_activity_rows = (
        db.query(
            models.UniversityStudentAssessmentActivity.student_id.label("student_id"),
            models.UniversityStudentAssessmentActivity.status.label("status"),
            models.UniversityStudentAssessmentActivity.progress_percent.label("progress_percent"),
        )
        .filter(models.UniversityStudentAssessmentActivity.tenant_id == tenant_id)
        .all()
    )
    for row in assessment_activity_rows:
        student_id = int(row.student_id)
        metrics = student_metrics.get(student_id)
        if not metrics:
            continue
        status = str(row.status or "").strip().lower()
        progress_percent = max(0, min(100, int(row.progress_percent or 0)))

        metrics["assessmentTotal"] += 1
        metrics["totalAssignments"] += 1
        metrics["progressSum"] += progress_percent
        metrics["progressCount"] += 1
        if status == "completed":
            metrics["assessmentCompleted"] += 1
            metrics["completedAssignments"] += 1

    course_review_rows = (
        db.query(
            models.UniversityTeacherReview.student_id.label("student_id"),
            models.UniversityTeacherReview.reaction.label("reaction"),
        )
        .filter(models.UniversityTeacherReview.tenant_id == tenant_id)
        .all()
    )
    for row in course_review_rows:
        student_id = int(row.student_id)
        metrics = student_metrics.get(student_id)
        if not metrics:
            continue
        reaction = str(row.reaction or "").strip().lower()
        if reaction == "thumbs_up":
            metrics["reviewUp"] += 1
        elif reaction == "thumbs_down":
            metrics["reviewDown"] += 1

    assessment_review_rows = (
        db.query(
            models.UniversityTeacherAssessmentReview.student_id.label("student_id"),
            models.UniversityTeacherAssessmentReview.reaction.label("reaction"),
        )
        .filter(models.UniversityTeacherAssessmentReview.tenant_id == tenant_id)
        .all()
    )
    for row in assessment_review_rows:
        student_id = int(row.student_id)
        metrics = student_metrics.get(student_id)
        if not metrics:
            continue
        reaction = str(row.reaction or "").strip().lower()
        if reaction == "thumbs_up":
            metrics["reviewUp"] += 1
        elif reaction == "thumbs_down":
            metrics["reviewDown"] += 1

    student_comparison_data: List[Dict[str, Any]] = []
    class_performance_aggregate: Dict[int, Dict[str, Any]] = {}

    for student_id, metrics in student_metrics.items():
        course_completion = (
            round((metrics["courseCompleted"] / metrics["courseTotal"]) * 100, 1)
            if metrics["courseTotal"] > 0
            else 0.0
        )
        assessment_completion = (
            round((metrics["assessmentCompleted"] / metrics["assessmentTotal"]) * 100, 1)
            if metrics["assessmentTotal"] > 0
            else 0.0
        )
        avg_progress = (
            round(metrics["progressSum"] / metrics["progressCount"], 1)
            if metrics["progressCount"] > 0
            else 0.0
        )
        review_total = metrics["reviewUp"] + metrics["reviewDown"]
        review_score = round((metrics["reviewUp"] / review_total) * 100, 1) if review_total > 0 else 50.0

        if metrics["totalAssignments"] > 0:
            overall_score = round(
                (assessment_completion * 0.35)
                + (course_completion * 0.30)
                + (avg_progress * 0.20)
                + (review_score * 0.15),
                1,
            )
        else:
            overall_score = 0.0

        student_comparison_data.append(
            {
                "id": metrics["id"],
                "name": metrics["name"],
                "email": metrics["email"],
                "cohortLabel": metrics["cohortLabel"],
                "overallScore": overall_score,
                "courseCompletion": course_completion,
                "assessmentCompletion": assessment_completion,
                "avgProgress": avg_progress,
                "reviewScore": review_score,
                "totalAssignments": int(metrics["totalAssignments"]),
                "completedAssignments": int(metrics["completedAssignments"]),
            }
        )

        cohorts_for_student = student_cohorts_map.get(student_id, [])
        blended_completion = round((course_completion + assessment_completion) / 2, 1)
        for cohort in cohorts_for_student:
            cohort_id = int(cohort["id"])
            cohort_entry = class_performance_aggregate.get(cohort_id)
            if not cohort_entry:
                cohort_entry = {
                    "id": cohort_id,
                    "label": cohort["label"],
                    "students": set(),
                    "scoreSum": 0.0,
                    "completionSum": 0.0,
                    "count": 0,
                }
                class_performance_aggregate[cohort_id] = cohort_entry

            cohort_entry["students"].add(student_id)
            cohort_entry["scoreSum"] += overall_score
            cohort_entry["completionSum"] += blended_completion
            cohort_entry["count"] += 1

    student_comparison_data.sort(
        key=lambda item: (float(item["overallScore"]), int(item["completedAssignments"]), int(item["totalAssignments"])),
        reverse=True,
    )

    class_performance_data: List[Dict[str, Any]] = []
    for cohort_entry in class_performance_aggregate.values():
        sample_count = int(cohort_entry["count"])
        if sample_count <= 0:
            continue
        class_performance_data.append(
            {
                "id": int(cohort_entry["id"]),
                "label": cohort_entry["label"],
                "avgScore": round(float(cohort_entry["scoreSum"]) / sample_count, 1),
                "students": len(cohort_entry["students"]),
                "completionRate": round(float(cohort_entry["completionSum"]) / sample_count, 1),
            }
        )
    class_performance_data.sort(key=lambda item: float(item["avgScore"]), reverse=True)

    course_performance_data: List[Dict[str, Any]] = []
    for course_entry in course_performance_map.values():
        sample_count = int(course_entry["count"])
        if sample_count <= 0:
            continue
        completion_rate = round((int(course_entry["completed"]) / sample_count) * 100, 1)
        avg_progress = round(float(course_entry["progressSum"]) / sample_count, 1)
        avg_score = round((completion_rate * 0.55) + (avg_progress * 0.45), 1)
        course_performance_data.append(
            {
                "id": int(course_entry["id"]),
                "label": course_entry["label"],
                "avgScore": avg_score,
                "students": len(course_entry["students"]),
                "completionRate": completion_rate,
                "avgProgress": avg_progress,
            }
        )
    course_performance_data.sort(key=lambda item: float(item["avgScore"]), reverse=True)

    best_student = student_comparison_data[0] if student_comparison_data else None
    best_class = class_performance_data[0] if class_performance_data else None
    best_course = course_performance_data[0] if course_performance_data else None
    at_risk_count = sum(
        1
        for item in student_comparison_data
        if int(item["totalAssignments"]) > 0
        and (
            float(item["overallScore"]) < 45
            or ((float(item["courseCompletion"]) + float(item["assessmentCompletion"])) / 2) < 35
        )
    )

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
        'studentCohortBubbleData': student_cohort_bubble_data,
        'studentCourseBubbleData': student_course_bubble_data,
        'studentComparisonData': student_comparison_data[:40],
        'classPerformanceData': class_performance_data[:20],
        'coursePerformanceData': course_performance_data[:20],
        'comparisonInsights': {
            'bestStudent': (
                {
                    'id': int(best_student['id']),
                    'name': best_student['name'],
                    'cohortLabel': best_student['cohortLabel'],
                    'score': float(best_student['overallScore']),
                }
                if best_student
                else None
            ),
            'bestClass': (
                {
                    'id': int(best_class['id']),
                    'label': best_class['label'],
                    'avgScore': float(best_class['avgScore']),
                    'students': int(best_class['students']),
                }
                if best_class
                else None
            ),
            'bestCourse': (
                {
                    'id': int(best_course['id']),
                    'label': best_course['label'],
                    'avgScore': float(best_course['avgScore']),
                    'students': int(best_course['students']),
                }
                if best_course
                else None
            ),
            'atRiskCount': int(at_risk_count),
        },
        'recentActivity': recent_activity,
        'revenueData': [],
        'trafficSources': [],
    }
