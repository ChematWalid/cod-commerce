# shellcheck shell=bash
# The API part of scripts/evidence/P3.S4a.sh, sourced by it after the sign-ins: writes one checkout product to the Arabic
# and the English store over the Admin API, waits for the projection, then records the api's signed POST /store/orders
# (201, replay, 409 used, 409 mismatch, a held 201, 400, 404), the storefront relay's orders with Turnstile checked at the
# stub, the 429 of the quote bucket through the relay, the merchant's codOrders page and the stub's answers. Uses the
# driver's helpers and variables (owner, second_owner, demo, en, second, *_store, out, work, api, site); writes
# $work/stores.json for P3.S4a-screens.mjs and fills turnstile_tokens for the redaction check.

export ALGIERS=16
export BUYER_NAME='Amina Buyer' BUYER_PHONE=0555123456 BUYER_E164=+213555123456
export AR_PRODUCT_TITLE='قميص كتان للدفع عند الاستلام' EN_PRODUCT_TITLE='Linen shirt for cash on delivery'
export CHALLENGE_HOST=challenge.localhost TURNSTILE_ACTION=cod_submit STUB_URL=http://127.0.0.1:$STUB_HOST_PORT
export DEMO_STORE_ID=$demo_store EN_STORE_ID=$en_store
# The api's per-client-IP quote bucket holds 120 and refills 2 a second (STOREFRONT_QUOTE_IP_CAPACITY, D3302): the burst
# calls until the first 429, at most this many times.
QUOTE_BURST_MAX=400
# STOREFRONT_INTAKE_DEVICE_CAPACITY (D3410): the sixth submit of one device is held.
DEVICE_CAPACITY=5
# Documentation addresses (RFC 5737), so each signed call's IP bucket is nobody else's.
DIRECT_IP=192.0.2.10
BURST_IP=192.0.2.77
turnstile_tokens=()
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

asset_of() { # asset_of <png> <session> <channel> -> asset id
  upload "$Q_UPLOAD" "$1" image/png "$(basename "$1")" "$2" "$3"; expect_ok "upload $1"
  js 'b.data.uploadCatalogMedia.assetId' "$work/b"
}
checkout_product() { # checkout_product <title> <option-group> <small> <large> <sku> <session> <channel> -> product id
  local sand navy
  sand=$(asset_of "$work/sand.png" "$6" "$7"); navy=$(asset_of "$work/navy.png" "$6" "$7")
  gql "$Q_CREATE_PRODUCT" "$(vars "{input:{title:'$1',status:'active',price:3200,oldPrice:3900,sku:'$5',assetIds:['$sand','$navy'],featuredAssetId:'$sand',optionGroups:[{name:'$2',values:['$3','$4']}]}}")" "$6" "$7"
  expect_ok "create product $1"
  js 'b.data.createCatalogProduct.product.id' "$work/b"
}

# --- catalog -----------------------------------------------------------------------------------------
ar_product=$(checkout_product "$AR_PRODUCT_TITLE" 'المقاس' 'صغير' 'كبير' EV4-AR-SHIRT "$owner" "$demo")
en_product=$(checkout_product "$EN_PRODUCT_TITLE" Size Small Large EV4-EN-SHIRT "$owner" "$en")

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

product_page() { # product_page <list-json> <name|-> <store-id> <out-json>: the store's product page read signed
  local slug
  slug=$(js "encodeURIComponent(('$2'==='-'?b.items[0]:b.items.find((p)=>p.name==='$2')).slug)" "$1")
  api_get "/store/product/$slug" "$3"; expect_status "product $slug" 200
  command cp "$work/b" "$4"
}
product_page "$work/demo-list.json" "$AR_PRODUCT_TITLE" "$demo_store" "$work/ar-product.json"
product_page "$work/en-list.json" "$EN_PRODUCT_TITLE" "$en_store" "$work/en-product.json"
product_page "$work/demo-list.json" "$AR_PRODUCT_TITLE" "$demo_store" "$work/ar-product.json"
product_page "$work/en-list.json" "$EN_PRODUCT_TITLE" "$en_store" "$work/en-product.json"
ar_product_id=$(js 'b.id' "$work/ar-product.json"); ar_variant=$(js 'b.variants[0].id' "$work/ar-product.json")
en_product_id=$(js 'b.id' "$work/en-product.json"); en_variant=$(js 'b.variants[0].id' "$work/en-product.json")
assert_js "the Arabic product's two sizes" 'b.variants.length===2' "$work/ar-product.json"

# Algiers as the store offers it, and one of its communes with a desk.
api_get "/store/provinces/code/$ALGIERS?storeId=$demo_store" "$demo_store"; expect_status "Algiers" 200
desk_town=$(js 'String(b.towns.find((t)=>t.isStopdesk&&t.isHomeDelivery).codeOns)' "$work/b")
[[ "$desk_town" =~ ^[0-9]+$ ]] || fail "Algiers has no commune with a desk"

# The stores the screens visit (the store ids are what the stub's answers carry as cdata).
node -e '
const fs = require("fs");
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const store = (key, host, name, locale, storeId, product, title) => ({
  key, host, name, locale, storeId, dir: locale === "ar" ? "rtl" : "ltr", productSlug: product.slug, productName: title,
});
fs.writeFileSync(process.argv[3], JSON.stringify({
  algiers: process.env.ALGIERS, buyer: { name: process.env.BUYER_NAME, phone: process.env.BUYER_PHONE },
  challengeHost: process.env.CHALLENGE_HOST, stubUrl: process.env.STUB_URL, action: process.env.TURNSTILE_ACTION,
  stores: [
    store("ar", process.env.DEMO_HOST, process.env.DEMO_NAME, "ar", process.env.DEMO_STORE_ID, read(process.argv[1]), process.env.AR_PRODUCT_TITLE),
    store("en", process.env.EN_HOST, process.env.EN_NAME, "en", process.env.EN_STORE_ID, read(process.argv[2]), process.env.EN_PRODUCT_TITLE),
  ],
}, null, 2));' "$work/ar-product.json" "$work/en-product.json" "$work/stores.json"
export EV_STORES_JSON=$work/stores.json

# --- request bodies --------------------------------------------------------------------------------
cart_body() { # cart_body <variant-id> <quantity>
  vars "{lines:[{variantId:'$1',quantity:$2}],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'$BUYER_E164'}"
}
device_id() { printf '00000000-0000-4000-8000-%012d' "$1"; } # a fixed synthetic device id
draft() { # draft <quote-token> <device-number> <quantity> [turnstile-token]
  vars "{quoteToken:'$1',stopdesk:false,codes:[],deviceId:'$(device_id "$2")',pageMs:42000,formMs:31000,overweightFeeShown:0,${4:+turnstileToken:'$4',}orderClient:{name:'$BUYER_NAME',phone:'$BUYER_PHONE',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[{variantId:'$ar_variant',quantity:$3}]}"
}
direct_token() { # direct_token <quantity>: a quote token of the Arabic store's variant, from the api, signed
  api_post /store/cart-quote "$demo_store" "$(cart_body "$ar_variant" "$1")" "$DIRECT_IP"
  expect_status "cart quote" 200
  assert_js "cart quote" 'b.available===true&&typeof b.quoteToken==="string"' "$work/b"
  js 'b.quoteToken' "$work/b"
}
remember_token() { # remember_token <json-file>: a quote token inside an answer, for the redaction check
  local token
  token=$(js 'b.quoteToken ?? (b.quote && b.quote.quoteToken) ?? ""' "$1")
  [[ -n "$token" && "$token" != null ]] && quote_tokens+=("$token")
  return 0
}

Q_COD_ORDERS_COUNT='query ($first: Int) { codOrders(first: $first) { items { orderNumber } } }'

# --- store-orders.md ---------------------------------------------------------------------------------
reset_limits
f="$out/api/store-orders.md"
OR=/store/orders
begin "$f" "POST /store/orders" "The order intake (D3402): a signed call (the store is the one the signature names, never a body field) carrying the draft and the quote token of its cart. The answer is 201 with the pending order and its number, 409 \`QUOTE_MISMATCH\` with a fresh quote when the token no longer matches the cart or the prices, 409 \`QUOTE_USED\` for a token already spent, 400 \`{ code }\` for a draft off the contract. A held intake (a device past its bucket, a refused Turnstile token) answers the same 201 with \`track: null\`, no number and no order."
gql "$Q_COD_ORDERS_COUNT" "$(vars "{first:100}")" "$owner" "$demo"; expect_ok "baseline"
baseline_orders=$(js 'b.data.codOrders.items.length' "$work/b")
t1=$(direct_token 2); quote_tokens+=("$t1"); quoted_total=$(js 'b.total' "$work/b")
api_post "$OR" "$demo_store" "$(draft "$t1" 1 2)" "$DIRECT_IP"; expect_status "order" 201
assert_js "order" "b.status==='pending'&&/^#[0-9]{8}\$/.test(b.track)&&b.total===$quoted_total&&b.orderItems[0].quantity===2&&b.orderClient.phone==='$BUYER_E164'" "$work/b"
first_id=$(js 'b.id' "$work/b"); first_track=$(js 'b.track' "$work/b")
emit_post "$f" "A draft with the token of its cart quote: 201, the pending order and its number (the quote's total)" "$OR"
api_post "$OR" "$demo_store" "$(draft "$t1" 1 2)" "$DIRECT_IP"; expect_status "replay" 201
assert_js "replay" "b.id==='$first_id'&&b.track==='$first_track'" "$work/b"
emit_post "$f" "The same token from the same device again (a double tap): the same 201, no second order" "$OR"
api_post "$OR" "$demo_store" "$(draft "$t1" 2 2)" "$DIRECT_IP"; expect_status "used" 409
assert_js "used" 'b.code==="QUOTE_USED"' "$work/b"
emit_post "$f" "The same token from another device: 409 QUOTE_USED" "$OR"
t2=$(direct_token 1); quote_tokens+=("$t2")
api_post "$OR" "$demo_store" "$(draft "$t2" 3 2)" "$DIRECT_IP"; expect_status "mismatch" 409
assert_js "mismatch" 'b.code==="QUOTE_MISMATCH"&&b.quote.available===true&&b.quote.total>0&&b.quote.lines[0].quantity===2' "$work/b"
remember_token "$work/b"
emit_post "$f" "A draft of two pieces under the token of a one-piece quote: 409 QUOTE_MISMATCH with the fresh quote of the two pieces" "$OR"
held_tracks=()
for n in 1 2 3 4 5 6; do
  tn=$(direct_token 1); quote_tokens+=("$tn")
  api_post "$OR" "$demo_store" "$(draft "$tn" 4 1)" "$DIRECT_IP"; expect_status "device submit $n" 201
  if ((n <= DEVICE_CAPACITY)); then
    assert_js "device submit $n" '/^#[0-9]{8}$/.test(b.track)' "$work/b"; held_tracks+=("$(js 'b.track' "$work/b")")
  fi
done
assert_js "held" 'b.track===null&&b.status==="pending"&&b.total>0' "$work/b"
emit_post "$f" "The sixth submit of one device (the first $DEVICE_CAPACITY answered 201 and took ${held_tracks[*]}): held, the same 201 with \`track: null\`, no number" "$OR"
api_post "$OR" "$demo_store" '{}'  "$DIRECT_IP"; expect_status "empty draft" 400
assert_js "empty draft" 'b.code==="order.invalid-draft"' "$work/b"
emit_post "$f" "An empty draft: 400 with a code only" "$OR"
api_post "$OR" unsigned "$(draft "$t2" 3 1)"; expect_status "unsigned" 404
emit_post "$f" "Unsigned: 404, as if the route did not exist" "$OR"
direct_orders=6 # t1 and the first five of the device

# --- storefront-relay-orders.md ----------------------------------------------------------------------
reset_limits
f="$out/api/storefront-relay-orders.md"
ORIGIN="Origin: http://$DEMO_HOST"
PASS_ANSWER="{\"success\":true,\"hostname\":\"$CHALLENGE_HOST\",\"action\":\"$TURNSTILE_ACTION\",\"cdata\":\"$demo_store\",\"error-codes\":[]}"
FAIL_ANSWER='{"success":false,"error-codes":["invalid-input-response"]}'
stub_answer() { # stub_answer <json>: what the stub answers to the next checks
  [[ "$(curl -sS --max-time 10 -X POST -H "$json" --data "$1" -w '%{http_code}' -o /dev/null "$STUB_URL/__answer")" == 200 ]] || fail "the stub refused its answer"
}
relay_token() { # relay_token: a quote token of the Arabic store's variant, through the relay
  site_call POST /api/store/cart-quote "$DEMO_HOST" "$(cart_body "$ar_variant" 1)" "$ORIGIN" "$json"
  expect_status "relayed cart quote" 200
  js 'b.quoteToken' "$work/b"
}
begin "$f" "POST /api/store/orders (the storefront relay)" "The browser posts the draft to its own storefront, which names the store of the \`Host\` itself, signs the call and relays the api's answer (ADR 0008, D3425): a 201 or 202 only in the contract's shape, a 409 only as a mismatch or a spent token, a 429 empty with its \`Retry-After\`. The checkout's Turnstile token rides in the draft; the api checks it at siteverify (here the local stub) and holds the order when the check fails, without telling the buyer."
stub_answer "$PASS_ANSWER"
tok_pass=EVIDENCE-TS-PASS-0001; tok_fail=EVIDENCE-TS-FAIL-0002; turnstile_tokens+=("$tok_pass" "$tok_fail")
t=$(relay_token); quote_tokens+=("$t")
site_call POST /api/store/orders "$DEMO_HOST" "$(draft "$t" 5 1 "$tok_pass")" "$ORIGIN" "$json"; expect_status "relay order" 201
assert_js "relay order" '/^#[0-9]{8}$/.test(b.track)&&b.status==="pending"' "$work/b"
passed_track=$(js 'b.track' "$work/b")
emit_site "$f" "A draft with a Turnstile token the stub passes (hostname, action and store as cdata): 201 with the order number" POST /api/store/orders
stub_answer "$FAIL_ANSWER"
t=$(relay_token); quote_tokens+=("$t")
site_call POST /api/store/orders "$DEMO_HOST" "$(draft "$t" 6 1 "$tok_fail")" "$ORIGIN" "$json"; expect_status "relay held" 201
assert_js "relay held" 'b.track===null&&b.status==="pending"' "$work/b"
emit_site "$f" "A draft with a token the stub refuses: held, the same 201 with \`track: null\` (the buyer reads the normal thank-you page)" POST /api/store/orders
t=$(relay_token); quote_tokens+=("$t")
site_call POST /api/store/orders "$DEMO_HOST" "$(draft "$t" 7 1)" "$ORIGIN" "$json"; expect_status "relay no token" 201
assert_js "relay no token" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
missing_track=$(js 'b.track' "$work/b")
emit_site "$f" "A draft without a token (an in-app browser that never loaded the challenge): accepted, recorded as \`TURNSTILE_MISSING\` (D3413, see codOrders)" POST /api/store/orders
site_call POST /api/store/orders "$DEMO_HOST" '{}' "$ORIGIN" "$json"; expect_status "relay empty" 400
assert_js "relay empty" 'typeof b.code==="string"' "$work/b"
emit_site "$f" "An empty draft: 400 with a code only" POST /api/store/orders
# The burst: the quote bucket of the client address (120, refilling 2 a second) answers 429 through the relay (the edge's CF-Connecting-IP names the client), as a
# flash sale's would; the last answer is written as curl -D would.
printf '%s' "$(cart_body "$ar_variant" 1)" >"$work/req.json"
B="$work/req.json" BURST_IP="$BURST_IP" HOSTH="$DEMO_HOST" ORIGINH="http://$DEMO_HOST" PORT="$STOREFRONT_HOST_PORT" N="$QUOTE_BURST_MAX" node -e '
const fs = require("fs");
const http = require("http");
const e = process.env;
const body = fs.readFileSync(e.B);
const post = () => new Promise((resolve, reject) => {
  const request = http.request({ host: "127.0.0.1", port: Number(e.PORT), path: "/api/store/cart-quote", method: "POST",
    headers: { Host: e.HOSTH, Origin: e.ORIGINH, "CF-Connecting-IP": e.BURST_IP, "Content-Type": "application/json", "Content-Length": body.length } }, (response) => {
    const chunks = [];
    response.on("data", (c) => chunks.push(c));
    response.on("end", () => resolve({ response, body: Buffer.concat(chunks) }));
  });
  request.on("error", reject);
  request.end(body);
});
(async () => {
  const statuses = [];
  let last;
  for (let i = 0; i < Number(e.N); i++) {
    last = await post();
    statuses.push(last.response.statusCode);
    if (last.response.statusCode !== 200) break;
  }
  if (statuses.slice(0, -1).some((s) => s !== 200) || statuses.length < 121) throw new Error("the burst was refused early: " + statuses.join(","));
  const lines = [`HTTP/1.1 ${last.response.statusCode} ${last.response.statusMessage}`, ...Object.entries(last.response.headers).map(([k, v]) => `${k}: ${v}`)];
  fs.writeFileSync(process.argv[1], lines.join("\r\n") + "\r\n\r\n");
  fs.writeFileSync(process.argv[2], last.body);
  console.log(last.response.statusCode + " " + statuses.length);
})().catch((error) => { console.error(error); process.exit(1); });' "$work/h" "$work/b" >"$work/burst.status" || fail "the relay burst failed"
read -r status RELAY_BURST <"$work/burst.status"; expect_status "relay burst" 429
command grep -qiE '^retry-after: [0-9]+' "$work/h" || fail "the relayed 429 has no whole-seconds Retry-After"
[[ ! -s "$work/b" ]] || fail "the relayed 429 has a body"
SITE_SHOWN="Host: $DEMO_HOST"$'\n'"$ORIGIN"$'\nCF-Connecting-IP: '"$BURST_IP"$'\n'"$json"; SENT=$(command cat "$work/req.json")
emit_site "$f" "Call $RELAY_BURST of the cart quote from one client address within a minute (the first $((RELAY_BURST - 1)) answered 200): 429, empty, with the api's \`Retry-After\` passed on" POST /api/store/cart-quote
reset_limits

# --- admin-cod-orders.md -----------------------------------------------------------------------------
f="$out/api/admin-cod-orders.md"
Q_COD_ORDERS='query ($storeId: String, $status: String, $after: String, $first: Int) { codOrders(storeId: $storeId, status: $status, after: $after, first: $first) { items { orderNumber status storeId wilayaCode communeOns deliveryType phoneE164 customerName itemCount total discountTotal hasDiscount source channel signals isSpam } nextCursor } }'
emit_gql() { # emit_gql <file> <title> <channel-token>: the last gql call, its session token redacted
  SHOWN_HEADERS="$json"$'\nAuthorization: Bearer [REDACTED]\nvendure-token: '"$3" SHOWN_BODY=$GQL_BODY TITLE=$2 METHOD=POST URL="$api/admin-api?languageCode=en" \
    KEEP_HEADERS=date node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
begin "$f" "Admin API codOrders" "The merchant's list of COD orders (D3419): the \`cod_order\` read model, newest first, a keyset cursor (\`after\` is the previous page's \`nextCursor\`), an optional status and store, and the signals each order was recorded with. A merchant reads their own business only; a store of another business is refused. Orders held at intake are not in it."
expected_orders=$((baseline_orders + direct_orders + 2))
deadline=$((SECONDS + 60))
while :; do
  gql "$Q_COD_ORDERS" "$(vars "{first:100}")" "$owner" "$demo"
  [[ "$(js "b.data&&b.data.codOrders.items.length" "$work/b")" == "$expected_orders" ]] && break
  ((SECONDS < deadline)) || fail "codOrders lists $(js 'b.data ? b.data.codOrders.items.length : JSON.stringify(b.errors)' "$work/b") orders, wanted $expected_orders"
  sleep 3
done
expect_ok "codOrders all"
assert_js "codOrders all" "b.data.codOrders.nextCursor===null&&b.data.codOrders.items.every((o)=>o.status==='Pending'&&o.storeId==='$demo_store'&&o.channel==='storefront'&&o.phoneE164==='$BUYER_E164')&&b.data.codOrders.items[0].orderNumber>b.data.codOrders.items[1].orderNumber" "$work/b"
assert_js "signals" "b.data.codOrders.items.find((o)=>o.orderNumber==='$missing_track').signals.includes('TURNSTILE_MISSING')&&!b.data.codOrders.items.find((o)=>o.orderNumber==='$passed_track').signals.includes('TURNSTILE_MISSING')" "$work/b"
assert_js "no held order listed" "b.data.codOrders.items.length===$expected_orders" "$work/b"
emit_gql "$f" "All $expected_orders orders of the Arabic store, newest first (the held submits are not orders; $missing_track carries TURNSTILE_MISSING, $passed_track passed its check)" "$demo"
gql "$Q_COD_ORDERS" "$(vars "{first:3}")" "$owner" "$demo"; expect_ok "page 1"
assert_js "page 1" 'b.data.codOrders.items.length===3&&typeof b.data.codOrders.nextCursor==="string"' "$work/b"
cursor=$(js 'b.data.codOrders.nextCursor' "$work/b"); remember "COD_ORDERS_CURSOR" "$cursor"
emit_gql "$f" "First page of 3, with its \`nextCursor\`" "$demo"
gql "$Q_COD_ORDERS" "$(vars "{first:3,after:'$cursor'}")" "$owner" "$demo"; expect_ok "page 2"
assert_js "page 2" 'b.data.codOrders.items.length===3' "$work/b"
emit_gql "$f" "The next 3 after that cursor" "$demo"
gql "$Q_COD_ORDERS" "$(vars "{status:'Cancelled',first:3}")" "$owner" "$demo"; expect_ok "status"
assert_js "status" 'b.data.codOrders.items.length===0&&b.data.codOrders.nextCursor===null' "$work/b"
emit_gql "$f" "The status filter: no Cancelled order" "$demo"
gql "$Q_COD_ORDERS" "$(vars "{first:100}")" "$second_owner" "$second"; expect_ok "other business"
assert_js "other business" 'b.data.codOrders.items.length===0' "$work/b"
emit_gql "$f" "The other business's owner reading the same page on their own store: none of the Arabic store's orders" "$second"
gql "$Q_COD_ORDERS" "$(vars "{storeId:'$second_store',first:100}")" "$owner" "$demo"
assert_js "foreign store" '!b.data||b.data.codOrders===null||b.errors' "$work/b"
emit_gql "$f" "The Arabic store's owner naming the other business's store: refused" "$demo"

# --- siteverify-stub.md ------------------------------------------------------------------------------
f="$out/api/siteverify-stub.md"
STUB_INTERNAL="${TURNSTILE_SITEVERIFY_URL%/siteverify}"
begin "$f" "The siteverify stub (TURNSTILE_SITEVERIFY_URL)" "A local stand-in for Turnstile's siteverify (D3431), run in the stack's network: the api posts \`secret\` and \`response\` to it as it would to Cloudflare. Cloudflare's published test secret answers hostname \`example.com\` and no action, which the intake's check (the challenge page's host, \`cod_submit\`, the store as \`cdata\`) refuses, so the stub answers what a genuine token of the challenge page and the store would report, and, like the real one, refuses a token it has already checked (tokens are single-use). Secrets and tokens are not printed; the stub keeps their lengths only."
stub_call() { # stub_call <method> <path> <content-type|-> <body|->: a call to the stub from the host, shown as the api would make it
  local -a args=(-sS -X "$1" -D "$work/h" -o "$work/b" --max-time 10)
  SENT=-
  if [[ "$4" != - ]]; then printf '%s' "$4" >"$work/req.json"; args+=(-H "Content-Type: $3" --data-binary "@$work/req.json"); fi
  status=$(curl "${args[@]}" -w '%{http_code}' "$STUB_URL$2") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from the stub"
}
emit_stub() { # emit_stub <title> <method> <path> [shown-headers] [shown-body]
  SHOWN_HEADERS=${4:-} SHOWN_BODY=${5:--} TITLE=$1 METHOD=$2 URL="$STUB_INTERNAL$3" node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$f"
}
tok_a=EVIDENCE-STUB-0001; tok_b=EVIDENCE-STUB-0002; turnstile_tokens+=("$tok_a" "$tok_b")
FORM="Content-Type: application/x-www-form-urlencoded"
stub_answer "$PASS_ANSWER"
stub_call POST /siteverify application/x-www-form-urlencoded "secret=$TURNSTILE_SECRET_KEY&response=$tok_a"; expect_status "stub pass" 200
assert_js "stub pass" "b.success===true&&b.hostname==='$CHALLENGE_HOST'&&b.action==='$TURNSTILE_ACTION'&&b.cdata==='$demo_store'" "$work/b"
emit_stub "A check of a token while the stub answers success: the challenge page's host, the flow and the store as cdata" POST /siteverify "$FORM" 'secret=[REDACTED]&response=[REDACTED]'
stub_call POST /siteverify application/x-www-form-urlencoded "secret=$TURNSTILE_SECRET_KEY&response=$tok_a"; expect_status "stub duplicate" 200
assert_js "stub duplicate" 'b.success===false&&b["error-codes"][0]==="timeout-or-duplicate"' "$work/b"
emit_stub "The same token again: refused, as the real one refuses a spent token" POST /siteverify "$FORM" 'secret=[REDACTED]&response=[REDACTED]'
stub_answer "$FAIL_ANSWER"
stub_call POST /siteverify application/x-www-form-urlencoded "secret=$TURNSTILE_SECRET_KEY&response=$tok_b"; expect_status "stub refusal" 200
assert_js "stub refusal" 'b.success===false&&b["error-codes"][0]==="invalid-input-response"' "$work/b"
emit_stub "A check of another token while the stub answers a refusal" POST /siteverify "$FORM" 'secret=[REDACTED]&response=[REDACTED]'
stub_call GET /__seen - -; expect_status "stub seen" 200
secret_length=${#TURNSTILE_SECRET_KEY}
assert_js "stub seen" "b.length===5&&b[0].tokenLength===${#tok_pass}&&b[0].secretLength===$secret_length&&b[1].tokenLength===${#tok_fail}&&b.slice(0,2).every((c)=>c.duplicate===false)&&b[3].duplicate===true" "$work/b"
emit_stub "What the stub recorded: the api's two checks of the relayed drafts (the first two lines, with the length of our test secret), then the three calls above. Lengths only, never the values" GET /__seen
stub_answer "$PASS_ANSWER"
