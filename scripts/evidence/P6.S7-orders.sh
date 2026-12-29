# shellcheck shell=bash

STOCK_WAIT_SECONDS=120
LARGEST_PACKS=20
PRODUCTS_IN_A_PACK=10

stock_is() {
  local file=$1 title=$2 wanted=$3 deadline=$((SECONDS + STOCK_WAIT_SECONDS)) check
  check="['$black','$red','$beige'].map((id)=>b.items.flatMap((p)=>p.variants).find((v)=>v.variantId===id)).map((v)=>[v.onHand,v.allocated,v.atCarrier].join('/')).join(' ')==='$wanted'"
  as_owner
  until rest GET /inventory - "$owner" "$demo" && [[ "$status" == 200 && "$(js "$check" "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || break
    sleep 2
  done
  step "$file" "$title (black dress, red cushion, beige cushion, as shelf/held/at the courier: $wanted)" GET /inventory - 200 "$check"
}

staff_order() {
  local body total
  reset_limits
  body=$(vars "{storeId:'$demo_store',orderClient:{name:'$2',phone:'+2135550601$(printf '%02d' "${#IDS[@]}")',wilayaCode:'16',communeOns:'1601',address:'1 Rue Didouche',deliveryType:'home'},orderItems:[$3]}")
  rest POST /orders/quote "$body" "$owner" "$demo"
  expect_status "quote $1" 200
  total=$(js 'b.total' "$work/b")
  body=$(B="$body" T="$total" node -e 'console.log(JSON.stringify({...JSON.parse(process.env.B),expectedTotal:Number(process.env.T)}))')
  rest POST /orders "$body" "$owner" "$demo" "$(new_key)"
  expect_status "order $1" 201
  keep_order "$1" "$(js 'b.id' "$work/b")" "$(js 'b.orderNumber' "$work/b")"
}
keep_order() {
  IDS[$1]=$2 NUMBERS[$1]=$3
  remember_id "ORDER_${1^^}" "$2"
}
confirm_order() {
  rest POST "/orders/confirm/${IDS[$1]}" '{}' "$owner" "$demo"
  expect_status "confirm $1" 200
}
deliver_order() {
  rest POST "/orders/deliver/${IDS[$1]}" - "$owner" "$demo"
  expect_status "deliver $1" 201
}

placed_order_api() {
  local f="$out/api/place-order.md" stock="$out/api/stock.md" id
  begin "$stock" "The stock of a pack's products, from the order to the return" "One pack is sold: a black dress, a red and a beige cushion. The pack itself is never counted."
  stock_is "$stock" "Before the order" "20/0/0 20/0/0 20/0/0"
  reset_limits
  begin "$f" "POST /api/store/orders with a pack" "The buyer orders a pack; the order records which products are in it, each with its share of the price."
  pack_submit 'Amina Buyer' 0555060100 "$(pack_line "$black:1" "$red:1" "$beige:1")"
  expect_status "order a pack" 201
  assert_js "order a pack" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
  emit_site "$f" "Placed: 201" POST /api/store/orders
  id=$(sql_one 'SELECT max(id) FROM cod_order')
  keep_order first "$id" "$(js 'b.track' "$work/b")"
  step "$f" "Staff read the order: three products, whose shares add up to the price of the pack" GET "/orders/$id/detail" - 200 \
    'b.items.length===1&&b.items[0].components.length===3&&b.items[0].components.reduce((sum,c)=>sum+c.shareTotal,0)===b.items[0].lineTotal'
  stock_is "$stock" "Placed: one of each is held" "20/1/0 20/1/0 20/1/0"
  step "$stock" "Confirmed" POST "/orders/confirm/$id" '{}' 200 'b.status==="confirmed"'
  stock_is "$stock" "After confirming: still held, not twice" "20/1/0 20/1/0 20/1/0"
  setup_people
  rest POST /delivery/carriers "$(connect_body 'Packs courier' "$courier")" "$owner" "$demo"
  expect_status "connect the courier" 201
  pack_account=$(js 'b.id' "$work/b")
  remember_id ACCOUNT_PACKS_COURIER "$pack_account"
  ends_dispatch "$pack_account" first
  stock_is "$stock" "Dispatched: off the shelf, with the courier" "19/0/1 19/0/1 19/0/1"
}

unit_of() {
  rest GET "/orders/${IDS[$1]}/returnable" - "$owner" "$demo"
  expect_status "returnable $1" 200
  UNIT_LINE=$(js "b.items.find((i)=>i.variantId==='$2').itemId" "$work/b")
  UNIT_COMPONENT=$(js "b.items.find((i)=>i.variantId==='$2').componentId" "$work/b")
}

one_product_back_api() {
  local f="$out/api/return-one-product.md" stock="$out/api/stock.md" back
  begin "$f" "POST /orders/:id/returns, one product of a pack" "The buyer keeps the dress and a cushion and sends the red cushion back. A product of a pack is named by its \`componentId\`."
  deliver_order first
  stock_is "$stock" "Delivered" "19/0/0 19/0/0 19/0/0"
  as_owner
  step "$f" "What can come back: each product of the pack" GET "/orders/${IDS[first]}/returnable" - 200 \
    'b.status==="ok"&&b.items.length===3&&b.items.every((i)=>i.componentId!==null&&i.pack!==null&&i.left===1)'
  unit_of first "$red"
  step "$f" "The pack named without its product: 422" POST "/orders/${IDS[first]}/returns" \
    "{\"items\":[{\"itemId\":\"$UNIT_LINE\",\"quantity\":1}]}" 422 'b.code==="returns.pack-product-required"'
  step "$f" "The red cushion: a return opens" POST "/orders/${IDS[first]}/returns" \
    "{\"items\":[{\"itemId\":\"$UNIT_LINE\",\"componentId\":\"$UNIT_COMPONENT\",\"quantity\":1}]}" 201 'typeof b.id==="string"'
  back=$(js 'b.id' "$work/b")
  remember_id RETURN "$back"
  step "$f" "The return names the product and its pack" GET "/orders/returns/$back" - 200 \
    "b.items.length===1&&b.items[0].variantId==='$red'&&b.items[0].packs.length===1"
  step "$f" "It arrived whole: processed" POST "/orders/returns/process/$back" \
    "{\"products\":[{\"variantId\":\"$red\",\"totalQuantity\":1,\"damageQuantity\":0}]}" 200
  stock_is "$stock" "The red cushion came back, and nothing else" "19/0/0 20/0/0 19/0/0"
}

edit_body_of() {
  rest GET "/orders/${IDS[$1]}/detail" - "$owner" "$demo"
  expect_status "detail $1" 200
  LINES=$(vars "[$2]") node -e '
const { buyer, totals } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const { name, phone, wilayaCode, communeOns, address, deliveryType, note } = buyer;
console.log(JSON.stringify({ lines: JSON.parse(process.env.LINES), client: { name, phone, wilayaCode, communeOns, address, deliveryType, note }, expectedTotal: totals.total }));' "$work/b"
}

edit_colour_api() {
  local f="$out/api/edit-colour.md" stock="$out/api/stock.md" path body
  local refused='b.code==="order-ops.edit-permission-required"'
  staff_order edit 'Karim Messaoudi' "$(pack_line "$black:1" "$red:1" "$beige:1")"
  stock_is "$stock" "A second order of the same pack is placed" "19/1/0 20/1/0 19/1/0"
  path="/orders/${IDS[edit]}"
  body=$(edit_body_of edit "$(pack_line "$black:1" "$beige:2")")
  begin "$f" "POST /orders/:id/edit-preview and /edit, another colour in a pack" "The red cushion becomes a second beige one. What is in an order needs \`orders.items.edit\`; the total stays."
  INVENTORY_KEYS=$PACK_KEYS as_member orders.view orders.view-all orders.edit
  step "$f" "A member with orders.edit alone, the preview: 403" POST "$path/edit-preview" "$body" 403 "$refused"
  step "$f" "The same member, the edit: 403" POST "$path/edit" "$body" 403 "$refused"
  as_owner
  step "$f" "The owner's preview: the products change, the total does not" POST "$path/edit-preview" "$body" 200 \
    'b.delta===0&&b.fields.includes("items")'
  step "$f" "Saved" POST "$path/edit" "$body" 200 "b.lines[0].contents.find((u)=>u.variantId==='$beige').quantity===2"
  stock_is "$stock" "After the edit: the red cushion is free again, two beige ones are held" "19/1/0 20/0/0 19/2/0"
}

orders_to_show() {
  local two_colours
  two_colours="$(pack_line "$black:1" "$red:2"),$(pack_line "$black:1" "$beige:2")"
  staff_order back 'Samia Kaci' "$two_colours"
  staff_order arriving 'Nadia Cherif' "$(pack_line "$black:1" "$red:1" "$beige:1")"
  confirm_order back
  confirm_order arriving
  ends_dispatch "$pack_account" back arriving
  deliver_order back
  deliver_order arriving
  unit_of arriving "$beige"
  rest POST "/orders/${IDS[arriving]}/returns" \
    "{\"items\":[{\"itemId\":\"$UNIT_LINE\",\"componentId\":\"$UNIT_COMPONENT\",\"quantity\":1}]}" "$owner" "$demo"
  expect_status "open the return to process" 201
  ARRIVING_RETURN=$(js 'b.id' "$work/b")
}

pack_label() {
  local job url
  rest POST /orders/labels "$(ids_body back)" "$owner" "$demo"
  expect_status "label" 202
  job=$(js 'b.id' "$work/b")
  wait_job "/orders/labels/$job"
  url=$(js 'b.file.url' "$work/b")
  curl -fsS --max-time 60 -o "$work/label.pdf" "$url" || fail "the label PDF did not download"
  pdftoppm -r 150 -png -singlefile "$work/label.pdf" "$out/screens/label"
}

run_short_of_beige() {
  local item held
  staff_order short 'Omar Brahimi' "$(pack_line "$black:1" "$beige:2")"
  rest GET /inventory - "$owner" "$demo"
  expect_status "stock" 200
  item=$(js "b.items.flatMap((p)=>p.variants).find((v)=>v.variantId==='$beige').id" "$work/b")
  held=$(js "b.items.flatMap((p)=>p.variants).find((v)=>v.variantId==='$beige').onHand" "$work/b")
  rest POST "/inventory/adjust/$item" "{\"delta\":-$held,\"reason\":\"stock_count\"}" "$owner" "$demo" "$(new_key)"
  expect_status "count no beige cushion" 200
  rest GET "/orders/${IDS[short]}/stock" - "$owner" "$demo"
  expect_status "stock of the short order" 200
  assert_js "only the beige cushion is short" "b.lines.filter((l)=>l.isShort).map((l)=>l.variantId).join()==='$beige'" "$work/b"
}

largest_order() {
  local f="$out/api/largest-order.md" n k parts contents lines=() body total started quoted placed products
  products=$((LARGEST_PACKS * PRODUCTS_IN_A_PACK))
  for ((n = 0; n < LARGEST_PACKS; n++)); do
    reset_limits
    parts=() contents=()
    for ((k = 0; k < PRODUCTS_IN_A_PACK; k++)); do
      new_product "Synthetic part $n-$k" '' 100
      parts+=("{\"productId\":\"$PRODUCT_ID\",\"quantity\":1}")
      contents+=("$VARIANT_ID:1")
    done
    make_pack "[$(IFS=,; echo "${parts[*]}")]"
    pack=$VARIANT_ID
    lines+=("$(pack_line "${contents[@]}")")
  done
  reset_limits
  body=$(vars "{storeId:'$demo_store',orderClient:{name:'Large Buyer',phone:'+213555060199',wilayaCode:'16',communeOns:'1601',address:'1 Rue Didouche',deliveryType:'home'},orderItems:[$(IFS=,; echo "${lines[*]}")]}")
  started=$(date +%s%3N)
  rest POST /orders/quote "$body" "$owner" "$demo"
  quoted=$(($(date +%s%3N) - started))
  expect_status "quote of $products packed products" 200
  total=$(js 'b.total' "$work/b")
  body=$(B="$body" T="$total" node -e 'console.log(JSON.stringify({...JSON.parse(process.env.B),expectedTotal:Number(process.env.T)}))')
  started=$(date +%s%3N)
  rest POST /orders "$body" "$owner" "$demo" "$(new_key)"
  placed=$(($(date +%s%3N) - started))
  expect_status "order of $products packed products" 201
  rest GET "/orders/$(js 'b.id' "$work/b")/detail" - "$owner" "$demo"
  assert_js "every packed product is recorded" "b.items.flatMap((i)=>i.components).length===$products" "$work/b"
  LARGEST_PLACED_MS=$placed
  echo "LARGEST ORDER: $products packed products, quoted in $quoted ms, placed in $placed ms"
  begin "$f" "POST /orders with $products different packed products" "The most an order may hold (\`MAX_ORDER_PACKED_PRODUCTS\`), in $LARGEST_PACKS packs. Measured once on the runner, from the request to the answer; no limit is asserted. The bodies are left out for their size."
  emit_cli "$f" "The time it took" "POST /orders/quote, then POST /orders" "quoted in $quoted ms"$'\n'"placed in $placed ms (201, $products products recorded)"
}
