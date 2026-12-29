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

export EV_SESSION=P6.S7 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=3
TRANSCRIPT_COUNT=13
SCREEN_COUNT=75
ev_stack_env
export S3_PUBLIC_ENDPOINT=http://127.0.0.1:$GARAGE_S3_HOST_PORT

trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins

# shellcheck source=P6.S7-api.sh
. scripts/evidence/P6.S7-api.sh
# shellcheck source=P6.S7-orders.sh
. scripts/evidence/P6.S7-orders.sh
# shellcheck source=P6.S7-shots.sh
. scripts/evidence/P6.S7-shots.sh

packs_setup
public_pack_api
quote_api
options_api
addon_api
abandoned_api
placed_order_api
one_product_back_api
edit_colour_api
held_api
((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"

pack_shots
largest_order
((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P6.S7 (packs use the stock of their products)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P6.S7.sh\` (with
\`P6.S7-api.sh\`, \`P6.S7-orders.sh\`, \`P6.S7-shots.sh\`, \`P6.S7-shop-screens.mjs\`, \`P6.S7-screens.mjs\` and
\`scripts/evidence/lib/*\`). Data is synthetic.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.
- An order of $((LARGEST_PACKS * PRODUCTS_IN_A_PACK)) different packed products was placed in **$LARGEST_PLACED_MS ms** on the runner.

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/shop-<name>-{ar,en,fr}-{desktop,mobile}.png\` (1280 and 390 wide), \`screens/dashboard-<name>-{ar,en}-{desktop,mobile}.png\`
(1280 and 375 wide) and \`screens/label.png\`, the printed label of a parcel with packs. \`pack-sold-out\`,
\`pack-card-sold-out\`, \`sold-out-tab\` and \`pack-editor\` show the demo pack while every dress is taken off the shelf
through the inventory API; the dresses are put back before the next pictures.

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  command cat scripts/evidence/P6.S7-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
