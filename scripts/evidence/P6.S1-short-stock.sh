# shellcheck shell=bash

SHORT_SCREEN_COUNT=28
SHORT_KEYS='orders.stock-warnings.view inventory.stock.view orders.confirm'
SHORT_LIST='/orders?tab=all&stock=short&limit=100'

short_order() {
  local body total
  body=$(vars "{storeId:'$demo_store',orderClient:{name:'$2',phone:'$3',wilayaCode:'16',communeOns:'1601',address:'1 Rue Didouche',deliveryType:'home'},orderItems:[{variantId:'$short_variant',quantity:5}]}")
  rest POST /orders/quote "$body" "$owner" "$demo"
  expect_status "quote $1" 200
  total=$(js 'b.total' "$work/b")
  body=$(B="$body" T="$total" node -e 'console.log(JSON.stringify({...JSON.parse(process.env.B),expectedTotal:Number(process.env.T)}))')
  rest POST /orders "$body" "$owner" "$demo" "$(new_key)"
  expect_status "order $1" 201
  IDS[$1]=$(js 'b.id' "$work/b") NUMBERS[$1]=$(js 'b.orderNumber' "$work/b")
  remember_id "ORDER_${1^^}" "${IDS[$1]}"
}

short_setup() {
  as_owner
  reset_limits
  new_product 'Synthetic wool coat'
  short_variant=$VARIANT_ID
  sold_stop_orders "$owner" "$demo" "$PRODUCT_ID"
  rest POST /inventory/batch "{\"inventories\":[{\"variantId\":\"$short_variant\",\"quantity\":10}]}" "$owner" "$demo" "$(new_key)"
  expect_status "count ten" 200
  local item
  item=$(js 'b.items[0].id' "$work/b")
  short_order first 'Synthetic First' +213555040001
  short_order second 'Synthetic Second' +213555040002
  rest POST "/inventory/adjust/$item" '{"delta":-5,"reason":"stock_count"}' "$owner" "$demo" "$(new_key)"
  expect_status "count five" 200
  rest POST /delivery/carriers "$(connect_body 'Short courier' "$courier")" "$owner" "$demo"
  expect_status "connect the courier" 201
  short_account=$(js 'b.id' "$work/b")
  remember_id ACCOUNT_SHORT_COURIER "$short_account"
}

as_short_member() {
  INVENTORY_KEYS=$SHORT_KEYS as_member orders.view orders.view-all "$@"
}

order_stock_api() {
  local f="$out/api/order-stock.md" path="/orders/${IDS[first]}/stock"
  begin "$f" "GET /orders/:id/stock" "Two orders of 5 are open and 5 are on the shelf, so both are short. Needs \`orders.stock-warnings.view\`; how many are left also needs \`inventory.stock.view\`."
  as_owner
  step "$f" "The owner: short, none left after the other order" GET "$path" - 200 \
    'b.lines.length===1&&b.lines[0].isShort===true&&b.lines[0].available===0'
  as_short_member orders.stock-warnings.view
  step "$f" "A member who may not see stock: yes or no, no number" GET "$path" - 200 \
    'b.lines[0].isShort===true&&!("available" in b.lines[0])'
  as_short_member
  step "$f" "A member without the key: 403" GET "$path" - 403
  as_other_business
  step "$f" "Another business: 404" GET "$path" - 404 'b.code==="order-ops.order-not-found"'
}

short_filter_api() {
  local f="$out/api/order-list-short.md"
  begin "$f" "GET /orders?stock=short" "The open orders that are short on stock. Needs \`orders.stock-warnings.view\`, in the list and in the export."
  as_owner
  step "$f" "Both orders are listed" GET "$SHORT_LIST" - 200 \
    "['${IDS[first]}','${IDS[second]}'].every((id)=>b.items.some((order)=>order.id===id))"
  as_short_member
  step "$f" "A member without the key: 403" GET "$SHORT_LIST" - 403 'b.code==="order-ops.list-stock-refused"'
  step "$f" "Their export with the same filter: 403" POST /orders/export \
    "{\"storeId\":\"$demo_store\",\"scope\":\"all\",\"template\":\"delivery-sheet\",\"format\":\"csv\",\"query\":{\"tab\":\"all\",\"stock\":\"short\"}}" 403
  as_other_business
  step "$f" "Another business sees none of them" GET "$SHORT_LIST" - 200 \
    "!b.items.some((order)=>['${IDS[first]}','${IDS[second]}'].includes(order.id))"
}

short_confirm_api() {
  local f="$out/api/confirm-short.md" warned='warnings[0].checkId==="stock"'
  begin "$f" "POST /orders/confirm/:id, short on stock" "The look-ahead and the confirm both warn, and the confirm goes through."
  as_owner
  step "$f" "The look-ahead names the product" GET "/orders/${IDS[first]}/pre-confirm" - 200 \
    'b.warnings.length===1&&b.warnings[0].message==="stock.short"&&b.blocked===undefined'
  step "$f" "The first order is confirmed, with the warning" POST "/orders/confirm/${IDS[first]}" '{}' 200 \
    "b.status==='confirmed'&&b.$warned"
  step "$f" "The second is confirmed with the bulk action, which says it is short too" POST /orders/bulk \
    "{\"ids\":[\"${IDS[second]}\"],\"status\":\"confirmed\"}" 200 "b[0].ok===true&&b[0].$warned"
}

short_dispatch_api() {
  local f="$out/api/dispatch-short.md" first second
  begin "$f" "POST /orders/dispatch/preflight and /orders/dispatch, short on stock" "Orders of this product stop when it is out. The first order sent gets the stock; the check then refuses the second."
  as_owner
  first=$(dispatch_body "$short_account" "${IDS[first]}") second=$(dispatch_body "$short_account" "${IDS[second]}")
  step "$f" "Before: each could go" POST /orders/dispatch/preflight \
    "$(dispatch_body "$short_account" "${IDS[first]}" "${IDS[second]}")" 200 'b.preflightFailures.length===0'
  step "$f" "The first is sent" POST /orders/dispatch "$first" 202 'b.preflightFailures.length===0'
  wait_batch "$(js 'b.dispatchBatchId' "$work/b")"
  step "$f" "The second can't go any more" POST /orders/dispatch/preflight "$second" 200 \
    'b.preflightFailures.length===1&&b.preflightFailures[0].reason==="stockShort"'
  step "$f" "Sent anyway: refused for the same reason" POST /orders/dispatch "$second" 202 \
    'b.preflightFailures.length===1&&b.preflightFailures[0].reason==="stockShort"'
}

short_screens() {
  local group=$1 tag
  mkdir -p "$work/short-shots"
  printf '{"channelToken":"%s","owner":"%s","member":"%s","account":"Short courier","orders":{"first":{"id":"%s","number":"%s"},"second":{"id":"%s","number":"%s"}}}' \
    "$demo" "$OWNER" "$CLERK" "${IDS[first]}" "${NUMBERS[first]}" "${IDS[second]}" "${NUMBERS[second]}" >"$work/short.json"
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-short-stock-screens.mjs \
      "$api/dashboard" "$work/short-shots" "$work/short.json" "$tag" "$group" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("short on stock screens $group $tag failed")
  done
}

short_stock_evidence() {
  local shots
  short_setup
  order_stock_api
  short_filter_api
  as_short_member orders.stock-warnings.view
  short_screens before
  as_short_member
  short_screens without-key
  short_confirm_api
  short_dispatch_api
  short_screens after
  shots=$(command ls "$work/short-shots" | command wc -l)
  ((shots == SHORT_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of short orders, wanted $SHORT_SCREEN_COUNT")
  command cp -f "$work"/short-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of short orders was kept")
}
