# shellcheck shell=bash
# The API part of scripts/evidence/P4.S4.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): the members
# the distribution works with (an assigned-orders editor invited and signed in, the orders clerk paused, a limit), the
# settings and exception rules, seven placed orders that are assigned automatically (evenly, by a rule, by a product
# manager), manual and bulk assign, the order detail's assignment block, the reclaim (run through the scheduled task
# with the clock moved by data), and the second business. Defines functions the driver calls in order. Uses the
# driver's helpers and variables (owner, second_owner, demo, second, en, demo_store, en_store, second_store, ar_variant,
# en_variant, desk_town, out, work, api, mailpit, session_tokens, quote_tokens).

# shellcheck source=lib/p4-rest.sh
. scripts/evidence/lib/p4-rest.sh

ORDER_IP=192.0.2.84
KARIM=karim@invitee.example.test
# The invitee signs in with the demo password the run already holds: no new secret value is made.
SCARF_TITLE='Wool scarf for cash on delivery'
ABSENT_ORDER=1000000000000000001
declare -A ID_OF=() WHO_OF=() WHY_OF=()

expect_2xx() { [[ "$status" == 20[01] ]] || fail "$1: HTTP $status: $(command head -c 600 "$work/b")"; }
admin_id() { psql_value "select id from administrator where \"emailAddress\" = '$1' and \"deletedAt\" is null" | command tr -d '\r\n'; }
member_of() { # member_of <email>: the member id in the owner's "all" tab
  rest GET '/employees?tab=all' - "$owner" "$demo"; expect_status "members list" 200
  js "b.items.find((m)=>m.email==='$1').id" "$work/b"
}
login_as() { # login_as <user> <password> -> $LAST_TOKEN (the session token is kept for the redaction check)
  local c
  gql "$Q_LOGIN" "$(U="$1" P="$2" node -e 'console.log(JSON.stringify({username:process.env.U,password:process.env.P}))')" - -
  assert_js "login $1" 'b.data.login.__typename==="CurrentUser"' "$work/b"
  LAST_TOKEN=$(header_token)
  [[ -n "$LAST_TOKEN" ]] || fail "login $1: no auth token header"
  session_tokens+=("$LAST_TOKEN")
  while read -r c; do [[ -n "$c" ]] && cookies+=("$c"); done < <(command grep -i '^set-cookie:' "$work/h" | command sed -E 's/^[^=]+=([^;[:space:]]+).*/\1/')
}
accept_invite() { # accept_invite <email> <first> <last>: the token goes from the mail to the accept call, never to a file
  local token
  token=$(node scripts/evidence/P1.S2-mailpit.mjs secrets "$mailpit" "$1" /accept-invitation 1 | command head -1)
  [[ "$token" =~ ^[A-Za-z0-9_-]{43}$ ]] || fail "no invitation token for $1"
  status=$(curl -sS -X POST -o "$work/b" -w '%{http_code}' --max-time 60 -H "$json" \
    --data "$(T="$token" F="$2" L="$3" P="$DEMO_OWNER_PASSWORD" node -e 'const e=process.env; console.log(JSON.stringify({token:e.T,firstName:e.F,lastName:e.L,password:e.P}))')" \
    "$api/team/invitations/accept") || status=000
  [[ "$status" == 200 ]] || fail "accept $1: HTTP $status: $(command head -c 300 "$work/b")"
}

# --- the members -------------------------------------------------------------------------------------------------
# Three members receive orders: the owner (no limit), Karim (an orders editor who sees the first store only, limit 3)
# and the orders clerk (paused). The other seeded members hold no `orders.view`, so the summary leaves them out.
Q_ROLE_CREATE='mutation ($input: CreateBusinessRoleInput!) { createBusinessRole(input: $input) { id name permissionCount } }'
members_setup() {
  local role
  reset_limits
  gql "$Q_ROLE_CREATE" "$(vars "{input:{name:'Assigned orders editor',areaLevels:[{area:'orders',level:'view'}],grants:['orders.edit']}}")" "$owner" "$demo"
  expect_ok "role"
  role=$(js 'b.data.createBusinessRole.id' "$work/b")
  rest POST /employees "$(vars "{email:'$KARIM',roleIds:['$role'],storeAccess:'selected',storeIds:['$demo_store'],baseSalary:25000,locale:'en'}")" "$owner" "$demo"
  expect_2xx "invite karim"
  accept_invite "$KARIM" Karim Haddad
  reset_limits
  login_as "$KARIM" "$DEMO_OWNER_PASSWORD"; karim=$LAST_TOKEN
  O_ADMIN=$(admin_id "$OWNER"); K_ADMIN=$(admin_id "$KARIM"); C_ADMIN=$(admin_id orders@demo.example.test)
  B_ADMIN=$(admin_id "$SECOND_OWNER")
  [[ "$O_ADMIN" =~ ^[0-9]+$ && "$K_ADMIN" =~ ^[0-9]+$ && "$C_ADMIN" =~ ^[0-9]+$ && "$B_ADMIN" =~ ^[0-9]+$ ]] || fail "administrator ids"
  O_MEMBER=$(member_of "$OWNER"); K_MEMBER=$(member_of "$KARIM"); C_MEMBER=$(member_of orders@demo.example.test)
  remember_id MEMBER_OWNER "$O_MEMBER"; remember_id MEMBER_KARIM "$K_MEMBER"; remember_id MEMBER_CLERK "$C_MEMBER"
  rest POST "/employees/$C_MEMBER/receiving" '{"receivingOrders":false}' "$owner" "$demo"; expect_status "pause the clerk" 200
  set_limit 3
}
set_limit() { # set_limit <n>: Karim's open-order limit
  rest POST "/employees/$K_MEMBER/limit" "{\"maxOpenOrders\":$1}" "$owner" "$demo"; expect_status "limit karim" 200
}

# --- assignment-settings.md --------------------------------------------------------------------------------------
settings_body() { # settings_body <mode> <reclaimMinutes|null> <maxHops>: Saturday to Thursday, Sunday in two ranges
  MODE=$1 RECLAIM=$2 HOPS=$3 node -e '
const e = process.env;
const ranges = (day) => (day === 5 ? [] : day === 0 ? [{ start: "09:00", end: "12:00" }, { start: "14:00", end: "18:00" }] : [{ start: "09:00", end: "18:00" }]);
const week = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, ranges: ranges(day) }));
console.log(JSON.stringify({ mode: e.MODE, reclaimMinutes: e.RECLAIM === "null" ? null : Number(e.RECLAIM), maxHops: Number(e.HOPS), workingHours: { timeZone: "Africa/Algiers", week } }));'
}
settings_api() {
  local f="$out/api/assignment-settings.md" short
  begin "$f" "Assignment settings: GET and PUT /orders/assignment-settings" "The business-wide settings (D4405): how new orders are handed out (\`evenly\`, \`in-turn\`, \`nobody\`), the reclaim time in working minutes (null switches reclaim off), the most hand-overs before an order is flagged, and the working week in the business's time zone. Read with \`orders.view\`, written with \`store.settings.edit\` on every live store; the defaults (mode \`nobody\`, reclaim off, Saturday to Thursday 09:00 to 18:00) answer until the first save. A body the schema refuses is 422 \`distribution.invalid-input\`, a reclaim time longer than the week's working time 422 \`distribution.reclaim-exceeds-week\`."
  step "$f" "The defaults before the first save: mode nobody, reclaim off, three hand-overs" GET /orders/assignment-settings - 200 'b.mode==="nobody"&&b.reclaimMinutes===null&&b.maxHops===3&&b.workingHours.timeZone==="Africa/Algiers"&&b.workingHours.week.length===7'
  step "$f" "Save: evenly, two hand-overs, Sunday worked in two ranges, reclaim still off" PUT /orders/assignment-settings "$(settings_body evenly null 2)" 200 'b.mode==="evenly"&&b.reclaimMinutes===null&&b.maxHops===2&&b.workingHours.week[0].ranges.length===2'
  step "$f" "Read back what was saved" GET /orders/assignment-settings - 200 'b.mode==="evenly"&&b.maxHops===2'
  step "$f" "A reclaim time of 4 minutes: 422 invalid-input" PUT /orders/assignment-settings "$(settings_body evenly 4 2)" 422 'b.code==="distribution.invalid-input"'
  short=$(node -e 'console.log(JSON.stringify({mode:"evenly",reclaimMinutes:120,maxHops:2,workingHours:{timeZone:"Africa/Algiers",week:[0,1,2,3,4,5,6].map((day)=>({day,ranges:day===6?[{start:"09:00",end:"10:00"}]:[]}))}}))')
  step "$f" "A reclaim time of 120 minutes in a week that works 60: 422 reclaim-exceeds-week" PUT /orders/assignment-settings "$short" 422 'b.code==="distribution.reclaim-exceeds-week"'
  ACTOR_SESSION=$karim step "$f" "Karim (orders editor, no settings permission): reads, but cannot write: 403" PUT /orders/assignment-settings "$(settings_body in-turn null 2)" 403
  step "$f" "Nothing changed by the refused writes" GET /orders/assignment-settings - 200 'b.mode==="evenly"&&b.reclaimMinutes===null'
}

# --- assignment-rules.md -----------------------------------------------------------------------------------------
rule_json() { # rule_json <name> <enabled> <conditions-js> <targets-js>
  vars "{name:'$1',enabled:$2,conditions:$3,targetIds:$4}"
}
rules_api() {
  local f="$out/api/assignment-rules.md" big algiers temp reordered
  begin "$f" "Exception rules: GET, POST, PUT and DELETE /orders/assignment-rules, PUT /orders/assignment-rules/reorder" "Up to 50 rules, tried in order, first match wins (D4406): each a name, on or off, conditions that must all hold (stores, wilayas, sources, total above) and one or more targets, who are administrator ids from the summary's members. Reads need \`orders.view\`, writes \`store.settings.edit\`. A store or target outside the business is 422 (\`distribution.assignment-store-unknown\`, \`distribution.assignment-target-unknown\`); another business's rule is 404."
  step "$f" "Before any rule: empty" GET /orders/assignment-rules - 200 'Array.isArray(b)&&b.length===0'
  big=$(rule_json 'Big orders to Karim' true '{totalAbove:6000}' "['$K_ADMIN']")
  step "$f" "Create: orders above 6,000 DZD go to Karim (201, position 0)" POST /orders/assignment-rules "$big" 201 'b.position===0&&b.enabled===true&&b.conditions.totalAbove===6000'
  RULE_BIG=$(js 'b.id' "$work/b"); remember_id RULE_BIG "$RULE_BIG"
  algiers=$(rule_json 'Algiers orders to the clerk' false "{wilayaCodes:['16']}" "['$C_ADMIN']")
  step "$f" "Create: Algiers orders to the clerk, switched off (201, position 1)" POST /orders/assignment-rules "$algiers" 201 'b.position===1&&b.enabled===false'
  RULE_ALGIERS=$(js 'b.id' "$work/b"); remember_id RULE_ALGIERS "$RULE_ALGIERS"
  temp=$(rule_json 'Temporary rule' true "{storeIds:['$en_store']}" "['$O_ADMIN']")
  step "$f" "Create: a temporary rule on the English store (201, position 2)" POST /orders/assignment-rules "$temp" 201 'b.position===2&&b.conditions.storeIds.length===1'
  RULE_TEMP=$(js 'b.id' "$work/b"); remember_id RULE_TEMP "$RULE_TEMP"
  step "$f" "Create with another business's store: 422 assignment-store-unknown" POST /orders/assignment-rules "$(rule_json 'Foreign store' true "{storeIds:['$second_store']}" "['$O_ADMIN']")" 422 'b.code==="distribution.assignment-store-unknown"'
  step "$f" "Create with another business's member as target: 422 assignment-target-unknown" POST /orders/assignment-rules "$(rule_json 'Foreign target' true '{totalAbove:1}' "['$B_ADMIN']")" 422 'b.code==="distribution.assignment-target-unknown"'
  step "$f" "Create with no condition: 422 invalid-input" POST /orders/assignment-rules "$(rule_json 'No condition' true '{}' "['$O_ADMIN']")" 422 'b.code==="distribution.invalid-input"'
  step "$f" "Update: the second rule renamed and sent to the owner, still off (the place is kept)" PUT "/orders/assignment-rules/$RULE_ALGIERS" "$(rule_json 'Algiers desk orders to the owner' false "{wilayaCodes:['16']}" "['$O_ADMIN']")" 200 'b.position===1&&b.name==="Algiers desk orders to the owner"&&b.targetIds[0]==="'"$O_ADMIN"'"'
  reordered=$(vars "{ids:['$RULE_ALGIERS','$RULE_BIG','$RULE_TEMP']}")
  step "$f" "Reorder: the Algiers rule first (200, the new order)" PUT /orders/assignment-rules/reorder "$reordered" 200 'b.map((r)=>r.id).join()==="'"$RULE_ALGIERS,$RULE_BIG,$RULE_TEMP"'"'
  step "$f" "Reorder with a missing id: 422 assignment-rule-order-mismatch" PUT /orders/assignment-rules/reorder "$(vars "{ids:['$RULE_BIG']}")" 422 'b.code==="distribution.assignment-rule-order-mismatch"'
  step "$f" "Delete the temporary rule: 204 and no body" DELETE "/orders/assignment-rules/$RULE_TEMP" - 204
  step "$f" "Delete it again: 404 assignment-rule-not-found" DELETE "/orders/assignment-rules/$RULE_TEMP" - 404 'b.code==="distribution.assignment-rule-not-found"'
  step "$f" "Put the big-orders rule back first (reorder)" PUT /orders/assignment-rules/reorder "$(vars "{ids:['$RULE_BIG','$RULE_ALGIERS']}")" 200 'b[0].id==="'"$RULE_BIG"'"'
  step "$f" "The rules as the page lists them: two, in order" GET /orders/assignment-rules - 200 'b.length===2&&b[0].position===0&&b[1].position===1&&b[0].name==="Big orders to Karim"'
}

# --- orders: a second product with a product manager, then seven placed orders ------------------------------------
Q_UPDATE_PRODUCT='mutation ($id: ID!, $input: UpdateCatalogProductInput!) { updateCatalogProduct(id: $id, input: $input) { product { id } } }'
product_manager_setup() {
  local scarf
  scarf=$(checkout_product "$SCARF_TITLE" Size Small Large EV4S4-AR-SCARF "$owner" "$demo")
  gql "$Q_UPDATE_PRODUCT" "$(vars "{id:'$scarf',input:{settings:{orderManagerIds:['$O_MEMBER']}}}")" "$owner" "$demo"; expect_ok "scarf manager"
  wait_listed "$demo_store" "b.items.some((p)=>p.name==='$SCARF_TITLE')" "scarf"
  command cp "$work/b" "$work/scarf-list.json"
  product_page "$work/scarf-list.json" "$SCARF_TITLE" "$demo_store" "$work/scarf.json"
  scarf_variant=$(js 'b.variants[0].id' "$work/scarf.json")
}
place_as() { # place_as <store-id> <variant> <device> <quantity> <name> <phone> -> ORDER_TRACK (returns 1: not quotable)
  local token
  reset_limits
  api_post /store/cart-quote "$1" "$(vars "{lines:[{variantId:'$2',quantity:$4}],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'+213${6#0}'}")" "$ORDER_IP"
  expect_status "quote for $5" 200
  [[ "$(js 'b.available===true' "$work/b")" == true ]] || return 1
  token=$(js 'b.quoteToken' "$work/b"); quote_tokens+=("$token")
  api_post /store/orders "$1" "$(vars "{quoteToken:'$token',stopdesk:false,codes:[],deviceId:'$(device_id "$3")',pageMs:42000,formMs:31000,overweightFeeShown:0,orderClient:{name:'$5',phone:'$6',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test $3'},orderItems:[{variantId:'$2',quantity:$4}]}")" "$ORDER_IP"
  expect_status "order of $5" 201
  ORDER_TRACK=$(js 'b.track' "$work/b")
  [[ "$ORDER_TRACK" =~ ^#?[0-9]+$ ]] || fail "the order of $5 was held, not placed"
}
await_order() { # await_order <label> <track> <store-id> <channel>: the id in the list, then the automatic assignee
  local deadline=$((SECONDS + PROJECTION_WAIT_SECONDS)) id
  while :; do
    rest GET "/orders?tab=all&limit=100&storeIds=$3" - "$owner" "$4"
    id=$(T="$2" js '(b.items.find((i)=>String(i.orderNumber).replace("#","")===process.env.T.replace("#",""))||{}).id||""' "$work/b")
    [[ -n "$id" ]] && break
    ((SECONDS < deadline)) || fail "order $2 is not listed"
    sleep 3
  done
  ID_OF[$1]=$id; remember_id "ORDER_${1^^}" "$id"
  while :; do
    rest GET "/orders/$id/detail" - "$owner" "$4"
    [[ "$status" == 200 ]] || fail "detail of $1: HTTP $status"
    WHO_OF[$1]=$(js 'b.assigneeId||""' "$work/b"); WHY_OF[$1]=$(js 'b.assignment.reason||""' "$work/b")
    [[ -n "${WHO_OF[$1]}" ]] && return 0
    ((SECONDS < deadline)) || fail "order $1 was not assigned within ${PROJECTION_WAIT_SECONDS}s"
    sleep 3
  done
}
expect_assignment() { # expect_assignment <label> <assignee> <reason>
  [[ "${WHO_OF[$1]}" == "$2" && "${WHY_OF[$1]}" == "$3" ]] || fail "order $1: assignee ${WHO_OF[$1]} (${WHY_OF[$1]}), wanted $2 ($3)"
}
orders_api() { # the seven placed orders, one at a time so each pick sees the loads of the one before
  local label name phone n=0
  local -a plan=('o1 Amina_Benali 0555410001' 'o2 Yacine_Haddad 0555410002' 'o3 Samia_Kaci 0666410003' 'o4 Karim_Messaoudi 0777410004')
  for entry in "${plan[@]}"; do
    read -r label name phone <<<"$entry"; n=$((n + 1))
    place_as "$demo_store" "$ar_variant" $((400 + n)) 1 "${name//_/ }" "$phone"; await_order "$label" "$ORDER_TRACK" "$demo_store" "$demo"
    expect_assignment "$label" "${WHO_OF[$label]}" evenly
  done
  [[ "${WHO_OF[o1]}" != "${WHO_OF[o2]}" ]] || fail "the first two orders went to one member"
  place_as "$demo_store" "$ar_variant" 405 3 'Lina Cherif' 0555410005; await_order o5 "$ORDER_TRACK" "$demo_store" "$demo"
  expect_assignment o5 "$K_ADMIN" rule
  place_as "$demo_store" "$scarf_variant" 406 1 'Omar Brahimi' 0666410006; await_order o6 "$ORDER_TRACK" "$demo_store" "$demo"
  expect_assignment o6 "$O_ADMIN" product-manager
  place_as "$demo_store" "$ar_variant" 407 1 'Nadia Saidi' 0555410007; await_order o7 "$ORDER_TRACK" "$demo_store" "$demo"
  expect_assignment o7 "$O_ADMIN" evenly
  EN_ORDER=
  if place_as "$en_store" "$en_variant" 408 1 'Fares Bouzid' 0777410008; then
    await_order o8 "$ORDER_TRACK" "$en_store" "$en"; EN_ORDER=o8
    expect_assignment o8 "$O_ADMIN" evenly
  else
    echo "EVIDENCE FINDING: the English store could not quote Algiers, so there is no order Karim cannot see (no refused row)" >&2
  fi
  # Who holds what among the four evenly orders: two orders of each member.
  OWN_ORDERS=() KAR_ORDERS=()
  for label in o1 o2 o3 o4; do
    if [[ "${WHO_OF[$label]}" == "$O_ADMIN" ]]; then OWN_ORDERS+=("$label"); else KAR_ORDERS+=("$label"); fi
  done
  ((${#OWN_ORDERS[@]} == 2 && ${#KAR_ORDERS[@]} == 2)) || fail "the evenly orders are not two and two: ${OWN_ORDERS[*]} / ${KAR_ORDERS[*]}"
}

# --- assignee.md -------------------------------------------------------------------------------------------------
assignee_body() { # assignee_body <assigneeId|null> <order-id>...
  local who=$1; shift
  WHO=$who IDS="$*" node -e 'const e=process.env; console.log(JSON.stringify({orderIds:e.IDS.split(" "),assigneeId:e.WHO==="null"?null:e.WHO}))'
}
assignee_api() {
  local f="$out/api/assignee.md" own_a own_b kar_a mixed
  own_a=${ID_OF[${OWN_ORDERS[0]}]} own_b=${ID_OF[${OWN_ORDERS[1]}]} kar_a=${ID_OF[${KAR_ORDERS[0]}]}
  begin "$f" "Manual and bulk assign: POST /orders/assignee" "\`{orderIds, assigneeId}\` hands 1 to 100 distinct orders to one member, or \`assigneeId: null\` takes them back (D4416): one outcome per order in request order, \`assigned\`, \`unchanged\`, \`not-found\` (another business's, an unknown or an unreachable order), \`refused\` (the member cannot see the order's store) or \`failed\`. A manual assign ignores the member's limit and pause. The guard asks \`orders.edit\`; each order needs \`orders.edit\` and \`orders.view-all\` on its own store (403 when no store holds both); the assignee must be an active member of the business (422 \`distribution.assignee-not-eligible\`), the body must hold distinct ids (422 \`distribution.invalid-input\`)."
  step "$f" "One order to the orders clerk, who is paused: assigned (a pause does not stop a manual assign)" POST /orders/assignee "$(assignee_body "$C_ADMIN" "$own_a")" 200 'b.results.length===1&&b.results[0].outcome==="assigned"'
  step "$f" "The same again: unchanged, nothing written" POST /orders/assignee "$(assignee_body "$C_ADMIN" "$own_a")" 200 'b.results[0].outcome==="unchanged"'
  if [[ -n "$EN_ORDER" ]]; then
    mixed="$(assignee_body "$K_ADMIN" "$own_b" "${ID_OF[$EN_ORDER]}" "$ABSENT_ORDER" "$kar_a")"
    step "$f" "Bulk to Karim: assigned, refused (he cannot see the English store), not-found (an id that is no order), unchanged (already his)" POST /orders/assignee "$mixed" 200 'b.results.map((r)=>r.outcome).join()==="assigned,refused,not-found,unchanged"'
  else
    mixed="$(assignee_body "$K_ADMIN" "$own_b" "$ABSENT_ORDER" "$kar_a")"
    step "$f" "Bulk to Karim: assigned, not-found (an id that is no order), unchanged (already his)" POST /orders/assignee "$mixed" 200 'b.results.map((r)=>r.outcome).join()==="assigned,not-found,unchanged"'
  fi
  step "$f" "Take the first order back: assigneeId null, assigned (the order is now unassigned)" POST /orders/assignee "$(assignee_body null "$own_a")" 200 'b.results[0].outcome==="assigned"'
  step "$f" "An assignee who is another business's member: 422 assignee-not-eligible, nothing written" POST /orders/assignee "$(assignee_body "$B_ADMIN" "$own_b")" 422 'b.code==="distribution.assignee-not-eligible"'
  step "$f" "The same order twice: 422 invalid-input" POST /orders/assignee "$(assignee_body "$K_ADMIN" "$own_b" "$own_b")" 422 'b.code==="distribution.invalid-input"'
  step "$f" "No order: 422 invalid-input" POST /orders/assignee '{"orderIds":[],"assigneeId":null}' 422 'b.code==="distribution.invalid-input"'
  ACTOR_SESSION=$karim step "$f" "Karim holds orders.edit but not orders.view-all on any store: 403, nothing read" POST /orders/assignee "$(assignee_body "$K_ADMIN" "$kar_a")" 403
}

# --- assignment-detail.md ----------------------------------------------------------------------------------------
detail_api() {
  local f="$out/api/assignment-detail.md" kar_a=${ID_OF[${KAR_ORDERS[0]}]}
  begin "$f" "The order detail's assignment block: GET /orders/:id/detail" "\`assigneeId\` and \`assignment\` (D4404, D4418): how the order got its assignee (\`how\`: auto or manual, \`reason\`, the rule's id), the reclaim hops and the flag, and the latest changes newest first; \`people\` names the administrators the page shows. \`allowedActions\` lists \`assign\` only for a caller with \`orders.edit\` and \`orders.view-all\` on the order's store (R1)."
  step "$f" "An order a rule assigned: reason rule, the rule's id, one change from nobody" GET "/orders/${ID_OF[o5]}/detail" - 200 'b.assigneeId==="'"$K_ADMIN"'"&&b.assignment.how==="auto"&&b.assignment.reason==="rule"&&b.assignment.ruleId==="'"$RULE_BIG"'"&&b.assignment.hops===0&&b.assignment.flagged===false&&b.assignment.history.length===1&&b.allowedActions.includes("assign")'
  step "$f" "An order its product's manager received: reason product-manager" GET "/orders/${ID_OF[o6]}/detail" - 200 'b.assignment.reason==="product-manager"&&b.assignment.ruleId===null'
  step "$f" "An order handed over by hand (the owner's bulk call): how manual, the actor named" GET "/orders/${ID_OF[${OWN_ORDERS[1]}]}/detail" - 200 'b.assignment.how==="manual"&&b.assignment.reason==="manual"&&b.assignment.history[0].actorKind==="staff"&&b.people.length>=1'
  step "$f" "An order taken back: no assignee, reason unassigned" GET "/orders/${ID_OF[${OWN_ORDERS[0]}]}/detail" - 200 'b.assigneeId===null&&b.assignment.reason==="unassigned"'
  ACTOR_SESSION=$karim step "$f" "Karim reads his own order: the block is there, but there is no assign action for him" GET "/orders/$kar_a/detail" - 200 'b.assigneeId==="'"$K_ADMIN"'"&&!b.allowedActions.includes("assign")'
}

# --- assignment-summary.md ---------------------------------------------------------------------------------------
summary_api() { # summary_api <title> <status> [assert-js]
  local f="$out/api/assignment-summary.md"
  [[ -f "$f" ]] || begin "$f" "The summary: GET /orders/assignment-settings/summary" "The mode, the open orders nobody holds (\`unassignedOpen\`), the ones reclaim gave up on (\`flagged\`), and the members who may see orders with their load and state (\`eligible\`, \`at-limit\`, \`paused\`, \`inactive\`) within the stores where the caller holds \`orders.view-all\` (D4424, D4408). Every picker (rules, bulk assign, the order page) reads \`members\`. \`team.members.view\` is required; the open count is Pending and Scheduled orders that are not spam."
  step "$f" "$1" GET /orders/assignment-settings/summary - "$2" "${3:-}"
}

# --- assignment-reclaim.md ---------------------------------------------------------------------------------------
Q_RUN='mutation ($id: String!) { runScheduledTask(id: $id) { success } }'
backdate() { # backdate <order-id>: the order's clock starts three days ago, so its reclaim time has passed in working hours
  psql_value "UPDATE cod_order SET \"assignedAt\" = now() - interval '3 days', \"lastTouchedAt\" = NULL WHERE id = $1 RETURNING 1" | command tr -d '\r\n' | command grep -q '^1' || fail "backdate $1 changed no row"
}
run_reclaim() { # run_reclaim <file> <title>: the scheduled task of the worker, run on demand by the platform staff
  gql "$Q_RUN" '{"id":"distribution-reclaim"}' "$staff" -; expect_ok "run the reclaim"
  assert_js "run the reclaim" 'b.data.runScheduledTask.success===true' "$work/b"
  SHOWN_HEADERS="$json"$'\nAuthorization: Bearer [REDACTED]' SHOWN_BODY=$GQL_BODY TITLE=$2 METHOD=POST URL="$api/admin-api?languageCode=en" \
    KEEP_HEADERS=date node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
await_hops() { # await_hops <order-id> <hops>: the task runs on the worker, so the effect is waited for
  local deadline=$((SECONDS + 180))
  while :; do
    rest GET "/orders/$1/detail" - "$owner" "$demo"
    [[ "$(js "b.assignment.hops===$2" "$work/b")" == true ]] && return 0
    ((SECONDS < deadline)) || fail "the reclaim did not reach $2 hops for $1 within 180 s: $(command head -c 400 "$work/b")"
    sleep 3
  done
}
reclaim_api() {
  local f="$out/api/assignment-reclaim.md" order=${ID_OF[${KAR_ORDERS[0]}]}
  begin "$f" "Reclaim: the scheduled task \`distribution-reclaim\`" "Every 5 minutes the worker takes an assigned Pending order nobody worked on for the business's reclaim minutes, counted in working hours only, and hands it to another eligible member (or keeps it when there is none); each hop restarts the clock, and the hop that reaches the business's most hand-overs flags the order for a manager (D4415). The run is the real task, started on demand by platform staff (\`runScheduledTask\`); the clock is moved by data: the order's \`assignedAt\` is set three days back with SQL, since no endpoint can age an order. Karim's limit is lifted to 10 for the run so he can take the order back."
  login_as "$SUPERADMIN_USERNAME" "$SUPERADMIN_PASSWORD"; staff=$LAST_TOKEN
  set_limit 10
  step "$f" "Settings: reclaim after 60 working minutes, two hand-overs" PUT /orders/assignment-settings "$(settings_body evenly 60 2)" 200 'b.reclaimMinutes===60&&b.maxHops===2'
  step "$f" "Before: the order is Karim's, no hop, not flagged" GET "/orders/$order/detail" - 200 'b.assigneeId==="'"$K_ADMIN"'"&&b.assignment.hops===0&&b.assignment.flagged===false'
  backdate "$order"; emit_cli "$f" "The order's clock moved three days back" "UPDATE cod_order SET assignedAt = now() - interval '3 days', lastTouchedAt = NULL WHERE id = <ORDER>" "UPDATE 1"
  run_reclaim "$f" "Run the reclaim task (platform staff)"
  await_hops "$order" 1
  step "$f" "After the first run: the order moved to the owner (the clerk is paused), one hop, reason reclaim, not flagged yet" GET "/orders/$order/detail" - 200 'b.assigneeId==="'"$O_ADMIN"'"&&b.assignment.hops===1&&b.assignment.reason==="reclaim"&&b.assignment.flagged===false&&b.assignment.history[0].actorKind==="system"'
  backdate "$order"; emit_cli "$f" "The clock moved three days back again" "UPDATE cod_order SET assignedAt = now() - interval '3 days', lastTouchedAt = NULL WHERE id = <ORDER>" "UPDATE 1"
  run_reclaim "$f" "Run the reclaim task again"
  await_hops "$order" 2
  step "$f" "After the second run: back with Karim, two hops (the most allowed), flagged for a manager, three changes in the history" GET "/orders/$order/detail" - 200 'b.assigneeId==="'"$K_ADMIN"'"&&b.assignment.hops===2&&b.assignment.flagged===true&&b.assignment.history.length===3'
  RECLAIMED=$order
}

# --- assignment-isolation.md -------------------------------------------------------------------------------------
isolation_api() {
  local f="$out/api/assignment-isolation.md"
  begin "$f" "Another business: the second business's owner" "Every distribution table and every order read is scoped to the caller's business (ADR 0002): the second business has its own settings and rules, never sees the first business's members, and an order or rule of the first business is not found (404, or \`not-found\` for that order in a bulk call)."
  ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
  step "$f" "Its settings are the defaults, not the first business's evenly" GET /orders/assignment-settings - 200 'b.mode==="nobody"&&b.reclaimMinutes===null'
  step "$f" "Its rules: none" GET /orders/assignment-rules - 200 'b.length===0'
  step "$f" "Its summary: only its own members, no flagged order" GET /orders/assignment-settings/summary - 200 'b.members.length>=1&&b.members.every((m)=>m.administratorId!=="'"$O_ADMIN"'"&&m.administratorId!=="'"$K_ADMIN"'")&&b.flagged===0'
  step "$f" "Take the first business's order back: 200 with not-found for it, nothing written" POST /orders/assignee "$(assignee_body null "$RECLAIMED")" 200 'b.results[0].outcome==="not-found"'
  step "$f" "Hand it to the first business's member: 422 assignee-not-eligible" POST /orders/assignee "$(assignee_body "$K_ADMIN" "$RECLAIMED")" 422 'b.code==="distribution.assignee-not-eligible"'
  step "$f" "Update the first business's rule: 404 assignment-rule-not-found" PUT "/orders/assignment-rules/$RULE_BIG" "$(rule_json 'Hijack' true '{totalAbove:1}' "['$B_ADMIN']")" 404 'b.code==="distribution.assignment-rule-not-found"'
  step "$f" "Delete it: 404 assignment-rule-not-found" DELETE "/orders/assignment-rules/$RULE_BIG" - 404 'b.code==="distribution.assignment-rule-not-found"'
  step "$f" "Reorder with its id: 422 assignment-rule-order-mismatch" PUT /orders/assignment-rules/reorder "$(vars "{ids:['$RULE_BIG']}")" 422 'b.code==="distribution.assignment-rule-order-mismatch"'
  step "$f" "Save its own settings (in turn): 200" PUT /orders/assignment-settings "$(settings_body in-turn null 3)" 200 'b.mode==="in-turn"'
  ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
  step "$f" "The first business's settings are untouched (evenly, 60 minutes)" GET /orders/assignment-settings - 200 'b.mode==="evenly"&&b.reclaimMinutes===60'
  step "$f" "Its order is still Karim's, flagged" GET "/orders/$RECLAIMED/detail" - 200 'b.assigneeId==="'"$K_ADMIN"'"&&b.assignment.flagged===true'
}

# --- the screens' baseline ---------------------------------------------------------------------------------------
# The bulk Assign shot hands the three newest orders to Karim; before each browser run they are the owner's again, so
# every run sees the same loads and the same outcomes.
newest_three() { # the three newest placed orders, newest first
  local labels=(o7 o6 o5)
  [[ -n "$EN_ORDER" ]] && labels=(o8 o7 o6)
  printf '%s %s %s' "${ID_OF[${labels[0]}]}" "${ID_OF[${labels[1]}]}" "${ID_OF[${labels[2]}]}"
}
baseline_orders() {
  # shellcheck disable=SC2046 # the three ids are the words
  rest POST /orders/assignee "$(assignee_body "$O_ADMIN" $(newest_three))" "$owner" "$demo"; expect_status "baseline" 200
}
