# shellcheck shell=bash

STOCK_SCREEN_COUNT=116

stock_screens_setup() {
  local red blue green untouched blue_item
  as_owner
  reset_limits
  sold_product "$owner" "$demo" 'Synthetic rain jacket' Color '["Red","Blue","Green"]'
  read -r red blue green <<<"$VARIANT_IDS"
  rest POST /inventory/batch \
    "{\"inventories\":[{\"variantId\":\"$red\",\"quantity\":0,\"price\":1800},{\"variantId\":\"$blue\",\"quantity\":3,\"price\":1800,\"lowQuantity\":5},{\"variantId\":\"$green\",\"quantity\":30}]}" \
    "$owner" "$demo" "$(new_key)"
  expect_status "count the jackets" 200
  blue_item=$(js "b.items.find((i)=>i.variantId==='$blue').id" "$work/b")
  rest POST "/inventory/adjust/$(js "b.items.find((i)=>i.variantId==='$green').id" "$work/b")" \
    '{"delta":-2,"reason":"damaged","note":"Torn sleeve"}' "$owner" "$demo" "$(new_key)"
  expect_status "two damaged jackets" 200
  rest POST "/inventory/adjust/$blue_item" '{"delta":1,"reason":"received","isAlreadyPaid":true}' "$owner" "$demo" "$(new_key)"
  expect_status "a jacket already paid for" 200
  untouched=$(store_field "$second_owner" second2 channelToken)
  remember CHANNEL_SECOND_2 "$untouched"
  printf '{"owner":"%s","member":"%s","otherOwner":"%s","demo":"%s","untouched":"%s","product":"Synthetic rain jacket","variants":{"red":"%s","blue":"%s","green":"%s"}}' \
    "$OWNER" "$CLERK" "$SECOND_OWNER" "$demo" "$untouched" "$red" "$blue" "$green" >"$work/stock-pages.json"
}

stock_screens() {
  local group=$1 tag
  mkdir -p "$work/stock-shots"
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-stock-screens.mjs \
      "$api/dashboard" "$work/stock-shots" "$work/stock-pages.json" "$tag" "$group" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("stock page screens $group $tag failed")
  done
}

stock_screens_evidence() {
  local shots
  stock_screens_setup
  stock_screens owner
  as_member inventory.stock.view
  stock_screens view-only
  as_member
  stock_screens no-key
  shots=$(command ls "$work/stock-shots" | command wc -l)
  ((shots == STOCK_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots of the stock pages, wanted $STOCK_SCREEN_COUNT")
  command cp -f "$work"/stock-shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot of the stock pages was kept")
}
