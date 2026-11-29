#!/usr/bin/env bash
# Proof-of-working evidence for P3.S4b (CLAUDE.md §3a.14; plan P3.S4 Tasks 12–15): runs the real compose stack under its
# own project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh) with the order intake live and Turnstile on against
# the local siteverify stub (P3.S4a-siteverify-stub.mjs), seeds the demo businesses, gives the Arabic and the English
# store a checkout product, and records:
#   - the Shop API's throttles (#149): resetPassword refused past token-redeem-ip, the Shop login per account and address;
#   - the abandoned checkout through the relay (200 abandoned, the upsert, 400), the Admin abandonedCheckouts page, the
#     other business refused, and the row converted by the buyer's order;
#   - the visitor routes through the relay (204, the beacon 429 with Retry-After, 400) and the Admin liveSnapshot;
#   - the intake spool: 202 received while Postgres goes away after the store guard, the spool stream, the replay placing
#     every order once Postgres is back, the intake_spool_length gauge from the OTel collector, and the empty 503 when
#     the api cannot reach Postgres at all (P3.S4b-spool.sh says how the outage is made);
# screenshots the filled checkout (its abandoned send answered), /success with the isolated order number (refreshing the
# stale P3.S4a `ar` success shots) and the "received" /success of a spooled submit, Arabic (RTL) and English, desktop and
# 375 px; and tears the project down. Never touches `cod` or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 2400 bash scripts/evidence/P3.S4b.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 2400 bash scripts/evidence/P3.S4b.sh
#
# EV_KEEP_ON_FAIL=1 leaves a failed run's stack up; EV_OTEL=0 skips the collector and the gauge. Host side it needs the
# built shared package (`pnpm --filter @cod/shared build`), Playwright's Chromium (`apps/storefront`'s playwright-core)
# and the internet (the challenge page loads Cloudflare's widget script; the TEST site key always passes).
#
# Data is synthetic. Store and business ids and channel tokens are placeholders after their use is asserted; quote and
# Turnstile tokens, passwords, session tokens and signatures are never written. The keys default to the .env.example
# placeholders, never a minted value; the Turnstile keys are Cloudflare's published TEST keys, never a real one.
set -euo pipefail
cd "$(dirname "$0")/../.."
# shellcheck source=../lib/wait-http.sh
. scripts/lib/wait-http.sh
# shellcheck source=lib/p3-s4-stack.sh
. scripts/evidence/lib/p3-s4-stack.sh
# shellcheck source=lib/p3-s4-http.sh
. scripts/evidence/lib/p3-s4-http.sh
# shellcheck source=lib/p3-s4-catalog.sh
. scripts/evidence/lib/p3-s4-catalog.sh
# shellcheck source=lib/p3-s4-checks.sh
. scripts/evidence/lib/p3-s4-checks.sh

export EV_SESSION=P3.S4b EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# shop-throttles, storefront-relay-abandoned, admin-abandoned-checkouts, storefront-relay-visitors, admin-live-snapshot,
# store-orders-spool.
TRANSCRIPT_COUNT=6
# 2 stores x 3 screens (checkout-filled, success, received) x {desktop, mobile}.
SCREEN_COUNT=12
ev_stack_env
extra_services=()
if [[ "${EV_OTEL:-1}" == 1 ]]; then
  # The node's collector (ADR 0015) with its debug exporter at `detailed`, so the gauges it receives are printed. Set
  # after .env is read, whose (empty) values would otherwise win.
  export COMPOSE_PROFILES=ops COLLECTOR_DEBUG_VERBOSITY=detailed COMPOSE_OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
  extra_services=(otel-collector)
fi
trap on_exit EXIT
ev_stack_up "${extra_services[@]}"
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens"
ev_signins
ev_catalog

run_screens() { # run_screens placed|received
  reset_limits
  timeout 1200 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P3.S4b-screens.mjs \
    "$STOREFRONT_HOST_PORT" "$work/shots" "$1" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)
}

# shellcheck source=P3.S4b-api.sh
. scripts/evidence/P3.S4b-api.sh
run_screens placed
# shellcheck source=P3.S4b-spool.sh
. scripts/evidence/P3.S4b-spool.sh

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

gauge_note="The worker exported the gauges to the node's OpenTelemetry Collector (ops profile, debug exporter at \`detailed\`); the gauge blocks in \`api/store-orders-spool.md\` are what it printed."
((${#GAUGE_MISSED[@]} == 0)) || gauge_note="The worker was pointed at the node's OpenTelemetry Collector (ops profile, debug exporter at \`detailed\`), but the collector printed no \`intake_spool_length\` of ${GAUGE_MISSED[*]} within the wait, so \`api/store-orders-spool.md\` says so instead of showing the gauge."
[[ "${EV_OTEL:-1}" == 1 ]] || gauge_note="EV_OTEL=0: no collector ran, so this run shows no gauge (the spool length is shown with \`XLEN\`)."
{
  command cat <<README
# Evidence for P3.S4b (Shop throttles, abandoned checkouts, visitor tracking, the degraded-mode intake spool)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P3.S4b.sh\` (with
\`P3.S4b-api.sh\`, \`P3.S4b-spool.sh\`, \`P3.S4b-screens.mjs\`, the shared \`scripts/evidence/lib/p3-s4-*\` and the stub
\`P3.S4a-siteverify-stub.mjs\`); nothing here is hand-written except the "What was seen" notes. Data is synthetic: the
demo seed's businesses and stores (\`$DEMO_HOST\` Arabic, \`$EN_HOST\` English, \`$SECOND_HOST\` French), one checkout
product in each of the first two (\`$AR_PRODUCT_TITLE\`, \`$EN_PRODUCT_TITLE\`), a made-up buyer (\`$BUYER_NAME\`,
\`$BUYER_PHONE\`), made-up Shop accounts and documentation addresses (RFC 5737).

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (host port $STOREFRONT_HOST_PORT, \`APP_ENV=$APP_ENV\`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys (D3431, as in P3.S4a). $gauge_note
- The spool's outage: a full stop of Postgres fails the store guard first (D3490), so the 202 path is reached with a trigger
  added to this throwaway database that fails every \`cod_order\` insert with SQLSTATE 57P01 (what an operator shutdown
  sends), removed to bring Postgres back; the full outage is pgbouncer stopped. The application has no fault switch.

## API transcripts

Store, business and channel ids are placeholders (\`<STORE_DEMO>\`, …); every assertion ran on the real values. Signed
calls show the signature headers redacted; quote tokens, Turnstile tokens and passwords are \`[REDACTED]\` or never
printed.

| File | Shows |
| --- | --- |
| [\`api/shop-throttles.md\`](api/shop-throttles.md) | Shop \`resetPassword\` with an unknown token answered, then call $SHOP_REFUSED_CALL from one address \`RATE_LIMITED\` with \`Retry-After\` (\`token-redeem-ip\`), another address answered; the Shop \`login\` of one account from one address refused after $LOGIN_PAIR_CAPACITY failures with \`Retry-After\` and no session, another account from that address checked as usual |
| [\`api/storefront-relay-abandoned.md\`](api/storefront-relay-abandoned.md) | The relay on \`$DEMO_HOST\`: an abandoned checkout 200 \`{status:'abandoned'}\`, the same device and phone again (the upsert) 200, a body off the contract 400 |
| [\`api/admin-abandoned-checkouts.md\`](api/admin-abandoned-checkouts.md) | The Admin page: one row with the edited name; the other business sees nothing; a foreign \`storeId\` \`FORBIDDEN\`; after the buyer's order $converted_track from the same device and phone the row is converted and left out |
| [\`api/storefront-relay-visitors.md\`](api/storefront-relay-visitors.md) | A page view 204, a beacon 204, the beacon $((BEACON_DEVICE_CAPACITY + 1)) of one device 429 with \`Retry-After\`, a page view without its path 400 |
| [\`api/admin-live-snapshot.md\`](api/admin-live-snapshot.md) | \`liveSnapshot\` of the Arabic store (2 devices), of every viewable store, a foreign \`storeId\` \`FORBIDDEN\`, the other business 0 |
| [\`api/store-orders-spool.md\`](api/store-orders-spool.md) | \`POST /store/orders\` signed and through the relay 202 \`{status:'received'}\` while \`cod_order\` inserts fail with 57P01; \`XLEN\` of the spool ($spooled entries with the received screens); the gauge (when the collector printed it); the spool drained ${drained_after}s after Postgres came back and \`codOrders\` listing each replayed order once; an empty 503 with pgbouncer stopped |

## Screenshots

\`screens/<store>-<screen>-<viewport>.png\`: stores \`ar\` (\`$DEMO_HOST\`, RTL) and \`en\` (\`$EN_HOST\`); desktop 1280 × 800 and
mobile 375 × 812 (scale 2, touch); viewport shots with \`reducedMotion: reduce\`. Screens: \`checkout-filled\` (the form
filled, after its abandoned checkout was sent and answered), \`success\` (a placed order: the number, isolated left to
right; these replace the P3.S4a \`ar-success-*\` shots, taken before the isolate, in which the \`#\` sat after the digits)
and \`received\` (a submit spooled while Postgres was away: received, confirmation follows). $shot_count files, each at most
300 KB.

## Browser assertions in \`scripts/evidence/P3.S4b-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v '^shot ' "$work/screens.log" | LC_ALL=C sort -u))

README
  [[ -f scripts/evidence/P3.S4b-seen.md ]] && command cat scripts/evidence/P3.S4b-seen.md
} >"$out/README.md"

ev_final_checks
for finding in "${SPOOL_FINDINGS[@]}"; do echo "EVIDENCE FINDING: $finding" >&2; done
((${#GAUGE_MISSED[@]} == 0)) || echo "EVIDENCE NOTE: the collector printed no intake_spool_length of ${GAUGE_MISSED[*]}" >&2
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
