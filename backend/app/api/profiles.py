from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.security import get_current_admin
from app.database import get_db
from app.models import models
from app.schemas.schemas import ProfileUpdate

router = APIRouter(prefix="/api/profiles", tags=["profiles"], dependencies=[Depends(get_current_admin)])


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


@router.get('/{user_id}')
def get_user_profile(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)

    scoped_user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not scoped_user:
        raise HTTPException(status_code=404, detail="User not found")

    profile = (
        db.query(models.UserProfile)
        .filter(models.UserProfile.user_id == user_id, models.UserProfile.tenant_id == tenant_id)
        .first()
    )
    if not profile:
        profile = models.UserProfile(user_id=user_id, tenant_id=tenant_id)
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


@router.post('')
def create_or_update_profile(
    user_id: int,
    profile_data: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)

    scoped_user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not scoped_user:
        raise HTTPException(status_code=404, detail="User not found")

    profile = (
        db.query(models.UserProfile)
        .filter(models.UserProfile.user_id == user_id, models.UserProfile.tenant_id == tenant_id)
        .first()
    )
    update_dict = profile_data.dict(exclude_none=True)

    if profile:
        for key, value in update_dict.items():
            setattr(profile, key, value)
    else:
        profile = models.UserProfile(user_id=user_id, tenant_id=tenant_id, **update_dict)
        db.add(profile)

    db.commit()
    db.refresh(profile)
    return {"success": True, "profile": profile}


@router.delete('/{user_id}')
def delete_user_profile(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    profile = (
        db.query(models.UserProfile)
        .filter(models.UserProfile.user_id == user_id, models.UserProfile.tenant_id == tenant_id)
        .first()
    )
    if profile:
        db.delete(profile)
        db.commit()
    return {"success": True}
