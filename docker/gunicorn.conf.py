"""Gunicorn configuration for the FastAPI API container.

Uvicorn workers keep the ASGI event loop, while Gunicorn provides process
management, graceful restarts and worker recycling.
"""

from __future__ import annotations

import os

bind = "0.0.0.0:8000"
workers = int(os.getenv("GUNICORN_WORKERS", "2"))
worker_class = "uvicorn.workers.UvicornWorker"
timeout = int(os.getenv("GUNICORN_TIMEOUT", "60"))
graceful_timeout = int(os.getenv("GUNICORN_GRACEFUL_TIMEOUT", "30"))
keepalive = 5
max_requests = 1000
max_requests_jitter = 100
# Only trust X-Forwarded-For / X-Forwarded-Proto from known proxies. Trusting
# "*" lets any client choose its own IP, which defeats IP rate limiting.
# Set FORWARDED_ALLOW_IPS to your load balancer / reverse proxy address(es),
# comma-separated (CIDR ranges are accepted).
forwarded_allow_ips = os.getenv("FORWARDED_ALLOW_IPS", "127.0.0.1")
accesslog = "-"
errorlog = "-"
loglevel = os.getenv("LOG_LEVEL", "info").lower()
capture_output = True
