from datetime import datetime, timedelta

from app.core.assignment_reminders import (
    REMINDER_DUE_SOON_KEY,
    REMINDER_OVERDUE_LAST_DATE_KEY,
    _mark_reminder_sent,
    _pick_reminder_type,
)


def test_pick_reminder_type_due_soon_once_per_due_at() -> None:
    now = datetime(2026, 4, 7, 10, 0, 0)
    due_at = now + timedelta(hours=2)
    metadata = {}
    reminder_type = _pick_reminder_type(
        due_at=due_at,
        metadata=metadata,
        now=now,
        due_soon_window_hours=24,
    )
    assert reminder_type == "due_soon"

    metadata_after = _mark_reminder_sent(
        metadata=metadata,
        due_at=due_at,
        now=now,
        reminder_type="due_soon",
    )
    second = _pick_reminder_type(
        due_at=due_at,
        metadata=metadata_after,
        now=now,
        due_soon_window_hours=24,
    )
    assert second is None
    assert metadata_after[REMINDER_DUE_SOON_KEY] == due_at.isoformat()


def test_pick_reminder_type_overdue_once_per_day() -> None:
    now = datetime(2026, 4, 7, 10, 0, 0)
    due_at = now - timedelta(hours=2)

    reminder_type = _pick_reminder_type(
        due_at=due_at,
        metadata={},
        now=now,
        due_soon_window_hours=24,
    )
    assert reminder_type == "overdue"

    metadata_after = _mark_reminder_sent(
        metadata={},
        due_at=due_at,
        now=now,
        reminder_type="overdue",
    )
    second = _pick_reminder_type(
        due_at=due_at,
        metadata=metadata_after,
        now=now,
        due_soon_window_hours=24,
    )
    assert second is None
    assert metadata_after[REMINDER_OVERDUE_LAST_DATE_KEY] == now.date().isoformat()


def test_pick_reminder_type_outside_window_skips() -> None:
    now = datetime(2026, 4, 7, 10, 0, 0)
    due_at = now + timedelta(days=3)
    reminder_type = _pick_reminder_type(
        due_at=due_at,
        metadata={},
        now=now,
        due_soon_window_hours=24,
    )
    assert reminder_type is None
