# shellcheck shell=bash

stock_post() {
  rest POST "$2" "$3" "$owner" "$demo" "$(new_key)"
  expect_status "$1" "$4"
}
answered_id() { js "$1" "$work/b"; }

prices_setup() {
  local item box
  as_owner
  new_product 'Synthetic belt' '' 1800
  stock_post 'count the belt' /inventory/batch "$(vars "{inventories:[{variantId:'$VARIANT_ID',quantity:9}]}")" 200
  item=$(answered_id 'b.items[0].id')
  stock_post 'three belts stolen' "/inventory/adjust/$item" '{"delta":-3,"reason":"theft_or_loss"}' 200
  stock_post 'a box without a price' /inventory/packages '{"name":"Synthetic small box","quantity":20}' 201
  box=$(answered_id 'b.id')
  stock_post 'four boxes damaged' "/inventory/packages/adjust/$box" '{"delta":-4,"reason":"damaged"}' 204
  vars "{owner:'$OWNER',channelToken:'$demo',otherOwner:'$SECOND_OWNER',otherChannelToken:'$second',member:'$TEAM_EDITOR',
    today:'$(today_here)'}" >"$work/prices-facts.json"
}
