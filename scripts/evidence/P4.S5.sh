#!/usr/bin/env bash
# Proof-of-working evidence for P4.S5 (CLAUDE.md §3a.14; plan P4.S5 Task 16): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh) with the order intake live and Turnstile on against the
# local siteverify stub (P3.S4a-siteverify-stub.mjs), seeds the demo businesses, gives the Arabic, the English and the
# French store a checkout product, and records:
#   - api/storefront-held-submit.md: a clean order placed, an order named "test" with the one-digit phone 0555555555 held
#     (201, track null);
#   - api/spam-held.md: the held list (reasons, expiresAt, device block), By device, the summary, the other business;
#   - api/spam-held-actions.md: release, discard, discard-and-block and the blocked device refused (403);
#   - api/spam-settings.md, api/spam-lists.md (allowed numbers, trusted devices, blocks), api/orders-ban-unban.md (a ban
#     refused in every store of the business, not in another business, lifted by unban);
# screenshots the dashboard's held list (List and By device) and Settings -> Spam protection, Arabic (RTL) and English,
# desktop 1280 and mobile 390, and the storefront's "received" success page of a held order in Arabic, English and French,
# desktop and mobile; then tears the project down. Never touches `cod` or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S5.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S5.sh
#
# EV_BUILD_TIMEOUT_SECONDS (default 5400) bounds the image build (a loaded host needs ~40 min); EV_KEEP_ON_FAIL=1 leaves a
# failed run's stack up. Host side it needs `cp .env.example .env`, `pnpm install --frozen-lockfile`, the built shared
# package (`pnpm --filter @cod/shared build`), Playwright's Chromium and the internet (the challenge page loads
# Cloudflare's widget script; the TEST site key always passes). Never edit a tracked file while it runs (napkin).
#
# Data is synthetic. Store and business ids and channel tokens are placeholders after their use is asserted; quote and
# Turnstile tokens, passwords, session tokens and signatures are never written. The keys default to the .env.example
# placeholders, never a minted value; the Turnstile keys are Cloudflare's published TEST keys.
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

export EV_SESSION=P4.S5 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# storefront-held-submit, spam-held, spam-held-actions, spam-settings, spam-lists, orders-ban-unban.
TRANSCRIPT_COUNT=6
# dashboard: 3 screens (held list, by device, settings) x {ar, en} x {desktop, mobile}; storefront: 3 stores x 2 viewports.
SCREEN_COUNT=18
# A buyer named "Test ..." is itself a TEST_ORDER hold at the standard level, so the clean buyer is not.
export BUYER_NAME='Sample Buyer'
export FR_PRODUCT_TITLE='Chemise en lin à payer à la livraison'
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

# The French store of the second business gets a checkout product too, for its "received" page.
fr_catalog() {
  checkout_product "$FR_PRODUCT_TITLE" Taille Petit Grand EV4B-FR-SHIRT "$second_owner" "$second" >/dev/null
  wait_listed "$second_store" "b.items.some((p)=>p.name==='$FR_PRODUCT_TITLE')" "French store"
  command cp "$work/b" "$work/fr-list.json"
  product_page "$work/fr-list.json" "$FR_PRODUCT_TITLE" "$second_store" "$work/fr-product.json"
  fr_variant=$(js 'b.variants[0].id' "$work/fr-product.json")
  FR_STORE_ID=$second_store FR_TITLE=$FR_PRODUCT_TITLE node -e '
const fs = require("fs"); const e = process.env;
const facts = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
const product = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
facts.stores.push({ key: "fr", host: e.SECOND_HOST, name: e.SECOND_NAME, locale: "fr", storeId: e.FR_STORE_ID, dir: "ltr", productSlug: product.slug, productName: e.FR_TITLE });
fs.writeFileSync(process.argv[1], JSON.stringify(facts, null, 2));' "$EV_STORES_JSON" "$work/fr-product.json"
  command cp "$EV_STORES_JSON" /tmp/p4s5-stores.json # a kept stack's screens can be re-run by hand
}
fr_catalog

# shellcheck source=P4.S5-api.sh
. scripts/evidence/P4.S5-api.sh

run_screens() { # run_screens storefront|dashboard <target> <dir>
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S5-screens.mjs "$@" \
    >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)
}
mkdir -p "$work/shots"
run_screens storefront "$STOREFRONT_HOST_PORT" "$work/shots"
# The storefront run held one more submit per context: two in the Arabic store, two in the English, two in the French.
page_demo '/spam/summary'
assert_js "held after the browser" "b.stores.find((s)=>s.storeId==='$demo_store').heldCount===$((HELD_LEFT + 2))&&b.stores.find((s)=>s.storeId==='$en_store').heldCount===2" "$work/b"
run_screens dashboard "$api/dashboard" "$work/shots"

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P4.S5 (spam engine, held orders, bans)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S5.sh\` (with
\`P4.S5-api.sh\`, \`P4.S5-screens.mjs\`, the shared \`scripts/evidence/lib/p3-s4-*\` and the stub \`P3.S4a-siteverify-stub.mjs\`);
nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores
(\`$DEMO_HOST\` Arabic, \`$EN_HOST\` English, both of the first business; \`$SECOND_HOST\` French, the second business), one
checkout product in each, made-up buyers (\`$BUYER_NAME\`, and "test" with one-digit numbers for the held submits),
fixed synthetic device ids and documentation addresses (RFC 5737).

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (host port $STOREFRONT_HOST_PORT, \`APP_ENV=$APP_ENV\`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys. The stores run the default protection level
  (standard). The demo owner holds every permission key, including \`orders.spam.view-phone\`, so its phones are shown in
  full; the masked form (\`0555 •• •• 55\`) is covered by the integration tests, since no seeded member holds the spam
  keys without view-phone.

## API transcripts

Store, business and channel ids are placeholders (\`<STORE_DEMO>\`, …); every assertion ran on the real values. Quote
tokens, Turnstile tokens, session tokens and signatures are \`[REDACTED]\` or never printed.

| File | Shows |
| --- | --- |
| [\`api/storefront-held-submit.md\`](api/storefront-held-submit.md) | A clean order placed (201 with its number); an order named \`test\` with phone \`0555555555\` held: 201, \`track\` null |
| [\`api/spam-held.md\`](api/spam-held.md) | \`GET /spam/held\` ($HELD_SEEDED holds: reasons \`TEST_ORDER\` and \`JUNK_PHONE {distinctDigits: 1}\`, \`expiresAt\` = \`createdAt\` + 30 days, the device block), the device filter, \`GET /spam/held/devices\`, \`GET /spam/summary\`, the other business's empty list, a foreign discard 404 |
| [\`api/spam-held-actions.md\`](api/spam-held-actions.md) | "Not spam" (the order number), discard, discard-and-block of a device, the blocked device's next submit 403 \`order.refused\` |
| [\`api/spam-settings.md\`](api/spam-settings.md) | \`GET\` the defaults, \`PUT\` strict, read back, an invalid level 400 |
| [\`api/spam-lists.md\`](api/spam-lists.md) | Never-hold numbers, trusted devices (each lets a \`test\` order through) and their lists; the other business's list empty |
| [\`api/orders-ban-unban.md\`](api/orders-ban-unban.md) | \`POST /orders/ban\` (created, then idempotent), the number refused in two stores of the business (403) and placed in the other business (201), the block list, \`POST /orders/unban\` and the number placed again |

## Screenshots

\`screens/<name>.png\`, at most 300 KB each, $shot_count files, desktop 1280 × 800 and mobile (dashboard 390 × 844, storefront
390 × 812 scale 2, touch), \`reducedMotion: reduce\`:

- \`dash-held-list-{ar,en}-{desktop,mobile}\`: the dashboard's held orders, List view (\`/cod-orders/spam\`);
- \`dash-held-devices-{ar,en}-{desktop,mobile}\`: the same page, By device;
- \`dash-spam-settings-{ar,en}-{desktop,mobile}\`: Settings, Spam protection (\`/settings/spam\`);
- \`{ar,en,fr}-received-{desktop,mobile}\`: the storefront's success page after a held submit (201, no order number), with the
  new heading (#344), Arabic RTL, English and French.

## Browser assertions in \`scripts/evidence/P4.S5-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v '^shot ' "$work/screens.log" | LC_ALL=C sort -u))

README
  [[ -f scripts/evidence/P4.S5-seen.md ]] && command cat scripts/evidence/P4.S5-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
