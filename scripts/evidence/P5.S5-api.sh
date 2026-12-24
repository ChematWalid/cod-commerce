# shellcheck shell=bash
# The API part of scripts/evidence/P5.S5.sh: the experimental flag, a generic and a brand Ecotrack account, the refusals,
# the price sync, then three parcels dispatched, validated, refreshed and labelled. Defines flag_api, accounts_api,
# prices_api, parcels_api.
# shortcut: the transcript, group, wait and label helpers come from P5.S4-api.sh, which only defines when sourced.
# shellcheck source=P5.S4-api.sh
. scripts/evidence/P5.S4-api.sh

# Reserved by RFC 6761: no such host exists, and the run never resolves it.
ADDRESS=https://carrier.example.test
BRAND='DHD Alger'

# account_body <system> <name> <token> [address]
account_body() {
  vars "{system:'$1',name:'$2',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:{${4:+baseUrl:'$4',}apiToken:'$3'}}"
}
keep() { # keep <key>: the account the last call answered
  ACCOUNTS[$1]=$(js 'b.id' "$work/b"); remember_id "ACCOUNT_${1^^}" "${ACCOUNTS[$1]}"
}

flag_api() {
  local f="$out/api/experimental-flag.md" body q staff
  begin "$f" "The platform flag \`$FLAG_KEY\`" "The Ecotrack adapters are built from unverified sources, so they connect only behind this flag, seeded off. Here staff open it for one business."
  body=$(account_body dhd 'Too early' "$CARRIER_TOKEN")
  transcript experimental-flag "Flag off: the system is not available, 422" POST /delivery/carriers "$body" 422
  assert_js "flag off" 'b.code==="carriers.system-unavailable"' "$work/b"
  DEMO_OWNER_PASSWORD=$SUPERADMIN_PASSWORD login "$SUPERADMIN_USERNAME"; staff=$LAST_TOKEN
  q='mutation ($input: FeatureFlagOverrideInput!) { setFeatureFlagOverride(input: $input) { key defaultEnabled overrides { scope scopeId enabled } } }'
  gql "$q" "$(vars "{input:{key:'$FLAG_KEY',scope:'BUSINESS',scopeId:'$demo_business',enabled:true}}")" "$staff" -; expect_ok override
  emit_gql "$f" "Platform staff open it for the demo business" '(none)'
  local deadline=$((SECONDS + 120))
  until rest GET /delivery/carriers/catalogue - "$owner" "$demo" && [[ "$(js 'b.families.flatMap((x)=>x.systems).find((s)=>s.key==="dhd").status' "$work/b")" == available ]]; do
    ((SECONDS < deadline)) || fail "the flag override is not read"
    sleep 3
  done
  assert_js catalogue '(()=>{const s=Object.fromEntries(b.families.flatMap((x)=>x.systems).map((x)=>[x.key,x.status]));return ["ecotrack","dhd","anderson","tsl","navex","48hr","packers"].every((k)=>s[k]==="available")&&s["48hr-2"]==="coming_soon"})()' "$work/b"
  foreign experimental-flag "The other business is still refused: 422" POST /delivery/carriers "$body" 422
}

accounts_api() {
  reset_limits
  begin "$out/api/connect.md" "POST /delivery/carriers (Ecotrack)" "Connects an account after one request that checks the token. The generic system takes the carrier's address, a named company only the token. No answer holds a credential."
  transcript connect "The generic system, with the carrier's address: 201" POST /delivery/carriers "$(account_body ecotrack 'Ecotrack Oran' "$CARRIER_TOKEN" "$ADDRESS")" 201
  assert_js generic 'b.credentialsUnchecked===false' "$work/b"
  keep generic
  transcript connect "A named company, token only: 201" POST /delivery/carriers "$(account_body dhd "$BRAND" "$CARRIER_TOKEN")" 201
  assert_js brand 'b.credentialsUnchecked===false' "$work/b"
  keep ok

  reset_limits
  begin "$out/api/refusals.md" "POST /delivery/carriers, refused" "Nothing is saved. The address check shown here is the one on the typed value; the check of what a public name resolves to is in the real HTTP client, which this run replaces."
  transcript refusals "A private address: 400, the field is named" POST /delivery/carriers "$(account_body ecotrack 'Private' "$CARRIER_TOKEN" https://192.168.1.10)" 400
  assert_js private 'b.code==="carriers.fields-invalid"' "$work/b"
  transcript refusals "An address without https: 400" POST /delivery/carriers "$(account_body ecotrack 'Plain' "$CARRIER_TOKEN" http://carrier.example.test)" 400
  transcript refusals "The carrier refuses the token: 422" POST /delivery/carriers "$(account_body dhd 'Wrong token' "$CARRIER_TOKEN-refused")" 422
  assert_js token 'b.code==="carriers.auth-failed"' "$work/b"
  reset_limits
}

prices_api() {
  local f="$out/api/price-sync.md" rows
  begin "$f" "POST /delivery/carriers/:id/price-sync" "A pricing option names the account; the worker's task \`carrier-price-sync\` writes the carrier's prices into it."
  read_defaults
  create_group 'Prix DHD' "${ACCOUNTS[ok]}"; expect_ok "group"
  group=$(js 'b.data.createDeliveryFeeGroup.id' "$work/b"); remember_id GROUP "$group"
  transcript price-sync "Ask: 202, pending" POST "$(path_of ok /price-sync)" - 202
  wait_account ok 'b.priceSync.syncedAt!==null&&b.priceSync.problem===null&&!b.priceSync.pending'
  emit_rest "$f" "After the task: when prices were last written" GET "$(path_of ok)" -
  rows=$(sql_one "SELECT \"provinceCode\" || '  home ' || \"baseHome\" || '  desk ' || \"baseDesk\" FROM delivery_fee_rate WHERE \"groupId\" = $group AND \"provinceCode\" IN ('09','16','31') ORDER BY 1")
  emit_cli "$f" "The carrier's prices in the pricing option" "select the base prices of wilayas 09, 16 and 31 of the option" "$rows"
  foreign price-sync "Another business's account: 404" POST "$(path_of ok /price-sync)" - 404
}

# act <file> <title> <path> <order-id...>: asks for a parcel action and waits until every order of it is done.
act() {
  local file=$1 title=$2 path=$3 body batch deadline
  shift 3
  body="{\"ids\":$(ids_json "$@")}"
  transcript "$file" "$title: 202" POST "$path" "$body" 202
  batch=$(js 'b.batchId' "$work/b")
  deadline=$((SECONDS + SETTLE_SECONDS))
  until rest GET "/orders/tracking/actions/$batch" - "$owner" "$demo" && [[ "$status" == 200 && "$(js 'b.results.every((r)=>r.status!=="open")' "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "$file did not settle: $(command cat "$work/b")"
    sleep 3
  done
  assert_js "$file" 'b.results.every((r)=>r.status==="done")' "$work/b"
  emit_rest "$out/api/$file.md" "Every order is done" GET "/orders/tracking/actions/$batch" -
}

parcels_api() {
  local f="$out/api/dispatch.md" name batch ids=() numbers=()
  begin "$f" "POST /orders/dispatch with an Ecotrack account" "Three orders, three parcels at the (synthetic) carrier, waiting to be validated."
  for name in 'Nour Belaid' 'Karim Messaoudi' 'Lina Haddad'; do
    new_order "$name" yes
    ids+=("$ORDER_ID"); numbers+=("$ORDER_NUMBER")
  done
  rest POST /orders/dispatch "$(dispatch_body "${ACCOUNTS[ok]}" "${ids[@]}")" "$owner" "$demo"; expect_status dispatch 202
  emit_rest "$f" "Dispatch: 202" POST /orders/dispatch "$(dispatch_body "${ACCOUNTS[ok]}" "${ids[@]}")"
  batch=$(js 'b.dispatchBatchId' "$work/b")
  wait_batch "$batch"
  assert_js sent 'b.dispatchedOrders.length===3' "$work/b"
  emit_rest "$f" "The worker has created the parcels at the carrier" GET "/orders/dispatch/$batch" -
  ORDER_SENT=${ids[0]}
  rest GET "/orders/$ORDER_SENT/parcel" - "$owner" "$demo"; expect_status parcel 200
  assert_js tracking 'b.parcel.trackingNumber.startsWith("ECO-SYN")' "$work/b"
  emit_rest "$f" "The parcel, with the carrier's own number" GET "/orders/$ORDER_SENT/parcel" -

  begin "$out/api/validate.md" "POST /orders/validate with an Ecotrack account" "The worker tells the carrier that each parcel is ready."
  act validate Ask /orders/validate "${ids[@]}"
  begin "$out/api/refresh.md" "POST /orders/tracking/refresh with an Ecotrack account" "Asks the carrier where the parcels are now, through the same events as the scheduled poll."
  act refresh Ask /orders/tracking/refresh "${ids[@]}"
  rest GET "/orders/tracking/$ORDER_SENT" - "$owner" "$demo"; expect_status refreshed 200
  assert_js refreshed 'b.trackingStatus==="out-for-delivery"||b.row?.trackingStatus==="out-for-delivery"' "$work/b"
  emit_rest "$out/api/refresh.md" "One parcel afterwards" GET "/orders/tracking/$ORDER_SENT" -
  labels_api
  ORDER_NUMBERS=$(ids_json "${numbers[@]}")
}

write_facts() { printf '{"channelToken":"%s","orders":%s}' "$demo" "$ORDER_NUMBERS" >"$work/facts.json"; }
