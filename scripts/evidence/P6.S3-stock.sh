# shellcheck shell=bash

HOODIE='Synthetic hoodie'
BEANIE='Synthetic beanie'
BUY_PRICE=400
CORRECTIONS="$out/api/stock-entry-corrections.md"

entry_path() { printf '/inventory/entries/%s/correct' "$ENTRY_ID"; }

entry_body() { vars "{recordedAt:'$ENTRY_AT',units:$1}"; }

history_path() { printf '/inventory/history?storeIds=%s&variantId=%s' "$demo_store" "$1"; }

receive() {
  local name=$1 variant=$2 units=$3
  rest POST /inventory/batch "$(vars "{inventories:[{variantId:'$variant',quantity:$units,price:$BUY_PRICE}]}")" "$owner" "$demo" "$(new_key)"
  expect_status "receive $units of variant $variant" 200
  ITEM_ID=$(js 'b.items[0].id' "$work/b")
  rest GET "$(history_path "$variant")&reasons=received" - "$owner" "$demo"
  expect_status "the entries of variant $variant" 200
  ENTRY_ID=$(js "b.items.find((entry)=>entry.quantity===$units).id" "$work/b")
  ENTRY_AT=$(js "b.items.find((entry)=>entry.quantity===$units).recordedAt" "$work/b")
  remember_id "$name" "$ENTRY_ID"
}

adjust_shelf() {
  rest POST "/inventory/adjust/$ITEM_ID" "{\"delta\":$1,\"reason\":\"$2\"}" "$owner" "$demo" "$(new_key)"
  expect_status "adjust the shelf by $1" 200
}

units_gone_since() {
  receive ENTRY_OF_20 "$beanie" 20
  adjust_shelf -15 theft_or_loss
  step "$CORRECTIONS" 'Another entry, of 20 units, of which 15 were lost since: 18 are not on the shelf any more, 409' POST "$(entry_path)" \
    "$(entry_body 2)" 409 'b.code==="inventory.not-enough-on-shelf"' "$(new_key)"
}

typed_100_for_10() {
  local key
  receive ENTRY_OF_100 "$hoodie" 100
  key=$(new_key)
  step "$CORRECTIONS" '100 units were typed, and 10 came' POST "$(entry_path)" "$(entry_body 10)" 200 'b.units===10' "$key"
  step "$CORRECTIONS" 'The same Idempotency-Key and body again: corrected once' POST "$(entry_path)" "$(entry_body 10)" 200 'b.units===10' "$key"
  step "$CORRECTIONS" 'The same key with another number: 422' POST "$(entry_path)" "$(entry_body 12)" 422 \
    'b.code==="inventory.idempotency-key-reused"' "$key"
  as_other_business
  step "$CORRECTIONS" 'Another business names the entry: 404' POST "$(entry_path)" "$(entry_body 10)" 404 \
    'b.code==="inventory.entry-not-found"' "$(new_key)"
  as_member orders.view
  step "$CORRECTIONS" 'A member without the permission: 403' POST "$(entry_path)" "$(entry_body 10)" 403 '' "$(new_key)"
  as_owner
}

counted_since() {
  receive ENTRY_OF_50 "$hoodie" 50
  adjust_shelf -45 stock_count
  step "$CORRECTIONS" '50 typed for 5, and the shelf was counted at 15 since: the count stays, only the money is corrected' POST "$(entry_path)" \
    "$(entry_body 5)" 200 'b.units===5' "$(new_key)"
  step "$CORRECTIONS" 'The history: 90 units left the shelf for the first correction, none for the second' GET "$(history_path "$hoodie")" - 200 \
    'b.items.filter((e)=>e.reason==="entry_corrected").map((e)=>[e.kind,e.correctedUnits].join()).join(";")==="shelf-unchanged,-45;units,-90"&&b.items.filter((e)=>e.reason==="received").map((e)=>e.arrivedUnits).join()==="5,10"'
}

money_comes_back() {
  local path='/finance/transactions?types=stock-purchase-correction'
  finance_until 'both corrections in the ledger' "$path" 'b.rows.length===2'
  step "$CORRECTIONS" 'The ledger: 36 000 and 18 000 are back in the wallet, each with the day of its purchase' GET "$path" - 200 \
    "b.rows.map((r)=>Number(r.amount)).sort((x,y)=>x-y).join()==='18000,36000'&&b.rows.every((r)=>r.walletId==='$cash_wallet'&&typeof r.correctsPurchaseOf==='string')"
}

stock_entries_api() {
  begin "$CORRECTIONS" 'POST /inventory/entries/:id/correct' 'Says how many units of a stock entry really came. The shelf and the wallet change by the difference. Needs `inventory.stock.adjust`.'
  as_owner
  reset_limits
  new_product "$HOODIE"
  hoodie=$VARIANT_ID
  new_product "$BEANIE"
  beanie=$VARIANT_ID
  units_gone_since
  typed_100_for_10
  counted_since
  money_comes_back
}
