# shellcheck shell=bash

declare -A DRESS_ITEM=() DRESSES_TAKEN=()

shop_shoot() {
  reset_limits
  timeout 1200 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S7-shop-screens.mjs \
    "$api" "${site##*:}" "$work/shots" "$work/pack-$1.json" "$2" "$3" >>"$work/shots.txt" \
    2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("shop screens $* failed")
}

dashboard_shoot() {
  reset_limits
  timeout 1200 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S7-screens.mjs \
    "$api/dashboard" "$work/shots" "$work/$2.json" "$1" "$2" >>"$work/shots.txt" \
    2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("dashboard screens $* failed")
}

sell_out_a_dress() {
  local f=$work/pack-$1.json
  sold_count "$owner" "$2" "$(js 'b.dress.variants[1].id' "$f"):0"
  sold_stop_orders "$owner" "$2" "$(js 'b.dress.id' "$f")"
}

move_dresses() {
  rest POST "/inventory/adjust/${DRESS_ITEM[$1]}" "{\"delta\":$4,\"reason\":\"stock_count\"}" "$2" "$3" "$(new_key)"
  expect_status "move $4 dresses of the $1 store" 200
}

take_last_dresses() {
  sold_count "$2" "$3" "$(js 'b.dress.variants[0].id' "$work/pack-$1.json"):0"
  DRESS_ITEM[$1]=$(js 'b.items[0].id' "$work/b") DRESSES_TAKEN[$1]=$(js 'b.items[0].onHand' "$work/b")
  ((DRESSES_TAKEN[$1] == 0)) || move_dresses "$@" "-${DRESSES_TAKEN[$1]}"
}

bring_dresses_back() {
  if ((DRESSES_TAKEN[$1] > 0)); then
    move_dresses "$@" "${DRESSES_TAKEN[$1]}"
    return
  fi
  rest POST "/inventory/untrack/${DRESS_ITEM[$1]}" - "$2" "$3"
  expect_status "stop counting the dress of the $1 store" 204
}

sold_out_pack_shots() {
  local key vp
  take_last_dresses ar "$owner" "$demo"
  take_last_dresses en "$owner" "$en"
  sold_out_pack_api
  E="$OWNER" node -e '
const store = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(JSON.stringify({ email: process.env.E, store }));' "$work/pack-ar.json" >"$work/sold-out.json"
  for key in ar en; do
    for vp in desktop mobile; do
      shop_shoot "$key" "$vp" pack-sold-out
      dashboard_shoot "$key-$vp" sold-out
    done
  done
  bring_dresses_back ar "$owner" "$demo"
  bring_dresses_back en "$owner" "$en"
  pack_on_sale_again_api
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
  sold_out_pack_shots
  orders_to_show
  pack_label
  run_short_of_beige
  dashboard_facts
  for key in ar en; do
    for vp in desktop mobile; do dashboard_shoot "$key-$vp" orders; done
  done
  command cp -f "$work"/shots/*.png "$out/screens/"
}
