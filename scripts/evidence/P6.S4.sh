#!/usr/bin/env bash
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
# shellcheck source=lib/p5-carrier.sh
. scripts/evidence/lib/p5-carrier.sh

export EV_SESSION=P6.S4 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=29
SCREEN_COUNT=216
SCREEN_PARTS=(team costs report views prices archived)
ev_stack_env

trap on_exit EXIT
build_image
use_synthetic_carrier P5.S7-carrier-stub.mjs
use_exchange_carrier
ev_stack_up carrier
assert_synthetic_carrier
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins

# shellcheck source=P6.S4-report-data.sh
. scripts/evidence/P6.S4-report-data.sh
# shellcheck source=P6.S4-team-api.sh
. scripts/evidence/P6.S4-team-api.sh
# shellcheck source=P6.S4-costs-data.sh
. scripts/evidence/P6.S4-costs-data.sh
# shellcheck source=P6.S4-views-data.sh
. scripts/evidence/P6.S4-views-data.sh
# shellcheck source=P6.S4-prices-data.sh
. scripts/evidence/P6.S4-prices-data.sh
# shellcheck source=P6.S4-finance-api.sh
. scripts/evidence/P6.S4-finance-api.sh

no_mismatch() { ((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"; }

reset_limits
team_setup
team_api
costs_setup
report_setup
views_setup
prices_setup
no_mismatch

for part in "${SCREEN_PARTS[@]}"; do
  [[ "$part" != archived ]] || archive_demo_store
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "scripts/evidence/P6.S4-$part-screens.mjs" "$api/dashboard" \
      "$work/shots" "$work/$part-facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $part $tag had failures" >&2
    command cp -f "$work"/shots/*.png "$out/screens/"
  done
done
reopen_demo_store
shelf_prices_api
finance_api
no_mismatch

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"
if command grep 'px of horizontal overflow' "$work/screens.log"; then fail "a screen is wider than its window"; fi

{
  command cat <<README
# Evidence for P6.S4 (profit report, costs and ad spend)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P6.S4.sh\` (with
\`P6.S4-*-api.sh\`, \`P6.S4-{costs,report,views,prices}-data.sh\`, \`P6.S4-*-screens.mjs\` and \`scripts/evidence/lib/*\`). Data is synthetic.

**No carrier was called.** The parcels go with the browser tests' made-up carrier
(\`apps/server/tests/browser/exchange-carrier.cjs\`), whose ends staff record. One order was delivered two days back in the
database, so that the chart has more than one day, and the ads that brought two orders of the scarf were written there.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\` (1280 and 375 wide).

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ ! -f scripts/evidence/P6.S4-seen.md ]] || command cat scripts/evidence/P6.S4-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
