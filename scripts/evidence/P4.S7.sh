#!/usr/bin/env bash
# Proof-of-working evidence for P4.S7 (CLAUDE.md §3a.14; plan P4.S7 Task 11): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh) with the order intake live and Turnstile on against the
# local siteverify stub, seeds the demo businesses, gives the Arabic and English stores a checkout product, places 25
# orders for eleven synthetic buyers, moves some to Delivered, Returned and Shipped by SQL (no
# endpoint ships orders yet) with the outbox row the real transition writes, waits for the customers projection, and records:
#   - api/customers-list.md, api/customers-export.md: the list (default, Repeat, Returned, search, a refused bound) and
#     the CSV and xlsx exports;
#   - api/customer-detail.md: KPIs, addresses, block counts, the internal note, a foreign id (404);
#   - api/customer-block.md: block with and without cancelling, a storefront order refused for the banned phone (403, no
#     order created), the Blocked view, unblock;
#   - api/customers-masked.md: a viewer without orders.spam.view-phone;
# screenshots Customers (all, filters open, Blocked), a customer's page, the block dialog, the block result and the page
# after it, Arabic (RTL) and English, desktop 1280 and phone 375; then tears the project down. Never touches `cod` or
# `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S7.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S7.sh
#
# Host side it needs `cp .env.example .env`, `pnpm install --frozen-lockfile`, the built shared package
# (`pnpm --filter @cod/shared build`), Playwright's Chromium and the internet (the challenge page loads Cloudflare's widget
# script; the TEST site key always passes). Build in a detached worktree of the commit to prove: the image is built from the
# working tree (napkin: never edit a tracked file while a run is going). The README's "What was seen" part is
# scripts/evidence/P4.S7-seen.md, appended when it exists.
#
# Data is synthetic. Store, business, channel and customer ids are placeholders after their use is asserted; quote and
# Turnstile tokens, passwords, session tokens and signatures are never written.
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

export EV_SESSION=P4.S7 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# customers-list, customers-export, customer-detail, customer-block, customers-masked.
TRANSCRIPT_COUNT=5
# list, filters, blocked tab, detail, block dialog, block result, detail after the block = 7; each x {ar, en} x {desktop, mobile}.
SCREEN_COUNT=28
ev_stack_env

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
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens"
ev_signins
ev_catalog

# shellcheck source=P4.S7-api.sh
. scripts/evidence/P4.S7-api.sh

seed_buyers
mark_statuses
wait_all_projected
customers_api
masked_api
# Lila was unblocked at the end of the block transcript: the screens start from the Blocked tab showing Karim alone.
wait_projected "$(by_name 'Lila Cherif').isBanned===false&&$(by_name 'Karim Messaoudi').isBanned===true" "Lila unblocked, Karim blocked"
reset_limits
mkdir -p "$work/shots"
timeout 2400 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S7-screens.mjs "$api/dashboard" "$work/shots" \
  >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P4.S7 (customers and bans)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S7.sh\` (with
\`P4.S7-api.sh\`, \`P4.S7-screens.mjs\`, \`P4.S6-api.sh\`'s order helpers, the shared \`scripts/evidence/lib/p3-s4-*\` and the stub
\`P3.S4a-siteverify-stub.mjs\`); nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo
seed's businesses and stores (\`$DEMO_HOST\` Arabic and \`$EN_HOST\` English of the first business, \`$SECOND_HOST\` of the
second), one checkout product in each of the first two, $BUYERS made-up buyers with $ORDERS_PLACED orders, fixed synthetic
device ids and documentation addresses (RFC 5737). No endpoint ships an order yet, so the Delivered, Returned and Shipped
statuses are set by SQL, each with the \`order.status_changed\` outbox row the real transition writes;
the customers projection then recounts from the orders as it does in production.

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (host port $STOREFRONT_HOST_PORT, \`APP_ENV=$APP_ENV\`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys. The stores run the default protection level.

## API transcripts

Ids and channel tokens are placeholders (\`<STORE_DEMO>\`, \`<CUSTOMER_AMINA>\`, …); every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [\`api/customers-list.md\`](api/customers-list.md) | \`GET /customers\`: all $BUYERS customers with counters and standing; the Repeat view (9); the Returned view with \`returnsMin\`; a name search; a lower bound above its upper (400) |
| [\`api/customers-export.md\`](api/customers-export.md) | \`GET /customers/export\`: the Repeat view as CSV (header and 9 rows), every customer as xlsx (content type and size) |
| [\`api/customer-detail.md\`](api/customer-detail.md) | \`GET /customers/:id\`: KPIs, addresses, \`mayBlock\`, \`block\` counts (nothing unshipped; 2 cancellable), paged orders; \`PATCH\` the note and an unknown key (400); the other business's owner on that id (404) and its empty list |
| [\`api/customer-block.md\`](api/customer-block.md) | \`POST /customers/:id/block\` without and with \`alsoCancelUnshipped\` (\`{created, cancelled, skipped, failed, remaining}\`), blocking again, a bad body (400), a storefront order from the banned number refused (403 \`order.refused\`, the order count unchanged), the Blocked view, the page after the block, \`POST /customers/:id/unblock\` and again, a foreign block (404) |
| [\`api/customers-masked.md\`](api/customers-masked.md) | A member with \`orders.customers.view\` and no phone permission: masked phones in the list, detail and export, no standing, a phone search refused (403), \`mayBlock\` false, a block refused (403) |

## Screenshots

\`screens/<name>.png\`, at most 300 KB each, $shot_count files, desktop 1280 × 800 and mobile 375 × 812 (touch),
\`reducedMotion: reduce\`, each \`-{ar,en}-{desktop,mobile}\`:

- \`dash-customers-list\`: the All tab with the $BUYERS customers (Customer with phone, Wilaya, Orders, Delivery record, Spent, Last order; cards on a phone);
- \`dash-customers-filters\`: "More filters" open with "Orders from 2" set, so the list is narrowed and says "1 filter on";
- \`dash-customers-blocked\`: the Blocked tab (one customer, the Blocked badge);
- \`dash-customer-detail\`: a repeat customer with a returned order: header actions, the four KPI tiles, the orders, contact, addresses, internal note;
- \`dash-customer-block-dialog\`: the block dialog for a customer with orders not shipped yet, the refusal sentence, the reason and the ticked cancel box;
- \`dash-customer-block-result\`: the dialog after confirming: blocked, and how many orders were cancelled;
- \`dash-customer-blocked\`: the same customer's page after the block (Blocked badge with its reason, the orders now cancelled).

## Browser assertions in \`scripts/evidence/P4.S7-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v -e '^shot ' -e '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u))

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P4.S7-seen.md ]] && command cat scripts/evidence/P4.S7-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
