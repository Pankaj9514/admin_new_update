from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from app.database import get_db
from app.models import models
from app.core.security import hash_password, get_current_user
from fastapi_cache import FastAPICache

router = APIRouter(tags=["dashboard"], dependencies=[Depends(get_current_user)])

@router.post('/api/admin/reset')
def reset_database(db: Session = Depends(get_db)):
    # Circular import prevention: import internally
    from app.main import seed_initial_data
    
    db.query(models.MagicToken).delete()
    db.query(models.ResumeUploadLog).delete()
    db.query(models.UserProfile).delete()
    db.query(models.UseCase).delete()
    db.query(models.Category).delete()
    db.query(models.User).delete()
    db.commit()
    
    seed_initial_data()
    
    # Invalidate cache
    FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True, "message": "Database cleared and seeded successfully"}

from sqlalchemy import func, cast, Date

@router.get('/api/dashboard/stats')
def get_dashboard_stats(db: Session = Depends(get_db)):
    # Efficient counts directly in the database
    total = db.query(func.count(models.User.id)).scalar() or 0
    active = db.query(func.count(models.User.id)).filter(models.User.status == 'active').scalar() or 0
    pending = db.query(func.count(models.User.id)).filter(models.User.status == 'pending').scalar() or 0
    inactive = total - active - pending
    
    now = datetime.now()
    thirty_days_ago = now - timedelta(days=30)
    
    # Efficient daily registration counts using group_by
    daily_results = db.query(
        cast(models.User.created_at, Date).label('day'),
        func.count(models.User.id).label('count')
    ).filter(
        models.User.created_at >= thirty_days_ago
    ).group_by(
        'day'
    ).all()
    
    daily_map = {r.day.strftime('%Y-%m-%d'): r.count for r in daily_results}
    
    users_by_day = []
    for i in range(30):
        day = now - timedelta(days=29-i)
        date_str = day.strftime('%Y-%m-%d')
        users_by_day.append({
            'date': date_str,
            'name': day.strftime('%b %d'),
            'value': daily_map.get(date_str, 0)
        })

    # Resume upload metrics (all upload attempts)
    start_of_today = now.replace(hour=0, minute=0, second=0, microsecond=0)

    daily_upload_results = db.query(
        cast(models.ResumeUploadLog.created_at, Date).label('day'),
        func.count(models.ResumeUploadLog.id).label('count')
    ).filter(
        models.ResumeUploadLog.created_at >= thirty_days_ago
    ).group_by(
        'day'
    ).all()

    daily_upload_map = {r.day.strftime('%Y-%m-%d'): r.count for r in daily_upload_results}

    resume_uploads_by_day = []
    for i in range(30):
        day = now - timedelta(days=29-i)
        date_str = day.strftime('%Y-%m-%d')
        resume_uploads_by_day.append({
            'date': date_str,
            'name': day.strftime('%b %d'),
            'value': daily_upload_map.get(date_str, 0)
        })

    resume_uploads_today = db.query(func.count(models.ResumeUploadLog.id)).filter(
        models.ResumeUploadLog.created_at >= start_of_today
    ).scalar() or 0

    resume_uploads_last_7_days = db.query(func.count(models.ResumeUploadLog.id)).filter(
        models.ResumeUploadLog.created_at >= now - timedelta(days=7)
    ).scalar() or 0

    resume_uploads_last_30_days = db.query(func.count(models.ResumeUploadLog.id)).filter(
        models.ResumeUploadLog.created_at >= thirty_days_ago
    ).scalar() or 0
    
    # Growth metrics
    first_of_this_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    first_of_last_month = (first_of_this_month - timedelta(days=1)).replace(day=1)
    
    new_this_month = db.query(func.count(models.User.id)).filter(models.User.created_at >= first_of_this_month).scalar() or 0
    new_last_month = db.query(func.count(models.User.id)).filter(
        models.User.created_at >= first_of_last_month,
        models.User.created_at < first_of_this_month
    ).scalar() or 0
    
    new_this_week = db.query(func.count(models.User.id)).filter(models.User.created_at >= now - timedelta(days=7)).scalar() or 0
    
    growth = ((total - new_this_month) / (total - new_this_month - target_month_count) * 100) if False else 0 # Dummy for now
    # More accurate growth: (current - last) / last
    growth = ((new_this_month - new_last_month) / new_last_month * 100) if new_last_month > 0 else 0
    
    return {
        'totalUsers': total,
        'activeUsers': active,
        'pendingUsers': pending,
        'inactiveUsers': inactive,
        'totalCategories': db.query(func.count(models.Category.id)).scalar() or 0,
        'totalUseCases': db.query(func.count(models.UseCase.id)).scalar() or 0,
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
        'revenueData': [],
        'trafficSources': []
    }
