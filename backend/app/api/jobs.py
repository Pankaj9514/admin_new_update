from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
import csv
import os
import re
import uuid
from datetime import datetime, timedelta
from io import StringIO
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from typing import List

from app.database import get_db
from app.models import models
from app.core.mail import send_email
from app.core.clerk import send_clerk_invitation, clerk_is_configured
from app.core.config import settings
from app.core.resume_parser import ResumeParser
from app.core.security import get_current_admin
from fastapi_cache import FastAPICache

router = APIRouter(prefix="/api/resumes", tags=["jobs"], dependencies=[Depends(get_current_admin)])


def _has_internal_email_service() -> bool:
    if bool(settings.RESEND_API_KEY):
        return True
    return bool(
        settings.SMTP_HOST
        and settings.SMTP_PORT
        and settings.SMTP_USER
        and settings.SMTP_PASSWORD
    )


@router.post('/bulk-upload')
async def bulk_resume_upload(
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = int(current_user.tenant_id)
    results = []
    seen_emails_in_request: set[str] = set()

    upload_dir = os.path.join("static", "resumes")
    os.makedirs(upload_dir, exist_ok=True)

    def add_upload_log(
        filename: str,
        status: str,
        candidate_name: str = None,
        email: str = None,
        error_message: str = None,
    ) -> None:
        db.add(models.ResumeUploadLog(
            tenant_id=tenant_id,
            filename=filename,
            candidate_name=candidate_name,
            email=email,
            status=status,
            error_message=error_message,
        ))

    def split_location(address: str):
        if not address:
            return "", "", ""
        normalized = " ".join(address.replace("\n", " ").split())
        parts = [p.strip() for p in normalized.split(",") if p.strip()]
        if len(parts) >= 3:
            return parts[-3], parts[-2], parts[-1]
        if len(parts) == 2:
            return parts[0], parts[1], ""
        if len(parts) == 1:
            return parts[0], "", ""
        return "", "", ""

    def split_name(full_name: str) -> tuple[str, str]:
        cleaned = ResumeParser.clean_name(full_name)
        if not cleaned:
            return "", ""
        chunks = cleaned.split()
        if len(chunks) == 1:
            return chunks[0], ""
        return chunks[0], " ".join(chunks[1:])

    def validate_email(raw_email: str | None) -> str | None:
        if not raw_email:
            return None
        email = raw_email.strip().lower()
        return email if re.fullmatch(ResumeParser.EMAIL_PATTERN, email) else None

    def parse_csv_rows(file_content: bytes, source_filename: str) -> list[dict]:
        try:
            decoded = file_content.decode("utf-8-sig")
        except UnicodeDecodeError:
            decoded = file_content.decode("latin-1")

        reader = csv.DictReader(StringIO(decoded))
        if not reader.fieldnames:
            raise ValueError("CSV must include a header row.")

        records = []
        for row_index, row in enumerate(reader, start=2):
            normalized = {
                (key or "").strip().lower(): (value or "").strip()
                for key, value in row.items()
            }

            name = (
                normalized.get("candidate_name")
                or normalized.get("name")
                or normalized.get("full_name")
                or normalized.get("full name")
                or ""
            )
            if not name:
                first = normalized.get("first_name") or normalized.get("first name") or ""
                last = normalized.get("last_name") or normalized.get("last name") or ""
                name = f"{first} {last}".strip()

            email = (
                normalized.get("email")
                or normalized.get("email_address")
                or normalized.get("email address")
                or ""
            )

            records.append({
                "filename": f"{source_filename} [row {row_index}]",
                "candidate_name": name,
                "email": email,
                "phone": normalized.get("phone") or normalized.get("mobile") or "",
                "address": normalized.get("address") or "",
                "resume_content": None,
            })
        return records

    def send_invite_email(email: str, display_name: str, token: str, candidate_id: int):
        login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
        subject = "Dashboard Login Link"
        body = (
            f"Hello {display_name},\n\n"
            f"Your profile has been added. Use the link below to access your dashboard:\n\n{login_url}\n\n"
            f"Email: {email}"
        )
        internal_email_available = _has_internal_email_service()
        if internal_email_available:
            background_tasks.add_task(
                send_email,
                email,
                subject,
                body,
                display_name,
                login_url,
                "Access Dashboard",
                tenant_id,
            )
        if clerk_is_configured():
            background_tasks.add_task(
                send_clerk_invitation,
                email,
                {
                    "source": "resume_upload",
                    "invited": True,
                    "candidate_id": candidate_id,
                },
                settings.CLERK_REDIRECT_URL,
                None,
                tenant_id,
                not internal_email_available,
            )
        elif not internal_email_available:
            # Ensure visibility in logs when no email provider is configured.
            background_tasks.add_task(
                send_email,
                email,
                subject,
                body,
                display_name,
                login_url,
                "Access Dashboard",
                tenant_id,
            )

    for file in files:
        filename = file.filename or "upload"
        lower_filename = filename.lower()
        content = await file.read()

        records_to_process: list[dict] = []
        if lower_filename.endswith(".pdf"):
            if not content.startswith(b"%PDF-"):
                error_message = "Invalid PDF file content."
                results.append({"filename": filename, "status": "failed", "error": error_message, "email_sent": False})
                add_upload_log(filename=filename, status="failed", error_message=error_message)
                continue

            try:
                parsed = ResumeParser.parse(content)
                records_to_process = [{
                    "filename": filename,
                    "candidate_name": parsed.get("name") or "",
                    "email": parsed.get("email") or "",
                    # Keep PDF onboarding strict: only trust name + email extraction.
                    "phone": "",
                    "address": "",
                    "resume_content": content,
                }]
            except Exception as exc:
                error_message = f"Error parsing PDF: {str(exc)}"
                results.append({"filename": filename, "status": "failed", "error": error_message, "email_sent": False})
                add_upload_log(filename=filename, status="failed", error_message=error_message)
                continue
        elif lower_filename.endswith(".csv"):
            try:
                records_to_process = parse_csv_rows(content, filename)
            except Exception as exc:
                error_message = f"Error parsing CSV: {str(exc)}"
                results.append({"filename": filename, "status": "failed", "error": error_message, "email_sent": False})
                add_upload_log(filename=filename, status="failed", error_message=error_message)
                continue
        else:
            error_message = "Only PDF and CSV files are allowed."
            results.append({"filename": filename, "status": "failed", "error": error_message, "email_sent": False})
            add_upload_log(filename=filename, status="failed", error_message=error_message)
            continue

        for record in records_to_process:
            row_filename = record.get("filename") or filename
            raw_name = (record.get("candidate_name") or "").strip()
            raw_email = (record.get("email") or "").strip()
            phone = (record.get("phone") or "").strip()
            address = (record.get("address") or "").strip()

            email = validate_email(raw_email)
            clean_name = ResumeParser.clean_name(raw_name)

            if not email:
                error_message = "Invalid or missing candidate email. Marked as failed."
                results.append({
                    "filename": row_filename,
                    "candidate_name": clean_name or None,
                    "email": raw_email or None,
                    "status": "failed",
                    "error": error_message,
                    "email_sent": False,
                })
                add_upload_log(
                    filename=row_filename,
                    status="failed",
                    candidate_name=clean_name or None,
                    email=raw_email or None,
                    error_message=error_message,
                )
                continue

            if not ResumeParser.is_valid_candidate_name(clean_name):
                error_message = "Invalid or missing candidate name. Marked as failed."
                results.append({
                    "filename": row_filename,
                    "candidate_name": clean_name or None,
                    "email": email,
                    "status": "failed",
                    "error": error_message,
                    "email_sent": False,
                })
                add_upload_log(
                    filename=row_filename,
                    status="failed",
                    candidate_name=clean_name or None,
                    email=email,
                    error_message=error_message,
                )
                continue

            first_name, last_name = split_name(clean_name)
            city, state, country = split_location(address)

            existing = (
                db.query(models.User)
                .filter(
                    models.User.tenant_id == tenant_id,
                    func.lower(func.coalesce(models.User.email, "")) == email.lower(),
                )
                .first()
            )
            if email in seen_emails_in_request and not existing:
                error_message = "Duplicate email detected in this upload batch."
                results.append({
                    "filename": row_filename,
                    "candidate_name": clean_name or None,
                    "email": email,
                    "status": "duplicate",
                    "error": error_message,
                    "email_sent": False,
                })
                add_upload_log(
                    filename=row_filename,
                    status="duplicate",
                    candidate_name=clean_name or None,
                    email=email,
                    error_message=error_message,
                )
                continue

            token = str(uuid.uuid4())
            expires_at = datetime.utcnow() + timedelta(days=7)

            if existing:
                db.add(models.MagicToken(token=token, email=email, tenant_id=tenant_id, expires_at=expires_at))
                existing.status = "invited"
                existing.first_name = first_name or existing.first_name
                existing.last_name = last_name or existing.last_name
                if phone and not existing.phone:
                    existing.phone = phone
                if address and not existing.address:
                    existing.address = address
                if city and not existing.city:
                    existing.city = city
                if state and not existing.state:
                    existing.state = state
                if country and not existing.country:
                    existing.country = country

                metadata = dict(existing.metadata_fields or {})
                invited_at = datetime.utcnow()
                metadata["magic_token"] = token
                metadata["invited"] = True
                metadata["invited_at"] = invited_at.isoformat()
                metadata["magic_link_expires_at"] = (invited_at + timedelta(days=7)).isoformat()
                metadata.pop("magic_link_clicked_at", None)
                metadata.pop("activated_at", None)
                metadata.pop("magic_link_expired_at", None)
                existing.metadata_fields = metadata

                display_name = f"{existing.first_name} {existing.last_name or ''}".strip()
                send_invite_email(email, existing.first_name, token, existing.id)

                results.append({
                    "filename": row_filename,
                    "candidate_name": display_name,
                    "email": email,
                    "status": "duplicate",
                    "user_id": existing.id,
                    "magic_token": token,
                    "email_sent": True,
                })
                add_upload_log(filename=row_filename, status="duplicate", candidate_name=display_name, email=email)
                seen_emails_in_request.add(email)
                continue

            resume_payload = None
            pdf_content = record.get("resume_content")
            if pdf_content:
                unique_filename = f"{uuid.uuid4()}.pdf"
                file_path = os.path.join(upload_dir, unique_filename)
                with open(file_path, "wb") as handle:
                    handle.write(pdf_content)
                resume_payload = {
                    "filename": filename,
                    "upload_date": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    "file_size": f"{len(pdf_content) / 1024:.1f} KB",
                    "url": f"/static/resumes/{unique_filename}",
                }

            user = models.User(
                tenant_id=tenant_id,
                first_name=first_name or clean_name,
                last_name=last_name or None,
                email=email,
                phone=phone or None,
                address=address or None,
                city=city or None,
                state=state or None,
                country=country or None,
                user_type="student",
                status="invited",
                resume=resume_payload,
            )
            try:
                with db.begin_nested():
                    db.add(models.MagicToken(token=token, email=email, tenant_id=tenant_id, expires_at=expires_at))
                    db.add(user)
                    db.flush()

                    metadata = dict(user.metadata_fields or {})
                    invited_at = datetime.utcnow()
                    metadata["magic_token"] = token
                    metadata["invited"] = True
                    metadata["invited_at"] = invited_at.isoformat()
                    metadata["magic_link_expires_at"] = (invited_at + timedelta(days=7)).isoformat()
                    metadata.pop("magic_link_clicked_at", None)
                    metadata.pop("activated_at", None)
                    metadata.pop("magic_link_expired_at", None)
                    user.metadata_fields = metadata
            except IntegrityError:
                conflicting_user = (
                    db.query(models.User)
                    .filter(func.lower(func.coalesce(models.User.email, "")) == email.lower())
                    .first()
                )
                if conflicting_user:
                    same_tenant = int(conflicting_user.tenant_id or 0) == tenant_id
                    error_message = (
                        "Email already exists in this instance."
                        if same_tenant
                        else "Email already exists in another instance and cannot be created again."
                    )
                    status = "duplicate" if same_tenant else "failed"
                    results.append({
                        "filename": row_filename,
                        "candidate_name": clean_name or None,
                        "email": email,
                        "status": status,
                        "error": error_message,
                        "user_id": conflicting_user.id if same_tenant else None,
                        "email_sent": False,
                    })
                    add_upload_log(
                        filename=row_filename,
                        status=status,
                        candidate_name=clean_name or None,
                        email=email,
                        error_message=error_message,
                    )
                    seen_emails_in_request.add(email)
                    continue

                error_message = "Could not create candidate due to a database conflict."
                results.append({
                    "filename": row_filename,
                    "candidate_name": clean_name or None,
                    "email": email,
                    "status": "failed",
                    "error": error_message,
                    "email_sent": False,
                })
                add_upload_log(
                    filename=row_filename,
                    status="failed",
                    candidate_name=clean_name or None,
                    email=email,
                    error_message=error_message,
                )
                seen_emails_in_request.add(email)
                continue

            display_name = f"{user.first_name} {user.last_name or ''}".strip()
            send_invite_email(email, user.first_name, token, user.id)

            results.append({
                "filename": row_filename,
                "candidate_name": display_name,
                "email": email,
                "status": "success",
                "magic_token": token,
                "email_sent": True,
            })
            add_upload_log(filename=row_filename, status="success", candidate_name=display_name, email=email)
            seen_emails_in_request.add(email)

    db.commit()

    response = {
        "success": True,
        "summary": {
            "total": len(results),
            "created": sum(1 for r in results if r["status"] == "success"),
            "duplicates": sum(1 for r in results if r["status"] == "duplicate"),
            "failed": sum(1 for r in results if r["status"] == "failed"),
        },
        "results": results,
    }

    await FastAPICache.clear(namespace="fastapi-cache")
    return response
