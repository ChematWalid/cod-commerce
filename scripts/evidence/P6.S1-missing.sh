# shellcheck shell=bash

MISSING_SCREEN_COUNT=40
MISSING_FOR_DAYS=12
MISSING_COURIER='Ends courier'
MISSING_DEPOT='Oran depot'
MISSING_KEYS='inventory.missing.view inventory.missing.settle'
WORKER_WAIT_SECONDS=120
declare -A MISSING_UNITS=()

settle_missing_path() { printf '/inventory/missing/%s/settle' "${MISSING_UNITS[$1]}"; }
settle_missing_body() { printf '{"from":"%s","outcome":"%s","quantity":%s,"seen":%s}' "$@"; }

wait_goods_out() {
  local deadline=$((SECONDS + WORKER_WAIT_SECONDS))
  until [[ "$(sql_one "SELECT count(*) FROM goods_out WHERE \"codOrderId\" = ${IDS[$1]}")" == 1 ]]; do
    ((SECONDS < deadline)) || fail "the goods of $1 did not leave the shelf"
    sleep 2
  done
}

wait_open_return() {
  local deadline=$((SECONDS + WORKER_WAIT_SECONDS))
  while true; do
    RETURN_ID=$(sql_one "SELECT id FROM return_record WHERE \"codOrderId\" = ${IDS[$1]} AND state = 'open'")
    [[ -n "$RETURN_ID" ]] && break
    ((SECONDS < deadline)) || fail "no return opened for $1"
    sleep 2
  done
}

process_with_missing() {
  local key=$1 arrived=$2
  wait_open_return "$key"
  rest POST "/orders/returns/process/$RETURN_ID" \
    "{\"products\":[{\"variantId\":\"${VARIANTS[$key]}\",\"totalQuantity\":$arrived,\"damageQuantity\":0}]}" "$owner" "$demo"
  expect_status "process the return of $key" 200
  MISSING_UNITS[$key]=$(sql_one "SELECT id FROM goods_back WHERE \"returnId\" = $RETURN_ID")
  remember_id "MISSING_${key^^}" "${MISSING_UNITS[$key]}"
}

parcel_comes_back() {
  rest POST "/orders/return/${IDS[$1]}" - "$owner" "$demo"
  expect_status "bring back $1" 201
  process_with_missing "$1" "$2"
}

buyer_keeps_a_unit() {
  local item
  rest POST "/orders/deliver/${IDS[$1]}" - "$owner" "$demo"
  expect_status "deliver $1" 201
  rest GET "/orders/${IDS[$1]}/returnable" - "$owner" "$demo"
  expect_status "what $1 can return" 200
  item=$(js 'b.items[0].itemId' "$work/b")
  rest POST "/orders/${IDS[$1]}/returns" "{\"items\":[{\"itemId\":\"$item\",\"quantity\":$2}]}" "$owner" "$demo"
  expect_status "open the return of $1" 201
  process_with_missing "$1" "$(($2 - 1))"
}

missing_setup() {
  local key done
  as_owner
  reset_limits
  rest GET /delivery/carriers - "$owner" "$demo"
  expect_status "read the carrier accounts" 200
  missing_account=$(js "b.find((account)=>account.name==='$MISSING_COURIER').id" "$work/b")
  ORDER_UNITS=5 ends_order screens 'Hakim Belaid' 'Synthetic robe'
  ORDER_UNITS=3 ends_order settled 'Hakim Cherif' 'Synthetic belt'
  ORDER_UNITS=2 ends_order kept 'Hakim Haddad' 'Synthetic gloves'
  ends_dispatch "$missing_account" screens settled kept
  for key in screens settled kept; do wait_goods_out "$key"; done
  parcel_comes_back screens 0
  parcel_comes_back settled 0
  buyer_keeps_a_unit kept 2
  done=$(sql_one "UPDATE goods_back SET \"missingSince\" = date_trunc('milliseconds', now()) - interval '$MISSING_FOR_DAYS days' WHERE id = ${MISSING_UNITS[screens]}")
  [[ "$done" == 'UPDATE 1' ]] || fail "make the units missing for $MISSING_FOR_DAYS days: $done"
}

as_missing_member() {
  INVENTORY_KEYS="$MISSING_KEYS $INVENTORY_KEYS" as_member "$@"
}

missing_list_api() {
  local f="$out/api/missing-list.md" first last
  as_owner
  reset_limits
  begin "$f" "GET /inventory/missing" "The units a return recorded missing, longest missing first, with the units of every delivery company. Needs \`inventory.missing.view\`; values also \`inventory.buy-prices\`; the order is named only to a member who may see it."
  step "$f" "What is missing" GET '/inventory/missing' - 200 \
    "b.items.length===3&&b.items[0].id==='${MISSING_UNITS[screens]}'&&b.items[0].units===5&&b.items[0].value==='4500'&&b.items[0].order.id==='${IDS[screens]}'&&b.totals.length===2"
  first=$(js 'b.pageInfo.startCursor' "$work/b") last=$(js 'b.pageInfo.endCursor' "$work/b")
  step "$f" "Of one delivery company: the totals stay whole" GET "/inventory/missing?carrierAccountId=$missing_account" - 200 \
    "b.items.length===2&&b.items.every((i)=>i.carrierAccount.id==='$missing_account')&&b.totals.length===2"
  step "$f" "Units no parcel brought: the buyer returned them, and one was not there" GET \
    '/inventory/missing?carrierAccountId=none' - 200 'b.items.length===1&&b.items[0].carrierAccount===null&&b.items[0].units===1'
  step "$f" "After the first row" GET "/inventory/missing?after=$first" - 200 'b.items.length===2&&b.pageInfo.hasPreviousPage'
  step "$f" "Before the last row" GET "/inventory/missing?before=$last" - 200 'b.items.length===2&&b.pageInfo.hasNextPage'
  step "$f" "Both at once: 422" GET "/inventory/missing?after=$first&before=$last" - 422 'b.code==="inventory.invalid-input"'
  step "$f" "A store of another business: 403" GET "/inventory/missing?storeIds=$second_store" - 403 \
    'b.code==="inventory.store-stock-forbidden"'
  as_other_business
  step "$f" "Another business sees its own only" GET /inventory/missing - 200 'b.items.length===0&&b.totals.length===0'
}

settle_missing_api() {
  local f="$out/api/missing-settle.md" path key
  path=$(settle_missing_path settled)
  as_owner
  reset_limits
  begin "$f" "POST /inventory/missing/:id/settle" "Says what happened to missing units: back in stock, damaged or written off. Needs \`inventory.missing.settle\` and \`inventory.missing.view\`. \`seen\` is the open count the member saw."
  key=$(new_key)
  step "$f" "One of three was found" POST "$path" "$(settle_missing_body missing restock 1 3)" 200 \
    'b.missing===2&&b.writtenOff===0' "$key"
  step "$f" "The same request again: settled once" POST "$path" "$(settle_missing_body missing restock 1 3)" 200 \
    'b.missing===2&&b.writtenOff===0' "$key"
  step "$f" "A member who still sees three: 409" POST "$path" "$(settle_missing_body missing restock 1 3)" 409 \
    'b.code==="inventory.missing-changed"' "$(new_key)"
  step "$f" "More than are open: 422" POST "$path" "$(settle_missing_body missing restock 3 2)" 422 \
    'b.code==="inventory.invalid-input"' "$(new_key)"
  step "$f" "The other two are written off" POST "$path" "$(settle_missing_body missing written-off 2 2)" 200 \
    'b.missing===0&&b.writtenOff===2' "$(new_key)"
  step "$f" "One of them turns up, damaged" POST "$path" "$(settle_missing_body written-off damaged 1 2)" 200 \
    'b.missing===0&&b.writtenOff===1' "$(new_key)"
  step "$f" "The movements of the product" GET "/inventory/history?variantId=${VARIANTS[settled]}" - 200 \
    '["missing_found","missing_written_off","missing_damaged"].every((reason)=>b.items.some((e)=>e.reason===reason))'
  as_other_business
  step "$f" "Another business: 404" POST "$path" "$(settle_missing_body written-off restock 1 1)" 404 \
    'b.code==="inventory.missing-not-found"' "$(new_key)"
}

missing_by_a_member() {
  local hidden='!/"(value|unitsWithoutPrice)":/.test(JSON.stringify(b))'
  as_missing_member inventory.missing.view
  step "$out/api/missing-list.md" "A member without inventory.buy-prices: no value" GET /inventory/missing - 200 "$hidden"
  step "$out/api/missing-settle.md" "A member who may only see them: 403" POST "$(settle_missing_path settled)" \
    "$(settle_missing_body written-off restock 1 1)" 403 '' "$(new_key)"
  as_missing_member inventory.stock.view
  step "$out/api/missing-list.md" "A member who may see stock, without inventory.missing.view: 403" GET /inventory/missing - 403
}

missing_second_location() {
  as_owner
  reset_limits
  rest POST /inventory/locations \
    "{\"name\":\"$MISSING_DEPOT\",\"kind\":\"warehouse\",\"wilayaCode\":\"31\",\"address\":null,\"shipsFromHere\":true}" \
    "$owner" "$demo" "$(new_key)"
  expect_status "add a second location" 201
}

missing_screens() {
  local group=$1 tag
  mkdir -p "$work/missing-shots"
  printf '{"owner":"%s","member":"%s","otherOwner":"%s","demo":"%s","courier":"%s","depot":"%s","units":"%s","screens":"%s","settled":"%s"}' \
    "$OWNER" "$CLERK" "$SECOND_OWNER" "$demo" "$MISSING_COURIER" "$MISSING_DEPOT" "${MISSING_UNITS[screens]}" "${NUMBERS[screens]}" \
    "${NUMBERS[settled]}" >"$work/missing.json"
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-missing-screens.mjs \
      "$api/dashboard" "$work/missing-shots" "$work/missing.json" "$tag" "$group" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("missing units screens $group $tag failed")
  done
}

missing_evidence() {
  local shots
  missing_setup
  missing_list_api
  settle_missing_api
  missing_by_a_member
  missing_second_location
  missing_screens owner
  as_missing_member inventory.missing.view orders.view orders.view-all
  missing_screens view-only
  as_missing_member
  missing_screens no-key
  shots=$(command ls "$work/missing-shots" | command wc -l)
  ((shots == MISSING_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of missing units, wanted $MISSING_SCREEN_COUNT")
  command cp -f "$work"/missing-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of missing units was kept")
}
