# shellcheck shell=bash
# The API part of scripts/evidence/P5.S1.sh, sourced after the sign-ins and the catalogue: two Private Courier accounts,
# every carriers endpoint, a 100-order dispatch with its time, a mixed batch, a double dispatch and the outbox row; then
# the orders the screens dispatch. Defines setup_people, carriers_api, dispatch_api, seed_screen_orders, plant_cancelled.
# shortcut: rest, emit_rest and expect_rest_code come from P4.S6-api.sh, which only defines functions when sourced.
# shellcheck source=P4.S6-api.sh
. scripts/evidence/P4.S6-api.sh

CLERK=orders@demo.example.test
EXPRESS='48HR 2 Express'
HUNDRED=100
UNKNOWN_ID=9007199254740881
DISPATCH_WAIT_SECONDS=300

sql_one() { psql_value "$1" | command tr -d '\r'; }

# --- people and orders ------------------------------------------------------------------------------------------------
member_id() { # member_id <session> <channel> <email> -> administratorId
  gql 'query ($input: TeamMembersInput) { teamMembers(input: $input) { items { administratorId email } } }' \
    "$(vars "{input:{search:'$3'}}")" "$1" "$2"
  expect_ok "member $3"
  js "b.data.teamMembers.items.find((m)=>m.email==='$3').administratorId" "$work/b"
}

# The courier is the seeded orders clerk, who is also given orders.view-all: the browser checks sign in as them.
setup_people() {
  courier=$(member_id "$owner" "$demo" "$CLERK")
  second_courier=$(member_id "$second_owner" "$second" owner@second.example.test)
  gql 'query { businessRoles { id name } }' '{}' "$owner" "$demo"; expect_ok roles
  local role
  role=$(js "b.data.businessRoles.find((r)=>r.name==='Demo orders clerk').id" "$work/b")
  gql 'mutation ($id: String!, $input: UpdateBusinessRoleInput!) { updateBusinessRole(id: $id, input: $input) { id } }' \
    "$(vars "{id:'$role',input:{grants:['orders.view','orders.view-all']}}")" "$owner" "$demo"
  expect_ok "clerk role"
}

# new_order <name> <confirm: yes|no> -> ORDER_ID, ORDER_NUMBER: a dashboard-created order of the demo store.
new_order() {
  local body total
  body=$(vars "{storeId:'$demo_store',orderClient:{name:'$1',phone:'+213555123456',wilayaCode:'16',communeOns:'1601',address:'1 Rue Didouche',deliveryType:'home'},orderItems:[{variantId:'$ar_variant',quantity:1}]}")
  rest POST /orders/quote "$body" "$owner" "$demo"; expect_status "quote for $1" 200
  total=$(js 'b.total' "$work/b")
  status=$(curl -sS -X POST -D "$work/h" -o "$work/b" --max-time 30 -H "$json" -H "Authorization: Bearer $owner" \
    -H "vendure-token: $demo" -H "Idempotency-Key: $(command cat /proc/sys/kernel/random/uuid)" \
    --data "$(B="$body" T="$total" node -e 'console.log(JSON.stringify({...JSON.parse(process.env.B),expectedTotal:Number(process.env.T)}))')" \
    -w '%{http_code}' "$api/orders") || status=000
  [[ "$status" =~ ^20 ]] || fail "create order $1: HTTP $status $(command head -c 800 "$work/b")"
  ORDER_ID=$(js 'b.id' "$work/b"); ORDER_NUMBER=$(js 'b.orderNumber' "$work/b")
  if [[ "$2" == yes ]]; then
    rest POST "/orders/confirm/$ORDER_ID" '{}' "$owner" "$demo"
    [[ "$status" =~ ^20 ]] || fail "confirm $1: HTTP $status $(command head -c 800 "$work/b")"
  fi
}

ids_json() { node -e 'console.log(JSON.stringify(process.argv.slice(1)))' "$@"; }
dispatch_body() { # dispatch_body <account-id|-> <order-id...>
  local account=$1
  shift
  A="$account" I="$(ids_json "$@")" node -e 'console.log(JSON.stringify({ids:JSON.parse(process.env.I),...(process.env.A==="-"?{}:{agentId:process.env.A})}))'
}

wait_batch() { # wait_batch <batch-id>: until the worker has answered every order of the batch
  local deadline=$((SECONDS + DISPATCH_WAIT_SECONDS))
  while :; do
    rest GET "/orders/dispatch/$1" - "$owner" "$demo"
    [[ "$status" == 200 && "$(js 'b.pending.length===0' "$work/b")" == true ]] && return 0
    ((SECONDS < deadline)) || fail "batch $1 did not settle: $(command head -c 800 "$work/b")"
    sleep 2
  done
}

connect_body() { # connect_body <name> <member-id> [write-note]
  vars "{system:'private-courier',name:'$1',autoValidate:false,writeOpeningNote:${3:-false},openingAllowed:true,fields:{member:'$2'}}"
}

# --- accounts ----------------------------------------------------------------------------------------------------------
catalogue_api() {
  local f="$out/api/carriers-catalogue.md"
  begin "$f" "GET /delivery/carriers/catalogue" "Every carrier family and system with its connect form. Only Private Courier has an adapter; the others are \`coming_soon\`. Needs \`delivery.carriers.view\`."
  rest GET /delivery/carriers/catalogue - "$owner" "$demo"; expect_status catalogue 200
  assert_js catalogue 'b.families.length===10&&b.families.flatMap((x)=>x.systems).filter((s)=>s.status==="available").map((s)=>s.key).join()==="private-courier"' "$work/b"
  emit_rest "$f" "The catalogue: 10 families" GET /delivery/carriers/catalogue -
}

connect_api() {
  local f="$out/api/carriers-connect.md" body
  begin "$f" "POST /delivery/carriers" "Connects an account. A Private Courier needs an active team member of the business. Two accounts of one system coexist, told apart by name. Needs \`delivery.carriers.connect\` on every store. No answer holds a credential's value (this system has none)."
  body=$(connect_body 'Centre courier' "$courier" true)
  rest POST /delivery/carriers "$body" "$owner" "$demo"; expect_status "connect centre" 201
  centre=$(js 'b.id' "$work/b"); remember_id ACCOUNT_CENTRE "$centre"
  assert_js "connect centre" 'b.status==="active"&&b.name==="Centre courier"&&b.assignee!==null' "$work/b"
  emit_rest "$f" "Connect a courier: 201, Active, with its assigned employee" POST /delivery/carriers "$body"
  body=$(connect_body "$EXPRESS" "$courier")
  rest POST /delivery/carriers "$body" "$owner" "$demo"; expect_status "connect express" 201
  express=$(js 'b.id' "$work/b"); remember_id ACCOUNT_EXPRESS "$express"
  emit_rest "$f" "A second account of the same system, named $EXPRESS" POST /delivery/carriers "$body"
  body=$(connect_body 'Spare courier' "$courier")
  rest POST /delivery/carriers "$body" "$owner" "$demo"; expect_status "connect spare" 201
  spare=$(js 'b.id' "$work/b"); remember_id ACCOUNT_SPARE "$spare"
  emit_rest "$f" "A third, deleted again in carriers-delete.md" POST /delivery/carriers "$body"
  body=$(connect_body 'Nobody' 999999999)
  rest POST /delivery/carriers "$body" "$owner" "$demo"; expect_rest_code "unknown member" 422 carriers.assignee-not-eligible
  emit_rest "$f" "A member who is not on the team: 422" POST /delivery/carriers "$body"
  body=$(connect_body 'Their courier' "$second_courier")
  rest POST /delivery/carriers "$body" "$owner" "$demo"; expect_rest_code "foreign member" 422 carriers.assignee-not-eligible
  emit_rest "$f" "Another business's member answers the same: 422, nothing written" POST /delivery/carriers "$body"
  rest POST /delivery/carriers "$(connect_body 'Second business courier' "$second_courier")" "$second_owner" "$second"
  expect_status "connect second business" 201
  theirs=$(js 'b.id' "$work/b"); remember_id ACCOUNT_SECOND "$theirs"
}

read_api() {
  local f="$out/api/carriers-list.md"
  begin "$f" "GET /delivery/carriers" "The business's accounts, oldest first."
  rest GET /delivery/carriers - "$owner" "$demo"; expect_status list 200
  assert_js list "b.length===3&&b.every((a)=>a.id!=='$theirs')" "$work/b"
  emit_rest "$f" "Three accounts, none of the other business's" GET /delivery/carriers -
  f="$out/api/carriers-read.md"
  begin "$f" "GET /delivery/carriers/:id" "One account; another business's id answers like an unknown one."
  rest GET "/delivery/carriers/$centre" - "$owner" "$demo"; expect_status read 200
  emit_rest "$f" "One account" GET "/delivery/carriers/$centre" -
  rest GET "/delivery/carriers/$theirs" - "$owner" "$demo"; expect_rest_code "foreign read" 404 carriers.account-not-found
  emit_rest "$f" "Another business's account: 404" GET "/delivery/carriers/$theirs" -
}

edit_api() {
  local f="$out/api/carriers-edit.md" body='{"openingAllowed":true,"writeOpeningNote":true}'
  begin "$f" "PATCH /delivery/carriers/:id" "An omitted field keeps its stored value. Needs \`delivery.carriers.edit\` on every store."
  rest PATCH "/delivery/carriers/$express" "$body" "$owner" "$demo"; expect_status edit 200
  emit_rest "$f" "Turn the opening note on" PATCH "/delivery/carriers/$express" "$body"
  rest PATCH "/delivery/carriers/$theirs" '{"name":"Taken over"}' "$owner" "$demo"; expect_rest_code "foreign edit" 404 carriers.account-not-found
  emit_rest "$f" "Another business's account: 404, unchanged" PATCH "/delivery/carriers/$theirs" '{"name":"Taken over"}'
  f="$out/api/carriers-refund-rates.md"
  begin "$f" "PUT /delivery/carriers/:id/refund-rates" "What the carrier bills for a returned parcel, whole DZD; null means the business default."
  body='{"home":350,"desk":250}'
  rest PUT "/delivery/carriers/$centre/refund-rates" "$body" "$owner" "$demo"; expect_status rates 200
  assert_js rates 'b.refundRates.home===350&&b.refundRates.desk===250' "$work/b"
  emit_rest "$f" "Set both" PUT "/delivery/carriers/$centre/refund-rates" "$body"
  rest PUT "/delivery/carriers/$theirs/refund-rates" "$body" "$owner" "$demo"; expect_rest_code "foreign rates" 404 carriers.account-not-found
  emit_rest "$f" "Another business's account: 404" PUT "/delivery/carriers/$theirs/refund-rates" "$body"
  f="$out/api/carriers-delete.md"
  begin "$f" "DELETE /delivery/carriers/:id" "Removes the account and its credentials; 409 while orders are being dispatched with it."
  rest DELETE "/delivery/carriers/$spare" - "$owner" "$demo"; expect_status delete 204
  emit_rest "$f" "Delete the spare account: 204" DELETE "/delivery/carriers/$spare" -
  rest DELETE "/delivery/carriers/$theirs" - "$owner" "$demo"; expect_rest_code "foreign delete" 404 carriers.account-not-found
  emit_rest "$f" "Another business's account: 404" DELETE "/delivery/carriers/$theirs" -
}

carriers_api() {
  catalogue_api
  connect_api
  read_api
  edit_api
}

# --- dispatch ----------------------------------------------------------------------------------------------------------
order_carrier_api() {
  local f="$out/api/order-carrier.md" q body
  begin "$f" "PATCH /orders/:id/carrier" "The carrier one Confirmed order will be dispatched with (\`orders.dispatch\`). The store's default carrier is applied to new orders."
  q='mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { id defaultCarrierId } }'
  gql "$q" "$(vars "{id:'$demo_store',input:{defaultCarrierId:'$express'}}")" "$owner" "$demo"; expect_ok "default carrier"
  emit_gql "$f" "Set the store's default carrier (Admin GraphQL updateStore)" CHANNEL_DEMO
  new_order 'Nour Belaid' yes
  local stored
  stored=$(sql_one "SELECT \"carrierAccountId\" FROM cod_order WHERE id = $ORDER_ID")
  [[ "$stored" == "$express" ]] || fail "the default carrier was not applied to a new order: '$stored'"
  emit_cli "$f" "A new order carries the store's default" 'select "carrierAccountId" from cod_order where id = <the new order>' "$express"
  body="{\"agentId\":\"$centre\"}"
  rest PATCH "/orders/$ORDER_ID/carrier" "$body" "$owner" "$demo"; expect_status "set carrier" 204
  emit_rest "$f" "Change it while the order is Confirmed: 204" PATCH "/orders/$ORDER_ID/carrier" "$body"
  rest PATCH "/orders/$ORDER_ID/carrier" "{\"agentId\":\"$theirs\"}" "$owner" "$demo"; expect_rest_code "foreign agent" 404 carriers.account-not-found
  emit_rest "$f" "Another business's account: 404" PATCH "/orders/$ORDER_ID/carrier" "{\"agentId\":\"$theirs\"}"
  rest PATCH "/orders/$ORDER_ID/carrier" "$body" "$second_owner" "$second"; expect_rest_code "foreign order" 404 carriers.order-not-found
  emit_rest "$f" "The other business's owner on this order: 404" PATCH "/orders/$ORDER_ID/carrier" "$body"
  new_order 'Pending Buyer' no
  rest PATCH "/orders/$ORDER_ID/carrier" "$body" "$owner" "$demo"; expect_rest_code "pending order" 409 carriers.order-not-confirmed
  emit_rest "$f" "An order that is not Confirmed: 409" PATCH "/orders/$ORDER_ID/carrier" "$body"
  gql "$q" "$(vars "{id:'$demo_store',input:{defaultCarrierId:null}}")" "$owner" "$demo"; expect_ok "clear default carrier"
  emit_gql "$f" "Clear the default" CHANNEL_DEMO
}

hundred_api() {
  local f="$out/api/dispatch-100.md" i body seconds batch ids=() count
  for ((i = 1; i <= HUNDRED; i++)); do
    new_order "Bulk buyer $i" yes
    ids+=("$ORDER_ID")
    ((i % 25 != 0)) || reset_limits
  done
  begin "$f" "POST /orders/dispatch with $HUNDRED orders" "The request writes the parcels and queues one job each, then answers; it must answer within 1 s."
  body=$(dispatch_body "$centre" "${ids[@]}")
  seconds=$(curl -sS -X POST -D "$work/h" -o "$work/b" --max-time 30 -H "$json" -H "Authorization: Bearer $owner" \
    -H "vendure-token: $demo" --data "$body" -w '%{time_total}' "$api/orders/dispatch")
  command grep -q '^HTTP/1.1 202' "$work/h" || fail "the 100-order dispatch: $(command head -c 800 "$work/b")"
  [[ "$(T="$seconds" node -e 'console.log(Number(process.env.T)<1)')" == true ]] || fail "the 100-order dispatch took ${seconds}s"
  batch=$(js 'b.dispatchBatchId' "$work/b")
  LAST_SESSION=$owner LAST_CHANNEL=$demo
  emit_rest "$f" "$HUNDRED confirmed orders: 202 in ${seconds} s (curl time_total)" POST /orders/dispatch "$body"
  wait_batch "$batch"
  assert_js "100 dispatched" "b.dispatchedOrders.length===$HUNDRED" "$work/b"
  emit_rest "$f" "The batch once the worker is done: all $HUNDRED dispatched" GET "/orders/dispatch/$batch" -
  count=$(sql_one "SELECT count(*) FROM outbox_event WHERE topic = 'order.dispatched' AND (payload->>'codOrderId')::bigint = ANY('{$(IFS=,; echo "${ids[*]}")}'::bigint[])")
  [[ "$count" == "$HUNDRED" ]] || fail "$count order.dispatched rows for $HUNDRED orders"
  emit_cli "$f" "One order.dispatched row per order" "select count(*) from outbox_event where topic = 'order.dispatched' and the order is one of the $HUNDRED" "$count"
}

# plant <order-id> <column = value>: a fact no endpoint can produce.
plant() { [[ "$(sql_one "UPDATE cod_order SET $2 WHERE id = $1")" == 'UPDATE 1' ]] || fail "plant $2 on order $1"; }

mixed_api() {
  local f="$out/api/dispatch.md" good pending phone province town bare foreign batch body answer
  local fp="$out/api/dispatch-preflight.md"
  new_order 'Amina Benali' yes; good=$ORDER_ID
  new_order 'Lila Cherif' no; pending=$ORDER_ID
  new_order 'Karim Messaoudi' yes; phone=$ORDER_ID; plant "$phone" "\"phoneE164\" = '+213000'"
  new_order 'Samia Kaci' yes; province=$ORDER_ID; plant "$province" "\"wilayaCode\" = '99'"
  new_order 'Omar Brahimi' yes; town=$ORDER_ID; plant "$town" "\"communeOns\" = 9999"
  new_order 'Nadia Saidi' yes; bare=$ORDER_ID
  for answer in "$good" "$pending" "$phone" "$province" "$town"; do
    rest PATCH "/orders/$answer/carrier" "{\"agentId\":\"$centre\"}" "$owner" "$demo"
  done
  local all=("$good" "$pending" "$phone" "$province" "$town" "$bare" "$UNKNOWN_ID")
  begin "$fp" "POST /orders/dispatch/preflight" "The orders a dispatch would refuse now, and why. It writes nothing and asks no carrier. A wrong phone, an unknown wilaya and an unknown commune are planted by SQL."
  body=$(dispatch_body - "${all[@]}")
  rest POST /orders/dispatch/preflight "$body" "$owner" "$demo"; expect_status preflight 200
  assert_js preflight 'b.preflightFailures.map((x)=>x.reason).sort().join()==="noCarrier,notConfirmed,notFound,provinceUnavailable,townUnavailable,wrongPhone"' "$work/b"
  emit_rest "$fp" "One order per reason: notConfirmed, wrongPhone, provinceUnavailable, townUnavailable, noCarrier, notFound" POST /orders/dispatch/preflight "$body"
  [[ "$(sql_one "UPDATE carrier_account SET status = 'auth_failed' WHERE id = $express")" == 'UPDATE 1' ]] || fail "plant auth_failed"
  body=$(dispatch_body "$express" "$good")
  rest POST /orders/dispatch/preflight "$body" "$owner" "$demo"
  assert_js "auth failed" 'b.preflightFailures[0].reason==="carrierAuthFailed"' "$work/b"
  emit_rest "$fp" "An account whose sign-in the carrier refused (planted by SQL): carrierAuthFailed" POST /orders/dispatch/preflight "$body"
  [[ "$(sql_one "UPDATE carrier_account SET status = 'active', system = 'yalidine' WHERE id = $express")" == 'UPDATE 1' ]] || fail "plant system"
  rest POST /orders/dispatch/preflight "$body" "$owner" "$demo"
  assert_js "no adapter" 'b.preflightFailures[0].reason==="carrierUnavailable"' "$work/b"
  emit_rest "$fp" "An account of a system with no adapter (planted by SQL): carrierUnavailable" POST /orders/dispatch/preflight "$body"
  [[ "$(sql_one "UPDATE carrier_account SET system = 'private-courier' WHERE id = $express")" == 'UPDATE 1' ]] || fail "restore system"
  rest POST /orders/dispatch/preflight "$(dispatch_body "$theirs" "$good")" "$owner" "$demo"; expect_rest_code "foreign agent" 404 carriers.account-not-found
  emit_rest "$fp" "Another business's agentId: 404" POST /orders/dispatch/preflight "$(dispatch_body "$theirs" "$good")"

  begin "$f" "POST /orders/dispatch" "Writes a parcel for each order that can go and answers with the batch; refused orders come back with their reason. Without \`agentId\` each order goes with its own carrier."
  body=$(dispatch_body - "${all[@]}")
  rest POST /orders/dispatch "$body" "$owner" "$demo"; expect_status mixed 202
  batch=$(js 'b.dispatchBatchId' "$work/b")
  assert_js mixed 'b.preflightFailures.length===6' "$work/b"
  emit_rest "$f" "A mixed batch: one order goes, six are refused" POST /orders/dispatch "$body"
  wait_batch "$batch"
  assert_js "mixed result" "b.dispatchedOrders.join()==='$good'&&b.nonDispatchedOrders.length===5&&b.wrongPhone.join()==='$phone'&&b.provinceUnavailable.join()==='$province'&&b.townUnavailable.join()==='$town'" "$work/b"
  local fb="$out/api/dispatch-batch.md"
  begin "$fb" "GET /orders/dispatch/:batchId" "The results of a batch, for the member who made it; \`pending\` empties as the carriers answer."
  emit_rest "$fb" "The mixed batch: five refused orders (the unknown id of the POST is left out: a poll lists only orders in reach)" GET "/orders/dispatch/$batch" -
  rest GET "/orders/dispatch/$batch" - "$second_owner" "$second"; expect_rest_code "foreign batch" 404 carriers.batch-not-found
  emit_rest "$fb" "The other business's owner on this batch: 404" GET "/orders/dispatch/$batch" -

  rest POST /orders/dispatch "$(dispatch_body "$centre" "$good")" "$owner" "$demo"; expect_status double 202
  local again
  again=$(js 'b.dispatchBatchId' "$work/b")
  assert_js double 'b.preflightFailures.length===0' "$work/b"
  emit_rest "$f" "The dispatched order sent again: accepted, nothing new" POST /orders/dispatch "$(dispatch_body "$centre" "$good")"
  wait_batch "$again"
  assert_js "double result" "b.dispatchedOrders.join()==='$good'" "$work/b"
  emit_rest "$f" "The second batch lists the same order as dispatched" GET "/orders/dispatch/$again" -
  local parcels rows row
  parcels=$(sql_one "SELECT count(*) FROM parcel WHERE \"codOrderId\" = $good")
  rows=$(sql_one "SELECT count(*) FROM outbox_event WHERE topic = 'order.dispatched' AND payload->>'codOrderId' = '$good'")
  [[ "$parcels" == 1 && "$rows" == 1 ]] || fail "double dispatch: $parcels parcels, $rows outbox rows"
  emit_cli "$f" "After both: one parcel, one order.dispatched" "counts of parcel and of order.dispatched rows for the order" "parcels: $parcels, order.dispatched: $rows"
  row=$(sql_one "SELECT topic || ' ' || payload::text FROM outbox_event WHERE topic = 'order.dispatched' AND payload->>'codOrderId' = '$good'")
  local id
  for id in $(command grep -oE '[0-9]{16,19}' <<<"$row" | LC_ALL=C sort -u); do
    [[ -n "${PLACEHOLDERS[$id]:-}" ]] || PLACEHOLDERS[$id]="ID_${id: -4}"
  done
  emit_cli "$f" "The outbox row, read from the database once" "select topic, payload from outbox_event where topic = 'order.dispatched' for the order" "$row"
  body=$(dispatch_body "$centre" "$pending")
  rest POST /orders/dispatch "$body" "$owner" "$demo"; expect_status "pending dispatch" 202
  assert_js "pending dispatch" 'b.preflightFailures[0].reason==="notConfirmed"' "$work/b"
  emit_rest "$f" "A non-confirmed order is refused: notConfirmed" POST /orders/dispatch "$body"
  rest POST /orders/dispatch "$(dispatch_body "$theirs" "$good")" "$owner" "$demo"; expect_rest_code "foreign dispatch" 404 carriers.account-not-found
  emit_rest "$f" "Another business's agentId: 404, nothing written" POST /orders/dispatch "$(dispatch_body "$theirs" "$good")"

  local fd="$out/api/dispatch-orders.md"
  begin "$fd" "POST /orders/dispatch/orders" "What the dispatch dialog shows of the orders asked about: number, buyer name, lines and chosen account; no phone and no address. An order out of reach or unknown has no entry. It writes nothing."
  body="{\"ids\":$(ids_json "$good" "$pending" "$UNKNOWN_ID")}"
  rest POST /orders/dispatch/orders "$body" "$owner" "$demo"; expect_status "dialog orders" 200
  assert_js "dialog orders" 'b.length===2&&b.every((o)=>Object.keys(o).sort().join()==="carrierAccountId,customerName,id,items,orderNumber")' "$work/b"
  emit_rest "$fd" "Two orders and an unknown id: two entries" POST /orders/dispatch/orders "$body"
  rest POST /orders/dispatch/orders "$body" "$second_owner" "$second"; expect_status "foreign dialog orders" 200
  assert_js "foreign dialog orders" 'b.length===0' "$work/b"
  emit_rest "$fd" "The other business's owner asks for the same ids: nothing" POST /orders/dispatch/orders "$body"
  local fo="$out/api/order-parcel.md" fa="$out/api/dispatch-agents.md"
  begin "$fo" "GET /orders/:id/parcel" "The order's newest parcel, or null. A Private Courier's tracking number is the order number."
  rest GET "/orders/$good/parcel" - "$owner" "$demo"; expect_status parcel 200
  assert_js parcel 'b.parcel.state==="dispatched"&&b.parcel.dispatchedAt!==null&&/^#?\d+$/.test(b.parcel.trackingNumber)' "$work/b"
  emit_rest "$fo" "A dispatched order" GET "/orders/$good/parcel" -
  rest GET "/orders/$pending/parcel" - "$owner" "$demo"; expect_status "no parcel" 200
  emit_rest "$fo" "An order never dispatched" GET "/orders/$pending/parcel" -
  rest GET "/orders/$good/parcel" - "$second_owner" "$second"; expect_rest_code "foreign parcel" 404 carriers.order-not-found
  emit_rest "$fo" "The other business's owner: 404" GET "/orders/$good/parcel" -
  begin "$fa" "GET /orders/dispatch/agents" "The accounts a dispatch can name: id, name and system only, for a member with \`orders.dispatch\`."
  rest GET /orders/dispatch/agents - "$owner" "$demo"; expect_status agents 200
  assert_js agents "b.length===2&&b.every((a)=>Object.keys(a).sort().join()==='id,name,system')" "$work/b"
  emit_rest "$fa" "The two accounts" GET /orders/dispatch/agents -
}

dispatch_api() {
  order_carrier_api
  reset_limits
  hundred_api
  reset_limits
  mixed_api
}

# --- the screens' orders ------------------------------------------------------------------------------------------------
# seed_screen_orders <language-viewport>, newest so the orders list shows them first: `own` (Confirmed, with its own
# carrier), `other` (Confirmed, none), `pending`, `badPhone`; added to $work/facts.json.
SCREEN_FACTS=""
seed_screen_orders() {
  local entry="" names key name confirm
  reset_limits
  for names in 'own|أمينة بن علي|yes' 'other|Karim Messaoudi|yes' 'pending|ليلى شريف|no' 'badPhone|Omar Brahimi|yes'; do
    IFS='|' read -r key name confirm <<<"$names"
    new_order "$name" "$confirm"
    [[ "$key" != own ]] || { rest PATCH "/orders/$ORDER_ID/carrier" "{\"agentId\":\"$express\"}" "$owner" "$demo"; expect_status "own carrier" 204; }
    [[ "$key" != badPhone ]] || plant "$ORDER_ID" "\"phoneE164\" = '+213000'"
    entry+="\"$key\":{\"id\":\"$ORDER_ID\",\"number\":\"$ORDER_NUMBER\"},"
  done
  SCREEN_FACTS+="\"$1\":{${entry%,}},"
  printf '{"channelToken":"%s","express":"%s","otherStore":"%s","orders":{%s}}' "$demo" "$EXPRESS" "$second_store" "${SCREEN_FACTS%,}" >"$work/facts.json"
  reset_limits
}

# One dispatched order of each run is cancelled behind the parcel's back: no endpoint cancels a shipped order.
plant_cancelled() {
  local id
  for id in $(js 'Object.values(b.orders).map((o)=>o.other.id).join(" ")' "$work/facts.json"); do
    plant "$id" "status = 'Cancelled'"
  done
}
