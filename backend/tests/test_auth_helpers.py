from app.api.auth import _normalize_email


def test_normalize_email_trims_and_lowercases() -> None:
    assert _normalize_email("  User.Name@Example.COM  ") == "user.name@example.com"


def test_normalize_email_handles_none() -> None:
    assert _normalize_email(None) == ""
