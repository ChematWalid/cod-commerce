# shellcheck shell=bash

SOLD_SCREEN_COUNT=76
SOLD_PHONE=0
declare -A SOLD_STORE=()

sold_product() {
  local options=''
  [[ -z "${4:-}" ]] || options=",\"optionGroups\":[{\"name\":\"$4\",\"values\":$5}]"
  rest POST /catalog/products "{\"title\":\"$3\",\"status\":\"active\",\"price\":2500$options}" "$1" "$2"
  expect_status "product $3" 201
  PRODUCT_ID=$(js 'b.product.id' "$work/b") PRODUCT_SLUG=$(js 'b.product.slug' "$work/b")
  VARIANT_IDS=$(js 'b.product.variants.map((v)=>v.id).join(" ")' "$work/b")
}

sold_count() {
  local session=$1 channel=$2 lines=() pair
  shift 2
  for pair in "$@"; do lines+=("{\"variantId\":\"${pair%:*}\",\"quantity\":${pair#*:}}"); done
  rest POST /inventory/batch "{\"inventories\":[$(IFS=,; echo "${lines[*]}")]}" "$session" "$channel" "$(new_key)"
  expect_status "count $*" 200
}

sold_stop_orders() {
  rest PATCH "/catalog/products/$3" '{"settings":{"allowOutOfStockOrders":false}}' "$1" "$2"
  expect_status "stop orders of $3" 200
}

sold_staff_body() {
  local body total
  body=$(vars "{storeId:'$demo_store',orderClient:{name:'$2',phone:'$3',wilayaCode:'16',communeOns:'1601',address:'1 Rue Didouche',deliveryType:'home'},orderItems:[{variantId:'$1',quantity:1}]}")
  rest POST /orders/quote "$body" "$owner" "$demo"
  expect_status "staff quote for $2" 200
  total=$(js 'b.total' "$work/b")
  STAFF_BODY=$(B="$body" T="$total" node -e 'console.log(JSON.stringify({...JSON.parse(process.env.B),expectedTotal:Number(process.env.T)}))')
}

sold_buyer_quote() {
  local token quote quantity=${2:-1}
  SOLD_PHONE=$((SOLD_PHONE + 1))
  local phone="055502000$SOLD_PHONE" ip="203.0.113.$((SOLD_PHONE + 40))"
  token=$(printf 'EVIDENCE-TS-PASS-%04d' $((9500 + SOLD_PHONE)))
  turnstile_tokens+=("$token")
  reset_limits
  site_call POST /api/store/cart-quote "$DEMO_HOST" \
    "$(vars "{lines:[{variantId:'$1',quantity:$quantity}],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'+213${phone#0}'}")" \
    "Origin: http://$DEMO_HOST" "$json" "CF-Connecting-IP: $ip"
  expect_status "buyer quote for variant $1" 200
  quote=$(js 'b.quoteToken' "$work/b")
  quote_tokens+=("$quote")
  BUYER_IP=$ip
  BUYER_ORDER=$(vars "{quoteToken:'$quote',stopdesk:false,codes:[],deviceId:'$(device_id $((90 + SOLD_PHONE)))',pageMs:42000,formMs:31000,overweightFeeShown:0,turnstileToken:'$token',orderClient:{name:'$BUYER_NAME',phone:'$phone',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[{variantId:'$1',quantity:$quantity}]}")
}

sold_buyer_order() {
  local before after
  before=$(psql_value 'SELECT count(*) FROM cod_order')
  stub_answer "$(pass_answer "$demo_store")"
  site_call POST /api/store/orders "$DEMO_HOST" "$BUYER_ORDER" "Origin: http://$DEMO_HOST" "$json" "CF-Connecting-IP: $BUYER_IP"
  emit_site "$out/api/stopped-order.md" "$1" POST /api/store/orders
  [[ "$status" == "$2" ]] || MISMATCHES+=("$1: HTTP $status, wanted $2: $(command head -c 300 "$work/b")")
  after=$(psql_value 'SELECT count(*) FROM cod_order')
  ((after - before == ($2 == 201))) || MISMATCHES+=("$1: $before orders before, $after after")
  [[ -z "${3:-}" ]] || assert_js "$1: the refusal names the line" \
    "b.quote.available===false&&b.quote.quoteToken===null&&JSON.stringify(b.quote.lineProblems)===JSON.stringify([{variantId:'$3',reason:'$4'}])" "$work/b"
}

sold_last_unit_api() {
  local f="$out/api/sold-out.md" product variant path order
  begin "$f" "GET /catalog/products/:id, sold out follows stock" "The same product is read before its last unit is ordered, after, and after that order is cancelled. Needs \`catalog.products.view\`."
  sold_product "$owner" "$demo" 'Synthetic last unit'
  product=$PRODUCT_ID variant=$VARIANT_IDS path="/catalog/products/$PRODUCT_ID"
  sold_count "$owner" "$demo" "$variant:1"
  as_owner
  step "$f" "One unit left: not sold out" GET "$path" - 200 'b.soldOut===false&&b.countedFromStock===true'
  sold_staff_body "$variant" 'Synthetic Buyer' +213555030001
  step "$f" "A member orders the last unit" POST /orders "$STAFF_BODY" 201 '' "$(new_key)"
  order=$(js 'b.id' "$work/b")
  step "$f" "The same product is sold out" GET "$path" - 200 'b.soldOut===true&&b.variants[0].soldOut===true'
  step "$f" "The order is cancelled" POST "/orders/cancel/$order" '{}' 200
  step "$f" "The product has something to sell again" GET "$path" - 200 'b.soldOut===false&&b.variants[0].soldOut===false'
  as_other_business
  step "$f" "Another business names the product: 404" GET "/catalog/products/$product" - 404 'b.code==="catalog.product-not-found"'
}

sold_stopped_order_api() {
  local f="$out/api/stopped-order.md" open counted
  begin "$f" "POST /api/store/orders for a product whose orders are stopped" "The buyer's quote is taken while the product can still be ordered; the server refuses the order placed with it afterwards, names the line and why, and writes no order."
  sold_product "$owner" "$demo" 'Synthetic uncounted'
  open=$PRODUCT_ID
  local variant=$VARIANT_IDS
  sold_buyer_quote "$variant"
  sold_buyer_order "Uncounted, orders open: placed" 201
  sold_buyer_quote "$variant"
  rest PATCH "/catalog/products/$open" '{"settings":{"soldOut":true,"allowOutOfStockOrders":false}}' "$owner" "$demo"
  expect_status "mark sold out and stop orders" 200
  sold_buyer_order "Uncounted, marked sold out and stopped: refused" 409 "$variant" sold-out
  sold_product "$owner" "$demo" 'Synthetic counted stopped'
  counted=$VARIANT_IDS
  sold_count "$owner" "$demo" "$counted:1"
  sold_stop_orders "$owner" "$demo" "$PRODUCT_ID"
  sold_buyer_quote "$counted"
  sold_staff_body "$counted" 'Synthetic Buyer' +213555030002
  rest POST /orders "$STAFF_BODY" "$owner" "$demo" "$(new_key)"
  expect_status "take the last unit" 201
  sold_buyer_order "Counted, stopped, the last unit just gone: refused" 409 "$counted" sold-out
  sold_product "$owner" "$demo" 'Synthetic too few'
  counted=$VARIANT_IDS
  sold_count "$owner" "$demo" "$counted:2"
  sold_stop_orders "$owner" "$demo" "$PRODUCT_ID"
  sold_buyer_quote "$counted" 2
  sold_staff_body "$counted" 'Synthetic Buyer' +213555030003
  rest POST /orders "$STAFF_BODY" "$owner" "$demo" "$(new_key)"
  expect_status "take one of two units" 201
  sold_buyer_order "Counted, stopped, one unit left of the two asked: refused" 409 "$counted" too-few-left
}

sold_switch_api() {
  local f="$out/api/switch-refused.md" path title
  begin "$f" "PATCH /catalog/products/:id, the sold-out switch of a counted product" "Every size is counted, so the stock decides. Needs \`catalog.products.edit\`."
  sold_product "$owner" "$demo" 'Synthetic counted switch'
  path="/catalog/products/$PRODUCT_ID"
  sold_count "$owner" "$demo" "$VARIANT_IDS:2"
  as_owner
  for title in en ar; do
    step "$f" "Marked sold out by hand ($title): 409" PATCH "$path?languageCode=$title" '{"settings":{"soldOut":true}}' 409 \
      'b.code==="catalog.sold-out-from-stock"'
  done
  step "$f" "The product is unchanged" GET "$path" - 200 'b.soldOut===false&&b.countedFromStock===true'
}

sold_stop_api() {
  local f="$out/api/stop-orders.md" stop=/catalog/sold-out-products/stop-orders gone back lamp body query
  begin "$f" "POST /catalog/sold-out-products/stop-orders and /resume-orders" "Answers the sold-out products it changed and the asked ones that are not sold out. An empty list means every sold-out product of the store. Needs \`catalog.products.edit\`."
  sold_product "$owner" "$demo" 'Synthetic gone'
  gone=$PRODUCT_ID lamp=$VARIANT_IDS
  sold_count "$owner" "$demo" "$lamp:0"
  sold_product "$owner" "$demo" 'Synthetic back in stock'
  back=$PRODUCT_ID
  sold_count "$owner" "$demo" "$VARIANT_IDS:1"
  body="{\"productIds\":[\"$gone\",\"$back\"]}"
  as_owner
  step "$f" "Two asked, one is sold out: some changed, some not" POST "$stop" "$body" 200 \
    "b.changed.length===1&&b.changed[0].productId==='$gone'&&b.changed[0].allowOutOfStockOrders===false&&b.notSoldOut.join()==='$back'"
  step "$f" "Already stopped: still counted as done" POST "$stop" "{\"productIds\":[\"$gone\"]}" 200 \
    "b.changed.length===1&&b.notSoldOut.length===0"
  step "$f" "Orders resumed for the same two" POST /catalog/sold-out-products/resume-orders "$body" 200 \
    "b.changed.length===1&&b.changed[0].allowOutOfStockOrders===true&&b.notSoldOut.join()==='$back'"
  query='mutation ($input: CatalogSoldOutOrdersInput!) { stopCatalogSoldOutOrders(input: $input) { changed { productId title allowOutOfStockOrders } notSoldOut } }'
  gql "$query" "{\"input\":$body}" "$owner" "$demo"
  assert_js "GraphQL stop" "b.data.stopCatalogSoldOutOrders.changed.length===1&&b.data.stopCatalogSoldOutOrders.notSoldOut.join()==='$back'" "$work/b"
  emit_gql "$f" "The same over GraphQL" '[REDACTED]'
  as_other_business
  step "$f" "Another business names them: the answer tells nothing about them" POST "$stop" "$body" 200 \
    'b.changed.length===0&&b.notSoldOut.length===0'
  as_owner
  sold_count "$owner" "$demo" "$lamp:3"
  step "$f" "Restocked before the click: nothing changed" POST "$stop" "{\"productIds\":[\"$gone\"]}" 200 \
    "b.changed.length===0&&b.notSoldOut.join()==='$gone'"
}

sold_shelf() {
  local key=$1 session=$2 channel=$3 store=$4 host=$5 group=$6 small=$7 middle=$8 large=$9
  shift 9
  local -a ids=() slugs=() v
  sold_product "$session" "$channel" "$1" "$group" "[\"$small\",\"$middle\",\"$large\"]"
  read -ra v <<<"$VARIANT_IDS"
  ids+=("$PRODUCT_ID") slugs+=("$PRODUCT_SLUG")
  sold_count "$session" "$channel" "${v[0]}:5" "${v[1]}:0" "${v[2]}:2"
  sold_stop_orders "$session" "$channel" "$PRODUCT_ID"
  sold_product "$session" "$channel" "$2"
  ids+=("$PRODUCT_ID") slugs+=("$PRODUCT_SLUG")
  sold_count "$session" "$channel" "$VARIANT_IDS:0"
  sold_stop_orders "$session" "$channel" "$PRODUCT_ID"
  sold_product "$session" "$channel" "$3"
  ids+=("$PRODUCT_ID") slugs+=("$PRODUCT_SLUG")
  sold_count "$session" "$channel" "$VARIANT_IDS:0"
  sold_product "$session" "$channel" "$4"
  ids+=("$PRODUCT_ID") slugs+=("$PRODUCT_SLUG")
  wait_listed "$store" "['$1','$2','$3','$4'].map((n)=>String(b.items.find((p)=>p.name===n)?.soldOut)).join()==='false,true,true,false'" "$key store"
  SOLD_STORE[$key]=$(KEY=$key HOST=$host STORE=$store MIDDLE=$middle LARGE=$large IDS="${ids[*]}" SLUGS="${slugs[*]}" node -e '
const e = process.env;
const ids = e.IDS.split(" "), slugs = e.SLUGS.split(" "), titles = process.argv.slice(1);
const product = (i) => ({ id: ids[i], slug: slugs[i], title: titles[i] });
console.log(JSON.stringify({ key: e.KEY, locale: e.KEY, host: e.HOST, storeId: e.STORE, middle: e.MIDDLE, large: e.LARGE,
  sizes: product(0), stopped: product(1), past: product(2), plain: product(3) }));' "$@")
}

sold_shoot() {
  reset_limits
  timeout 900 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S1-sold-out-screens.mjs \
    "$api/dashboard" "${site##*:}" "$work/shots" "$work/sold.json" "$1" >>"$work/shots.txt" \
    2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("screens $1 failed")
}

sold_facts() {
  O="$OWNER" S="$demo_store" C="$demo" QS="$en_store" QC="$en" node -e '
const e = process.env;
console.log(JSON.stringify({ owner: e.O, dashboard: { storeId: e.S, channelToken: e.C },
  nothingSoldOut: { storeId: e.QS, channelToken: e.QC }, stores: process.argv.slice(1).map((s) => JSON.parse(s)) }));' "$@" >"$work/sold.json"
}

sold_nothing_changed_shots() {
  local tag
  rest GET /catalog/sold-out-products - "$owner" "$en"
  assert_js "the English store has no sold-out product yet" 'b.totalItems===0' "$work/b"
  sold_facts
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do sold_shoot "nothing-$tag"; done
}

sold_screens() {
  local tag shots
  mkdir -p "$work/shots"
  sold_nothing_changed_shots
  sold_shelf ar "$owner" "$demo" "$demo_store" "$DEMO_HOST" 'المقاس' 'صغير' 'وسط' 'كبير' \
    'قميص بثلاثة مقاسات' 'مصباح نفد وأوقفت طلباته' 'حقيبة نفدت وتقبل الطلب' 'كوب متوفر'
  sold_shelf fr "$second_owner" "$second" "$second_store" "$SECOND_HOST" Taille Petit Moyen Grand \
    'Chemise en trois tailles' 'Lampe épuisée, commandes arrêtées' 'Sac épuisé, commandes ouvertes' 'Tasse disponible'
  sold_shelf en "$owner" "$en" "$en_store" "$EN_HOST" Size Small Medium Large \
    'Shirt in three sizes' 'Sold out lamp, orders stopped' 'Sold out bag, orders open' 'Mug in stock'
  sold_facts "${SOLD_STORE[ar]}" "${SOLD_STORE[fr]}" "${SOLD_STORE[en]}"
  for tag in dashboard-ar-desktop dashboard-ar-mobile dashboard-en-desktop dashboard-en-mobile stores; do sold_shoot "$tag"; done
  gql 'mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { soldOutBehavior } }' \
    "$(vars "{id:'$en_store',input:{soldOutBehavior:'hide'}}")" "$owner" "$en"
  expect_ok "hide sold-out products"
  wait_listed "$en_store" 'b.items.length>0&&!b.items.some((p)=>p.soldOut)' "the store that hides what is sold out"
  sold_shoot hidden
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do sold_shoot "changed-$tag"; done
  command cp -f "$work"/shots/*.png "$out/screens/" || true
  shots=$(command ls "$out/screens" | command wc -l)
  ((shots == SOLD_SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots, wanted $SOLD_SCREEN_COUNT")
}

sold_out_evidence() {
  api_get "/store/provinces/code/$ALGIERS?storeId=$demo_store" "$demo_store"
  expect_status "Algiers" 200
  desk_town=$(js 'String(b.towns.find((t)=>t.isStopdesk&&t.isHomeDelivery).codeOns)' "$work/b")
  sold_last_unit_api
  sold_stopped_order_api
  sold_switch_api
  sold_stop_api
  sold_screens
}
