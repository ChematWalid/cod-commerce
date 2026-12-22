#!/usr/bin/env bash
# Proof-of-working evidence for P5.S1 (CLAUDE.md §3a.14; plan P5.S1 Task 12): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh), seeds the demo businesses and records:
#   - api/*.md: one transcript per carriers endpoint, the 100-order dispatch with its time, a mixed batch, a double
#     dispatch, a non-confirmed order and the `order.dispatched` outbox row;
#   - screens/*.png: the Carriers tab, a missing order and a dispatch of none in the dialog, the store's default carrier, the dispatch button, dialog and results, the shipment
#     card before and after, and the cancelled-order warning, Arabic (RTL) and English, desktop 1280 and phone 375;
#   - the keyboard, focus and permission checks of the dispatch dialog, in the README;
# then tears the project down. Never touches `cod` or `cod-verify`. No carrier is called: the only adapter is the Private
# Courier, which has no network.
#
#   flock -o -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.S1.sh
#   EV_SKIP_BUILD=1 flock -o -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.S1.sh
#
# Host side it needs `cp .env.example .env`, `pnpm install --frozen-lockfile`, the built shared package
# (`pnpm --filter @cod/shared build`) and Playwright's Chromium. Build from a tree with no uncommitted product change.
# The README's "What was seen" part is scripts/evidence/P5.S1-seen.md, appended when it exists. Data is synthetic.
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

export EV_SESSION=P5.S1 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# No storefront quote is asked for here: these transcripts are of the dashboard's REST API.
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=15
# empty tab, catalogue, connect form, refusal; list, rates, delete, store carrier, orders, dialog, shipment before,
# results, shipment after, a missing order in the dialog, none sent, cancelled warning = 16; each x {ar, en} x
# {desktop, mobile}.
SCREEN_COUNT=64
ev_stack_env

build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

screens() { # screens <phase> [language-viewport]
  timeout 1800 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P5.S1-screens.mjs "$api/dashboard" \
    "$work/shots" "$1" "$work/facts.json" "${2:-}" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)
}

trap on_exit EXIT
build_image
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins
ev_catalog

# shellcheck source=P5.S1-api.sh
. scripts/evidence/P5.S1-api.sh

reset_limits
screens empty
setup_people
carriers_api
dispatch_api
reset_limits
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  seed_screen_orders "$tag"
  screens main "$tag"
done
plant_cancelled
screens cancelled
screens checks

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P5.S1 (carriers, Private Courier and dispatch)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P5.S1.sh\` (with
\`P5.S1-api.sh\`, \`P5.S1-screens.mjs\` and the shared \`scripts/evidence/lib/p3-s4-*\`); nothing here is hand-written except
the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores, made-up buyers and courier account
names. **No carrier was called**: the only adapter of this session is the Private Courier, which has no network and no
secret field, so no credential exists to mask. The masking of secret fields is proven by
\`plugins/carriers/tests/integration/account-credentials.int.test.ts\` with a fake adapter.

- Image \`cod-platform:local\` (tagged \`$built_tag\`), last image-relevant commit \`$image_commit\`.
- Compose project \`cod-evidence\`: api, worker, storefront.

Metrics, spans and every dashboard panel's query are in [\`otel/README.md\`](otel/README.md), recorded by
\`scripts/evidence/P5.S1-otel.sh\`.

## API transcripts

Ids and channel tokens are placeholders; every assertion ran on the real values.

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

The opening note (« Ouverture du colis : autorisée » / « non autorisée ») goes to the carrier in the parcel and is not
stored or answered anywhere a Private Courier flow can show it: proven by \`plugins/carriers/tests/unit/parcel-input.test.ts\`,
not here.

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\`, $shot_count files, at most 300 KB each, desktop 1280 × 800 and mobile
375 × 812. Statuses and facts no endpoint can produce are planted by SQL: a wrong phone on one order of each dispatch
dialog, one ticked order moved out of the caller's stores (the missing order; moved back after), and the status \`Cancelled\` on one dispatched order of each run (the cancelled-order warning).

## Browser checks

$(command sed -E 's/^/- /' <(command grep -v -e '^shot ' -e '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u))

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P5.S1-seen.md ]] && command cat scripts/evidence/P5.S1-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
