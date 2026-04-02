import os
from dotenv import load_dotenv

load_dotenv()


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return str(value).strip().lower() in {"1", "true", "yes", "y", "on"}


class Settings:
    PROJECT_NAME: str = "GrowQR Admin API"
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development").strip().lower()
    IS_PRODUCTION: bool = ENVIRONMENT in {"prod", "production"}
    DEBUG: bool = _as_bool(os.getenv("DEBUG"), default=not IS_PRODUCTION)

    # Database
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "" if IS_PRODUCTION else "postgresql://postgres:admin123@localhost:5432/postgrace",
    )

    # Redis
    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")

    # Email
    SMTP_HOST: str = os.getenv("SMTP_HOST")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER")
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD")
    SMTP_FROM: str = os.getenv("SMTP_FROM", "notifications@growqr.ai")

    # Third Party
    RESEND_API_KEY: str = os.getenv("RESEND_API_KEY")
    CLERK_SECRET_KEY: str = os.getenv("CLERK_SECRET_KEY")
    CLERK_REDIRECT_URL: str = os.getenv("CLERK_REDIRECT_URL", "https://app.growqr.ai/login")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    OPENAI_BASE_URL: str = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
    OPENAI_TIMEOUT_SECONDS: int = int(os.getenv("OPENAI_TIMEOUT_SECONDS", "45"))

    # URLs
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "https://app.growqr.ai")

    # Auth
    SECRET_KEY: str = os.getenv("SECRET_KEY", "your-default-secret-key-for-dev" if not IS_PRODUCTION else "")

    # Schema bootstrap controls startup DDL behavior.
    # Keep this disabled by default and enable explicitly in local/dev only.
    AUTO_SCHEMA_BOOTSTRAP: bool = _as_bool(
        os.getenv("AUTO_SCHEMA_BOOTSTRAP"),
        default=False,
    )

    if IS_PRODUCTION:
        if not DATABASE_URL:
            raise RuntimeError("DATABASE_URL must be set in production.")
        if not SECRET_KEY or SECRET_KEY == "your-default-secret-key-for-dev" or len(SECRET_KEY) < 32:
            raise RuntimeError("SECRET_KEY must be a strong value (>=32 chars) in production.")

settings = Settings()
