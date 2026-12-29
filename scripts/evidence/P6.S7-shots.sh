# shellcheck shell=bash

shop_shoot() {
  reset_limits
  timeout 1200 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S7-shop-screens.mjs \
    "$api" "${site##*:}" "$work/shots" "$work/pack-$1.json" "$2" "$3" >>"$work/shots.txt" \
    2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("shop screens $* failed")
}

dashboard_shoot() {
  reset_limits
  timeout 1200 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S7-screens.mjs \
    "$api/dashboard" "$work/shots" "$work/orders.json" "$1" >>"$work/shots.txt" \
    2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("dashboard screens $1 failed")
}

sell_out_a_dress() {
  local f=$work/pack-$1.json
  sold_count "$owner" "$2" "$(js 'b.dress.variants[1].id' "$f"):0"
  sold_stop_orders "$owner" "$2" "$(js 'b.dress.id' "$f")"
}

dashboard_facts() {
  E="$OWNER" S="${IDS[short]}" B="${IDS[back]}" R="$ARRIVING_RETURN" N="${NUMBERS[arriving]}" node -e '
const e = process.env;
const store = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(JSON.stringify({ email: e.E, store, orders: { short: e.S, back: e.B }, arriving: { returnId: e.R, number: e.N } }));' \
    "$work/pack-ar.json" >"$work/orders.json"
}

pack_shots() {
  local key vp
  for vp in desktop mobile; do
    for key in ar en; do shop_shoot "$key" "$vp" open; done
    shop_shoot fr "$vp" one
  done
  sell_out_a_dress ar "$demo"
  sell_out_a_dress en "$en"
  for vp in desktop mobile; do
    for key in ar en; do shop_shoot "$key" "$vp" sold-out; done
  done
  orders_to_show
  pack_label
  run_short_of_beige
  dashboard_facts
  for key in ar en; do
    for vp in desktop mobile; do dashboard_shoot "$key-$vp"; done
  done
  command cp -f "$work"/shots/*.png "$out/screens/"
}
