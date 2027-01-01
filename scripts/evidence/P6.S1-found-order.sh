# shellcheck shell=bash

FOUND_ORDER_SCREEN_COUNT=16

found_order_setup() {
  as_owner
  ends_order apart 'Mounir Belkacem' 'Synthetic bench'
  rest POST /delivery/carriers "$(vars "{system:'elogistia',name:'Elogistia Annaba',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:{apiKey:'evidence-ok'}}")" "$owner" "$demo"
  expect_status "connect an account of its own, whose breaker has seen no failure" 201
  doubt_account=$(js 'b.id' "$work/b") doubt_dispatch apart
  doubt_parcel_of apart
  found_after_all apart
  rest POST "$(cancel_path apart)" '{}' "$owner" "$demo"
  expect_status "cancel the order after never sent" 200
}

found_order_screens() {
  local group=$1 tag
  mkdir -p "$work/found-order-shots"
  printf '{"channelToken":"%s","owner":"%s","orders":{"first":"%s","made":"%s"}}' \
    "$demo" "$OWNER" "${IDS[apart]}" "${IDS[made]:-}" >"$work/found-order.json"
  for tag in "${DOUBT_TAGS[@]}"; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-found-order-screens.mjs \
      "$api/dashboard" "$work/found-order-shots" "$work/found-order.json" "$tag" "$group" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("found order screens $group $tag failed")
  done
}

found_order_api() {
  local f="$out/api/found-parcel-order.md"
  begin "$f" "A found parcel gets its own order" "The carrier has a parcel of an order that was cancelled since. \`POST /orders/:id/parcel-doubts/settle\` makes an order for it from what it was sent with. Needs \`orders.parcels.settle-doubt\`."
  doubt_figures "$f" "The order is cancelled and its unit is on the shelf" apart 'Cancelled' 5 0
  step "$f" "The parcel leads to an order of its own" GET "$(doubts_path apart)" - 200 \
    'b.length===1&&b[0].leadsTo==="ownOrder"&&b[0].answers.join()==="carrierHasIt"'
  as_doubt_member
  step "$f" "A member without the key: 403" POST "$(settle_path apart)" "$(settle_body apart carrierHasIt)" 403
  as_other_business
  step "$f" "Another business: 404" POST "$(settle_path apart)" "$(settle_body apart carrierHasIt)" 404 \
    'b.code==="carriers.order-not-found"'
  as_owner
  step "$f" "Make an order for it" POST "$(settle_path apart)" "$(settle_body apart carrierHasIt)" 200 \
    'b.outcome==="ownOrder"&&b.ownOrder.id!==null'
  IDS[made]=$(js 'b.ownOrder.id' "$work/b")
  VARIANTS[made]=${VARIANTS[apart]}
  remember_id ORDER_MADE "${IDS[made]}"
  step "$f" "Said again: 409" POST "$(settle_path apart)" "$(settle_body apart carrierHasIt)" 409 \
    'b.code==="carriers.parcel-answered"&&b.answer==="ownOrder"'
  step "$f" "The new order names the first one" GET "/orders/${IDS[made]}/detail" - 200 \
    "b.status==='dispatched'&&b.foundParcel.firstOrder.id==='${IDS[apart]}'"
  step "$f" "The first order names the new one" GET "/orders/${IDS[apart]}/detail" - 200 \
    "b.status==='canceled'&&b.foundParcel.madeOrders[0].id==='${IDS[made]}'"
  step "$f" "The shipment of the first order says that its parcel has an order of its own" \
    GET "/orders/${IDS[apart]}/parcel" - 200 'b.parcel.hasOwnOrder===true&&b.doubts.length===0'
  doubt_figures "$f" "The new order is shipped and its unit left the shelf once" made 'Shipped' 4 0
}

found_order_evidence() {
  local shots
  found_order_setup
  found_order_screens before
  found_order_api
  found_order_screens after
  shots=$(command ls "$work/found-order-shots" | command wc -l)
  ((shots == FOUND_ORDER_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of found orders, wanted $FOUND_ORDER_SCREEN_COUNT")
  command cp -f "$work"/found-order-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of a found order was kept")
}
