# shellcheck shell=bash
# The live stack of the P3.S4 evidence scripts (from P3.S4b on; P3.S4a.sh carries the same steps inline): the compose
# project cod-evidence on host ports +20000, the order intake live, Turnstile on against a local siteverify stub
# (P3.S4a-siteverify-stub.mjs), the demo seed. Sourced by a driver after `set -euo pipefail` and `cd` to the repository;
# the driver sets EV_SESSION (the evidence folder's name) and EV_STUB_SCRIPT, then calls `ev_stack_env`, sets
# `trap on_exit EXIT`, and calls `ev_stack_up`. Never touches `cod` or `cod-verify`.
#
# Env a run may set: EV_SKIP_BUILD=1 (reuse cod-platform:evidence-<last image commit>), EV_KEEP_ON_FAIL=1 (leave a failed
# run's stack up), EV_REUSE_STACK=1 (a debugging run on that stack: no build, no seed; its README is not evidence),
# EV_DEBUG_DIR (keep a failed run's last exchange). The keys default to the .env.example placeholders; the Turnstile
# keys are Cloudflare's published TEST keys, set whatever the local .env holds, so a real key never reaches a run.

ev_stack_env() {
  [[ -f .env ]] || { echo "evidence: .env is missing; cp .env.example .env" >&2; exit 1; }
  set -a
  # shellcheck source=/dev/null # the local, git-ignored .env
  . ./.env
  set +a
  export COMPOSE_PROJECT_NAME=cod-evidence
  # The .env.example placeholders (accepted in development and test, refused when deployed).
  : "${INTERNAL_HMAC_KEYS:=k1:change-me-internal-hmac-000000000000000000000}" "${INTERNAL_HMAC_ACTIVE_KID:=k1}"
  : "${TENANT_SECRET_KEKS:=k1:0000000000000000000000000000000000000000000000000000000000000000}" "${TENANT_SECRET_ACTIVE_KID:=k1}"
  : "${QUOTE_HMAC_KEYS:=k1:change-me-quote-hmac-00000000000000000000000000}" "${QUOTE_HMAC_ACTIVE_KID:=k1}"
  : "${AUTH_TOKEN_SECRET:=change-me-auth-000000000000000000000000000000000000000000000000}"
  : "${DEMO_OWNER_PASSWORD:=change-me-demo-owner}"
  export INTERNAL_HMAC_KEYS INTERNAL_HMAC_ACTIVE_KID TENANT_SECRET_KEKS TENANT_SECRET_ACTIVE_KID QUOTE_HMAC_KEYS \
    QUOTE_HMAC_ACTIVE_KID AUTH_TOKEN_SECRET DEMO_OWNER_PASSWORD
  export POSTGRES_HOST_PORT=25433 PGBOUNCER_HOST_PORT=26432 VALKEY_HOST_PORT=26380 GARAGE_S3_HOST_PORT=23900
  export MAILPIT_SMTP_HOST_PORT=21026 MAILPIT_UI_HOST_PORT=28026 API_HOST_PORT=23100 WORKER_HEALTH_HOST_PORT=23020
  export STOREFRONT_HOST_PORT=23001 PLATFORM_DOMAIN=localhost
  export APP_IMAGE=${APP_IMAGE:-cod-platform:local}
  export SMTP_HOST=mailpit SMTP_PORT=1025 SMTP_FROM=no-reply@localhost AUTH_DASHBOARD_URL=http://127.0.0.1:$API_HOST_PORT/dashboard
  # Set, not unset: compose would otherwise read a Gmail block from a local .env and require TLS from Mailpit.
  export SMTP_TLS=none SMTP_USERNAME='' SMTP_PASSWORD=''
  export STOREFRONT_ASSET_BASE="http://127.0.0.1:$API_HOST_PORT/assets" STOREFRONT_THEME=default
  # Turnstile (D3412, D3415, D3431): the api checks tokens at the stub; the storefront frames its challenge page on
  # challenge.localhost with Cloudflare's always-passing TEST site key.
  export STUB_HOST_PORT=28787 STUB_CONTAINER=cod-evidence-siteverify
  export TURNSTILE_ENABLED=true TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA TURNSTILE_SITE_KEY=1x00000000000000000000AA
  export TURNSTILE_CHALLENGE_URL=http://challenge.localhost:$STOREFRONT_HOST_PORT
  export TURNSTILE_SITEVERIFY_URL=http://$STUB_CONTAINER:8787/siteverify
  # The storefront believes CF-Connecting-IP only behind Cloudflare (D3213); allowed in development and test, so a relayed
  # call can name its buyer's address as the edge would.
  export STOREFRONT_TRUST_EDGE_IP=true
  [[ "${APP_ENV:-}" == development || "${APP_ENV:-}" == test ]] || { echo "evidence: APP_ENV must be development or test" >&2; exit 1; }
  # Teardown removes this project's volumes: refuse to run under any other project name.
  [[ "$COMPOSE_PROJECT_NAME" == cod-evidence ]] || { echo "evidence: wrong compose project" >&2; exit 1; }
  [[ -n "${EV_SESSION:-}" && -f "${EV_STUB_SCRIPT:-}" ]] || { echo "evidence: EV_SESSION or EV_STUB_SCRIPT is not set" >&2; exit 1; }

  out=docs/evidence/$EV_SESSION
  api="http://127.0.0.1:$API_HOST_PORT"
  site="http://127.0.0.1:$STOREFRONT_HOST_PORT"
  work=$(mktemp -d)
  SNOWFLAKE_RE='^[1-9][0-9]{15,18}$'
  # Values are replaced anywhere in a transcript, so a short one would corrupt status codes and other digits.
  MIN_PLACEHOLDER_VALUE_LENGTH=16
  # The worker fills the projection from the outbox (D3205); a fresh stack needs a minute.
  PROJECTION_WAIT_SECONDS=240
  SCREENSHOTS_COPY_DIR=${EV_SCREENSHOTS_COPY_DIR:-/mnt/drive3/Coding/commerce/screenshots/$EV_SESSION}
  OWNER=owner@demo.example.test SECOND_OWNER=owner@second.example.test
  export DEMO_HOST=demo.localhost SECOND_HOST=second.localhost EN_HOST=demo2.localhost
  export DEMO_NAME='Demo Store' SECOND_NAME='Second Store' EN_NAME='Demo Store 2'
  APP_SERVICES=(api worker storefront)
  # The app roles wait for the migration; on a host whose disk is saturated that alone has taken over 8 minutes.
  UP_TIMEOUT_SECONDS=${EV_UP_TIMEOUT_SECONDS:-1200}
  HEALTHY_WAIT_SECONDS=900
  ev_collect_secrets
}

fail() {
  echo "EVIDENCE FAILED: $*" >&2
  if [[ -n "${EV_DEBUG_DIR:-}" ]]; then mkdir -p "$EV_DEBUG_DIR" && command cp -f "$work"/h "$work"/b "$EV_DEBUG_DIR"/ 2>/dev/null || true; fi
  exit 1
}

on_exit() {
  local status=$?
  if ((status != 0)); then
    docker compose ps -a >&2 || true
    docker compose logs --no-color --tail=40 api worker storefront >&2 || true
  fi
  # EV_KEEP_ON_FAIL=1 leaves a failed run's stack up to look at; the next run removes it first.
  if ((status != 0)) && [[ "${EV_KEEP_ON_FAIL:-}" == 1 ]]; then rm -rf "$work"; exit "$status"; fi
  docker rm -f "$STUB_CONTAINER" >/dev/null 2>&1 || true
  timeout 300 docker compose down -v --remove-orphans >/dev/null 2>&1 || timeout 300 docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}

# The values that must never appear in the output: every secret-like .env value and the keys this run signs with.
ev_collect_secrets() {
  [[ -n "${SUPERADMIN_USERNAME:-}" && -n "${SUPERADMIN_PASSWORD:-}" && -n "${COOKIE_SECRET:-}" ]] || fail "SUPERADMIN_* or COOKIE_SECRET is empty"
  secret_values=()
  local value key_list entry entries
  while IFS='=' read -r _ value; do
    value=${value%\"}; value=${value#\"}
    [[ -n "$value" ]] && secret_values+=("$value")
    [[ "$value" == *:* ]] && secret_values+=("${value#*:}")
  done < <(command grep -E '^(export[[:space:]]+)?[A-Z0-9_]*(PASSWORD|SECRET|TOKEN|_KEY|_KEYS|_KEKS)=' .env)
  ((${#secret_values[@]} >= 2)) || fail "fewer than 2 secret values in .env"
  for key_list in "$QUOTE_HMAC_KEYS" "$INTERNAL_HMAC_KEYS" "$TENANT_SECRET_KEKS"; do
    IFS=',' read -ra entries <<<"$key_list"
    for entry in "${entries[@]}"; do secret_values+=("${entry#*:}"); done
  done
}

container_of() { docker compose ps -aq "$1"; }

wait_healthy() {
  local deadline=$((SECONDS + HEALTHY_WAIT_SECONDS)) svc pending
  while ((SECONDS < deadline)); do
    pending=""
    for svc in "$@"; do
      [[ $(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$(container_of "$svc")" 2>/dev/null) == healthy ]] || pending+=" $svc"
    done
    [[ -z "$pending" ]] && return 0
    sleep 3
  done
  fail "not healthy after ${HEALTHY_WAIT_SECONDS}s:$pending"
}

# The siteverify stub joins the project's network, so the api reaches it by name; the host reaches it for its control calls.
start_stub() {
  docker rm -f "$STUB_CONTAINER" >/dev/null 2>&1 || true
  docker run -d --name "$STUB_CONTAINER" --network "${COMPOSE_PROJECT_NAME}_default" -p "127.0.0.1:$STUB_HOST_PORT:8787" \
    -v "$PWD/$EV_STUB_SCRIPT:/stub.mjs:ro" --entrypoint node "$APP_IMAGE" /stub.mjs 8787 >/dev/null
  wait_http 404 "http://127.0.0.1:$STUB_HOST_PORT/" 30 || fail "the siteverify stub did not start"
}

# The image, from a tree that matches the commit the README names. Docs, the evidence folders, the browser workflow and
# the test folders are no input: they never reach what the image runs.
ev_image_commit() {
  local -a image_inputs=(. ':!docs' ':!scripts/evidence' ':!.superpowers' ':!apps/server/tests' ':!apps/storefront/tests' ':!plugins/*/tests' ':!plugins/*/tests/*' ':!.github/workflows/browser.yml')
  local dirty
  dirty=$(git status --porcelain -- "${image_inputs[@]}")
  [[ -z "$dirty" ]] || fail "uncommitted changes outside the evidence folders:
$dirty"
  image_commit=$(git log -1 --format=%H -- "${image_inputs[@]}")
  NEXT_DEPLOYMENT_ID="$(git rev-parse --short "$image_commit")"
  export NEXT_DEPLOYMENT_ID
  built_tag="cod-platform:evidence-$NEXT_DEPLOYMENT_ID"
}

ev_build_or_reuse() {
  if [[ "${EV_SKIP_BUILD:-}" == 1 && "$APP_IMAGE" == cod-platform:local ]] && docker image inspect "$built_tag" >/dev/null 2>&1; then
    echo "reusing $built_tag (EV_SKIP_BUILD=1)"
    docker tag "$built_tag" "$APP_IMAGE"
    return 0
  fi
  local started=$SECONDS
  timeout 1500 docker compose build migrate
  docker tag "$APP_IMAGE" "$built_tag"
  echo "image built in $((SECONDS - started))s"
}

# ev_stack_up [extra-service...]: the extra services (the OTel collector) start after Postgres, before the app roles.
ev_stack_up() {
  node -e 'require("module").createRequire(require("path").resolve("apps/server/package.json"))("@cod/shared/internal-auth")' \
    2>/dev/null || fail "the shared package is not built: pnpm --filter @cod/shared build"
  ev_image_commit
  if [[ "${EV_REUSE_STACK:-}" == 1 ]]; then
    echo "reusing the running stack (EV_REUSE_STACK=1)"
    start_stub
    timeout "$UP_TIMEOUT_SECONDS" docker compose up -d "$@" "${APP_SERVICES[@]}"
  else
    docker rm -f "$STUB_CONTAINER" >/dev/null 2>&1 || true
    timeout 300 docker compose down -v --remove-orphans
    ev_build_or_reuse
    # A fresh Postgres volume can outlast its healthcheck on a loaded host, so it starts alone and is waited for.
    timeout 300 docker compose up -d postgres
    wait_healthy postgres
    start_stub
    (($# == 0)) || timeout 300 docker compose up -d "$@"
    if ! timeout "$UP_TIMEOUT_SECONDS" docker compose up -d "${APP_SERVICES[@]}"; then
      timeout 300 docker compose rm -fsv "${APP_SERVICES[@]}" migrate pgbouncer
      timeout "$UP_TIMEOUT_SECONDS" docker compose up -d "${APP_SERVICES[@]}"
    fi
  fi
  wait_healthy api worker storefront
  wait_http 200 "$api/readyz" 120 || fail "api /readyz"
  wait_http 200 "$site/livez" 60 || fail "storefront /livez"
  deployment_id=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$(container_of storefront)" | command grep '^NEXT_DEPLOYMENT_ID=' | command cut -d= -f2-)
  [[ "${EV_REUSE_STACK:-}" == 1 || "$deployment_id" == "$NEXT_DEPLOYMENT_ID" ]] || fail "the storefront runs deployment '$deployment_id', expected '$NEXT_DEPLOYMENT_ID'"
  [[ "${EV_REUSE_STACK:-}" == 1 ]] && return 0
  # A loaded host can take minutes to boot the seed (Vendure bootstrap plus image uploads).
  timeout 900 docker compose run --rm --no-deps -e DEMO_OWNER_PASSWORD --entrypoint node migrate apps/server/dist/main-seed-demo.js \
    >"$work/seed.log" 2>&1 || fail "the demo seed failed: $(command tail -20 "$work/seed.log")"
}

# Every call from this host shares one client address (the shared buckets live in Valkey).
reset_limits() {
  timeout 30 docker compose exec -T valkey sh -c "valkey-cli --scan --pattern 'rl:*' | xargs -r valkey-cli del" >/dev/null
}

psql_value() { timeout 30 docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -At -c "$1"' _ "$1"; }
valkey_value() { timeout 30 docker compose exec -T valkey valkey-cli "$@" | command tr -d '\r'; }
