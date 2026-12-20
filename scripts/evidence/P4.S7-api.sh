# shellcheck shell=bash
# The API part of scripts/evidence/P4.S7.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): eleven
# synthetic buyers with 25 orders in the first business, their statuses moved by SQL (no endpoint ships orders yet), the
# customers list, export, detail, note, block (with cancel), the refused storefront submit, unblock, a foreign id and a
# viewer who may not see phones (P4.S7, D4700-D4723). Defines functions the driver calls in order: seed_buyers,
# mark_statuses, wait_projected, customers_api, masked_api. Uses the driver's helpers and variables (owner,
# second_owner, demo, second, *_store, ar_variant, out, work, api, site).
# shortcut: the order helpers (rest, emit_rest, submit_qty, placed) come from P4.S6-api.sh, which only defines functions
# when sourced; move them into lib/ when a third session needs them.
# shellcheck source=P4.S6-api.sh
. scripts/evidence/P4.S6-api.sh

e164_of() { printf '+213%s' "${1#0}"; }

# name|local phone|statuses oldest first. Statuses other than Pending are set by SQL after the orders are placed. Only
# Delivered, Returned and Shipped are forced: the block cancels through the real transition, which refuses (a move conflict)
# an order whose status was forced to Confirmed or Scheduled behind its back.
COHORT=(
  'Amina Benali|0555010001|Delivered Delivered Returned'
  'Yacine Haddad|0555010002|Delivered'
  'Samia Kaci|0666010003|Delivered Pending'
  'Karim Messaoudi|0777010004|Returned Returned'
  'Lila Cherif|0555010005|Returned Shipped Pending Pending'
  'Omar Brahimi|0666010006|Delivered Pending Pending'
  'Nadia Saidi|0555010007|Delivered Pending Pending'
  'Fares Bouzid|0777010008|Delivered Pending Pending'
  'Hakim Larbi|0777020002|Returned Pending Pending'
  'Rachid Amrani|0555020001|Delivered Delivered'
  'Soraya Mebarki|0666020003|Pending'
)
BUYERS=${#COHORT[@]}
ORDERS_PLACED=0
ORDERS_MEMBER=orders@demo.example.test
SQL_STATUS_STAMP='to_char(now() at time zone '"'"'utc'"'"', '"'"'YYYY-MM-DD"T"HH24:MI:SS"Z"'"'"')'

# --- the buyers and their orders ---------------------------------------------------------------------------------------
seed_buyers() {
  local row name phone statuses status device=100 quantity
  reset_limits
  for row in "${COHORT[@]}"; do
    IFS='|' read -r name phone statuses <<<"$row"
    for status in $statuses; do
      quantity=$((device % 3 + 1))
      placed "order $device" "$device" "$name" "$phone" "$quantity"
      device=$((device + 1))
      ORDERS_PLACED=$((ORDERS_PLACED + 1))
      ((ORDERS_PLACED % 5 != 0)) || reset_limits
    done
  done
}

# set_status <local phone> <ordinal, oldest first> <status>: the order's status by SQL and the `order.status_changed`
# outbox row the real transition writes, so the projection recounts it (the sweeper relays a row a minute old; the relay
# job names the row's time to the millisecond, so the row's time is cut to it).
set_status() {
  local e164 result
  e164=$(e164_of "$1")
  result=$(psql_value "WITH picked AS (SELECT id, \"businessId\", \"storeId\", \"orderId\" FROM cod_order WHERE \"businessId\" = $demo_business AND \"phoneE164\" = '$e164' ORDER BY \"createdAt\", id OFFSET $(($2 - 1)) LIMIT 1), moved AS (UPDATE cod_order o SET status = '$3' FROM picked p WHERE o.id = p.id AND o.\"businessId\" = p.\"businessId\" RETURNING o.id, o.\"businessId\", o.\"storeId\", o.\"orderId\") INSERT INTO outbox_event (\"businessId\", \"storeId\", \"id\", \"createdAt\", \"topic\", \"aggregateId\", \"payload\") SELECT m.\"businessId\", m.\"storeId\", $(date +%s%N), date_trunc('milliseconds', now() - interval '90 seconds'), 'order.status_changed', m.id, jsonb_build_object('orderId', m.\"orderId\"::text, 'codOrderId', m.id::text, 'storeId', m.\"storeId\"::text, 'from', 'Pending', 'to', '$3', 'at', $SQL_STATUS_STAMP, 'actorKind', 'system') FROM moved m")
  [[ "$result" == 'INSERT 0 1' ]] || fail "status $3 of order $2 of $1: '$result'"
}
mark_statuses() {
  local row phone statuses status ordinal
  for row in "${COHORT[@]}"; do
    IFS='|' read -r _ phone statuses <<<"$row"
    ordinal=0
    for status in $statuses; do
      ordinal=$((ordinal + 1))
      [[ "$status" == Pending ]] || set_status "$phone" "$ordinal" "$status"
    done
  done
}

# wait_projected <assertion over b.items and b.total> <label> [query]: polls the list until the worker has projected it.
wait_projected() {
  local deadline=$((SECONDS + PROJECTION_WAIT_SECONDS))
  while ((SECONDS < deadline)); do
    rest GET "/customers?limit=100${3:-}" - "$owner" "$demo"
    [[ "$status" == 200 && "$(js "$1" "$work/b" 2>/dev/null || true)" == true ]] && return 0
    sleep 5
  done
  fail "the customers projection did not reach: $2 (last answer $(command head -c 1500 "$work/b"))"
}
by_name() { printf "b.items.find((i)=>i.name==='%s')" "$1"; }
wait_all_projected() {
  wait_projected "b.total===$BUYERS&&$(by_name 'Amina Benali').deliveredCount===2&&$(by_name 'Amina Benali').returnedCount===1&&$(by_name 'Karim Messaoudi').returnedCount===2&&$(by_name 'Lila Cherif').returnedCount===1&&$(by_name 'Rachid Amrani').deliveredCount===2" "$BUYERS buyers with their delivery records"
}
id_of() { js "$(by_name "$1").id" "$work/list.json"; }
refresh_list() { rest GET "/customers?limit=100" - "$owner" "$demo"; expect_status "list" 200; command cp "$work/b" "$work/list.json"; }

# --- customers-list.md, customers-export.md -----------------------------------------------------------------------------
list_and_export() {
  local f="$out/api/customers-list.md"
  begin "$f" "GET /customers" "The business-wide customers (D4700, D4703): one row per phone with counters recounted from the orders, the delivery record and \`spent\` (delivered orders only, whole DZD). Views are data: \`repeat\` is two orders or more, \`new\` one, \`returned\` at least one returned, \`blocked\` the banned phones. Reads need \`orders.customers.view\`; \`isBanned\` and the Blocked view are shown to a caller who may learn standings (D4718). Offset paging with the total."
  refresh_list
  assert_js "list" "b.total===$BUYERS&&b.items.length===$BUYERS&&b.standingVisible===true&&b.page===1" "$work/b"
  assert_js "list record" "$(by_name 'Amina Benali').ordersCount===3&&$(by_name 'Amina Benali').deliveredCount===2&&$(by_name 'Amina Benali').returnedCount===1&&$(by_name 'Amina Benali').spent>0&&$(by_name 'Lila Cherif').ordersCount===4" "$work/b"
  emit_rest "$f" "The default list: $BUYERS customers, newest order first, with counters and the viewer's standing" GET "/customers?limit=100" -
  rest GET "/customers?view=repeat&sort=orders&order=desc" - "$owner" "$demo"; expect_status "repeat" 200
  assert_js "repeat" "b.total===9&&b.items.every((i)=>i.ordersCount>=2)&&b.items[0].ordersCount===4" "$work/b"
  emit_rest "$f" "The Repeat view (two orders or more), most orders first: 9 customers" GET "/customers?view=repeat&sort=orders&order=desc" -
  rest GET "/customers?view=returned&returnsMin=1&sort=spent" - "$owner" "$demo"; expect_status "returned" 200
  assert_js "returned" "b.total===4&&b.items.every((i)=>i.returnedCount>=1)" "$work/b"
  emit_rest "$f" "The Returned view, narrowed by returnsMin=1 and sorted by spent: 4 customers" GET "/customers?view=returned&returnsMin=1&sort=spent" -
  rest GET "/customers?search=Benali" - "$owner" "$demo"; expect_status "search" 200
  assert_js "search" 'b.total===1&&b.items[0].name==="Amina Benali"' "$work/b"
  emit_rest "$f" "A name search" GET "/customers?search=Benali" -
  rest GET "/customers?ordersMin=5&ordersMax=2" - "$owner" "$demo"; expect_rest_code "bounds" 400 customers.invalid-input
  emit_rest "$f" "A lower bound above its upper bound is refused: 400, customers.invalid-input" GET "/customers?ordersMin=5&ordersMax=2" -

  f="$out/api/customers-export.md"
  begin "$f" "GET /customers/export" "The list's matches as CSV (default) or xlsx, capped at 10 000 rows; \`x-export-truncated\` says whether the cap cut the file. Same filters and the same phone masking as the list; cells that start like a formula are guarded."
  rest GET "/customers/export?view=repeat&sort=orders" - "$owner" "$demo"; expect_status "csv" 200
  command grep -qi '^content-type: text/csv' "$work/h" || fail "the CSV export is not text/csv"
  [[ $(command wc -l <"$work/b") -ge 10 ]] || fail "the CSV export of the Repeat view lacks rows: $(command wc -l <"$work/b")"
  KEEP_HEADERS=x-export-truncated emit_rest "$f" "The Repeat view as CSV: a header row and 9 customers" GET "/customers/export?view=repeat&sort=orders" -
  rest GET "/customers/export?format=xlsx" - "$owner" "$demo"; expect_status "xlsx" 200
  command grep -qi '^content-type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' "$work/h" || fail "the xlsx export has the wrong content type"
  [[ "$(command head -c 2 "$work/b")" == PK ]] || fail "the xlsx export is not a zip"
  KEEP_HEADERS=x-export-truncated emit_rest "$f" "Every customer as xlsx (the bytes are summarised)" GET "/customers/export?format=xlsx" -
}

# --- customer-detail.md -----------------------------------------------------------------------------------------------
detail_api() {
  local f="$out/api/customer-detail.md" amina lila
  amina=$(id_of 'Amina Benali'); lila=$(id_of 'Lila Cherif')
  remember_id CUSTOMER_AMINA "$amina"; remember_id CUSTOMER_LILA "$lila"
  begin "$f" "GET /customers/:id and PATCH /customers/:id" "A customer's page (D4703): the header, the four KPI tiles from the business-wide counters (\`delivered.percent\` is of the finished orders), the internal note, the standing, the orders in the caller's reach (the in-progress ones and a paged table of all), the addresses used with counts, \`mayBlock\` (whether the caller may block, as the block endpoint decides) and \`block\`, the counts the block dialog words itself with. The note is edited with \`PATCH\` (\`orders.customers.manage\`), clean text up to 2000 characters, and needs a JSON content type."
  rest GET "/customers/$amina" - "$owner" "$demo"; expect_status "detail" 200
  assert_js "detail" 'b.name==="Amina Benali"&&b.phoneVisible===true&&b.kpis.orders.count===3&&b.kpis.delivered.count===2&&b.kpis.delivered.of===3&&b.kpis.returned.count===1&&b.kpis.spent>0&&b.addresses.length>=1&&b.mayBlock===true&&b.isBanned===false&&b.orders.total===3' "$work/b"
  assert_js "detail block counts" 'b.block.ordersPlaced===0&&b.block.cancellable===0' "$work/b"
  emit_rest "$f" "Amina's page: 3 orders, 2 delivered of 3 finished, 1 returned, spent on the delivered ones, one address, nothing unshipped" GET "/customers/$amina" -
  rest GET "/customers/$lila" - "$owner" "$demo"; expect_status "detail unshipped" 200
  assert_js "detail unshipped" 'b.inProgress.total===3&&b.block.cancellable===2&&b.block.ordersPlaced===2' "$work/b"
  emit_rest "$f" "Lila's page: four orders, one shipped and two pending: the block dialog counts the 2 it could cancel" GET "/customers/$lila" -
  rest GET "/customers/$amina?ordersLimit=2&ordersPage=2" - "$owner" "$demo"; expect_status "detail page 2" 200
  assert_js "detail page 2" 'b.orders.page===2&&b.orders.items.length===1&&b.orders.total===3' "$work/b"
  emit_rest "$f" "The second page of two orders each" GET "/customers/$amina?ordersLimit=2&ordersPage=2" -
  NOTE_BODY='{"internalNote":"Calls back after 6 pm. Prefers the desk."}'
  rest PATCH "/customers/$amina" "$NOTE_BODY" "$owner" "$demo"; expect_status "note" 200
  assert_js "note" 'b.internalNote==="Calls back after 6 pm. Prefers the desk."' "$work/b"
  emit_rest "$f" "Set the internal note" PATCH "/customers/$amina" "$NOTE_BODY"
  rest PATCH "/customers/$amina" '{"internalNote":"x","extra":1}' "$owner" "$demo"; expect_rest_code "note extra key" 400 customers.invalid-input
  emit_rest "$f" "An unknown key in the body is refused: 400" PATCH "/customers/$amina" '{"internalNote":"x","extra":1}'
  rest GET "/customers/$amina" - "$second_owner" "$second"; expect_rest_code "foreign id" 404 customers.not-found
  emit_rest "$f" "The other business's owner opens Amina's id: 404 customers.not-found, as for an id that does not exist" GET "/customers/$amina" -
  rest GET "/customers" - "$second_owner" "$second"; expect_status "foreign list" 200
  assert_js "foreign list" 'b.total===0&&b.items.length===0' "$work/b"
  emit_rest "$f" "The other business's list: none of the first business's customers" GET "/customers" -
}

# --- customer-block.md --------------------------------------------------------------------------------------------------
block_api() {
  local f="$out/api/customer-block.md" lila karim before after
  lila=$(id_of 'Lila Cherif'); karim=$(id_of 'Karim Messaoudi')
  remember_id CUSTOMER_KARIM "$karim"
  begin "$f" "POST /customers/:id/block and /customers/:id/unblock" "Block refuses new orders from the phone in every store of the business (spam's ban, D4704): it needs \`orders.customers.manage\` and spam's own authority (\`orders.spam.manage\` and \`orders.spam.view-phone\` on every store). \`alsoCancelUnshipped\` also cancels the orders not shipped yet that the caller may cancel; the ban stands whatever the cancels do, and the answer counts them: \`created\` (this call made the ban), \`cancelled\`, \`skipped\` (a store where the caller may not cancel), \`failed\`, \`remaining\` (left past the inline cap). Writes need a JSON content type."
  rest POST "/customers/$karim/block" '{"reason":"fake_orders","alsoCancelUnshipped":false}' "$owner" "$demo"; expect_status "block karim" 200
  assert_js "block karim" 'b.created===true&&b.cancelled===0&&b.skipped===0&&b.failed===0&&b.remaining===0' "$work/b"
  emit_rest "$f" "Block Karim without cancelling anything (two returned orders, nothing unshipped)" POST "/customers/$karim/block" '{"reason":"fake_orders","alsoCancelUnshipped":false}'
  BLOCK_LILA='{"reason":"fake_orders","alsoCancelUnshipped":true}'
  rest POST "/customers/$lila/block" "$BLOCK_LILA" "$owner" "$demo"; expect_status "block lila" 200
  assert_js "block lila" 'b.created===true&&b.cancelled===2&&b.skipped===0&&b.failed===0&&b.remaining===0' "$work/b"
  emit_rest "$f" "Block Lila and cancel what has not shipped: 2 cancelled; her shipped order stays" POST "/customers/$lila/block" "$BLOCK_LILA"
  rest POST "/customers/$lila/block" "$BLOCK_LILA" "$owner" "$demo"; expect_status "block again" 200
  assert_js "block again" 'b.created===false&&b.cancelled===0' "$work/b"
  emit_rest "$f" "Blocking again: created false, nothing left to cancel" POST "/customers/$lila/block" "$BLOCK_LILA"
  rest POST "/customers/$lila/block" '{"reason":"fake_orders","alsoCancelUnshipped":"yes"}' "$owner" "$demo"; expect_rest_code "block bad body" 400 customers.invalid-input
  emit_rest "$f" "A body that is not a boolean is refused: 400" POST "/customers/$lila/block" '{"reason":"fake_orders","alsoCancelUnshipped":"yes"}'
  before=$(psql_value "select count(*) from cod_order where \"businessId\" = $demo_business and \"phoneE164\" = '$(e164_of 0555010005)'" | command tr -d '\r\n')
  submit_qty "$DEMO_HOST" "$demo_store" "$ar_variant" 190 'Lila Cherif' 0555010005 1 "$NORMAL_FORM_MS"
  expect_status "banned submit" 403
  assert_js "banned submit" 'b.code==="order.refused"' "$work/b"
  emit_site "$f" "A storefront order from Lila's number: 403 order.refused" POST /api/store/orders
  after=$(psql_value "select count(*) from cod_order where \"businessId\" = $demo_business and \"phoneE164\" = '$(e164_of 0555010005)'" | command tr -d '\r\n')
  [[ "$before" == 4 && "$after" == 4 ]] || fail "the refused submit changed Lila's orders: $before -> $after"
  emit_cli "$f" "Lila's orders in the database before and after the refused submit: unchanged (no order created)" "select count(*) from cod_order where phone = Lila's number" "before: $before, after: $after"
  wait_projected "$(by_name 'Lila Cherif').isBanned===true&&$(by_name 'Karim Messaoudi').isBanned===true&&$(by_name 'Lila Cherif').ordersCount===4" "Lila and Karim blocked" ""
  rest GET "/customers?view=blocked" - "$owner" "$demo"; expect_status "blocked view" 200
  assert_js "blocked view" 'b.total===2&&b.items.every((i)=>i.isBanned===true)' "$work/b"
  emit_rest "$f" "The Blocked view lists both" GET "/customers?view=blocked" -
  rest GET "/customers/$lila" - "$owner" "$demo"; expect_status "lila blocked detail" 200
  assert_js "lila blocked detail" 'b.isBanned===true&&b.banReason==="fake_orders"&&b.kpis.orders.count===4&&b.orders.items.filter((o)=>o.status==="canceled").length===2' "$work/b"
  emit_rest "$f" "Lila's page after the block: blocked with its reason, two orders now cancelled, the shipped one untouched" GET "/customers/$lila" -
  rest POST "/customers/$lila/unblock" '{}' "$owner" "$demo"; expect_status "unblock" 200
  assert_js "unblock" 'b.unbanned===true' "$work/b"
  emit_rest "$f" "Unblock Lila" POST "/customers/$lila/unblock" '{}'
  rest POST "/customers/$lila/unblock" '{}' "$owner" "$demo"; expect_status "unblock again" 200
  assert_js "unblock again" 'b.unbanned===false' "$work/b"
  emit_rest "$f" "Unblocking again: unbanned false" POST "/customers/$lila/unblock" '{}'
  rest POST "/customers/$lila/block" "$BLOCK_LILA" "$second_owner" "$second"; expect_rest_code "foreign block" 404 customers.not-found
  emit_rest "$f" "The other business's owner blocks Lila's id: 404, nothing banned" POST "/customers/$lila/block" "$BLOCK_LILA"
  reset_limits
}

customers_api() {
  refresh_list
  list_and_export
  detail_api
  block_api
}

# --- customers-masked.md ------------------------------------------------------------------------------------------------
# The seeded orders clerk holds orders.view only: the role is given orders.customers.view and nothing else, so the viewer
# reads customers but may not see phones, learn standings or block.
masked_api() {
  local f="$out/api/customers-masked.md" role amina masked
  local q_roles='query { businessRoles { id name } }'
  local q_update='mutation ($id: String!, $input: UpdateBusinessRoleInput!) { updateBusinessRole(id: $id, input: $input) { id permissionCount } }'
  gql "$q_roles" '{}' "$owner" "$demo"; expect_ok roles
  role=$(js "b.data.businessRoles.find((r)=>r.name==='Demo orders clerk').id" "$work/b")
  gql "$q_update" "$(vars "{id:'$role',input:{grants:['orders.customers.view']}}")" "$owner" "$demo"; expect_ok "grant customers view"
  login "$ORDERS_MEMBER"; masked=$LAST_TOKEN
  amina=$(id_of 'Amina Benali')
  begin "$f" "A viewer without orders.spam.view-phone" "A member with \`orders.customers.view\` and no phone permission (the seeded orders clerk with that one key added) reads the same customers with masked phones (spam's rule, D4510). A phone search is refused, the standing is not shown (\`standingVisible\` false, no \`isBanned\`), the detail carries no number to call or message (\`phoneVisible\` false) and \`mayBlock\` is false. Writes are refused."
  rest GET "/customers?limit=100" - "$masked" "$demo"; expect_status "masked list" 200
  assert_js "masked list" "b.total===$BUYERS&&b.standingVisible===false&&b.items.every((i)=>!i.phone.includes('0555010001')&&!('isBanned' in i)&&/•/.test(i.phone))" "$work/b"
  emit_rest "$f" "The list: phones masked, no standing" GET "/customers?limit=100" -
  rest POST "/customers/search" '{"search":"0555010001"}' "$masked" "$demo"; expect_rest_code "masked phone search" 403 customers.phone-search-forbidden
  emit_rest "$f" "Searching by phone is refused: 403 customers.phone-search-forbidden" POST "/customers/search" '{"search":"0555010001"}'
  rest GET "/customers/$amina" - "$masked" "$demo"; expect_status "masked detail" 200
  assert_js "masked detail" 'b.phoneVisible===false&&b.mayBlock===false&&b.block===null&&/•/.test(b.phone)&&!("isBanned" in b)' "$work/b"
  emit_rest "$f" "The detail: masked phone, phoneVisible false, mayBlock false, no block counts" GET "/customers/$amina" -
  rest POST "/customers/$amina/block" '{"reason":"fake_orders","alsoCancelUnshipped":false}' "$masked" "$demo"; expect_status "masked block" 403
  emit_rest "$f" "Blocking without the manage permission: 403" POST "/customers/$amina/block" '{"reason":"fake_orders","alsoCancelUnshipped":false}'
  rest GET "/customers/export?view=repeat" - "$masked" "$demo"; expect_status "masked export" 200
  command grep -q '•' "$work/b" || fail "the masked viewer's export carries unmasked phones"
  emit_rest "$f" "The export masks the same way" GET "/customers/export?view=repeat" -
}
