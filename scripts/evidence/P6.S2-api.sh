# shellcheck shell=bash

BAG='Synthetic linen bag'
TOTE='Synthetic canvas tote'
DEPOT_NAME='Oran depot'
SHOP_NAME='محل باب الوادي'
HUB_NAME='Old transit hub'
LOCATION_KEYS='inventory.locations.view inventory.locations.manage inventory.stock.transfer'
INVENTORY_KEYS="$INVENTORY_KEYS $LOCATION_KEYS"
SETTLE_SECONDS=240

location_body() {
  vars "{name:'$1',kind:'$2',wilayaCode:'$3',address:'1 Rue Didouche',shipsFromHere:true}"
}

add_location() {
  local f="$out/api/location-create.md"
  step "$f" "Add $1" POST /inventory/locations "$(location_body "$1" "$2" "$3")" 201 'typeof b.id==="string"' "$(new_key)"
  expect_status "add $1" 201
  LOCATION_ID=$(js 'b.id' "$work/b")
}

transfer_body() { vars "{variantId:'$1',fromLocationId:'$2',toLocationId:'$3',quantity:$4}"; }

transfer() {
  step "$out/api/transfer.md" "$1" POST /inventory/transfers "$(transfer_body "$2" "$3" "$4" "$5")" 204 '' "$(new_key)"
}

location_refusals() {
  local file=$1 method=$2 path=$3 body=$4 other=$5
  as_member inventory.stock.view
  step "$file" "A member without the key: 403" "$method" "$path" "$body" 403 '' "$(new_key)"
  as_other_business
  step "$file" "Another business: $other" "$method" "$path" "$body" "$other" '' "$(new_key)"
  as_owner
}

begin_transcripts() {
  local a="$out/api"
  begin "$a/locations-list.md" "GET /inventory/locations" "The store's locations. Needs \`inventory.locations.view\`."
  begin "$a/location-create.md" "POST /inventory/locations" "Adds a location. Needs \`inventory.locations.manage\`."
  begin "$a/location-update.md" "PATCH /inventory/locations/:id" "Changes a location. Needs \`inventory.locations.manage\`."
  begin "$a/location-default.md" "POST /inventory/locations/:id/default" "Makes a location the one orders leave from. Needs \`inventory.locations.manage\`."
  begin "$a/location-close.md" "POST /inventory/locations/:id/close" "Closes an empty location. Needs \`inventory.locations.manage\`."
  begin "$a/location-reopen.md" "POST /inventory/locations/:id/reopen" "Reopens a closed location. Needs \`inventory.locations.manage\`."
  begin "$a/transfer.md" "POST /inventory/transfers" "Moves units between two locations. Needs \`inventory.stock.transfer\` and \`inventory.locations.view\`."
  begin "$a/consolidate.md" "POST /inventory/locations/consolidate" "Brings all stock into one location, a step at a time. Needs \`inventory.stock.transfer\` and \`inventory.locations.view\`."
}

seed_locations() {
  as_owner
  reset_limits
  sold_product "$owner" "$demo" "$BAG" Color '["Red","Blue"]'
  read -r red blue <<<"$VARIANT_IDS"
  sold_stop_orders "$owner" "$demo" "$PRODUCT_ID"
  sold_count "$owner" "$demo" "$red:20" "$blue:10"
  step "$out/api/locations-list.md" "A store starts with one location" GET /inventory/locations - 200 'b.locations.length===1'
  main=$(js 'b.locations[0].id' "$work/b") MAIN_NAME=$(js 'b.locations[0].name' "$work/b")
  add_location "$DEPOT_NAME" warehouse 31; depot=$LOCATION_ID
  add_location "$SHOP_NAME" shop 16; shop=$LOCATION_ID
  add_location "$HUB_NAME" carrier_hub 09; hub=$LOCATION_ID
  as_member inventory.stock.view
  step "$out/api/location-create.md" "A member without the key: 403" POST /inventory/locations \
    "$(location_body 'Refused' shop 16)" 403 '' "$(new_key)"
  as_owner
  step "$out/api/location-update.md" "A new address" PATCH "/inventory/locations/$hub" '{"address":"3 Cite des Pins"}' 204
  location_refusals "$out/api/location-update.md" PATCH "/inventory/locations/$hub" '{"address":"x"}' 404
  transfer "Eight red bags to the depot" "$red" "$main" "$depot" 8
  transfer "Two red bags to the old hub" "$red" "$main" "$hub" 2
  transfer "Three blue bags to the shop" "$blue" "$main" "$shop" 3
  location_refusals "$out/api/transfer.md" POST /inventory/transfers "$(transfer_body "$red" "$main" "$depot" 1)" 404
  step "$out/api/locations-list.md" "Four locations" GET /inventory/locations - 200 'b.locations.length===4'
  location_refusals "$out/api/locations-list.md" GET /inventory/locations - 200
}

send_from() {
  local key=$1 origin=$2 body
  body=$(vars "{ids:['${IDS[$key]}'],agentId:'$account',locationId:'$origin'}")
  step "$out/api/dispatch.md" "Send the $key order from a chosen location" POST /orders/dispatch "$body" 202 \
    'b.preflightFailures.length===0'
  expect_status "send the $key order" 202
  wait_batch "$(js 'b.dispatchBatchId' "$work/b")"
}

wait_for_answer() {
  local label=$1 path=$2 check=$3 deadline=$((SECONDS + SETTLE_SECONDS))
  until rest GET "$path" - "$owner" "$demo" && [[ "$status" == 200 && "$(js "$check" "$work/b")" == true ]]; do
    ((SECONDS < deadline)) || fail "$label: $(command head -c 600 "$work/b")"
    sleep 3
  done
}

return_of() {
  local number
  number=$(node -p 'encodeURIComponent(process.argv[1])' "${NUMBERS[$1]}")
  wait_for_answer "the return of $1" "/orders/returns?q=$number" 'b.items.length===1'
  js 'b.items[0].id' "$work/b"
}

seed_parcels_from_places() {
  local key
  rest POST /delivery/carriers "$(connect_body 'Places courier' "$courier")" "$owner" "$demo"
  expect_status "connect the courier" 201
  account=$(js 'b.id' "$work/b")
  ar_variant=$red
  parcel_order hub 'Nour Belaid' '1 Rue Didouche Mourad'
  parcel_order waiting 'Samia Kaci' '3 Cite des Pins'
  parcel_order short 'Karim Messaoudi' '14 Boulevard Zirout Youcef'
  begin "$out/api/dispatch.md" "POST /orders/dispatch, with a location" "\`locationId\` is the location the parcel leaves from; without it, the default. A location that lacks the units refuses the order."
  send_from hub "$hub"
  send_from waiting "$depot"
  transfer "The last red bag leaves the old hub" "$red" "$hub" "$main" 1
  step "$out/api/location-close.md" "Close the empty hub" POST "/inventory/locations/$hub/close" '{}' 204
  location_refusals "$out/api/location-close.md" POST "/inventory/locations/$depot/close" '{}' 404
  step "$out/api/location-close.md" "A location that holds stock stays open: 409" POST "/inventory/locations/$depot/close" '{}' 409 \
    'b.code==="inventory.location-holds-stock"'
  for key in hub waiting; do
    rest POST "/orders/return/${IDS[$key]}" - "$owner" "$demo"
    expect_status "the $key parcel came back" 201
  done
  hub_return=$(return_of hub)
  waiting_return=$(return_of waiting)
  begin "$out/api/return-process.md" "POST /orders/returns/process/:id" "\`locationId\` says where the good units go; without it, where the parcel left from. A closed one gives way to the default."
  step "$out/api/return-process.md" "The hub closed since: the unit goes to the default location" POST \
    "/orders/returns/process/$hub_return" "{\"products\":[{\"variantId\":\"$red\",\"totalQuantity\":1,\"damageQuantity\":0}]}" 200
  wait_for_answer "the movement of the closed location" "/inventory/history?variantId=$red" \
    'b.items.some((i)=>i.location&&i.location.closed)'
  step "$out/api/location-reopen.md" "Reopen the hub" POST "/inventory/locations/$hub/reopen" '{}' 204
  location_refusals "$out/api/location-reopen.md" POST "/inventory/locations/$hub/reopen" '{}' 404
  step "$out/api/location-close.md" "Close it again" POST "/inventory/locations/$hub/close" '{}' 204
}

short_default() {
  step "$out/api/location-default.md" "The shop, which holds no red bag, becomes the default" POST \
    "/inventory/locations/$shop/default" '{}' 204
  location_refusals "$out/api/location-default.md" POST "/inventory/locations/$shop/default" '{}' 404
  step "$out/api/dispatch.md" "Before: the default location lacks the unit" POST /orders/dispatch/preflight \
    "$(dispatch_body "$account" "${IDS[short]}")" 200 'b.preflightFailures[0].reason==="locationShort"'
}

send_short_from_main() { send_from short "$main"; }

writes_at_location_api() {
  local f="$out/api/add-adjust-location.md" batch adjust item
  begin "$f" "POST /inventory/batch and /inventory/adjust/:id, with a location" "\`locationId\` is where the units are; without it, the default. Naming one also needs \`inventory.locations.view\`."
  rest GET "/inventory?q=Synthetic%20linen" - "$owner" "$demo"
  expect_status "read the bag" 200
  item=$(js "b.items[0].variants.find((v)=>v.variantId==='$red').id" "$work/b")
  batch="{\"inventories\":[{\"variantId\":\"$red\",\"quantity\":2}],\"locationId\":\"$depot\"}"
  adjust="{\"delta\":-1,\"reason\":\"damaged\",\"locationId\":\"$depot\"}"
  step "$f" "Two received at the depot" POST /inventory/batch "$batch" 200 'b.items.length===1' "$(new_key)"
  step "$f" "One damaged at the depot" POST "/inventory/adjust/$item" "$adjust" 200 'typeof b.onHand==="number"' "$(new_key)"
  as_member inventory.stock.view inventory.stock.add inventory.stock.adjust
  step "$f" "Naming a location without inventory.locations.view: 403" POST /inventory/batch "$batch" 403 '' "$(new_key)"
  step "$f" "The same for an adjustment: 403" POST "/inventory/adjust/$item" "$adjust" 403 '' "$(new_key)"
  as_other_business
  step "$f" "Another business: 404" POST "/inventory/adjust/$item" "$adjust" 404 '' "$(new_key)"
  as_owner
}

reads_api() {
  local f="$out/api/stock-list.md"
  begin "$f" "GET /inventory" "A size says its units at each location (\`places\`) to a member with \`inventory.locations.view\`, once the store has two open ones."
  step "$f" "With the locations" GET "/inventory?q=Synthetic%20linen" - 200 'JSON.stringify(b).includes("places")'
  as_member inventory.stock.view
  step "$f" "Without inventory.locations.view: no places" GET "/inventory?q=Synthetic%20linen" - 200 \
    '!JSON.stringify(b).includes("places")'
  as_other_business
  step "$f" "Another business sees none of it" GET "/inventory?q=Synthetic%20linen" - 200 '!JSON.stringify(b).includes("linen")'
  as_owner
  f="$out/api/history.md"
  begin "$f" "GET /inventory/history?locationId=" "The movements at one location, with both ends of a transfer and the closed location a unit was meant for."
  step "$f" "At the depot" GET "/inventory/history?locationId=$depot" - 200 'b.items.length>0'
  step "$f" "The redirected unit names the closed location" GET "/inventory/history?variantId=$red" - 200 \
    'b.items.some((i)=>i.location&&i.location.closed)'
  as_other_business
  step "$f" "Another business names the location: nothing" GET "/inventory/history?locationId=$depot" - 200 'b.items.length===0'
  as_owner
}

sheet_api() {
  reset_limits
  begin "$out/api/export.md" "GET /inventory/export" "With two open locations the file has a \`location\` column, one row per size and location."
  step "$out/api/export.md" "As CSV" GET '/inventory/export?format=csv' - 200
  command grep -q 'location' "$work/b" || MISMATCHES+=("the export has no location column")
  begin "$out/api/import-upload.md" "POST /inventory/imports" "Where to PUT a stock sheet."
  begin "$out/api/import-preview.md" "POST /inventory/imports/:id/preview" "What a sheet with a \`location\` column would change. Writes nothing."
  SHEET_HEADER='variant_id,location,quantity' SHEET_TITLE='A sheet with a location column'
  send_sheet "$blue,$DEPOT_NAME,5" "$red,Nowhere,4"
  preview_sheet "One change, one location not found" \
    'b.changes.length===1&&b.problems[0].problem==="location-not-found"'
}

consolidate_api() {
  local f="$out/api/consolidate.md" item first other
  ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
  sold_product "$second_owner" "$second" "$TOTE"
  item=${VARIANT_IDS%% *}
  sold_count "$second_owner" "$second" "$item:6"
  step "$out/api/locations-list.md" "Another business sees only its own location" GET /inventory/locations - 200 \
    'b.locations.length===1'
  first=$(js 'b.locations[0].id' "$work/b")
  rest POST /inventory/locations "$(location_body 'Second depot' warehouse 16)" "$second_owner" "$second" "$(new_key)"
  expect_status "second business depot" 201
  other=$(js 'b.id' "$work/b")
  rest POST /inventory/transfers "$(transfer_body "$item" "$first" "$other" 4)" "$second_owner" "$second" "$(new_key)"
  expect_status "second business transfer" 204
  step "$f" "Everything back into the first location" POST /inventory/locations/consolidate "{\"toLocationId\":\"$first\"}" 200 'b.left===0'
  step "$f" "Another business's location: 404" POST /inventory/locations/consolidate "{\"toLocationId\":\"$depot\"}" 404
  as_member inventory.stock.view inventory.locations.view
  step "$f" "Without inventory.stock.transfer: 403" POST /inventory/locations/consolidate "{\"toLocationId\":\"$depot\"}" 403
  as_owner
}

one_location_store() {
  sold_product "$owner" "$en" "$TOTE"
  sold_count "$owner" "$en" "${VARIANT_IDS%% *}:4"
}
