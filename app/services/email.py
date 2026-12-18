from __future__ import annotations

import html

import structlog

from app.core.config import settings

logger = structlog.get_logger("email")


def esc(value: object) -> str:
    """HTML-escape user-controlled text before putting it in an email."""
    return html.escape(str(value), quote=True)


def _redact(address: str) -> str:
    local, _, domain = address.partition("@")
    return f"{local[:2]}***@{domain}" if domain else "***"


def _render(subject: str, body_html: str) -> str:
    return (
        f"<div style='font-family:system-ui,sans-serif;max-width:560px;margin:auto'>"
        f"<h2>{esc(subject)}</h2><p>{body_html}</p>"
        f"<hr/><p style='color:#888;font-size:12px'>{esc(settings.APP_NAME)}</p></div>"
    )


async def send_email(to: str, subject: str, body_html: str) -> None:
    """Send an email via Resend, or log it when no API key is configured.

    ``body_html`` must already be safe HTML: escape every user-supplied value
    with :func:`esc`. Message bodies can contain secrets (password-reset
    links), so they are only ever logged in development, where no provider is
    configured and the log is how a developer reads the email.
    """
    html_doc = _render(subject, body_html)
    if not settings.RESEND_API_KEY:
        if settings.is_development:
            logger.info("email.logged", to=to, subject=subject, body=body_html)
        else:  # pragma: no cover - the settings validator prevents this
            logger.error("email.no_provider", to=_redact(to), subject=subject)
        return
    try:
        import resend

        resend.api_key = settings.RESEND_API_KEY
        await resend.Emails.send_async(
            {
                "from": settings.EMAIL_FROM,
                "to": [to],
                "subject": subject,
                "html": html_doc,
            }
        )
        logger.info("email.sent", to=_redact(to), subject=subject)
    except Exception as exc:  # noqa: BLE001 - email must never break a flow
        logger.warning("email.failed", to=_redact(to), subject=subject, error=str(exc))


def send_email_sync(to: str, subject: str, body_html: str) -> None:
    """Synchronous wrapper for Celery tasks (safe inside an event loop)."""
    from app.workers.async_utils import run_coroutine_sync

    try:
        run_coroutine_sync(send_email(to, subject, body_html))
    except Exception:  # noqa: BLE001 - email must never break a booking flow
        logger.exception("email.sync_failed", to=_redact(to), subject=subject)
