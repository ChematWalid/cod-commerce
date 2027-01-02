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

export EV_SESSION=P6.S3 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=27
SCREEN_COUNT=124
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

# shellcheck source=P6.S3-api.sh
. scripts/evidence/P6.S3-api.sh

finance_api
finance_facts
INVENTORY_KEYS=$FINANCE_KEYS as_member orders.view orders.view-all tracking.view tracking.view-all
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  reset_limits
  timeout 900 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S3-screens.mjs "$api/dashboard" \
    "$work/shots" "$work/facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $tag had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/" || echo "evidence: no picture yet after $tag" >&2
done
every_wallet
remember_keys

((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"
if command grep 'px of horizontal overflow' "$work/screens.log"; then fail "a screen is wider than its window"; fi

{
  command cat <<README
# Evidence for P6.S3 (wallets, collections, refunds and lost parcels)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P6.S3.sh\` (with
\`P6.S3-api.sh\`, \`P6.S3-dues.sh\`, \`P6.S3-cash.sh\`, \`P6.S3-stock.sh\`, \`P6.S3-screens.mjs\`, \`P6.S3-stock-screens.mjs\`, the order helpers of \`P6.S6-api.sh\`, and \`scripts/evidence/lib/*\`). Data is
synthetic.

**No carrier was called.** The parcels go with the browser tests' made-up carrier
(\`apps/server/tests/browser/exchange-carrier.cjs\`), whose ends staff record. Two orders were moved two days back in the
database, so that an opening balance has something to settle.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## API transcripts

One per finance route, and the correction of a stock entry: what it answers, the refusals that matter, a member without the permission (403), and another
business where the route names a row (404).

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\` (1280 and 375 wide).

| Screen | What it shows |
| --- | --- |
| \`wallets\`, \`ledger\` | The money map with the wallets, and the list of money in and out |
| \`carrier-cash\`, \`to-give-back\`, \`lost-parcels\` | The three other tabs with rows |
| \`collection-difference\` | A collection 500 short, with its two reasons |
| \`collection-options\` | "More options": the wallet, the day the money was received, the charges and the orders in it |
| \`write-off-note\`, \`write-off-refused\` | "Not into a wallet": the owner is asked for a note, a member who only records collections can't record it |
| \`opening-balance\` | What was settled before the app was used: refused once a payout was recorded, and what to do |
| \`charges\`, \`charge-billed-another\` | What a delivery company charges, and correcting a return fee |
| \`charge-lost-parcel\` | The lost parcel that "See the lost parcel" opens |
| \`refund-pay\`, \`refunds-overpaid\`, \`refunds-to-review\` | A refund to pay, one paid too much, one to review |
| \`refund-given-elsewhere\` | A refund with nothing left to pay: the buyer already got it on another refund of the order |
| \`lost-received\`, \`lost-found-again\` | A compensation received, and one to give back since the parcel was found (\`lost-parcels\` lists one still expected) |
| \`return-refunds-link\`, \`exchange-refunds-link\` | The links to the refunds from a return and from an exchange |
| \`stock-already-paid\` | Goods that were paid already, on the stock entry form |
| \`stock-entry-correct\` | Correcting a stock entry: how many units really came |
| \`stock-entry-corrected\` | Two corrected entries: 90 units left the shelf, and a shelf counted since was left as it was |
| \`stock-entry-ledger\` | The purchase, and the money its correction brought back |
| \`role-cash-keys\`, \`role-due-keys\` | The finance permissions in the role editor |
| \`empty-tab\`, \`no-permission\` | A tab with nothing in it, and the page for a member without a finance permission |
| \`tracking-payout-refused\`, \`tracking-payout-cleared\` | A saved tracking link with \`payout=\`, opened by a member without \`finance.carrier-cash.view\`, then with the filter cleared |

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ ! -f scripts/evidence/P6.S3-seen.md ]] || command cat scripts/evidence/P6.S3-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
