from app.core.config import _as_bool


def test_as_bool_true_values() -> None:
    for value in ("1", "true", "TRUE", "yes", "on", "Y"):
        assert _as_bool(value) is True


def test_as_bool_false_values() -> None:
    for value in ("0", "false", "no", "off", "", "random"):
        assert _as_bool(value) is False


def test_as_bool_default_when_none() -> None:
    assert _as_bool(None, default=True) is True
    assert _as_bool(None, default=False) is False
