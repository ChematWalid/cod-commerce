# shellcheck shell=bash
# shellcheck source=P6.S1-api.sh
. scripts/evidence/P6.S1-api.sh
# shellcheck source=P6.S1-parcel-ends.sh
. scripts/evidence/P6.S1-parcel-ends.sh
# shellcheck source=P6.S1-sold-out.sh
. scripts/evidence/P6.S1-sold-out.sh

PACK_KEYS='catalog.products.view orders.create orders.edit orders.items.edit'
PUBLIC_KEYS='["positions","position","productName","quantity","choices","variantId","label","imagePath","soldOut","orderable"]'
SAYS_NO_SECRET="PACK.positions.length===2&&[...JSON.stringify(PACK).matchAll(/\"(\\w+)\":/g)].every(([,key])=>$PUBLIC_KEYS.includes(key))"
COUNTED=20
PACK_SUBMITS=0

pack_store() {
  local key=$1 session=$2 channel=$3 store=$4 host=$5
  gql 'query { catalogProducts(options: { take: 50 }) { items { id sku slug title variants { id optionValues } } } }' '{}' "$session" "$channel"
  expect_ok "products of the $key store"
  KEY=$key HOST=$host STORE=$store CHANNEL=$channel TOKEN=$session node -e '
const fs = require("fs"), e = process.env;
const { items } = JSON.parse(fs.readFileSync(process.argv[1], "utf8")).data.catalogProducts;
const demo = (sku) => {
  const found = items.find((item) => item.sku === sku);
  if (!found) throw new Error(`the ${e.KEY} store has no ${sku}`);
  return { id: found.id, title: found.title, slug: found.slug,
    variants: found.variants.map(({ id, optionValues }) => ({ id, label: optionValues.join() })) };
};
fs.writeFileSync(process.argv[2], JSON.stringify({ key: e.KEY, locale: e.KEY, host: e.HOST, storeId: e.STORE, channelToken: e.CHANNEL,
  bearer: e.TOKEN, pack: demo("DEMO-PACK"), dress: demo("DEMO-DRESS"), cushion: demo("DEMO-CUSHION") }));' \
    "$work/b" "$work/pack-$key.json" || fail "the demo pack of the $key store"
}

pack_contents() {
  local pair out=()
  for pair in "$@"; do out+=("{variantId:'${pair%:*}',quantity:${pair#*:}}"); done
  (IFS=,; printf '[%s]' "${out[*]}")
}
pack_line() { printf "{variantId:'%s',quantity:1,contents:%s}" "$pack" "$(pack_contents "$@")"; }

packs_setup() {
  local f=$work/pack-ar.json
  reset_limits
  pack_store ar "$owner" "$demo" "$demo_store" "$DEMO_HOST"
  pack_store en "$owner" "$en" "$en_store" "$EN_HOST"
  pack_store fr "$second_owner" "$second" "$second_store" "$SECOND_HOST"
  pack=$(js 'b.pack.variants[0].id' "$f") pack_slug=$(js 'encodeURIComponent(b.pack.slug)' "$f")
  pack_product=$(js 'b.pack.id' "$f")
  black=$(js 'b.dress.variants[0].id' "$f")
  red=$(js 'b.cushion.variants[0].id' "$f") beige=$(js 'b.cushion.variants[1].id' "$f")
  sold_count "$owner" "$demo" "$black:$COUNTED" "$red:$COUNTED" "$beige:$COUNTED"
  api_get "/store/provinces/code/$ALGIERS?storeId=$demo_store" "$demo_store"
  expect_status "Algiers" 200
  desk_town=$(js 'String(b.towns.find((t)=>t.isStopdesk&&t.isHomeDelivery).codeOns)' "$work/b")
}

store_read() {
  api_get "$3" "$4"
  [[ "$status" == "$5" ]] || MISMATCHES+=("$2: HTTP $status, wanted $5: $(command head -c 300 "$work/b")")
  if [[ -n "${6:-}" && "$status" == "$5" && "$(js "$6" "$work/b")" != true ]]; then
    MISMATCHES+=("$2: '$6' is not true for $(command head -c 300 "$work/b")")
  fi
  SHOWN_HEADERS=$SHOWN SHOWN_BODY=- TITLE=$2 METHOD=GET URL="$api$3" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}

public_pack_api() {
  local f="$out/api/product-page.md"
  begin "$f" "GET /store/product/:slug of a pack" "The public product page of a pack: what it holds and what can be chosen. Its products are counted ($COUNTED of each), yet no answer tells a stock count, or the price or share of a product in it."
  store_read "$f" "The demo pack: one dress and two cushions, each in a colour to choose" "/store/product/$pack_slug" "$demo_store" 200 \
    "${SAYS_NO_SECRET//PACK/b.variants[0].pack}&&b.variants[0].pack.positions[1].quantity===2"
  f="$out/api/store-pack.md"
  begin "$f" "GET /store/pack/:variantId" "The pack as it is now, read past the page cache by an old cart line or a refused form."
  store_read "$f" "The store's own pack" "/store/pack/$pack" "$demo_store" 200 "${SAYS_NO_SECRET//PACK/b}"
  store_read "$f" "The same pack asked by a store of another business: 404" "/store/pack/$pack" "$second_store" 404
  store_read "$f" "And by another store of the same business: 404" "/store/pack/$pack" "$en_store" 404
}

pack_quote() {
  site_call POST /api/store/cart-quote "$DEMO_HOST" \
    "$(vars "{lines:[$1],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'$2'}")" \
    "Origin: http://$DEMO_HOST" "$json" "CF-Connecting-IP: $3"
}
quote_step() {
  pack_quote "$3" "$BUYER_E164" 203.0.113.70
  expect_status "$2" 200
  [[ "$(js "$4" "$work/b")" == true ]] || MISMATCHES+=("$2: '$4' is not true for $(command head -c 300 "$work/b")")
  emit_site "$1" "$2" POST /api/store/cart-quote
}

sold_out_pack_api() {
  local f="$out/api/pack-sold-out.md" title
  local shown='b.variants[0].soldOut===true&&b.variants[0].orderable===false'
  reset_limits
  begin "$f" "GET /store/product/:slug, GET /store/products, POST /api/store/cart-quote and PATCH /catalog/products/:id of a sold-out pack" "Every colour of the dress is out and the dress takes no orders when out, so the pack can't be filled. The pack follows its products: the page, the list and the quote say sold out, and it has no stock setting of its own."
  store_read "$f" "The product page: sold out, not orderable, its choices still there" "/store/product/$pack_slug" "$demo_store" 200 \
    "$shown&&${SAYS_NO_SECRET//PACK/b.variants[0].pack}"
  wait_listed "$demo_store" "b.items.find((p)=>p.id==='$pack_product')?.soldOut===true" "the sold-out pack"
  store_read "$f" "The list: the pack's card is sold out" '/store/products?take=48' "$demo_store" 200 \
    "b.items.find((p)=>p.id==='$pack_product').soldOut===true"
  quote_step "$f" "The quote names the pack, not the dress: sold-out, no token" "$(pack_line "$black:1" "$red:1" "$beige:1")" \
    "b.available===false&&b.quoteToken===null&&JSON.stringify(b.lineProblems)===JSON.stringify([{variantId:'$pack',reason:'sold-out'}])"
  as_owner
  for title in en ar; do
    step "$f" "The stock setting written for a pack ($title): refused" PATCH "/catalog/products/$pack_product?languageCode=$title" \
      '{"settings":{"allowOutOfStockOrders":false}}' 400 'b.code==="catalog.invalid-input"'
  done
}

pack_on_sale_again_api() {
  store_read "$out/api/pack-sold-out.md" "The dresses are back: on sale, with nothing written for the pack" "/store/product/$pack_slug" "$demo_store" 200 \
    'b.variants[0].soldOut===false&&b.variants[0].orderable===true'
}

quote_api() {
  local f="$out/api/cart-quote.md" refused='b.available===false&&b.quoteToken===null&&b.lineProblems.length===1&&b.lineProblems[0].reason==='
  reset_limits
  begin "$f" "POST /api/store/cart-quote with a pack" "A line of a pack names its \`contents\`: what is in ONE pack. The server compares them with what the pack allows."
  quote_step "$f" "Every product chosen: priced, with a token" "$(pack_line "$black:1" "$red:1" "$beige:1")" \
    'b.available===true&&typeof b.quoteToken==="string"&&b.lineProblems.length===0'
  quote_tokens+=("$(js 'b.quoteToken' "$work/b")")
  quote_step "$f" "Nothing chosen: choice-needed, no token" "{variantId:'$pack',quantity:1}" "$refused'choice-needed'"
  quote_step "$f" "One cushion more than the pack holds: pack-changed, no token" "$(pack_line "$black:1" "$red:3")" "$refused'pack-changed'"
}

pack_submit() {
  local name=$1 phone=$2 lines=$3 token quote ip
  PACK_SUBMITS=$((PACK_SUBMITS + 1))
  ip="203.0.113.$((80 + PACK_SUBMITS))"
  token=$(printf 'EVIDENCE-TS-PASS-%04d' $((9600 + PACK_SUBMITS)))
  turnstile_tokens+=("$token")
  pack_quote "$lines" "+213${phone#0}" "$ip"
  expect_status "quote for $name" 200
  quote=$(js 'b.quoteToken' "$work/b")
  quote_tokens+=("$quote")
  stub_answer "$(pass_answer "$demo_store")"
  site_call POST /api/store/orders "$DEMO_HOST" \
    "$(vars "{quoteToken:'$quote',stopdesk:false,codes:[],deviceId:'$(device_id $((200 + PACK_SUBMITS)))',pageMs:42000,formMs:31000,overweightFeeShown:0,turnstileToken:'$token',orderClient:{name:'$name',phone:'$phone',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[$lines]}")" \
    "Origin: http://$DEMO_HOST" "$json" "CF-Connecting-IP: $ip"
}

options_api() {
  local f="$out/api/pack-options.md" path="/catalog/packs/$pack/options"
  begin "$f" "GET /catalog/packs/:variantId/options" "What a pack allows, for the order forms. Any one of \`catalog.products.view\`, \`orders.create\` and \`orders.items.edit\` opens it, in the active store."
  as_owner
  step "$f" "The owner" GET "$path" - 200 "${SAYS_NO_SECRET//PACK/b}"
  INVENTORY_KEYS=$PACK_KEYS as_member orders.view orders.view-all orders.items.edit
  step "$f" "A member with orders.items.edit alone of the three" GET "$path" - 200 'b.positions.length===2'
  INVENTORY_KEYS=$PACK_KEYS as_member orders.view orders.view-all
  step "$f" "A member without any of the three: 403" GET "$path" - 403
  as_other_business
  step "$f" "Another business: 404" GET "$path" - 404 'b.code==="catalog.product-not-found"'
}

abandoned_api() {
  local f="$out/api/abandoned-checkout.md" q
  reset_limits
  begin "$f" "POST /api/store/abandoned-checkouts and abandonedCheckouts, with a pack" "An abandoned checkout keeps what the buyer chose, and staff read it."
  site_call POST /api/store/abandoned-checkouts "$DEMO_HOST" \
    "$(vars "{deviceId:'$(device_id 199)',stopdesk:false,orderClient:{name:'Lila Buyer',phone:'0555060199',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[$(pack_line "$black:1" "$beige:2")]}")" \
    "Origin: http://$DEMO_HOST" "$json" 'CF-Connecting-IP: 203.0.113.71'
  expect_status "abandoned" 200
  emit_site "$f" "The form is left after the choice" POST /api/store/abandoned-checkouts
  q='query ($storeId: String) { abandonedCheckouts(storeId: $storeId) { items { customerName items { variantId quantity contents { variantId quantity } } } } }'
  gql "$q" "$(vars "{storeId:'$demo_store'}")" "$owner" "$demo"
  expect_ok "abandoned checkouts"
  assert_js "abandoned contents" \
    "b.data.abandonedCheckouts.items.find((row)=>row.customerName==='Lila Buyer').items[0].contents.map((u)=>u.variantId+':'+u.quantity).sort().join()===['$black:1','$beige:2'].sort().join()" "$work/b"
  emit_gql "$f" "Staff read the products of the pack" '[REDACTED]'
}

addon_api() {
  local f="$out/api/pack-as-addon.md" kind id
  begin "$f" "POST /offers with a pack as the add-on" "A pack can't be an add-on yet, so the offer is refused when it is saved."
  as_owner
  for kind in product variant; do
    id=$pack_product
    [[ $kind == product ]] || id=$pack
    step "$f" "Named by its $kind: 422" POST /offers \
      "$(vars "{kind:'addon',title:'Add a pack',config:{condition:'any_order',price:{mode:'fixed',value:1200},maxPiecesPerOrder:1,placement:'order_form'},targets:[{role:'addon',refType:'$kind',refId:'$id'}]}")" \
      422 'b.code==="offers.addon-pack-unsupported"'
  done
}

held_api() {
  local f="$out/api/held-order.md"
  reset_limits
  pack_submit test 0555555555 "$(pack_line "$black:1" "$red:1" "$beige:1")"
  expect_status "held submit" 201
  assert_js "held submit" 'b.track===null' "$work/b"
  begin "$f" "GET /spam/held with a pack" "A held order shows what is in its pack."
  as_owner
  step "$f" "The held order, with the products of its pack" GET /spam/held - 200 \
    'b.items.length===1&&b.items[0].items[0].contents.length===3&&b.items[0].items[0].contents.every((u)=>u.label!==null)'
  remember HOLD "$(js 'b.items[0].id' "$work/b")"
}
