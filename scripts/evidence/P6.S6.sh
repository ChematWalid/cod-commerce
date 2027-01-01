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

export EV_SESSION=P6.S6 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=5
SCREEN_COUNT=108
ev_stack_env

use_exchange_carrier() {
  local role
  {
    echo 'services:'
    for role in api worker; do
      command cat <<YAML
  $role:
    volumes:
      - $PWD/apps/server/tests/browser/exchange-carrier.cjs:/app/apps/server/tests/browser/exchange-carrier.cjs:ro
    command: ['node', '--enable-source-maps', '--require', './apps/server/tests/browser/exchange-carrier.cjs', 'apps/server/dist/main-$role.js']
YAML
    done
  } >"$work/exchange.yml"
  export COMPOSE_FILE="$COMPOSE_FILE:$work/exchange.yml"
}

trap on_exit EXIT
build_image
use_synthetic_carrier P5.S7-carrier-stub.mjs
use_exchange_carrier
ev_stack_up carrier
assert_synthetic_carrier
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins

# shellcheck source=P6.S6-api.sh
. scripts/evidence/P6.S6-api.sh

acceptance_orders
partial_word_order
acceptance_api
acceptance_facts
as_member_with
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  reset_limits
  timeout 900 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S6-screens.mjs "$api/dashboard" \
    "$work/shots" "$work/facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $tag had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/" || echo "evidence: no picture yet after $tag" >&2
done

((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P6.S6 (partly accepted parcels)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P6.S6.sh\` (with
\`P6.S6-api.sh\`, \`P6.S6-screens.mjs\`, the order helpers of \`P6.S7-api.sh\` and \`P6.S7-orders.sh\`, and
\`scripts/evidence/lib/*\`). Data is synthetic.

[\`readers.md\`](readers.md), written by hand: every reader of an order's money and goods, and whether it follows what the buyer kept.

**No carrier was called.** Most parcels go with the browser tests' made-up carrier that takes goods back
(\`apps/server/tests/browser/exchange-carrier.cjs\`), whose ends staff record. One goes to a synthetic carrier
(\`P5.S7-carrier-stub.mjs\`) that answers "Partiel". Neither shows what a real carrier says.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\` (1280 and 375 wide).

| Screen | What it shows |
| --- | --- |
| \`dialog-empty\`, \`dialog-one-refused\` | What the buyer kept: as it opens, then with one of three shirts refused |
| \`dialog-pack\` | The same for a pack, each of its products counted alone |
| \`dialog-exchange\` | An exchange: what is collected and given back, worked out by the server |
| \`dialog-returned-parcel\` | A parcel that came back: only the cash is asked |
| \`dialog-nothing-paid\`, \`order-back-unpaid\` | The answer that the buyer paid nothing, and the order page after it |
| \`dialog-everything-kept\`, \`order-everything-kept\` | The answer that the buyer kept and paid for everything, and the order page after it |
| \`dialog-correction\`, \`dialog-undo\` | A correction with its reason, and the question before it is taken back |
| \`dialog-contradicted-returns\` | The processed return that a correction would undo |
| \`dialog-no-permission\` | The same dialog for a member without either key |
| \`order-partly-accepted\` | The order page: the card, the refused unit and the cash beside the total |
| \`order-returned-exchange-paid\` | An exchange that came back, for which the buyer paid the delivery |
| \`menu-record\`, \`menu-correct\` | The entries of the order's menu |
| \`paid-in-full-goods-back\`, \`paid-in-full-exchange\` | "Did the buyer pay for everything?", from both entries |
| \`orders-list\`, \`tracking-list\`, \`customer-orders\` | The mark and the cash collected in each list |
| \`drawer-delivered\`, \`drawer-returned\` | The parcel's drawer with its question |
| \`drawer-carrier-says-partial\` | The drawer of a parcel whose carrier says "Partiel" |
| \`return-short\`, \`return-paid-one-arrived\` | A return with one unit missing, before and after "The one that arrived is the paid one" |

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  command cat scripts/evidence/P6.S6-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
