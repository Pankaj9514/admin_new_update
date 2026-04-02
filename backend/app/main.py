from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from redis import asyncio as aioredis
from fastapi_cache import FastAPICache
from fastapi_cache.backends.redis import RedisBackend
import os
import time
from pathlib import Path
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.database import engine
from app.models import models

# Import Routers
from app.api import auth, users, dashboard, data, jobs, profiles, instance, content, finance, university_ops

app = FastAPI(title=settings.PROJECT_NAME)

STATIC_DIR = Path(__file__).resolve().parents[1] / "static"
STATIC_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

extra_origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "").split(",") if origin.strip()]
allowed_origins = list(dict.fromkeys([
    "http://localhost:3000",
    settings.FRONTEND_URL,
    *extra_origins,
]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEFAULT_TENANT_NAME = "Default University"
DEFAULT_TENANT_SLUG = "default"


def _column_exists(conn, table_name: str, column_name: str) -> bool:
    return bool(
        conn.execute(
            text(
                """
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = :table_name
                  AND column_name = :column_name
                LIMIT 1
                """
            ),
            {"table_name": table_name, "column_name": column_name},
        ).scalar()
    )


def _table_exists(conn, table_name: str) -> bool:
    return bool(
        conn.execute(
            text(
                """
                SELECT EXISTS (
                    SELECT 1
                    FROM information_schema.tables
                    WHERE table_schema = 'public'
                      AND table_name = :table_name
                )
                """
            ),
            {"table_name": table_name},
        ).scalar()
    )


def _bootstrap_tenant_schema(conn) -> None:
    conn.execute(
        text(
            """
            INSERT INTO tenants (name, slug, is_active, created_at, updated_at)
            VALUES (:name, :slug, TRUE, NOW(), NOW())
            ON CONFLICT (slug) DO NOTHING
            """
        ),
        {"name": DEFAULT_TENANT_NAME, "slug": DEFAULT_TENANT_SLUG},
    )
    default_tenant_id = conn.execute(
        text("SELECT id FROM tenants WHERE slug = :slug LIMIT 1"),
        {"slug": DEFAULT_TENANT_SLUG},
    ).scalar()
    if not default_tenant_id:
        raise RuntimeError("Default tenant could not be initialized")

    tenant_tables = [
        "users",
        "categories",
        "use_cases",
        "courses",
        "assessments",
        "magic_tokens",
        "user_profiles",
        "resume_upload_logs",
        "instance_config",
        "instance_features",
        "feature_toggle_audit_logs",
        "domain_requests",
        "finance_records",
        "university_cohorts",
        "university_cohort_memberships",
        "university_course_assignments",
        "university_student_course_activities",
        "university_teacher_reviews",
        "university_assessment_assignments",
        "university_student_assessment_activities",
        "university_teacher_assessment_reviews",
        "university_activity_logs",
    ]
    for table_name in tenant_tables:
        if not _table_exists(conn, table_name):
            continue
        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS tenant_id INTEGER"))
        conn.execute(
            text(f"UPDATE {table_name} SET tenant_id = :tenant_id WHERE tenant_id IS NULL"),
            {"tenant_id": default_tenant_id},
        )
        conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table_name}_tenant_id ON {table_name} (tenant_id)"))

    # Replace global category-name uniqueness with tenant-scoped uniqueness.
    if _table_exists(conn, "categories"):
        conn.execute(text("ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_name_key"))
        conn.execute(text("DROP INDEX IF EXISTS ix_categories_name"))
        conn.execute(
            text(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS ux_categories_tenant_name
                ON categories (tenant_id, name)
                """
            )
        )
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_categories_name ON categories (name)"))

    # Migrate legacy instance_features (key primary key) to tenant-aware schema.
    if _table_exists(conn, "instance_features"):
        has_id_col = _column_exists(conn, "instance_features", "id")
        if not has_id_col:
            conn.execute(text("DROP TABLE IF EXISTS instance_features_new"))
            conn.execute(
                text(
                    """
                    CREATE TABLE instance_features_new (
                        id SERIAL PRIMARY KEY,
                        tenant_id INTEGER,
                        key VARCHAR NOT NULL,
                        name VARCHAR NOT NULL,
                        description TEXT NOT NULL DEFAULT '',
                        enabled BOOLEAN NOT NULL DEFAULT FALSE,
                        locked BOOLEAN NOT NULL DEFAULT FALSE,
                        source VARCHAR,
                        category VARCHAR NOT NULL,
                        created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
                        updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
                    )
                    """
                )
            )
            conn.execute(
                text(
                    """
                    INSERT INTO instance_features_new
                    (tenant_id, key, name, description, enabled, locked, source, category, created_at, updated_at)
                    SELECT
                        :tenant_id,
                        key,
                        name,
                        description,
                        enabled,
                        locked,
                        source,
                        category,
                        COALESCE(created_at, NOW()),
                        COALESCE(updated_at, NOW())
                    FROM instance_features
                    """
                ),
                {"tenant_id": default_tenant_id},
            )
            conn.execute(text("DROP TABLE instance_features"))
            conn.execute(text("ALTER TABLE instance_features_new RENAME TO instance_features"))

        conn.execute(text("ALTER TABLE instance_features ADD COLUMN IF NOT EXISTS tenant_id INTEGER"))
        conn.execute(
            text("UPDATE instance_features SET tenant_id = :tenant_id WHERE tenant_id IS NULL"),
            {"tenant_id": default_tenant_id},
        )
        conn.execute(
            text(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS ux_instance_features_tenant_key
                ON instance_features (tenant_id, key)
                """
            )
        )
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_instance_features_tenant_id ON instance_features (tenant_id)"))

    # Ensure one instance_config row per tenant.
    if _table_exists(conn, "instance_config"):
        conn.execute(
            text(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS ux_instance_config_tenant
                ON instance_config (tenant_id)
                """
            )
        )

    # Enforce one admin role per tenant when current data allows this unique constraint.
    if _table_exists(conn, "users"):
        conn.execute(
            text(
                """
                DO $$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1
                        FROM users
                        WHERE LOWER(COALESCE(user_type, '')) = 'admin'
                        GROUP BY tenant_id
                        HAVING COUNT(*) > 1
                    ) THEN
                        CREATE UNIQUE INDEX IF NOT EXISTS ux_users_single_admin_per_tenant
                        ON users (tenant_id)
                        WHERE LOWER(COALESCE(user_type, '')) = 'admin';
                    END IF;
                END $$;
                """
            )
        )


def wait_for_database(max_attempts: int = 30, delay_seconds: int = 2) -> None:
    last_error = None
    for attempt in range(1, max_attempts + 1):
        try:
            with engine.begin() as conn:
                conn.execute(text("SELECT 1"))
            return
        except SQLAlchemyError as err:
            last_error = err
            print(f"!!! Database not ready (attempt {attempt}/{max_attempts}): {err}")
            if attempt < max_attempts:
                time.sleep(delay_seconds)
    raise RuntimeError(f"Database connection failed after {max_attempts} attempts") from last_error


def init_database_with_retry(max_attempts: int = 30, delay_seconds: int = 2) -> None:
    last_error = None
    for attempt in range(1, max_attempts + 1):
        try:
            with engine.begin() as conn:
                conn.execute(text("SELECT 1"))
            models.Base.metadata.create_all(bind=engine)
            with engine.begin() as conn:
                _bootstrap_tenant_schema(conn)
            print(">>> Database connection established and tables are ready")
            return
        except SQLAlchemyError as err:
            last_error = err
            print(f"!!! Database not ready (attempt {attempt}/{max_attempts}): {err}")
            if attempt < max_attempts:
                time.sleep(delay_seconds)
    raise RuntimeError(f"Database initialization failed after {max_attempts} attempts") from last_error

@app.on_event("startup")
async def startup():
    if settings.IS_PRODUCTION and settings.AUTO_SCHEMA_BOOTSTRAP:
        raise RuntimeError("AUTO_SCHEMA_BOOTSTRAP must be disabled in production.")
    if settings.AUTO_SCHEMA_BOOTSTRAP:
        init_database_with_retry()
    else:
        wait_for_database()
        print(">>> AUTO_SCHEMA_BOOTSTRAP disabled; expecting schema migrations to be managed externally")
    try:
        redis = aioredis.from_url(settings.REDIS_URL, encoding="utf8", decode_responses=True)
        FastAPICache.init(RedisBackend(redis), prefix="fastapi-cache")
        print(f">>> Redis cache initialized at {settings.REDIS_URL}")
    except Exception as e:
        print(f"!!! Failed to initialize Redis cache: {str(e)}")

# Include Routers
app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(users.router)
app.include_router(data.router)
app.include_router(jobs.router)
app.include_router(profiles.router)
app.include_router(instance.router)
app.include_router(content.router)
app.include_router(finance.router)
app.include_router(university_ops.router)

@app.get("/")
def read_root():
    return {"message": "Welcome to GrowQR Admin API (Modular)"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=settings.DEBUG)
