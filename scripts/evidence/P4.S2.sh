#!/usr/bin/env bash
# Proof-of-working evidence for P4.S2 (CLAUDE.md §3a.14; plan P4.S2 Task 14): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh), seeds the demo businesses, gives the Arabic and the
# English store a checkout product, places 34 synthetic orders of the Arabic store through the api's signed intake (several
# wilayas, a returning buyer, a duplicate pair, a bulk batch; P4.S2-seed.sh) and 521 of the English store (above the 500 rows
# an export may write during its request), and records every REST endpoint order-ops adds in P4.S2 (P4.S2-api.sh): the list
# and its filters, search, the tab counts, bulk status, a row action, export (written at once, and queued on the worker with
# the worker stopped, then started) and the other business's owner getting nothing of the first. Screenshots the orders
# list (P4.S2-screens.mjs) in Arabic (RTL) and English, desktop 1280 and mobile 390, then tears the project down. Never
# touches `cod` or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 3000 bash scripts/evidence/P4.S2.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 3000 bash scripts/evidence/P4.S2.sh
#
# EV_BUILD_TIMEOUT_SECONDS (default 5400) bounds the image build; EV_KEEP_ON_FAIL=1 leaves a failed run's stack up. Host side
# it needs `cp .env.example .env`, `pnpm install --frozen-lockfile`, the built shared package (`pnpm --filter @cod/shared
# build`) and Playwright's Chromium. Never edit a tracked file while it runs (napkin).
#
# Data is synthetic. Store and business ids and channel tokens are placeholders after their use is asserted; quote tokens,
# passwords, session tokens, presigned signatures and the api's signatures are never written. The keys default to the
# .env.example placeholders, never a minted value.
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

export EV_SESSION=P4.S2 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# orders-list, orders-search, orders-counts, orders-bulk, orders-row-action, orders-export, orders-export-queued, orders-isolation.
TRANSCRIPT_COUNT=8
# main, per language x viewport: 17 screens; the queued and the finished large export: 2 more.
SCREEN_COUNT=76
ev_stack_env
# Presigned download links are signed for the address this host reaches Garage at (D2208).
export S3_PUBLIC_ENDPOINT=http://127.0.0.1:$GARAGE_S3_HOST_PORT

# The image of HEAD, built once and reused (design.sh's pattern): a loaded host exceeds the stack lib's 25-minute limit.
build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

trap on_exit EXIT
build_image
ev_stack_up
wait_healthy garage
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins
ev_catalog

e164_of() { printf '+213%s' "${1#0}"; }
# shellcheck source=P4.S2-api.sh
. scripts/evidence/P4.S2-api.sh
# shellcheck source=P4.S2-seed.sh
. scripts/evidence/P4.S2-seed.sh

seed_orders
api_main

# The browser's facts: what the seed placed and the channel tokens of the stores (a temporary file, never committed).
write_facts() {
  local role pairs=""
  for role in "${!TRACK_OF[@]}"; do pairs+="$role=${TRACK_OF[$role]},"; done
  OWNER=$OWNER SECOND_OWNER=$SECOND_OWNER PAIRS=$pairs FACTS_OUT=$work/facts.json DEMO_TOKEN=$demo EN_TOKEN=$en SECOND_TOKEN=$second DEMO_STORE=$demo_store \
    EN_STORE=$en_store RET_INTL=$(e164_of "$RET_PHONE") WILAYA=${place_codes[1]} node -e '
const fs = require("fs");
const e = process.env;
const tracks = Object.fromEntries(e.PAIRS.split(",").filter(Boolean).map((pair) => pair.split("=")));
fs.writeFileSync(e.FACTS_OUT, JSON.stringify({
  owner: e.OWNER, secondOwner: e.SECOND_OWNER,
  tokens: { demo: e.DEMO_TOKEN, en: e.EN_TOKEN, second: e.SECOND_TOKEN },
  storeIds: { demo: e.DEMO_STORE, en: e.EN_STORE },
  tracks, retPhone: e.RET_PHONE, retPhoneIntl: e.RET_INTL, wilaya: e.WILAYA,
}));'
}
write_facts

run_screens() { # run_screens main|export-queued|export-done
  reset_limits
  EV_FACTS_FILE=$work/facts.json timeout 1800 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S2-screens.mjs \
    "$API_HOST_PORT" "$work/shots" "$1" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)
}
run_screens main
api_queued_start
run_screens export-queued
api_queued_finish
run_screens export-done
api_isolation

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P4.S2 (the merchant orders list)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S2.sh\` (with
\`P4.S2-seed.sh\`, \`P4.S2-api.sh\`, \`P4.S2-screens.mjs\` and the shared \`scripts/evidence/lib/p3-s4-*\`); nothing here is
hand-written except the "What was seen" notes. Data is synthetic: the demo seed's two businesses (the Arabic store
\`$DEMO_HOST\` and the English store \`$EN_HOST\` are the first business's, \`$SECOND_HOST\` the second's), one checkout product
in the first two stores, made-up buyers and documentation addresses (RFC 5737). The Arabic store holds 34 orders placed through
the api's signed intake, moved through the order actions; what no product path writes yet (the dispatched, delivered and
returned states, the assignee, the creation times) is set with SQL on the read model, and \`order_counter\` is re-counted
from the rows. The English store holds one placed order and 520 copies of it with their own numbers and phones, so its
export is a job.

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (\`APP_ENV=$APP_ENV\`). Presigned download links are signed for
  Garage at \`$S3_PUBLIC_ENDPOINT\`.

## API transcripts

Every call is the business owner's Admin session (\`Authorization: Bearer\`, redacted) with the store's channel token
(\`vendure-token\`, redacted). Store, business and channel ids are placeholders; every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [\`api/orders-list.md\`](api/orders-list.md) | \`GET /orders\`: the default view with its tab total, both page directions, two statuses, one wilaya, duplicates only, assigned to me, the last 24 hours, home delivery without a discount, a returning buyer, and the refusals (an unknown filter value, a page of 500) |
| [\`api/orders-search.md\`](api/orders-search.md) | \`GET /orders?q=\`: an Arabic name typed without the hamza, the final heh for the teh marbuta, a Latin name in lower case, one phone in three formats, an order number, a word of the product, no match |
| [\`api/orders-counts.md\`](api/orders-counts.md) | \`GET /orders/counts\`: the four tabs of the Arabic store, cancelled orders excluded, the English store; each count checked against its tab's rows |
| [\`api/orders-bulk.md\`](api/orders-bulk.md) | \`POST /orders/bulk\`: a mixed result (three changed, a delivered order and an unknown id refused), no ids 400, the same id twice, the counts after |
| [\`api/orders-row-action.md\`](api/orders-row-action.md) | \`PATCH /orders/:id\`, the row's Confirm button, and the counts after |
| [\`api/orders-export.md\`](api/orders-export.md) | \`POST /orders/export\` written at once (CSV delivery sheet, Excel accounting sheet of one page), the download links, \`GET /orders/exports/:id\`, a body off the contract 400 |
| [\`api/orders-export-queued.md\`](api/orders-export-queued.md) | An export of 521 orders: queued with the worker stopped, then done with its link and row count once the worker runs |
| [\`api/orders-isolation.md\`](api/orders-isolation.md) | The second business's owner: its own list and counts empty, the first business's store, bulk change, export and export job refused or not found, and nothing changed |

## Screenshots

\`screens/<screen>-<language>-<viewport>.png\`: the orders list (\`/dashboard/cod-orders\`) of the first business's owner,
\`ar\` RTL and \`en\` LTR, desktop 1280 × 800 and mobile 390 × 844 (cards instead of the table), \`reducedMotion: reduce\`;
the active store is set through \`localStorage\` \`vendure-selected-channel-token\`. $shot_count files, each at most 300 KB.

- \`list-default\`: the To confirm tab, the page's opening view; \`list-all\`: the All tab;
- \`chips\`: two statuses, a wilaya and a date preset on, as chips; \`filters-panel\`: the same, with "More filters" open;
- \`search-number\`, \`search-phone-local\` / \`search-phone-intl\` (one phone in the national and the international form),
  \`search-arabic\` (an Arabic name typed without its hamza);
- \`empty-nomatch\`: a search that finds nothing; \`empty-store\`: the second business's store, which has no orders;
  \`error\`: the list's read answering 500;
- \`row-menu\`: the ⋮ menu of a row; \`row-confirmed\`: after Confirm, with its toast;
- \`bulk-bar\`: three orders ticked; \`bulk-dialog\`: Confirmed chosen; \`bulk-result\`: the answer, with the refused order and why;
- \`export-dialog\`: the dialog with its defaults; \`export-done\`: a small export, written at once, with its download button;
- \`export-queued\` and \`export-done-large\` (English store, 521 orders): the dialog while the worker is stopped, and once
  it has written the file.

## Browser assertions in \`scripts/evidence/P4.S2-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v '^shot \|^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u))

## Findings of the script

$(command grep '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P4.S2-seen.md ]] && command cat scripts/evidence/P4.S2-seen.md
} >"$out/README.md"

ev_final_checks
if command grep -rqaE 'X-Amz-(Signature|Credential|Security-Token)=[^[]' "$out/api" "$out/README.md"; then fail "a presigned URL secret appears in $out"; fi
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
((${#MISMATCHES[@]} == 0)) || fail "${#MISMATCHES[@]} assertions of the API section were wrong:
$(printf '%s\n' "${MISMATCHES[@]}")"
echo "EVIDENCE-OK"
