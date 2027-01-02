# shellcheck shell=bash

OPTION_SCREEN_COUNT=24
declare -A OPTION_PRODUCTS=() OPTION_VARIANTS=() OPTION_ITEMS=()

counted_option() {
  local key=$1 variant=$2 quantity=$3 price=$4
  rest POST /inventory/batch "{\"inventories\":[{\"variantId\":\"$variant\",\"quantity\":$quantity${price:+,\"price\":$price}}]}" \
    "$owner" "$demo" "$(new_key)"
  expect_status "count $key" 200
  OPTION_VARIANTS[$key]=$variant OPTION_ITEMS[$key]=$(js 'b.items[0].id' "$work/b")
  remember_id "ITEM_${key^^}" "${OPTION_ITEMS[$key]}"
}

made_size() { js "b.product.variants.find((made)=>made.optionValues[0]==='$1').id" "$work/made"; }

options_setup() {
  local done
  as_owner
  reset_limits
  new_product 'Synthetic polo'
  OPTION_PRODUCTS[polo]=$PRODUCT_ID
  counted_option polo "$VARIANT_ID" 40 900
  new_product 'Synthetic tunic'
  OPTION_PRODUCTS[tunic]=$PRODUCT_ID
  counted_option tunic "$VARIANT_ID" 40 900
  sold_product "$owner" "$demo" 'Synthetic gilet' Size '["S","M","L"]'
  command cp "$work/b" "$work/made"
  OPTION_PRODUCTS[gilet]=$PRODUCT_ID
  counted_option small "$(made_size S)" 40 900
  counted_option medium "$(made_size M)" 0 ''
  counted_option large "$(made_size L)" 10 1000
  sold_product "$owner" "$demo" 'Synthetic fleece' Size '["S","M"]'
  command cp "$work/b" "$work/made"
  counted_option gone "$(made_size S)" 7 900
  counted_option stays "$(made_size M)" 2 900
  done=$(sql_one "UPDATE product_variant SET \"deletedAt\" = now() WHERE id = ${OPTION_VARIANTS[gone]}")
  [[ "$done" == 'UPDATE 1' ]] || fail "remove the small fleece: $done"
}

option_becomes_api() {
  local f="$out/api/option-becomes.md" path sizes='[{"name":"Size","values":["S","M","L"]}]' variant=${OPTION_VARIANTS[polo]}
  path="/catalog/products/${OPTION_PRODUCTS[polo]}"
  as_owner
  reset_limits
  begin "$f" "PATCH /catalog/products/:id (becomes)" "A product whose options change while one has stock. Needs \`catalog.products.edit\`, as any change of a product; the numbers also \`inventory.stock.view\`. \`becomes\` names what an old option is now: it stays the same variant, with its stock, orders and parcels."
  step "$f" "40 in stock: refused, with what the old option can become" PATCH "$path" "{\"optionGroups\":$sizes}" 409 \
    'b.code==="catalog.option-has-stock"&&b.inTheWay[0].units[0].count===40&&b.newOptions.combinations.length===3&&b.newOptions.areCounted'
  step "$f" "Deleting the product: refused too" DELETE "$path" - 409 'b.code==="catalog.product-has-stock"'
  step "$f" "It is the S now" PATCH "$path" \
    "{\"optionGroups\":$sizes,\"becomes\":[{\"variantId\":\"$variant\",\"optionValues\":[\"S\"]}]}" 200 \
    "b.product.variants.length===3&&b.product.variants.find((v)=>v.id==='$variant').optionValues[0]==='S'"
  step "$f" "The stock: 40 at 900 under S, the others at 0" GET '/inventory?q=Synthetic%20polo' - 200 \
    "b.items[0].variants.length===3&&b.items[0].variants.every((v)=>v.onHand===(v.variantId==='$variant'?40:0))&&b.items[0].variants.find((v)=>v.variantId==='$variant').price===900"
  step "$f" "Nothing moved" GET "/inventory/history?variantId=$variant" - 200 'b.items.length===1'
  step "$f" "Two old options never become one" PATCH "/catalog/products/${OPTION_PRODUCTS[gilet]}" \
    "{\"optionGroups\":[{\"name\":\"Size\",\"values\":[\"One size\"]}],\"becomes\":[{\"variantId\":\"${OPTION_VARIANTS[small]}\",\"optionValues\":[\"One size\"]},{\"variantId\":\"${OPTION_VARIANTS[large]}\",\"optionValues\":[\"One size\"]}]}" \
    409 'b.code==="catalog.option-taken"'
  as_other_business
  step "$f" "Another business: 404" PATCH "$path" \
    "{\"optionGroups\":$sizes,\"becomes\":[{\"variantId\":\"$variant\",\"optionValues\":[\"S\"]}]}" 404 'b.code==="catalog.product-not-found"'
}

move_body() { printf '{"toVariantId":"%s","quantity":%s}' "${OPTION_VARIANTS[$1]}" "$2"; }

option_move_api() {
  local f="$out/api/option-move.md" path key
  path="/inventory/${OPTION_ITEMS[small]}/move-to-option"
  as_owner
  reset_limits
  begin "$f" "POST /inventory/:id/move-to-option" "Moves units to another option of the same product, at the same location. Needs \`inventory.stock.adjust\`; the prices in a refusal also \`inventory.buy-prices\`."
  key=$(new_key)
  step "$f" "15 of the 40 S are M" POST "$path" "$(move_body medium 15)" 204 '' "$key"
  step "$f" "The same request again: moved once" POST "$path" "$(move_body medium 15)" 204 '' "$key"
  step "$f" "S 25, M 15 at the same price: no loss and no purchase" GET '/inventory?q=Synthetic%20gilet' - 200 \
    "['${OPTION_VARIANTS[small]}','${OPTION_VARIANTS[medium]}'].every((id,at)=>{const v=b.items[0].variants.find((one)=>one.variantId===id);return v.onHand===[25,15][at]&&v.price===900})"
  step "$f" "Its movement names the other option" GET "/inventory/history?variantId=${OPTION_VARIANTS[medium]}&limit=1" - 200 \
    'b.items[0].reason==="moved_to_option"&&b.items[0].quantity===15&&b.items[0].otherOption.endsWith("S")'
  step "$f" "Two buy prices: refused" POST "$path" "$(move_body large 5)" 409 \
    'b.code==="inventory.option-prices-differ"&&b.prices.from===900&&b.prices.to===1000' "$(new_key)"
  step "$f" "An option of another product: 404" POST "$path" "$(move_body polo 1)" 404 '' "$(new_key)"
  as_other_business
  step "$f" "Another business: 404" POST "$path" "$(move_body medium 1)" 404 'b.code==="inventory.item-not-found"' "$(new_key)"
  as_member inventory.stock.view inventory.stock.adjust
  step "$f" "A member without inventory.buy-prices: no price in the refusal" POST "$path" "$(move_body large 5)" 409 \
    'b.code==="inventory.option-prices-differ"&&b.prices===undefined' "$(new_key)"
  as_member inventory.stock.view
  step "$f" "A member without inventory.stock.adjust: 403" POST "$path" "$(move_body medium 1)" 403 '' "$(new_key)"
}

option_screens() {
  local tag
  mkdir -p "$work/option-shots"
  printf '{"owner":"%s","demo":"%s","tunic":"%s","gilet":"%s"}' \
    "$OWNER" "$demo" "${OPTION_PRODUCTS[tunic]}" "${OPTION_PRODUCTS[gilet]}" >"$work/options.json"
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-options-screens.mjs \
      "$api/dashboard" "$work/option-shots" "$work/options.json" "$tag" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("options screens $tag failed")
  done
}

options_evidence() {
  local shots
  options_setup
  option_becomes_api
  option_move_api
  as_owner
  short_variant=${OPTION_VARIANTS[small]} short_order option_held 'Synthetic Fifth' +213555040006
  option_screens
  shots=$(command ls "$work/option-shots" | command wc -l)
  ((shots == OPTION_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of changed options, wanted $OPTION_SCREEN_COUNT")
  command cp -f "$work"/option-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of changed options was kept")
}
