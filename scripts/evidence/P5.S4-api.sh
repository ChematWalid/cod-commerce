# shellcheck shell=bash
# The API part of scripts/evidence/P5.S4.sh: the experimental flag, Yalidine accounts whose logins make the synthetic
# carrier (P5.S4-carrier-stub.mjs) behave differently, the fee groups that name them, the price sync, the delete guard,
# a dispatch, the carrier's webhooks, its labels and a cancel. Defines flag_api, accounts_api, prices_api, parcels_api.
# shortcut: people, orders and REST helpers come from P5.S1-api.sh, which only defines functions when sourced.
# shellcheck source=P5.S1-api.sh
. scripts/evidence/P5.S1-api.sh

SETTLE_SECONDS=420
FLAG_KEY=experimental-carriers.enabled
# Hand-written, never a credential: the synthetic carrier reads the API id only.
CARRIER_TOKEN=synthetic-token WEBHOOK_SECRET=synthetic-webhook-secret
declare -A ACCOUNTS=()

# transcript <file> <title> <method> <path> <body|-> <status> [session channel]: secrets are not shown.
transcript() {
  local shown
  rest "$3" "$4" "$5" "${7:-$owner}" "${8:-$demo}"; expect_status "$2" "$6"
  shown=$(command sed -E 's/"(apiToken|apiKey|tenantId|userGuid|webhookSecret)":"[^"]*"/"\1":"[REDACTED]"/g' <<<"$5")
  emit_rest "$out/api/$1.md" "$2" "$3" "$4" "$shown"
}
foreign() { transcript "$1" "$2" "$3" "$4" "$5" "$6" "$second_owner" "$second"; }
path_of() { printf '/delivery/carriers/%s%s' "${ACCOUNTS[$1]}" "${2:-}"; }

# account_body <name> <login> [webhook-secret]
account_body() {
  vars "{system:'yalidine',name:'$1',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:{apiId:'evidence-$2',apiToken:'$CARRIER_TOKEN',departureWilaya:'16'${3:+,webhookSecret:'$3'}}}"
}
keep_account() { # keep_account <key>: the account the last call answered
  ACCOUNTS[$1]=$(js 'b.id' "$work/b"); remember_id "ACCOUNT_${1^^}" "${ACCOUNTS[$1]}"
  local webhook_key; webhook_key=$(js 'b.webhookKey' "$work/b")
  [[ "$webhook_key" == null ]] || remember "WEBHOOK_KEY_${1^^}" "$webhook_key"
}

open_flag() { # open_flag <transcript> <system>: staff open the flag for the demo business; waits until <system> is available
  local q staff deadline=$((SECONDS + 120))
  DEMO_OWNER_PASSWORD=$SUPERADMIN_PASSWORD login "$SUPERADMIN_USERNAME"; staff=$LAST_TOKEN
  q='mutation ($input: FeatureFlagOverrideInput!) { setFeatureFlagOverride(input: $input) { key defaultEnabled overrides { scope scopeId enabled } } }'
  gql "$q" "$(vars "{input:{key:'$FLAG_KEY',scope:'BUSINESS',scopeId:'$demo_business',enabled:true}}")" "$staff" -; expect_ok override
  emit_gql "$1" "Platform staff open it for the demo business" '(none)'
  until rest GET /delivery/carriers/catalogue - "$owner" "$demo" && [[ "$(js "b.families.flatMap((x)=>x.systems).find((s)=>s.key==='$2').status" "$work/b")" == available ]]; do
    ((SECONDS < deadline)) || fail "the flag override is not read"
    sleep 3
  done
}

flag_api() {
  local f="$out/api/experimental-flag.md" body
  begin "$f" "The platform flag \`$FLAG_KEY\`" "Yalidine is built from unconfirmed sources, so it connects only behind this flag, seeded off. The server enforces it; here staff open it for one business."
  body=$(account_body 'Too early' ok)
  transcript experimental-flag "Flag off: the system is not available, 422" POST /delivery/carriers "$body" 422
  assert_js "flag off" 'b.code==="carriers.system-unavailable"' "$work/b"
  open_flag "$f" yalidine
  foreign experimental-flag "The other business is still refused: 422" POST /delivery/carriers "$body" 422
}

accounts_api() {
  begin "$out/api/connect.md" "POST /delivery/carriers (Yalidine)" "Connects an account after one small signed read at the carrier. No answer holds a credential, only its last four characters."
  transcript connect "The carrier accepts the sign-in: 201, prices pending" POST /delivery/carriers "$(account_body 'Yalidine Alger' ok "$WEBHOOK_SECRET")" 201
  assert_js connect 'b.credentialsUnchecked===false&&b.priceSync.pending===true&&b.credentials.webhookSecret.isSet' "$work/b"
  keep_account ok; ok_key=$(js 'b.webhookKey' "$work/b")
  transcript connect "The carrier refuses it: 422, nothing saved" POST /delivery/carriers "$(account_body 'Wrong token' refused)" 422
  transcript connect "The carrier does not answer: saved, and marked as not checked" POST /delivery/carriers "$(account_body 'Yalidine Oran' down)" 201
  assert_js unchecked 'b.credentialsUnchecked===true' "$work/b"
  keep_account down
  reset_limits
  local key
  for key in 'slow|Yalidine Blida' 'noprices|Yalidine Sétif' 'late|Yalidine Annaba' 'unused|Yalidine Béjaïa'; do
    local login=${key%%|*}
    [[ $login != unused ]] || login=ok
    rest POST /delivery/carriers "$(account_body "${key#*|}" "$login")" "$owner" "$demo"; expect_status "connect $key" 201
    keep_account "${key%%|*}"
  done
  reset_limits
}

Q_CREATE_GROUP='mutation ($input: DeliveryFeeGroupInput!) { createDeliveryFeeGroup(input: $input) { id name carrierId } }'
group_vars() { # group_vars <name> <account-id>: at the platform's default prices, so no price is the merchant's
  N="$1" C="$2" node -e '
const rates = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).data.deliveryFeeGroup.rates.map((rate) => ({ ...rate, homePrice: null, deskPrice: null }));
console.log(JSON.stringify({ input: { name: process.env.N, carrierId: process.env.C, chargeOverweight: false, overweightAllowanceKg: 5, overweightRate: 50, rates } }));' "$work/defaults.json"
}
read_defaults() {
  local id
  gql 'query { deliveryFeeGroups { items { id isPlatformDefault } } }' '{}' "$owner" "$demo"; expect_ok groups
  id=$(js 'b.data.deliveryFeeGroups.items.find((g)=>g.isPlatformDefault).id' "$work/b")
  gql 'query ($id: String!) { deliveryFeeGroup(id: $id) { rates { provinceCode deliveryEnabled deskEnabled } } }' \
    "$(vars "{id:'$id'}")" "$owner" "$demo"; expect_ok "default prices"
  command cp "$work/b" "$work/defaults.json"
}
create_group() { gql "$Q_CREATE_GROUP" "$(group_vars "$1" "$2")" "${3:-$owner}" "${4:-$demo}"; }

groups_api() {
  local f="$out/api/fee-group-carrier.md" key
  begin "$f" "createDeliveryFeeGroup with a carrier account (issue 622)" "A pricing option may name one of the business's own carrier accounts."
  read_defaults
  create_group 'Prix Yalidine' "${ACCOUNTS[ok]}"; expect_ok "own account"
  group=$(js 'b.data.createDeliveryFeeGroup.id' "$work/b"); remember_id GROUP "$group"
  GQL_BODY='{"query":"mutation … createDeliveryFeeGroup","variables":{"input":{"name":"Prix Yalidine","carrierId":"'${ACCOUNTS[ok]}'","rates":"one row per wilaya, at the default prices"}}}'
  emit_gql "$f" "The business's own account" CHANNEL_DEMO
  create_group 'Smuggled' "${ACCOUNTS[ok]}" "$second_owner" "$second"
  assert_js "foreign account" '(b.errors??[]).length===1' "$work/b"
  GQL_BODY='{"query":"mutation … createDeliveryFeeGroup","variables":{"input":{"name":"Smuggled","carrierId":"'${ACCOUNTS[ok]}'","rates":"one row per wilaya"}}}'
  emit_gql "$f" "Another business names the same account: carrier not found" CHANNEL_SECOND
  for key in 'down|Option Oran' 'slow|Option Blida' 'noprices|Option Sétif' 'late|Option Annaba'; do
    create_group "${key#*|}" "${ACCOUNTS[${key%%|*}]}"; expect_ok "group $key"
  done
}

# wait_account <key> <js>: until the account's view passes; the worker's task runs every minute.
wait_account() {
  local deadline=$((SECONDS + SETTLE_SECONDS))
  while :; do
    rest GET "$(path_of "$1")" - "$owner" "$demo"; expect_status "read $1" 200
    [[ "$(js "$2" "$work/b")" == true ]] && return 0
    ((SECONDS < deadline)) || fail "account $1: '$2' never held: $(command cat "$work/b")"
    sleep 5
  done
}

prices_api() {
  groups_api
  local f="$out/api/price-sync.md" rows
  begin "$f" "POST /delivery/carriers/:id/price-sync" "Asks for the account's prices to be read again. The worker's scheduled task \`carrier-price-sync\` does it within a minute and writes them into every pricing option that names the account (\`delivery.carriers.edit\`)."
  transcript price-sync "Ask: 202, pending" POST "$(path_of ok /price-sync)" - 202
  assert_js pending 'b.priceSync.pending===true' "$work/b"
  wait_account ok 'b.priceSync.syncedAt!==null&&b.priceSync.problem===null&&!b.priceSync.pending'
  emit_rest "$f" "After the task: when prices were last written" GET "$(path_of ok)" -
  rows=$(sql_one "SELECT \"provinceCode\" || '  home ' || \"baseHome\" || '  desk ' || \"baseDesk\" FROM delivery_fee_rate WHERE \"groupId\" = $group AND \"provinceCode\" IN ('09','16','31') ORDER BY 1")
  emit_cli "$f" "The carrier's prices in the pricing option" "select the base prices of wilayas 09, 16 and 31 of the option" "$rows"
  foreign price-sync "Another business's account: 404" POST "$(path_of ok /price-sync)" - 404
  courier=$(member_id "$owner" "$demo" "$CLERK")
  rest POST /delivery/carriers "$(connect_body 'Centre courier' "$courier")" "$owner" "$demo"; expect_status courier 201
  ACCOUNTS[courier]=$(js 'b.id' "$work/b"); remember_id ACCOUNT_COURIER "${ACCOUNTS[courier]}"
  transcript price-sync "A carrier that gives no prices: 422" POST "$(path_of courier /price-sync)" - 422
  wait_account down 'b.credentialsUnchecked&&b.priceSync.problem==="unavailable"'
  emit_rest "$f" "A carrier that is down: its sign-in is still not checked" GET "$(path_of down)" -
  wait_account slow 'b.priceSync.problem==="rate_limited"'
  emit_rest "$f" "A carrier that asked us to slow down (429, Retry-After)" GET "$(path_of slow)" -
  wait_account noprices 'b.priceSync.problem==="no_prices"'
  wait_account late 'b.priceSync.problem==="auth"&&b.status==="auth_failed"'
  wait_account unused 'b.priceSync.problem==="unused"'

  begin "$out/api/delete-guard.md" "DELETE /delivery/carriers/:id while a pricing option names it (issue 622)" "Refused until no pricing option names the account."
  transcript delete-guard "A pricing option names it: 409, nothing removed" DELETE "$(path_of ok)" - 409
  assert_js "delete guard" 'b.code==="carriers.account-busy"' "$work/b"
  foreign delete-guard "Another business: 404" DELETE "$(path_of ok)" - 404
  transcript delete-guard "An account no option names: 204" DELETE "$(path_of courier)" - 204
}

# --- parcels -----------------------------------------------------------------------------------------------------------
webhook() { # webhook <title> <method> <path-and-query> <body|-> <signature|-> <status>
  local -a args=(-sS -X "$2" -D "$work/h" -o "$work/b" --max-time 30)
  local shown=''
  [[ "$4" != - ]] && args+=(-H "$json" --data-binary "$4") && shown=$json
  [[ "$5" != - ]] && args+=(-H "X-YALIDINE-SIGNATURE: $5") && shown+=$'\nX-YALIDINE-SIGNATURE: [REDACTED]'
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$3") || status=000
  expect_status "$1" "$6"
  SHOWN_HEADERS=$shown SHOWN_BODY=$4 TITLE=$1 METHOD=$2 URL="$api$3" KEEP_HEADERS=x-content-type-options \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$webhook_file"
}
signature_of() { printf '%s' "$1" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -r | command awk '{print $1}'; }
event_body() { # event_body <event-id> <tracking> <status> [reason]
  vars "{type:'parcel_status_updated',events:[{event_id:'$1',occurred_at:'$(TZ=Africa/Algiers date '+%Y-%m-%d %H:%M:%S')',data:{tracking:'$2',status:'$3'${4:+,reason:'$4'}}}]}"
}

wait_tracking() { # wait_tracking <order-id> <tracking-status>: until the worker has applied a webhook
  local deadline=$((SECONDS + SETTLE_SECONDS))
  until rest GET "/orders/tracking/$1" - "$owner" "$demo" && [[ "$(js "b.trackingStatus==='$2'||b.row?.trackingStatus==='$2'" "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "the webhook was not applied: $(command head -c 800 "$work/b")"
    sleep 3
  done
}

webhooks_api() {
  local path="/webhooks/yalidine/$ok_key" body
  webhook_file="$out/api/webhook-subscription.md"
  begin "$webhook_file" "GET /webhooks/:provider/:accountKey" "The carrier's subscription check: the token is echoed as plain text for a known account's address (D5413)."
  webhook "The check: its token" GET "$path?subscribe=1&crc_token=synthetic_crc-01" - - 200
  [[ "$(command cat "$work/b")" == synthetic_crc-01 ]] || fail "the token is not echoed"
  webhook "An unknown address: 404" GET "/webhooks/yalidine/00000000000000000000000000000000?subscribe=1&crc_token=synthetic_crc-01" - - 404
  webhook "A token we do not echo: 404" GET "$path?subscribe=1&crc_token=%3Cb%3E" - - 404
  webhook_file="$out/api/webhook-status.md"
  begin "$webhook_file" "POST /webhooks/:provider/:accountKey" "A status update signed with the account's webhook secret. The worker applies it to the parcel with that tracking number."
  body=$(event_body evt-1 "$TRACKING" 'Sorti en livraison')
  webhook "A wrong signature: 401, nothing stored" POST "$path" "$body" "$(printf '0%.0s' {1..64})" 401
  webhook "Signed: 200" POST "$path" "$body" "$(signature_of "$body")" 200
  webhook "The same again: 200, applied once" POST "$path" "$body" "$(signature_of "$body")" 200
  wait_tracking "$ORDER_SENT" out-for-delivery
  emit_rest "$webhook_file" "The parcel after it" GET "/orders/tracking/$ORDER_SENT" -
  [[ "$(sql_one "SELECT count(*) FROM parcel_event WHERE \"codOrderId\" = $ORDER_SENT AND \"rawStatus\" = 'Sorti en livraison'")" == 1 ]] || fail "the event was applied more than once"
}

labels_api() {
  local job url deadline
  begin "$out/api/labels.md" "POST /orders/labels and GET /orders/labels/:id (a carrier's own label)" "The worker fetches the carrier's label and joins it into the job's one private PDF."
  transcript labels "Ask: 202, queued" POST /orders/labels "{\"ids\":[\"$ORDER_SENT\"]}" 202
  job=$(js 'b.id' "$work/b"); remember_id LABEL_JOB "$job"
  deadline=$((SECONDS + SETTLE_SECONDS))
  until rest GET "/orders/labels/$job" - "$owner" "$demo" && [[ "$(js 'b.status' "$work/b")" == done ]]; do
    ((SECONDS < deadline)) || fail "the label job is not done: $(command cat "$work/b")"
    sleep 2
  done
  emit_rest "$out/api/labels.md" "Done, with a private link (signature redacted)" GET "/orders/labels/$job" -
  url=$(js 'b.file.url' "$work/b")
  curl -fsS -o "$work/labels.pdf" "$url" || fail "the label PDF did not download"
  pdftoppm -r 110 -png -singlefile "$work/labels.pdf" "$work/shots/label-carrier"
}

send_order() { # send_order <name> [transcript] [account-key] -> ORDER_ID dispatched with that account (the working one)
  local account=${ACCOUNTS[${3:-ok}]}
  new_order "$1" yes
  rest POST /orders/dispatch "$(dispatch_body "$account" "$ORDER_ID")" "$owner" "$demo"; expect_status "dispatch $1" 202
  local batch; batch=$(js 'b.dispatchBatchId' "$work/b")
  [[ -z "${2:-}" ]] || emit_rest "$2" "Dispatch: 202" POST /orders/dispatch "$(dispatch_body "$account" "$ORDER_ID")"
  wait_batch "$batch"
  assert_js "sent $1" 'b.dispatchedOrders.length===1' "$work/b"
  [[ -z "${2:-}" ]] || emit_rest "$2" "The worker has created the parcel at the carrier" GET "/orders/dispatch/$batch" -
}

undispatch_order() { # undispatch_order <transcript-name> <order-id>
  local batch deadline=$((SECONDS + SETTLE_SECONDS))
  transcript "$1" "Ask: 202" POST /orders/undispatch "{\"ids\":[\"$2\"]}" 202
  batch=$(js 'b.batchId' "$work/b")
  until rest GET "/orders/tracking/actions/$batch" - "$owner" "$demo" && [[ "$status" == 200 && "$(js 'b.results.every((r)=>r.status!=="open")' "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "the undispatch did not settle: $(command cat "$work/b")"
    sleep 2
  done
  assert_js undispatched 'b.results[0].status==="done"' "$work/b"
  emit_rest "$out/api/$1.md" "The carrier has cancelled it" GET "/orders/tracking/actions/$batch" -
}

parcels_api() {
  local f="$out/api/dispatch.md"
  begin "$f" "POST /orders/dispatch with a Yalidine account" "One order, one parcel at the (synthetic) carrier."
  send_order 'Nour Belaid' "$f"
  ORDER_SENT=$ORDER_ID
  rest GET "/orders/$ORDER_SENT/parcel" - "$owner" "$demo"; expect_status parcel 200
  TRACKING=$(js 'b.parcel.trackingNumber' "$work/b")
  [[ "$TRACKING" == yal-SYN* ]] || fail "the tracking number is '$TRACKING'"
  emit_rest "$f" "The parcel, with the carrier's own number" GET "/orders/$ORDER_SENT/parcel" -
  webhooks_api
  labels_api
  send_order 'Karim Messaoudi'
  begin "$out/api/undispatch.md" "POST /orders/undispatch with a Yalidine account" "The worker cancels the parcel at the carrier; the order is Confirmed again."
  undispatch_order undispatch "$ORDER_ID"
}

write_facts() { printf '{"channelToken":"%s","group":"%s","order":"%s"}' "$demo" "$group" "$ORDER_SENT" >"$work/facts.json"; }
