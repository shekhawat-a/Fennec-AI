"""FastAPI application entrypoint for Fennec AI."""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import init_db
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

# CORS Setup: Allow frontend access during local development and evaluation
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(dashboard_router.router, prefix="/api/dashboard", tags=["Dashboard"])
app.include_router(drives_router.router, prefix="/api/drives", tags=["Job Drives"])
app.include_router(recruiter_router.router, prefix="/api/recruiter", tags=["Recruiter"])
app.include_router(interview_router.router, prefix="/api/interview", tags=["Interview"])
app.include_router(ingest_router.router)
app.include_router(system_router.router, prefix="/api/system", tags=["System"])


@app.get("/health")
def health_check():
    return {"status": "ok", "message": "Fennec AI is running! 🚀"}
