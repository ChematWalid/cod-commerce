# shellcheck shell=bash

GONE_SCREEN_COUNT=16
GONE_COAT_PRICE=1500
GONE_GLOVES_PRICE=800

gone_order() {
  local body total
  body=$(vars "{storeId:'$demo_store',orderClient:{name:'$2',phone:'$3',wilayaCode:'16',communeOns:'1601',address:'1 Rue Didouche',deliveryType:'home'},orderItems:[{variantId:'$gone_coat',quantity:1},{variantId:'$gone_gloves',quantity:1}]}")
  rest POST /orders/quote "$body" "$owner" "$demo"
  expect_status "quote $1" 200
  total=$(js 'b.total' "$work/b")
  body=$(B="$body" T="$total" node -e 'console.log(JSON.stringify({...JSON.parse(process.env.B),expectedTotal:Number(process.env.T)}))')
  rest POST /orders "$body" "$owner" "$demo" "$(new_key)"
  expect_status "order $1" 201
  IDS[$1]=$(js 'b.id' "$work/b") NUMBERS[$1]=$(js 'b.orderNumber' "$work/b")
  gone_total=$total
  remember_id "ORDER_${1^^}" "${IDS[$1]}"
}

gone_setup() {
  as_owner
  reset_limits
  new_product 'Synthetic rain coat' '' "$GONE_COAT_PRICE"
  gone_coat=$VARIANT_ID gone_coat_product=$PRODUCT_ID
  new_product 'Synthetic gloves' '' "$GONE_GLOVES_PRICE"
  gone_gloves=$VARIANT_ID
  gone_order gone_api 'Synthetic Third' +213555040003
  gone_order gone_screen 'Synthetic Fourth' +213555040004
  rest POST "/catalog/products/$gone_coat_product/status" '{"status":"draft"}' "$owner" "$demo"
  expect_status "take the coat off sale" 200
}

gone_body() {
  rest GET "/orders/${IDS[gone_api]}/detail" - "$owner" "$demo"
  expect_status "detail of the order" 200
  LINES="[$1]" TOTAL="$2" PHONE="${3:-}" node -e '
const { buyer } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const { name, phone, wilayaCode, communeOns, address, deliveryType, note } = buyer;
const { LINES, TOTAL, PHONE } = process.env;
const client = { name, phone: PHONE || phone, wilayaCode, communeOns, address, deliveryType, note };
console.log(JSON.stringify({ lines: JSON.parse(LINES), client, expectedTotal: Number(TOTAL) }));' "$work/b"
}

gone_products_api() {
  local f="$out/api/edit-gone-product.md" path="/orders/${IDS[gone_api]}" body refused='b.code==="order-ops.edit-variant-unavailable"'
  local coat="{\"variantId\":\"$gone_coat\",\"quantity\":1}" gloves="{\"variantId\":\"$gone_gloves\",\"quantity\":1}"
  local after=$((gone_total - GONE_COAT_PRICE))
  begin "$f" "POST /orders/:id/edit-preview and /edit, a product no longer sold" "The coat of this order was taken off sale after it was placed. It stays at the price agreed, no more of it is added, and it can be taken out."
  as_owner
  body=$(gone_body "$coat,$gloves" "$gone_total" +213555040005)
  step "$f" "Another phone, the preview: same total, and no price of today to compare with" POST "$path/edit-preview" "$body" 200 \
    "b.before===null&&b.drift===null&&b.delta===0&&b.after.total===$gone_total"
  step "$f" "Saved: the coat is kept" POST "$path/edit" "$body" 200 "b.after.total===$gone_total"
  body=$(gone_body "{\"variantId\":\"$gone_coat\",\"quantity\":2},$gloves" "$gone_total")
  step "$f" "One more coat: 422" POST "$path/edit-preview" "$body" 422 "$refused"
  body=$(gone_body "$gloves" "$after")
  as_other_business
  step "$f" "Another business: 404" POST "$path/edit" "$body" 404 'b.code==="order-ops.order-not-found"'
  as_owner
  step "$f" "The coat is taken out" POST "$path/edit" "$body" 200 "b.delta===-$GONE_COAT_PRICE&&b.after.total===$after"
}

serve_wilaya() {
  local done
  done=$(psql_value "UPDATE delivery_fee_rate SET \"deliveryEnabled\" = $2 WHERE \"storeId\" = $demo_store AND \"provinceCode\" = '$1'" | command tr -d '\r')
  [[ "$done" == UPDATE\ [1-9]* ]] || fail "delivery to wilaya $1: $done"
}

edit_delivery_api() {
  local f="$out/api/edit-delivery.md" path="/orders/${IDS[gone_api]}" body gloves="{\"variantId\":\"$gone_gloves\",\"quantity\":1}"
  local total=$((gone_total - GONE_COAT_PRICE)) refused='b.code==="order-ops.delivery-unavailable"'
  begin "$f" "POST /orders/:id/edit-preview and /edit, a place without a delivery price" "The store stops delivering to Oran (31), then to Algiers (16), where this order goes. A new place is refused; the same place keeps the price agreed."
  as_owner
  serve_wilaya 31 false
  body=$(gone_body "$gloves" "$total" | node -e '
const body = JSON.parse(require("fs").readFileSync(0, "utf8"));
console.log(JSON.stringify({ ...body, client: { ...body.client, wilayaCode: "31", communeOns: "3101" } }));')
  step "$f" "Oran, the preview: 422" POST "$path/edit-preview" "$body" 422 "$refused"
  step "$f" "Oran, the edit: 422, nothing is written" POST "$path/edit" "$body" 422 "$refused"
  serve_wilaya 16 false
  body=$(gone_body "$gloves" "$total" +213555040007)
  step "$f" "Algiers switched off, another phone: the same total" POST "$path/edit" "$body" 200 \
    "b.delta===0&&b.after.total===$total&&b.after.shipping===$total-$GONE_GLOVES_PRICE"
  serve_wilaya 16 true
}

gone_products_screens() {
  local tag shots
  mkdir -p "$work/gone-shots"
  printf '{"channelToken":"%s","owner":"%s","order":"%s","coat":"Synthetic rain coat"}' \
    "$demo" "$OWNER" "${IDS[gone_screen]}" >"$work/gone.json"
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-gone-products-screens.mjs \
      "$api/dashboard" "$work/gone-shots" "$work/gone.json" "$tag" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("gone product screens $tag failed")
  done
  shots=$(command ls "$work/gone-shots" | command wc -l)
  ((shots == GONE_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of gone products, wanted $GONE_SCREEN_COUNT")
  command cp -f "$work"/gone-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of gone products was kept")
}

gone_products_evidence() {
  gone_setup
  gone_products_api
  edit_delivery_api
  gone_products_screens
  serve_wilaya 31 true
}
