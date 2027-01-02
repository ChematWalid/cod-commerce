# shellcheck shell=bash

DOUBT_SCREEN_COUNT=64
DOUBT_TAGS=(ar-desktop ar-mobile en-desktop en-mobile)
DOUBT_KEYS='orders.parcels.settle-doubt'
UNANSWERED='carrierNoAnswer'
declare -A DOUBT_PARCELS=()

doubts_path() { printf '/orders/%s/parcel-doubts' "${IDS[$1]}"; }
settle_path() { printf '/orders/%s/parcel-doubts/settle' "${IDS[$1]}"; }
cancel_path() { printf '/orders/cancel/%s' "${IDS[$1]}"; }
never_sent_body() { vars "{neverSentParcelIds:['${DOUBT_PARCELS[$1]}']}"; }
settle_body() { vars "{parcelId:'${DOUBT_PARCELS[$1]}',answer:'$2'${3:+,trackingNumber:'$3'}}"; }

doubt_dispatch() {
  local key ids=()
  for key in "$@"; do ids+=("${IDS[$key]}"); done
  reset_limits
  rest POST /orders/dispatch "$(dispatch_body "$doubt_account" "${ids[@]}")" "$owner" "$demo"
  expect_status "dispatch $*" 202
  wait_batch "$(js 'b.dispatchBatchId' "$work/b")"
  assert_js "no answer for $*" "b.dispatchedOrders.length===0&&b.failureReasons.length===$#&&b.failureReasons.every((f)=>f.reason==='$UNANSWERED')" "$work/b"
}

doubt_parcel_of() {
  rest GET "$(doubts_path "$1")" - "$owner" "$demo"
  expect_status "read the doubts of $1" 200
  DOUBT_PARCELS[$1]=$(js 'b[0].parcelId' "$work/b")
  remember_id "PARCEL_${1^^}" "${DOUBT_PARCELS[$1]}"
}

found_after_all() {
  local done
  rest POST "$(settle_path "$1")" "$(settle_body "$1" neverSent)" "$owner" "$demo"
  expect_status "say $1 was never sent" 200
  done=$(sql_one "UPDATE parcel SET \"foundNumber\" = 'ELO-SYN-FOUND' WHERE id = ${DOUBT_PARCELS[$1]}")
  [[ "$done" == 'UPDATE 1' ]] || fail "find the parcel of $1: $done"
}

doubt_setup() {
  local key tag second_account sent=()
  as_owner
  rest GET /delivery/carriers - "$owner" "$demo"
  expect_status "read the carrier accounts" 200
  doubt_account=$(js "b.find((account)=>account.system==='elogistia').id" "$work/b")
  ends_order unsure 'Mounir Amrani' 'Synthetic lamp'
  ends_order taken 'Mounir Cherif' 'Synthetic stool'
  ends_order foundlate 'Mounir Haddad' 'Synthetic tray'
  ends_order calledoff 'Mounir Slimani' 'Synthetic stand'
  reset_limits
  new_product 'Synthetic uncounted pot'
  ar_variant=$VARIANT_ID doubt_variant=$VARIANT_ID
  parcel_order uncounted 'Mounir Kaci' '1 Rue Didouche Mourad'
  remember_id ORDER_UNCOUNTED "${IDS[uncounted]}"
  doubt_dispatch unsure taken foundlate calledoff uncounted
  for key in unsure taken foundlate calledoff; do doubt_parcel_of "$key"; done
  found_after_all foundlate
  for tag in "${DOUBT_TAGS[@]}"; do
    key=sent_${tag/-/_}
    sent+=("$key")
    ends_order "$key" 'Mounir Ziani' "Synthetic crate $tag"
  done
  rest POST /delivery/carriers "$(vars "{system:'elogistia',name:'Elogistia Oran',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:{apiKey:'evidence-ok'}}")" "$owner" "$demo"
  expect_status "connect a second account, so that one breaker does not see every failure" 201
  second_account=$(js 'b.id' "$work/b")
  count_setup
  doubt_account=$second_account doubt_dispatch "${sent[@]}" recount
}

as_doubt_member() {
  INVENTORY_KEYS=$DOUBT_KEYS as_member orders.view orders.view-all orders.dispatch "$@"
}

doubts_api() {
  local f="$out/api/parcel-doubts.md"
  begin "$f" "GET /orders/:id/parcel-doubts" "The parcels of an order that its carrier never confirmed. Needs \`orders.parcels.settle-doubt\`; \`GET /orders/:id/parcel\` answers the same under \`doubts\` to who may dispatch."
  as_owner
  step "$f" "Nobody knows whether the carrier has it: two answers can be given" GET "$(doubts_path unsure)" - 200 \
    'b.length===1&&b[0].state==="inDoubt"&&b[0].answers.length===2&&b[0].needsTrackingNumber===true'
  step "$f" "Found after \"never sent\": the order can still follow it" GET "$(doubts_path foundlate)" - 200 \
    'b.length===1&&b[0].state==="notAdopted"&&b[0].foundNumber==="ELO-SYN-FOUND"&&b[0].answers.join()==="carrierHasIt"'
  as_doubt_member
  step "$f" "A member who dispatches, without the key: 403" GET "$(doubts_path unsure)" - 403
  step "$f" "The same member reads the parcel, with its doubt" GET "/orders/${IDS[unsure]}/parcel" - 200 \
    'b.parcel.state==="failed"&&b.doubts.length===1'
  as_other_business
  step "$f" "Another business: 404" GET "$(doubts_path unsure)" - 404 'b.code==="carriers.order-not-found"'
}

held_back_api() {
  local f="$out/api/order-in-doubt.md"
  begin "$f" "What waits while a parcel is in doubt" "The units stay off the shelf, so nothing that needs them settled goes through."
  as_owner
  step "$f" "Cancelling the order: 409" POST "/orders/cancel/${IDS[unsure]}" '{}' 409 'b.code==="order-ops.parcel-in-doubt"'
  step "$f" "Starting to count its product: 409, the order is named" POST /inventory/batch \
    "{\"inventories\":[{\"variantId\":\"$doubt_variant\",\"quantity\":5}]}" 409 \
    "b.code==='inventory.order-in-doubt'&&b.message.includes('${NUMBERS[uncounted]}')" "$(new_key)"
  step "$f" "Deleting the delivery agent: 409, with how many parcels" DELETE "/delivery/carriers/$doubt_account" - 409 \
    'b.code==="carriers.account-has-parcels-in-doubt"&&b.parcels>=3'
  doubt_figures "$f" "One unit of five is off the shelf" unsure 'Confirmed' 4 0
}

doubt_figures() {
  local now wanted
  now=$(sql_one "SELECT 'order: ' || o.status || E'\\nstock: ' || l.\"stockOnHand\" || ' on the shelf, ' || l.\"stockAllocated\" || ' reserved' FROM cod_order o JOIN stock_level l ON l.\"productVariantId\" = ${VARIANTS[$3]} WHERE o.id = ${IDS[$3]}")
  wanted=$(printf 'order: %s\nstock: %s on the shelf, %s reserved' "$4" "$5" "$6")
  [[ "$now" == "$wanted" ]] || MISMATCHES+=("$2: the figures are"$'\n'"$now"$'\n'"wanted"$'\n'"$wanted")
  emit_cli "$1" "$2" "select the order and its product's stock" "$now"
}

in_doubt_reads_api() {
  local f="$out/api/order-list-in-doubt.md"
  begin "$f" "GET /orders?parcel=in-doubt" "The orders whose parcel the carrier never confirmed, or has although the order does not follow it. Needs \`orders.view\`, like the list."
  as_owner
  step "$f" "Every such order of the business" GET '/orders?tab=all&parcel=in-doubt&limit=100' - 200 \
    "['${IDS[unsure]}','${IDS[foundlate]}','${IDS[calledoff]}'].every((id)=>b.items.some((order)=>order.id===id))"
  as_other_business
  step "$f" "Another business: none" GET '/orders?tab=all&parcel=in-doubt&limit=100' - 200 'b.items.length===0'
  f="$out/api/units-in-doubt.md"
  begin "$f" "GET /inventory, a product with a unit in doubt" "\`inDoubt\` names the units off the shelf that the carrier may have. Whoever finds them counts them too."
  as_owner
  step "$f" "One unit, and its order" GET '/inventory?q=Synthetic%20lamp' - 200 \
    "b.items[0].variants[0].inDoubt[0].units===1&&b.items[0].variants[0].inDoubt[0].orderNumber==='${NUMBERS[unsure]}'"
}

send_again_api() {
  local f="$out/api/dispatch-again-in-doubt.md"
  begin "$f" "POST /orders/dispatch, again while a parcel is in doubt" "A second parcel may double the first one, so \`retryUnanswered\` also needs \`orders.parcels.settle-doubt\`."
  as_doubt_member
  step "$f" "A member who dispatches, without that key: the order is refused" POST /orders/dispatch \
    "$(vars "{ids:['${IDS[unsure]}'],agentId:'$doubt_account',retryUnanswered:true}")" 202 \
    'b.preflightFailures.length===1&&b.preflightFailures[0].reason==="resendNotAllowed"'
}

cancel_in_doubt_api() {
  local f="$out/api/cancel-in-doubt.md"
  begin "$f" "POST /orders/cancel/:id, its parcel in doubt" "\`neverSentParcelIds\` says that the parcels were never sent: they are settled and the order is cancelled together. Needs \`orders.cancel\` and \`orders.parcels.settle-doubt\`."
  as_doubt_member orders.cancel
  step "$f" "A member who cancels, without the key to answer: 403" POST "$(cancel_path calledoff)" "$(never_sent_body calledoff)" 403 \
    'b.code==="order-ops.parcel-answer-forbidden"'
  as_other_business
  step "$f" "Another business: 404" POST "$(cancel_path calledoff)" "$(never_sent_body calledoff)" 404 \
    'b.code==="order-ops.order-not-found"'
  doubt_figures "$f" "Nothing changed" calledoff 'Confirmed' 4 0
  as_doubt_member orders.cancel "$DOUBT_KEYS"
  step "$f" "Never sent, and cancelled" POST "$(cancel_path calledoff)" "$(never_sent_body calledoff)" 200 'b.status==="canceled"'
  doubt_figures "$f" "Its unit is back on the shelf, reserved for nobody" calledoff 'Cancelled' 5 0
}

settle_api() {
  local f="$out/api/settle-doubt.md"
  begin "$f" "POST /orders/:id/parcel-doubts/settle" "A member says what became of the parcel. Needs \`orders.parcels.settle-doubt\`."
  as_doubt_member
  step "$f" "A member without the key: 403" POST "$(settle_path unsure)" "$(settle_body unsure neverSent)" 403
  as_other_business
  step "$f" "Another business: 404" POST "$(settle_path unsure)" "$(settle_body unsure neverSent)" 404 \
    'b.code==="carriers.order-not-found"'
  as_doubt_member "$DOUBT_KEYS"
  step "$f" "It was never sent" POST "$(settle_path unsure)" "$(settle_body unsure neverSent)" 200 'b.outcome==="neverSent"'
  doubt_figures "$f" "Its unit is back, reserved for the order" unsure 'Confirmed' 5 1
  step "$f" "Said again: 409, with the answer given" POST "$(settle_path unsure)" "$(settle_body unsure neverSent)" 409 \
    'b.code==="carriers.parcel-answered"&&b.answer==="neverSent"'
  step "$f" "The carrier has it, without its number: 422" POST "$(settle_path taken)" "$(settle_body taken carrierHasIt)" 422 \
    'b.code==="carriers.tracking-number-required"'
  step "$f" "The carrier has it: the order is shipped" POST "$(settle_path taken)" \
    "$(settle_body taken carrierHasIt ELO-SYN-TYPED)" 200 'b.outcome==="shipped"'
  doubt_figures "$f" "Its unit left the shelf once" taken 'Shipped' 4 0
  step "$f" "Found after \"never sent\": the order follows it" POST "$(settle_path foundlate)" \
    "$(settle_body foundlate carrierHasIt)" 200 'b.outcome==="shipped"'
}

doubt_screens() {
  local group=$1 tag
  mkdir -p "$work/doubt-shots"
  printf '{"channelToken":"%s","owner":"%s","member":"%s","product":"%s","variantId":"%s","orders":{"unsure":"%s","foundlate":"%s","sent":{"ar-desktop":"%s","ar-mobile":"%s","en-desktop":"%s","en-mobile":"%s"}}}' \
    "$demo" "$OWNER" "$CLERK" "$COUNT_PRODUCT" "${VARIANTS[recount]}" \
    "${IDS[unsure]}" "${IDS[foundlate]}" "${IDS[sent_ar_desktop]}" "${IDS[sent_ar_mobile]}" \
    "${IDS[sent_en_desktop]}" "${IDS[sent_en_mobile]}" >"$work/doubt.json"
  for tag in "${DOUBT_TAGS[@]}"; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-in-doubt-screens.mjs \
      "$api/dashboard" "$work/doubt-shots" "$work/doubt.json" "$tag" "$group" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("parcel in doubt screens $group $tag failed")
  done
}

in_doubt_evidence() {
  local shots
  doubt_setup
  doubt_screens owner
  as_doubt_member orders.cancel
  doubt_screens member
  doubts_api
  held_back_api
  in_doubt_reads_api
  send_again_api
  count_in_doubt_evidence
  cancel_in_doubt_api
  settle_api
  shots=$(command ls "$work/doubt-shots" | command wc -l)
  ((shots == DOUBT_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of parcels in doubt, wanted $DOUBT_SCREEN_COUNT")
  command cp -f "$work"/doubt-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of a parcel in doubt was kept")
}
