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
    OPENAI_TTS_MODEL: str = os.getenv("OPENAI_TTS_MODEL", "gpt-4o-mini-tts")
    OPENAI_TTS_VOICE: str = os.getenv("OPENAI_TTS_VOICE", "alloy")

    # URLs
    FRONTEND_URL: str = os.getenv(
        "FRONTEND_URL",
        "https://app.growqr.ai" if IS_PRODUCTION else "http://localhost:3000",
    )
    BACKEND_PUBLIC_URL: str = os.getenv(
        "BACKEND_PUBLIC_URL",
        "" if IS_PRODUCTION else "http://localhost:8000",
    )

    # Auth
    SECRET_KEY: str = os.getenv("SECRET_KEY", "your-default-secret-key-for-dev" if not IS_PRODUCTION else "")

    # Schema bootstrap controls startup DDL behavior.
    # Keep this disabled by default and enable explicitly in local/dev only.
    AUTO_SCHEMA_BOOTSTRAP: bool = _as_bool(
        os.getenv("AUTO_SCHEMA_BOOTSTRAP"),
        default=False,
    )
    ENABLE_ADMIN_RESET_ENDPOINT: bool = _as_bool(
        os.getenv("ENABLE_ADMIN_RESET_ENDPOINT"),
        default=not IS_PRODUCTION,
    )
    # Optional local-dev helper: expose magic token/login URL in API response.
    # Keep disabled unless explicitly required for local debugging.
    EXPOSE_MAGIC_LINK_TOKEN: bool = _as_bool(
        os.getenv("EXPOSE_MAGIC_LINK_TOKEN"),
        default=False,
    )
    AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS: int = int(os.getenv("AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS", "10"))
    AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60"))
    AUTH_MAGIC_LINK_RATE_LIMIT_MAX_REQUESTS: int = int(os.getenv("AUTH_MAGIC_LINK_RATE_LIMIT_MAX_REQUESTS", "5"))
    AUTH_MAGIC_LINK_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("AUTH_MAGIC_LINK_RATE_LIMIT_WINDOW_SECONDS", "60"))
    AUTH_FORGOT_PASSWORD_RATE_LIMIT_MAX_REQUESTS: int = int(os.getenv("AUTH_FORGOT_PASSWORD_RATE_LIMIT_MAX_REQUESTS", "5"))
    AUTH_FORGOT_PASSWORD_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("AUTH_FORGOT_PASSWORD_RATE_LIMIT_WINDOW_SECONDS", "300"))
    AUTH_RESEND_VERIFICATION_RATE_LIMIT_MAX_REQUESTS: int = int(os.getenv("AUTH_RESEND_VERIFICATION_RATE_LIMIT_MAX_REQUESTS", "5"))
    AUTH_RESEND_VERIFICATION_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("AUTH_RESEND_VERIFICATION_RATE_LIMIT_WINDOW_SECONDS", "300"))
    AUTH_RESET_PASSWORD_RATE_LIMIT_MAX_REQUESTS: int = int(os.getenv("AUTH_RESET_PASSWORD_RATE_LIMIT_MAX_REQUESTS", "10"))
    AUTH_RESET_PASSWORD_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("AUTH_RESET_PASSWORD_RATE_LIMIT_WINDOW_SECONDS", "300"))
    ASSIGNMENT_REMINDER_AUTOMATION_ENABLED: bool = _as_bool(
        os.getenv("ASSIGNMENT_REMINDER_AUTOMATION_ENABLED"),
        default=False,
    )
    ASSIGNMENT_REMINDER_INTERVAL_MINUTES: int = int(os.getenv("ASSIGNMENT_REMINDER_INTERVAL_MINUTES", "60"))
    ASSIGNMENT_REMINDER_DUE_SOON_WINDOW_HOURS: int = int(os.getenv("ASSIGNMENT_REMINDER_DUE_SOON_WINDOW_HOURS", "24"))

    if IS_PRODUCTION:
        if not DATABASE_URL:
            raise RuntimeError("DATABASE_URL must be set in production.")
        if not SECRET_KEY or SECRET_KEY == "your-default-secret-key-for-dev" or len(SECRET_KEY) < 32:
            raise RuntimeError("SECRET_KEY must be a strong value (>=32 chars) in production.")
        if not BACKEND_PUBLIC_URL:
            raise RuntimeError("BACKEND_PUBLIC_URL must be set in production.")
        if not FRONTEND_URL:
            raise RuntimeError("FRONTEND_URL must be set in production.")

settings = Settings()
