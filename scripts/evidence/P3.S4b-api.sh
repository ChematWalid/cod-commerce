# shellcheck shell=bash
# The API part of scripts/evidence/P3.S4b.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): the Shop
# API's throttles (#149, D3460), the abandoned-checkout capture through the relay and its Admin page, converted by an
# order (D3465–D3471), and the visitor routes through the relay with the Admin live count (D3475–D3482). Uses the
# driver's helpers and variables (owner, second_owner, demo, en, second, *_store, out, work, api, site).

# Documentation addresses (RFC 5737), one per section, so each bucket is nobody else's.
SHOP_IP=192.0.2.31 SHOP_OTHER_IP=192.0.2.32 ABANDONED_IP=192.0.2.41 ORDER_IP=192.0.2.42 VISITOR_IP=192.0.2.51
# RATE_LIMIT_POLICIES (plugins/rate-limit/domain/policies.ts): token-redeem-ip 60/min, login-pair 10/min, beacon 6/min.
TOKEN_REDEEM_CAPACITY=60 LOGIN_PAIR_CAPACITY=10 BEACON_DEVICE_CAPACITY=6
SHOP_BURST_MAX=200
RATE_LIMITED=RATE_LIMITED
ORIGIN="Origin: http://$DEMO_HOST"
Q_ABANDONED='query ($storeId: String, $first: Int) { abandonedCheckouts(storeId: $storeId, first: $first) { items { storeId status phoneE164 customerName wilayaCode communeOns address stopdesk items { variantId quantity } } nextCursor } }'
Q_LIVE='query ($storeId: String) { liveSnapshot(storeId: $storeId) { visitors } }'
FORBIDDEN_JS='Array.isArray(b.errors)&&b.errors[0].extensions.code==="FORBIDDEN"'

# --- shop-throttles.md ---------------------------------------------------------------------------------------------
reset_limits
f="$out/api/shop-throttles.md"
begin "$f" "Shop API throttles (#149)" "The Shop API is reachable only signed (ADR 0008); a signed call names its buyer's address in \`x-client-ip\`, which the limits key by (D3302). The Shop customer branches spend the same buckets as the Admin side (D3421, D3460): \`resetPassword\`, \`verifyCustomerAccount\` and \`updateCustomerEmailAddress\` spend \`token-redeem-ip\` ($TOKEN_REDEEM_CAPACITY a minute per address), and the Shop \`login\` runs the throttled password check (\`login-pair\`: $LOGIN_PAIR_CAPACITY failures a minute per account and address, then a lockout). A refusal is a GraphQL error \`RATE_LIMITED\` with \`retryAfterSeconds\` and a \`Retry-After\` header. The token and the addresses are synthetic; the account does not exist (every limit answers the same for an unknown email, so the answers do not reveal which accounts exist)."
RESET_BODY=$(vars "{query:'mutation (\$t: String!, \$password: String!) { resetPassword(token: \$t, password: \$password) { __typename ... on ErrorResult { errorCode } } }',variables:{t:'EVIDENCE-RESET-TOKEN-0000',password:'synthetic-next-password'}}")
api_post /shop-api - "$RESET_BODY" "$SHOP_IP"; expect_status "shop reset" 200
assert_js "shop reset" "!b.errors&&b.data.resetPassword.errorCode==='PASSWORD_RESET_TOKEN_INVALID_ERROR'" "$work/b"
emit_post "$f" "resetPassword with a token nobody holds: the stock refusal, not limited" /shop-api
signed_burst /shop-api "$RESET_BODY" - "$SHOP_IP" "$SHOP_BURST_MAX" "body.includes('\"$RATE_LIMITED\"')"
# The call above spent the address's first token, so the burst's call N is the address's call N + 1.
SHOP_REFUSED_CALL=$((BURST_CALLS + 1))
((SHOP_REFUSED_CALL > TOKEN_REDEEM_CAPACITY)) || fail "the reset burst was refused at the address's call $SHOP_REFUSED_CALL"
assert_js "shop reset limited" "b.errors[0].extensions.code==='$RATE_LIMITED'&&b.errors[0].extensions.retryAfterSeconds>0" "$work/b"
command grep -qiE '^retry-after: [1-9][0-9]*' "$work/h" || fail "the Shop reset refusal has no Retry-After"
emit_post "$f" "Call $SHOP_REFUSED_CALL of resetPassword from one address within a minute (the first $((SHOP_REFUSED_CALL - 1)), the one above included, were answered): RATE_LIMITED with Retry-After" /shop-api
api_post /shop-api - "$RESET_BODY" "$SHOP_OTHER_IP"; expect_status "shop reset elsewhere" 200
assert_js "shop reset elsewhere" '!b.errors' "$work/b"
emit_post "$f" "The same call from another address at once: answered (the bucket is the address's)" /shop-api
reset_limits
login_body() { vars "{query:'mutation (\$u: String!, \$password: String!) { login(username: \$u, password: \$password) { __typename ... on CurrentUser { identifier } ... on ErrorResult { errorCode } } }',variables:{u:'$1',password:'synthetic-wrong-password'}}"; }
SHOP_EMAIL=shop-buyer@shop.example.test OTHER_EMAIL=other-buyer@shop.example.test
for n in $(seq 1 "$LOGIN_PAIR_CAPACITY"); do
  api_post /shop-api - "$(login_body "$SHOP_EMAIL")" "$SHOP_IP"; expect_status "shop login $n" 200
  assert_js "shop login $n" "!b.errors&&b.data.login.errorCode==='INVALID_CREDENTIALS_ERROR'" "$work/b"
  ((n == 1)) && emit_post "$f" "A Shop login with a wrong password: INVALID_CREDENTIALS_ERROR (call 1 of $LOGIN_PAIR_CAPACITY from one address)" /shop-api
done
api_post /shop-api - "$(login_body "$SHOP_EMAIL")" "$SHOP_IP"; expect_status "shop login locked" 200
assert_js "shop login locked" "b.errors[0].extensions.code==='$RATE_LIMITED'&&b.errors[0].extensions.retryAfterSeconds>0" "$work/b"
command grep -qiE '^retry-after: [1-9][0-9]*' "$work/h" || fail "the Shop login refusal has no Retry-After"
command grep -qi '^vendure-auth-token:' "$work/h" && fail "the refused Shop login set a session"
emit_post "$f" "Login $((LOGIN_PAIR_CAPACITY + 1)) of the same account from the same address: RATE_LIMITED with Retry-After, no session" /shop-api
api_post /shop-api - "$(login_body "$OTHER_EMAIL")" "$SHOP_IP"; expect_status "shop login other account" 200
assert_js "shop login other account" "!b.errors&&b.data.login.errorCode==='INVALID_CREDENTIALS_ERROR'" "$work/b"
emit_post "$f" "Another account from the same address at once: checked as usual (the lockout is per account and address)" /shop-api

# --- storefront-relay-abandoned.md ---------------------------------------------------------------------------------
reset_limits
f="$out/api/storefront-relay-abandoned.md"
ABANDONED_DEVICE=21
abandoned_body() { # abandoned_body <name>
  vars "{deviceId:'$(device_id "$ABANDONED_DEVICE")',stopdesk:false,orderClient:{name:'$1',phone:'$BUYER_PHONE',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[{variantId:'$ar_variant',quantity:1}]}"
}
abandoned_rows() { # abandoned_rows: the Arabic store's abandoned page as its owner reads it
  gql "$Q_ABANDONED" "$(vars "{storeId:'$demo_store',first:50}")" "$owner" "$demo"; expect_ok "abandonedCheckouts"
}
begin "$f" "POST /api/store/abandoned-checkouts (the storefront relay)" "The checkout form sends what the buyer typed once its name, phone, wilaya and commune are valid, debounced (D3470); the storefront names the store of the \`Host\`, signs the call with the buyer's address and relays the api's \`POST /store/abandoned-checkouts\` (D3465). The answer is always 200 \`{ status: 'abandoned' }\`, with no row id, whether the row was created, updated or already converted (D3466); 400 \`{ code }\` for a body off the contract; 429 with \`Retry-After\` past \`storefront-abandoned\` (30 a minute per address, D3467). Items only: no client total is stored (D3422)."
site_call POST /api/store/abandoned-checkouts "$DEMO_HOST" "$(abandoned_body 'Amina Buyer')" "$ORIGIN" "$json" "CF-Connecting-IP: $ABANDONED_IP"
expect_status "abandoned" 200
assert_js "abandoned" "JSON.stringify(b)==='{\"status\":\"abandoned\"}'" "$work/b"
emit_site "$f" "A form with a valid name, phone, wilaya and commune: 200, abandoned" POST /api/store/abandoned-checkouts
site_call POST /api/store/abandoned-checkouts "$DEMO_HOST" "$(abandoned_body 'Test Buyer Edited')" "$ORIGIN" "$json" "CF-Connecting-IP: $ABANDONED_IP"
expect_status "abandoned resend" 200
assert_js "abandoned resend" "JSON.stringify(b)==='{\"status\":\"abandoned\"}'" "$work/b"
emit_site "$f" "The same device and phone again with the name edited: the same 200 (an upsert, see the Admin page)" POST /api/store/abandoned-checkouts
site_call POST /api/store/abandoned-checkouts "$DEMO_HOST" '{"deviceId":"not-a-uuid"}' "$ORIGIN" "$json" "CF-Connecting-IP: $ABANDONED_IP"
expect_status "abandoned invalid" 400
assert_js "abandoned invalid" "b.code==='abandoned.invalid-body'" "$work/b"
emit_site "$f" "A body off the contract: 400 with a code only" POST /api/store/abandoned-checkouts

# --- admin-abandoned-checkouts.md ----------------------------------------------------------------------------------
f="$out/api/admin-abandoned-checkouts.md"
begin "$f" "Admin API abandonedCheckouts" "The merchant's page of abandoned checkouts (D3468): \`orders.view\` on the store, rows only where the caller also holds \`orders.view-all\`, newest first by creation, a keyset cursor like \`codOrders\`; converted rows are left out. A store of another business is refused with \`FORBIDDEN\`. Placing the order from the same device and phone turns the row converted inside the intake transaction (\`markConverted\`, D3466)."
abandoned_rows
assert_js "one row" "b.data.abandonedCheckouts.items.length===1&&b.data.abandonedCheckouts.items[0].customerName==='Test Buyer Edited'&&b.data.abandonedCheckouts.items[0].phoneE164==='$BUYER_E164'&&b.data.abandonedCheckouts.items[0].status==='abandoned'&&b.data.abandonedCheckouts.items[0].items[0].quantity===1" "$work/b"
emit_gql "$f" "The Arabic store's page after the two sends: one row, with the edited name" "$demo"
gql "$Q_ABANDONED" "$(vars "{first:50}")" "$second_owner" "$second"; expect_ok "abandoned other business"
assert_js "abandoned other business" 'b.data.abandonedCheckouts.items.length===0' "$work/b"
emit_gql "$f" "The other business's owner reading the page on their own store: nothing of the Arabic store" "$second"
gql "$Q_ABANDONED" "$(vars "{storeId:'$second_store',first:50}")" "$owner" "$demo"
assert_js "abandoned foreign store" "$FORBIDDEN_JS" "$work/b"
emit_gql "$f" "The Arabic store's owner naming the other business's store: FORBIDDEN" "$demo"
stub_answer "$(pass_answer "$demo_store")"
tok_convert=EVIDENCE-TS-PASS-0101; turnstile_tokens+=("$tok_convert")
t=$(relay_token "$ORDER_IP"); quote_tokens+=("$t")
site_call POST /api/store/orders "$DEMO_HOST" "$(draft "$t" "$ABANDONED_DEVICE" 1 "$tok_convert")" "$ORIGIN" "$json" "CF-Connecting-IP: $ORDER_IP"
expect_status "converting order" 201
assert_js "converting order" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
converted_track=$(js 'b.track' "$work/b")
abandoned_rows
assert_js "converted" 'b.data.abandonedCheckouts.items.length===0' "$work/b"
[[ "$(psql_value "select status from abandoned_checkout where \"deviceId\" = '$(device_id "$ABANDONED_DEVICE")'")" == converted ]] ||
  fail "the abandoned row is not converted after order $converted_track"
emit_gql "$f" "After the buyer placed order $converted_track from the same device and phone (through the relay, 201): the row is converted and left out" "$demo"

# --- storefront-relay-visitors.md ----------------------------------------------------------------------------------
reset_limits
f="$out/api/storefront-relay-visitors.md"
TRACK_DEVICE=31 BEACON_DEVICE=32
begin "$f" "POST /api/store/visitors/track and /api/store/live/beacon (the storefront relay)" "The store pages' beacon island sends one page view (\`track\`) per path and a \`beacon\` every 30 s while the page is visible (D3480); the relay signs them for the \`Host\`'s store and passes only the api's empty 204 (D3481). Nothing is written to Postgres on the request: the hit goes to the Valkey buffer (D3476) and the live set. Limits answer 429 with \`Retry-After\`: \`storefront-beacon-device\` is $BEACON_DEVICE_CAPACITY beacons a minute per store and device, \`storefront-track-device\` 30 page views (D3477)."
site_call POST /api/store/visitors/track "$DEMO_HOST" "$(vars "{deviceId:'$(device_id "$TRACK_DEVICE")',path:'/product/linen-shirt',referrer:'https://social.example.test/'}")" "$ORIGIN" "$json" "CF-Connecting-IP: $VISITOR_IP"
expect_status "track" 204
[[ ! -s "$work/b" ]] || fail "the track answer has a body"
emit_site "$f" "A page view: 204, empty" POST /api/store/visitors/track
beacon() { site_call POST /api/store/live/beacon "$DEMO_HOST" "$(vars "{deviceId:'$(device_id "$BEACON_DEVICE")',path:'/'}")" "$ORIGIN" "$json" "CF-Connecting-IP: $VISITOR_IP"; }
for n in $(seq 1 "$BEACON_DEVICE_CAPACITY"); do
  beacon; expect_status "beacon $n" 204
  ((n == 1)) && emit_site "$f" "A beacon of another device: 204, empty" POST /api/store/live/beacon
done
beacon; expect_status "beacon over" 429
command grep -qiE '^retry-after: [1-9][0-9]*' "$work/h" || fail "the beacon 429 has no Retry-After"
emit_site "$f" "Beacon $((BEACON_DEVICE_CAPACITY + 1)) of that device within a minute (the first $BEACON_DEVICE_CAPACITY answered 204): 429 with Retry-After" POST /api/store/live/beacon
site_call POST /api/store/visitors/track "$DEMO_HOST" '{"deviceId":"00000000-0000-4000-8000-000000000033"}' "$ORIGIN" "$json" "CF-Connecting-IP: $VISITOR_IP"
expect_status "track invalid" 400
assert_js "track invalid" "b.code==='visitor.invalid-body'" "$work/b"
emit_site "$f" "A page view without its path: 400 with a code only" POST /api/store/visitors/track

# --- admin-live-snapshot.md ----------------------------------------------------------------------------------------
f="$out/api/admin-live-snapshot.md"
begin "$f" "Admin API liveSnapshot" "The live visitor count (D3479): devices seen by a page view or a beacon within the last 60 s (a sorted set per store in Valkey, D3476), gated by \`orders.view\`. The stores are resolved through the active business's store lookup before any Valkey read, so a foreign or unknown store is \`FORBIDDEN\`; without a \`storeId\` it sums every store the caller may view. Read within a minute of the calls above."
gql "$Q_LIVE" "$(vars "{storeId:'$demo_store'}")" "$owner" "$demo"; expect_ok "live demo"
assert_js "live demo" 'b.data.liveSnapshot.visitors===2' "$work/b"
emit_gql "$f" "The Arabic store: the two devices of the page view and the beacons" "$demo"
gql "$Q_LIVE" '{}' "$owner" "$demo"; expect_ok "live all"
assert_js "live all" 'b.data.liveSnapshot.visitors===2' "$work/b"
emit_gql "$f" "Without a store: every store the owner may view (the English store has no visitor)" "$demo"
gql "$Q_LIVE" "$(vars "{storeId:'$second_store'}")" "$owner" "$demo"
assert_js "live foreign" "$FORBIDDEN_JS" "$work/b"
emit_gql "$f" "The Arabic store's owner naming the other business's store: FORBIDDEN, before any Valkey read" "$demo"
gql "$Q_LIVE" "$(vars "{storeId:'$second_store'}")" "$second_owner" "$second"; expect_ok "live second"
assert_js "live second" 'b.data.liveSnapshot.visitors===0' "$work/b"
emit_gql "$f" "The other business's owner on their own store: none of the Arabic store's visitors" "$second"
reset_limits
