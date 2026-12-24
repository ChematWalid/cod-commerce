# shellcheck shell=bash
# The API part of scripts/evidence/P5.S6.sh: the experimental flag over the three carriers, their accounts, NOEST's
# refusals, a ZR Express parcel and its signed webhooks, Maystro's products and orders, another business, and the fee on
# ZR Express's volumetric weight. Defines flag_carriers_api, connect_api, noest_api, zr_api, maystro_api, isolation_api,
# volumetric_api and write_carrier_facts. The synthetic carriers are P5.S6-carrier-stub.mjs.
# shortcut: the account, order and wait helpers come from P5.S4-api.sh, which only defines functions when sourced.
# shellcheck source=P5.S4-api.sh
. scripts/evidence/P5.S4-api.sh

# Hand-written, never credentials. ZR Express's webhook secret is the base64 form of a readable text.
ZR_KEY=synthetic-zr-key MAYSTRO_TOKEN=synthetic-maystro-token NOEST_GUID=synthetic-noest-guid NOEST_TOKEN=synthetic-noest-token
ZR_SIGNING_TEXT=synthetic-webhook-key-p5-s6
ZR_WEBHOOK_SECRET="whsec_$(printf '%s' "$ZR_SIGNING_TEXT" | base64)"
MAYSTRO_STORE=11111111-1111-4111-8111-111111111111
Q_UPDATE_STORE='mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { id defaultCarrierId defaultDeliveryFeeGroupId } }'

# connect_input <system> <name> <auto-validate> <fields-js>
connect_input() { vars "{system:'$1',name:'$2',autoValidate:$3,writeOpeningNote:false,openingAllowed:true,fields:$4}"; }
zr_input() { # zr_input <name> <login>: the login picks the synthetic carrier's behaviour
  connect_input zr-express "$1" true "{tenantId:'evidence-$2',apiKey:'$ZR_KEY',webhookSecret:'$ZR_WEBHOOK_SECRET'}"
}
maystro_input() { connect_input maystro "$1" false "{apiToken:'$MAYSTRO_TOKEN',storeId:'$MAYSTRO_STORE'}"; }
noest_input() { connect_input noest "$1" false "{userGuid:'$NOEST_GUID',apiToken:'$NOEST_TOKEN'}"; }

# masked <label>: the last answer holds none of what was typed, only whether it is set and its last characters.
masked() {
  assert_js "$1 is masked" 'Object.values(b.credentials).some((c)=>c.isSet)&&!/synthetic|evidence-|whsec_/.test(JSON.stringify(b))' "$work/b"
}
refused() { assert_js "$1" "b.code==='$2'" "$work/b"; }

# --- the flag ----------------------------------------------------------------------------------------------------------
STATUSES='b.families.flatMap((x)=>x.systems).filter((s)=>["zr-express","maystro","noest"].includes(s.key)).map((s)=>s.status).join()'

flag_carriers_api() {
  local f="$out/api/experimental-flag.md" key body
  local -A bodies=(['ZR Express']="$(zr_input 'Too early' ok)" [Maystro]="$(maystro_input 'Too early')" [NOEST]="$(noest_input 'Too early')")
  begin "$f" "The platform flag \`$FLAG_KEY\`" "No real account has confirmed these three carriers, so they connect only behind this flag, seeded off. The server enforces it; here staff open it for one business."
  begin "$out/api/carriers-catalogue.md" "GET /delivery/carriers/catalogue" "Every system with its status for the caller's business. An experimental one is \`coming_soon\` until the flag is on."
  transcript carriers-catalogue "Flag off: ZR Express, Maystro and NOEST are coming soon" GET /delivery/carriers/catalogue - 200
  assert_js "coming soon" "$STATUSES===\"coming_soon,coming_soon,coming_soon\"" "$work/b"
  for key in 'ZR Express' Maystro NOEST; do
    body=${bodies[$key]}
    transcript experimental-flag "Flag off, $key: 422" POST /delivery/carriers "$body" 422
    refused "$key with the flag off" carriers.system-unavailable
  done
  open_flag "$f" zr-express
  transcript carriers-catalogue "Flag on for this business: available, with their connect forms" GET /delivery/carriers/catalogue - 200
  assert_js available "$STATUSES===\"available,available,available\"" "$work/b"
  for key in 'ZR Express' Maystro NOEST; do
    body=${bodies[$key]}
    foreign experimental-flag "The other business is still refused, $key: 422" POST /delivery/carriers "$body" 422
    refused "$key for the other business" carriers.system-unavailable
  done
  reset_limits
}

# --- accounts ----------------------------------------------------------------------------------------------------------
connect_api() {
  begin "$out/api/connect-zr.md" "POST /delivery/carriers (ZR Express)" "Connects an account after one small signed read at the carrier. No answer holds a credential, only its last four characters at most."
  transcript connect-zr "The carrier accepts the sign-in: 201, prices pending" POST /delivery/carriers "$(zr_input 'ZR Alger' ok)" 201
  assert_js "connect ZR" 'b.credentialsUnchecked===false&&b.priceSync.pending===true&&b.credentials.webhookSecret.isSet' "$work/b"
  masked "ZR Express"
  keep_account zr; zr_webhook_key=$(js 'b.webhookKey' "$work/b")
  transcript connect-zr "The carrier refuses it: 422, nothing saved" POST /delivery/carriers "$(zr_input 'Wrong key' refused)" 422
  refused "refused ZR login" carriers.auth-failed
  transcript connect-zr "The carrier does not answer: saved, and marked as not checked" POST /delivery/carriers "$(zr_input 'ZR Oran' down)" 201
  assert_js "ZR unchecked" 'b.credentialsUnchecked===true&&b.connectOnly===undefined' "$work/b"
  masked "ZR Express unchecked"
  keep_account down
  transcript connect-zr "That account removed again: 204" DELETE "$(path_of down)" - 204

  begin "$out/api/connect-maystro.md" "POST /delivery/carriers (Maystro)" "The token is checked by reading the carrier's wilayas. The store id is no secret and is shown."
  transcript connect-maystro "The carrier accepts the token: 201" POST /delivery/carriers "$(maystro_input 'Maystro Alger')" 201
  assert_js "connect Maystro" 'b.credentialsUnchecked===false&&b.webhookKey===null&&b.priceSync===undefined' "$work/b"
  masked Maystro
  keep_account maystro
}

noest_api() {
  begin "$out/api/connect-noest.md" "POST /delivery/carriers (NOEST)" "NOEST has no public API document, so its account is only saved: \`connectOnly\`, and its sign-in is never checked."
  transcript connect-noest "Saved, not checked: 201" POST /delivery/carriers "$(noest_input 'NOEST Alger')" 201
  assert_js "connect NOEST" 'b.connectOnly===true&&b.credentialsUnchecked===true' "$work/b"
  masked NOEST
  keep_account noest

  local f="$out/api/noest-not-ready.md"
  begin "$f" "Sending with a NOEST account" "No parcel can be sent with it yet, so a dispatch refuses the order and a store may not default to it."
  new_order 'Lina Haddad' yes; ORDER_NOEST=$ORDER_ID NUMBER_NOEST=$ORDER_NUMBER
  transcript noest-not-ready "Dispatch: the order is refused as carrierNotReady" POST /orders/dispatch "$(dispatch_body "${ACCOUNTS[noest]}" "$ORDER_NOEST")" 202
  assert_js "NOEST dispatch" 'b.preflightFailures.length===1&&b.preflightFailures[0].reason==="carrierNotReady"' "$work/b"
  transcript noest-not-ready "The order is still Confirmed" GET "/orders/$ORDER_NOEST/detail" - 200
  assert_js "still confirmed" '/^confirmed$/i.test(b.status)' "$work/b"
  transcript noest-not-ready "It has no parcel" GET "/orders/$ORDER_NOEST/parcel" - 200
  assert_js "no parcel" 'b.parcel===null' "$work/b"
  gql "$Q_UPDATE_STORE" "$(vars "{id:'$demo_store',input:{defaultCarrierId:'${ACCOUNTS[noest]}'}}")" "$owner" "$demo"
  assert_js "NOEST as the default" 'b.errors?.[0]?.extensions.code==="tenancy.store-reference-not-found"' "$work/b"
  emit_gql "$f" "As the store's default carrier: refused" CHANNEL_DEMO
}

# --- ZR Express --------------------------------------------------------------------------------------------------------
zr_signature() { # zr_signature <id> <timestamp> <body>
  printf 'v1,%s' "$(printf '%s' "$1.$2.$3" | openssl dgst -sha256 -hmac "$ZR_SIGNING_TEXT" -binary | base64)"
}
zr_webhook() { # zr_webhook <title> <body> <signature> <status>, sent as $webhook_id at $webhook_at
  local path="/webhooks/zr-express/$zr_webhook_key"
  status=$(curl -sS -X POST -D "$work/h" -o "$work/b" --max-time 30 -H "$json" -H "svix-id: $webhook_id" \
    -H "svix-timestamp: $webhook_at" -H "svix-signature: $3" --data-binary "$2" -w '%{http_code}' "$api$path") || status=000
  expect_status "$1" "$4"
  SHOWN_HEADERS="$json"$'\n'"svix-id: $webhook_id"$'\n'"svix-timestamp: $webhook_at"$'\nsvix-signature: [REDACTED]' \
    SHOWN_BODY=$2 TITLE=$1 METHOD=POST URL="$api$path" KEEP_HEADERS=x-content-type-options \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$out/api/webhook-zr.md"
}

zr_api() {
  local f="$out/api/dispatch-zr.md" order tracking now body
  begin "$f" "POST /orders/dispatch with a ZR Express account" "One order, one parcel at the (synthetic) carrier. The account validates by itself, so the parcel is ready to ship."
  send_order 'Nour Belaid' "$f" zr
  order=$ORDER_ID
  rest GET "/orders/$order/parcel" - "$owner" "$demo"; expect_status "ZR parcel" 200
  tracking=$(js 'b.parcel.trackingNumber' "$work/b")
  [[ "$tracking" == ZR-SYN* ]] || fail "the tracking number is '$tracking'"
  emit_rest "$f" "The parcel, with the carrier's own number" GET "/orders/$order/parcel" -

  begin "$out/api/webhook-zr.md" "POST /webhooks/zr-express/:accountKey" "A status update signed over its id, its time and its body with the account's webhook secret. The worker applies it to the parcel with that tracking number."
  now=$(date -u '+%Y-%m-%dT%H:%M:%S.%3NZ') webhook_id=msg_synthetic_0001 webhook_at=$(date +%s)
  body=$(vars "{eventType:'parcel.state.updated',occurredAt:'$now',data:{trackingNumber:'$tracking',state:{name:'sortie_en_livraison'},isReturn:false,lastStateUpdateAt:'$now'}}")
  zr_webhook "A wrong signature: 401, nothing stored" "$body" "v1,$(printf 'A%.0s' {1..43})=" 401
  [[ "$(sql_one "SELECT count(*) FROM inbound_webhook WHERE \"accountId\" = '${ACCOUNTS[zr]}'")" == 0 ]] || fail "a webhook with a wrong signature was stored"
  zr_webhook "Signed: 200" "$body" "$(zr_signature "$webhook_id" "$webhook_at" "$body")" 200
  zr_webhook "The same again: 200, applied once" "$body" "$(zr_signature "$webhook_id" "$webhook_at" "$body")" 200
  wait_tracking "$order" out-for-delivery
  emit_rest "$out/api/webhook-zr.md" "The parcel after it" GET "/orders/tracking/$order" -
  [[ "$(sql_one "SELECT count(*) FROM parcel_event WHERE \"codOrderId\" = $order AND \"rawStatus\" = 'sortie_en_livraison'")" == 1 ]] || fail "the event was applied more than once"
}

# --- Maystro -----------------------------------------------------------------------------------------------------------
# Asked from the api's container: the synthetic carriers have no port on this host.
carrier_counts() {
  docker compose exec -T api node -e 'fetch("http://carrier:8790/__counts").then((r) => r.text()).then((t) => console.log(t))' >"$work/counts.json"
}

maystro_api() {
  local f="$out/api/dispatch-maystro.md" first second_order
  begin "$f" "POST /orders/dispatch with a Maystro account" "Maystro wants a product of its own for each variant. It is made at the first dispatch and reused by the next, one after the other here."
  send_order 'Karim Messaoudi' "$f" maystro
  first=$ORDER_ID
  send_order 'Samia Kaci' "$f" maystro
  second_order=$ORDER_ID
  transcript dispatch-maystro "The first parcel, with the carrier's own number" GET "/orders/$first/parcel" - 200
  assert_js "first Maystro parcel" 'b.parcel.trackingNumber.startsWith("MAY-SYN")' "$work/b"
  transcript dispatch-maystro "The second parcel" GET "/orders/$second_order/parcel" - 200
  assert_js "second Maystro parcel" 'b.parcel.trackingNumber.startsWith("MAY-SYN")' "$work/b"
  carrier_counts
  assert_js "one product, two orders" 'b["POST backend.maystro-delivery.com/api/stores/product/"]===1&&b["POST b.maystro-delivery.com/api/stores/orders/"]===2' "$work/counts.json"
  emit_cli "$f" "What the synthetic carrier was asked to make: one product, two orders" "GET http://carrier:8790/__counts (the two creates)" \
    "$(js 'Object.entries(b).filter(([k])=>k.startsWith("POST ")&&k.includes("maystro")).map(([k,n])=>k+"  "+n).sort().join("\n")' "$work/counts.json")"

  begin "$out/api/undispatch-maystro.md" "POST /orders/undispatch with a Maystro account" "The worker reads the order's history, since one a driver had is never cancelled, then aborts it at the carrier; the order is Confirmed again."
  undispatch_order undispatch-maystro "$second_order"
  transcript undispatch-maystro "The order after it" GET "/orders/$second_order/detail" - 200
  assert_js "confirmed again" '/^confirmed$/i.test(b.status)' "$work/b"
}

# --- another business --------------------------------------------------------------------------------------------------
isolation_api() {
  local key body
  begin "$out/api/isolation.md" "Another business on these accounts" "Every account id of the demo business answers the second business like an unknown one: 404."
  for key in zr maystro noest; do
    foreign isolation "Read: 404" GET "$(path_of "$key")" - 404
    refused "foreign read $key" carriers.account-not-found
    foreign isolation "Rename: 404" PATCH "$(path_of "$key")" '{"name":"Taken over"}' 404
    foreign isolation "Delete: 404" DELETE "$(path_of "$key")" - 404
  done
  body=$(dispatch_body "${ACCOUNTS[zr]}" "$ORDER_NOEST")
  foreign isolation "Dispatch with it: 404" POST /orders/dispatch "$body" 404
  refused "foreign dispatch" carriers.account-not-found
}

# --- volumetric weight -------------------------------------------------------------------------------------------------
# 30 x 30 x 40 cm is 7.2 kg at 5000 cm³ a kilogram: 3 started kilograms over an allowance of 5, at 50 DZD each.
VOLUMETRIC_ALLOWANCE=5 VOLUMETRIC_FEE=150

volumetric_api() {
  local f="$out/api/volumetric-weight.md" q input quote plain billed
  begin "$f" "POST /orders/quote with ZR Express's volumetric weight" "The carrier bills the larger of the real and the volumetric weight. A pricing option that charges overweight and names the account counts it once the account has a volumetric allowance."
  q='mutation ($id: ID!, $input: UpdateCatalogProductInput!) { updateCatalogProduct(id: $id, input: $input) { product { id } } }'
  gql "$q" "$(vars "{id:'$ar_product',input:{width:30,height:30,length:40}}")" "$owner" "$demo"; expect_ok "product size"
  emit_gql "$f" "The product measures 30 x 30 x 40 cm" CHANNEL_DEMO
  read_defaults
  input=$(group_vars 'Prix ZR' "${ACCOUNTS[zr]}")
  input=${input/'"chargeOverweight":false'/'"chargeOverweight":true'}
  gql "$Q_CREATE_GROUP" "$input" "$owner" "$demo"; expect_ok "ZR pricing option"
  group=$(js 'b.data.createDeliveryFeeGroup.id' "$work/b"); remember_id GROUP "$group"
  GQL_BODY='{"query":"mutation … createDeliveryFeeGroup","variables":{"input":{"name":"Prix ZR","carrierId":"'${ACCOUNTS[zr]}'","chargeOverweight":true,"overweightAllowanceKg":5,"overweightRate":50,"rates":"one row per wilaya, at the default prices"}}}'
  emit_gql "$f" "A pricing option that charges 50 DZD per kilogram over 5 kg" CHANNEL_DEMO
  # The carrier's prices first, so that both quotes start from the same one.
  wait_account zr 'b.priceSync.syncedAt!==null&&b.priceSync.problem===null&&!b.priceSync.pending'
  gql "$Q_UPDATE_STORE" "$(vars "{id:'$demo_store',input:{defaultDeliveryFeeGroupId:'$group'}}")" "$owner" "$demo"; expect_ok "default pricing option"
  emit_gql "$f" "The store uses it" CHANNEL_DEMO
  quote=$(vars "{storeId:'$demo_store',orderClient:{name:'Nour Belaid',phone:'+213555123456',wilayaCode:'16',communeOns:'1601',address:'1 Rue Didouche',deliveryType:'home'},orderItems:[{variantId:'$ar_variant',quantity:1}]}")
  transcript volumetric-weight "Without an allowance on the account: the delivery price alone" POST /orders/quote "$quote" 200
  plain=$(js 'b.shipping' "$work/b")
  transcript volumetric-weight "The account gets a volumetric allowance of $VOLUMETRIC_ALLOWANCE kg" PATCH "$(path_of zr)" "{\"volumetricAllowance\":$VOLUMETRIC_ALLOWANCE}" 200
  transcript volumetric-weight "The same quote: $VOLUMETRIC_FEE DZD more" POST /orders/quote "$quote" 200
  billed=$(js 'b.shipping' "$work/b")
  ((billed - plain == VOLUMETRIC_FEE)) || fail "the volumetric fee is $((billed - plain)), wanted $VOLUMETRIC_FEE"
}

# The last look at the synthetic carriers: only ZR Express's and Maystro's hosts were ever asked.
assert_noest_unasked() {
  carrier_counts
  assert_js "NOEST was never asked" 'Object.keys(b).length>0&&Object.keys(b).every((k)=>/^[A-Z]+ (api\.zrexpress\.app|(b|backend)\.maystro-delivery\.com)\//.test(k))' "$work/counts.json"
}

write_carrier_facts() {
  printf '{"channelToken":"%s","order":{"id":"%s","number":"%s"}}' "$demo" "$ORDER_NOEST" "$NUMBER_NOEST" >"$work/facts.json"
}
