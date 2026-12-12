"""FastAPI application entrypoint for Fennec AI."""
from contextlib import asynccontextmanager
import os

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db, init_db
from app.routers import (
    auth_router,
    dashboard_router,
    drives_router,
    ingest_router,
    interview_router,
    recruiter_router,
    system_router,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Fennec AI",
    description="Verified engineering intelligence and AI-guided skill interviews.",
    version="1.0.0",
    lifespan=lifespan,
)

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
if "*" in allowed_origins:
    raise RuntimeError("ALLOWED_ORIGINS must contain explicit origins, not '*'.")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.include_router(auth_router.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(dashboard_router.router, prefix="/api/dashboard", tags=["Dashboard"])
app.include_router(drives_router.router, prefix="/api/drives", tags=["Job Drives"])
app.include_router(recruiter_router.router, prefix="/api/recruiter", tags=["Recruiter"])
app.include_router(interview_router.router, prefix="/api/interview", tags=["Interview"])
app.include_router(ingest_router.router)
app.include_router(system_router.router, prefix="/api/system", tags=["System"])


@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=503,
            detail="Database is temporarily unavailable.",
        ) from exc
    return {"status": "ok", "service": "fennec-ai", "db": "connected"}


@app.get("/health")
def legacy_health_check():
    return {"status": "ok", "message": "Fennec AI is running! 🚀"}
