import copy
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi_cache import FastAPICache
from sqlalchemy.orm import Session

from app.core.security import get_current_admin
from app.database import get_db
from app.models import models

router = APIRouter(prefix="/api", tags=["instance"], dependencies=[Depends(get_current_admin)])

BRANDING_KEYS = {"logo_url", "favicon_url", "primary_color", "secondary_color"}
SETTINGS_KEYS = {
    "support_email",
    "support_contact_name",
    "support_phone",
    "email_sender_name",
    "default_language",
    "timezone",
    "legal_terms_url",
    "legal_privacy_url",
    "notifications_enabled",
    "auto_refresh_enabled",
    "session_timeout_minutes",
}

DEFAULT_INSTANCE_NAME = "GrowQR Instance"
DEFAULT_GROWQR_DOMAIN_SUFFIX = "growqr.com"
DOMAIN_REQUEST_STATUSES = {"submitted", "in_review", "provisioning", "active", "rejected"}
ALLOWED_LOGO_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024
DOMAIN_PATTERN = re.compile(
    r"^(?=.{3,253}$)(?!-)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)

DEFAULT_BRANDING: Dict[str, Any] = {
    "logo_url": "",
    "favicon_url": "",
    "primary_color": "#f97316",
    "secondary_color": "#0f172a",
}
DEFAULT_SETTINGS: Dict[str, Any] = {
    "support_email": "",
    "support_contact_name": "",
    "support_phone": "",
    "email_sender_name": "",
    "default_language": "en",
    "timezone": "Asia/Kolkata",
    "legal_terms_url": "",
    "legal_privacy_url": "",
    "notifications_enabled": True,
    "auto_refresh_enabled": True,
    "session_timeout_minutes": 30,
}

DEFAULT_FEATURES: Dict[str, Dict[str, Any]] = {
    "platform_courses": {
        "key": "platform_courses",
        "name": "Platform Courses",
        "description": "Access shared course catalog curated by GrowQR.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Learning",
    },
    "instance_courses": {
        "key": "instance_courses",
        "name": "Instance Courses",
        "description": "Create and manage your own white-label courses.",
        "enabled": False,
        "locked": False,
        "source": "instance_admin",
        "category": "Learning",
    },
    "platform_assessments": {
        "key": "platform_assessments",
        "name": "Platform Assessments",
        "description": "Use prebuilt assessments from the central library.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Learning",
    },
    "instance_assessments": {
        "key": "instance_assessments",
        "name": "Instance Assessments",
        "description": "Create custom assessments for your learners.",
        "enabled": False,
        "locked": False,
        "source": "instance_admin",
        "category": "Learning",
    },
    "platform_roleplay": {
        "key": "platform_roleplay",
        "name": "Platform Roleplay",
        "description": "Enable guided roleplay scenarios from the platform.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Practice",
    },
    "instance_roleplay": {
        "key": "instance_roleplay",
        "name": "Instance Roleplay",
        "description": "Publish roleplay modules for your instance.",
        "enabled": False,
        "locked": False,
        "source": "instance_admin",
        "category": "Practice",
    },
    "job_matchmaking": {
        "key": "job_matchmaking",
        "name": "Job Matchmaking",
        "description": "Match users with relevant jobs based on skills.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Growth",
    },
    "ai_auto_apply": {
        "key": "ai_auto_apply",
        "name": "AI Auto Apply",
        "description": "Automate job applications with AI assistance.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Growth",
    },
    "marketplace_access": {
        "key": "marketplace_access",
        "name": "Marketplace Access",
        "description": "Enable marketplace integrations and partner tools.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Growth",
    },
    "social_branding": {
        "key": "social_branding",
        "name": "Social Branding",
        "description": "Customize social identity and brand visibility.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Community",
    },
    "community": {
        "key": "community",
        "name": "Community",
        "description": "Enable social feeds and community discussions.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Community",
    },
    "finance_payments": {
        "key": "finance_payments",
        "name": "Finance Payments",
        "description": "Turn on subscriptions, payouts, and payment flows.",
        "enabled": False,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Monetization",
    },
}


def _default_branding() -> Dict[str, Any]:
    return copy.deepcopy(DEFAULT_BRANDING)


def _default_settings() -> Dict[str, Any]:
    return copy.deepcopy(DEFAULT_SETTINGS)


def _clear_cache() -> None:
    try:
        FastAPICache.clear(namespace="fastapi-cache")
    except Exception:
        return


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


def _feature_to_dict(feature: models.InstanceFeature) -> Dict[str, Any]:
    return {
        "key": feature.key,
        "name": feature.name,
        "description": feature.description,
        "enabled": bool(feature.enabled),
        "locked": bool(feature.locked),
        "source": feature.source,
        "category": feature.category,
    }


def _feature_audit_to_dict(entry: models.FeatureToggleAuditLog) -> Dict[str, Any]:
    return {
        "id": entry.id,
        "feature_key": entry.feature_key,
        "old_enabled": bool(entry.old_enabled),
        "new_enabled": bool(entry.new_enabled),
        "changed_by_user_id": entry.changed_by_user_id,
        "reason": entry.reason,
        "created_at": _isoformat(entry.created_at),
    }


def _isoformat(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _coerce_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {"true", "1", "yes", "on", "enabled"}:
            return True
        if normalized in {"false", "0", "no", "off", "disabled"}:
            return False
    return False


def _default_domain_for_tenant(db: Session, tenant_id: int) -> str:
    tenant = db.query(models.Tenant).filter(models.Tenant.id == tenant_id).first()
    raw_slug = (tenant.slug if tenant else "").strip().lower()
    safe_slug = re.sub(r"[^a-z0-9-]", "-", raw_slug).strip("-")
    if not safe_slug:
        safe_slug = f"instance-{tenant_id}"
    return f"{safe_slug}.{DEFAULT_GROWQR_DOMAIN_SUFFIX}"


def _normalize_domain(raw_value: Any) -> str:
    value = str(raw_value or "").strip().lower()
    value = re.sub(r"^https?://", "", value)
    value = value.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0]
    if ":" in value:
        value = value.split(":", 1)[0]
    if value.startswith("www."):
        value = value[4:]
    return value


def _is_valid_domain(domain: str) -> bool:
    return bool(DOMAIN_PATTERN.fullmatch(domain))


def _domain_request_to_dict(request: models.DomainRequest | None) -> Dict[str, Any] | None:
    if not request:
        return None
    return {
        "id": request.id,
        "domain": request.domain,
        "status": request.status,
        "admin_note": request.admin_note,
        "ops_note": request.ops_note,
        "requested_by_user_id": request.requested_by_user_id,
        "submitted_at": _isoformat(request.submitted_at),
        "resolved_at": _isoformat(request.resolved_at),
        "created_at": _isoformat(request.created_at),
        "updated_at": _isoformat(request.updated_at),
    }


def _domain_payload(db: Session, tenant_id: int) -> Dict[str, Any]:
    latest_request = (
        db.query(models.DomainRequest)
        .filter(models.DomainRequest.tenant_id == tenant_id)
        .order_by(models.DomainRequest.submitted_at.desc(), models.DomainRequest.id.desc())
        .first()
    )
    active_request = (
        db.query(models.DomainRequest)
        .filter(models.DomainRequest.tenant_id == tenant_id, models.DomainRequest.status == "active")
        .order_by(models.DomainRequest.updated_at.desc(), models.DomainRequest.id.desc())
        .first()
    )
    default_domain = _default_domain_for_tenant(db, tenant_id)
    active_domain = active_request.domain if active_request else default_domain
    return {
        "default_domain": default_domain,
        "active_domain": active_domain,
        "request": _domain_request_to_dict(latest_request),
    }


def _ensure_instance_record(db: Session, tenant_id: int) -> models.InstanceConfig:
    config = (
        db.query(models.InstanceConfig)
        .filter(models.InstanceConfig.tenant_id == tenant_id)
        .order_by(models.InstanceConfig.id.asc())
        .first()
    )
    if not config:
        config = models.InstanceConfig(
            tenant_id=tenant_id,
            name=DEFAULT_INSTANCE_NAME,
            branding=_default_branding(),
            settings=_default_settings(),
        )
        db.add(config)
        db.commit()
        db.refresh(config)
        return config

    changed = False
    branding = config.branding if isinstance(config.branding, dict) else {}
    settings = config.settings if isinstance(config.settings, dict) else {}

    merged_branding = {**_default_branding(), **branding}
    merged_settings = {**_default_settings(), **settings}

    if merged_branding != branding:
        config.branding = merged_branding
        changed = True
    if merged_settings != settings:
        config.settings = merged_settings
        changed = True
    if not str(config.name or "").strip():
        config.name = DEFAULT_INSTANCE_NAME
        changed = True

    if changed:
        db.commit()
        db.refresh(config)

    return config


def _ensure_feature_rows(db: Session, tenant_id: int) -> Dict[str, models.InstanceFeature]:
    existing = {
        row.key: row
        for row in db.query(models.InstanceFeature).filter(models.InstanceFeature.tenant_id == tenant_id).all()
    }
    changed = False

    for key, default in DEFAULT_FEATURES.items():
        if key not in existing:
            row = models.InstanceFeature(
                tenant_id=tenant_id,
                key=key,
                name=str(default["name"]),
                description=str(default["description"]),
                enabled=bool(default.get("enabled", False)),
                locked=bool(default.get("locked", False)),
                source=default.get("source"),
                category=str(default["category"]),
            )
            db.add(row)
            existing[key] = row
            changed = True
        else:
            row = existing[key]
            if row.name != default["name"]:
                row.name = str(default["name"])
                changed = True
            if row.description != default["description"]:
                row.description = str(default["description"])
                changed = True
            if row.category != default["category"]:
                row.category = str(default["category"])
                changed = True
            if row.source != default.get("source"):
                row.source = default.get("source")
                changed = True
            if bool(row.locked) != bool(default.get("locked", False)):
                row.locked = bool(default.get("locked", False))
                changed = True

    if changed:
        db.commit()

    return {
        row.key: row
        for row in db.query(models.InstanceFeature).filter(models.InstanceFeature.tenant_id == tenant_id).all()
    }


def _context_payload(db: Session, tenant_id: int) -> Dict[str, Any]:
    config = _ensure_instance_record(db, tenant_id)
    features_map = _ensure_feature_rows(db, tenant_id)

    ordered_features: List[Dict[str, Any]] = []
    for key in DEFAULT_FEATURES.keys():
        row = features_map.get(key)
        if row:
            ordered_features.append(_feature_to_dict(row))

    extra_feature_keys = sorted([key for key in features_map.keys() if key not in DEFAULT_FEATURES])
    for key in extra_feature_keys:
        ordered_features.append(_feature_to_dict(features_map[key]))

    return {
        "context": {
            "instance": {
                "name": config.name,
                "branding": {**_default_branding(), **(config.branding or {})},
                "settings": {**_default_settings(), **(config.settings or {})},
            },
            "domain": _domain_payload(db, tenant_id),
            "features": ordered_features,
        }
    }


@router.get("/instance")
def get_instance(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    return _context_payload(db, tenant_id)


@router.post("/instance/logo")
async def upload_instance_logo(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    config = _ensure_instance_record(db, tenant_id)

    extension = Path(file.filename or "").suffix.strip().lower()
    if extension not in ALLOWED_LOGO_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, JPEG, and WEBP logos are supported.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Logo file is empty.")
    if len(content) > MAX_LOGO_SIZE_BYTES:
        raise HTTPException(status_code=400, detail="Logo file must be 2MB or smaller.")

    static_root = Path(__file__).resolve().parents[2] / "static"
    logo_dir = static_root / "instance-logos"
    logo_dir.mkdir(parents=True, exist_ok=True)

    next_file_name = f"tenant_{tenant_id}_{uuid4().hex}{extension}"
    next_file_path = logo_dir / next_file_name
    next_file_path.write_bytes(content)

    current_branding = {**_default_branding(), **(config.branding or {})}
    previous_logo_url = str(current_branding.get("logo_url") or "").strip()
    if "/static/instance-logos/" in previous_logo_url:
        previous_name = previous_logo_url.split("/static/instance-logos/", 1)[1].split("?", 1)[0]
        previous_file_path = logo_dir / os.path.basename(previous_name)
        if previous_file_path.exists():
            try:
                previous_file_path.unlink()
            except Exception:
                pass

    logo_url = str(request.url_for("static", path=f"instance-logos/{next_file_name}"))
    current_branding["logo_url"] = logo_url
    config.branding = current_branding
    db.add(config)
    db.commit()

    _clear_cache()
    return {
        "success": True,
        "logo_url": logo_url,
        **_context_payload(db, tenant_id),
    }


@router.get("/instance/domain-request")
def get_domain_request(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    return _domain_payload(db, tenant_id)


@router.post("/instance/domain-request")
def submit_domain_request(
    payload: Dict[str, Any],
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    config = _ensure_instance_record(db, tenant_id)

    domain = _normalize_domain(payload.get("domain") or payload.get("custom_domain"))
    if not domain or not _is_valid_domain(domain):
        raise HTTPException(status_code=400, detail="Please provide a valid custom domain.")

    admin_note = str(payload.get("note") or payload.get("admin_note") or "").strip() or None
    if admin_note and len(admin_note) > 1000:
        admin_note = admin_note[:1000]

    request = models.DomainRequest(
        tenant_id=tenant_id,
        requested_by_user_id=current_user.id,
        domain=domain,
        status="submitted",
        admin_note=admin_note,
    )
    db.add(request)

    current_settings = {**_default_settings(), **(config.settings or {})}
    current_settings["custom_domain_requested"] = domain
    current_settings["custom_domain_status"] = "submitted"
    current_settings["custom_domain_requested_at"] = datetime.utcnow().isoformat()
    if admin_note:
        current_settings["custom_domain_admin_note"] = admin_note
    config.settings = current_settings
    db.add(config)

    db.commit()
    db.refresh(request)

    _clear_cache()
    return {"success": True, **_domain_payload(db, tenant_id)}


@router.put("/instance/domain-request/{request_id}/status")
def update_domain_request_status(
    request_id: int,
    payload: Dict[str, Any],
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    config = _ensure_instance_record(db, tenant_id)

    request = (
        db.query(models.DomainRequest)
        .filter(models.DomainRequest.id == request_id, models.DomainRequest.tenant_id == tenant_id)
        .first()
    )
    if not request:
        raise HTTPException(status_code=404, detail="Domain request not found.")

    next_status = str(payload.get("status") or "").strip().lower()
    if next_status not in DOMAIN_REQUEST_STATUSES:
        raise HTTPException(status_code=400, detail=f"Status must be one of: {', '.join(sorted(DOMAIN_REQUEST_STATUSES))}")

    ops_note = str(payload.get("ops_note") or "").strip() or None
    if ops_note and len(ops_note) > 1000:
        ops_note = ops_note[:1000]

    request.status = next_status
    if ops_note is not None:
        request.ops_note = ops_note
    request.resolved_at = datetime.utcnow() if next_status in {"active", "rejected"} else None
    db.add(request)

    current_settings = {**_default_settings(), **(config.settings or {})}
    current_settings["custom_domain_requested"] = request.domain
    current_settings["custom_domain_status"] = next_status
    current_settings["custom_domain_updated_at"] = datetime.utcnow().isoformat()
    if request.ops_note:
        current_settings["custom_domain_ops_note"] = request.ops_note
    if next_status == "active":
        current_settings["custom_domain_active"] = request.domain
        current_settings["custom_domain_activated_at"] = datetime.utcnow().isoformat()
    config.settings = current_settings
    db.add(config)

    db.commit()
    db.refresh(request)

    _clear_cache()
    return {"success": True, **_domain_payload(db, tenant_id)}


@router.put("/instance")
def update_instance(
    payload: Dict[str, Any],
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    config = _ensure_instance_record(db, tenant_id)

    next_name = config.name
    if "name" in payload:
        candidate_name = str(payload.get("name") or "").strip()
        next_name = candidate_name or config.name or DEFAULT_INSTANCE_NAME

    current_branding = {**_default_branding(), **(config.branding or {})}
    nested_branding = payload.get("branding") if isinstance(payload.get("branding"), dict) else {}
    for key in BRANDING_KEYS:
        if key in nested_branding:
            current_branding[key] = nested_branding[key]
        if key in payload:
            current_branding[key] = payload[key]

    current_settings = {**_default_settings(), **(config.settings or {})}
    nested_settings = payload.get("settings") if isinstance(payload.get("settings"), dict) else {}
    for key in SETTINGS_KEYS:
        if key in nested_settings:
            current_settings[key] = nested_settings[key]
        if key in payload:
            current_settings[key] = payload[key]

    if current_settings.get("session_timeout_minutes") is not None:
        try:
            current_settings["session_timeout_minutes"] = max(5, int(current_settings["session_timeout_minutes"]))
        except (TypeError, ValueError):
            current_settings["session_timeout_minutes"] = DEFAULT_SETTINGS["session_timeout_minutes"]

    current_settings["notifications_enabled"] = bool(current_settings.get("notifications_enabled", True))
    current_settings["auto_refresh_enabled"] = bool(current_settings.get("auto_refresh_enabled", True))

    config.name = next_name
    config.branding = current_branding
    config.settings = current_settings

    db.add(config)
    db.commit()
    db.refresh(config)

    _clear_cache()
    return _context_payload(db, tenant_id)


@router.put("/instance/features/{feature_key}")
def update_feature(
    feature_key: str,
    payload: Dict[str, Any],
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_feature_rows(db, tenant_id)
    feature = (
        db.query(models.InstanceFeature)
        .filter(models.InstanceFeature.tenant_id == tenant_id, models.InstanceFeature.key == feature_key)
        .first()
    )
    if not feature:
        raise HTTPException(status_code=404, detail="Feature not found")

    if feature.locked:
        raise HTTPException(status_code=403, detail="Feature is locked")

    next_enabled = _coerce_bool(payload.get("enabled"))
    previous_enabled = bool(feature.enabled)
    reason = str(payload.get("reason") or "").strip() or None
    if reason and len(reason) > 1000:
        reason = reason[:1000]

    feature.enabled = next_enabled
    db.add(feature)
    if previous_enabled != next_enabled:
        db.add(
            models.FeatureToggleAuditLog(
                tenant_id=tenant_id,
                feature_key=feature.key,
                old_enabled=previous_enabled,
                new_enabled=next_enabled,
                changed_by_user_id=current_user.id,
                reason=reason,
            )
        )
    db.commit()
    db.refresh(feature)

    _clear_cache()
    return {"success": True, "feature": _feature_to_dict(feature)}


@router.get("/instance/features/audit")
def get_feature_toggle_audit(
    feature_key: str | None = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    capped_limit = max(1, min(int(limit), 500))

    query = db.query(models.FeatureToggleAuditLog).filter(models.FeatureToggleAuditLog.tenant_id == tenant_id)
    if feature_key:
        query = query.filter(models.FeatureToggleAuditLog.feature_key == feature_key.strip())
    rows = (
        query.order_by(models.FeatureToggleAuditLog.created_at.desc(), models.FeatureToggleAuditLog.id.desc())
        .limit(capped_limit)
        .all()
    )
    return {"total": len(rows), "items": [_feature_audit_to_dict(row) for row in rows]}
