import base64
import os
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any, Dict, Optional

import resend

from app.core.config import settings
from app.database import SessionLocal
from app.models import models

DEFAULT_INSTANCE_NAME = "GrowQR"
DEFAULT_PRIMARY_COLOR = "#f97316"
DEFAULT_HEADER_BG = "#1e1e2e"
FALLBACK_LOGO_FILE = "growqr_logo.png"


def _get_logo_base64() -> str:
    """Load fallback GrowQR logo as base64 for embedding in emails."""
    logo_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
        "static",
        FALLBACK_LOGO_FILE,
    )
    try:
        with open(logo_path, "rb") as handle:
            return base64.b64encode(handle.read()).decode()
    except Exception:
        return ""


def _sanitize_primary_color(value: str | None) -> str:
    color = str(value or "").strip()
    if color.startswith("#") and len(color) in {4, 7}:
        return color
    return DEFAULT_PRIMARY_COLOR


def _to_absolute_asset_url(raw_url: str | None) -> str:
    value = str(raw_url or "").strip()
    if not value:
        return ""
    if value.startswith("data:image/"):
        return value
    if value.startswith("http://") or value.startswith("https://"):
        return value

    backend_public_url = str(getattr(settings, "BACKEND_PUBLIC_URL", "") or "").strip().rstrip("/")
    if not backend_public_url:
        if settings.IS_PRODUCTION:
            return ""
        backend_public_url = "http://localhost:8000"

    normalized_path = value if value.startswith("/") else f"/{value}"
    if normalized_path.startswith("/uploads/"):
        normalized_path = f"/static{normalized_path}"
    return f"{backend_public_url}{normalized_path}"


def _resolve_email_branding(
    *,
    tenant_id: Optional[int] = None,
    branding_overrides: Optional[Dict[str, Any]] = None,
) -> Dict[str, str]:
    resolved: Dict[str, str] = {
        "instance_name": DEFAULT_INSTANCE_NAME,
        "logo_url": "",
        "primary_color": DEFAULT_PRIMARY_COLOR,
    }

    if tenant_id is not None:
        db = SessionLocal()
        try:
            config = (
                db.query(models.InstanceConfig)
                .filter(models.InstanceConfig.tenant_id == tenant_id)
                .order_by(models.InstanceConfig.id.asc())
                .first()
            )
            if config:
                name = str(config.name or "").strip()
                if name:
                    resolved["instance_name"] = name

                branding = config.branding if isinstance(config.branding, dict) else {}
                logo_url = str(branding.get("logo_url") or "").strip()
                if logo_url:
                    resolved["logo_url"] = logo_url
                resolved["primary_color"] = _sanitize_primary_color(branding.get("primary_color"))
        except Exception:
            pass
        finally:
            db.close()

    overrides = branding_overrides if isinstance(branding_overrides, dict) else {}
    if overrides:
        override_name = str(overrides.get("instance_name") or "").strip()
        override_logo = str(overrides.get("logo_url") or "").strip()
        if override_name:
            resolved["instance_name"] = override_name
        if override_logo:
            resolved["logo_url"] = override_logo
        resolved["primary_color"] = _sanitize_primary_color(overrides.get("primary_color"))

    resolved["logo_url"] = _to_absolute_asset_url(resolved.get("logo_url"))
    return resolved


def _build_html_email(
    name: str,
    body_text: str,
    cta_url: str,
    cta_label: str = "Login to Dashboard",
    *,
    instance_name: str = DEFAULT_INSTANCE_NAME,
    logo_url: str = "",
    primary_color: str = DEFAULT_PRIMARY_COLOR,
) -> str:
    """Build a tenant-branded HTML email."""
    if logo_url:
        logo_img = (
            f'<img src="{logo_url}" alt="{instance_name}" '
            'style="height:60px;max-width:220px;object-fit:contain;margin-bottom:8px;" />'
        )
    else:
        logo_b64 = _get_logo_base64()
        logo_img = (
            f'<img src="data:image/png;base64,{logo_b64}" alt="{instance_name}" style="height:60px;margin-bottom:8px;" />'
            if logo_b64
            else f'<span style="font-size:28px;font-weight:bold;color:#3b3b4f;">{instance_name}</span>'
        )

    safe_primary = _sanitize_primary_color(primary_color)

    return f"""
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f4f4f7;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f7;padding:40px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);">
        <tr>
          <td align="center" style="background:{DEFAULT_HEADER_BG};padding:32px 40px;">
            {logo_img}
          </td>
        </tr>
        <tr>
          <td style="padding:40px 40px 20px 40px;">
            <h2 style="margin:0 0 12px;color:#1e1e2e;font-size:22px;">Hello, {name}! &#128075;</h2>
            <p style="margin:0 0 24px;color:#555;font-size:15px;line-height:1.7;">{body_text}</p>
            <table cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
              <tr>
                <td align="center" style="background:{safe_primary};border-radius:8px;">
                  <a href="{cta_url}" style="display:inline-block;padding:14px 36px;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;">{cta_label}</a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 8px;color:#888;font-size:13px;">Or copy this link into your browser:</p>
            <p style="margin:0 0 24px;color:{safe_primary};font-size:12px;word-break:break-all;">{cta_url}</p>
            <hr style="border:none;border-top:1px solid #eee;margin:0 0 20px;" />
            <p style="margin:0;color:#aaa;font-size:12px;">This link is secure and unique to you. Do not share it.<br/>If you did not request this email, you can safely ignore it.</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="background:#f7f7fa;padding:20px 40px;border-top:1px solid #eee;">
            <p style="margin:0 0 4px;color:#888;font-size:12px;">Powered by</p>
            {logo_img}
            <p style="margin:8px 0 0;color:#aaa;font-size:11px;">&#169; 2026 {instance_name}. All rights reserved.</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
"""


def send_email(
    to_email: str,
    subject: str,
    body: str,
    name: str = "",
    cta_url: str = "",
    cta_label: str = "Login to Dashboard",
    tenant_id: Optional[int] = None,
    branding_overrides: Optional[Dict[str, Any]] = None,
) -> bool:
    """Send tenant-branded email via Resend or SMTP."""
    resend.api_key = settings.RESEND_API_KEY

    branding = _resolve_email_branding(tenant_id=tenant_id, branding_overrides=branding_overrides)
    html_body = _build_html_email(
        name or to_email,
        body,
        cta_url or "#",
        cta_label,
        instance_name=branding.get("instance_name", DEFAULT_INSTANCE_NAME),
        logo_url=branding.get("logo_url", ""),
        primary_color=branding.get("primary_color", DEFAULT_PRIMARY_COLOR),
    )

    if settings.RESEND_API_KEY:
        try:
            params = {
                "from": settings.SMTP_FROM,
                "to": [to_email],
                "subject": subject,
                "text": body,
                "html": html_body,
            }
            resend.Emails.send(params)
            print(f">>> Branded email sent via Resend to {to_email}")
            return True
        except Exception as exc:
            print(f"!!! Failed to send email via Resend to {to_email}: {str(exc)}")

    if not all([settings.SMTP_HOST, settings.SMTP_PORT, settings.SMTP_USER, settings.SMTP_PASSWORD]):
        print(f"!!! No Email Service configured. Log email to: {to_email}")
        print(f"!!! Login URL: {cta_url}")
        return False

    try:
        msg = MIMEMultipart("alternative")
        msg["From"] = settings.SMTP_FROM
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.attach(MIMEText(body, "plain"))
        msg.attach(MIMEText(html_body, "html"))
        server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT)
        server.starttls()
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)
        server.quit()
        print(f">>> Branded email sent via SMTP to {to_email}")
        return True
    except Exception as exc:
        print(f"!!! Failed to send email via SMTP to {to_email}: {str(exc)}")
        return False
