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
    wait_for_database()
    print(">>> Runtime schema bootstrap disabled; expecting schema migrations to be managed externally")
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
