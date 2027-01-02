# shellcheck shell=bash

charge_of() { js "b.rows.find((r)=>r.kind==='return-fee'&&r.codOrderId==='${IDS[$1]}').id" "$work/b"; }

charges_api() {
  local path="/finance/carriers/$courier/charges" body fee paid
  as_owner
  finance_until 'the return fees' "$path?limit=$LISTED" "b.rows.filter((r)=>r.kind==='return-fee'&&r.amount===$RETURN_FEE).length===${#CAME_BACK[@]}"
  fee=$(charge_of returned)
  remember_id CHARGE_RETURN_FEE "$fee"
  shown charges 'Two return fees, and money given back for a parcel found again' GET "$path" - 200 \
    "b.rows.length===3&&b.rows.some((r)=>r.kind==='compensation-returned'&&r.amount===2000)&&b.open==='2500'"
  probe charges GET "$path" - finance.carrier-not-found
  body=$(once_body "amount:180,note:'The invoice says 180'")
  shown charge-correction 'The company billed 180 for the return' POST "$path/$fee/correction" "$body" 200 'b.id!==null'
  shown charge-correction 'The same amount typed again: nothing is written' POST "$path/$fee/correction" \
    "$(once_body "amount:180,note:'Checked again'")" 200 'b.id===null'
  probe charge-correction POST "$path/$fee/correction" "$body" finance.carrier-not-found
  body=$(once_body "walletId:'$cash_wallet',amount:400,note:'Paid at the desk'")
  shown charge-payment 'Paid from the cash' POST "$path/payments" "$body" 201 'b.id!==null&&b.isOverdrawn===false'
  paid=$(js 'b.id' "$work/b")
  remember_id CHARGE_PAYMENT "$paid"
  shown charge-payment 'More than is open: 409' POST "$path/payments" "$(once_body "walletId:'$cash_wallet',amount:100000")" 409 \
    'b.code==="finance.charge-above-open"'
  probe charge-payment POST "$path/payments" "$body" finance.carrier-not-found
  shown charge-correction 'A payment is no fee: 422' POST "$path/$paid/correction" "$(once_body "amount:1,note:'Wrong entry'")" 422 \
    'b.code==="finance.charge-not-a-fee"'
  body=$(once_body "note:'It was never paid'")
  shown charge-undo 'That payment did not happen' POST "$path/$paid/undo" "$body" 201 'b.id!==null'
  shown charge-undo 'Undone again: 409' POST "$path/$paid/undo" "$(once_body "note:'Again'")" 409 'b.code==="finance.charge-already-undone"'
  probe charge-undo POST "$path/$paid/undo" "$body" finance.carrier-not-found
}

read_held() {
  rest GET "/finance/cashout/delivery/$1/orders" - "$owner" "$demo"
  expect_status 'what the company holds' 200
  HELD_KEY=$(js 'b.heldKey' "$work/b")
}

held_api() {
  local path="/finance/cashout/delivery/$courier/orders"
  as_owner
  shown carrier-cash 'Two delivery companies hold cash' GET /finance/cashout/delivery/summary - 200 \
    "b.carriers.length===2&&b.carriers.find((c)=>c.carrierAccountId==='$opened_account').held==='$ORDER_TOTAL'"
  probe carrier-cash GET /finance/cashout/delivery/summary -
  shown held-orders 'The first two orders, with the sums of them all' GET "$path?limit=2" - 200 'b.rows.length===2&&b.nextCursor!==null&&b.orderCount>2'
  shown held-orders 'Delivered before today' GET "$path?deliveredBefore=$TODAY" - 200 "b.rows.length===1&&b.amount==='$ORDER_TOTAL'"
  probe held-orders GET "$path" - finance.carrier-not-found
}

preview_api() {
  local path=/finance/cashout/delivery/preview draft
  read_held "$courier"
  draft="deliveryAgentId:'$courier',heldKey:'$HELD_KEY',leaveOutOrderIds:$left_out"
  shown collection-preview 'What is expected, with some of the charges taken from it' POST "$path" "$(vars "{$draft,charges:$CHARGES_TAKEN}")" 200 \
    "b.charges===$CHARGES_TAKEN&&b.expectedAmount===b.coveredAmount-$CHARGES_TAKEN&&b.difference===0"
  COVERED=$(js 'b.coveredAmount' "$work/b")
  shown collection-preview '800 less, 500 of it explained' POST "$path" \
    "$(vars "{$draft,charges:$CHARGES_TAKEN,amount:$((COVERED - CHARGES_TAKEN - 800)),differences:[{category:'delivery-fees',amount:-500}]}")" 200 \
    'b.difference===-800&&b.unexplained===-300'
  shown collection-preview 'Worked out from older figures: 409, with the new ones' POST "$path" "$(vars "{deliveryAgentId:'$courier',heldKey:'older-figures'}")" 409 \
    'b.code==="finance.held-changed"&&typeof b.held.heldKey==="string"'
  probe collection-preview POST "$path" "$(vars "{$draft}")" finance.carrier-not-found
}

collection_body() {
  once_body "deliveryAgentId:'$courier',walletId:'$cash_wallet',heldKey:'$HELD_KEY',charges:$CHARGES_TAKEN,leaveOutOrderIds:$left_out,amount:$((COVERED - CHARGES_TAKEN - 500))${1:+,$1}"
}

as_collector() {
  local role
  gql 'query { businessRoles { id name } }' '{}' "$owner" "$demo"
  expect_ok roles
  role=$(js "b.data.businessRoles.find((r)=>r.name==='$COLLECTOR_ROLE').id" "$work/b")
  gql 'mutation ($id: String!, $input: UpdateBusinessRoleInput!) { updateBusinessRole(id: $id, input: $input) { id } }' \
    "$(vars "{id:'$role',input:{grants:['finance.collections.record','finance.carrier-cash.view']}}")" "$owner" "$demo"
  expect_ok 'the collector role'
  login "$COLLECTOR"
  ACTOR_SESSION=$LAST_TOKEN ACTOR_CHANNEL=$demo
}

refused_write_off() {
  local expected=$((COVERED - CHARGES_TAKEN))
  local covered="b.rows.filter((row)=>!$left_out.includes(row.id)).slice(1)" unpaid given_up
  rest GET "/finance/cashout/delivery/$courier/orders" - "$owner" "$demo"
  expect_status 'the orders it holds' 200
  unpaid=$(js "JSON.stringify($covered.map((row)=>row.id))" "$work/b")
  given_up=$(js "$covered.reduce((sum,row)=>sum+Number(row.amount),0)" "$work/b")
  as_collector
  shown collection-preview 'Into no wallet, asked by a member who only records collections' POST "$1/preview" \
    "$(vars "{deliveryAgentId:'$courier',heldKey:'$HELD_KEY',walletId:null}")" 200 'b.needsNote===true&&b.isAllowed===false'
  shown collection-record 'Nothing received and all of it written off, by that member: 403' POST "$1" \
    "$(once_body "deliveryAgentId:'$courier',walletId:'$cash_wallet',heldKey:'$HELD_KEY',charges:$CHARGES_TAKEN,leaveOutOrderIds:$left_out,amount:0,differences:[{category:'other',amount:-$expected}],note:'They will not pay'")" 403 \
    'b.code==="finance.write-off-not-allowed"'
  shown collection-record 'One order paid and every other one marked as never paid, by that member: 403' POST "$1" \
    "$(once_body "deliveryAgentId:'$courier',walletId:'$cash_wallet',heldKey:'$HELD_KEY',charges:$CHARGES_TAKEN,leaveOutOrderIds:$left_out,amount:$((expected - given_up)),differences:[{category:'missing-parcels',amount:-$given_up,orderIds:$unpaid}],note:'They will not pay'")" 403 \
    'b.code==="finance.write-off-not-allowed"'
  as_owner
}

collections_api() {
  local path=/finance/cashout/delivery fees="differences:[{category:'delivery-fees',amount:-500}]" body first undo
  shown collection-record '500 less than expected, and nobody says why: 422' POST "$path" "$(collection_body)" 422 'b.code==="finance.difference-unexplained"'
  shown collection-record '500 less for another reason, without a note: 422' POST "$path" \
    "$(collection_body "differences:[{category:'other',amount:-500}]")" 422 'b.code==="finance.write-off-note-required"'
  refused_write_off "$path"
  body=$(collection_body "$fees")
  shown collection-record 'The same with its reason' POST "$path" "$body" 201 \
    "b.difference===-500&&b.differenceCategory==='delivery-fees'&&b.walletId==='$cash_wallet'&&b.undoneAt===null"
  first=$(js 'b.id' "$work/b")
  remember_id COLLECTION_UNDONE "$first"
  shown collection-record 'The same request again: recorded once' POST "$path" "$body" 201 "b.id==='$first'"
  shown collection-record 'A second request from the older figures: 409, with the new ones' POST "$path" "$(collection_body "$fees")" 409 \
    "b.code==='finance.held-changed'&&b.held.heldKey!=='$HELD_KEY'"
  probe collection-record POST "$path" "$body" finance.carrier-not-found
  undo=$(once_body "note:'The courier brought it back'")
  shown collection-undo 'Taken back: its orders wait for their money again' POST "$path/$first/undo" "$undo" 201 "b.id==='$first'&&b.undoneAt!==null&&b.isOverdrawn===false"
  shown collection-undo 'Taken back again: 409' POST "$path/$first/undo" "$(once_body "note:'Again'")" 409 'b.code==="finance.collection-already-undone"'
  probe collection-undo POST "$path/$first/undo" "$undo" finance.collection-not-found
  read_held "$courier"
  shown collection-record 'Money that is still to come: 422' POST "$path" "$(collection_body "$fees,occurredAt:'${TOMORROW}T10:00:00+01:00'")" 422 \
    'b.code==="finance.date-in-future"'
  shown collection-record 'Received yesterday and typed today: it counts yesterday' POST "$path" \
    "$(collection_body "$fees,occurredAt:'${YESTERDAY}T10:00:00+01:00',note:'The courier kept its fees'")" 201 \
    "b.occurredAt==='${YESTERDAY}T09:00:00.000Z'&&b.createdAt>b.occurredAt"
  remember_id COLLECTION "$(js 'b.id' "$work/b")"
}

opening_api() {
  local path=/finance/cashout/delivery/opening-balance draft body
  read_held "$opened_account"
  draft="deliveryAgentId:'$opened_account',deliveredBefore:'$TODAY'"
  shown collection-preview 'What an opening balance would settle' POST /finance/cashout/delivery/preview "$(vars "{$draft,heldKey:'$HELD_KEY'}")" 200 \
    "b.orderCount===1&&b.coveredAmount===$ORDER_TOTAL"
  body=$(once_body "$draft,heldKey:'$HELD_KEY',note:'Paid out before we used the app'")
  shown opening-balance 'What was delivered before today was paid out already; no wallet moves' POST "$path" "$body" 201 \
    "b.isOpeningBalance===true&&b.walletId===null&&b.coveredAmount===$ORDER_TOTAL"
  remember_id COLLECTION_OPENING "$(js 'b.id' "$work/b")"
  read_held "$opened_account"
  shown opening-balance 'A second one: 409' POST "$path" "$(once_body "$draft,heldKey:'$HELD_KEY',note:'Again'")" 409 'b.code==="finance.opening-balance-recorded"'
  probe opening-balance POST "$path" "$body" finance.carrier-not-found
  shown collections 'One undone, one that stands, and an opening balance' GET /finance/cashout/delivery/payouts - 200 \
    'b.rows.length===3&&b.rows.filter((r)=>r.undoneAt!==null).length===1&&b.rows.filter((r)=>r.isOpeningBalance).length===1'
  probe collections GET /finance/cashout/delivery/payouts -
}
