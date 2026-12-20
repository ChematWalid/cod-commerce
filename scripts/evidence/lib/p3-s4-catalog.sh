# shellcheck shell=bash
# The checkout catalogue and request bodies of the P3.S4 evidence scripts (from P3.S4b on; P3.S4a-api.sh carries the
# same inline): one checkout product with two sizes in the Arabic and the English store, written over the Admin API and
# waited for in the projection; Algiers and one of its communes with a desk; $work/stores.json for the screens; quote
# tokens from the api or the relay; draft and cart bodies; the siteverify stub's answer. Sourced after lib/p3-s4-http.sh
# and `ev_signins`; `ev_catalog` sets ar_product (the Arabic product's id), ar_variant, en_variant and desk_town and exports EV_STORES_JSON.

export ALGIERS=16
export BUYER_NAME='Amina Buyer' BUYER_PHONE=0555123456 BUYER_E164=+213555123456
export AR_PRODUCT_TITLE='قميص كتان للدفع عند الاستلام' EN_PRODUCT_TITLE='Linen shirt for cash on delivery'
export CHALLENGE_HOST=challenge.localhost TURNSTILE_ACTION=cod_submit
turnstile_tokens=()
quote_tokens=()

make_png() { # make_png <file> <r> <g> <b>: a synthetic 480 px square with a lighter centre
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

MULTIPART_MAP='{"0":["variables.file"]}'
upload() { # upload <query> <file> <type> <name> <session> <channel>
  local operations
  operations=$(Q="$1" node -e 'console.log(JSON.stringify({query:process.env.Q,variables:{file:null}}))')
  status=$(curl -sS -X POST -D "$work/h" -o "$work/b" --max-time 60 -H "Authorization: Bearer $5" -H "vendure-token: $6" \
    -H 'apollo-require-preflight: true' -F "operations=$operations" -F "map=$MULTIPART_MAP" \
    -F "0=@$2;type=$3;filename=$4" -w '%{http_code}' "$api/admin-api?languageCode=en") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api (upload)"
}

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

wait_listed() { # wait_listed <store-id> <assertion over b.items> <label>: the projection, filled by the worker (D3205)
  local deadline=$((SECONDS + PROJECTION_WAIT_SECONDS))
  while :; do
    api_get '/store/products?take=50' "$1"
    [[ "$status" == 200 && "$(js "$2" "$work/b")" == true ]] && return 0
    ((SECONDS < deadline)) || fail "$3: the projection lists $(command head -c 600 "$work/b") after ${PROJECTION_WAIT_SECONDS}s"
    sleep 4
  done
}
product_page() { # product_page <list-json> <name> <store-id> <out-json>: the store's product page read signed
  local slug
  slug=$(js "encodeURIComponent(b.items.find((p)=>p.name==='$2').slug)" "$1")
  api_get "/store/product/$slug" "$3"; expect_status "product $slug" 200
  command cp "$work/b" "$4"
}

ev_catalog() {
  make_png "$work/sand.png" 194 160 110
  make_png "$work/navy.png" 40 60 110
  ar_product=$(checkout_product "$AR_PRODUCT_TITLE" 'المقاس' 'صغير' 'كبير' EV4B-AR-SHIRT "$owner" "$demo")
  checkout_product "$EN_PRODUCT_TITLE" Size Small Large EV4B-EN-SHIRT "$owner" "$en" >/dev/null
  wait_listed "$demo_store" "b.items.some((p)=>p.name==='$AR_PRODUCT_TITLE')" "Arabic store"
  command cp "$work/b" "$work/demo-list.json"
  wait_listed "$en_store" "b.items.some((p)=>p.name==='$EN_PRODUCT_TITLE')" "English store"
  command cp "$work/b" "$work/en-list.json"
  product_page "$work/demo-list.json" "$AR_PRODUCT_TITLE" "$demo_store" "$work/ar-product.json"
  product_page "$work/en-list.json" "$EN_PRODUCT_TITLE" "$en_store" "$work/en-product.json"
  ar_variant=$(js 'b.variants[0].id' "$work/ar-product.json"); en_variant=$(js 'b.variants[0].id' "$work/en-product.json")
  assert_js "the Arabic product's two sizes" 'b.variants.length===2' "$work/ar-product.json"
  api_get "/store/provinces/code/$ALGIERS?storeId=$demo_store" "$demo_store"; expect_status "Algiers" 200
  desk_town=$(js 'String(b.towns.find((t)=>t.isStopdesk&&t.isHomeDelivery).codeOns)' "$work/b")
  [[ "$desk_town" =~ ^[0-9]+$ ]] || fail "Algiers has no commune with a desk"
  STUB_URL=http://127.0.0.1:$STUB_HOST_PORT DEMO_STORE_ID=$demo_store EN_STORE_ID=$en_store node -e '
const fs = require("fs");
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const e = process.env;
const store = (key, host, name, locale, storeId, product, title) => ({
  key, host, name, locale, storeId, dir: locale === "ar" ? "rtl" : "ltr", productSlug: product.slug, productName: title,
});
fs.writeFileSync(process.argv[3], JSON.stringify({
  algiers: e.ALGIERS, buyer: { name: e.BUYER_NAME, phone: e.BUYER_PHONE },
  challengeHost: e.CHALLENGE_HOST, stubUrl: e.STUB_URL, action: e.TURNSTILE_ACTION,
  stores: [
    store("ar", e.DEMO_HOST, e.DEMO_NAME, "ar", e.DEMO_STORE_ID, read(process.argv[1]), e.AR_PRODUCT_TITLE),
    store("en", e.EN_HOST, e.EN_NAME, "en", e.EN_STORE_ID, read(process.argv[2]), e.EN_PRODUCT_TITLE),
  ],
}, null, 2));' "$work/ar-product.json" "$work/en-product.json" "$work/stores.json"
  export EV_STORES_JSON=$work/stores.json
}

# --- request bodies ----------------------------------------------------------------------------------------------
cart_body() { # cart_body <variant-id> <quantity>
  vars "{lines:[{variantId:'$1',quantity:$2}],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'$BUYER_E164'}"
}
device_id() { printf '00000000-0000-4000-8000-%012d' "$1"; } # a fixed synthetic device id
draft() { # draft <quote-token> <device-number> <quantity> [turnstile-token]: an order of the Arabic store's variant
  vars "{quoteToken:'$1',stopdesk:false,codes:[],deviceId:'$(device_id "$2")',pageMs:42000,formMs:31000,overweightFeeShown:0,${4:+turnstileToken:'$4',}orderClient:{name:'$BUYER_NAME',phone:'$BUYER_PHONE',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[{variantId:'$ar_variant',quantity:$3}]}"
}
direct_token() { # direct_token <client-ip>: a quote token of one piece of the Arabic store's variant, from the api, signed
  api_post /store/cart-quote "$demo_store" "$(cart_body "$ar_variant" 1)" "$1"
  expect_status "cart quote" 200
  assert_js "cart quote" 'b.available===true&&typeof b.quoteToken==="string"' "$work/b"
  js 'b.quoteToken' "$work/b"
}
relay_token() { # relay_token <client-ip>: the same through the Arabic store's relay
  site_call POST /api/store/cart-quote "$DEMO_HOST" "$(cart_body "$ar_variant" 1)" "Origin: http://$DEMO_HOST" "$json" "CF-Connecting-IP: $1"
  expect_status "relayed cart quote" 200
  js 'b.quoteToken' "$work/b"
}
stub_answer() { # stub_answer <json>: what the siteverify stub answers to the next checks
  [[ "$(curl -sS --max-time 10 -X POST -H "$json" --data "$1" -w '%{http_code}' -o /dev/null "http://127.0.0.1:$STUB_HOST_PORT/__answer")" == 200 ]] ||
    fail "the stub refused its answer"
}
pass_answer() { printf '{"success":true,"hostname":"%s","action":"%s","cdata":"%s","error-codes":[]}' "$CHALLENGE_HOST" "$TURNSTILE_ACTION" "$1"; }
