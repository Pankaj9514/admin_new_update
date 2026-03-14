from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
import os
from sqlalchemy.orm import Session
from typing import List
import uuid
from datetime import datetime, timedelta
from app.database import get_db
from app.models import models
from app.core.mail import send_email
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
    
    for file in files:
        if not file.filename.lower().endswith('.pdf'):
            results.append({
                "filename": file.filename,
                "status": "failed",
                "error": "Only PDF files are allowed",
                "email_sent": False
            })
            continue

        content = await file.read()
        
        # Verify file header (PDF magic bytes %PDF-)
        if not content.startswith(b'%PDF-'):
            results.append({
                "filename": file.filename,
                "status": "failed",
                "error": "Invalid PDF file content",
                "email_sent": False
            })
            continue

        filename = file.filename
        try:
            parsed_data = ResumeParser.parse(content)
            email = parsed_data.get("email")
            
            # Simple clean name if parsing fails to get name
            clean_name = filename.replace('.pdf', '').replace('_', ' ')
            name = parsed_data.get("name") or clean_name.title()
            
            if not email:
                results.append({
                    "filename": filename,
                    "candidate_name": name,
                    "email": None,
                    "status": "failed",
                    "error": "No email address found in resume. Account not created.",
                    "email_sent": False
                })
                continue
            
            # Save file to static/resumes
            file_ext = os.path.splitext(filename)[1]
            unique_filename = f"{uuid.uuid4()}{file_ext}"
            file_path = os.path.join(upload_dir, unique_filename)
            with open(file_path, "wb") as f:
                f.write(content)
            
            resume_url = f"/static/resumes/{unique_filename}"
            
        except Exception as e:
            results.append({
                "filename": filename,
                "candidate_name": filename.split('.')[0].title(),
                "status": "failed",
                "error": f"Error parsing PDF: {str(e)}",
                "email_sent": False
            })
            continue

        existing = db.query(models.User).filter(models.User.email == email).first()
        if existing:
            token = str(uuid.uuid4())
            expires_at = datetime.utcnow() + timedelta(minutes=15)
            magic_token = models.MagicToken(token=token, email=email, expires_at=expires_at)
            db.add(magic_token)
            
            login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
            subject = "Dashboard Login Link"
            body = f"Hello {existing.first_name},\n\nYour resume was re-uploaded. You can access your dashboard here:\n\n{login_url}"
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
            continue

        # Create new user
        user = models.User(
            first_name=name,
            email=email,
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
        
        login_url = f"{settings.FRONTEND_URL}/magic-login?token={token}"
        subject = "Welcome! Your Dashboard Login Link"
        body = f"Hello {name},\n\nYour resume has been processed. Use the link below to access your dashboard:\n\n{login_url}\n\nEmail: {email}"
        
        background_tasks.add_task(send_email, email, subject, body, name, login_url, "Access Your Dashboard")

        results.append({
            "filename": filename,
            "candidate_name": name,
            "email": email,
            "status": "success",
            "magic_token": token,
            "email_sent": True
        })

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
    
    FastAPICache.clear(namespace="fastapi-cache")
    return response
    
    FastAPICache.clear(namespace="fastapi-cache")
    return response
