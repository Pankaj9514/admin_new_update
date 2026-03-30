from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
import os
from sqlalchemy.orm import Session
from typing import List
import uuid
from datetime import datetime, timedelta
from app.database import get_db
from app.models import models
from app.core.mail import send_email
from app.core.clerk import send_clerk_invitation, clerk_is_configured
from app.core.config import settings
from app.core.resume_parser import ResumeParser
from app.core.security import get_current_user
from fastapi_cache import FastAPICache

router = APIRouter(prefix="/api/resumes", tags=["jobs"], dependencies=[Depends(get_current_user)])

@router.post('/bulk-upload')
async def bulk_resume_upload(background_tasks: BackgroundTasks, files: List[UploadFile] = File(...), db: Session = Depends(get_db)):
    results = []
    
    # Ensure upload directory exists
    upload_dir = os.path.join("static", "resumes")
    os.makedirs(upload_dir, exist_ok=True)
    
    new_users = []
    new_tokens = []

    def add_upload_log(
        filename: str,
        status: str,
        candidate_name: str = None,
        email: str = None,
        error_message: str = None,
    ) -> None:
        db.add(models.ResumeUploadLog(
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
    
    for file in files:
        if not file.filename.lower().endswith('.pdf'):
            error_message = "Only PDF files are allowed"
            results.append({
                "filename": file.filename,
                "status": "failed",
                "error": error_message,
                "email_sent": False
            })
            add_upload_log(
                filename=file.filename,
                status="failed",
                error_message=error_message,
            )
            continue

        content = await file.read()
        
        # Verify file header (PDF magic bytes %PDF-)
        if not content.startswith(b'%PDF-'):
            error_message = "Invalid PDF file content"
            results.append({
                "filename": file.filename,
                "status": "failed",
                "error": error_message,
                "email_sent": False
            })
            add_upload_log(
                filename=file.filename,
                status="failed",
                error_message=error_message,
            )
            continue

        filename = file.filename
        try:
            parsed_data = ResumeParser.parse(content)
            email = parsed_data.get("email")
            phone = parsed_data.get("phone")
            address = parsed_data.get("address")
            city, state, country = split_location(address)
            
            # Simple clean name if parsing fails to get name
            clean_name = filename.replace('.pdf', '').replace('_', ' ')
            parsed_name = parsed_data.get("name")
            name = ResumeParser.clean_name(parsed_name) or ResumeParser.clean_name(clean_name.title()) or clean_name.title()
            
            if not email:
                error_message = "No email address found in resume. Account not created."
                results.append({
                    "filename": filename,
                    "candidate_name": name,
                    "email": None,
                    "status": "failed",
                    "error": error_message,
                    "email_sent": False
                })
                add_upload_log(
                    filename=filename,
                    status="failed",
                    candidate_name=name,
                    error_message=error_message,
                )
                continue
            
            # Save file to static/resumes
            file_ext = os.path.splitext(filename)[1]
            unique_filename = f"{uuid.uuid4()}{file_ext}"
            file_path = os.path.join(upload_dir, unique_filename)
            with open(file_path, "wb") as f:
                f.write(content)
            
            resume_url = f"/static/resumes/{unique_filename}"
            
        except Exception as e:
            error_message = f"Error parsing PDF: {str(e)}"
            results.append({
                "filename": filename,
                "candidate_name": filename.split('.')[0].title(),
                "status": "failed",
                "error": error_message,
                "email_sent": False
            })
            add_upload_log(
                filename=filename,
                status="failed",
                candidate_name=filename.split('.')[0].title(),
                error_message=error_message,
            )
            continue

        existing = db.query(models.User).filter(models.User.email == email).first()
        if existing:
            token = str(uuid.uuid4())
            expires_at = datetime.utcnow() + timedelta(minutes=15)
            magic_token = models.MagicToken(token=token, email=email, expires_at=expires_at)
            db.add(magic_token)

            # Persist latest magic token and parsed location details from resume
            metadata = dict(existing.metadata_fields or {})
            metadata["magic_token"] = token
            existing.metadata_fields = metadata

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
            
            login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
            subject = "Dashboard Login Link"
            body = f"Hello {existing.first_name},\n\nYour resume was re-uploaded. You can access your dashboard here:\n\n{login_url}"
            if clerk_is_configured():
                background_tasks.add_task(
                    send_clerk_invitation,
                    email,
                    {
                        "source": "resume_upload",
                        "invited": True,
                        "candidate_id": existing.id,
                    },
                    settings.CLERK_REDIRECT_URL,
                    {
                        "subject": subject,
                        "body": body,
                        "name": existing.first_name,
                        "cta_url": login_url,
                        "cta_label": "Access Dashboard",
                    },
                )
            else:
                background_tasks.add_task(send_email, email, subject, body, existing.first_name, login_url, "Access Dashboard")

            results.append({
                "filename": filename,
                "candidate_name": existing.first_name,
                "email": email,
                "status": "duplicate",
                "user_id": existing.id,
                "magic_token": token,
                "email_sent": True
            })
            add_upload_log(
                filename=filename,
                status="duplicate",
                candidate_name=existing.first_name,
                email=email,
            )
            continue

        # Create new user
        user = models.User(
            first_name=name,
            email=email,
            phone=phone,
            address=address,
            city=city,
            state=state,
            country=country,
            user_type="candidate",
            status="pending",
            resume={
                "filename": filename,
                "upload_date": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "file_size": f"{len(content) / 1024:.1f} KB",
                "url": resume_url
            }
        )
        db.add(user)
        # Flush to get user.id before commit if needed, or just add token separately
        db.flush() 
        
        token = str(uuid.uuid4())
        expires_at = datetime.utcnow() + timedelta(minutes=15)
        magic_token = models.MagicToken(token=token, email=email, expires_at=expires_at)
        db.add(magic_token)

        metadata = dict(user.metadata_fields or {})
        metadata["magic_token"] = token
        user.metadata_fields = metadata
        
        login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
        subject = "Welcome! Your Dashboard Login Link"
        body = f"Hello {name},\n\nYour resume has been processed. Use the link below to access your dashboard:\n\n{login_url}\n\nEmail: {email}"
        if clerk_is_configured():
            background_tasks.add_task(
                send_clerk_invitation,
                email,
                {
                    "source": "resume_upload",
                    "invited": True,
                    "candidate_id": user.id,
                },
                settings.CLERK_REDIRECT_URL,
                {
                    "subject": subject,
                    "body": body,
                    "name": name,
                    "cta_url": login_url,
                    "cta_label": "Access Your Dashboard",
                },
            )
        else:
            background_tasks.add_task(send_email, email, subject, body, name, login_url, "Access Your Dashboard")

        results.append({
            "filename": filename,
            "candidate_name": name,
            "email": email,
            "status": "success",
            "magic_token": token,
            "email_sent": True
        })
        add_upload_log(
            filename=filename,
            status="success",
            candidate_name=name,
            email=email,
        )

    # One single commit for the entire batch
    db.commit()

    response = {
        "success": True,
        "summary": {
            "total": len(files),
            "created": sum(1 for r in results if r["status"] == "success"),
            "duplicates": sum(1 for r in results if r["status"] == "duplicate"),
            "failed": sum(1 for r in results if r["status"] == "failed")
        },
        "results": results
    }
    
    await FastAPICache.clear(namespace="fastapi-cache")
    return response
