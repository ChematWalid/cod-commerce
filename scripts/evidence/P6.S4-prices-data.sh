# shellcheck shell=bash
# shellcheck source=P6.S1-missing.sh
. scripts/evidence/P6.S1-missing.sh

stock_post() {
  rest POST "$2" "$3" "$owner" "$demo" "$(new_key)"
  expect_status "$1" "$4"
}
answered_id() { js "$1" "$work/b"; }

prices_setup() {
  local item
  as_owner
  new_product 'Synthetic belt' '' 1800
  BELT=$VARIANT_ID
  stock_post 'count the belt' /inventory/batch "$(vars "{inventories:[{variantId:'$VARIANT_ID',quantity:9}]}")" 200
  item=$(answered_id 'b.items[0].id')
  stock_post 'three belts stolen' "/inventory/adjust/$item" '{"delta":-3,"reason":"theft_or_loss"}' 200
  stock_post 'a box without a price' /inventory/packages '{"name":"Synthetic small box","quantity":20}' 201
  BOX=$(answered_id 'b.id')
  stock_post 'four boxes damaged' "/inventory/packages/adjust/$BOX" '{"delta":-4,"reason":"damaged"}' 204
  process_with_missing sent_back 0
  vars "{owner:'$OWNER',channelToken:'$demo',otherOwner:'$SECOND_OWNER',otherChannelToken:'$second',member:'$TEAM_EDITOR',
    today:'$(today_here)'}" >"$work/prices-facts.json"
  vars "{owner:'$OWNER',channelToken:'$en'}" >"$work/archived-facts.json"
}

archive_demo_store() { run_sql "UPDATE store SET status = 'archived' WHERE id = $demo_store"; }
reopen_demo_store() { run_sql "UPDATE store SET status = 'active' WHERE id = $demo_store"; }

shelf_prices_api() {
  local list="$out/api/missing-prices-shelf-packaging.md" fill="$out/api/fill-prices-shelf-packaging.md"
  as_owner
  begin "$list" "GET /inventory/order-costs/missing, shelf and packaging" "What was lost on the shelf and the packaging without a buy price, beside the past orders; with days, only what the profit of those days counts as free. Needs \`inventory.buy-prices\`."
  step "$list" "Three stolen belts and four damaged boxes" GET "/inventory/order-costs/missing?from=$(today_here)&to=$(today_here)" - 200 \
    "b.items.some((i)=>i.variantId==='$BELT'&&i.orders===0&&i.lostUnits===3)&&b.packagings.some((i)=>i.packagingId==='$BOX'&&i.lostUnits===4)"
  begin "$fill" "POST /inventory/order-costs/fill, shelf and packaging" "Sets the price of what was lost without one. Needs \`inventory.buy-prices.edit\` and \`inventory.buy-prices\`."
  step "$fill" "The belts get their price: 204" POST /inventory/order-costs/fill "{\"variantId\":\"$BELT\",\"unitCost\":900,\"seen\":1}" 204 '' "$(new_key)"
  step "$fill" "The boxes get theirs: 204" POST /inventory/order-costs/fill "{\"packagingId\":\"$BOX\",\"unitCost\":40,\"seen\":1}" 204 '' "$(new_key)"
}
