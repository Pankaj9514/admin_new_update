import copy
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from fastapi_cache import FastAPICache
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models import models

router = APIRouter(prefix="/api", tags=["instance"], dependencies=[Depends(get_current_user)])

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
        "enabled": True,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Learning",
    },
    "instance_courses": {
        "key": "instance_courses",
        "name": "Instance Courses",
        "description": "Create and manage your own white-label courses.",
        "enabled": True,
        "locked": False,
        "source": "instance_admin",
        "category": "Learning",
    },
    "platform_assessments": {
        "key": "platform_assessments",
        "name": "Platform Assessments",
        "description": "Use prebuilt assessments from the central library.",
        "enabled": True,
        "locked": False,
        "source": "growqr_super_admin",
        "category": "Learning",
    },
    "instance_assessments": {
        "key": "instance_assessments",
        "name": "Instance Assessments",
        "description": "Create custom assessments for your learners.",
        "enabled": True,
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
        "enabled": True,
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
        "enabled": True,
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
            "features": ordered_features,
        }
    }


@router.get("/instance")
def get_instance(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    tenant_id = _tenant_id_from_user(current_user)
    return _context_payload(db, tenant_id)


@router.put("/instance")
def update_instance(
    payload: Dict[str, Any],
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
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
    current_user: models.User = Depends(get_current_user),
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

    feature.enabled = bool(payload.get("enabled"))
    db.add(feature)
    db.commit()
    db.refresh(feature)

    _clear_cache()
    return {"success": True, "feature": _feature_to_dict(feature)}
