# shellcheck shell=bash

FOUND_ORDER_SCREEN_COUNT=40
FOUND_ORDER_BUYER='Mounir Belkacem'
BY_HAND_NOTE='The company lost the box'

found_and_cancelled() {
  local key=$1
  as_owner
  ends_order "$key" "$2" "$3"
  rest POST /delivery/carriers "$(vars "{system:'elogistia',name:'$4',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:{apiKey:'evidence-ok'}}")" "$owner" "$demo"
  expect_status "connect an account of its own, whose breaker has seen no failure" 201
  FOUND_ACCOUNT=$(js 'b.id' "$work/b")
  doubt_account=$FOUND_ACCOUNT doubt_dispatch "$key"
  doubt_parcel_of "$key"
  found_after_all "$key"
  rest POST "$(cancel_path "$key")" '{}' "$owner" "$demo"
  expect_status "cancel the order after never sent" 200
}

counted_since_setup() {
  found_and_cancelled shelved 'Mounir Saidi' 'Synthetic bookend' 'Elogistia Tlemcen'
  rest POST "$(adjust_path shelved)" '{"delta":-5,"reason":"stock_count"}' "$owner" "$demo" "$(new_key)"
  expect_status "count that no bookend is left, without the unit that is still away" 200
  rest DELETE "/catalog/products/$PRODUCT_ID" - "$owner" "$demo"
  expect_status "delete the bookend, which has no stock left" 200
}

by_hand_setup() {
  local done
  found_and_cancelled byhand 'Mounir Boudiaf' 'Synthetic shelf' 'Elogistia Setif'
  rest DELETE "/catalog/products/$PRODUCT_ID" - "$owner" "$demo"
  expect_status "a product with stock is not deleted" 409
  done=$(sql_one "WITH gone AS (UPDATE product SET \"deletedAt\" = now() WHERE id = $PRODUCT_ID) UPDATE product_variant SET \"deletedAt\" = now() WHERE id = $VARIANT_ID")
  [[ "$done" == 'UPDATE 1' ]] || fail "delete the product of the found parcel: $done"
}

found_order_screens() {
  local group=$1 tag
  mkdir -p "$work/found-order-shots"
  printf '{"channelToken":"%s","owner":"%s","customer":"%s","orders":{"first":"%s","made":"%s","byHand":"%s","shelved":"%s"},"note":"%s"}' \
    "$demo" "$OWNER" "${IDS[found_buyer]:-}" "${IDS[apart]}" "${IDS[made]:-}" "${IDS[byhand]:-}" "${IDS[shelved]:-}" "$BY_HAND_NOTE" \
    >"$work/found-order.json"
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

by_hand_body() { vars "{parcelId:'${DOUBT_PARCELS[byhand]}',answer:'handledByHand'$1}"; }

by_hand_api() {
  local f="$out/api/parcel-by-hand.md" gone body
  gone=$(by_hand_body ",areGoodsBack:false,note:'$BY_HAND_NOTE'")
  body=$(by_hand_body '')
  begin "$f" "POST /orders/:id/parcel-doubts/settle, dealt with by hand" "A carrier has a parcel that no order can follow: its product was deleted while it had stock. The catalogue refuses that today, so this run deletes it in the database, as it could be before. Staff say whether the goods came back. Needs \`orders.parcels.settle-doubt\`."
  as_owner
  step "$f" "The only answer left" GET "$(doubts_path byhand)" - 200 \
    'b.length===1&&b[0].leadsTo===null&&b[0].blockedBy==="productDeleted"&&b[0].answers.join()==="handledByHand"'
  step "$f" "Its delivery account can't be deleted yet: 409" DELETE "/delivery/carriers/$FOUND_ACCOUNT" - 409 \
    'b.code==="carriers.account-has-parcels-in-doubt"&&b.parcels===1'
  step "$f" "Without saying whether the goods came back: 422" POST "$(settle_path byhand)" "$body" 422
  as_doubt_member
  step "$f" "A member without the key: 403" POST "$(settle_path byhand)" "$gone" 403
  as_other_business
  step "$f" "Another business: 404" POST "$(settle_path byhand)" "$gone" 404 'b.code==="carriers.order-not-found"'
  as_owner
  step "$f" "An order can still follow this one: 409" POST "$(settle_path apart)" \
    "$(vars "{parcelId:'${DOUBT_PARCELS[apart]}',answer:'handledByHand',areGoodsBack:false}")" 409 \
    'b.code==="carriers.parcel-not-by-hand"'
  doubt_figures "$f" "Nothing changed: its unit is on the shelf" byhand 'Cancelled' 5 0
  step "$f" "The goods did not come back" POST "$(settle_path byhand)" "$gone" 200 'b.outcome==="handledByHand"'
  doubt_figures "$f" "Its unit left the shelf as a loss" byhand 'Cancelled' 4 0
  step "$f" "Said again: 409, with the answer given" POST "$(settle_path byhand)" "$gone" 409 \
    'b.code==="carriers.parcel-answered"&&b.answer==="handledByHand"'
  step "$f" "Nothing waits any more" GET "$(doubts_path byhand)" - 200 'b.length===0'
  step "$f" "Its delivery account can be deleted now" DELETE "/delivery/carriers/$FOUND_ACCOUNT" - 204
}

shelved_body() { vars "{parcelId:'${DOUBT_PARCELS[shelved]}',answer:'handledByHand',areGoodsBack:true$1}"; }

counted_since_api() {
  local f="$out/api/parcel-by-hand-counted.md" counted
  begin "$f" "POST /orders/:id/parcel-doubts/settle, a product counted since" "The product of the parcel was counted at 0, then deleted in the catalogue, after its units were left out of the stock. Who says that the goods came back also says whether they were back at that count. \`countedAt\` names the count. Needs \`orders.parcels.settle-doubt\`."
  as_owner
  doubt_figures "$f" "Counted without the unit that was away" shelved 'Cancelled' 0 0
  step "$f" "The parcel names the product and its last count" GET "$(doubts_path shelved)" - 200 \
    "b[0].countedSince.length===1&&b[0].countedSince[0].variantId==='${VARIANTS[shelved]}'"
  counted=$(js 'b[0].countedSince[0].countedAt' "$work/b")
  step "$f" "Back, without that answer: 409 with the question" POST "$(settle_path shelved)" "$(shelved_body '')" 409 \
    'b.code==="carriers.parcel-counted-since"&&b.countedSince.length===1'
  step "$f" "About an older count: 409 too" POST "$(settle_path shelved)" \
    "$(shelved_body ",wereBackAtCount:[{variantId:'${VARIANTS[shelved]}',countedAt:'2026-01-01T00:00:00.000Z',wasBack:true}]")" 409 \
    'b.code==="carriers.parcel-counted-since"'
  doubt_figures "$f" "Nothing was written" shelved 'Cancelled' 0 0
  step "$f" "It came back after the count" POST "$(settle_path shelved)" \
    "$(shelved_body ",wereBackAtCount:[{variantId:'${VARIANTS[shelved]}',countedAt:'$counted',wasBack:false}]")" 200 \
    'b.outcome==="handledByHand"'
  doubt_figures "$f" "Its unit is on the shelf again" shelved 'Cancelled' 1 0
  step "$f" "It is in the stock list as a removed option, worth its buy price" GET '/inventory?q=Synthetic%20bookend' - 200 \
    "b.items[0].variants.length===1&&b.items[0].variants[0].isRemoved&&b.items[0].variants[0].onHand===1&&b.items[0].variants[0].price===900"
}

found_order_cash_arrives() {
  local deadline=$((SECONDS + FIGURES_WAIT_SECONDS))
  rest POST "$(lost_path made)" "$(lost_body)" "$owner" "$demo"
  expect_status "mark the found parcel lost" 201
  end_of made
  rest POST "$(correct_path made)" "{\"endId\":\"$END\",\"to\":\"delivered\"}" "$owner" "$demo"
  expect_status "correct it to delivered" 201
  rest POST /customers/search "$(vars "{search:'$FOUND_ORDER_BUYER'}")" "$owner" "$demo"
  expect_status "find the buyer" 200
  IDS[found_buyer]=$(js 'b.items[0].id' "$work/b")
  remember_id CUSTOMER_FOUND "${IDS[found_buyer]}"
  until rest GET "/customers/${IDS[found_buyer]}" - "$owner" "$demo" &&
    [[ "$(js 'b.foundParcels!==null&&b.kpis.spent===b.foundParcels.amount' "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "the cash of the found parcel never reached the customer: $(command head -c 800 "$work/b")"
    sleep 3
  done
}

found_order_customer_api() {
  local f="$out/api/customer-found-parcel.md" path
  found_order_cash_arrives
  path="/customers/${IDS[found_buyer]}"
  begin "$f" "GET /customers/:id, with the cash of a found parcel" "\`foundParcels\` says how much of \`kpis.spent\` came from orders made for found parcels, for everybody who may see what was spent. Its \`orders\` are only those the caller may open."
  as_owner
  step "$f" "The cash, and the order it came from" GET "$path" - 200 \
    "b.foundParcels.count===1&&b.foundParcels.orders[0].id==='${IDS[made]}'&&b.orders.items.every((order)=>order.id!=='${IDS[made]}')"
  INVENTORY_KEYS=orders.view-all as_member orders.customers.view
  step "$f" "A member who may see customers, but no order: the cash without the order" GET "$path" - 200 \
    'b.foundParcels.count===1&&b.foundParcels.orders.length===0'
  as_other_business
  step "$f" "Another business: 404" GET "$path" - 404
  as_member orders.view-all
  as_owner
}

found_order_evidence() {
  local shots
  found_and_cancelled apart "$FOUND_ORDER_BUYER" 'Synthetic bench' 'Elogistia Annaba'
  counted_since_setup
  by_hand_setup
  found_order_screens before
  by_hand_api
  counted_since_api
  found_order_api
  found_order_screens after
  found_order_customer_api
  found_order_screens customer
  shots=$(command ls "$work/found-order-shots" | command wc -l)
  ((shots == FOUND_ORDER_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of found orders, wanted $FOUND_ORDER_SCREEN_COUNT")
  command cp -f "$work"/found-order-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of a found order was kept")
}
