from __future__ import annotations

import enum

from sqlalchemy import Enum as SAEnum


def enum_type(enum_cls: type[enum.Enum], name: str) -> SAEnum:
    """PostgreSQL native enum bound to a Python enum.

    Python enum members use uppercase names equal to their values, so the
    database values are stable and readable in raw SQL.
    """
    return SAEnum(
        enum_cls,
        name=name,
        native_enum=True,
        validate_strings=True,
    )
