from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis import asyncio as aioredis
from fastapi_cache import FastAPICache
from fastapi_cache.backends.redis import RedisBackend
import os

from app.core.config import settings
from app.database import engine, SessionLocal
from app.models import models
from app.core.security import hash_password

# Import Routers
from app.api import auth, users, dashboard, data, jobs, profiles

# Create tables
models.Base.metadata.create_all(bind=engine)

app = FastAPI(title=settings.PROJECT_NAME)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        settings.FRONTEND_URL,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup():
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

@app.get("/")
def read_root():
    return {"message": "Welcome to GrowQR Admin API (Modular)"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
