from __future__ import annotations

from app.services.email import _redact, esc
from app.workers.tasks_email import _format_amount


def test_user_controlled_text_is_escaped() -> None:
    hostile = '<a href="https://evil.example">Click</a><script>alert(1)</script>'
    escaped = esc(hostile)
    assert "<" not in escaped and ">" not in escaped
    assert "&lt;script&gt;" in escaped
    assert "&quot;" in escaped


def test_email_addresses_are_redacted_in_logs() -> None:
    assert _redact("someone@example.com") == "so***@example.com"
    assert "someone" not in _redact("someone@example.com")


def test_amount_formatting_uses_currency_exponent() -> None:
    assert _format_amount(50_000, "inr") == "500.00 INR"
    assert _format_amount(1_234_505, "USD") == "12,345.05 USD"
    assert _format_amount(5_000, "JPY") == "5,000 JPY"
