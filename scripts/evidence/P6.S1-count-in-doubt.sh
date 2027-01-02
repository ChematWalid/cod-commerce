# shellcheck shell=bash

COUNT_PRODUCT='Synthetic pan'

count_setup() {
  local courier_account
  as_owner
  ends_order recount 'Mounir Belaid' "$COUNT_PRODUCT"
  ORDER_UNITS=2 parcel_order recount_sent 'Samia Belaid' '1 Rue Didouche Mourad'
  remember_id ORDER_RECOUNT_SENT "${IDS[recount_sent]}"
  rest GET /delivery/carriers - "$owner" "$demo"
  expect_status "read the carrier accounts" 200
  courier_account=$(js "b.find((account)=>account.name==='Ends courier').id" "$work/b")
  ends_dispatch "$courier_account" recount_sent
}

count_path() { printf '/inventory/%s/count' "${ITEMS[$1]}"; }
adjust_path() { printf '/inventory/adjust/%s' "${ITEMS[$1]}"; }
count_body() {
  local answer=''
  (($# == 1)) || answer=",shipments:[{shipmentId:'$COUNT_SHIPMENT',isCounted:$2}]"
  vars "{delta:$1,reason:'stock_count'$answer}"
}

as_counter() {
  INVENTORY_KEYS="$INVENTORY_KEYS orders.view-all" as_member "$@"
}

count_questions_api() {
  local f="$out/api/count-in-doubt.md"
  begin "$f" "GET /inventory/:id/count" "What a count has to say about the product: is the box of an unconfirmed parcel in the number? \`awaitingPickup\` units are packed in confirmed parcels and off the books. Needs \`inventory.stock.adjust\`; \`onHand\` also \`inventory.stock.view\`."
  as_owner
  step "$f" "One question, two units to leave out, and the number on the books" GET "$(count_path recount)" - 200 \
    "b.questions.length===1&&b.questions[0].units===1&&b.questions[0].orderNumber==='${NUMBERS[recount]}'&&b.awaitingPickup===2&&b.onHand===2"
  COUNT_SHIPMENT=$(js 'b.questions[0].shipmentId' "$work/b")
  as_counter inventory.stock.adjust
  step "$f" "A member who may not open the order, nor see stock: no number" GET "$(count_path recount)" - 200 \
    'b.questions[0].orderNumber===null&&!("onHand" in b)'
  as_counter inventory.stock.view
  step "$f" "Without inventory.stock.adjust: 403" GET "$(count_path recount)" - 403
  as_other_business
  step "$f" "Another business: 404" GET "$(count_path recount)" - 404 'b.code==="inventory.item-not-found"'
}

count_answers_api() {
  local f="$out/api/adjust-in-doubt.md" history="/inventory/history?variantId=${VARIANTS[recount]}"
  begin "$f" "POST /inventory/adjust/:id, a parcel in doubt" "A count answers every question of \`GET /inventory/:id/count\` in \`shipments\`. Units that were counted are taken off the number, because they come back by themselves once the parcel was never sent."
  as_owner
  step "$f" "No answer: 409 with the questions, and nothing is written" POST "$(adjust_path recount)" "$(count_body 1)" 409 \
    'b.code==="inventory.count-unanswered"&&b.count.questions.length===1&&b.count.onHand===2' "$(new_key)"
  step "$f" "Three counted, the box is one of them: two stay on the books" POST "$(adjust_path recount)" "$(count_body 1 true)" 200 \
    'b.onHand===2' "$(new_key)"
  step "$f" "Two counted without the box: two" POST "$(adjust_path recount)" "$(count_body 0 false)" 200 'b.onHand===2' "$(new_key)"
  step "$f" "The history keeps both answers" GET "$history" - 200 \
    'b.items[0].countedShipments[0].isCounted===false&&b.items[1].countedShipments[0].isCounted===true&&b.items[1].kind==="counted"'
}

count_sheet_api() {
  SHEET_TITLE='A sheet that counts a product of an unconfirmed parcel'
  as_owner
  send_sheet "${VARIANTS[recount]},,9,,"
  preview_sheet "An unconfirmed parcel: its product is left out, and the order is named" \
    "b.changes.length===0&&b.problems[0].problem==='order-unconfirmed'&&b.problems[0].orderNumber==='${NUMBERS[recount]}'"
}

count_too_late_api() {
  local f="$out/api/adjust-in-doubt.md"
  as_owner
  doubt_parcel_of recount
  rest POST "$(settle_path recount)" "$(settle_body recount neverSent)" "$owner" "$demo"
  expect_status "say the parcel of the counted product was never sent" 200
  step "$f" "Never sent, said before the count is saved: 409 with the new number" POST "$(adjust_path recount)" "$(count_body 1 true)" 409 \
    'b.code==="inventory.count-changed"&&b.count.questions.length===0&&b.count.onHand===3' "$(new_key)"
}

count_in_doubt_evidence() {
  doubt_screens counting
  count_questions_api
  as_counter inventory.stock.view inventory.stock.adjust
  doubt_screens hidden
  count_answers_api
  doubt_screens counted
  count_sheet_api
  count_too_late_api
}
