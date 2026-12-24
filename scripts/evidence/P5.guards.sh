#!/usr/bin/env bash
# Proof-of-working evidence for the P5 guard fixes, issues 618, 619 and 626 (CLAUDE.md §3a.14): the real compose stack
# under its own project (cod-evidence, lib/p3-s4-stack.sh) with synthetic orders, then api/*.md (assignment, order
# detail, customer detail and block) and screens/*.png (block dialog, refused assignment, order cards, order address,
# tracking drawer; ar and en, desktop and phone). Tears the project down. No carrier is called.
#
#   flock -o -w 5400 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.guards.sh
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

export EV_SESSION=P5.guards EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=4 # assign, order-detail, customer-detail, customer-block
# block dialog before and after the reason, order cards, refused assignment, order address, tracking drawer
# = 6 x {ar, en} x {desktop, mobile}.
SCREEN_COUNT=24
ev_stack_env

trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins
ev_catalog

# Only its functions are used: parcel_order, move, ids_body, transcript and foreign (and P5.S1's people and carrier).
# shellcheck source=P5.S2-api.sh
. scripts/evidence/P5.S2-api.sh

customer_of() { # customer_of <name>: the projected customer's id, once the worker has it
  local deadline=$((SECONDS + JOB_WAIT_SECONDS))
  while :; do
    rest GET "/customers?search=${1// /%20}" - "$owner" "$demo"; expect_status "search" 200
    [[ "$(js 'b.total' "$work/b")" == 1 ]] && break
    ((SECONDS < deadline)) || fail "no customer $1"
    sleep 2
  done
  js 'b.items[0].id' "$work/b"
}

reset_limits
setup_people
rest POST /delivery/carriers "$(connect_body 'Centre courier' "$courier")" "$owner" "$demo"; expect_status connect 201
account=$(js 'b.id' "$work/b"); remember_id ACCOUNT "$account"
rest POST /cancel-reasons/suggested - "$owner" "$demo"; expect_status reasons 200
other_reason=$(js 'b.find((r)=>r.askForNote).id' "$work/b")
rest PUT /order-settings '{"requireCancelReason":true,"useLabelStatuses":false}' "$owner" "$demo"; expect_status settings 200

reset_limits
parcel_order done 'Nour Belaid' '1 Rue Didouche Mourad'
parcel_order buyer 'Karim Messaoudi' '14 Boulevard Zirout Youcef'
parcel_order delivery 'Amel Zerrouki' '2 Chemin Cheikh Bachir'
rest POST /orders/dispatch "$(dispatch_body "$account" "${IDS[done]}" "${IDS[delivery]}")" "$owner" "$demo"; expect_status dispatch 202
wait_batch "$(js 'b.dispatchBatchId' "$work/b")"
move delivery in-desk in-transit arrived-at-province out-for-delivery
rest POST "/orders/deliver/${IDS[done]}" - "$owner" "$demo"; expect_status deliver 201
buyer_customer=$(customer_of 'Karim Messaoudi')
reset_limits

assign_body="{\"orderIds\":[\"${IDS[done]}\",\"${IDS[buyer]}\"],\"assigneeId\":\"$courier\"}"
begin "$out/api/assign.md" "POST /orders/assignee" "A delivered, cancelled or returned order is refused (issue 618); the others of the same call are assigned."
transcript assign "A delivered order and an open one" POST /orders/assignee "$assign_body" 200
assert_js assign 'b.results[0].outcome==="refused"&&b.results[1].outcome==="assigned"' "$work/b"
foreign assign "Another business: nothing is found" POST /orders/assignee "{\"orderIds\":[\"${IDS[done]}\"],\"assigneeId\":null}" 200
assert_js "foreign assign" 'b.results[0].outcome==="not-found"' "$work/b"
begin "$out/api/order-detail.md" "GET /orders/:id/detail" "A finished order no longer lists \`assign\` among its actions."
transcript order-detail "The delivered order" GET "/orders/${IDS[done]}/detail" - 200
assert_js "no assign" '!b.allowedActions.includes("assign")' "$work/b"
begin "$out/api/customer-detail.md" "GET /customers/:id" "\`block\` carries the cancel reasons and whether one is required (issue 619)."
transcript customer-detail "A buyer with one order not shipped" GET "/customers/$buyer_customer" - 200
assert_js "policy" 'b.block.reasonRequired===true&&b.block.cancelReasons.length===7' "$work/b"
foreign customer-detail "Another business: 404" GET "/customers/$buyer_customer" - 404

printf '{"channelToken":"%s","customer":"%s","reason":"%s","orders":{"done":"%s","buyer":"%s","delivery":"%s"},"deliveryNumber":"%s"}' \
  "$demo" "$buyer_customer" 'أخرى' "${IDS[done]}" "${IDS[buyer]}" "${IDS[delivery]}" "${NUMBERS[delivery]}" >"$work/facts.json"
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P5.guards-screens.mjs "$api/dashboard" \
    "$work/shots" "$work/facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $tag had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/" # kept as they come: a later failure loses $work
done

# After the screens, which need the buyer unblocked.
reset_limits
block="/customers/$buyer_customer/block"
begin "$out/api/customer-block.md" "POST /customers/:id/block" "The cancel reason is checked before the ban: a refusal bans nothing (issue 619)."
transcript customer-block "No reason: 422" POST "$block" '{"reason":"other","alsoCancelUnshipped":true}' 422
transcript customer-block "The reason asks for a note: 422" POST "$block" "{\"reason\":\"other\",\"alsoCancelUnshipped\":true,\"cancelReasonId\":\"$other_reason\"}" 422
foreign customer-block "Another business: 404" POST "$block" '{"reason":"other"}' 404
transcript customer-block "Still not blocked" GET "/customers/$buyer_customer" - 200
assert_js "not banned" 'b.isBanned===false' "$work/b"
transcript customer-block "With the reason and its note" POST "$block" \
  "{\"reason\":\"other\",\"alsoCancelUnshipped\":true,\"cancelReasonId\":\"$other_reason\",\"note\":\"Commande fictive\"}" 200
assert_js blocked 'b.cancelled===1&&b.failed===0' "$work/b"
transcript customer-block "The cancelled order carries the reason" GET "/orders/${IDS[buyer]}/detail" - 200
assert_js cancelled "b.status==='canceled'&&b.cancelReasonId!==null" "$work/b"
note=$(sql_one "SELECT \"cancelNote\" FROM cod_order WHERE id = ${IDS[buyer]}")
[[ "$note" == $'Commande fictive\ncustomer blocked' ]] || fail "the stored note is '$note'"
emit_cli "$out/api/customer-block.md" "The stored note ends \"customer blocked\" (no endpoint returns it)" 'SELECT "cancelNote" FROM cod_order' "$note"

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for the P5 guard fixes (issues 618, 619, 626)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P5.guards.sh\` (with
\`P5.guards-screens.mjs\`). Data is synthetic; no carrier is called. Returns have no screen here: the dashboard shows no
address on a return.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)
README
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
