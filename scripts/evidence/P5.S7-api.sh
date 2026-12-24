# shellcheck shell=bash
# The API part of scripts/evidence/P5.S7.sh: an Elogistia account at the synthetic carrier (P5.S7-carrier-stub.mjs), its
# prices, a dispatch, the shared poll job up to delivery, the carrier's label and a cancel. Defines elogistia_api and
# connect_only_api.
# shortcut: the account, price and wait helpers come from P5.S4-api.sh, which only defines functions when sourced.
# shellcheck source=P5.S4-api.sh
. scripts/evidence/P5.S4-api.sh

# These carriers have no webhook, so no webhook key to hide.
keep_account() {
  ACCOUNTS[$1]=$(js 'b.id' "$work/b"); remember_id "ACCOUNT_${1^^}" "${ACCOUNTS[$1]}"
}
# account_body <name> <key>: hand-written, never a credential.
account_body() {
  vars "{system:'elogistia',name:'$1',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:{apiKey:'evidence-$2'}}"
}
# A transcript that hides the key of the connect form.
shown_transcript() {
  local shown
  rest "$3" "$4" "$5" "${7:-$owner}" "${8:-$demo}"; expect_status "$2" "$6"
  shown=$(command sed -E 's/"apiKey":"[^"]*"/"apiKey":"[REDACTED]"/g' <<<"$5")
  emit_rest "$out/api/$1.md" "$2" "$3" "$4" "$shown"
}

open_flag() {
  local body staff q deadline
  body=$(account_body 'Too early' ok)
  begin "$out/api/connect.md" "POST /delivery/carriers (Elogistia)" "Connects an account after one small read at the carrier. The adapter is experimental, so it needs the platform flag \`$FLAG_KEY\`, seeded off."
  shown_transcript connect "Flag off: the system is not available, 422" POST /delivery/carriers "$body" 422
  DEMO_OWNER_PASSWORD=$SUPERADMIN_PASSWORD login "$SUPERADMIN_USERNAME"; staff=$LAST_TOKEN
  q='mutation ($input: FeatureFlagOverrideInput!) { setFeatureFlagOverride(input: $input) { key } }'
  gql "$q" "$(vars "{input:{key:'$FLAG_KEY',scope:'BUSINESS',scopeId:'$demo_business',enabled:true}}")" "$staff" -; expect_ok override
  deadline=$((SECONDS + 120))
  until rest GET /delivery/carriers/catalogue - "$owner" "$demo" && [[ "$(js 'b.families.flatMap((x)=>x.systems).find((s)=>s.key==="elogistia").status' "$work/b")" == available ]]; do
    ((SECONDS < deadline)) || fail "the flag override is not read"
    sleep 3
  done
}

# wait_status <order> <status>: until the poll job has applied it.
wait_status() {
  local deadline=$((SECONDS + SETTLE_SECONDS))
  until rest GET "/orders/$1/parcel" - "$owner" "$demo" && [[ "$(js "b.parcel.trackingStatus==='$2'" "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "order $1 never became $2: $(command head -c 800 "$work/b")"
    sleep 5
  done
}

# A carrier without official documents (Zimou stands for the three): saved, not checked, and never dispatched with.
connect_only_api() {
  local body
  begin "$out/api/connect-only.md" "A carrier that can be connected and not used yet (Zimou)" "Its API document is not public, so nothing is ever sent to it."
  body=$(vars "{system:'zimou',name:'Zimou',autoValidate:false,writeOpeningNote:false,openingAllowed:false,fields:{apiToken:'$CARRIER_TOKEN'}}")
  transcript connect-only "Connect: 201, not checked" POST /delivery/carriers "$body" 201
  assert_js "not checked" 'b.credentialsUnchecked===true' "$work/b"
  keep_account zimou
  reset_limits
  new_order 'Lina Haddad' yes
  transcript connect-only "Dispatch with it: refused before anything is queued" POST /orders/dispatch "$(dispatch_body "${ACCOUNTS[zimou]}" "$ORDER_ID")" 202
  assert_js "refused" 'JSON.stringify(b.preflightFailures).includes("carrierNotReady")' "$work/b"
}

elogistia_api() {
  local f="$out/api/dispatch.md" batch rows
  open_flag
  shown_transcript connect "The carrier accepts the key: 201, no credential in the answer" POST /delivery/carriers "$(account_body 'Elogistia Alger' ok)" 201
  assert_js connect 'b.credentials.apiKey.isSet&&!JSON.stringify(b).includes("evidence-ok")' "$work/b"
  keep_account ok
  shown_transcript connect "The carrier refuses it: 422, nothing saved" POST /delivery/carriers "$(account_body 'Wrong key' refused)" 422
  reset_limits
  foreign connect "Another business's account: 404" GET "$(path_of ok)" - 404

  read_defaults
  create_group 'Prix Elogistia' "${ACCOUNTS[ok]}"; expect_ok "fee group"
  group=$(js 'b.data.createDeliveryFeeGroup.id' "$work/b"); remember_id GROUP "$group"
  wait_account ok 'b.priceSync.syncedAt!==null&&b.priceSync.problem===null&&!b.priceSync.pending'
  begin "$out/api/prices.md" "Elogistia prices in a pricing option" "The scheduled task \`carrier-price-sync\` read them. A wilaya of law 26-06 takes the price of the wilaya it came from."
  emit_rest "$out/api/prices.md" "When prices were last written" GET "$(path_of ok)" -
  rows=$(sql_one "SELECT \"provinceCode\" || '  home ' || \"baseHome\" || '  desk ' || \"baseDesk\" FROM delivery_fee_rate WHERE \"groupId\" = $group AND \"provinceCode\" IN ('16','31','68') ORDER BY 1")
  emit_cli "$out/api/prices.md" "The base prices" "select the base prices of wilayas 16, 31 and 68 of the option" "$rows"

  reset_limits
  begin "$f" "POST /orders/dispatch with an Elogistia account" "One order, one parcel at the (synthetic) carrier. Its statuses come from the shared job \`carrier-poll-tick\`."
  send_order 'Nour Belaid' "$f"
  ORDER_SENT=$ORDER_ID
  rest GET "/orders/$ORDER_SENT/parcel" - "$owner" "$demo"; expect_status parcel 200
  [[ "$(js 'b.parcel.trackingNumber' "$work/b")" == ELO-SYN* ]] || fail "not the carrier's own number"
  labels_api
  wait_status "$ORDER_SENT" delivered
  emit_rest "$f" "Polled: the parcel is delivered" GET "/orders/$ORDER_SENT/parcel" -

  send_order 'Karim Messaoudi'
  begin "$out/api/undispatch.md" "POST /orders/undispatch with an Elogistia account" "The worker cancels the parcel at the carrier; the order is Confirmed again."
  transcript undispatch "Ask: 202" POST /orders/undispatch "{\"ids\":[\"$ORDER_ID\"]}" 202
  batch=$(js 'b.batchId' "$work/b")
  local deadline=$((SECONDS + SETTLE_SECONDS))
  until rest GET "/orders/tracking/actions/$batch" - "$owner" "$demo" && [[ "$status" == 200 && "$(js 'b.results.every((r)=>r.status!=="open")' "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "the undispatch did not settle: $(command cat "$work/b")"
    sleep 2
  done
  assert_js undispatched 'b.results[0].status==="done"' "$work/b"
  emit_rest "$out/api/undispatch.md" "The carrier has cancelled it" GET "/orders/tracking/actions/$batch" -
}
