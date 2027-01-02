# shellcheck shell=bash

BOX_NAME='Synthetic carton box'
GIFT_NAME='علبة هدايا صغيرة'
PAPER_NAME='Synthetic paper bag'
SCARF='Synthetic wool scarf'
INVENTORY_KEYS="$INVENTORY_KEYS inventory.packaging.view inventory.packaging.edit inventory.packaging.adjust"

begin_packaging_transcripts() {
  local a="$out/api"
  begin "$a/packaging-list.md" "GET /inventory/packages" "The store's packaging and where its pieces are. Needs \`inventory.packaging.view\`; the price also needs \`inventory.buy-prices\`."
  begin "$a/packaging-create.md" "POST /inventory/packages" "Adds a packaging. Needs \`inventory.packaging.edit\`; a first count also needs \`inventory.packaging.adjust\`, a price \`inventory.buy-prices.edit\`."
  begin "$a/packaging-update.md" "PATCH /inventory/packages/:id" "Changes, links, archives or restores a packaging. Needs \`inventory.packaging.edit\`."
  begin "$a/packaging-adjust.md" "POST /inventory/packages/adjust/:id" "Corrects the count of a packaging. Needs \`inventory.packaging.adjust\`."
  begin "$a/packaging-history.md" "GET /inventory/history, with packaging" "Packaging movements stand beside those of the goods for a member with \`inventory.packaging.view\`."
}

add_packaging() {
  step "$out/api/packaging-create.md" "Add $1" POST /inventory/packages "$2" 201 'typeof b.id==="string"' "$3"
  expect_status "add $1" 201
  PACKAGING_ID=$(js 'b.id' "$work/b")
}

create_packaging_api() {
  local f="$out/api/packaging-create.md" key body
  key=$(new_key)
  body=$(vars "{name:'$BOX_NAME',price:60,lowQuantity:5,quantity:50,productIds:['$bag_product']}")
  add_packaging "$BOX_NAME" "$body" "$key"; box=$PACKAGING_ID
  step "$f" "The same key again: the same packaging" POST /inventory/packages "$body" 201 "b.id==='$box'" "$key"
  add_packaging "$GIFT_NAME" "$(vars "{name:'$GIFT_NAME',lowQuantity:10,quantity:3}")" "$(new_key)"
  add_packaging "$PAPER_NAME" "$(vars "{name:'$PAPER_NAME',price:15,quantity:40,productIds:['$bag_product']}")" "$(new_key)"
  paper=$PACKAGING_ID
  step "$f" "Without a name: 422" POST /inventory/packages '{"name":" "}' 422 'b.code==="inventory.invalid-input"' "$(new_key)"
  as_member inventory.packaging.view inventory.packaging.edit
  step "$f" "A first count without inventory.packaging.adjust: 403" POST /inventory/packages '{"name":"Refused","quantity":1}' 403 '' "$(new_key)"
  step "$f" "A price without inventory.buy-prices.edit: 403" POST /inventory/packages '{"name":"Refused","price":5}' 403 '' "$(new_key)"
  location_refusals "$f" POST /inventory/packages "$body" 404
}

update_packaging_api() {
  local f="$out/api/packaging-update.md"
  step "$f" "Link a second product" PATCH "/inventory/packages/$box" "$(vars "{productIds:['$bag_product','$scarf_product']}")" 204
  step "$f" "Unlink it" PATCH "/inventory/packages/$box" "$(vars "{productIds:['$bag_product']}")" 204
  step "$f" "Archive: new parcels no longer use it" PATCH "/inventory/packages/$paper" '{"isArchived":true}' 204
  step "$f" "Restore" PATCH "/inventory/packages/$paper" '{"isArchived":false}' 204
  step "$f" "Archive it again" PATCH "/inventory/packages/$paper" '{"isArchived":true}' 204
  step "$f" "Nothing to change: 422" PATCH "/inventory/packages/$box" '{}' 422 'b.code==="inventory.invalid-input"'
  location_refusals "$f" PATCH "/inventory/packages/$box" '{"lowQuantity":4}' 404
}

adjust_packaging_api() {
  local f="$out/api/packaging-adjust.md" route="/inventory/packages/adjust/$box"
  step "$f" "Two damaged" POST "$route" '{"delta":-2,"reason":"damaged"}' 204 '' "$(new_key)"
  step "$f" "More than there are: 409" POST "$route" '{"delta":-9999,"reason":"theft_or_loss"}' 409 \
    'b.code==="inventory.not-enough-on-shelf"' "$(new_key)"
  location_refusals "$f" POST "$route" '{"delta":1,"reason":"correction"}' 404
}

seed_packaging() {
  bag_product=$PRODUCT_ID
  sold_product "$owner" "$demo" "$SCARF"
  scarf_product=$PRODUCT_ID
  begin_packaging_transcripts
  create_packaging_api
  update_packaging_api
  adjust_packaging_api
}

packaging_counts() {
  printf '(({available,transit,delivered,damaged})=>[available,transit,delivered,damaged].join()==="%s")(b.packages.find((p)=>p.id==="%s"))' "$1" "$box"
}

follow_packaging() {
  reset_limits
  parcel_order kept 'Amel Zerrouki' '2 Chemin Cheikh Bachir'
  send_from kept "$main"
  rest POST "/orders/deliver/${IDS[kept]}" - "$owner" "$demo"
  expect_status "deliver the kept parcel" 201
  wait_for_answer "one box on its way, one with a buyer, one back" /inventory/packages "$(packaging_counts 46,1,1,2)"
}

packaging_reads_api() {
  local f="$out/api/packaging-list.md" h="$out/api/packaging-history.md" sent='/inventory/history?reasons=order_dispatched'
  step "$f" "Three sent, of which one came back, one is on its way and one is with its buyer; two damaged by hand" \
    GET /inventory/packages - 200 "$(packaging_counts 46,1,1,2)"
  step "$h" "The box beside the bag it left with" GET "$sent" - 200 "JSON.stringify(b).includes('$BOX_NAME')"
  as_member inventory.packaging.view
  step "$f" "Without inventory.buy-prices: no price" GET /inventory/packages - 200 \
    'b.packages.length===3&&b.packages.every((p)=>!("price" in p))'
  as_member inventory.stock.view
  step "$f" "A member without the key: 403" GET /inventory/packages - 403
  step "$h" "Without inventory.packaging.view: the goods only" GET "$sent" - 200 \
    "b.items.length>0&&!JSON.stringify(b).includes('$BOX_NAME')"
  as_other_business
  step "$f" "Another business sees none of it" GET /inventory/packages - 200 'b.packages.length===0'
  as_owner
}
