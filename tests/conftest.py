from __future__ import annotations

import os

import pytest


def pytest_collection_modifyitems(config, items):  # noqa: ANN001
    if os.getenv("RUN_INTEGRATION") == "1":
        return
    skip = pytest.mark.skip(reason="set RUN_INTEGRATION=1 with Postgres/Redis running")
    for item in items:
        if "integration" in item.keywords:
            item.add_marker(skip)
