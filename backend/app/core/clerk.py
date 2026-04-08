from typing import Any, Dict, Optional

import requests

from app.core.config import settings
from app.core.mail import send_email


def clerk_is_configured() -> bool:
    return bool(settings.CLERK_SECRET_KEY)


def send_clerk_invitation(
    email: str,
    public_metadata: Optional[Dict[str, Any]] = None,
    redirect_url: Optional[str] = None,
    fallback_email: Optional[Dict[str, Any]] = None,
    tenant_id: Optional[int] = None,
    notify: bool = True,
) -> Dict[str, Any]:
    """Send a Clerk invitation email to candidate/user."""
    if not settings.CLERK_SECRET_KEY:
        return {
            "success": False,
            "status_code": None,
            "error": "CLERK_SECRET_KEY is not configured",
        }

    payload: Dict[str, Any] = {
        "email_address": email,
        "redirect_url": redirect_url or settings.CLERK_REDIRECT_URL,
        "ignore_existing": True,
        "notify": bool(notify),
    }
    if public_metadata:
        payload["public_metadata"] = public_metadata

    try:
        response = requests.post(
            "https://api.clerk.com/v1/invitations",
            headers={
                "Authorization": f"Bearer {settings.CLERK_SECRET_KEY}",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=15,
        )
        try:
            response_data = response.json()
        except ValueError:
            response_data = {"detail": response.text}

        if response.status_code in (200, 201):
            print(f">>> Clerk invitation sent to {email}")
            return {
                "success": True,
                "status_code": response.status_code,
                "data": response_data,
            }

        print(f"!!! Clerk invitation failed for {email}: {response.status_code} {response_data}")
        if fallback_email:
            send_email(
                to_email=email,
                subject=fallback_email.get("subject", "Your Access Link"),
                body=fallback_email.get("body", ""),
                name=fallback_email.get("name", ""),
                cta_url=fallback_email.get("cta_url", ""),
                cta_label=fallback_email.get("cta_label", "Access Dashboard"),
                tenant_id=tenant_id,
            )
        return {
            "success": False,
            "status_code": response.status_code,
            "error": response_data,
        }
    except requests.RequestException as exc:
        print(f"!!! Clerk request error for {email}: {exc}")
        if fallback_email:
            send_email(
                to_email=email,
                subject=fallback_email.get("subject", "Your Access Link"),
                body=fallback_email.get("body", ""),
                name=fallback_email.get("name", ""),
                cta_url=fallback_email.get("cta_url", ""),
                cta_label=fallback_email.get("cta_label", "Access Dashboard"),
                tenant_id=tenant_id,
            )
        return {
            "success": False,
            "status_code": None,
            "error": str(exc),
        }
