#!/usr/bin/env bash
# Proof-of-working evidence for P3.S4a (CLAUDE.md §3a.14): runs the real compose stack under its own project (cod-evidence,
# host ports +20000) with the order intake live and Turnstile on (the api checks tokens against a local siteverify stub,
# the storefront frames its own challenge page with Cloudflare's published TEST site key), seeds the demo businesses, gives
# the Arabic and the English store a checkout product, and records the api's POST /store/orders (201 with the order
# number, 409 QUOTE_MISMATCH, 409 QUOTE_USED, a held 201 over the device bucket, the replay, 400 and 404), the storefront
# relay's orders (a Turnstile-checked 201, a failed token held, the 429 of the quote bucket and its Retry-After), the
# merchant's Admin API codOrders page (and the other business seeing none of it), and the siteverify stub's answers;
# screenshots the checkout submit with its Turnstile frame, the challenge page, the 429 notice and /success with the order
# number in Arabic (RTL) and English, desktop and 375 px; and tears the project down. Never touches `cod` or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 2400 bash scripts/evidence/P3.S4a.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 2400 bash scripts/evidence/P3.S4a.sh
#
# Host side it needs the built shared package (`pnpm --filter @cod/shared build`, for the request signer), Playwright's
# Chromium (`apps/storefront`'s playwright-core) and the internet (the challenge page loads Cloudflare's widget script, as
# it does in production; the test site key always passes). It builds cod-platform:local unless EV_SKIP_BUILD=1 and
# cod-platform:evidence-<last image commit> exists (an image an evidence script built from the same commit).
#
# Data is synthetic. Store and business ids, channel tokens and host bindings are placeholders after their use is asserted
# (product and variant ids are the engine's small integers and stay); quote tokens, passwords, session tokens and
# signatures are never written. The keys default to the .env.example placeholders, never to a minted value; the Turnstile
# keys are Cloudflare's published TEST keys (.env.example), never a real one.
set -euo pipefail
cd "$(dirname "$0")/../.."
# shellcheck source=../lib/wait-http.sh
. scripts/lib/wait-http.sh

[[ -f .env ]] || { echo "evidence: .env is missing; cp .env.example .env" >&2; exit 1; }
set -a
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
# The browser loads product images from the api's asset server on the host (D3209); the storefront only builds the URLs.
export STOREFRONT_ASSET_BASE="http://127.0.0.1:$API_HOST_PORT/assets" STOREFRONT_THEME=default
# Turnstile (D3412, D3415): the api checks tokens at a local stub of siteverify, which answers like a genuine token of the
# challenge page (hostname challenge.localhost, action cod_submit, the store as cdata); the storefront frames its challenge
# page on challenge.localhost and renders Cloudflare's always-passing TEST site key. Both keys are the published ones from
# .env.example, set here whatever the local .env holds, so a real key never reaches this run.
export STUB_HOST_PORT=28787 STUB_CONTAINER=cod-evidence-siteverify
export TURNSTILE_ENABLED=true TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA TURNSTILE_SITE_KEY=1x00000000000000000000AA
export TURNSTILE_CHALLENGE_URL=http://challenge.localhost:$STOREFRONT_HOST_PORT
export TURNSTILE_SITEVERIFY_URL=http://$STUB_CONTAINER:8787/siteverify
# The storefront believes CF-Connecting-IP only behind Cloudflare (D3213); allowed in development and test, so the 429 of a
# client address can be shown through the relay by sending that header, as the edge would.
export STOREFRONT_TRUST_EDGE_IP=true
[[ "${APP_ENV:-}" == development || "${APP_ENV:-}" == test ]] || { echo "evidence: APP_ENV must be development or test" >&2; exit 1; }
# Teardown removes this project's volumes: refuse to run under any other project name.
[[ "$COMPOSE_PROJECT_NAME" == cod-evidence ]] || { echo "evidence: wrong compose project" >&2; exit 1; }

out=docs/evidence/P3.S4a
api="http://127.0.0.1:$API_HOST_PORT"
site="http://127.0.0.1:$STOREFRONT_HOST_PORT"
work=$(mktemp -d)
SNOWFLAKE_RE='^[1-9][0-9]{15,18}$'
# Values are replaced anywhere in a transcript, so a short one would corrupt status codes and other digits.
MIN_PLACEHOLDER_VALUE_LENGTH=16
# store-orders, storefront-relay-orders, admin-cod-orders, siteverify-stub.
TRANSCRIPT_COUNT=4
# 2 stores x 5 screens (checkout-submit, turnstile-frame, challenge-page, throttled, success) x {desktop, mobile}.
SCREEN_COUNT=20
# The worker fills the projection from the outbox (D3205); a fresh stack needs a minute.
PROJECTION_WAIT_SECONDS=240
# Where the PNGs are also copied for the user to look at (§3a.17).
SCREENSHOTS_COPY_DIR=${EV_SCREENSHOTS_COPY_DIR:-/mnt/drive3/Coding/commerce/screenshots/P3.S4a}

OWNER=owner@demo.example.test SECOND_OWNER=owner@second.example.test
export DEMO_HOST=demo.localhost SECOND_HOST=second.localhost EN_HOST=demo2.localhost
export DEMO_NAME='Demo Store' SECOND_NAME='Second Store' EN_NAME='Demo Store 2'

fail() {
  echo "EVIDENCE FAILED: $*" >&2
  # EV_DEBUG_DIR keeps the last exchange of a failed run for a look afterwards.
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
trap on_exit EXIT

container_of() { docker compose ps -aq "$1"; }
wait_healthy() {
  local deadline=$((SECONDS + 420)) svc pending
  while ((SECONDS < deadline)); do
    pending=""
    for svc in "$@"; do
      [[ $(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$(container_of "$svc")" 2>/dev/null) == healthy ]] || pending+=" $svc"
    done
    [[ -z "$pending" ]] && return 0
    sleep 3
  done
  fail "not healthy after 420s:$pending"
}

[[ -n "${SUPERADMIN_USERNAME:-}" && -n "${SUPERADMIN_PASSWORD:-}" && -n "${COOKIE_SECRET:-}" ]] || fail "SUPERADMIN_* or COOKIE_SECRET is empty"
secret_values=()
while IFS='=' read -r _ value; do
  value=${value%\"}; value=${value#\"}
  [[ -n "$value" ]] && secret_values+=("$value")
  # Key lists are "kid:key"; the key alone is what could leak.
  [[ "$value" == *:* ]] && secret_values+=("${value#*:}")
done < <(command grep -E '^(export[[:space:]]+)?[A-Z0-9_]*(PASSWORD|SECRET|TOKEN|_KEY|_KEYS|_KEKS)=' .env)
((${#secret_values[@]} >= 2)) || fail "fewer than 2 secret values in .env"
# The keys this run signs and encrypts with, whether they came from .env or from the placeholders above.
for key_list in "$QUOTE_HMAC_KEYS" "$INTERNAL_HMAC_KEYS" "$TENANT_SECRET_KEKS"; do
  IFS=',' read -ra entries <<<"$key_list"
  for entry in "${entries[@]}"; do secret_values+=("${entry#*:}"); done
done

# --- host-side tools --------------------------------------------------------------------------
node -e 'require("module").createRequire(require("path").resolve("apps/server/package.json"))("@cod/shared/internal-auth")' \
  2>/dev/null || fail "the shared package is not built: pnpm --filter @cod/shared build"

# --- image, from a tree that matches the commit the README names ---------------------------
# docs are dockerignored; browser tests, the workflow and the evidence folders never reach the image's build output.
# Test folders are no input either: they are not part of what the image runs.
image_inputs=(. ':!docs' ':!scripts/evidence' ':!.superpowers' ':!apps/server/tests' ':!apps/storefront/tests' ':!plugins/*/tests' ':!.github/workflows/browser.yml')
dirty=$(git status --porcelain -- "${image_inputs[@]}")
[[ -z "$dirty" ]] || fail "uncommitted changes outside the evidence folders:
$dirty"
image_commit=$(git log -1 --format=%H -- "${image_inputs[@]}")
NEXT_DEPLOYMENT_ID="$(git rev-parse --short "$image_commit")"
export NEXT_DEPLOYMENT_ID
built_tag="cod-platform:evidence-$NEXT_DEPLOYMENT_ID"
APP_SERVICES=(api worker storefront)
# The siteverify stub joins the project's network, so the api reaches it by name; the host reaches it for its control calls.
start_stub() {
  docker rm -f "$STUB_CONTAINER" >/dev/null 2>&1 || true
  docker run -d --name "$STUB_CONTAINER" --network "${COMPOSE_PROJECT_NAME}_default" -p "127.0.0.1:$STUB_HOST_PORT:8787" \
    -v "$PWD/scripts/evidence/P3.S4a-siteverify-stub.mjs:/stub.mjs:ro" --entrypoint node "$APP_IMAGE" /stub.mjs 8787 >/dev/null
  wait_http 404 "http://127.0.0.1:$STUB_HOST_PORT/" 30 || fail "the siteverify stub did not start"
}
if [[ "${EV_REUSE_STACK:-}" == 1 ]]; then
  # A debugging run on the stack a failed run left up (EV_KEEP_ON_FAIL=1): no build, no seed. Its README is not evidence.
  echo "reusing the running stack (EV_REUSE_STACK=1)"
  start_stub
  timeout 480 docker compose up -d "${APP_SERVICES[@]}"
else
  docker rm -f "$STUB_CONTAINER" >/dev/null 2>&1 || true
  timeout 300 docker compose down -v --remove-orphans
  # EV_SKIP_BUILD=1 reuses an image an evidence script built from the same commit (tagged below); anything else builds.
  if [[ "${EV_SKIP_BUILD:-}" == 1 && "$APP_IMAGE" == cod-platform:local ]] && docker image inspect "$built_tag" >/dev/null 2>&1; then
    echo "reusing $built_tag (EV_SKIP_BUILD=1)"
    docker tag "$built_tag" "$APP_IMAGE"
  else
    started=$SECONDS
    timeout 1500 docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
    echo "image built in $((SECONDS - started))s"
  fi
  # A fresh Postgres volume can outlast its healthcheck on a loaded host, so it starts alone and is waited for; a half-created
  # try leaves containers whose names block the next, so they are removed before it.
  timeout 300 docker compose up -d postgres
  wait_healthy postgres
  start_stub
  if ! timeout 480 docker compose up -d "${APP_SERVICES[@]}"; then
    timeout 300 docker compose rm -fsv "${APP_SERVICES[@]}" migrate pgbouncer
    timeout 480 docker compose up -d "${APP_SERVICES[@]}"
  fi
fi
wait_healthy api worker storefront
wait_http 200 "$api/readyz" 120 || fail "api /readyz"
wait_http 200 "$site/livez" 60 || fail "storefront /livez"
deployment_id=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$(container_of storefront)" | command grep '^NEXT_DEPLOYMENT_ID=' | command cut -d= -f2-)
[[ "${EV_REUSE_STACK:-}" == 1 || "$deployment_id" == "$NEXT_DEPLOYMENT_ID" ]] || fail "the storefront runs deployment '$deployment_id', expected '$NEXT_DEPLOYMENT_ID'"

if [[ "${EV_REUSE_STACK:-}" != 1 ]]; then
  # A loaded host can take minutes to boot the seed (Vendure bootstrap plus image uploads).
  timeout 900 docker compose run --rm --no-deps -e DEMO_OWNER_PASSWORD --entrypoint node migrate apps/server/dist/main-seed-demo.js \
    >"$work/seed.log" 2>&1 || fail "the demo seed failed: $(command tail -20 "$work/seed.log")"
fi

reset_limits() { # Every call from this host shares one client address (the shared buckets live in Valkey).
  timeout 30 docker compose exec -T valkey sh -c "valkey-cli --scan --pattern 'rl:*' | xargs -r valkey-cli del" >/dev/null
}

rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens"

# --- helpers (as in P3.S2.sh) ------------------------------------------------------------------
js() { node -e 'const b=JSON.parse(require("fs").readFileSync(process.argv[2],"utf8")); const r=eval(process.argv[1]); console.log(typeof r==="string"?r:JSON.stringify(r))' "$1" "$2"; }
assert_js() { [[ "$(js "$2" "$3")" == true ]] || fail "$1: '$2' is not true for $(command head -c 2000 "$3")"; }

declare -A PLACEHOLDERS=()
remember() {
  [[ -n "$2" && "$2" != undefined ]] || fail "remember $1: empty"
  ((${#2} >= MIN_PLACEHOLDER_VALUE_LENGTH)) || fail "remember $1: too short to replace safely"
  PLACEHOLDERS[$2]=$1
}
remember_id() { [[ "$2" =~ $SNOWFLAKE_RE ]] || fail "$1: not a snowflake id"; remember "$1" "$2"; }
normalise_file() {
  local map=""
  for k in "${!PLACEHOLDERS[@]}"; do map+="$k=${PLACEHOLDERS[$k]},"; done
  IDMAP=$map node -e '
const fs = require("fs");
let t = fs.readFileSync(process.argv[1], "utf8");
for (const [v, p] of process.env.IDMAP.split(",").filter(Boolean).map((e) => e.split("=")).sort((a, b) => b[0].length - a[0].length)) t = t.split(v).join("<" + p + ">");
// A quote token is a signed bearer value for 15 minutes, a Turnstile token a bearer value too: never printed.
t = t.replace(/("quoteToken": ")[^"]+"/g, "$1[REDACTED]\"").replace(/("turnstileToken": ")[^"]+"/g, "$1[REDACTED]\"");
fs.writeFileSync(process.argv[1], t);' "$1"
}

json='Content-Type: application/json'
begin() { printf '# %s\n\n%s\n\n' "$2" "$3" >"$1"; }
vars() { node -e 'console.log(JSON.stringify(eval("("+process.argv[1]+")")))' "$1"; }
urlencode() { node -e 'console.log(encodeURIComponent(process.argv[1]))' "$1"; }

status=000
gql() { # gql <query> <vars-json> <session|-> <channel|-> -> $status, $work/h, $work/b
  local body
  body=$(Q="$1" V="$2" node -e 'console.log(JSON.stringify({query:process.env.Q,variables:JSON.parse(process.env.V)}))')
  GQL_BODY=$body
  local -a args=(-sS -X POST -D "$work/h" -o "$work/b" --max-time 30 -H "$json" --data "$body")
  [[ "$3" != - ]] && args+=(-H "Authorization: Bearer $3")
  [[ "$4" != - ]] && args+=(-H "vendure-token: $4")
  status=$(curl "${args[@]}" -w '%{http_code}' "$api/admin-api?languageCode=en") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api"
}
MULTIPART_MAP='{"0":["variables.file"]}'
upload() { # upload <query> <file> <type> <name> <session> <channel> -> $status, $work/h, $work/b
  local operations
  operations=$(Q="$1" node -e 'console.log(JSON.stringify({query:process.env.Q,variables:{file:null}}))')
  status=$(curl -sS -X POST -D "$work/h" -o "$work/b" --max-time 60 -H "Authorization: Bearer $5" -H "vendure-token: $6" \
    -H 'apollo-require-preflight: true' -F "operations=$operations" -F "map=$MULTIPART_MAP" \
    -F "0=@$2;type=$3;filename=$4" -w '%{http_code}' "$api/admin-api?languageCode=en") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api (upload)"
}
expect_ok() { assert_js "$1" '!b.errors' "$work/b"; }

session_tokens=() cookies=()
header_token() { command grep -i '^vendure-auth-token:' "$work/h" | command head -1 | command tr -d '\r' | command awk '{print $2}'; }
Q_LOGIN='mutation ($username: String!, $password: String!) { login(username: $username, password: $password) { __typename ... on CurrentUser { identifier } ... on ErrorResult { errorCode message } } }'
login() { # login <user> -> $LAST_TOKEN
  gql "$Q_LOGIN" "$(U="$1" P="$DEMO_OWNER_PASSWORD" node -e 'console.log(JSON.stringify({username:process.env.U,password:process.env.P}))')" - -
  assert_js "login $1" 'b.data.login.__typename==="CurrentUser"' "$work/b"
  LAST_TOKEN=$(header_token)
  [[ -n "$LAST_TOKEN" ]] || fail "login $1: no auth token header"
  session_tokens+=("$LAST_TOKEN")
  while read -r c; do [[ -n "$c" ]] && cookies+=("$c"); done < <(command grep -i '^set-cookie:' "$work/h" | command sed -E 's/^[^=]+=([^;[:space:]]+).*/\1/')
}

Q_ME='query { me { channels { token } } }'
Q_STORES='query { stores { id businessId subdomain channelToken } }'
store_field() { # store_field <session> <subdomain> <field>
  local any
  gql "$Q_ME" '{}' "$1" -
  any=$(js 'b.data.me.channels[0].token' "$work/b")
  gql "$Q_STORES" '{}' "$1" "$any"
  js "b.data.stores.find((s)=>s.subdomain==='$2').$3" "$work/b"
}

# --- signed calls of the api (cod-internal-v1, ADR 0008) ---------------------------------------
# Signed with @cod/shared/internal-auth as the server package resolves it (its built output); a signature is accepted for
# 60 seconds. A client IP, when given, is signed too: it is what keys the api's per-buyer quote bucket (D3302).
SIGN_ARGS=() SIGN_SHOWN=''
sign_for() { # sign_for <method> <path-with-query> <store-id|-> [body-file|-] [client-ip] -> SIGN_ARGS, SIGN_SHOWN
  local lines line body_file=${4:--}
  lines=$(M="$1" P="$2" S="$3" F="$body_file" CIP="${5:-}" node -e '
const { createRequire } = require("module");
const { readFileSync } = require("fs");
const { parseInternalKeys, signInternalRequest } = createRequire(require("path").resolve("apps/server/package.json"))("@cod/shared/internal-auth");
const e = process.env;
const key = parseInternalKeys(e.INTERNAL_HMAC_KEYS).find((k) => k.kid === e.INTERNAL_HMAC_ACTIVE_KID);
if (!key) throw new Error("the active kid is not among INTERNAL_HMAC_KEYS");
const request = { method: e.M, pathWithQuery: e.P, body: e.F === "-" ? "" : readFileSync(e.F), ...(e.S === "-" ? {} : { storeId: e.S }), ...(e.CIP ? { clientIp: e.CIP } : {}) };
for (const [k, v] of Object.entries(signInternalRequest(request, key, Date.now() / 1000))) console.log(k + ": " + v);')
  SIGN_ARGS=()
  while IFS= read -r line; do [[ -n "$line" ]] && SIGN_ARGS+=(-H "$line"); done <<<"$lines"
  ((${#SIGN_ARGS[@]} >= 6)) || fail "signing $1 $2 produced no headers"
  SIGN_SHOWN=$'x-internal-kid: '"$INTERNAL_HMAC_ACTIVE_KID"$'\nx-internal-ts: <unix seconds>\nx-internal-sig: [REDACTED]'
  [[ "$3" != - ]] && SIGN_SHOWN+=$'\nx-store-id: '"$3"
  [[ -n "${5:-}" ]] && SIGN_SHOWN+=$'\nx-client-ip: '"$5"
  return 0
}
api_get() { # api_get <path> <store-id|-|unsigned> -> $status, $work/h, $work/b, SHOWN
  local -a args=(-sS -D "$work/h" -o "$work/b" --max-time 30)
  SHOWN=''
  if [[ "$2" != unsigned ]]; then sign_for GET "$1" "$2"; args+=("${SIGN_ARGS[@]}"); SHOWN=$SIGN_SHOWN; fi
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$1") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$1"
}
api_post() { # api_post <path> <store-id|-|unsigned> <body-json> [client-ip] -> $status, $work/h, $work/b, SHOWN, SENT
  SENT=$3
  printf '%s' "$3" >"$work/req.json"
  local -a args=(-sS -X POST -D "$work/h" -o "$work/b" --max-time 30 -H "$json" --data-binary "@$work/req.json")
  SHOWN=$json
  if [[ "$2" != unsigned ]]; then
    sign_for POST "$1" "$2" "$work/req.json" "${4:-}"
    args+=("${SIGN_ARGS[@]}")
    SHOWN+=$'\n'"$SIGN_SHOWN"
  fi
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$1") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$1"
}
emit_api() { # emit_api <file> <title> <path>: the last api_get, its signature headers redacted
  SHOWN_HEADERS=$SHOWN SHOWN_BODY=- TITLE=$2 METHOD=GET URL="$api$3" node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
emit_post() { # emit_post <file> <title> <path>: the last api_post, with its request body
  SHOWN_HEADERS=$SHOWN SHOWN_BODY=$SENT TITLE=$2 METHOD=POST URL="$api$3" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
expect_status() { [[ "$status" == "$2" ]] || fail "$1: HTTP $status, wanted $2: $(command head -c 1500 "$work/b")"; }

# site_call <method> <path> <host> <body|-> [extra header...] -> $status, $work/h, $work/b, SITE_SHOWN (the storefront, by Host)
site_call() {
  local method=$1 path=$2 host=$3 body=$4
  shift 4
  local -a args=(-sS -X "$method" -D "$work/h" -o "$work/b" --max-time 60 -H "Host: $host")
  SITE_SHOWN="Host: $host"
  local hdr
  for hdr in "$@"; do args+=(-H "$hdr"); SITE_SHOWN+=$'\n'"$hdr"; done
  SENT=-
  if [[ "$body" != - ]]; then printf '%s' "$body" >"$work/req.json"; args+=(--data-binary "@$work/req.json"); SENT=$body; fi
  status=$(curl "${args[@]}" -w '%{http_code}' "$site$path") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $site$path"
}
emit_site() { # emit_site <file> <title> <method> <path>
  SHOWN_HEADERS=$SITE_SHOWN SHOWN_BODY=$SENT TITLE=$2 METHOD=$3 URL="$site$4" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}

# --- sign-ins and stores ----------------------------------------------------------------------
reset_limits
login "$OWNER"; owner=$LAST_TOKEN
login "$SECOND_OWNER"; second_owner=$LAST_TOKEN
demo=$(store_field "$owner" demo channelToken); en=$(store_field "$owner" demo2 channelToken)
second=$(store_field "$second_owner" second channelToken)
remember CHANNEL_DEMO "$demo"; remember CHANNEL_EN "$en"; remember CHANNEL_SECOND "$second"
demo_store=$(store_field "$owner" demo id); en_store=$(store_field "$owner" demo2 id)
second_store=$(store_field "$second_owner" second id)
remember_id STORE_DEMO "$demo_store"; remember_id STORE_EN "$en_store"; remember_id STORE_SECOND "$second_store"
demo_business=$(store_field "$owner" demo businessId); second_business=$(store_field "$second_owner" second businessId)
remember_id BUSINESS_DEMO "$demo_business"; remember_id BUSINESS_SECOND "$second_business"

# shellcheck source=P3.S4a-api.sh
. scripts/evidence/P3.S4a-api.sh
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"

# --- screens ------------------------------------------------------------------------------------
reset_limits
timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P3.S4a-screens.mjs \
  "$STOREFRONT_HOST_PORT" "$work/shots" >"$work/shots.txt" 2> >(command tee "$work/screens.log" >&2)
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

# --- README -------------------------------------------------------------------------------------
{
  command cat <<README
# Evidence for P3.S4a (order intake core: order endpoint, Turnstile, holds, the codOrders list, the live checkout submit)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P3.S4a.sh\` (with
\`P3.S4a-api.sh\`, \`P3.S4a-screens.mjs\` and the stub \`P3.S4a-siteverify-stub.mjs\`); nothing here is hand-written
except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores (\`$DEMO_HOST\` Arabic,
\`$EN_HOST\` English, \`$SECOND_HOST\` French), one checkout product with two sizes in each of the first two
(\`$AR_PRODUCT_TITLE\`, \`$EN_PRODUCT_TITLE\`) and a made-up buyer (\`$BUYER_NAME\`, \`$BUYER_PHONE\`).

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (host port $STOREFRONT_HOST_PORT, \`APP_ENV=$APP_ENV\`). The
  storefront relays orders to the api's intake: there is no mock (D3425).
- Turnstile is on (\`TURNSTILE_ENABLED=true\`). The api checks tokens at a local stub of siteverify
  (\`P3.S4a-siteverify-stub.mjs\`, \`TURNSTILE_SITEVERIFY_URL\`), because Cloudflare's published test secret reports
  hostname example.com and no action, which the intake's hostname, action and store check refuses (ADR 0012 amendment,
  D3431). The stub answers like a genuine token of the challenge page (\`challenge.localhost\`, \`cod_submit\`, the store as
  \`cdata\`). The storefront frames its challenge page and renders Cloudflare's always-passing TEST site key; both keys are
  the published ones of \`.env.example\`.

## API transcripts

Store, business and channel ids are placeholders (\`<STORE_DEMO>\`, …); every assertion ran on the real values. Signed
calls show the signature headers redacted, every \`quoteToken\` is \`[REDACTED]\`, and no Turnstile token is printed. The
order endpoint is reached directly and signed (as the storefront does), and through the storefront's same-origin relay.

| File | Shows |
| --- | --- |
| [\`api/store-orders.md\`](api/store-orders.md) | \`POST /store/orders\` signed: 201 with the pending order and its number; the same token and device again answers the same 201; the same token from another device 409 \`QUOTE_USED\`; a draft that differs from its token's cart 409 \`QUOTE_MISMATCH\` with a fresh quote; the sixth submit of one device within the bucket's window held (201, \`track: null\`, no number); \`{}\` 400; unsigned 404 |
| [\`api/storefront-relay-orders.md\`](api/storefront-relay-orders.md) | The relay on \`$DEMO_HOST\`: an order with a Turnstile token the stub passes 201 with a number; a token the stub refuses held (201, no number); no token accepted (signal \`TURNSTILE_MISSING\`); the cart-quote bucket's 429 with its \`Retry-After\`, empty body, through the relay |
| [\`api/admin-cod-orders.md\`](api/admin-cod-orders.md) | The Admin API \`codOrders\` page of the Arabic store (newest first, the signals of each order, a keyset cursor to the second page, the status filter), and the other business's owner reading the same query: none of it |
| [\`api/siteverify-stub.md\`](api/siteverify-stub.md) | What the stub answers (a success carrying the store as \`cdata\`, a refusal, a token used twice) and what it recorded of the api's checks (token and secret lengths only) |

## Screenshots

\`screens/<store>-<screen>-<viewport>.png\`: stores \`ar\` (\`$DEMO_HOST\`, RTL) and \`en\` (\`$EN_HOST\`); desktop 1280 × 800 and
mobile 375 × 812 (scale 2, touch); viewport shots with \`reducedMotion: reduce\`. Screens: \`checkout-submit\` (the filled
checkout with the confirm button), \`turnstile-frame\` (the same page scrolled to the framed challenge), \`challenge-page\`
(the challenge host's own page, bound to the store), \`throttled\` (the relay's 429 with a \`Retry-After\` of 30 seconds,
read by the form; the order route is intercepted in the browser, as the api never answers 429 on intake, D3410) and
\`success\` (after a real submit through the relay, the api and the stub: the order number and the amount to pay). $shot_count
files, each at most 300 KB.

## Browser assertions in \`scripts/evidence/P3.S4a-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v '^shot ' "$work/screens.log" | LC_ALL=C sort -u))

README
  [[ -f scripts/evidence/P3.S4a-seen.md ]] && command cat scripts/evidence/P3.S4a-seen.md
} >"$out/README.md"

# --- placeholders, sizes and redaction ------------------------------------------------------------
for t in "$out"/api/*.md; do normalise_file "$t"; done
if command grep -rqE '^HTTP/1\.1 [^0-9]' "$out/api"; then fail "a placeholder corrupted a status line"; fi
if command grep -rqE '^HTTP/1\.1 [0-9]{3}[^ 0-9]' "$out/api"; then fail "a placeholder corrupted a status line"; fi
for f in "$out"/screens/*.png; do
  (($(command stat -c %s "$f") <= 300 * 1024)) || fail "$f is over 300 KB"
done
((${#session_tokens[@]} >= 2)) || fail "the redaction check would be vacuous"
((${#quote_tokens[@]} >= 2)) || fail "the quote-token redaction check would be vacuous"
for secret in "${secret_values[@]}" "$TURNSTILE_SECRET_KEY" "${turnstile_tokens[@]}" "$AUTH_TOKEN_SECRET" "$DEMO_OWNER_PASSWORD" "$SUPERADMIN_PASSWORD" "${session_tokens[@]}" "${cookies[@]}" "${quote_tokens[@]}" "$demo" "$second" "$en"; do
  if command grep -rqaF -- "$secret" "$out/api" "$out/README.md"; then fail "a raw secret or token appears in $out"; fi
done
for id in "$demo_store" "$second_store" "$en_store" "$demo_business" "$second_business"; do
  if command grep -rqaF -- "$id" "$out/api" "$out/README.md"; then fail "a raw business or store id appears in $out"; fi
done
if command grep -rqiE 'x-internal-sig: [^[]' "$out/api"; then fail "a signature appears in $out"; fi
if command grep -rqE '"(quoteToken|turnstileToken)": "[^[]' "$out/api"; then fail "a quote or Turnstile token appears in $out"; fi
node --input-type=module -e '
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { findBrandingViolations } from "./packages/config/gates/branding.ts";
const dir = process.argv[1];
const files = [join(dir, "README.md"), ...readdirSync(join(dir, "api")).map((n) => join(dir, "api", n))];
const bad = findBrandingViolations(files.map((path) => ({ path, content: readFileSync(path, "utf8") })));
if (bad.length > 0) { console.error(bad.join("\n")); process.exit(1); }' "$out" || fail "a banned name appears in $out"

mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
