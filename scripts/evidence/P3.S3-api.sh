# shellcheck shell=bash
# The API part of scripts/evidence/P3.S3.sh, sourced by it after the sign-ins: writes the checkout products, offers and the
# closed wilaya over the Admin API, waits for the projection, then records the api's signed quote endpoints and the
# storefront's same-origin relay and order mock. Uses the driver's helpers and variables (owner, second_owner, demo, en,
# second, *_store, out, work, api, site); writes $work/stores.json for P3.S3-screens.mjs and fills quote_tokens.

export GOOD_CODE=SAVE10 BAD_CODE=NOPE CLOSED_WILAYA=50 ALGIERS=16
export BUYER_NAME='Amina Buyer' BUYER_PHONE=0555123456 BUYER_E164=+213555123456 LANDLINE=0251234567
export AR_PRODUCT_TITLE='قميص كتان للدفع عند الاستلام' EN_PRODUCT_TITLE='Linen shirt for cash on delivery'
# The api's per-client-IP quote bucket holds 120 and refills 2 a second (STOREFRONT_QUOTE_IP_CAPACITY, D3302): the burst
# calls until the first 429, at most this many times.
QUOTE_BURST_MAX=400
# A documentation address (RFC 5737), so the burst's bucket is nobody else's.
BURST_IP=192.0.2.77
# A fixed synthetic device id for the order drafts.
DEVICE_ID=00000000-0000-4000-8000-000000000001
quote_tokens=()

# --- synthetic image (as in P3.S2-api.sh) ---------------------------------------------------------
make_png() { # make_png <file> <r> <g> <b>
  node -e '
const zlib = require("zlib"), fs = require("fs");
const [file, r, g, b] = process.argv.slice(1).map((v, i) => (i === 0 ? v : +v)); const size = 480;
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
const light = (v) => Math.min(255, v + 60);
const rows = [];
for (let y = 0; y < size; y++) {
  const row = Buffer.alloc(1 + size * 3);
  for (let x = 0; x < size; x++) {
    const inner = x > size / 4 && x < (3 * size) / 4 && y > size / 4 && y < (3 * size) / 4;
    row.set(inner ? [light(r), light(g), light(b)] : [r, g, b], 1 + x * 3);
  }
  rows.push(row);
}
fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]));' "$1" "$2" "$3" "$4"
}
make_png "$work/sand.png" 194 160 110
make_png "$work/navy.png" 40 60 110

Q_UPLOAD='mutation ($file: Upload!) { uploadCatalogMedia(file: $file) { id assetId } }'
Q_CREATE_PRODUCT='mutation ($input: CreateCatalogProductInput!) { createCatalogProduct(input: $input) { product { id slug title variants { id optionValues } } } }'
Q_CREATE_OFFER='mutation ($input: CreateOfferInput!) { createOffer(input: $input) { id } }'
Q_ADD_CODES='mutation ($offerId: String!, $codes: [OfferCodeInput!]!) { addOfferCodes(offerId: $offerId, codes: $codes) { code } }'
Q_PUBLISH_OFFER='mutation ($id: String!) { publishOffer(id: $id) { id status } }'
Q_FEE_GROUPS='query { deliveryFeeGroups(options: { take: 50 }) { items { id isPlatformDefault } } }'
Q_FEE_GROUP='query ($id: String!) { deliveryFeeGroup(id: $id) { id name carrierId chargeOverweight overweightAllowanceKg overweightRate rates { provinceCode deliveryEnabled deskEnabled } } }'
Q_UPDATE_FEE_GROUP='mutation ($id: String!, $input: DeliveryFeeGroupInput!) { updateDeliveryFeeGroup(id: $id, input: $input) { id } }'

asset_of() { # asset_of <png> <session> <channel> -> asset id
  upload "$Q_UPLOAD" "$1" image/png "$(basename "$1")" "$2" "$3"; expect_ok "upload $1"
  js 'b.data.uploadCatalogMedia.assetId' "$work/b"
}
offer() { # offer <input-js> <session> <channel> [code] -> published offer id
  local id
  gql "$Q_CREATE_OFFER" "$(vars "{input:$1}")" "$2" "$3"; expect_ok "create offer $1"
  id=$(js 'b.data.createOffer.id' "$work/b")
  if [[ -n "${4:-}" ]]; then
    gql "$Q_ADD_CODES" "$(vars "{offerId:'$id',codes:[{code:'$4'}]}")" "$2" "$3"; expect_ok "add code $4"
  fi
  gql "$Q_PUBLISH_OFFER" "$(vars "{id:'$id'}")" "$2" "$3"; expect_ok "publish offer $id"
  assert_js "publish offer $id" 'b.data.publishOffer.status==="active"' "$work/b"
  echo "$id"
}
checkout_product() { # checkout_product <title> <option-group> <small> <large> <sku> <session> <channel> -> product id
  local sand navy
  sand=$(asset_of "$work/sand.png" "$6" "$7"); navy=$(asset_of "$work/navy.png" "$6" "$7")
  gql "$Q_CREATE_PRODUCT" "$(vars "{input:{title:'$1',status:'active',price:3200,oldPrice:3900,sku:'$5',assetIds:['$sand','$navy'],featuredAssetId:'$sand',optionGroups:[{name:'$2',values:['$3','$4']}]}}")" "$6" "$7"
  expect_ok "create product $1"
  js 'b.data.createCatalogProduct.product.id' "$work/b"
}
# The tier (10 % from 2, 20 % from 3) and the code of a store's checkout product.
store_offers() { # store_offers <product-id> <session> <channel>
  local target="[{refType:'product',refId:'$1'}]"
  offer "{kind:'quantity',title:'Evidence tiers',config:{priceMode:'percent',tiers:[{quantity:2,price:10,preselected:false,freeDelivery:false},{quantity:3,price:20,preselected:false,freeDelivery:false}]},targets:$target}" "$2" "$3" >/dev/null
  offer "{kind:'product_discount',method:'codes',title:'Evidence code',config:{valueType:'percent',value:10,appliesTo:'targets'},targets:$target}" "$2" "$3" "$GOOD_CODE" >/dev/null
}
# Delivery to one wilaya off in the store's platform-default table, every other row sent back as it is.
close_wilaya() { # close_wilaya <session> <channel>
  local group input
  gql "$Q_FEE_GROUPS" '{}' "$1" "$2"; expect_ok "fee groups"
  group=$(js 'b.data.deliveryFeeGroups.items.find((g)=>g.isPlatformDefault).id' "$work/b")
  [[ -n "$group" && "$group" != undefined ]] || fail "the store has no platform-default fee table"
  gql "$Q_FEE_GROUP" "$(vars "{id:'$group'}")" "$1" "$2"; expect_ok "fee group $group"
  input=$(js "(({name,carrierId,chargeOverweight,overweightAllowanceKg,overweightRate,rates})=>({id:'$group',input:{name,carrierId,chargeOverweight,overweightAllowanceKg,overweightRate,rates:rates.map((r)=>r.provinceCode==='$CLOSED_WILAYA'?{...r,homePrice:null,deskPrice:null,deliveryEnabled:false,deskEnabled:false}:{...r,homePrice:null,deskPrice:null})}}))(b.data.deliveryFeeGroup)" "$work/b")
  gql "$Q_UPDATE_FEE_GROUP" "$input" "$1" "$2"; expect_ok "close wilaya $CLOSED_WILAYA"
}

# --- catalog, offers and fee tables ----------------------------------------------------------------
ar_product=$(checkout_product "$AR_PRODUCT_TITLE" 'المقاس' 'صغير' 'كبير' EV3-AR-SHIRT "$owner" "$demo")
en_product=$(checkout_product "$EN_PRODUCT_TITLE" Size Small Large EV3-EN-SHIRT "$owner" "$en")
store_offers "$ar_product" "$owner" "$demo"
store_offers "$en_product" "$owner" "$en"
# Free delivery waives every order of its store, so it lives in the French store, away from the screens.
offer "{kind:'free_delivery',title:'Evidence free delivery',config:{}}" "$second_owner" "$second" >/dev/null
close_wilaya "$owner" "$demo"
close_wilaya "$owner" "$en"

# --- the projection, filled by the worker from the outbox (D3205) --------------------------------
wait_listed() { # wait_listed <store-id> <assertion over b.items> <label>
  local deadline=$((SECONDS + PROJECTION_WAIT_SECONDS))
  while :; do
    api_get '/store/products?take=50' "$1"
    [[ "$status" == 200 && "$(js "$2" "$work/b")" == true ]] && return 0
    ((SECONDS < deadline)) || fail "$3: the projection lists $(command head -c 600 "$work/b") after ${PROJECTION_WAIT_SECONDS}s"
    sleep 4
  done
}
wait_listed "$demo_store" "b.items.some((p)=>p.name==='$AR_PRODUCT_TITLE')" "Arabic store"
command cp "$work/b" "$work/demo-list.json"
wait_listed "$en_store" "b.items.some((p)=>p.name==='$EN_PRODUCT_TITLE')" "English store"
command cp "$work/b" "$work/en-list.json"
wait_listed "$second_store" 'b.items.length>=1' "French store"
command cp "$work/b" "$work/second-list.json"

product_page() { # product_page <list-json> <name|-> <store-id> <out-json>: the store's product page read signed
  local slug
  slug=$(js "encodeURIComponent(('$2'==='-'?b.items[0]:b.items.find((p)=>p.name==='$2')).slug)" "$1")
  api_get "/store/product/$slug" "$3"; expect_status "product $slug" 200
  command cp "$work/b" "$4"
}
product_page "$work/demo-list.json" "$AR_PRODUCT_TITLE" "$demo_store" "$work/ar-product.json"
product_page "$work/en-list.json" "$EN_PRODUCT_TITLE" "$en_store" "$work/en-product.json"
product_page "$work/second-list.json" - "$second_store" "$work/fr-product.json"
ar_product_id=$(js 'b.id' "$work/ar-product.json"); ar_variant=$(js 'b.variants[0].id' "$work/ar-product.json")
en_product_id=$(js 'b.id' "$work/en-product.json"); en_variant=$(js 'b.variants[0].id' "$work/en-product.json")
fr_variant=$(js 'b.variants[0].id' "$work/fr-product.json")
assert_js "the Arabic product's two sizes" 'b.variants.length===2' "$work/ar-product.json"

# Algiers as the store offers it, and one of its communes with a desk.
api_get "/store/provinces/code/$ALGIERS?storeId=$demo_store" "$demo_store"; expect_status "Algiers" 200
desk_town=$(js 'String(b.towns.find((t)=>t.isStopdesk&&t.isHomeDelivery).codeOns)' "$work/b")
[[ "$desk_town" =~ ^[0-9]+$ ]] || fail "Algiers has no commune with a desk"

# The stores the screens visit.
node -e '
const fs = require("fs");
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const store = (key, host, name, locale, product, title) => ({
  key, host, name, locale, dir: locale === "ar" ? "rtl" : "ltr", productSlug: product.slug, productName: title,
  secondOption: product.optionGroups[0].options[1].name,
});
fs.writeFileSync(process.argv[3], JSON.stringify({
  algiers: process.env.ALGIERS, closedWilaya: process.env.CLOSED_WILAYA, goodCode: process.env.GOOD_CODE,
  badCode: process.env.BAD_CODE, buyer: { name: process.env.BUYER_NAME, phone: process.env.BUYER_PHONE },
  stores: [
    store("ar", process.env.DEMO_HOST, process.env.DEMO_NAME, "ar", read(process.argv[1]), process.env.AR_PRODUCT_TITLE),
    store("en", process.env.EN_HOST, process.env.EN_NAME, "en", read(process.argv[2]), process.env.EN_PRODUCT_TITLE),
  ],
}, null, 2));' "$work/ar-product.json" "$work/en-product.json" "$work/stores.json"
export EV_STORES_JSON=$work/stores.json

ship_body() { # ship_body <province> <stopdesk> <product-id> [town] [extra-js]
  vars "{provinceCode:'$1',${4:+townOns:'$4',}stopdesk:$2,items:[{productId:'$3',quantity:1}]${5:+,$5}}"
}
cart_body() { # cart_body <variant-id> <quantity> [extra-js]
  vars "{lines:[{variantId:'$1',quantity:$2}],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'$BUYER_E164'${3:+,$3}}"
}
remember_token() { # remember_token <json-file>: a signed quote token, for the redaction check
  local token
  token=$(js 'b.quoteToken ?? (b.quote && b.quote.quoteToken) ?? ""' "$1")
  [[ -n "$token" && "$token" != null ]] && quote_tokens+=("$token")
  return 0
}

# --- store-shipping-quote.md ----------------------------------------------------------------------
f="$out/api/store-shipping-quote.md"
SQ=/store/shipping-quote
begin "$f" "POST /store/shipping-quote" "The delivery fee of a cart's products to a wilaya and commune, home or desk (D3301), for the store the signature names (\`x-store-id\`), never a body field. Prices come from the store's fee table; a place it does not deliver answers \`resolved: false\` with fees 0. Public, rate-limited per buyer IP (D3302), never cached."
api_post "$SQ" "$demo_store" "$(ship_body "$ALGIERS" false "$ar_product_id")"; expect_status "home" 200
assert_js "home" 'b.resolved===true&&b.totalFee>0' "$work/b"; command cp "$work/b" "$work/ship-home.json"
emit_post "$f" "Algiers, home" "$SQ"
api_post "$SQ" "$demo_store" "$(ship_body "$ALGIERS" true "$ar_product_id")"; expect_status "desk" 200
assert_js "desk" "b.resolved===true&&b.totalFee>0&&b.totalFee!==$(js 'b.totalFee' "$work/ship-home.json")" "$work/b"
emit_post "$f" "Algiers, desk: a different fee" "$SQ"
api_post "$SQ" "$demo_store" "$(ship_body "$ALGIERS" true "$ar_product_id" "$desk_town")"; expect_status "commune" 200
assert_js "commune" 'b.resolved===true' "$work/b"
emit_post "$f" "Algiers, a commune with a desk (townOns $desk_town), desk" "$SQ"
api_post "$SQ" "$demo_store" "$(ship_body "$CLOSED_WILAYA" false "$ar_product_id")"; expect_status "closed" 200
assert_js "closed" 'b.resolved===false&&b.totalFee===0' "$work/b"
emit_post "$f" "Wilaya $CLOSED_WILAYA, switched off in the store's fee table: unresolved, fee 0" "$SQ"
api_post "$SQ" "$demo_store" "$(ship_body "$ALGIERS" false 999999)"; expect_status "unknown id" 200
command cp "$work/b" "$work/ship-unknown.json"
emit_post "$f" "An unknown product id" "$SQ"
api_post "$SQ" "$demo_store" "$(ship_body "$ALGIERS" false "$en_product_id")"; expect_status "foreign id" 200
[[ "$(command cat "$work/b")" == "$(command cat "$work/ship-unknown.json")" ]] || fail "another store's product id answers unlike an unknown id"
emit_post "$f" "Another store's product id (the English store's): the same body as an unknown id" "$SQ"
api_post "$SQ" "$demo_store" "$(ship_body "$ALGIERS" false "$ar_product_id" '' "waive:true")"; expect_status "waive" 200
assert_js "waive" "b.totalFee===$(js 'b.totalFee' "$work/ship-home.json")&&b.totalFee>0" "$work/b"
emit_post "$f" "A client \`waive: true\`: stripped, the fee stays" "$SQ"
api_post "$SQ" "$demo_store" '{"provinceCode":"16","stopdesk":"yes","items":[]}'; expect_status "malformed" 400
assert_js "malformed" 'typeof b.code==="string"' "$work/b"
emit_post "$f" "Malformed body: 400 with a code only" "$SQ"
api_post "$SQ" unsigned "$(ship_body "$ALGIERS" false "$ar_product_id")"; expect_status "unsigned" 404
emit_post "$f" "Unsigned: 404, as if the route did not exist" "$SQ"
# The burst: signed in one process, so the calls land within the minute; the last answer is written as curl -D would.
printf '%s' "$(ship_body "$ALGIERS" false "$ar_product_id")" >"$work/req.json"
B="$work/req.json" S="$demo_store" IP="$BURST_IP" N="$QUOTE_BURST_MAX" U="$api$SQ" P="$SQ" node -e '
const { createRequire } = require("module");
const fs = require("fs");
const { parseInternalKeys, signInternalRequest } = createRequire(require("path").resolve("apps/server/package.json"))("@cod/shared/internal-auth");
const e = process.env;
const key = parseInternalKeys(e.INTERNAL_HMAC_KEYS).find((k) => k.kid === e.INTERNAL_HMAC_ACTIVE_KID);
const body = fs.readFileSync(e.B);
(async () => {
  let last, statuses = [];
  for (let i = 0; i < Number(e.N); i++) {
    const headers = signInternalRequest({ method: "POST", pathWithQuery: e.P, body, storeId: e.S, clientIp: e.IP }, key, Date.now() / 1000);
    last = await fetch(e.U, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body });
    statuses.push(last.status);
    if (last.status !== 200) break;
    await last.arrayBuffer();
  }
  if (statuses.slice(0, -1).some((s) => s !== 200) || statuses.length < 121) throw new Error("the burst was refused early: " + statuses.join(","));
  const lines = [`HTTP/1.1 ${last.status} ${last.statusText}`, ...[...last.headers].map(([k, v]) => `${k}: ${v}`)];
  fs.writeFileSync(process.argv[1], lines.join("\r\n") + "\r\n\r\n");
  fs.writeFileSync(process.argv[2], Buffer.from(await last.arrayBuffer()));
  console.log(last.status + " " + statuses.length);
})().catch((error) => { console.error(error); process.exit(1); });' "$work/h" "$work/b" >"$work/burst.status" || fail "the quote burst failed"
read -r status QUOTE_BURST <"$work/burst.status"; export QUOTE_BURST; expect_status "burst" 429
SENT=$(command cat "$work/req.json")
sign_for POST "$SQ" "$demo_store" "$work/req.json" "$BURST_IP"; SHOWN=$json$'\n'"$SIGN_SHOWN"
emit_post "$f" "Call $QUOTE_BURST from one client IP within a minute (the first $((QUOTE_BURST - 1)) answered 200): 429" "$SQ"

# --- store-cart-quote.md --------------------------------------------------------------------------
f="$out/api/store-cart-quote.md"
CQ=/store/cart-quote
begin "$f" "POST /store/cart-quote" "The priced cart (D3303): lines at their offer prices, the delivery of the chosen method, codes accepted or refused with a public reason, the nudge to the next tier, the total, and a signed \`quoteToken\` valid 15 minutes that an order must carry. The channel is forced to \`storefront\`; a phone is priced as a new buyer (D3317); a variant of another store is unavailable, never priced."
api_post "$CQ" "$demo_store" "$(cart_body "$ar_variant" 1)"; expect_status "one piece" 200
assert_js "one piece" 'b.skipped.some((s)=>s.reason==="no_tier_reached")&&b.available===true&&b.delivery.resolved===true' "$work/b"
remember_token "$work/b"; command cp "$work/b" "$work/cart-one.json"
emit_post "$f" "One piece: the tier is not reached (skipped, \`no_tier_reached\`)" "$CQ"
api_post "$CQ" "$demo_store" "$(cart_body "$ar_variant" 2)"; expect_status "two pieces" 200
assert_js "two pieces" 'b.applied.length>0&&b.lines[0].unitPrice<b.lines[0].originalPrice&&b.nudge&&b.nudge.tierQuantity===3&&b.total===b.subtotal-b.discountTotal+b.delivery.price' "$work/b"
remember_token "$work/b"
emit_post "$f" "Two pieces: 10 % off each, the nudge to 3 pieces, total = subtotal − discounts + delivery" "$CQ"
api_post "$CQ" "$demo_store" "$(cart_body "$ar_variant" 1 "codes:['$BAD_CODE']")"; expect_status "bad code" 200
assert_js "bad code" "b.rejectedCodes.length===1&&b.rejectedCodes[0].code==='$BAD_CODE'&&b.rejectedCodes[0].reason==='not_found'&&b.total===$(js 'b.total' "$work/cart-one.json")" "$work/b"
emit_post "$f" "An unknown code: rejected (\`not_found\`), the total unchanged" "$CQ"
api_post "$CQ" "$demo_store" "$(cart_body "$ar_variant" 1 "codes:['$GOOD_CODE']")"; expect_status "good code" 200
assert_js "good code" "b.rejectedCodes.length===0&&b.total<$(js 'b.total' "$work/cart-one.json")" "$work/b"
remember_token "$work/b"
emit_post "$f" "Code $GOOD_CODE: accepted, the total lower by 10 % of the product" "$CQ"
api_post "$CQ" "$demo_store" "$(cart_body "$ar_variant" 2 "codes:['$GOOD_CODE']")"; expect_status "tier and code" 200
assert_js "tier and code" "b.applied.some((a)=>a.kind==='quantity')&&b.rejectedCodes.some((r)=>r.code==='$GOOD_CODE'&&r.reason==='not_combinable')" "$work/b"
emit_post "$f" "Two pieces with code $GOOD_CODE: the tier applies and the code is refused (\`not_combinable\`, the offers do not stack by default)" "$CQ"
api_post "$CQ" "$second_store" "$(cart_body "$fr_variant" 1)"; expect_status "free delivery" 200
assert_js "free delivery" 'b.delivery.freeShipping===true&&b.delivery.price===0&&b.total===b.subtotal-b.discountTotal' "$work/b"
emit_post "$f" "The French store, under a free-delivery offer: delivery 0" "$CQ"
api_post "$CQ" "$demo_store" "$(cart_body "$en_variant" 1)"; expect_status "foreign variant" 200
assert_js "foreign variant" "b.available===false&&b.lineProblems.some((p)=>p.variantId==='$en_variant'&&p.reason==='not-available')&&b.quoteToken===null&&!/\\b(3200|3900)\\b/.test(JSON.stringify(b))" "$work/b"
emit_post "$f" "Another store's variant (the English store's), signed for the Arabic store: unavailable, no price, no token" "$CQ"
api_post "$CQ" "$demo_store" "$(vars "{lines:[{variantId:'$ar_variant',quantity:1}],phone:'$LANDLINE'}")"; expect_status "landline" 400
assert_js "landline" 'typeof b.code==="string"' "$work/b"
emit_post "$f" "A landline phone: 400 with a code only" "$CQ"

# --- storefront-relay.md --------------------------------------------------------------------------
f="$out/api/storefront-relay.md"
ORIGIN="Origin: http://$DEMO_HOST"
begin "$f" "Same-origin relay (/api/store/*)" "The browser never calls the api: the storefront relays its own pages' calls, names the store of the \`Host\` itself and signs the call (ADR 0008). A POST must come from the store's origin and carry a JSON body of at most 32 KiB without a query string; a refusal is answered before any api call, with an empty body. Upstream refusals reach the browser as \`{ code }\` only; quote answers keep the api's \`Date\` (token freshness, D3315)."
site_call POST /api/store/shipping-quote "$DEMO_HOST" "$(ship_body "$ALGIERS" false "$ar_product_id")" "$ORIGIN" "$json"
expect_status "relay shipping" 200; assert_js "relay shipping" 'b.resolved===true' "$work/b"
emit_site "$f" "Shipping quote from the store's origin" POST /api/store/shipping-quote
site_call POST /api/store/cart-quote "$DEMO_HOST" "$(cart_body "$ar_variant" 2 "storeId:'$en_store'")" "$ORIGIN" "$json"
expect_status "relay cart" 200
assert_js "relay cart" 'b.available===true&&b.applied.length>0' "$work/b"
command grep -qi '^date:' "$work/h" || fail "the relayed quote has no Date header"
remember_token "$work/b"
emit_site "$f" "Cart quote with a client \`storeId\` of another store: dropped, the host's store is priced (its tier applies)" POST /api/store/cart-quote
site_call POST /api/store/cart-quote "$DEMO_HOST" "$(cart_body "$ar_variant" 1)" 'Origin: https://evil.example' "$json"
expect_status "foreign origin" 403
emit_site "$f" "A foreign Origin: 403, empty" POST /api/store/cart-quote
site_call POST /api/store/cart-quote "$DEMO_HOST" "$(cart_body "$ar_variant" 1)" 'Sec-Fetch-Site: cross-site' "$json"
expect_status "cross-site" 403
emit_site "$f" "No Origin and Sec-Fetch-Site: cross-site: 403, empty" POST /api/store/cart-quote
site_call POST '/api/store/cart-quote?storeId=1' "$DEMO_HOST" "$(cart_body "$ar_variant" 1)" "$ORIGIN" "$json"
expect_status "query" 400
emit_site "$f" "A query string on a POST: 400, empty" POST '/api/store/cart-quote?storeId=1'
site_call POST /api/store/cart-quote "$DEMO_HOST" "$(cart_body "$ar_variant" 1)" "$ORIGIN" 'Content-Type: text/plain'
expect_status "text/plain" 415
emit_site "$f" "Content-Type text/plain: 415, empty" POST /api/store/cart-quote
big=$(node -e 'console.log(JSON.stringify({lines:[],pad:"x".repeat(60000)}))')
site_call POST /api/store/cart-quote "$DEMO_HOST" "$big" "$ORIGIN" "$json"
expect_status "too large" 413
SENT='{"lines":[],"pad":"x… (60,000 characters)"}'
emit_site "$f" "A 60 KB body: 413, empty (the body is read as a stream and cut at 53 KiB)" POST /api/store/cart-quote
cut_towns() { # The province bodies are long: the transcript keeps the first communes and says how many it cut.
  node -e '
const fs = require("fs"); const b = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
const cut = (p) => (Array.isArray(p.towns) && p.towns.length > 3 ? { ...p, towns: p.towns.slice(0, 3), townsCutByScript: p.towns.length - 3 } : p);
const out = Array.isArray(b) ? [...b.slice(0, 3).map(cut), { provincesCutByScript: b.length - 3 }] : cut(b);
fs.writeFileSync(process.argv[1], JSON.stringify(out));' "$work/b"
}
site_call GET /api/store/provinces "$DEMO_HOST" -
expect_status "provinces" 200; assert_js "provinces" "b.length>=58&&b.some((p)=>p.code==='$ALGIERS')" "$work/b"
cut_towns
emit_site "$f" "Provinces of the store (cut to 3 by the script)" GET /api/store/provinces
site_call GET "/api/store/provinces/$ALGIERS" "$DEMO_HOST" -
expect_status "Algiers relay" 200; assert_js "Algiers relay" 'b.towns.some((t)=>t.isStopdesk)' "$work/b"
cut_towns
emit_site "$f" "Algiers with its communes and their desk and home flags (cut to 3 communes by the script)" GET "/api/store/provinces/$ALGIERS"
site_call GET "/api/store/provinces/$ALGIERS?storeId=$en_store" "$DEMO_HOST" -
expect_status "foreign storeId" 400
emit_site "$f" "Another store's storeId: 400, empty, no api call" GET "/api/store/provinces/$ALGIERS?storeId=$en_store"

# --- storefront-orders.md -------------------------------------------------------------------------
f="$out/api/storefront-orders.md"
begin "$f" "POST /api/store/orders (local mock)" "Until the order intake of P3.S4, an order draft goes to the storefront's local mock (\`ORDER_SUBMIT_MODE=mock\`, refused outside development and test, D3309). It validates the draft, quotes its cart again and answers like the intake will: 201 with the quote's totals and \`mock: true\`, nothing persisted; a cart the fresh quote cannot order, or the test token \`mismatch\`, 409 with the fresh quote (the form's \"total changed\" path); an invalid draft 400 with a code."
site_call POST /api/store/cart-quote "$DEMO_HOST" "$(cart_body "$ar_variant" 2)" "$ORIGIN" "$json"
expect_status "draft quote" 200
token=$(js 'b.quoteToken' "$work/b"); quote_tokens+=("$token"); held_total=$(js 'b.total' "$work/b")
draft() { # draft <token> <phone>
  vars "{quoteToken:'$1',stopdesk:false,codes:[],deviceId:'$DEVICE_ID',pageMs:42000,formMs:31000,overweightFeeShown:0,orderClient:{name:'$BUYER_NAME',phone:'$2',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[{variantId:'$ar_variant',quantity:2}]}"
}
site_call POST /api/store/orders "$DEMO_HOST" "$(draft "$token" "$BUYER_PHONE")" "$ORIGIN" "$json"
expect_status "order" 201
assert_js "order" "b.mock===true&&b.status==='pending'&&b.total===$held_total" "$work/b"
emit_site "$f" "A draft carrying the token of the cart quote above: 201, the quote's total" POST /api/store/orders
site_call POST /api/store/orders "$DEMO_HOST" "$(draft mismatch "$BUYER_PHONE")" "$ORIGIN" "$json"
expect_status "mismatch" 409
assert_js "mismatch" "b.code==='QUOTE_MISMATCH'&&b.quote.total===$held_total" "$work/b"
remember_token "$work/b"
emit_site "$f" "The test token mismatch: 409 with the fresh quote" POST /api/store/orders
site_call POST /api/store/orders "$DEMO_HOST" "$(draft "$token" "$LANDLINE")" "$ORIGIN" "$json"
expect_status "landline order" 400
assert_js "landline order" 'typeof b.code==="string"' "$work/b"
emit_site "$f" "A landline phone: 400 with a code only" POST /api/store/orders
