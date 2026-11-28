#!/usr/bin/env bash
# Local chaos checks (P3.S5a Task 11, docs/ops/chaos-local.md) on a compose stack of its own (project cod-chaos, host
# ports +50000, ops profile with the collector's debug exporter at `detailed`), with the role image:
#   1. stop Valkey: warmed storefront pages still answer 200, /readyz of each role says why, and Valkey's return
#      brings the api back to ready without a restart;
#   2. stop the worker: new products leave outbox events `pending` (the gauge's own SQL), and what the
#      `outbox_pending` gauge shows before, during and after;
#   3. terminate every Postgres client connection: the api answers again, without a restart.
# Each expectation is recorded as PASS or FAIL in docs/evidence/P3.S5a/chaos-local.md; a FAIL does not stop the run,
# and the script exits 1 at the end when any expectation failed.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 3600 bash scripts/ops/chaos-local.sh
#   IMAGE=<role image> (default cod-platform:image-check, built by scripts/ops/image-check.sh)
#
# Data is synthetic (the demo seed and its placeholder owner password from .env.example). No value of .env is ever
# printed. Never add `set -x`.
set -euo pipefail
cd "$(dirname "$0")/../.."
# shellcheck source=scripts/lib/wait-http.sh
. scripts/lib/wait-http.sh

[[ -f .env ]] || { echo "chaos-local: .env is missing; cp .env.example .env" >&2; exit 1; }
set -a
# shellcheck disable=SC1091 # the local, git-ignored .env
. ./.env
set +a

IMAGE=${IMAGE:-cod-platform:image-check}
export COMPOSE_PROJECT_NAME=cod-chaos APP_IMAGE=$IMAGE COMPOSE_PROFILES=ops COLLECTOR_DEBUG_VERBOSITY=detailed
export COMPOSE_OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
export INTERNAL_HMAC_KEYS=${INTERNAL_HMAC_KEYS:-k1:evidence-internal-hmac-key-synthetic-0000000001} INTERNAL_HMAC_ACTIVE_KID=${INTERNAL_HMAC_ACTIVE_KID:-k1}
export TENANT_SECRET_KEKS=${TENANT_SECRET_KEKS:-k1:3a5c7e9f1b2d4f60718293a4b5c6d7e8f9a0b1c2d3e4f5061728394a5b6c7d8e} TENANT_SECRET_ACTIVE_KID=${TENANT_SECRET_ACTIVE_KID:-k1}
# The .env.example placeholders (accepted in development, refused when deployed): never a minted key or password.
: "${QUOTE_HMAC_KEYS:=k1:change-me-quote-hmac-00000000000000000000000000}"
: "${QUOTE_HMAC_ACTIVE_KID:=k1}"
: "${DEMO_OWNER_PASSWORD:=change-me-demo-owner}"
export QUOTE_HMAC_KEYS QUOTE_HMAC_ACTIVE_KID DEMO_OWNER_PASSWORD
export AUTH_TOKEN_SECRET=${AUTH_TOKEN_SECRET:-evidence-auth-token-secret-synthetic-0123456789}
export POSTGRES_HOST_PORT=55433 PGBOUNCER_HOST_PORT=56432 VALKEY_HOST_PORT=56380 GARAGE_S3_HOST_PORT=53900
export MAILPIT_SMTP_HOST_PORT=51026 MAILPIT_UI_HOST_PORT=58026 API_HOST_PORT=53100 WORKER_HEALTH_HOST_PORT=53020
export STOREFRONT_HOST_PORT=53001 PLATFORM_DOMAIN=localhost
export SMTP_HOST=mailpit SMTP_PORT=1025 SMTP_FROM=no-reply@localhost SMTP_TLS=none SMTP_USERNAME='' SMTP_PASSWORD=''
# Teardown removes this project's volumes: refuse to run under any other project name.
[[ "$COMPOSE_PROJECT_NAME" == cod-chaos ]] || { echo "chaos-local: wrong compose project" >&2; exit 1; }

readonly STORE=demo.localhost OWNER=owner@demo.example.test PROBE_PRODUCTS=5
readonly SITE="http://127.0.0.1:$STOREFRONT_HOST_PORT" API="http://127.0.0.1:$API_HOST_PORT"
readonly WORKER_READYZ="http://127.0.0.1:$WORKER_HEALTH_HOST_PORT/readyz"
readonly GAUGE_WAIT_S=75 RECOVERY_LIMIT_S=60 PG_PROBE_S=40
out=docs/evidence/P3.S5a
report=$out/chaos-local.md
work=$(mktemp -d)
failures=0

fail() {
  echo "CHAOS-LOCAL FAILED: $*" >&2
  exit 1
}
on_exit() {
  local status=$?
  if ((status != 0 && failures == 0)); then
    docker compose logs --no-color --tail=60 migrate api worker storefront >&2 || true
  fi
  docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap on_exit EXIT

# expect <check> <expected> <observed> <ok 0|1>: one row of the results table.
expect() {
  local verdict=PASS
  [[ "$4" == 0 ]] || { verdict=FAIL; failures=$((failures + 1)); }
  printf '| %s | %s | %s | %s |\n' "$1" "$2" "$3" "$verdict" >>"$work/results.md"
}
container_of() { docker compose ps -aq "$1"; }
restarts() { docker inspect -f '{{.RestartCount}}' "$(container_of "$1")"; }
psql_value() { docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$1"; }
pending() { psql_value "SELECT count(*) FROM outbox_event WHERE status = 'pending'"; }
# get <url> [host]: "<status> <seconds> <x-nextjs-cache>" of one GET, body in $work/b.
get() {
  local -a args=(-s -D "$work/h" -o "$work/b" --max-time 10 -w '%{http_code} %{time_total}')
  [[ -n "${2:-}" ]] && args+=(-H "Host: $2")
  local result cache
  result=$(curl "${args[@]}" "$1" || true)
  cache=$(command grep -i '^x-nextjs-cache:' "$work/h" 2>/dev/null | command awk '{print $2}' | command tr -d '\r' || true)
  echo "${result:-000 0} ${cache:--}"
}
body_json() { node -e 'try{console.log(JSON.stringify(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))))}catch{console.log("(not JSON)")}' "$work/b"; }

wait_healthy() {
  local deadline=$((SECONDS + 240)) svc pending_svcs
  while ((SECONDS < deadline)); do
    pending_svcs=""
    for svc in "$@"; do
      [[ $(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$(container_of "$svc")" 2>/dev/null) == healthy ]] ||
        pending_svcs+=" $svc"
    done
    [[ -z "$pending_svcs" ]] && return 0
    sleep 2
  done
  fail "not healthy after 240 s:$pending_svcs"
}

start_stack() {
  docker image inspect "$IMAGE" >/dev/null 2>&1 || fail "no image $IMAGE; build it with scripts/ops/image-check.sh"
  docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  docker compose up -d
  wait_healthy api worker storefront
  docker compose run --rm --no-deps -T -e ROLE=migrate -e DEMO_OWNER_PASSWORD --entrypoint node migrate \
    --enable-source-maps apps/server/dist/main-seed-demo.js >/dev/null || fail "demo seed"
  wait_http 200 "$SITE/readyz" 60 || fail "storefront /readyz"
}

# shellcheck source=scripts/ops/chaos-local-steps.sh
. scripts/ops/chaos-local-steps.sh

mkdir -p "$out"
printf '| Check | Expected | Observed | Result |\n|---|---|---|---|\n' >"$work/results.md"
: >"$work/details.md"
start_stack
login_owner
chaos_valkey
chaos_worker
chaos_postgres
{
  echo "# Local chaos checks (scripts/ops/chaos-local.sh, $(date -u +%Y-%m-%dT%H:%MZ), commit $(git rev-parse --short HEAD))"
  echo
  echo "Compose project \`$COMPOSE_PROJECT_NAME\` with the role image \`$IMAGE\` and the ops profile (collector debug"
  echo "exporter). Synthetic data: the demo seed and $PROBE_PRODUCTS probe products. Readiness bodies hold fixed reason"
  echo "codes only. What the results mean and what follows from them: \`docs/ops/chaos-local.md\`."
  echo
  echo "## Results"
  echo
  command cat "$work/results.md"
  echo
  echo "## Details"
  echo
  command cat "$work/details.md"
} >"$report"
if ((failures > 0)); then
  echo "CHAOS-LOCAL: $failures expectation(s) failed ($report)" >&2
  exit 1
fi
echo "CHAOS-LOCAL-OK ($report)"
