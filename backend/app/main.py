"""VIDYA-SETU FastAPI application entry point."""

from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.responses import error_response, ok_response
from app.models import *  # noqa: F401, F403 - register models
from app.routers import analytics, auth, enrolments, institutions, intelligence, validation, wallet
from app.seed import seed_initial_data
from app.routers import activity
from app.services.admissions import initialize_existing_alerts

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
        initialize_existing_alerts(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="VIDYA-SETU API",
    description="National Academic Identity & Student Enrolment Intelligence Platform for AICTE.",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content=error_response(code=f"HTTP_{exc.status_code}", message=str(exc.detail)),
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content=error_response(
            code="REQUEST_VALIDATION_ERROR",
            message="One or more request fields failed validation.",
            details=exc.errors(),
        ),
    )


@app.get("/api/v1/health")
def health_check():
    return ok_response(
        {
            "service": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "apaar_provider_mode": settings.APAAR_PROVIDER_MODE,
        }
    )


app.include_router(auth.router, prefix="/api/v1")
app.include_router(activity.router, prefix="/api/v1")
app.include_router(institutions.router, prefix="/api/v1")
app.include_router(enrolments.router, prefix="/api/v1")
app.include_router(validation.router, prefix="/api/v1")
app.include_router(analytics.router, prefix="/api/v1")
app.include_router(wallet.router, prefix="/api/v1")
app.include_router(intelligence.router, prefix="/api/v1")
