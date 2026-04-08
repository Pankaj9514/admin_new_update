from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from redis import asyncio as aioredis
from fastapi_cache import FastAPICache
from fastapi_cache.backends.redis import RedisBackend
import asyncio
import os
import time
from pathlib import Path
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.assignment_reminders import run_enabled_tenant_assignment_reminders
from app.core.config import settings
from app.database import SessionLocal, engine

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

assignment_reminder_task: asyncio.Task | None = None
assignment_reminder_redis: aioredis.Redis | None = None
ASSIGNMENT_REMINDER_LOCK_KEY = "growqr:assignment_reminder:leader_lock"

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


@app.on_event("startup")
async def startup():
    global assignment_reminder_task
    global assignment_reminder_redis
    wait_for_database()
    print(">>> Runtime schema bootstrap disabled; expecting schema migrations to be managed externally")
    try:
        redis = aioredis.from_url(settings.REDIS_URL, encoding="utf8", decode_responses=True)
        FastAPICache.init(RedisBackend(redis), prefix="fastapi-cache")
        assignment_reminder_redis = redis
        print(f">>> Redis cache initialized at {settings.REDIS_URL}")
    except Exception as e:
        assignment_reminder_redis = None
        print(f"!!! Failed to initialize Redis cache: {str(e)}")

    if settings.ASSIGNMENT_REMINDER_AUTOMATION_ENABLED:
        def _run_assignment_reminders_once() -> dict:
            db = SessionLocal()
            try:
                return run_enabled_tenant_assignment_reminders(db)
            except Exception:
                db.rollback()
                raise
            finally:
                db.close()

        async def _assignment_reminder_worker() -> None:
            interval_seconds = max(60, int(settings.ASSIGNMENT_REMINDER_INTERVAL_MINUTES) * 60)
            lock_ttl_seconds = max(interval_seconds * 2, 15 * 60)
            lock_backend_warning_logged = False
            while True:
                lock_token: str | None = None
                try:
                    if assignment_reminder_redis is None:
                        if not lock_backend_warning_logged:
                            print("!!! Assignment reminder automation paused: Redis lock backend unavailable.")
                            lock_backend_warning_logged = True
                        await asyncio.sleep(interval_seconds)
                        continue

                    lock_token = f"{os.getpid()}-{time.time_ns()}"
                    lock_acquired = await assignment_reminder_redis.set(
                        ASSIGNMENT_REMINDER_LOCK_KEY,
                        lock_token,
                        ex=lock_ttl_seconds,
                        nx=True,
                    )
                    should_run = bool(lock_acquired)
                    if not should_run:
                        await asyncio.sleep(interval_seconds)
                        continue

                    lock_backend_warning_logged = False
                    summary = await asyncio.to_thread(_run_assignment_reminders_once)
                    if summary.get("processed_tenants") or summary.get("total_sent") or summary.get("total_failed"):
                        print(
                            ">>> Assignment reminder run: "
                            f"processed_tenants={summary.get('processed_tenants', 0)} "
                            f"sent={summary.get('total_sent', 0)} "
                            f"failed={summary.get('total_failed', 0)}"
                        )
                except Exception as exc:
                    print(f"!!! Assignment reminder run failed: {exc}")
                finally:
                    if assignment_reminder_redis is not None and lock_token is not None:
                        try:
                            current_token = await assignment_reminder_redis.get(ASSIGNMENT_REMINDER_LOCK_KEY)
                            if current_token == lock_token:
                                await assignment_reminder_redis.delete(ASSIGNMENT_REMINDER_LOCK_KEY)
                        except Exception:
                            pass
                await asyncio.sleep(interval_seconds)

        assignment_reminder_task = asyncio.create_task(_assignment_reminder_worker())
        print(
            ">>> Assignment reminder automation enabled "
            f"(poll every {max(1, int(settings.ASSIGNMENT_REMINDER_INTERVAL_MINUTES))} min)"
        )


@app.on_event("shutdown")
async def shutdown() -> None:
    global assignment_reminder_task
    global assignment_reminder_redis
    if assignment_reminder_task:
        assignment_reminder_task.cancel()
        try:
            await assignment_reminder_task
        except asyncio.CancelledError:
            pass
        assignment_reminder_task = None
    if assignment_reminder_redis is not None:
        try:
            await assignment_reminder_redis.aclose()
        except Exception:
            pass
        assignment_reminder_redis = None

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
