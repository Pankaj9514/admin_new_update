import jwt
from datetime import datetime, timedelta
from typing import Optional
from passlib.context import CryptContext
from fastapi.security import OAuth2PasswordBearer
from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.database import get_db
from app.models import models
from app.core.config import settings

# Security configuration
SECRET_KEY = settings.SECRET_KEY
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 hours
PASSWORD_MIN_LENGTH = 8
PASSWORD_POLICY_MESSAGE = (
    "Password must be at least 8 characters and include uppercase, lowercase, number, and special character."
)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/auth/login")
ADMIN_USER_TYPE = "admin"
PRINCIPAL_USER_TYPE = "principal"
TEACHER_USER_TYPE = "teacher"
STAFF_USER_TYPES = {ADMIN_USER_TYPE, PRINCIPAL_USER_TYPE, TEACHER_USER_TYPE}

DEFAULT_TENANT_SLUG = "default"
DEFAULT_TENANT_NAME = "Default University"

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def enforce_password_policy(password: str) -> None:
    raw_password = str(password or "")
    if len(raw_password) < PASSWORD_MIN_LENGTH:
        raise HTTPException(status_code=400, detail=PASSWORD_POLICY_MESSAGE)

    has_upper = any(char.isupper() for char in raw_password)
    has_lower = any(char.islower() for char in raw_password)
    has_digit = any(char.isdigit() for char in raw_password)
    has_special = any(not char.isalnum() for char in raw_password)

    if not (has_upper and has_lower and has_digit and has_special):
        raise HTTPException(status_code=400, detail=PASSWORD_POLICY_MESSAGE)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def get_or_create_default_tenant(db: Session) -> models.Tenant:
    tenant = db.query(models.Tenant).filter(models.Tenant.slug == DEFAULT_TENANT_SLUG).first()
    if tenant:
        return tenant

    tenant = models.Tenant(name=DEFAULT_TENANT_NAME, slug=DEFAULT_TENANT_SLUG, is_active=True)
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    return tenant


def ensure_user_tenant(db: Session, user: models.User) -> models.User:
    if user.tenant_id:
        return user
    default_tenant = get_or_create_default_tenant(db)
    user.tenant_id = default_tenant.id
    db.add(user)
    db.commit()
    db.refresh(user)
    return user

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise credentials_exception
    except jwt.PyJWTError:
        raise credentials_exception
        
    normalized_email = str(email or "").strip().lower()
    user = (
        db.query(models.User)
        .filter(func.lower(func.coalesce(models.User.email, "")) == normalized_email)
        .first()
    )
    if user is None:
        raise credentials_exception
    return ensure_user_tenant(db, user)


def get_current_tenant_id(current_user: models.User = Depends(get_current_user)) -> int:
    return int(current_user.tenant_id)


def is_admin_user(user: models.User | None) -> bool:
    if not user:
        return False
    return str(user.user_type or "").strip().lower() == ADMIN_USER_TYPE


def is_staff_user(user: models.User | None) -> bool:
    if not user:
        return False
    return str(user.user_type or "").strip().lower() in STAFF_USER_TYPES


def _tenant_has_admin(db: Session, tenant_id: int, exclude_user_id: int | None = None) -> bool:
    query = db.query(models.User.id).filter(
        models.User.tenant_id == tenant_id,
        func.lower(func.coalesce(models.User.user_type, "")) == ADMIN_USER_TYPE,
    )
    if exclude_user_id is not None:
        query = query.filter(models.User.id != exclude_user_id)
    return query.first() is not None


def ensure_tenant_admin_exists(db: Session, user: models.User) -> models.User:
    """
    Bootstrap fallback:
    If a tenant has no admin at all, promote the current authenticated user to admin.
    This prevents complete admin lockout for dashboard/settings APIs.
    """
    user = ensure_user_tenant(db, user)
    if is_admin_user(user):
        return user
    if _tenant_has_admin(db, int(user.tenant_id), exclude_user_id=int(user.id)):
        return user

    user.user_type = ADMIN_USER_TYPE
    if str(user.status or "").strip().lower() in {"invited", "pending", "inactive", "expired"}:
        user.status = "active"
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def get_current_admin(
    current_user: models.User = Depends(get_current_user),
) -> models.User:
    if not is_admin_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access is required for this resource",
        )
    return current_user


def get_current_staff(
    current_user: models.User = Depends(get_current_user),
) -> models.User:
    if not is_staff_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff access is required for this resource",
        )
    return current_user
