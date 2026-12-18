#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# One entrypoint for every backend process:
#   api     -> Gunicorn + Uvicorn workers
#   worker  -> Celery worker
#   beat    -> Celery beat scheduler
#   migrate -> Alembic upgrade + optional idempotent demo seed
#   seed    -> demo seed only
#   shell   -> interactive shell (debugging)
# ---------------------------------------------------------------------------
set -euo pipefail

cmd="${1:-api}"

log() {
  printf '[entrypoint] %s\n' "$*"
}

wait_for_database() {
  log "waiting for PostgreSQL"
  python - <<'PY'
import os
import sys
import time

import psycopg

url = os.environ["DATABASE_URL_SYNC"].replace(
    "postgresql+psycopg://", "postgresql://"
)
last_error = None
for attempt in range(1, 61):
    try:
        with psycopg.connect(url, connect_timeout=3) as conn:
            conn.execute("SELECT 1")
        print("[entrypoint] PostgreSQL is ready", flush=True)
        sys.exit(0)
    except Exception as exc:  # noqa: BLE001 - retry any connection failure
        last_error = exc
        print(
            f"[entrypoint] database not ready ({attempt}/60): {exc}",
            flush=True,
        )
        time.sleep(2)
print(f"[entrypoint] database never became ready: {last_error}", flush=True)
sys.exit(1)
PY
}

wait_for_redis() {
  log "waiting for Redis"
  python - <<'PY'
import os
import sys
import time

import redis

client = redis.from_url(os.environ["REDIS_URL"], socket_connect_timeout=3)
last_error = None
for attempt in range(1, 61):
    try:
        client.ping()
        print("[entrypoint] Redis is ready", flush=True)
        sys.exit(0)
    except Exception as exc:  # noqa: BLE001 - retry any connection failure
        last_error = exc
        print(
            f"[entrypoint] redis not ready ({attempt}/60): {exc}",
            flush=True,
        )
        time.sleep(2)
print(f"[entrypoint] redis never became ready: {last_error}", flush=True)
sys.exit(1)
PY
}

run_migrations() {
  wait_for_database
  log "applying Alembic migrations"
  alembic upgrade head

  if [[ "${SEED_DEMO_DATA:-false}" == "true" ]]; then
    log "seeding demo data (idempotent)"
    python scripts/seed.py
  else
    log "SEED_DEMO_DATA is not true; skipping demo seed"
  fi
}

case "$cmd" in
  api)
    wait_for_database
    wait_for_redis
    log "starting Gunicorn"
    exec gunicorn -c docker/gunicorn.conf.py app.main:app
    ;;
  worker)
    wait_for_database
    wait_for_redis
    log "starting Celery worker"
    exec celery -A app.workers.celery_app:celery_app worker \
      --queues="${CELERY_QUEUES:-default,payments}" \
      --loglevel="${CELERY_LOG_LEVEL:-INFO}" \
      --concurrency="${CELERY_CONCURRENCY:-2}" \
      --max-tasks-per-child=200
    ;;
  beat)
    wait_for_database
    wait_for_redis
    log "starting Celery beat"
    exec celery -A app.workers.celery_app:celery_app beat \
      --loglevel="${CELERY_LOG_LEVEL:-INFO}" \
      --schedule=/tmp/celerybeat-schedule
    ;;
  migrate)
    run_migrations
    log "migrations complete"
    ;;
  seed)
    wait_for_database
    log "seeding demo data"
    python scripts/seed.py
    ;;
  shell)
    exec /bin/bash
    ;;
  *)
    log "unknown command '$cmd'; executing it directly"
    exec "$@"
    ;;
esac
