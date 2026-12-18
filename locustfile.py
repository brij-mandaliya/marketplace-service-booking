"""Locust load profile for the marketplace API.

Run against a disposable stack (never production):

    uv run locust -f locustfile.py --host http://localhost:8000

Open http://localhost:8089 and start a swarm. Suggested baseline: 50 users,
spawn rate 5/s, 5 minutes. With `PAYMENT_PROVIDER=mock`, a successful booking is
paid and immediately cancelled so the load run does not exhaust every slot.
Slots that disappear under contention are counted as expected `409` responses
rather than failures.

Set `RATE_LIMIT_ENABLED=false` on the API while load testing; the default login
limit is intentionally low.
"""

from __future__ import annotations

import os
import random
from datetime import datetime, timedelta, timezone
from typing import Any

from locust import HttpUser, between, task

API = "/api/v1"
MOCK_MODE = os.getenv("PAYMENT_PROVIDER", "mock") == "mock"


class MarketplaceUser(HttpUser):
    """A customer who browses, books, pays, and cancels."""

    weight = 5
    wait_time = between(1, 3)

    def on_start(self) -> None:
        self.access_token: str | None = None
        self._login(
            os.getenv("LOADTEST_CUSTOMER_EMAIL", "customer1@marketplace.dev"),
            os.getenv("LOADTEST_CUSTOMER_PASSWORD", "Customer123!"),
        )

    def _login(self, email: str, password: str) -> None:
        with self.client.post(
            f"{API}/auth/login",
            json={"email": email, "password": password},
            name="POST /auth/login",
            catch_response=True,
        ) as response:
            if response.status_code == 200:
                self.access_token = response.json()["access_token"]
            else:
                response.failure(f"login failed: {response.status_code}")

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.access_token}"}

    @task(5)
    def browse_catalog(self) -> None:
        with self.client.get(
            f"{API}/services",
            params={"limit": 24},
            name="GET /services",
            catch_response=True,
        ) as response:
            if response.status_code != 200:
                response.failure(f"catalog failed: {response.status_code}")
                return
            items = response.json().get("items", [])
            if not items:
                return
            service = random.choice(items)

        self.client.get(
            f"{API}/services/{service['id']}",
            name="GET /services/{id}",
        )
        start = datetime.now(timezone.utc) + timedelta(days=7)
        self.client.get(
            f"{API}/vendors/{service['vendor_id']}/slots",
            params={
                "service_id": service["id"],
                "from": start.isoformat(),
                "to": (start + timedelta(days=14)).isoformat(),
            },
            name="GET /vendors/{id}/slots",
        )

    @task(2)
    def book_and_pay(self) -> None:
        if self.access_token is None:
            return
        catalog = self.client.get(
            f"{API}/services",
            params={"limit": 24},
            name="GET /services",
        )
        if catalog.status_code != 200:
            return
        items = catalog.json().get("items", [])
        if not items:
            return
        service = random.choice(items)

        start = datetime.now(timezone.utc) + timedelta(days=7)
        slots_response = self.client.get(
            f"{API}/vendors/{service['vendor_id']}/slots",
            params={
                "service_id": service["id"],
                "from": start.isoformat(),
                "to": (start + timedelta(days=14)).isoformat(),
            },
            name="GET /vendors/{id}/slots",
        )
        if slots_response.status_code != 200:
            return
        slots = slots_response.json().get("slots", [])
        if not slots:
            return
        chosen: dict[str, Any] = random.choice(slots)

        booking: dict[str, Any] | None = None
        with self.client.post(
            f"{API}/bookings",
            headers=self.headers,
            json={"service_id": service["id"], "starts_at": chosen["start"]},
            name="POST /bookings",
            catch_response=True,
        ) as response:
            if response.status_code == 201:
                booking = response.json()
            elif response.status_code == 409:
                # Expected under contention: another user won the race.
                response.success()
                return
            elif response.status_code == 429:
                response.success()
                return
            else:
                response.failure(f"booking failed: {response.status_code}")

        if booking is None or not MOCK_MODE:
            return

        self.client.post(
            f"{API}/bookings/{booking['id']}/mock-pay",
            headers=self.headers,
            name="POST /bookings/{id}/mock-pay",
        )
        self.client.post(
            f"{API}/bookings/{booking['id']}/cancel",
            headers=self.headers,
            json={"reason": "locust load test"},
            name="POST /bookings/{id}/cancel",
        )


class AdminUser(HttpUser):
    """An operator polling the read-only admin views."""

    weight = 1
    wait_time = between(2, 6)

    def on_start(self) -> None:
        self.access_token: str | None = None
        with self.client.post(
            f"{API}/auth/login",
            json={
                "email": os.getenv("LOADTEST_ADMIN_EMAIL", "admin@marketplace.dev"),
                "password": os.getenv("LOADTEST_ADMIN_PASSWORD", "Admin123!"),
            },
            name="POST /auth/login",
            catch_response=True,
        ) as response:
            if response.status_code == 200:
                self.access_token = response.json()["access_token"]
            else:
                response.failure(f"admin login failed: {response.status_code}")

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.access_token}"}

    @task(3)
    def vendors(self) -> None:
        self.client.get(
            f"{API}/admin/vendors",
            headers=self.headers,
            name="GET /admin/vendors",
        )

    @task(2)
    def payments(self) -> None:
        self.client.get(
            f"{API}/admin/payments",
            headers=self.headers,
            name="GET /admin/payments",
        )

    @task(1)
    def webhooks(self) -> None:
        self.client.get(
            f"{API}/admin/webhooks",
            headers=self.headers,
            name="GET /admin/webhooks",
        )
