from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.scenario_generator import ScenarioGenerationInput, generate_scenario
from app.core.security import get_current_admin
from app.database import get_db
from app.models import models
from app.schemas.schemas import (
    CategoryCreate,
    CategoryUpdate,
    UseCaseCreate,
    UseCaseScenarioGenerateRequest,
    UseCaseScenarioGenerateResponse,
    UseCaseUpdate,
)

router = APIRouter(prefix="/api", tags=["data"], dependencies=[Depends(get_current_admin)])


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


@router.get('/categories')
def list_categories(
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    query = db.query(models.Category).filter(models.Category.tenant_id == tenant_id)
    if search:
        query = query.filter(models.Category.name.ilike(f"%{search}%"))
    return query.all()


@router.post('/categories')
def create_category(
    cat: CategoryCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_cat = models.Category(tenant_id=tenant_id, **cat.dict())
    db.add(db_cat)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Role tag name already exists.")
    db.refresh(db_cat)
    return db_cat


@router.put('/categories/{category_id}')
def update_category(
    category_id: int,
    cat: CategoryUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_cat = (
        db.query(models.Category)
        .filter(models.Category.id == category_id, models.Category.tenant_id == tenant_id)
        .first()
    )
    if not db_cat:
        raise HTTPException(status_code=404, detail="Role tag not found.")

    updates = cat.dict(exclude_unset=True)
    for field, value in updates.items():
        setattr(db_cat, field, value)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Role tag name already exists.")
    db.refresh(db_cat)
    return db_cat


@router.delete('/categories/{category_id}')
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_cat = (
        db.query(models.Category)
        .filter(models.Category.id == category_id, models.Category.tenant_id == tenant_id)
        .first()
    )
    if not db_cat:
        raise HTTPException(status_code=404, detail="Role tag not found.")

    linked_query = db.query(models.UseCase).filter(
        models.UseCase.category_id == category_id,
        models.UseCase.tenant_id == tenant_id,
    )
    linked_count = linked_query.count()
    if linked_count > 0:
        linked_query.update({models.UseCase.category_id: None}, synchronize_session=False)

    db.delete(db_cat)
    db.commit()
    return {"success": True, "unlinked_scenarios": linked_count}


@router.get('/use-cases')
def list_use_cases(
    category_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    query = db.query(models.UseCase).filter(models.UseCase.tenant_id == tenant_id)
    if category_id:
        query = query.filter(models.UseCase.category_id == category_id)
    return query.all()


@router.post('/use-cases/generate-scenario', response_model=UseCaseScenarioGenerateResponse)
def generate_use_case_scenario(
    payload: UseCaseScenarioGenerateRequest,
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    scenario_title = str(payload.scenario_title or "").strip()
    industry = str(payload.industry or "").strip()
    role_practiced = str(payload.role_practiced or "").strip()
    situation_description = str(payload.situation_description or "").strip()

    if not scenario_title:
        raise HTTPException(status_code=400, detail="Scenario title is required")
    if not industry:
        raise HTTPException(status_code=400, detail="Industry is required")
    if not role_practiced:
        raise HTTPException(status_code=400, detail="Role being practiced is required")
    if not situation_description:
        raise HTTPException(status_code=400, detail="Situation description is required")

    generated = generate_scenario(
        ScenarioGenerationInput(
            scenario_title=scenario_title,
            industry=industry,
            role_practiced=role_practiced,
            difficulty=str(payload.difficulty or "Medium"),
            situation_description=situation_description,
            system_prompt_hint=str(payload.system_prompt_hint or ""),
            category_name=str(payload.category_name or ""),
            tenant_id=tenant_id,
        )
    )
    return generated


@router.post('/use-cases')
def create_use_case(
    uc: UseCaseCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_uc = models.UseCase(tenant_id=tenant_id, **uc.dict())
    db.add(db_uc)
    db.commit()
    db.refresh(db_uc)
    return db_uc


@router.put('/use-cases/{use_case_id}')
def update_use_case(
    use_case_id: int,
    uc: UseCaseUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_uc = (
        db.query(models.UseCase)
        .filter(models.UseCase.id == use_case_id, models.UseCase.tenant_id == tenant_id)
        .first()
    )
    if not db_uc:
        raise HTTPException(status_code=404, detail="Use case not found.")

    updates = uc.dict(exclude_unset=True)
    for field, value in updates.items():
        setattr(db_uc, field, value)

    db.commit()
    db.refresh(db_uc)
    return db_uc


@router.delete('/use-cases/{use_case_id}')
def delete_use_case(
    use_case_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    db_uc = (
        db.query(models.UseCase)
        .filter(models.UseCase.id == use_case_id, models.UseCase.tenant_id == tenant_id)
        .first()
    )
    if not db_uc:
        raise HTTPException(status_code=404, detail="Use case not found.")
    db.delete(db_uc)
    db.commit()
    return {"success": True}
