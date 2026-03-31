from datetime import datetime, timedelta
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi_cache import FastAPICache
from sqlalchemy.orm import Session

from app.core.security import get_current_user, hash_password
from app.database import get_db
from app.models import models
from app.schemas.schemas import BatchDeleteSchema, BatchUpdateSchema, UserCreate, UserOut

router = APIRouter(prefix="/api", tags=["users"], dependencies=[Depends(get_current_user)])


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


@router.get("/users")
def list_users(
    page: int = 1,
    page_size: int = 10,
    search: Optional[str] = None,
    status: Optional[str] = None,
    date_filter: Optional[str] = None,
    user_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    normalized_status = status.strip().lower() if status else None

    query = db.query(models.User).filter(models.User.tenant_id == tenant_id)
    if search:
        query = query.filter(
            (models.User.first_name.ilike(f"%{search}%"))
            | (models.User.email.ilike(f"%{search}%"))
        )
    if user_type:
        query = query.filter(models.User.user_type == user_type)
    if normalized_status and normalized_status != "invited":
        query = query.filter(models.User.status == normalized_status)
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

    if normalized_status == "invited":
        users = query.order_by(models.User.id.desc()).all()
    else:
        users = (
            query.order_by(models.User.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
            .all()
        )

    mapped_users = []
    invited_backfill_updated = False
    for user in users:
        user_dict = {
            column.name: getattr(user, column.name)
            for column in user.__table__.columns
            if column.name not in {"password_hash", "tenant_id"}
        }
        user_dict["role"] = user.user_type
        user_dict["username"] = user.email.split("@")[0] if user.email else "user"
        user_dict["metadata"] = user.metadata_fields or {}
        if user_dict.get("status") == "pending" and (user_dict.get("metadata") or {}).get("invited"):
            user_dict["status"] = "invited"
            user.status = "invited"
            invited_backfill_updated = True
        mapped_users.append(user_dict)

    if invited_backfill_updated:
        db.commit()

    if normalized_status == "invited":
        mapped_users = [item for item in mapped_users if item.get("status") == "invited"]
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
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user_dict = {
        column.name: getattr(user, column.name)
        for column in user.__table__.columns
        if column.name not in {"password_hash", "tenant_id"}
    }
    user_dict["role"] = user.user_type
    user_dict["username"] = user.email.split("@")[0] if user.email else "user"
    user_dict["metadata"] = user.metadata_fields or {}
    return user_dict


@router.post("/users")
def create_user(
    user: UserCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    user_data = user.dict()

    password = user_data.pop("password", None)
    if password:
        user_data["password_hash"] = hash_password(password)

    existing = db.query(models.User).filter(models.User.email == user_data["email"]).first()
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
        "role": db_user.user_type,
    }


@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    user: UserCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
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
    if "password" in update_data:
        password = update_data.pop("password")
        if password:
            update_data["password_hash"] = hash_password(password)

    for key, value in update_data.items():
        setattr(db_user, key, value)

    db.commit()

    FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if db_user:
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
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")

    file_path = f"/uploads/user_{user_id}_{file.filename}"
    db_user.profile_photo_url = file_path
    db.commit()

    return {"success": True, "url": file_path}


@router.get("/candidates/{candidate_id}")
def get_candidate(
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    user = (
        db.query(models.User)
        .filter(
            models.User.id == candidate_id,
            models.User.user_type == "candidate",
            models.User.tenant_id == tenant_id,
        )
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Candidate not found")

    user_dict = {
        column.name: getattr(user, column.name)
        for column in user.__table__.columns
        if column.name not in {"password_hash", "tenant_id"}
    }
    user_dict["role"] = user.user_type
    user_dict["username"] = user.email.split("@")[0] if user.email else "user"
    user_dict["metadata"] = user.metadata_fields or {}
    return user_dict


@router.post("/candidates/{candidate_id}/regenerate-qr")
def regenerate_candidate_qr(
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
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
    magic_token = models.MagicToken(token=token, email=user.email, tenant_id=tenant_id)
    db.add(magic_token)

    metadata = dict(user.metadata_fields or {})
    metadata["magic_token"] = token
    metadata["invited"] = True
    metadata["invited_at"] = datetime.utcnow().isoformat()
    user.metadata_fields = metadata
    user.status = "invited"
    db.commit()
    return {"success": True, "token": token}


@router.post("/candidates/{candidate_id}/reset-login")
def reset_candidate_login(
    candidate_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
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
        user.metadata_fields = metadata
        db.commit()

    return {"success": True, "message": "Login access has been reset."}


@router.post("/users/batch-update")
async def batch_update_users(
    batch: BatchUpdateSchema,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    db.query(models.User).filter(
        models.User.id.in_(batch.ids),
        models.User.tenant_id == tenant_id,
    ).update(batch.data, synchronize_session=False)
    db.commit()
    await FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True, "count": len(batch.ids)}


@router.post("/users/batch-delete")
async def batch_delete_users(
    batch: BatchDeleteSchema,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    db.query(models.User).filter(
        models.User.id.in_(batch.ids),
        models.User.tenant_id == tenant_id,
    ).delete(synchronize_session=False)
    db.commit()
    await FastAPICache.clear(namespace="fastapi-cache")
    return {"success": True, "count": len(batch.ids)}
