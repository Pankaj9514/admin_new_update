from datetime import datetime, timedelta
from typing import Any, Dict
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi_cache import FastAPICache
from sqlalchemy.orm import Session

from app.core.clerk import clerk_is_configured, send_clerk_invitation
from app.core.config import settings
from app.core.mail import send_email
from app.core.security import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    create_access_token,
    ensure_user_tenant,
    get_or_create_default_tenant,
    hash_password,
    verify_password,
)
from app.database import get_db
from app.models import models
from app.schemas.schemas import LoginRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == req.email).first()

    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = ensure_user_tenant(db, user)

    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email, "tenant_id": user.tenant_id},
        expires_delta=access_token_expires,
    )

    return {
        "success": True,
        "user": {
            "id": user.id,
            "username": user.email.split("@")[0],
            "first_name": user.first_name,
            "last_name": user.last_name,
            "email": user.email,
            "role": user.user_type,
            "tenant_id": user.tenant_id,
        },
        "token": access_token,
    }


@router.post("/signup")
def signup(req: Dict[str, Any], db: Session = Depends(get_db)):
    email = req.get("email")
    password = req.get("password")
    first_name = req.get("first_name", "")
    last_name = req.get("last_name", "")

    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required")

    existing = db.query(models.User).filter(models.User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    default_tenant = get_or_create_default_tenant(db)

    new_user = models.User(
        tenant_id=default_tenant.id,
        first_name=first_name,
        last_name=last_name,
        email=email,
        password_hash=hash_password(password),
        user_type="candidate",
        status="active",
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    FastAPICache.clear(namespace="fastapi-cache")

    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": new_user.email, "tenant_id": new_user.tenant_id},
        expires_delta=access_token_expires,
    )

    return {
        "success": True,
        "token": access_token,
        "user": {
            "id": new_user.id,
            "username": new_user.email.split("@")[0],
            "email": new_user.email,
            "first_name": new_user.first_name,
            "last_name": new_user.last_name,
            "role": new_user.user_type,
            "tenant_id": new_user.tenant_id,
        },
    }


@router.post("/generate-magic-link")
def generate_magic_link(req: Dict[str, str], background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    email = req.get("email")
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")

    name_part = email.split("@")[0]
    display_name = name_part.replace(".", " ").replace("_", " ").title()

    user = db.query(models.User).filter(models.User.email == email).first()
    if user:
        user = ensure_user_tenant(db, user)
    else:
        default_tenant = get_or_create_default_tenant(db)
        user = models.User(
            tenant_id=default_tenant.id,
            first_name=display_name,
            email=email,
            user_type="candidate",
            status="active",
            password_hash=hash_password(str(uuid.uuid4())),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    token = str(uuid.uuid4())
    expires_at = datetime.utcnow() + timedelta(minutes=15)
    magic_token = models.MagicToken(token=token, email=email, tenant_id=user.tenant_id, expires_at=expires_at)
    db.add(magic_token)
    db.commit()

    login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
    email_provider = "internal_email"
    subject = "Your Magic Login Link"
    body = (
        f"Hello,\n\nUse the link below to log in to your dashboard:\n\n{login_url}\n\n"
        f"This link is for {display_name} ({email}). It expires in 15 minutes."
    )
    if clerk_is_configured():
        email_provider = "clerk"
        background_tasks.add_task(
            send_clerk_invitation,
            email,
            {
                "source": "magic_link_login",
                "invited": True,
            },
            settings.CLERK_REDIRECT_URL,
            {
                "subject": subject,
                "body": body,
                "name": display_name,
                "cta_url": login_url,
                "cta_label": "Access Dashboard",
            },
        )
    else:
        background_tasks.add_task(send_email, email, subject, body)

    return {
        "success": True,
        "token": token,
        "email_queued": True,
        "provider": email_provider,
        "message": f"Magic link process started for {email}",
    }


@router.get("/verify-magic-link")
def verify_magic_link(token: str, db: Session = Depends(get_db)):
    magic_token = (
        db.query(models.MagicToken)
        .filter(
            models.MagicToken.token == token,
            models.MagicToken.expires_at > datetime.utcnow(),
        )
        .first()
    )

    if not magic_token:
        raise HTTPException(status_code=400, detail="Invalid or expired magic link")

    user_query = db.query(models.User).filter(models.User.email == magic_token.email)
    if magic_token.tenant_id:
        user_query = user_query.filter(models.User.tenant_id == magic_token.tenant_id)
    user = user_query.first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user = ensure_user_tenant(db, user)

    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email, "tenant_id": user.tenant_id},
        expires_delta=access_token_expires,
    )

    db.delete(magic_token)
    db.commit()

    return {
        "success": True,
        "token": access_token,
        "user": {
            "id": user.id,
            "email": user.email,
            "first_name": user.first_name,
            "role": user.user_type,
            "tenant_id": user.tenant_id,
        },
    }
