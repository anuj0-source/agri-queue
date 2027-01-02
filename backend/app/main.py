"""VIDYA-SETU FastAPI application entry point."""

from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine, prepare_indexes, upgrade_progress, upgrade_marks
from app.core.responses import error_response, ok_response
from app.models import *  # noqa: F401, F403 - register models
from app.routers import analytics, auth, enrolments, institutions, intelligence, validation, wallet
from app.seed import seed_initial_data
from app.routers import activity, accounts, workflows, academic, results
from app.core.vault import protect_existing
from app.services.admissions import initialize_existing_alerts

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.validate_deployment()
    Base.metadata.create_all(bind=engine)
    upgrade_progress(engine)
    upgrade_marks(engine)
    prepare_indexes(engine)
    protect_existing(engine)
    db = SessionLocal()
    try:
        if settings.ENVIRONMENT in ("development", "test"):
            seed_initial_data(db)

        else:
            from sqlalchemy import select
            from app.models.user import User
            from app.core.security import verify_password
            demo = {"admin@aicte-india.org":"Aicte@2026","registrar@piet.edu.in":"Inst@2026",
                    "aarav.sharma@student.vidyasetu.in":"Student@2026","admin@jsmt.edu.in":"Inst@2026"}
            if any(verify_password(demo[u.email],u.password_hash)
                   for u in db.scalars(select(User).where(User.email.in_(demo.keys())))):
                raise RuntimeError("Use a fresh production database without demonstration accounts.")
        accounts.backfill(db)
        initialize_existing_alerts(db)
    finally:
        db.close()
    if settings.ENVIRONMENT == "test":
        yield
        return
    import asyncio
    from app.services.maintenance import worker
    from app.services.activation_mail import worker as mail_worker
    task = asyncio.create_task(worker())
    mail_task = asyncio.create_task(mail_worker())
    try:
        yield
    finally:
        task.cancel()
        mail_task.cancel()
        await asyncio.gather(task, mail_task, return_exceptions=True)


app = FastAPI(
    title="VIDYA-SETU API",
    openapi_url=None if settings.ENVIRONMENT=="production" else "/openapi.json",
    description="National Academic Identity & Student Enrolment Intelligence Platform for AICTE.",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

@app.middleware("http")
async def privacy_headers(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.PORTAL_URL.rstrip("/")] if settings.ENVIRONMENT=="production" else settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["WWW-Authenticate"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        headers=exc.headers,
        content=error_response(code=f"HTTP_{exc.status_code}", message=str(exc.detail)),
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content=error_response(
            code="REQUEST_VALIDATION_ERROR",
            message="One or more request fields failed validation.",
            details=[{"field": err["loc"], "message":err["msg"]} for err in exc.errors()],
        ),
    )


@app.get("/api/v1/ready")
def readiness():
    from sqlalchemy import text
    from sqlalchemy.exc import SQLAlchemyError
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1 FROM users LIMIT 1"))
    except SQLAlchemyError:
        raise HTTPException(503,"Database unavailable.") from None
    return ok_response(True)


@app.get("/api/v1/health")
def health_check():
    return ok_response(
        {
            "service": settings.APP_NAME,
            "demo": settings.ENVIRONMENT == "development",
            "version": settings.APP_VERSION,
        }
    )


app.include_router(auth.router, prefix="/api/v1")
app.include_router(accounts.router, prefix="/api/v1")
app.include_router(academic.router, prefix="/api/v1")
app.include_router(results.router, prefix="/api/v1")
app.include_router(workflows.router, prefix="/api/v1")
app.include_router(activity.router, prefix="/api/v1")
app.include_router(institutions.router, prefix="/api/v1")
app.include_router(enrolments.router, prefix="/api/v1")
app.include_router(validation.router, prefix="/api/v1")
app.include_router(analytics.router, prefix="/api/v1")
app.include_router(wallet.router, prefix="/api/v1")
app.include_router(intelligence.router, prefix="/api/v1")
