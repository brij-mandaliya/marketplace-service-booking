from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application configuration.

    Every value can be supplied through the environment. Sensible development
    defaults let ``docker compose up`` work with zero setup, while production
    deployments are forced to provide a real secret (see the validator below).
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    APP_NAME: str = "Service Booking Marketplace"
    APP_ENV: Literal["development", "staging", "production"] = "development"
    API_V1_PREFIX: str = "/api/v1"
    WEB_URL: str = "http://localhost:3000"
    LOG_LEVEL: str = "INFO"
    LOG_JSON: bool = False

    DATABASE_URL: str = "postgresql+asyncpg://marketplace:marketplace@localhost:5432/marketplace"
    DATABASE_URL_SYNC: str = (
        "postgresql+psycopg://marketplace:marketplace@localhost:5432/marketplace"
    )
    REDIS_URL: str = "redis://localhost:6379/0"
    DB_ECHO: bool = False

    JWT_SECRET: str = "dev-insecure-change-me-0123456789abcdef0123456789abcdef"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TTL_MIN: int = 15
    JWT_REFRESH_TTL_DAYS: int = 30
    PASSWORD_RESET_TTL_MIN: int = 30

    PAYMENT_PROVIDER: Literal["stripe", "mock"] = "mock"
    STRIPE_SECRET_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""
    STRIPE_API_VERSION: str = "2025-01-27.acacia"
    STRIPE_CONNECT_REFRESH_URL: str = "http://localhost:3000/vendor/onboarding/refresh"
    STRIPE_CONNECT_RETURN_URL: str = "http://localhost:3000/vendor/onboarding/done"

    DEFAULT_COMMISSION_BPS: int = 1500
    BOOKING_HOLD_MINUTES: int = 15
    AUTO_COMPLETE_GRACE_HOURS: int = 2
    SLOT_STEP_MINUTES: int = 30
    MIN_SERVICE_PRICE_MINOR: int = 100
    MAX_SERVICE_PRICE_MINOR: int = 1_000_000_000

    RESEND_API_KEY: str | None = None
    EMAIL_FROM: str = "bookings@example.com"

    SENTRY_DSN: str | None = None
    SENTRY_TRACES_SAMPLE_RATE: float = 0.0

    CORS_ORIGINS: list[str] = ["http://localhost:3000"]
    RATE_LIMIT_ENABLED: bool = True

    # Account-level login throttling (independent of client IP).
    # A rotated refresh token presented again within this window is treated as
    # a lost response (reload mid-refresh), not theft. 0 disables the grace.
    REFRESH_REUSE_GRACE_SECONDS: int = 30
    LOGIN_MAX_FAILURES: int = 10
    LOGIN_LOCKOUT_MINUTES: int = 15
    # A customer may hold at most this many unpaid (PENDING_PAYMENT) bookings.
    MAX_PENDING_BOOKINGS_PER_CUSTOMER: int = 3

    # Refresh-token cookie used by browser clients (``X-Auth-Transport: cookie``).
    REFRESH_COOKIE_NAME: str = "sb_refresh"
    REFRESH_COOKIE_PATH: str = "/api/v1/auth"
    # None -> secure only in production. Browsers accept Secure cookies on localhost.
    REFRESH_COOKIE_SECURE: bool | None = None

    # Optional bearer token protecting /metrics. Empty -> metrics are public
    # (development only; production requires a token).
    METRICS_TOKEN: str = ""

    # Background reconciliation.
    STALE_WORK_MINUTES: int = 2
    STALE_PROCESSING_MINUTES: int = 10
    WEBHOOK_PAYLOAD_RETENTION_DAYS: int = 90

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _split_cors(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip().startswith("["):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("JWT_SECRET")
    @classmethod
    def _validate_jwt_secret(cls, value: str, info) -> str:  # noqa: ANN001
        app_env = (info.data or {}).get("APP_ENV", "development")
        if app_env != "development" and (
            value.startswith("dev-") or "insecure" in value or len(value) < 32
        ):
            raise ValueError("JWT_SECRET must be a strong 32+ character secret outside development")
        return value

    @model_validator(mode="after")
    def _validate_deployment_safety(self) -> Settings:
        """Refuse to boot with configuration that is only safe on a laptop.

        The mock payment provider trusts unsigned webhooks and exposes
        ``/mock-pay``; it must never run where real users can reach it.
        """
        if self.APP_ENV == "development":
            return self
        problems: list[str] = []
        if self.PAYMENT_PROVIDER != "stripe":
            problems.append("PAYMENT_PROVIDER must be 'stripe' outside development")
        if not self.STRIPE_SECRET_KEY:
            problems.append("STRIPE_SECRET_KEY is required outside development")
        if not self.STRIPE_WEBHOOK_SECRET:
            problems.append("STRIPE_WEBHOOK_SECRET is required outside development")
        if not self.RESEND_API_KEY:
            problems.append("RESEND_API_KEY is required outside development")
        if self.APP_ENV == "production" and not self.METRICS_TOKEN:
            problems.append("METRICS_TOKEN is required in production")
        if problems:
            raise ValueError("; ".join(problems))
        return self

    @property
    def is_production(self) -> bool:
        return self.APP_ENV == "production"

    @property
    def is_development(self) -> bool:
        return self.APP_ENV == "development"

    @property
    def mock_payments_enabled(self) -> bool:
        return self.PAYMENT_PROVIDER == "mock" and self.is_development

    @property
    def refresh_cookie_secure(self) -> bool:
        if self.REFRESH_COOKIE_SECURE is not None:
            return self.REFRESH_COOKIE_SECURE
        return self.is_production

    @property
    def docs_enabled(self) -> bool:
        return self.APP_ENV != "production"

    @property
    def commission_bps(self) -> int:
        return self.DEFAULT_COMMISSION_BPS


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
