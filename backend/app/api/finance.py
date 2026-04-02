from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.security import get_current_admin
from app.database import get_db
from app.models import models
from app.schemas.schemas import FinanceRecordCreate, FinanceRecordOut

router = APIRouter(prefix="/api/finance", tags=["finance"], dependencies=[Depends(get_current_admin)])

FINANCE_FEATURE_KEY = "finance_payments"
FINANCE_RECORD_TYPES = {"payment", "revenue", "refund", "payout"}
FINANCE_STATUS_VALUES = {"pending", "completed", "failed", "cancelled"}
DEFAULT_CURRENCY = "INR"


def _tenant_id_from_user(current_user: models.User) -> int:
    return int(current_user.tenant_id)


def _ensure_finance_enabled(db: Session, tenant_id: int) -> None:
    feature = (
        db.query(models.InstanceFeature)
        .filter(
            models.InstanceFeature.tenant_id == tenant_id,
            models.InstanceFeature.key == FINANCE_FEATURE_KEY,
        )
        .first()
    )
    if not feature or not bool(feature.enabled):
        raise HTTPException(
            status_code=403,
            detail="Finance module is disabled for this instance. Enable it from Settings > Feature Access.",
        )


def _normalize_currency(raw_currency: Optional[str]) -> str:
    currency = str(raw_currency or DEFAULT_CURRENCY).strip().upper()
    return currency if len(currency) == 3 else DEFAULT_CURRENCY


def _normalize_status(raw_status: Optional[str]) -> str:
    status = str(raw_status or "completed").strip().lower()
    return status if status in FINANCE_STATUS_VALUES else "completed"


def _coerce_datetime(raw_value: Any) -> datetime:
    if isinstance(raw_value, datetime):
        return raw_value
    if isinstance(raw_value, str) and raw_value.strip():
        text = raw_value.strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        try:
            parsed = datetime.fromisoformat(text)
            return parsed.replace(tzinfo=None) if parsed.tzinfo else parsed
        except ValueError:
            pass
    return datetime.utcnow()


def _create_finance_record(
    db: Session,
    *,
    tenant_id: int,
    record_type: str,
    payload: FinanceRecordCreate,
) -> models.FinanceRecord:
    if record_type not in FINANCE_RECORD_TYPES:
        raise HTTPException(status_code=400, detail="Invalid finance record type")

    amount = round(float(payload.amount), 2)
    if amount < 0:
        raise HTTPException(status_code=400, detail="Amount must be non-negative")

    if payload.user_id is not None:
        user_exists = (
            db.query(models.User.id)
            .filter(models.User.id == payload.user_id, models.User.tenant_id == tenant_id)
            .first()
        )
        if not user_exists:
            raise HTTPException(status_code=400, detail="Referenced user does not belong to this tenant")

    record = models.FinanceRecord(
        tenant_id=tenant_id,
        record_type=record_type,
        reference_id=(payload.reference_id or "").strip() or None,
        user_id=payload.user_id,
        amount=amount,
        currency=_normalize_currency(payload.currency),
        status=_normalize_status(payload.status),
        description=(payload.description or "").strip() or None,
        metadata_fields=payload.metadata_fields or None,
        occurred_at=_coerce_datetime(payload.occurred_at),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def _list_finance_records(
    db: Session,
    *,
    tenant_id: int,
    record_type: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 100,
):
    query = db.query(models.FinanceRecord).filter(models.FinanceRecord.tenant_id == tenant_id)
    if record_type:
        query = query.filter(models.FinanceRecord.record_type == record_type)
    if status:
        query = query.filter(models.FinanceRecord.status == _normalize_status(status))
    if search:
        value = search.strip()
        query = query.filter(
            (models.FinanceRecord.reference_id.ilike(f"%{value}%"))
            | (models.FinanceRecord.description.ilike(f"%{value}%"))
        )
    capped_limit = max(1, min(int(limit), 500))
    return (
        query.order_by(models.FinanceRecord.occurred_at.desc(), models.FinanceRecord.id.desc())
        .limit(capped_limit)
        .all()
    )


@router.get("/records", response_model=list[FinanceRecordOut])
def list_records(
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _list_finance_records(db, tenant_id=tenant_id, status=status, search=search, limit=limit)


@router.get("/summary")
def finance_summary(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)

    rows = (
        db.query(
            models.FinanceRecord.record_type,
            func.count(models.FinanceRecord.id),
            func.coalesce(func.sum(models.FinanceRecord.amount), 0.0),
        )
        .filter(models.FinanceRecord.tenant_id == tenant_id)
        .group_by(models.FinanceRecord.record_type)
        .all()
    )

    metrics: Dict[str, Dict[str, float | int]] = {
        record_type: {"count": 0, "total_amount": 0.0}
        for record_type in sorted(FINANCE_RECORD_TYPES)
    }
    for record_type, count, total_amount in rows:
        metrics[str(record_type)] = {
            "count": int(count or 0),
            "total_amount": round(float(total_amount or 0.0), 2),
        }

    net_revenue = (
        float(metrics.get("revenue", {}).get("total_amount", 0.0))
        + float(metrics.get("payment", {}).get("total_amount", 0.0))
        - float(metrics.get("refund", {}).get("total_amount", 0.0))
        - float(metrics.get("payout", {}).get("total_amount", 0.0))
    )

    return {
        "currency": DEFAULT_CURRENCY,
        "metrics": metrics,
        "net_revenue": round(net_revenue, 2),
    }


@router.get("/payments", response_model=list[FinanceRecordOut])
def list_payments(
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _list_finance_records(db, tenant_id=tenant_id, record_type="payment", status=status, search=search, limit=limit)


@router.post("/payments", response_model=FinanceRecordOut)
def create_payment(
    payload: FinanceRecordCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _create_finance_record(db, tenant_id=tenant_id, record_type="payment", payload=payload)


@router.get("/revenue", response_model=list[FinanceRecordOut])
def list_revenue(
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _list_finance_records(db, tenant_id=tenant_id, record_type="revenue", status=status, search=search, limit=limit)


@router.post("/revenue", response_model=FinanceRecordOut)
def create_revenue(
    payload: FinanceRecordCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _create_finance_record(db, tenant_id=tenant_id, record_type="revenue", payload=payload)


@router.get("/refunds", response_model=list[FinanceRecordOut])
def list_refunds(
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _list_finance_records(db, tenant_id=tenant_id, record_type="refund", status=status, search=search, limit=limit)


@router.post("/refunds", response_model=FinanceRecordOut)
def create_refund(
    payload: FinanceRecordCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _create_finance_record(db, tenant_id=tenant_id, record_type="refund", payload=payload)


@router.get("/payouts", response_model=list[FinanceRecordOut])
def list_payouts(
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _list_finance_records(db, tenant_id=tenant_id, record_type="payout", status=status, search=search, limit=limit)


@router.post("/payouts", response_model=FinanceRecordOut)
def create_payout(
    payload: FinanceRecordCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_admin),
):
    tenant_id = _tenant_id_from_user(current_user)
    _ensure_finance_enabled(db, tenant_id)
    return _create_finance_record(db, tenant_id=tenant_id, record_type="payout", payload=payload)
