# shellcheck shell=bash
# The API part of scripts/evidence/P4.S5.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): held storefront
# submits through the relay, the held review API (list, devices, summary, release, discard, discard-and-block), the
# settings, the business-wide lists and ban / unban (P4.S5, D4500-D4516). Uses the driver's helpers and variables (owner,
# second_owner, demo, en, second, *_store, *_variant, out, work, api, site).

# Documentation addresses (RFC 5737), one per submit, so no rate-limit bucket is shared.
IP_PREFIX=192.0.2
RELAY_UA='Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
CLEAN_NAME='Sample Buyer' CLEAN_PHONE=0555123456
JUNK_NAME=test
# Devices of the submits (lib device_id: a fixed synthetic uuid per number).
DEV_TWO=61 DEV_RELEASE=62 DEV_DISCARD=63 DEV_BLOCK=64 DEV_KEEP=65 DEV_TRUSTED=71 DEV_ALLOWED=72 DEV_CLEAN=66
THIRTY_DAYS_MS=2592000000

# --- helpers -------------------------------------------------------------------------------------------------------
shown_headers() { # shown_headers <session|-> <channel|-> <content-type|->
  local -a shown=()
  [[ "$3" != - ]] && shown+=("$3")
  [[ "$1" != - ]] && shown+=("Authorization: Bearer [REDACTED]")
  [[ "$2" != - ]] && shown+=("vendure-token: [REDACTED]")
  ((${#shown[@]} == 0)) || printf '%s\n' "${shown[@]}"
}
rest() { # rest <method> <path> <body|-> <session> <channel> -> $status, $work/h, $work/b
  local -a args=(-sS -X "$1" -D "$work/h" -o "$work/b" --max-time 30 -H "Authorization: Bearer $4" -H "vendure-token: $5")
  [[ "$1" != GET ]] && args+=(-H "$json") # every write says JSON, a bodiless one too (CSRF guard, D4981)
  [[ "$3" != - ]] && args+=(--data "$3")
  LAST_SESSION=$4 LAST_CHANNEL=$5
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$2") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$2"
}
emit_rest() { # emit_rest <file> <title> <method> <path> <shown-body|->
  local type=-
  [[ "$3" != GET ]] && type=$json
  SHOWN_HEADERS=$(shown_headers "$LAST_SESSION" "$LAST_CHANNEL" "$type") SHOWN_BODY=$5 TITLE=$2 METHOD=$3 URL="$api$4" \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
expect_rest_code() { expect_status "$1" "$2"; assert_js "$1" "b.code==='$3'" "$work/b"; }
e164_of() { printf '+213%s' "${1#0}"; }

SUBMITS=0
# submit_order <host> <store-id> <variant> <device-number> <name> <phone> -> $status, $work/b, SITE_SHOWN, SENT:
# the buyer's quote and the order through the storefront relay, signed as the edge would (a Turnstile token the stub passes).
submit_order() {
  local host=$1 store=$2 variant=$3 device=$4 name=$5 phone=$6 token quote ip body
  SUBMITS=$((SUBMITS + 1))
  ip="$IP_PREFIX.$((SUBMITS % 250 + 1))"
  token=$(printf 'EVIDENCE-TS-PASS-%04d' $((7000 + SUBMITS)))
  turnstile_tokens+=("$token")
  stub_answer "$(pass_answer "$store")"
  site_call POST /api/store/cart-quote "$host" \
    "$(vars "{lines:[{variantId:'$variant',quantity:1}],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'$(e164_of "$phone")'}")" \
    "Origin: http://$host" "$json" "CF-Connecting-IP: $ip" "User-Agent: $RELAY_UA"
  expect_status "quote for submit $SUBMITS" 200
  quote=$(js 'b.quoteToken' "$work/b")
  quote_tokens+=("$quote")
  body=$(vars "{quoteToken:'$quote',stopdesk:false,codes:[],deviceId:'$(device_id "$device")',pageMs:42000,formMs:31000,overweightFeeShown:0,turnstileToken:'$token',orderClient:{name:'$name',phone:'$phone',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[{variantId:'$variant',quantity:1}]}")
  site_call POST /api/store/orders "$host" "$body" "Origin: http://$host" "$json" "CF-Connecting-IP: $ip" "User-Agent: $RELAY_UA"
}
held_submit() { # held_submit <device> <phone>: an order named "test" of the Arabic store, held
  submit_order "$DEMO_HOST" "$demo_store" "$ar_variant" "$1" "$JUNK_NAME" "$2"
  expect_status "held submit $1 $2" 201
  assert_js "held submit $1 $2" 'b.track===null' "$work/b"
}
page_demo() { rest GET "$1" - "$owner" "$demo"; expect_status "GET $1" 200; }

reset_limits
ORIGIN_SHOWN="Origin: http://$DEMO_HOST"

# --- storefront-held-submit.md -------------------------------------------------------------------------------------
f="$out/api/storefront-held-submit.md"
begin "$f" "POST /api/store/orders: a held submit and a clean one (the storefront relay)" "The relay signs the buyer's quote and order for the \`Host\`'s store and writes the request \`User-Agent\` into the draft (D4502). The spam engine weighs the verified submit (D4501, standard level, the default): a buyer named \`$JUNK_NAME\` with the one-digit number \`0555555555\` is held for review, not placed (D4504), yet the buyer sees the normal 201: \`track\` is \`null\`, the storefront's success page says the order was received (#344) and no order number exists. A clean submit from another device is placed and answers its number."
submit_order "$DEMO_HOST" "$demo_store" "$ar_variant" "$DEV_CLEAN" "$CLEAN_NAME" "$CLEAN_PHONE"
expect_status "clean submit" 201
assert_js "clean submit" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
emit_site "$f" "A clean order (name $CLEAN_NAME, $CLEAN_PHONE) is placed: 201 with its number" POST /api/store/orders
held_submit "$DEV_TWO" 0555555555
emit_site "$f" "An order named $JUNK_NAME with phone 0555555555 is held: 201, track null, no number" POST /api/store/orders
held_submit "$DEV_TWO" 0666666666
held_submit "$DEV_RELEASE" 0777777777
held_submit "$DEV_DISCARD" 0555555555
held_submit "$DEV_BLOCK" 0777777777
held_submit "$DEV_BLOCK" 0666666666
held_submit "$DEV_KEEP" 0555555555
HELD_SEEDED=7

# --- spam-held.md --------------------------------------------------------------------------------------------------
f="$out/api/spam-held.md"
begin "$f" "GET /spam/held, /spam/held/devices and /spam/summary" "The held review (D4500, D4510): reads need \`orders.spam.view\` on the store, a hold of another store or business reads as unknown. A row carries the buyer (the phone is masked as \`0555 •• •• 55\` unless the caller holds \`orders.spam.view-phone\`; the demo owner holds every key, so it sees the full number), the reasons with their params, the device block (key, os, browser, in-app, device type and the device's 24 h counts; no raw IP and no full user agent, D4516) and \`expiresAt\`, 30 days after \`createdAt\`. \`nextAfter\` is the keyset cursor."
page_demo '/spam/held'
assert_js "held list" "b.items.length===$HELD_SEEDED&&b.items.every((i)=>i.reasons.some((r)=>r.code==='TEST_ORDER')&&i.reasons.some((r)=>r.code==='JUNK_PHONE'&&r.params.distinctDigits===1))" "$work/b"
assert_js "held expiry" "b.items.every((i)=>Math.abs(Date.parse(i.expiresAt)-Date.parse(i.createdAt)-$THIRTY_DAYS_MS)<1000)" "$work/b"
assert_js "held device" "b.items.every((i)=>i.device&&typeof i.device.key==='string')&&b.items[0].device.key==='$(device_id "$DEV_KEEP")'" "$work/b"
RELEASE_ID=$(js "b.items.find((i)=>i.device.key==='$(device_id "$DEV_RELEASE")').id" "$work/b")
DISCARD_ID=$(js "b.items.find((i)=>i.device.key==='$(device_id "$DEV_DISCARD")').id" "$work/b")
KEEP_ID=$(js "b.items.find((i)=>i.device.key==='$(device_id "$DEV_KEEP")').id" "$work/b")
remember HOLD_RELEASE "$RELEASE_ID"; remember HOLD_DISCARD "$DISCARD_ID"; remember HOLD_KEPT "$KEEP_ID"
emit_rest "$f" "The Arabic store's held submits, newest first ($HELD_SEEDED: TEST_ORDER and JUNK_PHONE with distinctDigits 1 each; expiresAt = createdAt + 30 days)" GET /spam/held -
page_demo "/spam/held?deviceKey=$(device_id "$DEV_TWO")"
assert_js "held filtered" "b.items.length===2" "$work/b"
emit_rest "$f" "The same list narrowed to one device (the filter of the By device view)" GET "/spam/held?deviceKey=$(device_id "$DEV_TWO")" -
page_demo '/spam/held/devices'
assert_js "held devices" "b.items.length===5&&b.items.find((d)=>d.deviceKey==='$(device_id "$DEV_TWO")').heldCount===2&&b.items.find((d)=>d.deviceKey==='$(device_id "$DEV_BLOCK")').heldCount===2" "$work/b"
emit_rest "$f" "By device: five devices, each with its held count and its newest hold" GET /spam/held/devices -
page_demo '/spam/summary'
assert_js "held summary" "b.stores.find((s)=>s.storeId==='$demo_store').heldCount===$HELD_SEEDED" "$work/b"
emit_rest "$f" "Held submits per store of the caller" GET /spam/summary -
rest GET /spam/held - "$second_owner" "$second"; expect_status "held other business" 200
assert_js "held other business" 'b.items.length===0&&b.nextAfter===null' "$work/b"
emit_rest "$f" "The other business's owner: none of the first business's holds" GET /spam/held -
rest POST "/spam/held/$KEEP_ID/discard" - "$second_owner" "$second"; expect_rest_code "foreign discard" 404 spam.hold-not-found
emit_rest "$f" "The other business's owner discarding a hold of the first business: 404, the hold stays" POST "/spam/held/$KEEP_ID/discard" -
page_demo '/spam/summary'
assert_js "foreign discard left it" "b.stores.find((s)=>s.storeId==='$demo_store').heldCount===$HELD_SEEDED" "$work/b"

# --- spam-held-actions.md ------------------------------------------------------------------------------------------
f="$out/api/spam-held-actions.md"
begin "$f" "POST /spam/held/:id/release, /discard, /discard-and-block" "The review actions need \`orders.spam.manage\` on the hold's store. \"Not spam\" re-quotes the draft, deletes the hold and places the order in one transaction (D4507): it answers the new order's number. Discard removes one hold; discard-and-block removes every hold of a device and blocks that device in every store of the business (D4506). A blocked device's next submit is refused: 403 \`order.refused\`, nothing written."
rest POST "/spam/held/$RELEASE_ID/release" - "$owner" "$demo"; expect_status "release" 200
assert_js "release" '/^#?[0-9]{8}$/.test(b.orderNumber)&&typeof b.codOrderId==="string"' "$work/b"
emit_rest "$f" "Not spam: the hold of device $DEV_RELEASE becomes an order" POST "/spam/held/$RELEASE_ID/release" -
rest POST "/spam/held/$RELEASE_ID/release" - "$owner" "$demo"
[[ "$status" =~ ^4[0-9][0-9]$ ]] || fail "releasing a released hold answered $status"
emit_rest "$f" "Releasing it a second time: refused, the hold is gone" POST "/spam/held/$RELEASE_ID/release" -
rest POST "/spam/held/$DISCARD_ID/discard" - "$owner" "$demo"; expect_status "discard" 200
assert_js "discard" 'b.discarded===1' "$work/b"
emit_rest "$f" "Discard: one hold removed" POST "/spam/held/$DISCARD_ID/discard" -
BLOCK_BODY="{\"deviceKey\":\"$(device_id "$DEV_BLOCK")\",\"reason\":\"fake_orders\"}"
rest POST /spam/held/discard-and-block "$BLOCK_BODY" "$owner" "$demo"; expect_status "discard and block" 200
assert_js "discard and block" 'b.discarded===2&&b.blocked===true' "$work/b"
emit_rest "$f" "Discard 2 and block the device (device $DEV_BLOCK, two holds)" POST /spam/held/discard-and-block "$BLOCK_BODY"
submit_order "$DEMO_HOST" "$demo_store" "$ar_variant" "$DEV_BLOCK" "$CLEAN_NAME" "$CLEAN_PHONE"
expect_status "blocked device" 403
assert_js "blocked device" 'b.code==="order.refused"' "$work/b"
emit_site "$f" "A clean order from the blocked device: refused, 403 order.refused" POST /api/store/orders
page_demo '/spam/summary'
HELD_LEFT=$((HELD_SEEDED - 4))
assert_js "held after actions" "b.stores.find((s)=>s.storeId==='$demo_store').heldCount===$HELD_LEFT" "$work/b"
emit_rest "$f" "Held submits left after the three actions ($HELD_LEFT: the two of device $DEV_TWO and the one of device $DEV_KEEP)" GET /spam/summary -

# --- spam-settings.md ----------------------------------------------------------------------------------------------
f="$out/api/spam-settings.md"
SETTINGS_STRICT='{"level":"strict","summaryEnabled":true,"summaryTime":"20:00","timezone":"Africa/Algiers"}'
SETTINGS_STANDARD='{"level":"standard","summaryEnabled":true,"summaryTime":"20:00","timezone":"Africa/Algiers"}'
begin "$f" "GET and PUT /spam/settings" "A store's protection level (off, standard, strict), its daily summary on/off, local time and timezone (D4505); the thresholds per level are data (\`levels.json\`). A store that saved nothing reads the defaults (standard, summary on at 20:00 Africa/Algiers). \`?storeId=\` names the store, else the request's active store. Reads need \`orders.spam.view\`, writes \`orders.spam.manage\`; level Off disables only spam's own reasons (D4514)."
rest GET /spam/settings - "$owner" "$demo"; expect_status "settings" 200
assert_js "settings defaults" 'b.level==="standard"&&b.summaryEnabled===true&&b.summaryTime==="20:00"&&b.timezone==="Africa/Algiers"' "$work/b"
emit_rest "$f" "The Arabic store's settings before any save: the defaults" GET /spam/settings -
rest PUT /spam/settings "$SETTINGS_STRICT" "$owner" "$demo"; expect_status "settings strict" 200
assert_js "settings strict" 'b.level==="strict"' "$work/b"
emit_rest "$f" "Save strict" PUT /spam/settings "$SETTINGS_STRICT"
rest GET /spam/settings - "$owner" "$demo"
assert_js "settings strict read" 'b.level==="strict"' "$work/b"
emit_rest "$f" "Read back: strict" GET /spam/settings -
rest PUT /spam/settings '{"level":"paranoid","summaryEnabled":true,"summaryTime":"20:00","timezone":"Africa/Algiers"}' "$owner" "$demo"
expect_rest_code "settings invalid" 400 spam.invalid-input
emit_rest "$f" "An unknown level: 400 with the field paths, never the values" PUT /spam/settings '{"level":"paranoid","summaryEnabled":true,"summaryTime":"20:00","timezone":"Africa/Algiers"}'
rest PUT /spam/settings "$SETTINGS_STANDARD" "$owner" "$demo"; expect_status "settings back" 200

# --- spam-lists.md -------------------------------------------------------------------------------------------------
f="$out/api/spam-lists.md"
ALLOWED_PHONE=0666666666
begin "$f" "GET and POST /spam/allowed-phones, /spam/trusted-devices and /spam/blocks" "The business-wide lists (D4506): never-hold numbers, trusted team devices (at most 50, D4504) and the block list. Reads need \`orders.spam.view\`, writes \`orders.spam.manage\` on every store of the business. An allow-listed number and a trusted device are accepted before any rule runs: below, an order named \`$JUNK_NAME\` with a one-digit number is placed, not held."
rest GET /spam/allowed-phones - "$owner" "$demo"; expect_status "allowed empty" 200
assert_js "allowed empty" 'b.items.length===0' "$work/b"
emit_rest "$f" "Never-hold numbers before any is added: empty" GET /spam/allowed-phones -
rest POST /spam/allowed-phones "{\"phone\":\"$ALLOWED_PHONE\"}" "$owner" "$demo"; expect_status "allow phone" 200
emit_rest "$f" "Add $ALLOWED_PHONE (typed in the national format, stored as E.164)" POST /spam/allowed-phones "{\"phone\":\"$ALLOWED_PHONE\"}"
submit_order "$DEMO_HOST" "$demo_store" "$ar_variant" "$DEV_ALLOWED" "$JUNK_NAME" "$ALLOWED_PHONE"
expect_status "allowed phone order" 201
assert_js "allowed phone order" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
emit_site "$f" "An order named $JUNK_NAME from the listed number is placed: 201 with a number" POST /api/store/orders
rest POST /spam/trusted-devices "{\"deviceKey\":\"$(device_id "$DEV_TRUSTED")\"}" "$owner" "$demo"; expect_status "trust device" 200
emit_rest "$f" "Trust device $DEV_TRUSTED" POST /spam/trusted-devices "{\"deviceKey\":\"$(device_id "$DEV_TRUSTED")\"}"
submit_order "$DEMO_HOST" "$demo_store" "$ar_variant" "$DEV_TRUSTED" "$JUNK_NAME" 0555555555
expect_status "trusted device order" 201
assert_js "trusted device order" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
emit_site "$f" "An order named $JUNK_NAME with phone 0555555555 from the trusted device is placed: 201 with a number" POST /api/store/orders
rest GET /spam/allowed-phones - "$owner" "$demo"
assert_js "allowed listed" 'b.items.length===1' "$work/b"
emit_rest "$f" "Never-hold numbers" GET /spam/allowed-phones -
rest GET /spam/trusted-devices - "$owner" "$demo"
assert_js "trusted listed" "b.items.length===1&&b.items[0].deviceKey==='$(device_id "$DEV_TRUSTED")'" "$work/b"
emit_rest "$f" "Trusted devices" GET /spam/trusted-devices -
rest GET /spam/trusted-devices - "$second_owner" "$second"
assert_js "trusted other business" 'b.items.length===0' "$work/b"
emit_rest "$f" "The other business's trusted devices: none (business-wide lists never cross businesses)" GET /spam/trusted-devices -

# --- orders-ban-unban.md -------------------------------------------------------------------------------------------
f="$out/api/orders-ban-unban.md"
BANNED_PHONE=0556100100
BAN_BODY="{\"phone\":\"$BANNED_PHONE\",\"reason\":\"fake_orders\"}"
UNBAN_BODY="{\"phone\":\"$BANNED_PHONE\"}"
begin "$f" "POST /orders/ban and /orders/unban" "Ban a phone (any format, stored E.164) or a device key for the whole business (D4506): every store of the business refuses it with 403 \`order.refused\`, a store of another business is unaffected. Both calls are idempotent and need \`orders.spam.manage\` on every store of the business; each change writes its event once (D4511). The Arabic and English stores belong to the first business, the French one to the second."
rest POST /orders/ban "$BAN_BODY" "$owner" "$demo"; expect_status "ban" 200
assert_js "ban" 'b.created===true&&b.block.kind==="phone"&&b.block.reason==="fake_orders"' "$work/b"
emit_rest "$f" "Ban $BANNED_PHONE (called on the Arabic store)" POST /orders/ban "$BAN_BODY"
rest POST /orders/ban "$BAN_BODY" "$owner" "$demo"; expect_status "ban again" 200
assert_js "ban again" 'b.created===false' "$work/b"
emit_rest "$f" "Banning it again: created false" POST /orders/ban "$BAN_BODY"
submit_order "$DEMO_HOST" "$demo_store" "$ar_variant" "$DEV_CLEAN" "$CLEAN_NAME" "$BANNED_PHONE"
expect_status "banned in the same store" 403
emit_site "$f" "An order with the banned number in the Arabic store: 403 order.refused" POST /api/store/orders
submit_order "$EN_HOST" "$en_store" "$en_variant" "$DEV_CLEAN" "$CLEAN_NAME" "$BANNED_PHONE"
expect_status "banned in the second store" 403
assert_js "banned in the second store" 'b.code==="order.refused"' "$work/b"
emit_site "$f" "The same number in the English store of the same business: 403 order.refused" POST /api/store/orders
submit_order "$SECOND_HOST" "$second_store" "$fr_variant" "$DEV_CLEAN" "$CLEAN_NAME" "$BANNED_PHONE"
expect_status "banned in another business" 201
assert_js "banned in another business" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
emit_site "$f" "The same number in the French store of the other business: placed, 201 with its number" POST /api/store/orders
page_demo '/spam/blocks'
assert_js "blocks" "b.items.length===2&&b.items.some((x)=>x.kind==='device'&&x.value==='$(device_id "$DEV_BLOCK")')&&b.items.some((x)=>x.kind==='phone')" "$work/b"
emit_rest "$f" "The block list: the banned number and the blocked device (discard-and-block above)" GET /spam/blocks -
rest POST /orders/unban "$UNBAN_BODY" "$owner" "$demo"; expect_status "unban" 200
assert_js "unban" 'b.unbanned===true' "$work/b"
emit_rest "$f" "Unban $BANNED_PHONE" POST /orders/unban "$UNBAN_BODY"
submit_order "$EN_HOST" "$en_store" "$en_variant" "$DEV_CLEAN" "$CLEAN_NAME" "$BANNED_PHONE"
expect_status "unbanned" 201
assert_js "unbanned" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
emit_site "$f" "The same number in the English store after the unban: placed, 201" POST /api/store/orders
rest POST /orders/unban "$UNBAN_BODY" "$owner" "$demo"
assert_js "unban again" 'b.unbanned===false' "$work/b"
emit_rest "$f" "Unbanning it again: unbanned false" POST /orders/unban "$UNBAN_BODY"
reset_limits
