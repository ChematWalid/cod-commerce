# shellcheck shell=bash

PROFIT_VIEWER=noview@demo.example.test
WINTER_AD=120210000000000001
SPRING_AD=120210000000000002

came_from_ad() {
  run_sql "UPDATE cod_order SET attribution = '{\"adId\":\"$2\",\"utmCampaign\":\"$3\"}' WHERE id = ${IDS[$1]}"
}

views_setup() {
  local today
  today=$(today_here)
  as_owner
  staff_order no_ad 'Walid Ferhat' "{variantId:'$SCARF_VARIANT',quantity:1}"
  came_from_ad no_price "$WINTER_AD" 'Winter scarves'
  came_from_ad only_placed "$SPRING_AD" 'Spring scarves'
  save scarf-ad POST /finance/ads-spend 201 "platform:'meta',currency:'DZD',amount:1200,spentOn:'$today',storeId:'$demo_store',productId:'$SCARF_PRODUCT',adId:'$WINTER_AD'"
  save scarf-photos POST /expenses 201 "schedule:'once',category:'photo-shoot',name:'Photos of the scarf',amount:300,startsOn:'$today',storeId:'$demo_store',productId:'$SCARF_PRODUCT'"
  give_role 'Demo no view' 'Demo no view' "['finance.profit.view']"
  vars "{owner:'$OWNER',channelToken:'$demo',otherOwner:'$SECOND_OWNER',otherChannelToken:'$second',viewer:'$PROFIT_VIEWER',
    member:'$TEAM_EDITOR',product:'$SCARF_PRODUCT',longAgo:'$(today_here -d '200 days ago')'}" >"$work/views-facts.json"
}
