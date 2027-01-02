# shellcheck shell=bash

COSTS_BLIND=$TEAM_EDITOR

today_here() { TZ=Africa/Algiers date "$@" +%F; }

save() {
  rest "$2" "$3" "$(vars "{$5,idempotencyKey:'$(command cat /proc/sys/kernel/random/uuid)'}")" "$owner" "$demo"
  expect_status "$1" "$4"
}

salary_is_booked() {
  local attempt
  for ((attempt = 0; attempt < 30; attempt++)); do
    rest GET /expenses/entries - "$owner" "$demo"; expect_status entries 200
    [[ "$(js 'b.rows.some((r)=>r.kind==="salaries")' "$work/b")" == true ]] && return
    sleep 2
  done
  fail 'the salary paid in Team is not among the costs'
}

costs_setup() {
  local month today wallet rent next payment
  month=$(today_here)
  month=$(date -d "${month:0:7}-01 -2 months" +%F)
  today=$(today_here)
  rest GET /finance/wallets - "$owner" "$demo"; expect_status wallets 200
  wallet=$(js 'b.wallets.find((w)=>w.isDefault).id' "$work/b")
  save rent POST /expenses 201 "schedule:'monthly',category:'rent',name:'Shop rent',amount:20000,startsOn:'$month',walletId:'$wallet'"
  rent=$(js 'b.id' "$work/b")
  save tape POST /expenses 201 "schedule:'per-order',category:'packaging',name:'Tape and labels',amount:25,startsOn:'$today'"
  new_product 'Synthetic sandals' '' 1500
  save photos POST /expenses 201 "schedule:'once',category:'photo-shoot',name:'Photos of the new shoes',amount:12000,startsOn:'$today',storeId:'$demo_store',productId:'$PRODUCT_ID'"
  save insurance POST /expenses 201 "schedule:'monthly',category:'other',name:'Studio insurance',amount:3000,startsOn:'$(today_here -d '10 days')'"
  rest GET /expenses - "$owner" "$demo"; expect_status costs 200
  next=$(js "b.rows.find((r)=>r.id==='$rent').nextDueOn" "$work/b")
  save rent-goes-up PATCH "/expenses/$rent" 200 "amount:22000,validFrom:'$next'"
  rest GET /expenses/entries - "$owner" "$demo"; expect_status entries 200
  payment=$(js "b.rows.find((r)=>r.expenseId==='$rent').id" "$work/b")
  save rent-corrected POST "/expenses/entries/$payment/correction" 201 "amount:18000,note:'The landlord gave 2000 back'"
  save dollar POST /finance/exchange-rates 201 "currency:'USD',dzdPer100:24550,validFrom:'$month'"
  save dollar-up POST /finance/exchange-rates 201 "currency:'USD',dzdPer100:24800,validFrom:'$today'"
  save ads-in-dollars POST /finance/ads-spend 201 "platform:'meta',currency:'USD',amount:10050,spentOn:'$today',storeId:'$demo_store',productId:'$PRODUCT_ID',note:'Shoes, first week'"
  save ads-in-dinars POST /finance/ads-spend 201 "platform:'tiktok',currency:'DZD',amount:5000,spentOn:'$today',walletId:'$wallet'"
  salary_is_booked
  vars "{owner:'$OWNER',channelToken:'$demo',otherOwner:'$SECOND_OWNER',otherChannelToken:'$second',member:'$COSTS_BLIND'}" >"$work/costs-facts.json"
}
