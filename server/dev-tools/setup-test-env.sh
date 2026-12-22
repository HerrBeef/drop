#!/usr/bin/env bash
#
# setup-test-env.sh - reproducible local test environment for Headwater.
#
# Builds the production image (server + torrential + nginx in ONE container,
# like the root Dockerfile deployment), starts it next to a PostgreSQL 19
# container, and creates an admin user automatically on a fresh database.
#
# Usage:
#   ./setup-test-env.sh           build + start + create admin (idempotent)
#   ./setup-test-env.sh --clean   remove all test containers, the postgres
#                                  volume, the network and the image, then exit
#
# Configuration (environment variables, all optional):
#   HEADWATER_ADMIN_USERNAME  admin username          (default: admin)
#   HEADWATER_ADMIN_EMAIL     admin email             (default: admin@example.com)
#   HEADWATER_ADMIN_PASSWORD  admin password          (default: headwater123)
#   HEADWATER_HOST_PORT       host port for the web UI (default: 4000)
#
# Notes:
# - The script manages server/.env.pg19 (gitignored): it is regenerated from
#   server/.env on every run with DATABASE_URL pointing at the postgres
#   container and the host DATA/LIBRARY lines removed. If server/.env does
#   not exist, a minimal env file with a generated session secret is written.
# - server/.data and server/.library are bind-mounted into the container and
#   preserved between runs (also by --clean). Delete them manually for a
#   truly empty instance.
# - Re-running against a database that already has users skips admin creation
#   and instead verifies that the configured credentials can sign in.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SERVER_DIR="$REPO_ROOT/server"

NETWORK="${HEADWATER_NETWORK:-headwater-test}"
PG_CONTAINER="${HEADWATER_PG_CONTAINER:-headwater-postgres}"
PG_VOLUME="${HEADWATER_PG_VOLUME:-headwater_pgdata}"
PG_IMAGE="${HEADWATER_PG_IMAGE:-postgres:19-alpine}"
APP_CONTAINER="${HEADWATER_APP_CONTAINER:-headwater-test}"
APP_IMAGE="${HEADWATER_APP_IMAGE:-headwater-test:local}"
HOST_PORT="${HEADWATER_HOST_PORT:-4000}"
ENV_FILE="$SERVER_DIR/.env.pg19"

ADMIN_USERNAME="${HEADWATER_ADMIN_USERNAME:-admin}"
ADMIN_EMAIL="${HEADWATER_ADMIN_EMAIL:-admin@example.com}"
ADMIN_PASSWORD="${HEADWATER_ADMIN_PASSWORD:-headwater123}"

BASE_URL="http://127.0.0.1:$HOST_PORT"
DATABASE_URL="postgres://drop:drop@$PG_CONTAINER:5432/drop"

log() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nerror: %s\n' "$*" >&2; exit 1; }

for cmd in docker curl jq sed; do
  command -v "$cmd" >/dev/null || fail "required command not found: $cmd"
done

clean() {
  log "removing test environment"
  docker rm -f "$APP_CONTAINER" 2>/dev/null || true
  docker rm -f "$PG_CONTAINER" 2>/dev/null || true
  docker volume rm "$PG_VOLUME" 2>/dev/null || true
  docker network rm "$NETWORK" 2>/dev/null || true
  docker rmi "$APP_IMAGE" 2>/dev/null || true
  log "removed containers, volume, network and image (kept $SERVER_DIR/.data and .library)"
}

if [[ "${1:-}" == "--clean" ]]; then
  clean
  exit 0
fi

# --- network ---------------------------------------------------------------
docker network inspect "$NETWORK" >/dev/null 2>&1 \
  || docker network create "$NETWORK" >/dev/null
log "network $NETWORK ready"

# --- postgres --------------------------------------------------------------
if ! docker ps -a --format '{{.Names}}' | grep -qx "$PG_CONTAINER"; then
  log "creating postgres container $PG_CONTAINER ($PG_IMAGE)"
  docker run -d --name "$PG_CONTAINER" --network "$NETWORK" \
    -e POSTGRES_USER=drop -e POSTGRES_PASSWORD=drop -e POSTGRES_DB=drop \
    -v "$PG_VOLUME":/var/lib/postgresql \
    -p 5432:5432 "$PG_IMAGE" >/dev/null
elif [[ "$(docker inspect -f '{{.State.Running}}' "$PG_CONTAINER")" != "true" ]]; then
  docker start "$PG_CONTAINER" >/dev/null
fi
docker network inspect "$NETWORK" --format '{{range .Containers}}{{.Name}} {{end}}' \
  | grep -qw "$PG_CONTAINER" || docker network connect "$NETWORK" "$PG_CONTAINER"

log "waiting for postgres"
for _ in $(seq 1 30); do
  docker exec "$PG_CONTAINER" pg_isready -U drop -d drop >/dev/null 2>&1 && break
  sleep 2
done
docker exec "$PG_CONTAINER" pg_isready -U drop -d drop >/dev/null \
  || fail "postgres did not become ready"

# --- env file --------------------------------------------------------------
log "writing $ENV_FILE"
if [[ -f "$SERVER_DIR/.env" ]]; then
  sed -E \
    -e "s|^DATABASE_URL=.*|DATABASE_URL=$DATABASE_URL|" \
    -e "s|^EXTERNAL_URL=.*|EXTERNAL_URL=http://localhost:$HOST_PORT|" \
    -e 's|^([A-Za-z_]+)="(.*)"$|\1=\2|' \
    -e '/^DATA=/d' -e '/^LIBRARY=/d' \
    "$SERVER_DIR/.env" > "$ENV_FILE"
else
  SECRET="$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  {
    echo "DATABASE_URL=$DATABASE_URL"
    echo "SESSION_SECRET=$SECRET"
    echo "EXTERNAL_URL=http://localhost:$HOST_PORT"
    echo "NUXT_PORT=4000"
  } > "$ENV_FILE"
fi
chmod 600 "$ENV_FILE"

# --- build -----------------------------------------------------------------
log "building image $APP_IMAGE (first build can take several minutes)"
docker build -t "$APP_IMAGE" -f "$REPO_ROOT/Dockerfile" "$REPO_ROOT"

# --- run -------------------------------------------------------------------
mkdir -p "$SERVER_DIR/.data" "$SERVER_DIR/.library"
docker rm -f "$APP_CONTAINER" >/dev/null 2>&1 || true
log "starting $APP_CONTAINER"
docker run -d --name "$APP_CONTAINER" --network "$NETWORK" --restart unless-stopped \
  --env-file "$ENV_FILE" \
  -e DATABASE_URL="$DATABASE_URL" \
  -p "$HOST_PORT":3000 \
  -v "$SERVER_DIR/.data":/data \
  -v "$SERVER_DIR/.library":/library \
  "$APP_IMAGE" >/dev/null

log "waiting for the app (applies database migrations on first start)"
for _ in $(seq 1 120); do
  curl -sf -o /dev/null "$BASE_URL/api/v1" && break
  sleep 2
done
curl -sf -o /dev/null "$BASE_URL/api/v1" \
  || fail "app did not become healthy - check: docker logs $APP_CONTAINER"

# --- admin user ------------------------------------------------------------
SETUP_TOKEN="$(docker logs "$APP_CONTAINER" 2>&1 \
  | grep -aoE 'setup\?token=[0-9a-f-]{36}' | head -1 | cut -d= -f2 || true)"

if [[ -n "$SETUP_TOKEN" ]]; then
  log "creating admin user '$ADMIN_USERNAME'"
  EXPIRES="$(date -u -d '+1 year' +%Y-%m-%dT%H:%M:%SZ)"
  INVITATION="$(curl -sf -X POST "$BASE_URL/api/v1/admin/auth/invitation" \
    -H "Authorization: Bearer $SETUP_TOKEN" \
    -H 'Content-Type: application/json' \
    --data-binary "$(jq -n --arg u "$ADMIN_USERNAME" --arg e "$ADMIN_EMAIL" --arg x "$EXPIRES" \
      '{username:$u,email:$e,expires:$x,isAdmin:true}')")" \
    || fail "failed to create admin invitation"
  INVITATION_ID="$(jq -r .id <<<"$INVITATION")"
  [[ -n "$INVITATION_ID" && "$INVITATION_ID" != "null" ]] \
    || fail "invitation response did not contain an id"
  curl -sf -X POST "$BASE_URL/api/v1/auth/signup/simple" \
    -H 'Content-Type: application/json' \
    --data-binary "$(jq -n --arg u "$ADMIN_USERNAME" --arg e "$ADMIN_EMAIL" \
      --arg p "$ADMIN_PASSWORD" --arg i "$INVITATION_ID" \
      '{username:$u,email:$e,password:$p,invitation:$i,displayName:$u}')" >/dev/null \
    || fail "failed to create the admin user"
  curl -sf -X POST "$BASE_URL/api/v1/setup" \
    -H "Authorization: Bearer $SETUP_TOKEN" >/dev/null \
    || fail "failed to finish the setup"
else
  log "no setup token in logs - database already has users, skipping admin creation"
fi

if curl -sf -X POST "$BASE_URL/api/v1/auth/signin/simple" \
  -H 'Content-Type: application/json' \
  --data-binary "$(jq -n --arg u "$ADMIN_USERNAME" --arg p "$ADMIN_PASSWORD" \
    '{username:$u,password:$p}')" >/dev/null; then
  log "admin sign-in verified for '$ADMIN_USERNAME'"
else
  fail "admin sign-in failed for '$ADMIN_USERNAME' - the database may already contain other users; run with --clean for a fresh start or override HEADWATER_ADMIN_*"
fi

cat <<EOF

Headwater test environment is ready:
  URL:    $BASE_URL
  Admin:  $ADMIN_USERNAME / $ADMIN_PASSWORD
  Logs:   docker logs -f $APP_CONTAINER
  Stop:   docker rm -f $APP_CONTAINER $PG_CONTAINER
  Reset:  $0 --clean
EOF
