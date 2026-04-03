from types import SimpleNamespace

from app.core.security import is_admin_user, is_staff_user


def test_is_admin_user_checks_user_type_case_insensitively() -> None:
    assert is_admin_user(SimpleNamespace(user_type="ADMIN")) is True
    assert is_admin_user(SimpleNamespace(user_type="student")) is False


def test_is_staff_user_supports_admin_principal_teacher() -> None:
    assert is_staff_user(SimpleNamespace(user_type="admin")) is True
    assert is_staff_user(SimpleNamespace(user_type="principal")) is True
    assert is_staff_user(SimpleNamespace(user_type="teacher")) is True
    assert is_staff_user(SimpleNamespace(user_type="student")) is False
