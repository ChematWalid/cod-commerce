# shellcheck shell=bash
# shellcheck source=P6.S6-api.sh
. scripts/evidence/P6.S6-api.sh
# shellcheck source=P6.S3-dues.sh
. scripts/evidence/P6.S3-dues.sh
# shellcheck source=P6.S3-cash.sh
. scripts/evidence/P6.S3-cash.sh
# shellcheck source=P6.S3-stock.sh
. scripts/evidence/P6.S3-stock.sh

COURIER_NAME='Test courier'
STARTING_CASH=500000
RETURN_FEE=250
LOST_WORTH=3000
CALLS_A_MINUTE=60
WALLETS_MOST=50
ORDER_TOTAL=3500
DELIVERED_BEFORE_TODAY='2 days'
LISTED=100
COLLECTOR=collectionsview@demo.example.test
COLLECTOR_ROLE='Demo collections viewer'
FINANCE_KEYS='finance.wallets.view finance.carrier-cash.view finance.refunds.view'
HELD_BY_COURIER=(paid paid_too waiting waiting_too older back refunded overpaid reviewed swapped_first)
CAME_BACK=(billed returned)
LOST=(lost_expected lost_received lost_found lost_given_back)
PROBES=()

transcript_of() { printf '%s/api/%s.md' "$out" "$1"; }

describe_routes() {
  local name route text
  while IFS='|' read -r name route text; do begin "$(transcript_of "$name")" "$route" "$text"; done <<'ROUTES'
wallets|GET /finance/wallets|The wallets of the business. Any permission that names a wallet opens it; the balances need `finance.wallets.view` and `inventory.buy-prices`.
wallet-create|POST /finance/wallets|Adds a wallet. Needs `finance.wallets.manage`.
wallet-change|PATCH /finance/wallets/:id|Renames, archives or brings back a wallet. Needs `finance.wallets.manage`.
wallet-balance|POST /finance/wallets/:id/balance|Records what a wallet really holds. Needs `finance.wallets.correct`, `finance.wallets.view` and `inventory.buy-prices`.
movements|POST /finance/movements|Records money in or out of a wallet. Needs `finance.entries.record`, for capital `finance.wallets.correct`.
transfers|POST /finance/transfers|Moves money between two wallets. Needs `finance.transfers.record`.
transactions|GET /finance/transactions|The ledger. Needs `finance.wallets.view` and `inventory.buy-prices`.
charges|GET /finance/carriers/:agentId/charges|What a delivery company charges. Needs `finance.carrier-cash.view`.
charge-payment|POST /finance/carriers/:agentId/charges/payments|Pays charges from a wallet. Needs `finance.carrier-charges.pay` and `finance.carrier-cash.view`.
charge-correction|POST /finance/carriers/:agentId/charges/:entryId/correction|The company billed another amount. Needs `finance.carrier-balance.correct` and `finance.carrier-cash.view`.
charge-undo|POST /finance/carriers/:agentId/charges/:entryId/undo|Undoes a payment of charges. Needs `finance.collections.undo` and `finance.carrier-cash.view`.
carrier-cash|GET /finance/cashout/delivery/summary|What each delivery company holds and is owed. Needs `finance.carrier-cash.view`.
held-orders|GET /finance/cashout/delivery/:agentId/orders|The orders whose cash a company holds. Needs `finance.carrier-cash.view`.
collections|GET /finance/cashout/delivery/payouts|The collections recorded. Needs `finance.carrier-cash.view`.
collection-record|POST /finance/cashout/delivery|Records a collection. Needs `finance.collections.record` and `finance.carrier-cash.view`, and `finance.carrier-balance.correct` when it writes money off.
collection-preview|POST /finance/cashout/delivery/preview|Works a collection or an opening balance out and saves nothing. Needs `finance.collections.record`, for an opening balance `finance.carrier-balance.correct`, and `finance.carrier-cash.view`.
opening-balance|POST /finance/cashout/delivery/opening-balance|Settles what was paid out before the app was used. Needs `finance.carrier-balance.correct` and `finance.carrier-cash.view`.
collection-undo|POST /finance/cashout/delivery/:collectionId/undo|Takes a collection back. Needs `finance.collections.undo` and `finance.carrier-cash.view`.
refunds|GET /finance/refunds|What is owed to buyers. Needs `finance.refunds.view`.
refund-entries|POST /finance/refunds/:id/entries|Pays a refund (`finance.refunds.record`), corrects a payment or lowers the amount (`finance.refunds.correct`). Also needs `finance.refunds.view`.
compensations|GET /finance/compensations|What delivery companies owe for lost parcels. Needs `finance.carrier-cash.view`.
compensation-entries|POST /finance/compensations/:id/entries|What is expected, received, given back or kept for a lost parcel. Needs `finance.compensations.record` or `finance.compensations.correct`, and `finance.carrier-cash.view`.
money-map|GET /finance/money-map|Where the money is now. Needs `finance.carrier-cash.view` or `inventory.buy-prices`, and tells each reader only what they may see.
outlook|GET /finance/outlook|What falls due against the cash. Needs `finance.wallets.view`, `inventory.buy-prices` and `finance.expenses.view`.
settings|GET /finance/settings|The return fee counted when an account names none. Needs `finance.carrier-cash.view`.
settings-change|PUT /finance/settings|Changes that fee. Needs `finance.settings.edit` and `finance.carrier-cash.view`.
ROUTES
}

once_body() { vars "{$1,idempotencyKey:'$(new_key)'}"; }

shown() { step "$(transcript_of "$1")" "${@:2}"; }

probe() { PROBES+=("$1|$2|$3|$4|${5:-}"); }

probed() {
  local title=$1 wanted=$2 entry file method path body code check
  for entry in "${PROBES[@]}"; do
    IFS='|' read -r file method path body code <<<"$entry"
    [[ "$wanted" == 403 || -n "$code" ]] || continue
    check=''
    [[ "$wanted" == 403 ]] || check="b.code==='$code'"
    shown "$file" "$title" "$method" "$path" "$body" "$wanted" "$check"
  done
}

refused_everywhere() {
  INVENTORY_KEYS=$FINANCE_KEYS as_member orders.view
  probed 'A member without a finance permission: 403' 403
  reset_limits
  as_other_business
  probed 'Another business names it: 404' 404
}

finance_until() {
  local what=$1 path=$2 check=$3 deadline=$((SECONDS + SETTLE_SECONDS))
  until rest GET "$path" - "$owner" "$demo" && [[ "$status" == 200 && "$(js "$check" "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "$what: $(command head -c 800 "$work/b")"
    sleep 2
  done
}

quiet_post() {
  rest POST "$1" "$2" "$owner" "$demo"
  expect_status "$3" 201
}

wallets_api() {
  local bag body
  as_owner
  shown wallets 'The first look makes the default wallet' GET /finance/wallets - 200 'b.wallets.length===1&&b.wallets[0].isDefault===true&&b.wallets[0].name===null'
  cash_wallet=$(js 'b.wallets[0].id' "$work/b")
  remember_id WALLET_CASH "$cash_wallet"
  probe wallets GET /finance/wallets -
  body=$(once_body "name:'Bank',currency:'DZD'")
  shown wallet-create 'A second wallet' POST /finance/wallets "$body" 201 'b.name==="Bank"&&b.isDefault===false&&b.balance==="0"'
  bank_wallet=$(js 'b.id' "$work/b")
  remember_id WALLET_BANK "$bank_wallet"
  shown wallet-create 'The same request again: the same wallet' POST /finance/wallets "$body" 201 "b.id==='$bank_wallet'"
  shown wallet-create 'The same key with another body: 422' POST /finance/wallets "${body/Bank/Post office}" 422 'b.code==="finance.idempotency-key-reused"'
  probe wallet-create POST /finance/wallets "$body"
  body=$(once_body "name:'Bank account'")
  shown wallet-change 'Renamed' PATCH "/finance/wallets/$bank_wallet" "$body" 200 'b.name==="Bank account"'
  shown wallet-change 'The default wallet is never archived: 409' PATCH "/finance/wallets/$cash_wallet" "$(once_body 'archived:true')" 409 \
    'b.code==="finance.wallet-is-default"'
  probe wallet-change PATCH "/finance/wallets/$bank_wallet" "$body" finance.wallet-not-found
  body=$(once_body "kind:'capital-add',walletId:'$cash_wallet',amount:$STARTING_CASH,note:'Starting cash'")
  shown movements 'The owner puts money in' POST /finance/movements "$body" 201 'b.id!==null&&b.isOverdrawn===false'
  probe movements POST /finance/movements "$body" finance.wallet-not-found
  bag=$(once_body "kind:'spend',walletId:'$bank_wallet',amount:3000,note:'Parcel bags'")
  shown movements 'More is spent than the wallet holds: saved, and said' POST /finance/movements "$bag" 201 'b.id!==null&&b.isOverdrawn===true'
  body=$(once_body "fromWalletId:'$cash_wallet',toWalletId:'$bank_wallet',amount:50000")
  shown transfers 'From the cash to the bank' POST /finance/transfers "$body" 201 'b.id!==null&&b.isOverdrawn===false'
  shown transfers 'To the same wallet: 422' POST /finance/transfers "$(once_body "fromWalletId:'$cash_wallet',toWalletId:'$cash_wallet',amount:1")" 422 \
    'b.code==="finance.same-wallet"'
  probe transfers POST /finance/transfers "$body" finance.wallet-not-found
  body=$(once_body "actual:46500,note:'The bank statement says so'")
  shown wallet-balance 'The bank holds 500 less than the entries say' POST "/finance/wallets/$bank_wallet/balance" "$body" 200 'b.id!==null'
  shown wallet-balance 'Counted again, and right: nothing is written' POST "/finance/wallets/$bank_wallet/balance" \
    "$(once_body "actual:46500,note:'Counted again'")" 200 'b.id===null'
  probe wallet-balance POST "/finance/wallets/$bank_wallet/balance" "$body" finance.wallet-not-found
  shown transactions 'Everything that happened in the bank wallet' GET "/finance/transactions?walletIds=$bank_wallet" - 200 \
    'b.rows.length===3&&b.totals.length===1&&b.totals[0].net==="46500"&&Object.keys(b.members).length===1'
  shown transactions 'A last day before the first: 422' GET '/finance/transactions?from=2026-12-31&to=2026-12-01' - 422 'b.code==="finance.invalid-input"'
  probe transactions GET "/finance/transactions?walletIds=$bank_wallet" - finance.wallet-not-found
}

settings_api() {
  local body
  as_owner
  shown settings 'Nobody set it: the default' GET /finance/settings - 200 'b.returnFee===200'
  probe settings GET /finance/settings -
  body=$(once_body "returnFee:$RETURN_FEE")
  shown settings-change 'Another fee' PUT /finance/settings "$body" 200 "b.returnFee===$RETURN_FEE"
  shown settings-change 'A negative fee: 422' PUT /finance/settings "$(once_body 'returnFee:-1')" 422 'b.code==="finance.invalid-input"'
  probe settings-change PUT /finance/settings "$body"
}

lose_parcel() {
  rest POST "$(lost_path "$1")" "$(lost_body)" "$owner" "$demo"
  expect_status "lose $1" 201
}

find_parcel() {
  end_of "$1"
  rest POST "$(correct_path "$1")" "{\"endId\":\"$END\",\"to\":\"delivered\"}" "$owner" "$demo"
  expect_status "$1 was delivered" 201
  finance_until "the loss of $1 is taken back" "/finance/compensations?parcelId=${PARCELS[$1]}" 'b.rows.length===1&&b.rows[0].isReversed===true'
}

money_orders() {
  local key courier_account
  as_owner
  reset_limits
  connect_account test-exchange "$COURIER_NAME" '{}'
  courier_account=$ACCOUNT_ID
  remember_id COURIER "$courier_account"
  new_product 'Synthetic cap' '' "$SHIRT_PRICE"
  cap=$VARIANT_ID
  shirts_order paid 'Karim Messaoudi' 'Synthetic linen shirt'
  shirts_order paid_too 'Farid Benali' 'Synthetic jersey shirt'
  shirts_order waiting 'Samia Kaci' 'Synthetic cotton shirt'
  shirts_order waiting_too 'Omar Brahimi' 'Synthetic silk shirt'
  shirts_order older 'Yacine Haddad' 'Synthetic wool shirt'
  shirts_order back 'Lina Toumi' 'Synthetic velvet shirt'
  shirts_order refunded 'Walid Ferhat' 'Synthetic flannel shirt'
  shirts_order overpaid 'Nadia Belkacem' 'Synthetic poplin shirt'
  shirts_order reviewed 'Rania Haddad' 'Synthetic satin shirt'
  shirts_order swapped_first 'Amel Zerrouki' 'Synthetic denim shirt'
  shirts_order billed 'Nour Belaid' 'Synthetic tweed shirt'
  shirts_order returned 'Mourad Saidi' 'Synthetic muslin shirt'
  shirts_order lost_expected 'Rachid Ouali' 'Synthetic twill shirt'
  shirts_order lost_received 'Nadia Cherif' 'Synthetic canvas shirt'
  shirts_order lost_found 'Hajer Boualem' 'Synthetic oxford shirt'
  shirts_order lost_given_back 'Sofiane Merabet' 'Synthetic piqué shirt'
  ends_dispatch "$courier_account" "${HELD_BY_COURIER[@]}" "${CAME_BACK[@]}" "${LOST[@]}"
  for key in "${HELD_BY_COURIER[@]}"; do deliver_order "$key"; done
  for key in "${CAME_BACK[@]}"; do return_order "$key"; done
  for key in "${LOST[@]}"; do lose_parcel "$key"; done
  exchange_order swapped swapped_first
  ends_dispatch "$courier_account" swapped
  deliver_order swapped
  say_kept swapped 1
  quiet_put swapped "$(kept_body)"
  connect_account test-exchange 'Coastal courier' '{}'
  opened_account=$ACCOUNT_ID
  remember_id COURIER_OPENED "$opened_account"
  shirts_order opened 'Meriem Lounis' 'Synthetic corduroy shirt'
  ends_dispatch "$opened_account" opened
  deliver_order opened
  for key in older opened; do
    run_sql "UPDATE cod_order SET \"deliveredAt\" = \"deliveredAt\" - interval '$DELIVERED_BEFORE_TODAY' WHERE id = ${IDS[$key]}"
  done
  courier=$courier_account
}

overview_api() {
  as_owner
  shown money-map 'The owner sees every figure' GET /finance/money-map - 200 \
    'typeof b.atCarriers==="string"&&typeof b.inStock==="string"&&typeof b.workingMoney==="string"&&b.wallets.length===2&&b.lastCollection!==null'
  probe money-map GET /finance/money-map -
  shown outlook 'The next 30 days' GET '/finance/outlook?days=30' - 200 'typeof b.cashNow==="string"&&typeof b.cashAfter==="string"'
  shown outlook 'A window that is not offered: 422' GET '/finance/outlook?days=5' - 422 'b.code==="finance.invalid-input"'
  probe outlook GET '/finance/outlook?days=30' -
}

over_the_limit() {
  local file=$1 title=$2 path=$3 body=$4 answered=$5 asked
  reset_limits
  for ((asked = 0; asked < 2 * CALLS_A_MINUTE; asked++)); do
    rest POST "$path" "$body" "$owner" "$demo"
    [[ "$status" == "$answered" ]] || break
  done
  expect_status "$title" 429
  emit_rest "$(transcript_of "$file")" "$title" POST "$path" "$body"
  reset_limits
}

limits_api() {
  local path=/finance/cashout/delivery
  read_held "$courier"
  over_the_limit collection-preview 'More previews than one member may ask for in a minute: 429' "$path/preview" \
    "$(vars "{deliveryAgentId:'$courier',heldKey:'$HELD_KEY'}")" 200
  over_the_limit collection-record 'One wrong request again and again: 429' "$path" \
    "$(once_body "deliveryAgentId:'$courier',walletId:'$cash_wallet',heldKey:'older-figures'")" 409
}

every_wallet() {
  local made
  reset_limits
  as_other_business
  for ((made = 0; made <= WALLETS_MOST; made++)); do
    rest POST /finance/wallets "$(once_body "name:'Drawer $made',currency:'DZD'")" "$second_owner" "$second"
    [[ "$status" == 201 ]] || break
  done
  shown wallet-create 'A business that has as many wallets as it may have: 409' POST /finance/wallets "$(once_body "name:'One more',currency:'DZD'")" 409 \
    'b.code==="finance.wallet-limit-reached"'
  as_owner
}

remember_keys() {
  local key
  while read -r key; do remember HELD_KEY "$key"; done < <(command grep -hoE '"heldKey": "[0-9a-f]{64}[^"]*"' "$out"/api/*.md | command cut -d'"' -f4 | LC_ALL=C sort -u)
  while read -r key; do remember IDEMPOTENCY_KEY "$key"; done < <(command grep -hoE '"idempotencyKey": "[^"]+"' "$out"/api/*.md | command cut -d'"' -f4 | LC_ALL=C sort -u)
}

finance_api() {
  TODAY=$(TZ=Africa/Algiers date +%F)
  YESTERDAY=$(TZ=Africa/Algiers date -d yesterday +%F)
  TOMORROW=$(TZ=Africa/Algiers date -d tomorrow +%F)
  CHARGES_TAKEN=1000
  describe_routes
  wallets_api
  settings_api
  money_orders
  left_out="['${IDS[waiting]}','${IDS[waiting_too]}','${IDS[older]}']"
  refunds_api
  compensations_api
  reset_limits
  charges_api
  held_api
  preview_api
  collections_api
  opening_api
  overview_api
  stock_entries_api
  refused_everywhere
  limits_api
}

finance_facts() {
  local key entries=''
  for key in "${!IDS[@]}"; do entries+="\"$key\":{\"id\":\"${IDS[$key]}\",\"number\":\"${NUMBERS[$key]}\"},"; done
  printf '{"channelToken":"%s","otherChannelToken":"%s","owner":"%s","otherOwner":"%s","member":"%s","collector":"%s","courier":"%s","courierName":"%s","yesterday":"%s","product":"Synthetic cap","corrected":"%s","toCorrect":"%s","returnId":"%s","orders":{%s}}' \
    "$demo" "$second" "$OWNER" "$SECOND_OWNER" "$CLERK" "$COLLECTOR" "$courier" "$COURIER_NAME" "$YESTERDAY" "$hoodie" "$beanie" "$back_return" "${entries%,}" >"$work/facts.json"
}
