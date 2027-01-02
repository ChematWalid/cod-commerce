# shellcheck shell=bash
# shellcheck source=P6.S6-api.sh
. scripts/evidence/P6.S6-api.sh

SHIRT_PRICE=12000
SOLD=(sold_linen sold_silk sold_wool sold_early)

report_orders() {
  local account key
  as_owner
  connect_account test-exchange 'Test courier' '{}'
  account=$ACCOUNT_ID
  shirts_order sold_linen 'Karim Messaoudi' 'Synthetic linen shirt'
  shirts_order sold_silk 'Farid Benali' 'Synthetic silk shirt'
  shirts_order sold_wool 'Samia Kaci' 'Synthetic wool shirt'
  shirts_order sold_early 'Omar Brahimi' 'Synthetic denim shirt'
  shirts_order sent_back 'Lina Toumi' 'Synthetic velvet shirt'
  shirts_order on_its_way 'Yacine Haddad' 'Synthetic satin shirt'
  new_product 'Synthetic scarf' '' 1500
  SCARF_PRODUCT=$PRODUCT_ID SCARF_VARIANT=$VARIANT_ID
  staff_order no_price 'Nadia Cherif' "{variantId:'$VARIANT_ID',quantity:1}"
  confirm_order no_price
  staff_order only_placed 'Amel Zerrouki' "{variantId:'$VARIANT_ID',quantity:1}"
  ends_dispatch "$account" "${SOLD[@]}" sent_back on_its_way no_price
  for key in "${SOLD[@]}" no_price; do deliver_order "$key"; done
  return_order sent_back
  run_sql "UPDATE cod_order SET \"deliveredAt\" = \"deliveredAt\" - interval '2 days' WHERE id = ${IDS[sold_early]}"
}

return_fee_is_counted() {
  local today deadline=$((SECONDS + SETTLE_SECONDS))
  today=$(today_here)
  until rest GET "/finance/pnl?from=$today&to=$today" - "$owner" "$demo" && [[ "$status" == 200 && "$(js 'b.groups.find((g)=>g.key==="returns").amount<0' "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "the return fee is not in the report: $(command head -c 800 "$work/b")"
    sleep 2
  done
}

report_setup() {
  report_orders
  return_fee_is_counted
  vars "{owner:'$OWNER',channelToken:'$demo',store:'$demo_store',otherOwner:'$SECOND_OWNER',otherChannelToken:'$second',member:'$TEAM_EDITOR',
    earlyDay:'$(today_here -d '2 days ago')',longAgo:'$(today_here -d '200 days ago')',today:'$(today_here)'}" >"$work/report-facts.json"
}
