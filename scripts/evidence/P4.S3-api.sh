# shellcheck shell=bash
# The API part of scripts/evidence/P4.S3.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): the order
# detail and its agent upsell, edit and edit preview, manual discounts, the buyer's contact, custom fields, the buyer's
# history, create and duplicate with their idempotency key, and the other business's owner. Called as the demo store's
# owner with the Admin session. Uses the driver's helpers and variables (owner, second_owner, demo, second, demo_store,
# out, work, api, ar_variant, ar_product) and sets ORDER_SHOT (the untouched one-piece order the screens use).

ORDER_IP=192.0.2.71
KEY_CREATE=a1b2c3d4-0001-4000-8000-000000000001
KEY_DUPLICATE=a1b2c3d4-0002-4000-8000-000000000002

rest() { # rest <method> <path> <body|-> <session> <channel> [idempotency-key] -> $status, $work/h, $work/b
  local -a args=(-sS -X "$1" -D "$work/h" -o "$work/b" --max-time 60 -H "Authorization: Bearer $4" -H "vendure-token: $5")
  [[ "$3" != - ]] && args+=(-H "$json" --data "$3")
  [[ -n "${6:-}" ]] && args+=(-H "Idempotency-Key: $6")
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$2") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$2"
}
emit_rest() { # emit_rest <file> <title> <method> <path> <body|-> [idempotency-key]: the last `rest` call, tokens redacted
  local headers="Authorization: Bearer [REDACTED]"$'\nvendure-token: [REDACTED]'
  [[ "$5" != - ]] && headers+=$'\n'"$json"
  [[ -n "${6:-}" ]] && headers+=$'\n'"Idempotency-Key: $6"
  SHOWN_HEADERS=$headers SHOWN_BODY=$5 TITLE=$2 METHOD=$3 URL="$api$4" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
# A mismatch is recorded and the run goes on, so one run shows every wrong assertion; the driver fails at the end.
MISMATCHES=()
# step <file> <title> <method> <path> <body|-> <status> [assert-js] [idempotency-key]: one call as the current actor.
step() {
  rest "$3" "$4" "$5" "$ACTOR_SESSION" "$ACTOR_CHANNEL" "${8:-}"
  if [[ "$status" != "$6" ]]; then
    MISMATCHES+=("$2: HTTP $status, wanted $6: $(command head -c 300 "$work/b")")
  elif [[ -n "${7:-}" && "$6" != 204 && "$(js "$7" "$work/b")" != true ]]; then
    MISMATCHES+=("$2: '$7' is not true for $(command head -c 300 "$work/b")")
  fi
  emit_rest "$1" "$2" "$3" "$4" "$5" "${8:-}"
}

# place_order <device-number> -> ORDER_ID: one pending one-piece order of the Arabic store through the api's intake,
# signed, then its public id read from the owner's codOrders page.
Q_COD_IDS='query ($first: Int) { codOrders(first: $first) { items { id orderNumber } } }'
place_order() {
  local token track
  reset_limits
  token=$(direct_token "$ORDER_IP"); quote_tokens+=("$token")
  api_post /store/orders "$demo_store" "$(draft "$token" "$1" 1)" "$ORDER_IP"; expect_status "place order $1" 201
  track=$(js 'b.track' "$work/b")
  [[ "$track" =~ ^#?[0-9]+$ ]] || fail "order $1 was held (no number): $(command head -c 300 "$work/b")"
  gql "$Q_COD_IDS" '{"first":100}' "$owner" "$demo"; expect_ok "codOrders ids"
  ORDER_ID=$(TRACK=$track js 'b.data.codOrders.items.find((i)=>String(i.orderNumber).replace("#","")===process.env.TRACK.replace("#","")).id' "$work/b")
  [[ -n "$ORDER_ID" && "$ORDER_ID" != undefined ]] || fail "order $track is not in codOrders"
}

# A published quantity offer on the checkout product: 10 % from two pieces, 15 % and free delivery from three.
offer_body=$(vars "{kind:'quantity',title:'عرض الكمية للأدلة',config:{priceMode:'percent',tiers:[{quantity:2,price:10,preselected:true,freeDelivery:false},{quantity:3,price:15,preselected:false,freeDelivery:true}]},targets:[{role:'buy',refType:'product',refId:'${ar_product#T_}'}]}")
rest POST /offers "$offer_body" "$owner" "$demo"; expect_status "create the quantity offer" 201
offer_id=$(js 'b.id' "$work/b")
rest POST "/offers/$offer_id/publish" - "$owner" "$demo"; expect_status "publish the offer" 200
assert_js "offer is active" 'b.status==="active"' "$work/b"

place_order 201; ORDER_SHOT=$ORDER_ID
place_order 202; o_main=$ORDER_ID

# edit_body <detail-json> <quantity> <expected-total> [address]: the edit request of the order as the detail shows it.
edit_body() {
  QUANTITY=$2 EXPECTED=$3 ADDRESS=${4:-} node -e '
const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const e = process.env; const buyer = d.buyer;
const lines = d.items.filter((i) => i.kind === "cart").map((i) => ({ variantId: i.variantId, quantity: Number(e.QUANTITY) }));
const client = { name: buyer.name, phone: buyer.phone, wilayaCode: buyer.wilayaCode, communeOns: buyer.communeOns, address: e.ADDRESS || buyer.address, deliveryType: buyer.deliveryType, note: buyer.note };
console.log(JSON.stringify({ lines, client, expectedTotal: Number(e.EXPECTED) }));' "$1"
}
detail_file=$work/detail.json

# --- order-detail.md ---------------------------------------------------------------------------------------------
f="$out/api/order-detail.md"
begin "$f" "Order detail: GET /orders/:id/detail" "Everything the order page shows in one read (D4300 range): the lines, the money, the buyer with the commune's name, the discounts, the source, the custom fields and the actions this caller may take, by the order's public id (ADR 0003). \`orders.view\` on the order's store; an order of another business is 404."
step "$f" "The one-piece pending order, as its owner sees it" GET "/orders/$o_main/detail" - 200 'b.status==="pending"&&b.items.length===1&&b.items[0].quantity===1&&b.editable===true&&typeof b.totals.total==="number"&&b.buyer.communeName!==null'
command cp "$work/b" "$detail_file"
total_before=$(js 'b.totals.total' "$work/b")

# --- order-upsell.md ---------------------------------------------------------------------------------------------
f="$out/api/order-upsell.md"
begin "$f" "Agent upsell: offer-options, reprice-preview and the switch" "\`GET /orders/:id/offer-options\` (\`orders.view\`) prices the order as it stands and the quantity tiers above it with the pricing engine, \`delta\` against the stored total. \`POST /orders/:id/reprice-preview\` prices any cart for the order's own buyer and delivery, writing nothing. Switching to an option is \`POST /orders/:id/edit\` with the option's cart and its \`total\` as \`expectedTotal\` (D4304)."
step "$f" "Options above one piece: the tier of two and the tier of three that waives delivery" GET "/orders/$o_main/offer-options" - 200 'b.now.quantity===1&&b.options.length>=2&&b.options.every((o)=>typeof o.total==="number"&&o.delta===o.total-b.now.total)&&b.options.some((o)=>o.quantity===3)'
tier_three=$(js 'b.options.find((o)=>o.quantity===3).total' "$work/b")
step "$f" "Reprice the cart at three pieces without writing: 200, a preview" POST "/orders/$o_main/reprice-preview" "$(node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(JSON.stringify({cart:{lines:[{variantId:d.items[0].variantId,quantity:3}]}}))' "$detail_file")" 200 "b.lines.length===1&&b.lines[0].quantity===3&&b.after.total===$tier_three"

# --- order-edit.md -----------------------------------------------------------------------------------------------
f="$out/api/order-edit.md"
begin "$f" "Edit an order: edit-preview and edit" "\`POST /orders/:id/edit-preview\` and \`/edit\` take the whole cart, the buyer and the total the agent saw; the server re-prices (ADR 0004) and never trusts a sent price. \`edit-preview\` writes nothing; \`edit\` answers 409 \`order-total-changed\` with the fresh \`preview\` when \`expectedTotal\` is not today's total, and applies the edit when it is. \`orders.edit\`."
body_two=$(edit_body "$detail_file" 2 "$total_before" 'Rue de test 2')
step "$f" "Preview two pieces and a new address: 200, nothing written" POST "/orders/$o_main/edit-preview" "$body_two" 200 'b.lines[0].quantity===2&&b.fields.includes("items")&&b.delta>0'
step "$f" "Edit with the total of the old cart: 409 order-total-changed, nothing written, the fresh preview in the body" POST "/orders/$o_main/edit" "$body_two" 409 'b.code==="order-ops.order-total-changed"&&b.preview.after.total>0'
fresh_total=$(js 'b.preview.after.total' "$work/b")
step "$f" "Edit again with the total it named: 200, the order now holds two pieces at that total" POST "/orders/$o_main/edit" "$(edit_body "$detail_file" 2 "$fresh_total" 'Rue de test 2')" 200 "b.after.total===$fresh_total&&b.lines[0].quantity===2"

# --- order-discounts.md ------------------------------------------------------------------------------------------
f="$out/api/order-discounts.md"
begin "$f" "Manual discounts: POST and DELETE /orders/:id/discounts" "A whole positive amount in DZD, a note and the total the agent saw (\`expectedTotal\`, in the body for \`POST\`, in the query for \`DELETE\`), before dispatch (D4303): a stale total is 409 and nothing is written, so a retry never takes the amount off twice. The answer is the row and the order's totals; a discount that would pass the goods is 422. \`orders.discount\`."
step "$f" "Add 300 DZD at the total the agent saw: 201, the row and the totals" POST "/orders/$o_main/discounts" "$(vars "{amount:300,note:'Goodwill after a late call',expectedTotal:$fresh_total}")" 201 'b.discount.amount===300&&b.totals.discounts>=300'
discount_id=$(js 'b.discount.id' "$work/b")
discounted_total=$(js 'b.totals.total' "$work/b")
step "$f" "The same request again on the stale page: 409 order-total-changed, not taken off twice" POST "/orders/$o_main/discounts" "$(vars "{amount:300,note:'Goodwill after a late call',expectedTotal:$fresh_total}")" 409 'b.code==="order-ops.order-total-changed"'
step "$f" "A discount above the goods: 422 manual-discount-exceeds-goods" POST "/orders/$o_main/discounts" "$(vars "{amount:90000,note:'All of it',expectedTotal:$discounted_total}")" 422 'b.code==="order-ops.manual-discount-exceeds-goods"'
step "$f" "A body with no note: 400 invalid-input" POST "/orders/$o_main/discounts" "$(vars "{amount:100,expectedTotal:$discounted_total}")" 400 'b.code==="order-ops.invalid-input"'
step "$f" "Remove it at the total the agent saw (?expectedTotal=): 200, the totals without it" DELETE "/orders/$o_main/discounts/$discount_id?expectedTotal=$discounted_total" - 200 "b.discounts===0&&b.total===$fresh_total"
step "$f" "Remove it again: 404 (the order holds no such discount)" DELETE "/orders/$o_main/discounts/$discount_id?expectedTotal=$fresh_total" - 404

# --- order-upsell.md (continued): the switch ---------------------------------------------------------------------
f="$out/api/order-upsell.md"
step "$f" "Now at two pieces: the options above are the tier of three only" GET "/orders/$o_main/offer-options" - 200 'b.now.quantity===2&&b.options.length>=1&&b.options.every((o)=>o.quantity>2)'
switch_total=$(js 'b.options.find((o)=>o.quantity===3).total' "$work/b")
step "$f" "Switch to three pieces: POST /edit with that option's cart and total, 200" POST "/orders/$o_main/edit" "$(edit_body "$detail_file" 3 "$switch_total" 'Rue de test 2')" 200 "b.after.total===$switch_total&&b.lines[0].quantity===3"

# --- order-contact.md --------------------------------------------------------------------------------------------
f="$out/api/order-contact.md"
begin "$f" "The buyer's contact: PATCH /orders/:id/contact" "Changes the buyer's name, phone and address until delivery (D4305); the cart, delivery and note stay. A new phone of a pending order may re-price it (the buyer's offers), so \`expectedTotal\` defaults to the stored total and a different total is 409. \`orders.edit\`."
contact=$(node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(JSON.stringify({name:d.buyer.name+" (called back)",phone:d.buyer.phone,address:"Rue de test 3"}))' "$detail_file")
step "$f" "Change the name and the address: 200, \`carrierNotified\` false (no parcel yet)" PATCH "/orders/$o_main/contact" "$contact" 200 'b.carrierNotified===false&&b.fields.length>=0'
step "$f" "A phone no Algerian line has: 400 invalid-input" PATCH "/orders/$o_main/contact" '{"name":"Amina Buyer","phone":"123","address":"Rue de test 3"}' 400 'b.code==="order-ops.invalid-input"'

# --- order-custom-fields.md --------------------------------------------------------------------------------------
f="$out/api/order-custom-fields.md"
begin "$f" "Custom order fields: definitions and an order's values" "A business defines up to 30 fields (text, number or choice, Arabic and English labels, required or not); definitions are written with \`store.settings.edit\` and read with \`orders.view\`. An order's values are written with \`orders.edit\` (\`PUT\` replaces them, a key left out is cleared) and read with the \`missingFields\` of the required active fields without a value (D4307)."
fields='{"fields":[{"key":"gift_note","label":{"ar":"ملاحظة الهدية","en":"Gift note"},"kind":"text","required":false,"active":true,"sortOrder":0},{"key":"preferred_slot","label":{"ar":"وقت التسليم المفضل","en":"Preferred slot"},"kind":"choice","options":["Morning","Evening"],"required":true,"active":true,"sortOrder":1}]}'
step "$f" "Define two fields, one required: 200, both rows" PUT /orders/custom-field-definitions "$fields" 200 'b.length===2&&b.some((r)=>r.key==="preferred_slot"&&r.required===true)'
step "$f" "A choice field with no options: 400 invalid-input" PUT /orders/custom-field-definitions '{"fields":[{"key":"bad","label":{"ar":"س","en":"Bad"},"kind":"choice","required":false,"active":true}]}' 400 'b.code==="order-ops.invalid-input"'
step "$f" "The definitions" GET /orders/custom-field-definitions - 200 'b.length===2'
step "$f" "The order has no values yet: the required field is missing" GET "/orders/$o_main/custom-fields" - 200 'b.missingFields.includes("preferred_slot")'
step "$f" "A value outside the choices: 400 invalid-input" PUT "/orders/$o_main/custom-fields" '{"values":{"preferred_slot":"Night"}}' 400 'b.code==="order-ops.invalid-input"'
step "$f" "Both values: 200, nothing missing" PUT "/orders/$o_main/custom-fields" '{"values":{"gift_note":"Wrap it, please","preferred_slot":"Evening"}}' 200 'b.missingFields.length===0&&b.values.preferred_slot==="Evening"'

# --- order-client-history.md -------------------------------------------------------------------------------------
f="$out/api/order-client-history.md"
begin "$f" "Client history: GET /orders/client-history?orderId=" "The buyer's orders across the business counted by the order's own phone, keyed by an order id so no caller can probe phones (D4305); \`latest\` lists only orders the caller may reach. A \`phone\` other than the order's is 403; an order of another business is 404. \`orders.view\`."
step "$f" "The buyer of the order: counts and the latest orders" GET "/orders/client-history?orderId=$o_main" - 200 'b.orders>=2&&Array.isArray(b.latest)&&b.latest.length>=2'
step "$f" "A phone that is not the order's: 403" GET "/orders/client-history?orderId=$o_main&phone=0666000000" - 403

# --- order-create.md ---------------------------------------------------------------------------------------------
f="$out/api/order-create.md"
begin "$f" "Create and duplicate an order" "\`POST /orders/quote\` prices a cart as a create would place it (the form's live total, writing nothing). \`POST /orders\` places it in the active store at the calculated total (D4110): 409 \`order-total-changed\` when it differs from \`expectedTotal\`; the \`Idempotency-Key\` header (a uuid) places it once, a retry answers the same order, another body under the same key is 422, no key is 400 (D4300). \`duplicate-prefill\` and \`duplicate\` do the same from an existing order. \`orders.create\`."
create_body=$(node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const b=d.buyer; console.log(JSON.stringify({storeId:process.argv[2],orderClient:{name:"Karim Buyer",phone:b.phone,wilayaCode:b.wilayaCode,communeOns:b.communeOns,address:"Rue de test 9",deliveryType:b.deliveryType,note:null},orderItems:[{variantId:d.items[0].variantId,quantity:2}]}))' "$detail_file" "$demo_store")
step "$f" "Quote two pieces for a new buyer: 200, the totals" POST /orders/quote "$create_body" 200 'b.total>b.shipping&&b.shipping>=0'
create_total=$(js 'b.total' "$work/b")
with_total() { TOTAL=$2 node -e 'const b=JSON.parse(process.argv[1]); b.expectedTotal=Number(process.env.TOTAL); console.log(JSON.stringify(b))' "$1"; }
step "$f" "Create at a total other than today's: 409 order-total-changed, nothing placed" POST /orders "$(with_total "$create_body" 1)" 409 'b.code==="order-ops.order-total-changed"' "$KEY_CREATE"
step "$f" "Create without an idempotency key: 400" POST /orders "$(with_total "$create_body" "$create_total")" 400 'b.code==="order-ops.idempotency-key-required"'
step "$f" "Create at the quoted total with a key: 201, a pending order with its number" POST /orders "$(with_total "$create_body" "$create_total")" 201 'b.status==="pending"&&typeof b.orderNumber==="string"' "$KEY_CREATE"
created_id=$(js 'b.id' "$work/b")
step "$f" "The same request again with the same key (a retry): 201, the same order, none placed" POST /orders "$(with_total "$create_body" "$create_total")" 201 "b.id==='$created_id'" "$KEY_CREATE"
other_body=$(node -e 'const b=JSON.parse(process.argv[1]); b.orderItems[0].quantity=3; console.log(JSON.stringify(b))' "$(with_total "$create_body" "$create_total")")
step "$f" "The same key with another cart: 422 idempotency-key-reused" POST /orders "$other_body" 422 'b.code==="order-ops.idempotency-key-reused"' "$KEY_CREATE"
step "$f" "The prefill of an order for a copy: its buyer, its cart, the total as placed and the total today" GET "/orders/$ORDER_SHOT/duplicate-prefill" - 200 'b.items.length===1&&b.original.total>0&&typeof b.calculated==="object"'
duplicate_body=$(node -e 'const b=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(JSON.stringify({orderClient:b.client,orderItems:b.items.map(({variantId,quantity})=>({variantId,quantity}))}))' "$work/b")
step "$f" "Duplicate it with a key: 201, a new pending order" POST "/orders/$ORDER_SHOT/duplicate" "$duplicate_body" 201 "b.status==='pending'&&b.id!=='$ORDER_SHOT'" "$KEY_DUPLICATE"
copy_id=$(js 'b.id' "$work/b")
step "$f" "The duplicate again with the same key: 201, the same copy" POST "/orders/$ORDER_SHOT/duplicate" "$duplicate_body" 201 "b.id==='$copy_id'" "$KEY_DUPLICATE"

# --- order-detail.md (continued): the order after the edits -----------------------------------------------------
f="$out/api/order-detail.md"
step "$f" "The same order after the edit, the switch, the discount's removal and the contact change" GET "/orders/$o_main/detail" - 200 'b.items[0].quantity===3&&b.totals.discountTotal===0&&b.buyer.name.endsWith("(called back)")&&b.customFields.missingFields.length===0'

# --- order-isolation.md ------------------------------------------------------------------------------------------
f="$out/api/order-isolation.md"
begin "$f" "Another business's owner (ADR 0002)" "The second business's owner signs in with their own session and channel and names the Arabic store's order. Every answer is the same 404 an unknown id gets; nothing of the order is read or changed."
ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
step "$f" "Read the other business's order detail: 404 order-not-found" GET "/orders/$o_main/detail" - 404 'b.code==="order-ops.order-not-found"'
step "$f" "Its offer options: 404" GET "/orders/$o_main/offer-options" - 404 'b.code==="order-ops.order-not-found"'
step "$f" "Edit it: 404" POST "/orders/$o_main/edit" "$body_two" 404 'b.code==="order-ops.order-not-found"'
step "$f" "Add a discount to it: 404" POST "/orders/$o_main/discounts" '{"amount":100,"note":"x","expectedTotal":1000}' 404 'b.code==="order-ops.order-not-found"'
step "$f" "Change its contact: 404" PATCH "/orders/$o_main/contact" "$contact" 404 'b.code==="order-ops.order-not-found"'
step "$f" "Its custom field values: 404" GET "/orders/$o_main/custom-fields" - 404 'b.code==="order-ops.order-not-found"'
step "$f" "The buyer's history by its id: 404" GET "/orders/client-history?orderId=$o_main" - 404 'b.code==="order-ops.order-not-found"'
step "$f" "Their own custom field definitions: none (the first business's are not theirs)" GET /orders/custom-field-definitions - 200 'b.length===0'
ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
