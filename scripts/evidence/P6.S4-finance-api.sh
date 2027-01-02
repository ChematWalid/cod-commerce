# shellcheck shell=bash
# shellcheck source=lib/p6-transcripts.sh
. scripts/evidence/lib/p6-transcripts.sh

BOOKKEEPER=$STAFF_MANAGER
BOOKKEEPER_KEYS="['finance.expenses.view','finance.expenses.add','finance.expenses.edit','finance.ad-spend.view','finance.ad-spend.record','finance.exchange-rates.edit']"

describe_costs() {
  describe_routes <<'ROUTES'
costs|GET /expenses|The costs of the business. Needs `finance.expenses.view`.
cost-add|POST /expenses|Adds a cost and books what is already due. Needs `finance.expenses.add`, from a wallet also `finance.entries.record`.
cost-change|PATCH /expenses/:id|Renames a cost or changes what comes. Needs `finance.expenses.view` and `finance.expenses.edit`; its amount or wallet, when it is paid from a wallet, also `finance.entries.record`.
cost-stop|POST /expenses/:id/stop|The last day a cost counts. Needs the same permissions as a change.
cost-entries|GET /expenses/entries|What was booked, salaries as one amount a month. Needs `finance.expenses.view`.
cost-correction|POST /expenses/entries/:id/correction|What a booked cost really was. Needs `finance.expenses.correct` and `finance.expenses.view`.
salaries|GET /expenses/salaries|The salaries paid in a month, by name. Needs `team.salaries.view` and `finance.expenses.view`.
salary-correction|POST /expenses/salaries/:id/correction|What a salary really was, never one's own. Needs `finance.expenses.correct`, `finance.expenses.view` and `team.salaries.view`.
fixed-costs|PUT /finance/health/fixed-costs|The business says it has no cost that comes back. Needs `finance.expenses.add`.
cost-products|GET /finance/cost-products|Finds the product of a cost or ad spend: id, name and store only. Needs one of the permissions to add or correct costs or ad spend.
ad-spend|GET /finance/ads-spend|The ad spend, in DZD at the rate of its day. Needs `finance.ad-spend.view`.
ad-spend-record|POST /finance/ads-spend|Records ad spend. Needs `finance.ad-spend.record`, from a wallet also `finance.entries.record`.
ads-of-product|GET /finance/ads-spend/ads|The ads that brought orders of a product. Needs `finance.ad-spend.record`.
ad-spend-correction|POST /finance/ads-spend/:id/correction|What ad spend really was. Needs `finance.ad-spend.correct` and `finance.ad-spend.view`.
rates|GET /finance/exchange-rates|The exchange rates set so far. Needs `finance.ad-spend.view`.
rate-set|POST /finance/exchange-rates|Sets a rate from a day on. Needs `finance.ad-spend.view` and `finance.exchange-rates.edit`, for a past day `finance.exchange-rates.correct`.
ROUTES
}

describe_profit() {
  describe_routes <<'ROUTES'
profit|GET /finance/pnl|The profit report. Needs `finance.profit.view`; what costs are for needs `finance.expenses.view`.
profit-health|GET /finance/health|What is missing from a profit. Needs `finance.profit.view`; refunds owed need `finance.refunds.view`.
profit-changes|GET /finance/pnl/changes|What changed a range after it ended. Needs `finance.profit.view`; the name of a cost needs `finance.expenses.view`.
profit-products|GET /finance/products|What each product earned. Needs `finance.profit.view`; profit needs `inventory.buy-prices`.
profit-wilayas|GET /finance/products/:id/wilayas|What a product earned in each wilaya. Needs `finance.profit.view`; profit needs `inventory.buy-prices`.
profit-ads|GET /finance/products/:id/ads|What a product earned with each ad. Needs `finance.profit.view`; profit and what an ad cost need `inventory.buy-prices`.
missing-prices|GET /inventory/order-costs/missing|The products that left without a buy price. Needs `inventory.buy-prices`.
fill-prices|POST /inventory/order-costs/fill|Sets the buy price of past orders that have none. Needs `inventory.buy-prices.edit` and `inventory.buy-prices`.
ROUTES
}

costs_api() {
  local body path=/expenses
  as_member "$owner"
  body=$(once_body "schedule:'monthly',category:'rent',name:'Storage room',amount:8000,startsOn:'$today',walletId:'$wallet'")
  shown cost-add 'A rent from today on, from a wallet: the first one is booked at once' POST $path "$body" 201 'b.id!==null&&typeof b.isOverdrawn==="boolean"'
  storage=$(js 'b.id' "$work/b")
  remember_id COST_STORAGE "$storage"
  shown cost-add 'The same request again: the same cost' POST $path "$body" 201 "b.id==='$storage'"
  probe cost-add POST $path "$body" finance.wallet-not-found
  shown cost-add 'A cost per order takes no wallet: 422' POST $path \
    "$(once_body "schedule:'per-order',category:'packaging',name:'Ribbon',amount:5,startsOn:'$today',walletId:'$wallet'")" 422 'b.code==="finance.invalid-input"'
  shown costs 'Every cost, the newest first' GET $path - 200 "b.rows.some((r)=>r.id==='$storage'&&r.amount===8000&&r.nextDueOn>'$today')"
  shown costs 'Only those a wallet could pay and none does' GET "$path?wallet=none" - 200 'b.rows.length>0&&b.rows.every((r)=>r.walletId===null&&r.schedule!=="per-order")'
  probe costs GET $path -
  body=$(once_body "name:'Storage room, ground floor'")
  shown cost-change 'Renamed' PATCH "$path/$storage" "$body" 200 "b.id==='$storage'"
  probe cost-change PATCH "$path/$storage" "$body" finance.expense-not-found
  shown cost-change 'Another amount for a day that is booked: 422' PATCH "$path/$storage" "$(once_body "amount:9000,validFrom:'$today'")" 422 \
    'b.code==="finance.expense-day-out-of-range"'
  body=$(once_body "endsOn:'$today'")
  shown cost-stop 'Today is its last day' POST "$path/$storage/stop" "$body" 200 "b.id==='$storage'"
  probe cost-stop POST "$path/$storage/stop" "$body" finance.expense-not-found
  shown cost-stop 'Stopped once more: 409' POST "$path/$storage/stop" "$(once_body "endsOn:'$today'")" 409 'b.code==="finance.expense-ended"'
}

booked_costs_api() {
  local body path=/expenses/entries entry
  as_member "$owner"
  shown cost-entries 'What was booked for one cost' GET "$path?expenseId=$storage" - 200 \
    'b.rows.length===1&&b.rows[0].amount===8000&&b.costName==="Storage room, ground floor"&&Object.keys(b.members).length===1'
  entry=$(js 'b.rows[0].id' "$work/b")
  remember_id COST_ENTRY "$entry"
  probe cost-entries GET "$path?expenseId=$storage" - finance.expense-not-found
  shown cost-entries 'A last day before the first: 422' GET "$path?from=2026-12-31&to=2026-12-01" - 422 'b.code==="finance.invalid-input"'
  body=$(once_body "amount:7500,note:'The owner took 500 off'")
  shown cost-correction 'It was 500 less: the wallet gets them back' POST "$path/$entry/correction" "$body" 201 'b.id!==null'
  probe cost-correction POST "$path/$entry/correction" "$body" finance.expense-entry-not-found
  shown cost-correction 'Already right: nothing is written' POST "$path/$entry/correction" "$(once_body "amount:7500,note:'Checked again'")" 201 'b.id===null'
  shown cost-correction 'Without a note: 422' POST "$path/$entry/correction" "$(once_body 'amount:0')" 422 'b.code==="finance.invalid-input"'
}

salaries_api() {
  local body path=/expenses/salaries payment
  as_member "$owner"
  shown salaries 'The payments of this month' GET "$path?month=${today:0:7}" - 200 "b.rows.length===1&&b.rows[0].amount===$SALARY&&b.rows[0].name!==null"
  payment=$(js 'b.rows[0].id' "$work/b")
  remember_id SALARY_ENTRY "$payment"
  probe salaries GET "$path?month=${today:0:7}" -
  shown salaries 'No month: 422' GET $path - 422 'b.code==="finance.invalid-input"'
  body=$(once_body "amount:47000,note:'300 were paid too much'")
  shown salary-correction 'It was 300 less' POST "$path/$payment/correction" "$body" 201 'b.id!==null'
  probe salary-correction POST "$path/$payment/correction" "$body" finance.expense-entry-not-found
}

fixed_costs_api() {
  local path=/finance/health/fixed-costs
  as_member "$owner"
  shown fixed-costs 'None comes back' PUT $path '{"none":true}' 200 'b.none===true'
  probe fixed-costs PUT $path '{"none":true}'
  shown fixed-costs 'No clear answer: 422' PUT $path '{"none":"perhaps"}' 422 'b.code==="finance.invalid-input"'
}

ad_spend_api() {
  local body path=/finance/ads-spend spend
  as_member "$owner"
  shown cost-products 'By a part of the name: no price, no stock' GET '/finance/cost-products?q=scarf' - 200 \
    'b.rows.some((r)=>r.name==="Synthetic scarf")&&b.rows.every((r)=>Object.keys(r).sort().join()==="id,name,storeId")'
  probe cost-products GET "/finance/cost-products?storeId=$demo_store" - finance.store-not-found
  shown ads-of-product 'The ads of the scarf' GET "$path/ads?productId=$SCARF_PRODUCT" - 200 \
    "b.rows.map((ad)=>ad.adId).sort().join()==='$WINTER_AD,$SPRING_AD'"
  probe ads-of-product GET "$path/ads?productId=$SCARF_PRODUCT" - finance.product-not-found
  body=$(once_body "platform:'tiktok',currency:'DZD',amount:900,spentOn:'$today',storeId:'$demo_store',productId:'$SCARF_PRODUCT',adId:'$SPRING_AD'")
  shown ad-spend-record 'For one ad of the scarf' POST $path "$body" 201 'b.id!==null'
  spend=$(js 'b.id' "$work/b")
  remember_id AD_SPEND "$spend"
  probe ad-spend-record POST $path "$body" finance.store-not-found
  shown ad-spend-record 'In a currency without a rate: 422' POST $path "$(once_body "platform:'meta',currency:'EUR',amount:100,spentOn:'$today'")" 422 \
    'b.code==="finance.rate-missing"'
  body=$(once_body "amount:800,note:'The bill says so'")
  shown ad-spend-correction 'It was 100 less' POST "$path/$spend/correction" "$body" 201 'b.id!==null'
  probe ad-spend-correction POST "$path/$spend/correction" "$body" finance.ad-spend-not-found
  shown ad-spend 'Everything spent, what was corrected with it' GET $path - 200 \
    "b.rows.some((r)=>r.id==='$spend'&&r.bookedAmount===900&&r.amount===800&&r.corrections.length===1)&&b.rows.some((r)=>r.currency==='USD'&&r.dzd>0)"
  probe ad-spend GET $path -
  shown ad-spend 'A last day before the first: 422' GET "$path?from=2026-12-31&to=2026-12-01" - 422 'b.code==="finance.invalid-input"'
}

rates_api() {
  local body path=/finance/exchange-rates
  as_member "$owner"
  body=$(once_body "currency:'USD',dzdPer100:24900,validFrom:'$today'")
  shown rate-set 'The dollar from today on' POST $path "$body" 201 'b.id!==null'
  probe rate-set POST $path "$body"
  shown rate-set 'The dinar has no rate: 422' POST $path "$(once_body "currency:'DZD',dzdPer100:100,validFrom:'$today'")" 422 'b.code==="finance.invalid-input"'
  shown rate-set 'The dollar on a past day: what was spent since counts at it' POST $path "$(once_body "currency:'USD',dzdPer100:24600,validFrom:'$yesterday'")" 201 'b.id!==null'
  shown rates 'Of two for one day the newer comes first, and counts' GET $path - 200 "b.rows[0].validFrom==='$today'&&b.rows[0].dzdPer100===24900"
  probe rates GET $path -
}

profit_api() {
  local days="from=$two_days_ago&to=$today" late="from=$first_rent&to=$yesterday"
  as_member "$owner"
  shown profit 'Three days, today among them' GET "/finance/pnl?$days" - 200 \
    'b.groups.length>0&&b.series.length===3&&b.changedSince===null&&b.missingCount>0&&b.perDelivered.state==="incomplete"'
  shown profit 'More than 366 days: 422' GET '/finance/pnl?from=2025-01-01&to=2026-12-31' - 422 'b.code==="finance.invalid-input"'
  probe profit GET "/finance/pnl?$days&storeId=$demo_store" - finance.store-not-found
  shown profit-health 'A product was sold without a buy price' GET "/finance/health?$days" - 200 \
    'b.missingCount===b.items.length&&b.items.some((i)=>i.key==="buy-prices"&&i.count>0)&&!b.items.some((i)=>i.key==="fixed-costs")'
  probe profit-health GET "/finance/health?$days&storeId=$demo_store" - finance.store-not-found
  shown profit-changes 'The rents of past months were typed today' GET "/finance/pnl/changes?$late" - 200 \
    'b.rows.some((r)=>r.kind==="expense-changed"&&r.expenseName==="Shop rent")'
  probe profit-changes GET "/finance/pnl/changes?$late&storeId=$demo_store" - finance.store-not-found
}

profit_views_api() {
  local days="from=$two_days_ago&to=$today" scarf="/finance/products/$SCARF_PRODUCT"
  as_member "$owner"
  shown profit-products 'By what was collected' GET "/finance/products?$days&limit=2" - 200 'b.rows.length===2&&b.nextCursor!==null&&typeof b.tiedToNoProduct.profit==="number"'
  shown profit-products 'Those that lose money, shared costs spread over them' GET "/finance/products?$days&view=losing&spread=true&sort=profit" - 200 \
    'b.rows.every((r)=>r.profit<0)'
  probe profit-products GET "/finance/products?$days&storeId=$demo_store" - finance.store-not-found
  shown profit-wilayas 'The scarf, the lowest delivery rate first' GET "$scarf/wilayas?$days&sort=lowest-rate" - 200 \
    'b.rows.length===1&&b.rows[0].wilayaCode==="16"&&b.rows[0].incomplete===true&&"withoutOrder" in b'
  probe profit-wilayas GET "$scarf/wilayas?$days" - finance.product-not-found
  shown profit-ads 'The scarf' GET "$scarf/ads?$days" - 200 \
    "b.rows.some((r)=>r.adId==='$WINTER_AD'&&r.campaign==='Winter scarves'&&r.adCost===1200)&&b.rows.some((r)=>r.adId===null)&&'breakEven' in b"
  probe profit-ads GET "$scarf/ads?$days" - finance.product-not-found
}

prices_api() {
  local path=/inventory/order-costs/missing fill=/inventory/order-costs/fill key body
  as_member "$owner"
  shown missing-prices 'The scarf left once without a buy price' GET $path - 200 "b.items.some((i)=>i.variantId==='$SCARF_VARIANT'&&i.orders===1&&i.price===null)"
  body="{\"variantId\":\"$SCARF_VARIANT\",\"unitCost\":400,\"seen\":1}"
  shown fill-prices 'Another number of orders was seen: 409' POST $fill "${body/\"seen\":1/\"seen\":2}" 409 'b.code==="inventory.order-costs-changed"' "$(new_key)"
  as_member "$team_editor"
  shown missing-prices 'A member without the permission: 403' GET $path - 403
  shown fill-prices 'A member without the permission: 403' POST $fill "$body" 403 '' "$(new_key)"
  ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
  shown fill-prices 'Another business names it: 404' POST $fill "$body" 404 'b.code==="inventory.order-costs-not-found"' "$(new_key)"
  as_member "$owner"
  key=$(new_key)
  shown fill-prices 'One order gets its price: 204' POST $fill "$body" 204 '' "$key"
  shown fill-prices 'The same Idempotency-Key and body again: 204, nothing changes' POST $fill "$body" 204 '' "$key"
  shown missing-prices 'No order of the scarf is left' GET $path - 200 "b.items.every((i)=>i.variantId!=='$SCARF_VARIANT')"
}

profit_viewer_api() {
  local days="from=$two_days_ago&to=$today" scarf="/finance/products/$SCARF_PRODUCT"
  reset_limits
  login "$PROFIT_VIEWER"
  as_member "$LAST_TOKEN"
  shown profit 'With `finance.profit.view` only: not what the costs are for' GET "/finance/pnl?$days" - 200 '!b.groups.flatMap((g)=>g.parts).some((p)=>"categories" in p)'
  shown profit-changes 'With `finance.profit.view` only: no name of a cost' GET "/finance/pnl/changes?from=$first_rent&to=$yesterday" - 200 \
    'b.rows.length>0&&!b.rows.some((r)=>"expenseName" in r)'
  shown profit-products 'With `finance.profit.view` only: no profit' GET "/finance/products?$days" - 200 'b.rows.length>0&&!b.rows.some((r)=>"profit" in r)&&!("profit" in b.tiedToNoProduct)'
  shown profit-products 'Sorted by a profit one may not see: 403' GET "/finance/products?$days&sort=profit" - 403
  shown profit-wilayas 'With `finance.profit.view` only: no profit' GET "$scarf/wilayas?$days" - 200 'b.rows.length===1&&!("profitBeforeAds" in b.rows[0])&&!("withoutOrder" in b)'
  shown profit-ads 'With `finance.profit.view` only: neither profit nor what an ad cost' GET "$scarf/ads?$days" - 200 \
    'b.rows.length>0&&!b.rows.some((r)=>"adCost" in r||"profitAfterAds" in r)&&!("breakEven" in b)'
}

bookkeeper_api() {
  local entry title='Who records costs but corrects none: 403'
  give_role 'Demo collections viewer' 'Staff manager' "$BOOKKEEPER_KEYS"
  reset_limits
  login "$BOOKKEEPER"
  as_member "$LAST_TOKEN"
  shown cost-add 'From no wallet, with `finance.expenses.add`: 201' POST /expenses "$(once_body "schedule:'once',category:'other',name:'Market stand',amount:600,startsOn:'$today'")" 201 'b.id!==null'
  shown cost-add 'From a wallet without `finance.entries.record`: 403' POST /expenses \
    "$(once_body "schedule:'once',category:'other',name:'Market stand',amount:600,startsOn:'$today',walletId:'$wallet'")" 403
  shown rate-set 'A past day with `finance.exchange-rates.edit` only: 403' POST /finance/exchange-rates "$(once_body "currency:'USD',dzdPer100:24000,validFrom:'$yesterday'")" 403
  shown salaries 'Who sees the costs but not each salary: 403' GET "/expenses/salaries?month=${today:0:7}" - 403
  for entry in "${PROBES[@]}"; do
    case "$entry" in cost-correction'|'* | salary-correction'|'* | ad-spend-correction'|'*) refuse_probe "$title" "$entry" ;; esac
  done
}

refuse_probe() {
  local file method path body
  IFS='|' read -r file method path body _ <<<"$2"
  shown "$file" "$1" "$method" "$path" "$body" 403
}

finance_api() {
  local part
  today=$(today_here)
  yesterday=$(today_here -d yesterday)
  two_days_ago=$(today_here -d '2 days ago')
  first_rent=$(date -d "${today:0:7}-01 -2 months" +%F)
  reset_limits
  rest GET /finance/wallets - "$owner" "$demo"; expect_status wallets 200
  wallet=$(js 'b.wallets.find((w)=>w.isDefault).id' "$work/b")
  remember_id WALLET_CASH "$wallet"
  describe_costs
  describe_profit
  for part in costs booked_costs salaries fixed_costs ad_spend rates profit profit_views; do
    reset_limits
    "${part}_api"
  done
  reset_limits
  as_member "$team_editor"
  probed 'A member without a finance permission: 403' 403
  reset_limits
  ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
  probed 'Another business names it: 404' 404
  bookkeeper_api
  profit_viewer_api
  prices_api
  remember_idempotency_keys
}
