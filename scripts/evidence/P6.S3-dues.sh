# shellcheck shell=bash

refund_due() {
  local key=$1 state=$2 check=$3
  finance_until "the refund of $key" "/finance/refunds?state=$state&limit=$LISTED" "b.rows.some((r)=>r.codOrderId==='${IDS[$key]}'&&$check)"
  REFUND=$(js "b.rows.find((r)=>r.codOrderId==='${IDS[$key]}').id" "$work/b")
  remember_id "REFUND_OF_${key^^}" "$REFUND"
}

now() { date -u +%FT%TZ; }

payment_body() { once_body "kind:'payment',amount:$1,walletId:'$cash_wallet',method:'cash',occurredAt:'$(now)'"; }

keeps_two() {
  say_kept "$1" 2
  quiet_put "$1" "$(kept_body 'cash:2500')"
}

refund_entries_api() {
  local path body paid
  goods_come_back refunded 2 2
  refund_due refunded owed 'r.proposed===2000'
  path="/finance/refunds/$REFUND/entries"
  as_owner
  body=$(payment_body 1500)
  shown refund-entries 'Paid in part' POST "$path" "$body" 201 'b.id!==null&&b.isOverdrawn===false'
  paid=$(js 'b.id' "$work/b")
  remember_id REFUND_PAYMENT "$paid"
  shown refund-entries 'The same request again: paid once' POST "$path" "$body" 201 "b.id==='$paid'"
  shown refund-entries 'More than is still owed: 409' POST "$path" "$(payment_body 501)" 409 'b.code==="finance.more-than-owed"'
  shown refund-entries '500 of that payment was never given' POST "$path" \
    "$(once_body "kind:'correction',correctsId:'$paid',amount:500,note:'Counted twice'")" 201 'b.id!==null'
  shown refund-entries 'The amount was worked out again since the member saw it: 409, with the refund as it is' POST "$path" \
    "$(once_body "kind:'amount',amount:1500,seen:1000,note:'A shirt was worn'")" 409 'b.code==="finance.refund-changed"&&b.refund.proposed===2000'
  shown refund-entries 'Above what was worked out: 422' POST "$path" "$(once_body "kind:'amount',amount:2001,seen:2000,note:'More'")" 422 \
    'b.code==="finance.refund-above-proposal"'
  shown refund-entries 'Lowered, with its reason' POST "$path" "$(once_body "kind:'amount',amount:1000,seen:2000,note:'A shirt was worn'")" 201 'b.id!==null'
  probe refund-entries POST "$path" "$(payment_body 1)" finance.refund-not-found
}

refunds_api() {
  goods_come_back back 2 2
  back_return=$RETURN_ID
  refund_due back owed 'r.proposed===2000'
  refund_entries_api
  goods_come_back overpaid 2 1
  refund_due overpaid owed 'r.proposed===1000'
  quiet_post "/finance/refunds/$REFUND/entries" "$(payment_body 1000)" 'pay the refund of overpaid'
  keeps_two overpaid
  goods_come_back reviewed 2 1
  refund_due reviewed owed 'r.proposed===1000'
  quiet_post "/finance/refunds/$REFUND/entries" "$(once_body "kind:'amount',amount:600,seen:1000,note:'Agreed on the phone'")" 'lower the refund of reviewed'
  keeps_two reviewed
  refund_due swapped owed 'r.returnId===null&&r.proposed===500'
  refund_due overpaid overpaid 'r.left===-1000'
  refund_due reviewed to-review 'r.toReview===true'
  as_owner
  shown refunds 'To pay: for returned goods, and for an exchange' GET '/finance/refunds?state=owed' - 200 'b.rows.length===2&&b.total==="2500"'
  shown refunds 'Paid too much' GET '/finance/refunds?state=overpaid' - 200 'b.rows.length===1&&b.rows[0].left===-1000'
  shown refunds 'To review: lowered by staff before the amount changed' GET '/finance/refunds?state=to-review' - 200 'b.rows.length===1&&b.total===null'
  shown refunds 'A state that does not exist: 422' GET '/finance/refunds?state=lost' - 422 'b.code==="finance.invalid-input"'
  given_on_another_refund
  probe refunds GET /finance/refunds -
}

given_on_another_refund() {
  goods_come_back overpaid 1 1
  refund_due overpaid settled 'r.proposed===1000'
  shown refunds 'A second return of an order whose first refund was paid too much: nothing more to pay' GET '/finance/refunds?state=settled' - 200 \
    "b.rows.some((r)=>r.id==='$REFUND'&&r.left===0&&r.heldElsewhere===1000)"
  shown refund-entries 'The buyer already has that money from another refund of the order: 409' POST "/finance/refunds/$REFUND/entries" "$(payment_body 1000)" 409 \
    'b.code==="finance.more-than-owed"&&b.refund.heldElsewhere===1000'
}

declare -A PARCELS=() COMPENSATIONS=()

compensations_open() {
  local key
  finance_until 'the compensations of the lost parcels' "/finance/compensations?limit=$LISTED" "b.rows.length===${#LOST[@]}"
  for key in "${LOST[@]}"; do
    PARCELS[$key]=$(js "b.rows.find((r)=>r.codOrderId==='${IDS[$key]}').parcelId" "$work/b")
    COMPENSATIONS[$key]=$(js "b.rows.find((r)=>r.codOrderId==='${IDS[$key]}').id" "$work/b")
    remember_id "PARCEL_${key^^}" "${PARCELS[$key]}"
    remember_id "COMPENSATION_${key^^}" "${COMPENSATIONS[$key]}"
  done
}

entries_of() { printf '/finance/compensations/%s/entries' "${COMPENSATIONS[$1]}"; }

expect_body() { once_body "kind:'amount',amount:$1,seen:$2${3:+,note:'$3'}"; }

expected_and_received() {
  quiet_post "$(entries_of "$1")" "$(expect_body "$LOST_WORTH" null)" "expect $LOST_WORTH for $1"
  quiet_post "$(entries_of "$1")" "$(payment_body "$LOST_WORTH")" "receive $LOST_WORTH for $1"
}

compensation_entries_api() {
  local path body given
  path=$(entries_of lost_expected)
  as_owner
  shown compensation-entries 'What is expected for the lost parcel' POST "$path" "$(expect_body 3500 null)" 201 'b.id!==null'
  shown compensation-entries 'A colleague changed it since this member saw none: 409, with the compensation as it is' POST "$path" "$(expect_body 3200 null)" 409 \
    'b.code==="finance.compensation-changed"&&b.compensation.amount===3500'
  shown compensation-entries 'Lowered without a note: 422' POST "$path" "$(expect_body "$LOST_WORTH" 3500)" 422 'b.code==="finance.compensation-note-required"'
  shown compensation-entries 'Lowered, with a note' POST "$path" "$(expect_body "$LOST_WORTH" 3500 'The contract says 3 000')" 201 'b.id!==null'
  given="kind:'given-back',amount:$LOST_WORTH,walletId:null,occurredAt:'$(now)'"
  shown compensation-entries 'Given back while the parcel is still lost: 409' POST "$path" "$(once_body "$given")" 409 'b.code==="finance.compensation-not-reversed"'
  path=$(entries_of lost_received)
  quiet_post "$path" "$(expect_body "$LOST_WORTH" null)" 'expect the money of lost_received'
  body=$(payment_body "$LOST_WORTH")
  shown compensation-entries 'The company pays for another lost parcel' POST "$path" "$body" 201 'b.id!==null&&b.isOverdrawn===false'
  probe compensation-entries POST "$path" "$body" finance.compensation-not-found
  expected_and_received lost_found
  expected_and_received lost_given_back
  find_parcel lost_found
  find_parcel lost_given_back
  path=$(entries_of lost_given_back)
  as_owner
  shown compensation-entries 'A third one was found: the company takes its money from the next payout' POST "$path" \
    "$(once_body "kind:'given-back',amount:2000,walletId:null,occurredAt:'$(now)'")" 201 'b.id!==null'
  shown compensation-entries 'The rest is kept, as agreed' POST "$path" "$(once_body "kind:'kept',amount:1000,note:'For the delay'")" 201 'b.id!==null'
}

compensations_api() {
  compensations_open
  compensation_entries_api
  shown compensations 'Still expected' GET /finance/compensations - 200 "b.rows.length===1&&b.total==='$LOST_WORTH'"
  shown compensations 'Found again after it was paid for' GET '/finance/compensations?state=to-answer' - 200 \
    "b.rows.length===1&&b.rows[0].isReversed===true&&b.rows[0].left===$LOST_WORTH"
  shown compensations 'One parcel, whatever its state' GET "/finance/compensations?parcelId=${PARCELS[lost_given_back]}" - 200 \
    'b.rows.length===1&&b.rows[0].state==="settled"&&b.rows[0].givenBack===2000&&b.rows[0].kept===1000'
  probe compensations GET /finance/compensations -
}
