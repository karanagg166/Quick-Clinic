#!/usr/bin/env bash
# Exercise a built backend image with an isolated, disposable PostgreSQL container.
set -euo pipefail

image="${1:?Pass the production backend image tag}"
prefix="quick-clinic-deploy-${RANDOM}-$$"
db="${prefix}-db"
api="${prefix}-api"
database_url="postgresql://postgres:qc-smoke-only@db:5432/quickclinic_smoke"
network="$(docker network create "$prefix")"
cleanup() {
  docker rm -f "$api" "$db" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run --detach --network "$network" --network-alias db --name "$db" \
  -e POSTGRES_PASSWORD=qc-smoke-only -e POSTGRES_DB=quickclinic_smoke pgvector/pgvector:pg16 >/dev/null
for attempt in {1..30}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d quickclinic_smoke >/dev/null 2>&1; then
    break
  fi
  if [[ "$attempt" == 30 ]]; then
    docker logs "$db"
    exit 1
  fi
  sleep 1
done
docker run --rm --network "$network" -e DATABASE_URL="$database_url" "$image" python -m scripts.init_db
docker run --detach --network "$network" --name "$api" --publish 127.0.0.1::4000 \
  -e NODE_ENV=production -e DOCUMENT_STORAGE_BACKEND=supabase \
  -e DATABASE_URL="$database_url" -e JWT_SECRET=qc-smoke-only-secret-at-least-32-characters \
  -e RENDER=true -e BACKEND_PUBLIC_URL=https://api.example.test \
  -e SUPABASE_URL=https://qc-smoke-only.supabase.co -e SUPABASE_SECRET_KEY=sb_secret_qc_smoke_only \
  "$image" >/dev/null
address="$(docker port "$api" 4000/tcp)"

for attempt in {1..30}; do
  if [[ "$(docker inspect --format '{{.State.Running}}' "$api")" != true ]]; then
    docker logs "$api"
    exit 1
  fi
  if body="$(curl -fsS --max-time 3 "http://$address/api/ready" 2>/dev/null)" &&
    jq -e '.status == "ready" and .database == "connected" and .service == "quick-clinic-backend"' \
      <<< "$body" >/dev/null; then
    curl -fsS --max-time 3 "http://$address/api/health" |
      jq -e '.status == "ok" and .environment == "production" and .service == "quick-clinic-backend"' >/dev/null
    printf '%s\n' 'Production image passed process and PostgreSQL readiness checks.'
    exit 0
  fi
  sleep 1
done
docker logs "$api"
exit 1
