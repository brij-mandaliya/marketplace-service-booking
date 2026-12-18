from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.core.config import Settings

STRONG = "x" * 48
PROD_OK = {
    "APP_ENV": "production",
    "JWT_SECRET": STRONG,
    "PAYMENT_PROVIDER": "stripe",
    "STRIPE_SECRET_KEY": "sk_live_123",
    "STRIPE_WEBHOOK_SECRET": "whsec_123",
    "RESEND_API_KEY": "re_123",
    "METRICS_TOKEN": "metrics-token",
}


def make(**overrides: object) -> Settings:
    return Settings(_env_file=None, **{**PROD_OK, **overrides})  # type: ignore[arg-type]


def test_valid_production_configuration_boots() -> None:
    settings = make()
    assert settings.is_production
    assert not settings.mock_payments_enabled
    assert settings.refresh_cookie_secure


@pytest.mark.parametrize(
    ("override", "message"),
    [
        ({"PAYMENT_PROVIDER": "mock"}, "PAYMENT_PROVIDER"),
        ({"STRIPE_WEBHOOK_SECRET": ""}, "STRIPE_WEBHOOK_SECRET"),
        ({"STRIPE_SECRET_KEY": ""}, "STRIPE_SECRET_KEY"),
        ({"RESEND_API_KEY": None}, "RESEND_API_KEY"),
        ({"METRICS_TOKEN": ""}, "METRICS_TOKEN"),
        ({"JWT_SECRET": "dev-insecure-change-me-0123456789abcdef0123"}, "JWT_SECRET"),
        ({"JWT_SECRET": "short"}, "JWT_SECRET"),
    ],
)
def test_unsafe_production_configuration_is_refused(override: dict, message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        make(**override)


def test_staging_also_refuses_mock_payments() -> None:
    with pytest.raises(ValidationError, match="PAYMENT_PROVIDER"):
        make(APP_ENV="staging", PAYMENT_PROVIDER="mock")


def test_development_allows_mock_defaults() -> None:
    settings = Settings(_env_file=None, APP_ENV="development")  # type: ignore[call-arg]
    assert settings.mock_payments_enabled
    assert not settings.refresh_cookie_secure
