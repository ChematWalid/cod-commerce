# shellcheck shell=bash
# shellcheck source=lib/p4-rest.sh
. scripts/evidence/lib/p4-rest.sh

CLERK=orders@demo.example.test
STOCK_TOTAL_MAX=2147483647
INVENTORY_KEYS='inventory.stock.add inventory.stock.view inventory.stock.export inventory.stock.import inventory.stock.adjust inventory.stock.stop-counting
  inventory.low-stock.edit inventory.buy-prices inventory.buy-prices.edit'
HIDDEN='["id","variantId"]'

new_key() { command cat /proc/sys/kernel/random/uuid; }

as_owner() { ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo; }
as_other_business() { ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second; }

as_member() {
  local role input
  reset_limits
  gql 'query { businessRoles { id name } }' '{}' "$owner" "$demo"; expect_ok roles
  role=$(js "b.data.businessRoles.find((r)=>r.name==='Demo orders clerk').id" "$work/b")
  input=$(ALL="$INVENTORY_KEYS" HELD="$*" node -e '
const words = (text) => text.split(/\s+/).filter(Boolean);
const grants = words(process.env.HELD);
console.log(JSON.stringify({ grants, revokes: words(process.env.ALL).filter((key) => !grants.includes(key)) }));')
  gql 'mutation ($id: String!, $input: UpdateBusinessRoleInput!) { updateBusinessRole(id: $id, input: $input) { id } }' \
    "$(vars "{id:'$role',input:$input}")" "$owner" "$demo"
  expect_ok "clerk role"
  login "$CLERK"
  ACTOR_SESSION=$LAST_TOKEN ACTOR_CHANNEL=$demo
}

new_product() {
  rest POST /catalog/products "{\"title\":\"$1\",\"status\":\"active\",\"price\":${3:-2500}${2:+,\"type\":\"$2\"}}" "$owner" "$demo"
  expect_status "product $1" 201
  PRODUCT_ID=$(js 'b.product.id' "$work/b") VARIANT_ID=$(js 'b.product.variants[0].id' "$work/b")
}

make_pack() {
  local parts=$1
  new_product 'Synthetic pack' pack 0
  rest PUT "/catalog/packs/$PRODUCT_ID" "{\"packPricingMode\":\"components_sum\",\"packVariantMode\":\"per_component\",\"packWeightMode\":\"components_sum\",\"components\":$parts}" "$owner" "$demo"
  expect_status "pack" 200
}

count_item() {
  rest POST /inventory/batch "{\"inventories\":[{\"variantId\":\"$1\",\"quantity\":5,\"price\":900,\"lowQuantity\":2}]}" \
    "$owner" "$demo" "$(new_key)"
  expect_status "count $1" 200
  ITEM_ID=$(js 'b.items[0].id' "$work/b")
}

fill_shelf() {
  local done
  done=$(psql_value "UPDATE stock_level SET \"stockOnHand\" = $STOCK_TOTAL_MAX WHERE \"productVariantId\" = $1" | command tr -d '\r')
  [[ "$done" == 'UPDATE 1' ]] || fail "fill the shelf of variant $1: $done"
}

seed_stock() {
  local shirt_product cap_product
  as_owner
  reset_limits
  new_product 'Synthetic shirt'; shirt=$VARIANT_ID shirt_product=$PRODUCT_ID
  new_product 'Synthetic cap'; cap=$VARIANT_ID cap_product=$PRODUCT_ID
  new_product 'Synthetic scarf'; scarf=$VARIANT_ID
  new_product 'Synthetic owned goods'; owned=$VARIANT_ID
  new_product 'Synthetic full shelf'; full=$VARIANT_ID
  make_pack "[{\"productId\":\"$shirt_product\",\"quantity\":1},{\"productId\":\"$cap_product\",\"quantity\":1}]"
  pack=$VARIANT_ID
  count_item "$full"; full_item=$ITEM_ID
  fill_shelf "$full"
}

repeats() {
  local file=$1 path=$2 body=$3 other=$4 key=$5 units=$6
  step "$file" "The same Idempotency-Key and body again: counted once" POST "$path" "$body" 200 "$units" "$key"
  step "$file" "The same key with another body: 422" POST "$path" "$other" 422 \
    'b.code==="inventory.idempotency-key-reused"' "$key"
}

batch_api() {
  local f="$out/api/batch.md" body key
  as_owner
  reset_limits
  begin "$f" "POST /inventory/batch" "Starts counting variants, or receives more of a counted one. Needs \`inventory.stock.add\`; a price also \`inventory.buy-prices.edit\`, a low level also \`inventory.low-stock.edit\`."
  body="{\"inventories\":[{\"variantId\":\"$shirt\",\"quantity\":5,\"price\":900,\"lowQuantity\":2},{\"variantId\":\"$cap\",\"quantity\":0}]}"
  key=$(new_key)
  step "$f" "Start counting two variants" POST /inventory/batch "$body" 200 \
    'b.items.length===2&&b.items[0].onHand===5&&b.items[0].price===900&&b.items[1].onHand===0' "$key"
  shirt_item=$(js 'b.items[0].id' "$work/b")
  repeats "$f" /inventory/batch "$body" "{\"inventories\":[{\"variantId\":\"$shirt\",\"quantity\":6}]}" "$key" \
    'b.items.length===2&&b.items[0].onHand===5'
  step "$f" "A pack has no stock of its own: 422, the products in it are named" POST /inventory/batch \
    "{\"inventories\":[{\"variantId\":\"$pack\",\"quantity\":1}]}" 422 \
    'b.code==="inventory.pack-not-counted"&&b.products.length===2' "$(new_key)"
  step "$f" "Goods already paid for: the price is kept, no wallet pays" POST /inventory/batch \
    "{\"inventories\":[{\"variantId\":\"$owned\",\"quantity\":4,\"price\":700}],\"isAlreadyPaid\":true}" 200 \
    'b.items[0].onHand===4&&b.items[0].price===700' "$(new_key)"
  owned_item=$(js 'b.items[0].id' "$work/b")
  as_other_business
  step "$f" "Another business names the variant: 404" POST /inventory/batch \
    "{\"inventories\":[{\"variantId\":\"$shirt\",\"quantity\":1}]}" 404 'b.code==="inventory.item-not-found"' "$(new_key)"
}

add_api() {
  local f="$out/api/add.md" path="/inventory/add/$shirt_item" key
  as_owner
  reset_limits
  begin "$f" "POST /inventory/add/:id" "Receives more units of a counted item. Needs \`inventory.stock.add\`."
  key=$(new_key)
  step "$f" "Receive 3" POST "$path" '{"quantity":3}' 200 'b.onHand===8&&b.price===900' "$key"
  repeats "$f" "$path" '{"quantity":3}' '{"quantity":4}' "$key" 'b.onHand===8'
  step "$f" "Receive 2 that were already paid for, at the saved price" POST "/inventory/add/$owned_item" '{"quantity":2,"isAlreadyPaid":true}' 200 \
    'b.onHand===6&&b.price===700' "$(new_key)"
  step "$f" "More units than can be counted: 422" POST "/inventory/add/$full_item" '{"quantity":1}' 422 \
    'b.code==="inventory.total-too-large"' "$(new_key)"
  as_other_business
  step "$f" "Another business names the item: 404" POST "$path" '{"quantity":1}' 404 \
    'b.code==="inventory.item-not-found"' "$(new_key)"
}

adjust_api() {
  local f="$out/api/adjust.md" path="/inventory/adjust/$shirt_item" body='{"delta":-2,"reason":"correction"}' key
  as_owner
  reset_limits
  begin "$f" "POST /inventory/adjust/:id" "Corrects a count, with a reason. Needs \`inventory.stock.adjust\`."
  key=$(new_key)
  step "$f" "Take 2 off the shelf" POST "$path" "$body" 200 'b.onHand===6' "$key"
  repeats "$f" "$path" "$body" '{"delta":-1,"reason":"correction"}' "$key" 'b.onHand===6'
  step "$f" "Receive 1 that was already paid for" POST "/inventory/adjust/$owned_item" \
    '{"delta":1,"reason":"received","isAlreadyPaid":true}' 200 'b.onHand===7' "$(new_key)"
  step "$f" "Already paid for, without receiving anything: 422" POST "/inventory/adjust/$owned_item" \
    '{"delta":1,"reason":"correction","isAlreadyPaid":true}' 422 'b.code==="inventory.already-paid-not-received"' "$(new_key)"
  step "$f" "More units than can be counted: 422" POST "/inventory/adjust/$full_item" '{"delta":1,"reason":"correction"}' \
    422 'b.code==="inventory.total-too-large"' "$(new_key)"
  as_other_business
  step "$f" "Another business names the item: 404" POST "$path" "$body" 404 \
    'b.code==="inventory.item-not-found"' "$(new_key)"
}

edit_api() {
  local f="$out/api/edit.md" path="/inventory/$shirt_item" body='{"price":1100,"lowQuantity":4}'
  as_owner
  reset_limits
  begin "$f" "PATCH /inventory/:id" "Changes the buy price (\`inventory.buy-prices.edit\`) or the low level (\`inventory.low-stock.edit\`). No Idempotency-Key: the same body again changes nothing."
  step "$f" "Set the price and the low level" PATCH "$path" "$body" 200 'b.price===1100&&b.lowQuantity===4&&b.onHand===6'
  step "$f" "Nothing to change: 422" PATCH "$path" '{}' 422 'b.code==="inventory.invalid-input"'
  as_other_business
  step "$f" "Another business names the item: 404" PATCH "$path" '{"lowQuantity":1}' 404 \
    'b.code==="inventory.item-not-found"'
}

refused_without_keys() {
  local one="{\"inventories\":[{\"variantId\":\"$shirt\",\"quantity\":1}]}" title
  title='A member who may see stock and buy prices, and change nothing: 403'
  as_member inventory.stock.view inventory.buy-prices
  step "$out/api/batch.md" "$title" POST /inventory/batch "$one" 403 '' "$(new_key)"
  step "$out/api/add.md" "$title" POST "/inventory/add/$shirt_item" '{"quantity":1}' 403 '' "$(new_key)"
  step "$out/api/adjust.md" "$title" POST "/inventory/adjust/$shirt_item" '{"delta":1,"reason":"correction"}' 403 '' "$(new_key)"
  step "$out/api/edit.md" "$title" PATCH "/inventory/$shirt_item" '{"lowQuantity":1}' 403
  step "$out/api/stop.md" "$title" POST "/inventory/untrack/$shirt_item" - 403
}

hidden_values() {
  local title='A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels'
  local shown="JSON.stringify(Object.keys(b.items[0]).sort())==='$HIDDEN'" item="JSON.stringify(Object.keys(b).sort())==='$HIDDEN'"
  as_member inventory.stock.add inventory.stock.adjust inventory.low-stock.edit
  step "$out/api/batch.md" "$title" POST /inventory/batch "{\"inventories\":[{\"variantId\":\"$shirt\",\"quantity\":1}]}" \
    200 "$shown" "$(new_key)"
  step "$out/api/add.md" "$title" POST "/inventory/add/$shirt_item" '{"quantity":1}' 200 "$item" "$(new_key)"
  step "$out/api/adjust.md" "$title" POST "/inventory/adjust/$shirt_item" '{"delta":-1,"reason":"correction"}' \
    200 "$item" "$(new_key)"
  step "$out/api/edit.md" "$title" PATCH "/inventory/$shirt_item" '{"lowQuantity":3}' 200 "$item"
  step "$out/api/edit.md" "The same member sets a price, without inventory.buy-prices.edit: 403" PATCH \
    "/inventory/$shirt_item" '{"price":1}' 403
}

stop_api() {
  local f="$out/api/stop.md" item path
  as_owner
  reset_limits
  count_item "$scarf"; item=$ITEM_ID path="/inventory/untrack/$ITEM_ID"
  as_other_business
  step "$f" "Another business names the item: 404" POST "$path" - 404 'b.code==="inventory.item-not-found"'
  as_owner
  step "$f" "Stop counting: 204" POST "$path" - 204
  step "$f" "Stop it again, when it is not counted any more: 404" POST "$path" - 404 \
    'b.code==="inventory.item-not-found"'
}

inventory_api() {
  seed_stock
  begin "$out/api/stop.md" "POST /inventory/untrack/:id" "Stops counting an item. Needs \`inventory.stock.stop-counting\`. No body and no Idempotency-Key."
  batch_api
  add_api
  adjust_api
  edit_api
  refused_without_keys
  hidden_values
  stop_api
}
