# shellcheck shell=bash
# The API part of scripts/evidence/P4.S5b.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): five pairs of
# pending duplicates of the Arabic store, each placed through the api's signed intake (the older order one piece, the newer
# two, one buyer phone per pair), then the merge endpoint on the last pair as the demo owner: the list flagging both
# orders, a member without `orders.cancel` (403), the other business's owner (404), the merge (200), the cancelled twin, the
# kept order's detail and timeline, the list with no flag, and a second merge of the cancelled order (409). The other four
# pairs are left untouched for the screens, one per language and width (each screen run merges its own). Uses the
# driver's helpers and variables (owner, second_owner, demo, second, demo_store, out, work, api, ar_variant) and sets
# PAIRS_JSON (the file the screens read).

ORDER_IP=192.0.2.72
PAIR_COUNT=5
API_PAIR=5
LIMITED_ORDERS_MEMBER=orders@demo.example.test

# shellcheck source=lib/p4-rest.sh
. scripts/evidence/lib/p4-rest.sh

# --- the pairs --------------------------------------------------------------------------------------------------
pair_phone() { printf '05551234%02d' "$1"; }
Q_COD_IDS='query ($first: Int) { codOrders(first: $first) { items { id orderNumber } } }'
# place_for <pair> <device-number> <quantity> -> ORDER_ID: one pending order of the Arabic store for the pair's buyer
# phone, through the api's intake, signed; its public id read from the owner's codOrders page.
place_for() {
  local local_phone e164 token track
  local_phone=$(pair_phone "$1"); e164="+213${local_phone#0}"
  reset_limits
  api_post /store/cart-quote "$demo_store" "$(BUYER_E164=$e164 cart_body "$ar_variant" "$3")" "$ORDER_IP"; expect_status "cart quote $1" 200
  assert_js "cart quote $1" 'b.available===true&&typeof b.quoteToken==="string"' "$work/b"
  token=$(js 'b.quoteToken' "$work/b"); quote_tokens+=("$token")
  api_post /store/orders "$demo_store" "$(BUYER_PHONE=$local_phone draft "$token" "$2" "$3")" "$ORDER_IP"; expect_status "place order $2" 201
  track=$(js 'b.track' "$work/b")
  [[ "$track" =~ ^#?[0-9]+$ ]] || fail "order $2 was held (no number): $(command head -c 300 "$work/b")"
  gql "$Q_COD_IDS" '{"first":100}' "$owner" "$demo"; expect_ok "codOrders ids"
  ORDER_ID=$(TRACK=$track js 'b.data.codOrders.items.find((i)=>String(i.orderNumber).replace("#","")===process.env.TRACK.replace("#","")).id' "$work/b")
  [[ -n "$ORDER_ID" && "$ORDER_ID" != undefined ]] || fail "order $track is not in codOrders"
}

declare -a OLDER=() NEWER=()
for n in $(seq 1 "$PAIR_COUNT"); do
  place_for "$n" $((300 + 2 * n)) 1; OLDER[n]=$ORDER_ID
  sleep 1 # the first order of a pair must be the older one: the merge keeps it
  place_for "$n" $((301 + 2 * n)) 2; NEWER[n]=$ORDER_ID
done
older=${OLDER[$API_PAIR]} newer=${NEWER[$API_PAIR]} phone=$(pair_phone "$API_PAIR")

# The screens' pairs, named by the screens' own loop: viewport first, then language.
export PAIRS_JSON=$work/pairs.json
node -e '
const [desktopAr, desktopEn, mobileAr, mobileEn] = [1, 2, 3, 4];
const phone = (n) => `05551234${String(n).padStart(2, "0")}`;
const older = process.argv.slice(1);
const pair = (n) => ({ phone: phone(n), keptId: older[n - 1] });
require("fs").writeFileSync(process.env.PAIRS_JSON, JSON.stringify({
  "desktop-ar": pair(desktopAr), "desktop-en": pair(desktopEn), "mobile-ar": pair(mobileAr), "mobile-en": pair(mobileEn),
}));' "${OLDER[@]:1}"

# --- order-merge.md ---------------------------------------------------------------------------------------------
f="$out/api/order-merge.md"
begin "$f" "Merge duplicate orders: POST /orders/:id/merge" "\`POST /orders/:id/merge\` (D4807) takes the public id of a pending order flagged as a duplicate and merges it with its oldest pending twin the caller reaches (same store, phone and a shared variant, within the duplicate window): the older order is kept, takes both orders' lines and is re-priced by the server (ADR 0004); the other is cancelled by the system (reason group \`merged\`, no reason policy) and both timelines get a link row. No body, no \`Idempotency-Key\`: a double click is refused, not repeated. \`orders.edit\` and \`orders.cancel\` on the order's store. The buyer here is one made-up phone, \`$phone\`."
step "$f" "The list before: both orders of the pair are flagged duplicates (newest first)" GET "/orders?tab=all&q=$phone" - 200 "b.items.length===2&&b.items.every((i)=>i.isDuplicate===true&&/pending/i.test(i.status))&&b.items[0].id==='$newer'&&b.items[1].id==='$older'"
step "$f" "The older order: one piece" GET "/orders/$older/detail" - 200 'b.status==="pending"&&b.items.filter((i)=>i.kind==="cart").reduce((s,i)=>s+i.quantity,0)===1'
older_total=$(js 'b.totals.total' "$work/b")
step "$f" "The newer order: two pieces" GET "/orders/$newer/detail" - 200 'b.status==="pending"&&b.items.filter((i)=>i.kind==="cart").reduce((s,i)=>s+i.quantity,0)===2'

# --- order-merge-refusals.md ------------------------------------------------------------------------------------
# Before the merge, so each refusal is seen on an order that is still pending and changes nothing.
f="$out/api/order-merge-refusals.md"
begin "$f" "Who may not merge (ADR 0002)" "The merge needs \`orders.cancel\` as well as \`orders.items.edit\`, because it cancels one order. A member with \`orders.items.edit\` but not \`orders.cancel\` anywhere is refused before any order is read (403); an order of another business is the same 404 an unknown id gets. Nothing is written in either case."
ROLE_FIELDS='id name permissionCount areaLevels { area level }'
Q_ROLES="query { businessRoles { $ROLE_FIELDS } }"
Q_CREATE="mutation (\$input: CreateBusinessRoleInput!) { createBusinessRole(input: \$input) { $ROLE_FIELDS } }"
Q_DELETE='mutation ($id: String!) { deleteBusinessRole(id: $id) { success } }'
Q_SET_MEMBER='mutation ($input: SetMemberAccessInput!) { setMemberAccess(input: $input) { administratorId roles { id name } storeAccess storeIds } }'
orders_admin=$(psql_value "select id from administrator where \"emailAddress\" = '$LIMITED_ORDERS_MEMBER'" | command tr -d '\r\n')
[[ "$orders_admin" =~ ^[0-9]+$ ]] || fail "the orders member is missing from the seed"
gql "$Q_ROLES" '{}' "$owner" "$demo"; expect_ok roles
clerk_role=$(js "b.data.businessRoles.find((r)=>r.name==='Demo orders clerk').id" "$work/b")
# The orders area's "Full" level holds every key of the area, orders.cancel included; "View" plus the one edit grant does not.
gql "$Q_CREATE" "$(vars "{input:{name:'Orders editor without cancel',areaLevels:[{area:'orders',level:'view'}],grants:['orders.items.edit']}}")" "$owner" "$demo"; expect_ok "create role"
editor_role=$(js 'b.data.createBusinessRole.id' "$work/b")
assert_js "the role" 'b.data.createBusinessRole.permissionCount>0' "$work/b"
remember_id ROLE_EDITOR "$editor_role"
gql "$Q_SET_MEMBER" "$(vars "{input:{administratorId:'$orders_admin',roleIds:['$editor_role'],storeAccess:'all',storeIds:[]}}")" "$owner" "$demo"; expect_ok "assign role"
reset_limits
login "$LIMITED_ORDERS_MEMBER"; orders_member=$LAST_TOKEN
ACTOR_SESSION=$orders_member ACTOR_CHANNEL=$demo
step "$f" "A member with orders.items.edit and no orders.cancel merges the newer order: 403, nothing written" POST "/orders/$newer/merge" - 403
ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
step "$f" "The pair is untouched: both still pending" GET "/orders?tab=all&q=$phone" - 200 "b.items.length===2&&b.items.every((i)=>/pending/i.test(i.status))"
# Put the seed's member back as it was.
gql "$Q_SET_MEMBER" "$(vars "{input:{administratorId:'$orders_admin',roleIds:['$clerk_role'],storeAccess:'all',storeIds:[]}}")" "$owner" "$demo"; expect_ok "restore member"
gql "$Q_DELETE" "$(vars "{id:'$editor_role'}")" "$owner" "$demo"; expect_ok "delete role"
ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
step "$f" "The other business's owner merges the newer order: 404 order-not-found" POST "/orders/$newer/merge" - 404 'b.code==="order-ops.order-not-found"'
step "$f" "Their own list of orders: none of the first business's" GET "/orders?tab=all&q=$phone" - 200 'b.items.length===0'
ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo

# --- order-merge.md (continued): the merge ----------------------------------------------------------------------
f="$out/api/order-merge.md"
step "$f" "Merge the newer order: 200, the older one kept with both orders' pieces and the server's total" POST "/orders/$newer/merge" - 200 "b.keptId==='$older'&&b.mergedId==='$newer'&&b.keptNumber!==b.mergedNumber&&b.preview.lines.reduce((s,l)=>s+l.quantity,0)===3&&b.preview.after.total>$older_total"
merged_total=$(js 'b.preview.after.total' "$work/b")
step "$f" "The kept order: three pieces, the previewed total, still pending" GET "/orders/$older/detail" - 200 "b.status==='pending'&&b.items.filter((i)=>i.kind==='cart').reduce((s,i)=>s+i.quantity,0)===3&&b.totals.total===$merged_total"
step "$f" "The merged order: cancelled by the system" GET "/orders/$newer/detail" - 200 'b.status!=="pending"&&/cancel/i.test(b.status)'
step "$f" "The kept order's timeline: a row linking to the merged order" GET "/orders/$older/timeline" - 200 'b.events.some((e)=>typeof e.mergedWith==="string")'
step "$f" "The merged order's timeline: a row linking back to the kept one" GET "/orders/$newer/timeline" - 200 'b.events.some((e)=>typeof e.mergedWith==="string")'
step "$f" "The list after: one pending order, one cancelled, no duplicate flag" GET "/orders?tab=all&q=$phone" - 200 "b.items.length===2&&b.items.every((i)=>i.isDuplicate===false)&&b.items.filter((i)=>/pending/i.test(i.status)).length===1&&b.items.find((i)=>i.id==='$newer').status.toLowerCase()!=='pending'"
step "$f" "Merge the cancelled order again: 409 order-merge-not-pending, nothing written" POST "/orders/$newer/merge" - 409 'b.code==="order-ops.order-merge-not-pending"'
step "$f" "Merge the kept order: 409 order-merge-no-twin (its twin is cancelled)" POST "/orders/$older/merge" - 409 'b.code==="order-ops.order-merge-no-twin"'
