from datetime import datetime, timedelta
from typing import Any, Dict
import uuid
import re

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi_cache import FastAPICache
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.clerk import clerk_is_configured, send_clerk_invitation
from app.core.config import settings
from app.core.mail import send_email
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    create_access_token,
    enforce_password_policy,
    ensure_user_tenant,
    get_current_admin,
    get_or_create_default_tenant,
    hash_password,
    verify_password,
)
from app.database import get_db
from app.models import models
from app.schemas.schemas import LoginRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])
STUDENT_USER_TYPE = "student"
LEGACY_STUDENT_USER_TYPE = "candidate"

# BRD v2 requires magic links to remain valid for 7 days.
MAGIC_TOKEN_TTL_DAYS = 7
MAGIC_TOKEN_TTL_MINUTES = MAGIC_TOKEN_TTL_DAYS * 24 * 60
PASSWORD_RESET_TTL_MINUTES = 30
EMAIL_VERIFICATION_TTL_MINUTES = 24 * 60


def _clear_cache() -> None:
    try:
        FastAPICache.clear(namespace="fastapi-cache")
    except Exception:
        return


def _normalize_email(raw_email: str | None) -> str:
    return str(raw_email or "").strip().lower()


def _has_internal_email_service() -> bool:
    if bool(settings.RESEND_API_KEY):
        return True
    return bool(
        settings.SMTP_HOST
        and settings.SMTP_PORT
        and settings.SMTP_USER
        and settings.SMTP_PASSWORD
    )


def _to_auth_user_payload(user: models.User) -> Dict[str, Any]:
    normalized_user_type = str(user.user_type or "").strip().lower()
    public_user_type = STUDENT_USER_TYPE if normalized_user_type in {STUDENT_USER_TYPE, LEGACY_STUDENT_USER_TYPE} else normalized_user_type
    return {
        "id": user.id,
        "username": user.email.split("@")[0] if user.email else "user",
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "role": public_user_type,
        "user_type": public_user_type,
        "tenant_id": user.tenant_id,
    }


def _issue_access_token(user: models.User) -> str:
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    return create_access_token(
        data={"sub": user.email, "tenant_id": user.tenant_id},
        expires_delta=access_token_expires,
    )


def _create_magic_token(
    db: Session,
    *,
    email: str,
    tenant_id: int | None,
    expires_in_minutes: int = MAGIC_TOKEN_TTL_MINUTES,
) -> str:
    token = str(uuid.uuid4())
    expires_at = datetime.utcnow() + timedelta(minutes=expires_in_minutes)
    db.add(models.MagicToken(token=token, email=email, tenant_id=tenant_id, expires_at=expires_at))
    return token


def _get_valid_magic_token(db: Session, token: str, invalid_detail: str) -> models.MagicToken:
    magic_token = (
        db.query(models.MagicToken)
        .filter(
            models.MagicToken.token == token,
            models.MagicToken.expires_at > datetime.utcnow(),
        )
        .first()
    )
    if not magic_token:
        raise HTTPException(status_code=400, detail=invalid_detail)
    return magic_token


def _user_from_magic_token(db: Session, magic_token: models.MagicToken) -> models.User | None:
    normalized_email = _normalize_email(magic_token.email)
    user_query = db.query(models.User).filter(
        func.lower(func.coalesce(models.User.email, "")) == normalized_email
    )
    if magic_token.tenant_id:
        user_query = user_query.filter(models.User.tenant_id == magic_token.tenant_id)
    return user_query.first()


def _users_by_email(db: Session, email: str):
    normalized_email = _normalize_email(email)
    return (
        db.query(models.User)
        .filter(func.lower(func.coalesce(models.User.email, "")) == normalized_email)
        .order_by(models.User.id.desc())
    )


def _latest_user_by_email(db: Session, email: str) -> models.User | None:
    return _users_by_email(db, email).first()


def _find_login_user(db: Session, email: str, password: str) -> models.User | None:
    for candidate in _users_by_email(db, email).all():
        if candidate.password_hash and verify_password(password, candidate.password_hash):
            return candidate
    return None


def _queue_magic_email(
    *,
    background_tasks: BackgroundTasks,
    email: str,
    display_name: str,
    token: str,
    subject: str,
    body: str,
    cta_url: str,
    source: str,
    tenant_id: int | None,
) -> str:
    internal_email_available = _has_internal_email_service()
    if internal_email_available:
        background_tasks.add_task(send_email, email, subject, body, display_name, cta_url, "Access Dashboard", tenant_id)

    email_provider = "internal_email" if internal_email_available else "none"
    if clerk_is_configured():
        # If internal email is available, Clerk stays as identity/record layer only (notify=false).
        # If internal email is unavailable, Clerk should send the actual invite email (notify=true).
        notify_via_clerk = not internal_email_available
        email_provider = "clerk_and_internal_email" if internal_email_available else "clerk"
        background_tasks.add_task(
            send_clerk_invitation,
            email,
            {"source": source, "invited": True},
            settings.CLERK_REDIRECT_URL,
            None,
            tenant_id,
            notify_via_clerk,
        )
    elif not internal_email_available:
        # No provider available; keep behavior explicit for diagnostics.
        background_tasks.add_task(send_email, email, subject, body, display_name, cta_url, "Access Dashboard", tenant_id)
    return email_provider


def _candidate_status_after_magic_click(user: models.User) -> str:
    onboarding = dict(user.onboarding or {})
    if bool(onboarding.get("onboarding_completed")):
        return "active"
    try:
        onboarding_step = int(onboarding.get("onboarding_step") or 0)
    except (TypeError, ValueError):
        onboarding_step = 0
    return "in_progress" if onboarding_step > 0 else "activated"


def _is_student_user(user: models.User | None) -> bool:
    if not user:
        return False
    normalized = str(user.user_type or "").strip().lower()
    return normalized in {STUDENT_USER_TYPE, LEGACY_STUDENT_USER_TYPE}


def _tenant_has_admin(db: Session, tenant_id: int, *, exclude_user_id: int | None = None) -> bool:
    query = db.query(models.User.id).filter(
        models.User.tenant_id == tenant_id,
        func.lower(func.coalesce(models.User.user_type, "")) == "admin",
    )
    if exclude_user_id is not None:
        query = query.filter(models.User.id != exclude_user_id)
    return query.first() is not None


def _build_unique_tenant_slug(db: Session, seed: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (seed or "").strip().lower()).strip("-")
    if not base:
        base = f"tenant-{uuid.uuid4().hex[:8]}"
    slug = base
    counter = 1
    while db.query(models.Tenant.id).filter(models.Tenant.slug == slug).first():
        slug = f"{base}-{counter}"
        counter += 1
    return slug


def _create_signup_tenant(db: Session, *, email: str, first_name: str, last_name: str) -> models.Tenant:
    email_prefix = email.split("@")[0] if email else "tenant"
    display_name = (f"{first_name} {last_name}").strip() or email_prefix
    slug_seed = display_name or email_prefix
    tenant = models.Tenant(
        name=f"{display_name} Workspace",
        slug=_build_unique_tenant_slug(db, slug_seed),
        is_active=True,
    )
    db.add(tenant)
    db.flush()
    return tenant


def _ensure_admin_login_access(db: Session, user: models.User) -> models.User:
    """
    Product requirement (demo/admin mode):
    any authenticated signup/login user should land as admin with full dashboard access.
    """
    user = ensure_user_tenant(db, user)
    normalized_type = str(user.user_type or "").strip().lower()
    if normalized_type == "admin":
        if str(user.status or "").strip().lower() != "active":
            user.status = "active"
            db.add(user)
            db.commit()
            db.refresh(user)
        return user

    tenant_id = int(user.tenant_id)
    if _tenant_has_admin(db, tenant_id, exclude_user_id=int(user.id)):
        # Preserve single-admin-per-tenant DB rule by giving this user a dedicated tenant.
        new_tenant = _create_signup_tenant(
            db,
            email=str(user.email or ""),
            first_name=str(user.first_name or ""),
            last_name=str(user.last_name or ""),
        )
        user.tenant_id = int(new_tenant.id)

    user.user_type = "admin"
    user.status = "active"
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/login")
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(
        request,
        bucket="auth:login",
        max_requests=settings.AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS,
        window_seconds=settings.AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    )
    normalized_email = _normalize_email(req.email)
    user = _find_login_user(db, normalized_email, req.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = _ensure_admin_login_access(db, user)
    user = _ensure_admin_login_access(db, user)
    access_token = _issue_access_token(user)

    return {
        "success": True,
        "user": _to_auth_user_payload(user),
        "token": access_token,
    }


@router.post("/signup")
def signup(req: Dict[str, Any], db: Session = Depends(get_db)):
    email = _normalize_email(req.get("email"))
    password = req.get("password")
    first_name = req.get("first_name", "")
    last_name = req.get("last_name", "")

    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required")
    enforce_password_policy(str(password))

    default_tenant = get_or_create_default_tenant(db)
    tenant_for_signup = default_tenant
    if _tenant_has_admin(db, int(default_tenant.id)):
        tenant_for_signup = _create_signup_tenant(
            db,
            email=email,
            first_name=str(first_name or ""),
            last_name=str(last_name or ""),
        )

    existing = (
        db.query(models.User)
        .filter(
            models.User.tenant_id == int(tenant_for_signup.id),
            func.lower(func.coalesce(models.User.email, "")) == email,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered in this instance")

    # Requirement: direct signup should always create an admin account
    # and never depend on existing admin presence in tenant.
    user_type = "admin"

    new_user = models.User(
        tenant_id=tenant_for_signup.id,
        first_name=first_name,
        last_name=last_name,
        email=email,
        password_hash=hash_password(password),
        user_type=user_type,
        status="active",
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    _clear_cache()
    access_token = _issue_access_token(new_user)

    return {
        "success": True,
        "token": access_token,
        "user": _to_auth_user_payload(new_user),
    }


@router.post("/generate-magic-link")
def generate_magic_link(
    req: Dict[str, str],
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        request,
        bucket="auth:generate_magic_link",
        max_requests=settings.AUTH_MAGIC_LINK_RATE_LIMIT_MAX_REQUESTS,
        window_seconds=settings.AUTH_MAGIC_LINK_RATE_LIMIT_WINDOW_SECONDS,
    )
    email = _normalize_email(req.get("email"))
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")

    name_part = email.split("@")[0]
    display_name = name_part.replace(".", " ").replace("_", " ").title()

    user = _latest_user_by_email(db, email)
    if user:
        user = ensure_user_tenant(db, user)
    else:
        default_tenant = get_or_create_default_tenant(db)
        user = models.User(
            tenant_id=default_tenant.id,
            first_name=display_name,
            email=email,
            user_type=STUDENT_USER_TYPE,
            status="invited",
            password_hash=hash_password(str(uuid.uuid4())),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    token = _create_magic_token(db, email=email, tenant_id=user.tenant_id, expires_in_minutes=MAGIC_TOKEN_TTL_MINUTES)
    if _is_student_user(user) and (user.status or "").strip().lower() != "active":
        metadata = dict(user.metadata_fields or {})
        invited_at = datetime.utcnow()
        metadata["magic_token"] = token
        metadata["invited"] = True
        metadata["invited_at"] = invited_at.isoformat()
        metadata["magic_link_expires_at"] = (invited_at + timedelta(days=MAGIC_TOKEN_TTL_DAYS)).isoformat()
        metadata.pop("magic_link_clicked_at", None)
        metadata.pop("activated_at", None)
        metadata.pop("magic_link_expired_at", None)
        user.metadata_fields = metadata
        user.status = "invited"
        db.add(user)
    db.commit()

    login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
    subject = "Your Magic Login Link"
    body = (
        f"Hello,\n\nUse the link below to log in to your dashboard:\n\n{login_url}\n\n"
        f"This link is for {display_name} ({email}). It expires in {MAGIC_TOKEN_TTL_DAYS} days."
    )
    email_provider = _queue_magic_email(
        background_tasks=background_tasks,
        email=email,
        display_name=display_name,
        token=token,
        subject=subject,
        body=body,
        cta_url=login_url,
        source="magic_link_login",
        tenant_id=int(user.tenant_id) if user.tenant_id is not None else None,
    )

    response: Dict[str, Any] = {
        "success": True,
        "email_queued": True,
        "provider": email_provider,
        "message": f"Magic link process started for {email}",
    }
    # Only expose raw token/link when explicitly enabled for local debugging.
    if settings.EXPOSE_MAGIC_LINK_TOKEN:
        response["token"] = token
        response["login_url"] = login_url

    return response


@router.post("/forgot-password")
def forgot_password(
    req: Dict[str, str],
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        request,
        bucket="auth:forgot_password",
        max_requests=settings.AUTH_FORGOT_PASSWORD_RATE_LIMIT_MAX_REQUESTS,
        window_seconds=settings.AUTH_FORGOT_PASSWORD_RATE_LIMIT_WINDOW_SECONDS,
    )
    email = _normalize_email(req.get("email"))
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")

    user = _latest_user_by_email(db, email)
    if not user:
        return {
            "success": True,
            "message": "If an account exists with this email, you will receive a reset link.",
        }

    user = ensure_user_tenant(db, user)
    display_name = (user.first_name or user.email.split("@")[0] if user.email else "User").strip()
    reset_token = _create_magic_token(
        db,
        email=user.email,
        tenant_id=user.tenant_id,
        expires_in_minutes=PASSWORD_RESET_TTL_MINUTES,
    )
    db.commit()

    reset_url = f"{settings.FRONTEND_URL}/reset-password?token={reset_token}"
    subject = "Reset your password"
    body = (
        f"Hello {display_name},\n\nUse the link below to reset your password:\n\n{reset_url}\n\n"
        "This link expires in 30 minutes."
    )
    background_tasks.add_task(
        send_email,
        user.email,
        subject,
        body,
        display_name,
        reset_url,
        "Reset Password",
        int(user.tenant_id) if user.tenant_id is not None else None,
    )

    response: Dict[str, Any] = {
        "success": True,
        "message": "If an account exists with this email, you will receive a reset link.",
    }
    if settings.EXPOSE_MAGIC_LINK_TOKEN:
        response["reset_token"] = reset_token
        response["email"] = user.email
        response["first_name"] = display_name
    return response


@router.post("/reset-password")
def reset_password(req: Dict[str, str], request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(
        request,
        bucket="auth:reset_password",
        max_requests=settings.AUTH_RESET_PASSWORD_RATE_LIMIT_MAX_REQUESTS,
        window_seconds=settings.AUTH_RESET_PASSWORD_RATE_LIMIT_WINDOW_SECONDS,
    )
    reset_token = (req.get("reset_token") or "").strip()
    new_password = (req.get("new_password") or req.get("password") or "").strip()

    if not reset_token:
        raise HTTPException(status_code=400, detail="Reset token is required")
    if not new_password:
        raise HTTPException(status_code=400, detail="New password is required")
    enforce_password_policy(new_password)

    magic_token = _get_valid_magic_token(db, reset_token, "Invalid or expired reset link")

    user = _user_from_magic_token(db, magic_token)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user = ensure_user_tenant(db, user)
    user.password_hash = hash_password(new_password)
    db.add(user)
    db.delete(magic_token)
    db.commit()

    _clear_cache()
    return {"success": True, "message": "Password updated successfully"}


@router.post("/resend-verification")
def resend_verification(
    req: Dict[str, str],
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        request,
        bucket="auth:resend_verification",
        max_requests=settings.AUTH_RESEND_VERIFICATION_RATE_LIMIT_MAX_REQUESTS,
        window_seconds=settings.AUTH_RESEND_VERIFICATION_RATE_LIMIT_WINDOW_SECONDS,
    )
    email = _normalize_email(req.get("email"))
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")

    user = _latest_user_by_email(db, email)
    if not user:
        return {"success": True, "message": "If an account exists, a verification email has been sent."}

    user = ensure_user_tenant(db, user)
    display_name = (user.first_name or user.email.split("@")[0] if user.email else "User").strip()
    verification_token = _create_magic_token(
        db,
        email=user.email,
        tenant_id=user.tenant_id,
        expires_in_minutes=EMAIL_VERIFICATION_TTL_MINUTES,
    )
    db.commit()

    verify_url = f"{settings.FRONTEND_URL}/verify-email?token={verification_token}&email={user.email}"
    subject = "Verify your email"
    body = (
        f"Hello {display_name},\n\nUse the link below to verify your email and continue:\n\n{verify_url}\n\n"
        "This link expires in 24 hours."
    )
    background_tasks.add_task(
        send_email,
        user.email,
        subject,
        body,
        display_name,
        verify_url,
        "Verify Email",
        int(user.tenant_id) if user.tenant_id is not None else None,
    )

    response: Dict[str, Any] = {
        "success": True,
        "message": "If an account exists, a verification email has been sent.",
    }
    if settings.EXPOSE_MAGIC_LINK_TOKEN:
        response["verification_token"] = verification_token
        response["first_name"] = display_name or "User"
    return response


@router.get("/verify-magic-link")
def verify_magic_link(token: str, db: Session = Depends(get_db)):
    magic_token = db.query(models.MagicToken).filter(models.MagicToken.token == token).first()
    if not magic_token:
        raise HTTPException(status_code=400, detail="Invalid or expired magic link")

    now = datetime.utcnow()
    is_expired = bool(magic_token.expires_at and magic_token.expires_at <= now)

    user = _user_from_magic_token(db, magic_token)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user = ensure_user_tenant(db, user)

    if is_expired:
        if _is_student_user(user):
            metadata = dict(user.metadata_fields or {})
            metadata["magic_link_expired_at"] = now.isoformat()
            user.metadata_fields = metadata
            if (user.status or "").strip().lower() in {"invited", "activated", "in_progress"}:
                user.status = "expired"
            db.add(user)
        db.delete(magic_token)
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid or expired magic link")

    if _is_student_user(user):
        metadata = dict(user.metadata_fields or {})
        metadata["magic_link_clicked_at"] = now.isoformat()
        metadata["activated_at"] = now.isoformat()
        metadata.pop("magic_link_expired_at", None)
        user.metadata_fields = metadata
        user.status = _candidate_status_after_magic_click(user)
        db.add(user)

    access_token = _issue_access_token(user)

    db.delete(magic_token)
    db.commit()

    return {
        "success": True,
        "token": access_token,
        "user": _to_auth_user_payload(user),
    }


@router.get("/verify-email")
def verify_email(token: str, db: Session = Depends(get_db)):
    magic_token = _get_valid_magic_token(db, token, "Invalid or expired verification link")

    user = _user_from_magic_token(db, magic_token)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user = _ensure_admin_login_access(db, user)
    access_token = _issue_access_token(user)

    db.delete(magic_token)
    db.commit()

    return {
        "success": True,
        "token": access_token,
        "user": _to_auth_user_payload(user),
    }


@router.post("/generate-token/{user_id}")
def generate_token_for_user(
    user_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = int(current_user.tenant_id)
    user = (
        db.query(models.User)
        .filter(models.User.id == user_id, models.User.tenant_id == tenant_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    token = _create_magic_token(db, email=user.email, tenant_id=tenant_id, expires_in_minutes=MAGIC_TOKEN_TTL_MINUTES)

    metadata = dict(user.metadata_fields or {})
    invited_at = datetime.utcnow()
    metadata["magic_token"] = token
    metadata["invited"] = True
    metadata["invited_at"] = invited_at.isoformat()
    metadata["magic_link_expires_at"] = (invited_at + timedelta(days=MAGIC_TOKEN_TTL_DAYS)).isoformat()
    metadata.pop("magic_link_clicked_at", None)
    metadata.pop("activated_at", None)
    metadata.pop("magic_link_expired_at", None)
    user.metadata_fields = metadata
    user.status = "invited"
    db.add(user)
    db.commit()

    login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
    display_name = ((user.first_name or user.email.split("@")[0]) if user.email else "User").strip()
    subject = "Your Magic Login Link"
    body = (
        f"Hello {display_name},\n\nUse the link below to log in to your dashboard:\n\n{login_url}\n\n"
        f"This link expires in {MAGIC_TOKEN_TTL_DAYS} days."
    )
    email_provider = _queue_magic_email(
        background_tasks=background_tasks,
        email=user.email,
        display_name=display_name,
        token=token,
        subject=subject,
        body=body,
        cta_url=login_url,
        source="admin_generated_magic_link",
        tenant_id=int(user.tenant_id) if user.tenant_id is not None else None,
    )

    _clear_cache()
    response: Dict[str, Any] = {
        "success": True,
        "user_id": user.id,
        "provider": email_provider,
        "message": "Magic login link regenerated and sent.",
    }
    if settings.EXPOSE_MAGIC_LINK_TOKEN:
        response["token"] = token
        response["login_url"] = login_url
    return response
