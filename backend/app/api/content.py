from datetime import datetime
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.resume_parser import ResumeParser
from app.core.security import get_current_admin
from app.database import get_db
from app.models import models
from app.schemas.schemas import AssessmentCreate, AssessmentUpdate, CourseCreate, CourseUpdate

router = APIRouter(prefix="/api/content", tags=["content"], dependencies=[Depends(get_current_admin)])

CONTENT_STATUS_VALUES = {"draft", "published", "unpublished"}
COURSE_CATEGORY_VALUES = {"DEVELOPMENTS", "DESIGN", "MARKETING", "DATA SCIENCE"}


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


def _normalize_status(raw_status: Optional[str], default: str = "draft") -> str:
    value = (raw_status or "").strip().lower().replace(" ", "_")
    if value in CONTENT_STATUS_VALUES:
        return value
    return default


def _normalize_course_category(raw_category: Optional[str]) -> str:
    value = (raw_category or "").strip().upper().replace("_", " ")
    if value in COURSE_CATEGORY_VALUES:
        return value
    return "DEVELOPMENTS"


def _course_query(db: Session, tenant_id: int):
    return db.query(models.Course).filter(models.Course.tenant_id == tenant_id)


def _assessment_query(db: Session, tenant_id: int):
    return db.query(models.Assessment).filter(models.Assessment.tenant_id == tenant_id)


def _publish_entity(entity: Any) -> None:
    if (entity.status or "").strip().lower() == "published":
        entity.version = int(entity.version or 1) + 1
    else:
        entity.version = max(int(entity.version or 1), 1)
    entity.status = "published"
    entity.published_at = datetime.utcnow()


@router.get("/courses")
def list_courses(
    search: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    sort: Optional[str] = "latest",
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    query = _course_query(db, tenant_id)

    if search:
        query = query.filter(models.Course.title.ilike(f"%{search.strip()}%"))
    if category and category != "all":
        query = query.filter(models.Course.category == _normalize_course_category(category))
    if status and status != "all":
        query = query.filter(models.Course.status == _normalize_status(status))

    normalized_sort = (sort or "latest").strip().lower()
    if normalized_sort == "rating":
        query = query.order_by(models.Course.rating.desc(), models.Course.id.desc())
    elif normalized_sort in {"price-asc", "price_desc", "price"}:
        query = query.order_by(models.Course.id.asc())
    elif normalized_sort in {"price-desc", "price_descending"}:
        query = query.order_by(models.Course.id.desc())
    elif normalized_sort == "title":
        query = query.order_by(models.Course.title.asc(), models.Course.id.desc())
    else:
        query = query.order_by(models.Course.created_at.desc(), models.Course.id.desc())

    return query.all()


@router.post("/courses/generate-draft")
async def generate_course_draft(
    source_type: str = Form(...),
    source_url: Optional[str] = Form(None),
    question_count: int = Form(5),
    generate_presenter: bool = Form(True),
    presenter_name: Optional[str] = Form(None),
    presenter_voice: Optional[str] = Form("alloy"),
    file: UploadFile | None = File(None),
    current_user: models.User = Depends(get_current_admin),
):
    # Lazy import to avoid startup failure if optional deps/env are absent.
    from app.core.course_draft_generator import DraftGenerationInput, generate_draft

    tenant_id = _tenant_id_from_user(current_user)
    normalized_source_type = (source_type or "").strip().lower()
    if normalized_source_type not in {"pdf", "video", "video_url"}:
        raise HTTPException(status_code=400, detail="Invalid source_type. Expected pdf, video, or video_url")

    cleaned_url = (source_url or "").strip()
    if normalized_source_type == "video_url" and not cleaned_url:
        raise HTTPException(status_code=400, detail="source_url is required for video_url")

    source_name = ""
    source_text = ""

    if normalized_source_type == "pdf":
        if not file:
            raise HTTPException(status_code=400, detail="PDF file is required")
        filename = (file.filename or "upload.pdf").strip()
        if not filename.lower().endswith(".pdf"):
            raise HTTPException(status_code=400, detail="Only PDF files are supported for source_type=pdf")
        content = await file.read()
        size_mb = len(content) / (1024 * 1024)
        if size_mb > 20:
            raise HTTPException(status_code=400, detail="Maximum supported PDF size is 20MB")
        try:
            source_text = ResumeParser.extract_text_from_pdf(content)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Unable to parse PDF: {str(exc)}") from exc
        source_name = filename

    elif normalized_source_type == "video":
        if not file:
            raise HTTPException(status_code=400, detail="Video file is required")
        filename = (file.filename or "upload").strip()
        lower_name = filename.lower()
        content_type = (file.content_type or "").lower()
        is_video = (
            content_type.startswith("video/")
            or lower_name.endswith(".mp4")
            or lower_name.endswith(".mov")
            or lower_name.endswith(".mkv")
            or lower_name.endswith(".webm")
        )
        if not is_video:
            raise HTTPException(status_code=400, detail="Unsupported video format")
        content = await file.read()
        size_mb = len(content) / (1024 * 1024)
        if size_mb > 500:
            raise HTTPException(status_code=400, detail="Maximum supported video size is 500MB")
        source_name = filename

    else:
        source_name = cleaned_url

    clamped_question_count = max(3, min(20, int(question_count or 5)))
    draft = generate_draft(
        DraftGenerationInput(
            source_type=normalized_source_type,
            source_name=source_name,
            source_text=source_text,
            question_count=clamped_question_count,
            tenant_id=tenant_id,
        )
    )

    raw_lessons = draft.get("micro_lessons")
    lesson_items = raw_lessons if isinstance(raw_lessons, list) else []
    if generate_presenter and lesson_items:
        from app.core.course_presenter_generator import generate_presenter_bundle

        presenter_bundle = generate_presenter_bundle(
            tenant_id=tenant_id,
            course_title=str(draft.get("course_title") or "Generated Course"),
            micro_lessons=[lesson for lesson in lesson_items if isinstance(lesson, dict)],
            presenter_name=presenter_name,
            presenter_voice=presenter_voice,
        )
        draft["presenter"] = presenter_bundle.get("presenter") or {}
        draft["narrated_lessons"] = presenter_bundle.get("narrated_lessons") or []

    return draft


@router.post("/courses")
def create_course(
    payload: CourseCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    data = payload.dict()
    data["category"] = _normalize_course_category(data.get("category"))
    data["status"] = _normalize_status(data.get("status"))
    if data.get("version") is None or int(data.get("version") or 0) < 1:
        data["version"] = 1

    course = models.Course(tenant_id=tenant_id, **data)
    if course.status == "published":
        course.published_at = datetime.utcnow()

    db.add(course)
    db.commit()
    db.refresh(course)
    return course


@router.put("/courses/{course_id}")
def update_course(
    course_id: int,
    payload: CourseUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    course = _course_query(db, tenant_id).filter(models.Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    updates = payload.dict(exclude_unset=True)
    if "category" in updates:
        updates["category"] = _normalize_course_category(updates.get("category"))
    if "status" in updates:
        updates["status"] = _normalize_status(updates.get("status"), default=course.status or "draft")
    if "version" in updates and updates.get("version") is not None:
        updates["version"] = max(int(updates["version"]), 1)

    for key, value in updates.items():
        setattr(course, key, value)

    if (course.status or "").strip().lower() == "published" and not course.published_at:
        course.published_at = datetime.utcnow()

    db.commit()
    db.refresh(course)
    return course


@router.post("/courses/{course_id}/publish")
def publish_course(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    course = _course_query(db, tenant_id).filter(models.Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    _publish_entity(course)
    db.commit()
    db.refresh(course)
    return {"success": True, "id": course.id, "status": course.status, "version": course.version}


@router.post("/courses/{course_id}/unpublish")
def unpublish_course(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    course = _course_query(db, tenant_id).filter(models.Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    course.status = "unpublished"
    db.commit()
    db.refresh(course)
    return {"success": True, "id": course.id, "status": course.status, "version": course.version}


@router.delete("/courses/{course_id}")
def delete_course(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    course = _course_query(db, tenant_id).filter(models.Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    db.delete(course)
    db.commit()
    return {"success": True}


@router.get("/assessments")
def list_assessments(
    search: Optional[str] = None,
    status: Optional[str] = None,
    course_id: Optional[int] = None,
    sort: Optional[str] = "latest",
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    query = _assessment_query(db, tenant_id)

    if search:
        query = query.filter(models.Assessment.title.ilike(f"%{search.strip()}%"))
    if status and status != "all":
        query = query.filter(models.Assessment.status == _normalize_status(status))
    if course_id:
        query = query.filter(models.Assessment.course_id == course_id)

    normalized_sort = (sort or "latest").strip().lower()
    if normalized_sort == "score":
        query = query.order_by(models.Assessment.average_score.desc(), models.Assessment.id.desc())
    elif normalized_sort == "title":
        query = query.order_by(models.Assessment.title.asc(), models.Assessment.id.desc())
    else:
        query = query.order_by(models.Assessment.created_at.desc(), models.Assessment.id.desc())

    return query.all()


@router.post("/assessments")
def create_assessment(
    payload: AssessmentCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    data = payload.dict()
    data["status"] = _normalize_status(data.get("status"))
    if data.get("version") is None or int(data.get("version") or 0) < 1:
        data["version"] = 1
    if data.get("pass_threshold") is not None:
        data["pass_threshold"] = max(50, min(100, int(data["pass_threshold"])))

    if data.get("course_id") is not None:
        course_exists = _course_query(db, tenant_id).filter(models.Course.id == data["course_id"]).first()
        if not course_exists:
            raise HTTPException(status_code=400, detail="Linked course not found for this tenant")

    assessment = models.Assessment(tenant_id=tenant_id, **data)
    if assessment.status == "published":
        assessment.published_at = datetime.utcnow()
    db.add(assessment)
    db.commit()
    db.refresh(assessment)
    return assessment


@router.put("/assessments/{assessment_id}")
def update_assessment(
    assessment_id: int,
    payload: AssessmentUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    assessment = _assessment_query(db, tenant_id).filter(models.Assessment.id == assessment_id).first()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found")

    updates = payload.dict(exclude_unset=True)
    if "status" in updates:
        updates["status"] = _normalize_status(updates.get("status"), default=assessment.status or "draft")
    if "version" in updates and updates.get("version") is not None:
        updates["version"] = max(int(updates["version"]), 1)
    if "pass_threshold" in updates and updates.get("pass_threshold") is not None:
        updates["pass_threshold"] = max(50, min(100, int(updates["pass_threshold"])))
    if "course_id" in updates and updates["course_id"] is not None:
        course_exists = _course_query(db, tenant_id).filter(models.Course.id == updates["course_id"]).first()
        if not course_exists:
            raise HTTPException(status_code=400, detail="Linked course not found for this tenant")

    for key, value in updates.items():
        setattr(assessment, key, value)

    if (assessment.status or "").strip().lower() == "published" and not assessment.published_at:
        assessment.published_at = datetime.utcnow()

    db.commit()
    db.refresh(assessment)
    return assessment


@router.post("/assessments/{assessment_id}/publish")
def publish_assessment(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    assessment = _assessment_query(db, tenant_id).filter(models.Assessment.id == assessment_id).first()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found")

    _publish_entity(assessment)
    db.commit()
    db.refresh(assessment)
    return {"success": True, "id": assessment.id, "status": assessment.status, "version": assessment.version}


@router.post("/assessments/{assessment_id}/unpublish")
def unpublish_assessment(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    assessment = _assessment_query(db, tenant_id).filter(models.Assessment.id == assessment_id).first()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found")

    assessment.status = "unpublished"
    db.commit()
    db.refresh(assessment)
    return {"success": True, "id": assessment.id, "status": assessment.status, "version": assessment.version}


@router.delete("/assessments/{assessment_id}")
def delete_assessment(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    assessment = _assessment_query(db, tenant_id).filter(models.Assessment.id == assessment_id).first()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found")

    db.delete(assessment)
    db.commit()
    return {"success": True}
