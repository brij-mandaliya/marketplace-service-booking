from __future__ import annotations

import hmac
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as package_version
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from prometheus_fastapi_instrumentator import Instrumentator
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text

from app.core.config import settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.core.middleware import RequestContextMiddleware
from app.core.rate_limit import limiter
from app.core.redis import close_redis_client, redis_healthcheck
from app.db.session import engine

configure_logging()
logger = get_logger("app")


def _read_version() -> str:
    """Single source of truth: the version in pyproject.toml."""
    try:
        return package_version("service-booking-marketplace")
    except PackageNotFoundError:
        pass
    # The Docker image installs dependencies only, not the project itself.
    pyproject = Path(__file__).resolve().parent.parent / "pyproject.toml"
    try:
        match = re.search(r'^version\s*=\s*"([^"]+)"', pyproject.read_text(), re.MULTILINE)
    except OSError:
        match = None
    return match.group(1) if match else "0.0.0+local"


APP_VERSION = _read_version()


def _init_sentry() -> None:
    if not settings.SENTRY_DSN:
        return
    try:
        import sentry_sdk

        sentry_sdk.init(
            dsn=settings.SENTRY_DSN,
            environment=settings.APP_ENV,
            traces_sample_rate=settings.SENTRY_TRACES_SAMPLE_RATE,
            send_default_pii=False,  # type: ignore[call-arg]
        )
        logger.info("sentry.enabled")
    except Exception:  # noqa: BLE001
        logger.exception("sentry.init_failed")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    logger.info(
        "app.startup",
        env=settings.APP_ENV,
        payment_provider=settings.PAYMENT_PROVIDER,
    )
    yield
    await close_redis_client()
    await engine.dispose()
    logger.info("app.shutdown")


def create_app() -> FastAPI:
    _init_sentry()

    app = FastAPI(
        title=settings.APP_NAME,
        version=APP_VERSION,
        description=(
            "Service booking marketplace with Stripe Connect split payments, "
            "an append-only ledger, and a webhook-first payment lifecycle."
        ),
        lifespan=lifespan,
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url="/redoc" if settings.docs_enabled else None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
    )

    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # type: ignore[arg-type]

    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )

    register_exception_handlers(app)

    from app.modules.admin.router import router as admin_router
    from app.modules.auth.router import router as auth_router
    from app.modules.availability.router import router as availability_router
    from app.modules.bookings.router import router as bookings_router
    from app.modules.catalog.router import router as catalog_router
    from app.modules.vendors.router import router as vendors_router
    from app.modules.webhooks.router import router as webhooks_router

    api_routers = [
        auth_router,
        vendors_router,
        catalog_router,
        availability_router,
        bookings_router,
        admin_router,
    ]
    for router in api_routers:
        app.include_router(router, prefix=settings.API_V1_PREFIX)
    app.include_router(webhooks_router)

    @app.get("/", include_in_schema=False)
    async def root() -> dict[str, str]:
        body = {
            "service": settings.APP_NAME,
            "version": APP_VERSION,
            "docs": "/docs" if settings.docs_enabled else "disabled",
        }
        if settings.is_development:
            body["payment_provider"] = settings.PAYMENT_PROVIDER
        return body

    @app.get("/health", tags=["system"])
    async def health() -> JSONResponse:
        checks = {"database": "ok", "redis": "ok"}
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
        except Exception:  # noqa: BLE001
            checks["database"] = "error"
        if not await redis_healthcheck():
            checks["redis"] = "error"
        status_code = 200 if all(v == "ok" for v in checks.values()) else 503
        return JSONResponse(
            {"status": "ok" if status_code == 200 else "degraded", **checks},
            status_code=status_code,
        )

    @app.middleware("http")
    async def _protect_metrics(request: Request, call_next):  # noqa: ANN001, ANN202
        # /metrics exposes internals (routes, error rates). Require a bearer
        # token when one is configured (mandatory in production).
        if request.url.path == "/metrics" and settings.METRICS_TOKEN:
            supplied = request.headers.get("authorization", "")
            expected = f"Bearer {settings.METRICS_TOKEN}"
            if not hmac.compare_digest(supplied.encode(), expected.encode()):
                return JSONResponse({"detail": "Unauthorized"}, status_code=401)
        return await call_next(request)

    Instrumentator(
        should_group_status_codes=True,
        excluded_handlers=["/metrics", "/health"],
    ).instrument(app).expose(app, endpoint="/metrics", include_in_schema=False)

    return app


app = create_app()
