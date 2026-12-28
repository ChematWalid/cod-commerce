# shellcheck shell=bash
# shellcheck source=P5.S2-api.sh
. scripts/evidence/P5.S2-api.sh
# shellcheck source=P5.S4-api.sh
. scripts/evidence/P5.S4-api.sh
# shellcheck source=lib/p4-rest.sh
. scripts/evidence/lib/p4-rest.sh

ENDS_SCREEN_COUNT=48
FIGURES_WAIT_SECONDS=180
SILENT_FOR_DAYS=20
CLAIMED_FOR_AT_MOST='30 minutes'
CORRECTION_KEYS='orders.parcels.mark-lost orders.parcels.correct-end orders.returns.reverse'
LOST_REASON='The van was robbed'
SENT='order_dispatched shelf out 1'
declare -A VARIANTS=() ITEMS=()

ends_order() {
  reset_limits
  new_product "$3"
  ar_variant=$VARIANT_ID VARIANTS[$1]=$VARIANT_ID
  count_item "$VARIANT_ID"
  ITEMS[$1]=$ITEM_ID
  parcel_order "$1" "$2" '1 Rue Didouche Mourad'
  remember_id "ORDER_${1^^}" "${IDS[$1]}"
}

ends_dispatch() {
  local account=$1 key ids=()
  shift
  for key in "$@"; do ids+=("${IDS[$key]}"); done
  reset_limits
  rest POST /orders/dispatch "$(dispatch_body "$account" "${ids[@]}")" "$owner" "$demo"
  expect_status "dispatch $*" 202
  wait_batch "$(js 'b.dispatchBatchId' "$work/b")"
  assert_js "dispatched $*" "b.dispatchedOrders.length===$#" "$work/b"
}

ends_by_courier() {
  local account
  setup_people
  rest POST /delivery/carriers "$(connect_body 'Ends courier' "$courier")" "$owner" "$demo"
  expect_status "connect the courier" 201
  account=$(js 'b.id' "$work/b")
  remember_id ACCOUNT_ENDS_COURIER "$account"
  ends_order lost 'Karim Messaoudi' 'Synthetic lantern'
  ends_order found 'Samia Kaci' 'Synthetic kettle'
  ends_order swapped 'Nadia Cherif' 'Synthetic blanket'
  ends_order undone 'Omar Brahimi' 'Synthetic mirror'
  ends_order counted 'Yacine Haddad' 'Synthetic basket'
  ends_order asked 'Amel Zerrouki' 'Synthetic clock'
  ends_order travelling 'Rachid Ouali' 'Synthetic teapot'
  ends_dispatch "$account" lost found swapped undone counted asked travelling
}

ends_by_carrier() {
  local account body key
  reset_limits
  begin "$work/flag.md" "The platform flag" "Not kept: P5.S7 shows it."
  open_flag "$work/flag.md" elogistia
  body=$(vars "{system:'elogistia',name:'Elogistia Alger',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:{apiKey:'evidence-ok'}}")
  rest POST /delivery/carriers "$body" "$owner" "$demo"
  expect_status "connect the synthetic carrier" 201
  account=$(js 'b.id' "$work/b")
  remember_id ACCOUNT_ENDS_CARRIER "$account"
  ends_order reported 'Nour Amrani' 'Synthetic rug'
  ends_order silent 'Nour Cherif' 'Synthetic vase'
  ends_order moving 'Nour Haddad' 'Synthetic wallet'
  ends_dispatch "$account" reported silent moving
  for key in reported silent moving; do wait_tracking "${IDS[$key]}" delivered; done
}

ends_silence() {
  local done
  done=$(sql_one "UPDATE parcel SET \"lastReportedAt\" = now() - interval '$SILENT_FOR_DAYS days' WHERE \"codOrderId\" IN (${IDS[silent]}, ${IDS[moving]})")
  [[ "$done" == 'UPDATE 2' ]] || fail "make the carrier silent: $done"
}

ends_figures_sql() {
  printf '%s' "SELECT 'order: ' || o.status || ', in Vendure ' || v.state || CASE WHEN o.\"lostAt\" IS NULL THEN '' ELSE ', lost' END" \
    " || E'\\npayments: ' || (SELECT string_agg(p.state, ', ' ORDER BY p.id) FROM payment p WHERE p.\"orderId\" = v.id)" \
    " || E'\\nreturns: ' || COALESCE((SELECT string_agg(r.kind || ' ' || r.state, ', ' ORDER BY r.id) FROM return_record r WHERE r.\"codOrderId\" = o.id), 'none')" \
    " || E'\\nstock movements: ' || COALESCE((SELECT string_agg(m.reason || ' ' || m.bucket || ' ' || m.direction || ' ' || m.quantity, ', ' ORDER BY m.\"recordedAt\", m.id) FROM inventory_movement m WHERE m.\"codOrderId\" = o.id), 'none')" \
    " || E'\\nstock: ' || l.\"stockOnHand\" || ' on the shelf, ' || i.\"damagedQty\" || ' damaged, ' || l.\"stockAllocated\" || ' reserved'" \
    " FROM cod_order o JOIN \"order\" v ON v.id = o.\"orderId\"" \
    " JOIN stock_level l ON l.\"productVariantId\" = ${VARIANTS[$1]} JOIN inventory_item i ON i.\"variantId\" = l.\"productVariantId\"" \
    " WHERE o.id = ${IDS[$1]}"
}

wanted_figures() {
  printf 'order: %s\npayments: %s\nreturns: %s\nstock movements: %s\nstock: %s on the shelf, 0 damaged, 0 reserved' "$@"
}

figures_follow() {
  local file=$1 title=$2 key=$3 wanted now deadline=$((SECONDS + FIGURES_WAIT_SECONDS))
  shift 3
  wanted=$(wanted_figures "$@")
  now=$(sql_one "$(ends_figures_sql "$key")")
  until [[ "$now" == "$wanted" ]] || ((SECONDS >= deadline)); do
    sleep 3
    now=$(sql_one "$(ends_figures_sql "$key")")
  done
  [[ "$now" == "$wanted" ]] || MISMATCHES+=("$title: the figures are"$'\n'"$now"$'\n'"wanted"$'\n'"$wanted")
  emit_cli "$file" "$title" "select the order, its payments, returns, stock movements and stock" "$now"
}

end_of() {
  rest GET "/orders/tracking/${IDS[$1]}" - "$owner" "$demo"
  expect_status "read $1" 200
  END=$(js 'b.end.id' "$work/b")
  remember_id "END_OF_${1^^}" "$END"
}

correct_path() { printf '/orders/tracking/%s/correct-end' "${IDS[$1]}"; }
lost_path() { printf '/orders/tracking/%s/lost' "${IDS[$1]}"; }
lost_body() { vars "{reason:'$LOST_REASON',lostAt:'$TODAY'}"; }

as_member_without_keys() {
  reset_limits
  INVENTORY_KEYS=$CORRECTION_KEYS as_member orders.view orders.view-all tracking.view tracking.view-all
}

lost_api() {
  local f="$out/api/parcel-lost.md"
  begin "$f" "POST /orders/tracking/:id/lost" "Marks a parcel lost, with a reason and a day. Needs \`orders.parcels.mark-lost\`."
  as_member_without_keys
  step "$f" "A member who sees the parcel, without the key: 403" POST "$(lost_path lost)" "$(lost_body)" 403
  as_other_business
  step "$f" "Another business: 404" POST "$(lost_path lost)" "$(lost_body)" 404 'b.code==="tracking.parcel-not-found"'
  as_owner
  figures_follow "$f" "Nothing changed yet" lost 'Shipped, in Vendure Shipped' Authorized none "$SENT" 4
  step "$f" "The owner marks it lost" POST "$(lost_path lost)" "$(lost_body)" 201 \
    "b.status==='Returned'&&b.trackingStatus==='lost'&&b.end.end==='lost'&&b.end.source==='staff'&&b.end.reason==='$LOST_REASON'"
  figures_follow "$f" "The figures: no return opens, and the unit left the carrier as a loss" lost \
    'Returned, in Vendure Returned, lost' Cancelled none "$SENT, parcel_lost carrier out 1" 4
  step "$f" "Marked again: 409" POST "$(lost_path lost)" "$(lost_body)" 409 'b.code==="tracking.parcel-finished"'
}

lost_to_delivered_api() {
  local f="$out/api/correct-lost-delivered.md"
  begin "$f" "POST /orders/tracking/:id/correct-end, lost to delivered" "The parcel marked lost was delivered. Needs \`orders.parcels.correct-end\`."
  as_owner
  step "$f" "Marked lost" POST "$(lost_path found)" "$(lost_body)" 201 'b.end.end==="lost"'
  figures_follow "$f" "The figures of the lost parcel" found \
    'Returned, in Vendure Returned, lost' Cancelled none "$SENT, parcel_lost carrier out 1" 4
  end_of found
  step "$f" "It was delivered" POST "$(correct_path found)" "{\"endId\":\"$END\",\"to\":\"delivered\"}" 201 \
    'b.status==="Delivered"&&b.end.end==="delivered"&&b.corrections.length===1&&b.corrections[0].from==="lost"'
  figures_follow "$f" "The figures: paid by a new payment, and the loss is taken back" found \
    'Delivered, in Vendure Delivered' 'Cancelled, Settled' none "$SENT, parcel_lost carrier out 1, parcel_lost_reversed carrier in 1" 4
}

delivered_to_returned_api() {
  local f="$out/api/correct-delivered-returned.md"
  begin "$f" "POST /orders/tracking/:id/correct-end, delivered to returned" "Staff said delivered; the parcel came back. Needs \`orders.parcels.correct-end\`."
  as_owner
  step "$f" "Marked delivered" POST "/orders/deliver/${IDS[swapped]}" - 201 'b.end.end==="delivered"&&b.end.correction==="free"'
  figures_follow "$f" "The figures of the delivered parcel" swapped 'Delivered, in Vendure Delivered' Settled none "$SENT" 4
  end_of swapped
  step "$f" "It came back" POST "$(correct_path swapped)" "{\"endId\":\"$END\",\"to\":\"returned\"}" 201 \
    'b.status==="Returned"&&b.end.end==="returned"&&b.corrections[0].from==="delivered"&&b.corrections[0].to==="returned"'
  figures_follow "$f" "The figures: nothing is paid, and a return waits for the goods" swapped \
    'Returned, in Vendure Returned' 'Cancelled, Cancelled' 'undelivered open' "$SENT" 4
}

return_and_process() {
  local file=$1 key=$2
  step "$file" "Marked returned" POST "/orders/return/${IDS[$key]}" - 201 'b.status==="Returned"&&b.end.end==="returned"'
  figures_follow "$file" "A return opened" "$key" 'Returned, in Vendure Returned' Cancelled 'undelivered open' "$SENT" 4
  RETURN_ID=$(sql_one "SELECT id FROM return_record WHERE \"codOrderId\" = ${IDS[$key]}")
  remember_id "RETURN_OF_${key^^}" "$RETURN_ID"
  step "$file" "The return is processed: 1 unit arrived" POST "/orders/returns/process/$RETURN_ID" \
    "{\"products\":[{\"variantId\":\"${VARIANTS[$key]}\",\"totalQuantity\":1,\"damageQuantity\":0}]}" 200
  figures_follow "$file" "The unit is back on the shelf" "$key" \
    'Returned, in Vendure Returned' Cancelled 'undelivered processed' "$SENT, return_restocked shelf in 1" 5
}

returned_to_delivered_api() {
  local f="$out/api/correct-returned-delivered.md" old
  begin "$f" "POST /orders/tracking/:id/correct-end, returned to delivered" "Staff said returned and processed the return; the buyer has the goods. Needs \`orders.parcels.correct-end\`, and \`orders.returns.reverse\` to undo the return."
  as_owner
  return_and_process "$f" undone
  end_of undone
  old=$END
  step "$f" "It was delivered: 409, the processed return is named" POST "$(correct_path undone)" \
    "{\"endId\":\"$old\",\"to\":\"delivered\"}" 409 \
    "b.code==='tracking.returns-contradicted'&&b.mayReverse===true&&b.returns.length===1&&b.returns[0].id==='$RETURN_ID'&&b.returns[0].restock===1&&b.returns[0].countedSince.length===0"
  step "$f" "The owner agrees to undo that return" POST "$(correct_path undone)" \
    "{\"endId\":\"$old\",\"to\":\"delivered\",\"reverseReturnIds\":[\"$RETURN_ID\"]}" 201 'b.status==="Delivered"&&b.end.end==="delivered"'
  figures_follow "$f" "The figures: the return is reversed, and its unit is off the shelf again" undone \
    'Delivered, in Vendure Delivered' 'Cancelled, Settled' 'undelivered reversed' \
    "$SENT, return_restocked shelf in 1, return_reversed shelf out 1" 4
  step "$f" "A second request that still names the old end: 409" POST "$(correct_path undone)" \
    "{\"endId\":\"$old\",\"to\":\"on_the_way\"}" 409 'b.code==="tracking.end-changed"'
}

count_after_return() {
  step "$1" "The shelf is counted: 4 units, not 5" POST "/inventory/adjust/${ITEMS[$2]}" \
    '{"delta":-1,"reason":"stock_count"}' 200 'b.onHand===4' "$(new_key)"
}

counted_since_api() {
  local f="$out/api/correct-counted-since.md" left
  left="countedSince.length===1&&AT.countedSince[0].name==='Synthetic basket'&&AT.countedSince[0].bucket==='shelf'"
  begin "$f" "POST /orders/tracking/:id/correct-end, stock counted since" "The shelf was counted after the return was processed, so the count stands and the correction leaves it alone."
  as_owner
  return_and_process "$f" counted
  count_after_return "$f" counted
  end_of counted
  step "$f" "It was delivered: 409, with what was counted since" POST "$(correct_path counted)" \
    "{\"endId\":\"$END\",\"to\":\"delivered\"}" 409 "b.returns[0].${left//AT/b.returns[0]}"
  step "$f" "The owner agrees to undo that return" POST "$(correct_path counted)" \
    "{\"endId\":\"$END\",\"to\":\"delivered\",\"reverseReturnIds\":[\"$RETURN_ID\"]}" 201 'b.status==="Delivered"'
  figures_follow "$f" "The figures: the return is reversed, and the shelf stays as counted" counted \
    'Delivered, in Vendure Delivered' 'Cancelled, Settled' 'undelivered reversed' \
    "$SENT, return_restocked shelf in 1, return_reversed shelf none 0" 4
  step "$f" "The parcel says what was left as counted" GET "/orders/tracking/${IDS[counted]}" - 200 \
    "b.corrections[0].${left//AT/b.corrections[0]}"
}

carrier_reports_api() {
  local f="$out/api/correct-refused.md" body days
  begin "$f" "POST /orders/tracking/:id/correct-end, refused" "The carrier reported this end itself. Staff may correct it once the carrier has said nothing new for the number of days in Status customization."
  days=$(node -p 'require("./packages/shared/src/tracking/carrier-silence-days.json").default')
  as_owner
  end_of reported
  POSSIBLE_FROM=$(js "b.end.correctableFrom" "$work/b")
  body="{\"endId\":\"$END\",\"to\":\"on_the_way\",\"reason\":\"The buyer has nothing\"}"
  step "$f" "The parcel says from which day a correction is possible: $days days after the last report" GET \
    "/orders/tracking/${IDS[reported]}" - 200 \
    "b.end.source==='carrier'&&b.end.correction===null&&b.end.correctableFrom==='$(TZ=Africa/Algiers date -d "+$days days" +%F)'"
  step "$f" "Before that day: 409" POST "$(correct_path reported)" "$body" 409 'b.code==="tracking.end-is-the-carriers"'
  as_member_without_keys
  step "$f" "A member without the key: 403" POST "$(correct_path reported)" "$body" 403
  as_other_business
  step "$f" "Another business: 404" POST "$(correct_path reported)" "$body" 404 'b.code==="tracking.parcel-not-found"'
  as_owner
  figures_follow "$f" "Nothing changed" reported 'Delivered, in Vendure Delivered' Settled none "$SENT" 4
}

silent_carrier_api() {
  local f="$out/api/correct-delivered-on-the-way.md"
  begin "$f" "POST /orders/tracking/:id/correct-end, delivered to on the way" "The carrier reported the delivery and has been silent for $SILENT_FOR_DAYS days, a date set by one SQL statement. Staff may correct it, with a reason."
  as_owner
  end_of moving
  step "$f" "Without a reason: 422" POST "$(correct_path moving)" "{\"endId\":\"$END\",\"to\":\"on_the_way\"}" 422 \
    'b.code==="tracking.correction-reason-required"'
  step "$f" "Still on its way, with a reason" POST "$(correct_path moving)" \
    "{\"endId\":\"$END\",\"to\":\"on_the_way\",\"reason\":\"The buyer has nothing\"}" 201 \
    'b.status==="Shipped"&&b.end===null&&b.corrections[0].from==="delivered"&&b.corrections[0].note==="The buyer has nothing"'
  figures_follow "$f" "The figures: shipped again, and the cash is expected by a new payment" moving \
    'Shipped, in Vendure Shipped' 'Cancelled, Authorized' none "$SENT" 4
}

still_on_the_way() {
  local checked deadline=$((SECONDS + SETTLE_SECONDS))
  until [[ "$(sql_one "SELECT \"nextCheckAt\" > now() + interval '$CLAIMED_FOR_AT_MOST' FROM parcel WHERE \"codOrderId\" = ${IDS[moving]}")" == t ]]; do
    ((SECONDS < deadline)) || fail "the carrier was not asked again about the corrected parcel"
    sleep 5
  done
  as_owner
  checked='The carrier was asked again and repeats its old word: the parcel stays on its way'
  step "$out/api/correct-delivered-on-the-way.md" "$checked" GET "/orders/tracking/${IDS[moving]}" - 200 \
    'b.status==="Shipped"&&b.end===null'
}

prepare_asked() {
  as_owner
  begin "$work/asked.md" "Not kept" "The parcel of the counted-since dialog."
  return_and_process "$work/asked.md" asked
  count_after_return "$work/asked.md" asked
}

ends_facts() {
  local key entries=''
  for key in lost undone counted asked travelling reported silent; do
    entries+="\"$key\":{\"id\":\"${IDS[$key]}\",\"number\":\"${NUMBERS[$key]}\"},"
  done
  printf '{"channelToken":"%s","storeId":"%s","owner":"%s","member":"%s","possibleFrom":"%s","lostReason":"%s","orders":{%s}}' \
    "$demo" "$demo_store" "$OWNER" "$CLERK" "$POSSIBLE_FROM" "$LOST_REASON" "${entries%,}" >"$work/ends.json"
}

ends_screens() {
  local tag shots
  mkdir -p "$work/end-shots"
  ends_facts
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-parcel-ends-screens.mjs \
      "$api/dashboard" "$work/end-shots" "$work/ends.json" "$tag" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("parcel end screens $tag failed")
  done
  shots=$(command ls "$work/end-shots" | command wc -l)
  ((shots == ENDS_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of parcel ends, wanted $ENDS_SCREEN_COUNT")
  command cp -f "$work"/end-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of parcel ends was kept")
}

parcel_ends_evidence() {
  TODAY=$(TZ=Africa/Algiers date +%F)
  as_owner
  ends_by_courier
  ends_by_carrier
  lost_api
  lost_to_delivered_api
  delivered_to_returned_api
  returned_to_delivered_api
  counted_since_api
  carrier_reports_api
  ends_silence
  silent_carrier_api
  still_on_the_way
  prepare_asked
  as_member_without_keys
  ends_screens
}
