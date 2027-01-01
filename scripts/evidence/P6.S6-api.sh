# shellcheck shell=bash
# shellcheck source=P6.S7-api.sh
. scripts/evidence/P6.S7-api.sh
# shellcheck source=P6.S7-orders.sh
. scripts/evidence/P6.S7-orders.sh

ACCEPTANCE_KEYS='orders.acceptance.record orders.acceptance.correct orders.returns.process'
SHIRT_PRICE=1000
DELIVERED_ORDERS=(kept whole undone back short packed swapped_first refused_first)
RETURNED_ORDERS=(came_back paid_back unpaid_back)

as_member_with() {
  INVENTORY_KEYS=$ACCEPTANCE_KEYS as_member orders.view orders.view-all "$@"
}

shirts_order() {
  reset_limits
  new_product "$3" '' "$SHIRT_PRICE"
  VARIANTS[$1]=$VARIANT_ID
  count_item "$VARIANT_ID"
  staff_order "$1" "$2" "{variantId:'$VARIANT_ID',quantity:3}"
  confirm_order "$1"
}

packed_order() {
  local cap_product
  reset_limits
  new_product 'Synthetic cap' '' "$SHIRT_PRICE"
  cap=$VARIANT_ID cap_product=$PRODUCT_ID
  new_product 'Synthetic scarf' '' "$SHIRT_PRICE"
  scarf=$VARIANT_ID
  make_pack "[{\"productId\":\"$cap_product\",\"quantity\":1},{\"productId\":\"$PRODUCT_ID\",\"quantity\":2}]"
  pack=$VARIANT_ID
  staff_order packed 'Nadia Cherif' "$(pack_line "$cap:1" "$scarf:2")"
  confirm_order packed
}

exchange_order() {
  local key=$1 first=$2 client body
  reset_limits
  unit_of "$first" "${VARIANTS[$first]}"
  rest GET "/orders/${IDS[$first]}/detail" - "$owner" "$demo"
  expect_status "detail $first" 200
  client=$(js '(({name,phone,wilayaCode,communeOns,address,deliveryType})=>({name,phone,wilayaCode,communeOns,address,deliveryType}))(b.buyer)' "$work/b")
  body="orderClient:$client,orderItems:[{variantId:'$cap',quantity:2}],returned:[{itemId:'$UNIT_LINE',quantity:2}]"
  rest POST "/orders/${IDS[$first]}/exchange-quote" "$(vars "{$body}")" "$owner" "$demo"
  expect_status "quote the exchange $key" 200
  body=$(vars "{$body,total:$(js 'b.total' "$work/b"),credit:$(js 'b.credit' "$work/b")}")
  rest POST "/orders/${IDS[$first]}/exchange" "$body" "$owner" "$demo" "$(new_key)"
  expect_status "place the exchange $key" 201
  keep_order "$key" "$(js 'b.id' "$work/b")" "$(js 'b.orderNumber' "$work/b")"
  confirm_order "$key"
}

return_order() {
  rest POST "/orders/return/${IDS[$1]}" - "$owner" "$demo"
  expect_status "return $1" 201
}

connect_account() {
  rest POST /delivery/carriers "$(vars "{system:'$1',name:'$2',autoValidate:false,writeOpeningNote:false,openingAllowed:true,fields:$3}")" "$owner" "$demo"
  expect_status "connect $2" 201
  ACCOUNT_ID=$(js 'b.id' "$work/b")
  remember_id "ACCOUNT_${1^^}" "$ACCOUNT_ID"
}

acceptance_orders() {
  local key account
  as_owner
  reset_limits
  connect_account test-exchange 'Test courier' '{}'
  account=$ACCOUNT_ID
  shirts_order kept 'Karim Messaoudi' 'Synthetic linen shirt'
  shirts_order whole 'Farid Benali' 'Synthetic jersey shirt'
  shirts_order undone 'Samia Kaci' 'Synthetic cotton shirt'
  shirts_order back 'Omar Brahimi' 'Synthetic silk shirt'
  shirts_order short 'Yacine Haddad' 'Synthetic wool shirt'
  shirts_order swapped_first 'Amel Zerrouki' 'Synthetic denim shirt'
  shirts_order refused_first 'Rachid Ouali' 'Synthetic satin shirt'
  shirts_order came_back 'Lina Toumi' 'Synthetic velvet shirt'
  shirts_order paid_back 'Walid Ferhat' 'Synthetic flannel shirt'
  shirts_order unpaid_back 'Nadia Belkacem' 'Synthetic poplin shirt'
  packed_order
  ends_dispatch "$account" "${DELIVERED_ORDERS[@]}" "${RETURNED_ORDERS[@]}"
  for key in "${DELIVERED_ORDERS[@]}"; do deliver_order "$key"; done
  for key in "${RETURNED_ORDERS[@]}"; do return_order "$key"; done
  exchange_order swapped swapped_first
  exchange_order refused refused_first
  ends_dispatch "$account" swapped refused
  deliver_order swapped
  return_order refused
}

partial_word_order() {
  local deadline=$((SECONDS + SETTLE_SECONDS))
  reset_limits
  begin "$work/flag.md" "The platform flag" "Not kept: P5.S7 shows it."
  open_flag "$work/flag.md" elogistia
  connect_account elogistia 'Elogistia Alger' "{apiKey:'evidence-ok'}"
  shirts_order partial 'Rania Haddad' 'Synthetic raincoat'
  ends_dispatch "$ACCOUNT_ID" partial
  until rest GET "/orders/tracking/${IDS[partial]}" - "$owner" "$demo" && [[ "$status" == 200 && "$(js 'b.saysPartlyAccepted===true' "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "the carrier's partial word was not read: $(command head -c 800 "$work/b")"
    sleep 5
  done
}

form_path() { printf '/orders/%s/acceptance' "${IDS[$1]}"; }

say_kept() {
  rest GET "$(form_path "$1")" - "$owner" "$demo"
  expect_status "form of $1" 200
  SEEN=$(js 'JSON.stringify(b.version)' "$work/b")
  KEPT=$(js "b.units.map(({itemId,componentId})=>({itemId,componentId,quantity:$2}))" "$work/b")
}

kept_body() { vars "{kept:$KEPT,seen:$SEEN${1:+,$1}}"; }

undo_body() { vars "{seen:$SEEN,reason:'The courier was wrong'}"; }

quiet_put() {
  rest PUT "$(form_path "$1")" "$2" "$owner" "$demo"
  expect_status "record $1" 200
}

form_api() {
  local f=$1 path
  path=$(form_path kept)
  begin "$f" "GET /orders/:id/acceptance" "What staff see before they say what the buyer kept. Needs \`orders.acceptance.record\` or \`orders.acceptance.correct\`."
  as_owner
  step "$f" "Three shirts delivered, 3 500 with the delivery; nothing recorded yet" GET "$path" - 200 \
    'b.blocked===null&&b.asks==="kept-units"&&b.total===3500&&b.shipping===500&&b.units.length===1&&b.units[0].ordered===3&&b.units[0].kept===3&&b.version===null'
  remember_id LINE_OF_KEPT "$(js 'b.units[0].itemId' "$work/b")"
  step "$f" "An exchange: nobody types its cash" GET "$(form_path swapped)" - 200 'b.isExchange===true&&b.asks==="kept-units"'
  step "$f" "A parcel that came back: only the cash is asked" GET "$(form_path came_back)" - 200 'b.asks==="cash-only"&&b.cash===null'
  as_other_business
  step "$f" "Another business: 404" GET "$path" - 404 'b.code==="returns.not-found"'
  as_member_with
  step "$f" "A member without either key: 403" GET "$path" - 403
}

quote_kept_api() {
  local f="$out/api/acceptance-quote.md" path="/orders/${IDS[kept]}/acceptance-quote" body
  begin "$f" "POST /orders/:id/acceptance-quote" "What the kept units and the delivery come to. Writes nothing. Needs the same keys as the form."
  say_kept kept 2
  body="{\"kept\":$KEPT}"
  as_other_business
  step "$f" "Another business: 404" POST "$path" "$body" 404 'b.code==="returns.not-found"'
  as_member_with
  step "$f" "A member without either key: 403" POST "$path" "$body" 403
  as_owner
  step "$f" "Two of three shirts kept: 2 500 with the delivery" POST "$path" "$body" 200 'b.expected===2500&&b.collect===2500&&b.owed===0'
  say_kept kept 3
  step "$f" "Everything kept is no partial acceptance: 422" POST "$path" "{\"kept\":$KEPT}" 422 'b.code==="returns.acceptance-everything"'
  say_kept swapped 1
  step "$f" "An exchange worth 2 000 of returned goods, one of two caps kept: nothing to collect, 500 to give back" POST \
    "/orders/${IDS[swapped]}/acceptance-quote" "{\"kept\":$KEPT}" 200 'b.expected===1500&&b.collect===0&&b.owed===500'
}

refused_values_api() {
  local f=$1 path=$2
  as_owner
  say_kept kept 3
  step "$f" "Everything kept for less than the total: 422" PUT "$path" "$(kept_body 'cash:3499')" 422 'b.code==="returns.acceptance-everything"'
  say_kept kept 0
  step "$f" "Nothing kept: 422, the parcel came back instead" PUT "$path" "$(kept_body 'cash:0')" 422 'b.code==="returns.acceptance-nothing"'
  say_kept kept 4
  step "$f" "More kept than ordered: 422" PUT "$path" "$(kept_body 'cash:2500')" 422 'b.code==="returns.acceptance-units"'
  say_kept kept 2
  step "$f" "More cash than the order's total: 422" PUT "$path" "$(kept_body 'cash:3501')" 422 'b.code==="returns.acceptance-cash"'
}

record_api() {
  local f=$1 forms=$2 path body id
  path=$(form_path kept)
  begin "$f" "PUT /orders/:id/acceptance" "Records what the buyer kept and the cash the courier took, delivery included. Needs \`orders.acceptance.record\`; changing what stands needs \`orders.acceptance.correct\` and a reason."
  refused_values_api "$f" "$path"
  body=$(kept_body 'cash:2500')
  as_other_business
  step "$f" "Another business: 404" PUT "$path" "$body" 404 'b.code==="returns.not-found"'
  as_member_with
  step "$f" "A member without either key: 403" PUT "$path" "$body" 403
  as_owner
  step "$f" "Three shirts, one refused: 2 500 collected of 3 500, and the refused shirt is expected back" PUT "$path" "$body" 200 \
    'b.acceptanceId!==null&&b.version===b.acceptanceId&&b.refusedReturnId!==null'
  id=$(js 'b.acceptanceId' "$work/b")
  remember_id ACCEPTANCE "$id"
  remember_id REFUSED_RETURN "$(js 'b.refusedReturnId' "$work/b")"
  step "$f" "The same request again: the same answer, nothing written" PUT "$path" "$body" 200 "b.acceptanceId==='$id'&&b.version==='$id'"
  step "$forms" "After it was recorded: two kept, 2 500 collected" GET "$path" - 200 'b.cash===2500&&b.total===3500&&b.units[0].kept===2&&b.version!==null'
  say_kept kept 1
  step "$f" "A change without a reason: 422" PUT "$path" "$(kept_body 'cash:1500')" 422 'b.code==="returns.acceptance-reason"'
  as_member_with orders.acceptance.record
  step "$f" "A member who may record but not correct: 403" PUT "$path" "$(kept_body "cash:1500,reason:'Counted again'")" 403 \
    'b.code==="returns.acceptance-forbidden"'
  as_owner
  SEEN=null
  step "$f" "Somebody else recorded it since this member opened the form: 409" PUT "$path" "$(kept_body 'cash:1500')" 409 \
    'b.code==="returns.acceptance-changed"'
}

undo_api() {
  local f="$out/api/acceptance-undo.md" records=$1 form path first undo
  form=$(form_path undone) path="$(form_path undone)/undo"
  begin "$f" "POST /orders/:id/acceptance/undo" "The buyer took everything after all, or paid nothing. Needs \`orders.acceptance.correct\` and a reason."
  as_owner
  say_kept undone 2
  first=$(kept_body 'cash:2500')
  step "$records" "A second order, recorded the same way" PUT "$form" "$first" 200 'b.acceptanceId!==null'
  say_kept undone 1
  remember_id FIRST_VERSION "$(js 'b.version' "$work/b")"
  undo=$(undo_body)
  step "$records" "Corrected with a reason: one kept, 1 500 collected" PUT "$form" "$(kept_body "cash:1500,reason:'Counted again'")" 200 \
    'b.acceptanceId!==null&&b.version===b.acceptanceId'
  step "$f" "It was corrected since this member opened the form: 409" POST "$path" "$undo" 409 'b.code==="returns.acceptance-changed"'
  say_kept undone 3
  remember_id SECOND_VERSION "$(js 'b.version' "$work/b")"
  undo=$(undo_body)
  step "$f" "Without a reason: 422" POST "$path" "{\"seen\":$SEEN}" 422 'b.code==="returns.invalid-input"'
  as_other_business
  step "$f" "Another business: 404" POST "$path" "$undo" 404 'b.code==="returns.not-found"'
  as_member_with orders.acceptance.record
  step "$f" "A member who may record but not correct: 403" POST "$path" "$undo" 403
  as_owner
  step "$f" "Taken back: nothing stands" POST "$path" "$undo" 200 'b.acceptanceId===null&&b.version!==null&&b.refusedReturnId===null'
  remember_id UNDONE_VERSION "$(js 'b.version' "$work/b")"
  step "$f" "The same request again: the same answer" POST "$path" "$undo" 200 'b.acceptanceId===null&&b.refusedReturnId===null'
  step "$records" "The first request of that order arrives late, after the undo: 409, it is not recorded again" PUT "$form" "$first" 409 \
    'b.code==="returns.acceptance-changed"'
}

processed_goods_api() {
  local f=$1 path back
  path=$(form_path back)
  as_owner
  say_kept back 1
  step "$f" "A third order: one of three kept, two shirts are expected back" PUT "$path" "$(kept_body 'cash:1500')" 200 'b.refusedReturnId!==null'
  back=$(js 'b.refusedReturnId' "$work/b")
  remember_id PROCESSED_RETURN "$back"
  step "$f" "Both shirts arrive and are processed" POST "/orders/returns/process/$back" \
    "{\"products\":[{\"variantId\":\"${VARIANTS[back]}\",\"totalQuantity\":2,\"damageQuantity\":0}]}" 200
  say_kept back 2
  step "$f" "Then staff say that two were kept: 409, the processed return says otherwise and is named" PUT "$path" \
    "$(kept_body "cash:2500,reason:'Counted again'")" 409 \
    "b.code==='returns.acceptance-contradicted'&&b.mayReverse===true&&b.returns.length===1&&b.returns[0].id==='$back'&&b.returns[0].restock===2"
}

exchange_and_returned_api() {
  local f=$1 forms=$2
  as_owner
  say_kept swapped 1
  step "$f" "An exchange with typed cash: 422" PUT "$(form_path swapped)" "$(kept_body 'cash:500')" 422 'b.code==="returns.acceptance-cash"'
  step "$f" "The same without cash: the server works the amounts out" PUT "$(form_path swapped)" "$(kept_body)" 200 'b.refusedReturnId!==null'
  step "$forms" "The exchange after it was recorded: nothing was collected" GET "$(form_path swapped)" - 200 'b.isExchange===true&&b.cash===0&&b.units[0].kept===1'
  say_kept swapped 1
  step "$out/api/acceptance-undo.md" "An exchange, taken back the same way" POST "$(form_path swapped)/undo" "$(undo_body)" 200 'b.acceptanceId===null'
  say_kept whole 3
  step "$f" "The buyer kept and paid for everything: the answer is kept, and no return is opened" PUT "$(form_path whole)" "$(kept_body 'cash:3500')" 200 \
    'b.acceptanceId!==null&&b.refusedReturnId===null'
  step "$forms" "The order whose buyer kept everything: an ordinary one, paid in full" GET "$(form_path whole)" - 200 'b.cash===3500&&b.units[0].kept===3&&b.version!==null'
  KEPT='[]' SEEN=null
  step "$f" "A parcel that came back: the buyer paid 500 for the delivery" PUT "$(form_path paid_back)" "$(kept_body 'cash:500')" 200 \
    'b.acceptanceId!==null&&b.refusedReturnId===null'
  step "$f" "A parcel that came back with nothing paid: the answer is kept" PUT "$(form_path unpaid_back)" "$(kept_body 'cash:0')" 200 \
    'b.acceptanceId!==null&&b.refusedReturnId===null'
  step "$forms" "The returned parcel after its cash was recorded" GET "$(form_path paid_back)" - 200 'b.asks==="cash-only"&&b.cash===500'
  quiet_put refused "$(kept_body 'cash:500')"
}

goods_come_back() {
  local key=$1 sent=$2 arrived=$3
  as_owner
  unit_of "$key" "${VARIANTS[$key]}"
  rest POST "/orders/${IDS[$key]}/returns" "{\"items\":[{\"itemId\":\"$UNIT_LINE\",\"quantity\":$sent}]}" "$owner" "$demo"
  expect_status "$sent units of $key are sent back" 201
  RETURN_ID=$(js 'b.id' "$work/b")
  remember_id "RETURN_OF_${key^^}" "$RETURN_ID"
  rest POST "/orders/returns/process/$RETURN_ID" \
    "{\"products\":[{\"variantId\":\"${VARIANTS[$key]}\",\"totalQuantity\":$arrived,\"damageQuantity\":0}]}" "$owner" "$demo"
  expect_status "$arrived of $sent units of $key arrived" 200
}

short_return() {
  goods_come_back short 2 1
  SHORT_RETURN=$RETURN_ID
  say_kept short 2
  quiet_put short "$(kept_body 'cash:2500')"
}

arrived_first_api() {
  local f="$out/api/arrived-first.md" path one paid
  short_return
  one="/orders/returns/$SHORT_RETURN" path="/orders/returns/$SHORT_RETURN/arrived-first"
  paid="{\"variantId\":\"${VARIANTS[short]}\",\"first\":\"paid\"}"
  begin "$f" "PUT /orders/returns/:id/arrived-first" "A refused and a paid shirt were expected back and one arrived. It counts as the refused one until staff say otherwise. Needs \`orders.returns.process\`."
  step "$f" "Before: counted as the refused one, the paid one is awaited" GET "$one" - 200 \
    'b.result[0].short.countedAsRefused===1&&b.result[0].short.paidAwaited===1&&b.result[0].paidFirst===undefined'
  step "$f" "Neither paid nor refused: 422" PUT "$path" "${paid/\"paid\"/\"both\"}" 422 'b.code==="returns.invalid-input"'
  step "$f" "A product that is not in this return: 409" PUT "$path" "{\"variantId\":\"$cap\",\"first\":\"paid\"}" 409 \
    'b.code==="returns.nothing-to-choose"'
  as_other_business
  step "$f" "Another business: 404" PUT "$path" "$paid" 404 'b.code==="returns.not-found"'
  as_member_with
  step "$f" "A member without the key: 403" PUT "$path" "$paid" 403
  as_owner
  step "$f" "The paid one arrived" PUT "$path" "$paid" 200 'b.first==="paid"'
  step "$f" "The same request again: the same answer" PUT "$path" "$paid" 200 'b.first==="paid"'
  step "$f" "After: the paid one is back, the refused one is awaited" GET "$one" - 200 \
    'b.result[0].paidFirst.paidArrived===1&&b.result[0].paidFirst.refusedAwaited===1&&b.result[0].short===undefined'
  step "$f" "Taken back: it is the refused one after all" PUT "$path" "${paid/\"paid\"/\"refused\"}" 200 'b.first==="refused"'
}

acceptance_api() {
  local forms="$out/api/acceptance-form.md" records="$out/api/acceptance-record.md"
  form_api "$forms"
  quote_kept_api
  record_api "$records" "$forms"
  undo_api "$records"
  processed_goods_api "$records"
  exchange_and_returned_api "$records" "$forms"
  arrived_first_api
}

acceptance_facts() {
  local key customer entries=''
  customer=$(customer_of 'Karim Messaoudi')
  for key in "${!IDS[@]}"; do entries+="\"$key\":{\"id\":\"${IDS[$key]}\",\"number\":\"${NUMBERS[$key]}\"},"; done
  printf '{"channelToken":"%s","owner":"%s","member":"%s","customer":"%s","shortReturn":"%s","orders":{%s}}' \
    "$demo" "$OWNER" "$CLERK" "$customer" "$SHORT_RETURN" "${entries%,}" >"$work/facts.json"
}
