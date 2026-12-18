from __future__ import annotations

from app.modules.audit.models import AuditLog


def write_audit(
    session,  # noqa: ANN001 - accepts sync or async Session
    *,
    action: str,
    entity: str,
    entity_id: str,
    actor_id=None,  # noqa: ANN001
    details: dict | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        entity=entity,
        entity_id=str(entity_id),
        details=details or {},
    )
    session.add(entry)
    return entry
