# shellcheck shell=bash
# The synthetic orders of scripts/evidence/P4.S2.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh):
# 34 orders of the Arabic store placed through the api's signed intake (several wilayas, a returning buyer with two
# earlier orders, a duplicate pair, a bulk batch), moved through the order actions (confirm, cancel, schedule), and
# then three things the product cannot do yet without a carrier or the assignment session: the dispatched, delivered and
# returned states, the assignee and the creation times are written to the read model with SQL, and `order_counter` is
# re-counted from the rows, so the tab counts stay equal to the rows per tab. 520 more rows of the English store
# (copies of one placed order) make its export a queued job (above 500 rows). Uses the driver's helpers and variables.

SEED_IP=192.0.2.88
SEED_ADDRESS='Cite des Annassers bloc 4'
SEED_DEVICE=200
RET_PHONE=0661234567
DUP_PHONE=0771987654
CLONE_ROWS=520
SEED_PLACES_WANTED=6
SEED_HOURS_STEP=7
# Wilayas tried in order; the first SEED_PLACES_WANTED whose quote is available are used.
SEED_WILAYA_CANDIDATES=(16 31 25 09 06 19 15 05 13 35 21 23)
SEED_NAMES=('Amina Benali' 'أحمد بن علي' 'Karim Haddad' 'سارة بوعلام' 'Yacine Meziane' 'Lina Cherif' 'محمد الأمين' 'Nadia Boudiaf'
  'Samir Kaci' 'فاطمة الزهراء' 'Walid Hamidi' 'Meriem Saadi' 'Redouane Belkacem' 'إيمان خليفي' 'Omar Tebboune' 'Soraya Mansouri'
  'Bilal Ferhat' 'خديجة مرابط' 'Hakim Slimani' 'Rania Ouali' 'Anis Zerrouki' 'نور الهدى' 'Farid Amrani' 'Sabrina Lakhdar'
  'Mounir Hadjadj' 'ليلى بن عمار' 'Tarek Bensalah' 'Djamila Rahmani' 'Imad Guerroudj' 'هدى بلقاسم' 'Zakaria Mokrani' 'Chaima Yahiaoui'
  'Nabil Rezig' 'مريم بوزيد' 'Adel Khelifi' 'Souad Medjahed')
# Role of each order, oldest first; the last four are the bulk batch (the four newest rows of the All tab).
SEED_ROLES=(ret1 ret2 cancel1 cancel2 delivered1 delivered2 returned1 shipped1 confirmed1 confirmed2 confirmed3 confirmed4
  confirmed5 confirmed6 scheduled1 scheduled2 scheduled3 dupA dupB pending1 pending2 pending3 pending4 pending5 pending6
  pending7 pending8 pending9 pending10 ret3 batch1 batch2 batch3 batchX)
declare -A TRACK_OF=() ID_OF=()
place_codes=() place_towns=()

phone_of() { printf '0%d%08d' $((5 + $1 % 3)) $(((31415926 + $1 * 2718281) % 100000000)); }
future_iso() { node -e 'console.log(new Date(Date.now() + Number(process.argv[1]) * 86400000).toISOString())' "$1"; }
quote_cart() { # quote_cart <variant> <wilaya> <town> <phone-e164>
  vars "{lines:[{variantId:'$1',quantity:1}],destination:{provinceCode:'$2',townOns:'$3',stopdesk:false},phone:'$4'}"
}

# discover_places: the wilayas the demo store can quote, with one home-delivery commune each; Algiers always first.
discover_places() {
  local code town
  place_codes=("$ALGIERS") place_towns=("$desk_town")
  for code in "${SEED_WILAYA_CANDIDATES[@]}"; do
    ((${#place_codes[@]} >= SEED_PLACES_WANTED)) && break
    [[ "$code" == "$ALGIERS" ]] && continue
    reset_limits
    api_get "/store/provinces/code/$code?storeId=$demo_store" "$demo_store"
    [[ "$status" == 200 ]] || continue
    town=$(js 'String((b.towns.find((t)=>t.isHomeDelivery)||{}).codeOns ?? "")' "$work/b")
    [[ "$town" =~ ^[0-9]+$ ]] || continue
    api_post /store/cart-quote "$demo_store" "$(quote_cart "$ar_variant" "$code" "$town" "$BUYER_E164")" "$SEED_IP"
    [[ "$status" == 200 && "$(js 'b.available===true' "$work/b")" == true ]] || continue
    place_codes+=("$code") place_towns+=("$town")
  done
  ((${#place_codes[@]} >= 4)) || fail "only ${#place_codes[@]} wilayas can be quoted: ${place_codes[*]}"
}

# place_seed <store-id> <variant> <name> <phone> <place-index> -> TRACK
place_seed() {
  local store=$1 variant=$2 name=$3 phone=$4 slot=$5 code town token
  code=${place_codes[$((slot % ${#place_codes[@]}))]} town=${place_towns[$((slot % ${#place_towns[@]}))]}
  SEED_DEVICE=$((SEED_DEVICE + 1))
  reset_limits
  api_post /store/cart-quote "$store" "$(quote_cart "$variant" "$code" "$town" "$(e164_of "$phone")")" "$SEED_IP"
  expect_status "quote for $name" 200
  assert_js "quote for $name" 'b.available===true&&typeof b.quoteToken==="string"' "$work/b"
  token=$(js 'b.quoteToken' "$work/b"); quote_tokens+=("$token")
  api_post /store/orders "$store" "$(vars "{quoteToken:'$token',stopdesk:false,codes:[],deviceId:'$(device_id "$SEED_DEVICE")',pageMs:42000,formMs:31000,overweightFeeShown:0,orderClient:{name:'$name',phone:'$phone',provinceCode:'$code',townOns:'$town',address:'$SEED_ADDRESS'},orderItems:[{variantId:'$variant',quantity:1}]}")" "$SEED_IP"
  expect_status "order of $name" 201
  TRACK=$(js 'b.track' "$work/b")
  [[ "$TRACK" =~ ^#?[0-9]+$ ]] || fail "the order of $name was held, not placed (track $TRACK)"
}

# seed_order <role> <name-index> <phone> <variant-index> <place-index>
seed_order() {
  place_seed "$demo_store" "${ar_variants[$4]}" "${SEED_NAMES[$2]}" "$3" "$5"
  TRACK_OF[$1]=$TRACK
}

ids_of() { local role out=""; for role in "$@"; do out+="${out:+,}${ID_OF[$role]}"; done; printf '%s' "$out"; }
sql() { psql_value "$1" >/dev/null || fail "SQL failed: $1"; }

place_all_orders() {
  local role i=0 phone variant=0 slot name
  for role in "${SEED_ROLES[@]}"; do
    phone=$(phone_of "$i") variant=$((i % 2)) slot=$((i % ${#place_codes[@]})) name=$((i % ${#SEED_NAMES[@]}))
    # A returning buyer and a duplicate pair are the same person each time.
    case $role in
      ret1 | ret2) phone=$RET_PHONE variant=1 slot=0 name=0 ;;
      ret3) phone=$RET_PHONE variant=0 slot=0 name=0 ;;
      dupA | dupB) phone=$DUP_PHONE variant=0 slot=1 name=5 ;;
    esac
    seed_order "$role" "$name" "$phone" "$variant" "$slot"
    i=$((i + 1))
  done
  ((${#TRACK_OF[@]} == ${#SEED_ROLES[@]})) || fail "placed ${#TRACK_OF[@]} of ${#SEED_ROLES[@]} orders"
}

# ids_by_number: the public ids of the placed orders, read from the owner's own list.
read_ids() {
  local role
  rest GET "/orders?tab=all&limit=100&storeIds=$demo_store" - "$owner" "$demo"; expect_status "ids" 200
  for role in "${SEED_ROLES[@]}"; do
    ID_OF[$role]=$(T="${TRACK_OF[$role]}" js 'b.items.find((i)=>String(i.orderNumber).replace("#","")===process.env.T.replace("#","")).id' "$work/b")
    [[ "${ID_OF[$role]}" =~ ^[0-9]+$ ]] || fail "order ${TRACK_OF[$role]} ($role) is not in the list"
  done
}

move_orders() {
  local role n=0
  for role in ret1 ret2 delivered1 delivered2 returned1 shipped1 confirmed1 confirmed2 confirmed3 confirmed4 confirmed5 confirmed6 batchX; do
    rest PATCH "/orders/${ID_OF[$role]}" '{"status":"confirmed"}' "$owner" "$demo"; expect_status "confirm $role" 200
  done
  for role in cancel1 cancel2; do
    rest PATCH "/orders/${ID_OF[$role]}" '{"status":"canceled"}' "$owner" "$demo"; expect_status "cancel $role" 200
  done
  for role in scheduled1 scheduled2 scheduled3; do
    n=$((n + 1))
    rest POST "/orders/schedule/${ID_OF[$role]}" "{\"scheduleDate\":\"$(future_iso "$n")\"}" "$owner" "$demo"; expect_status "schedule $role" 200
  done
}

# set_read_model: what no product path writes yet (a carrier, P5; assignment, P4.S4), then the counters re-counted.
set_read_model() {
  local admin hours=() values="" role i=0 total=${#SEED_ROLES[@]}
  admin=$(psql_value "SELECT id FROM administrator WHERE \"emailAddress\"='$OWNER' ORDER BY id LIMIT 1")
  [[ "$admin" =~ ^[0-9]+$ ]] || fail "no administrator for $OWNER"
  ADMIN_ID=$admin
  for role in "${SEED_ROLES[@]}"; do
    i=$((i + 1))
    values+="${values:+,}(${ID_OF[$role]},$(((total - i) * SEED_HOURS_STEP + 1)))"
  done
  sql "UPDATE cod_order o SET \"createdAt\" = now() - (v.h::text || ' hours')::interval, \"statusSince\" = now() - (v.h::text || ' hours')::interval FROM (VALUES $values) AS v(id, h) WHERE o.id = v.id"
  sql "UPDATE cod_order SET status = 'Delivered' WHERE id IN ($(ids_of ret1 delivered1 delivered2 batchX))"
  sql "UPDATE cod_order SET status = 'Returned' WHERE id IN ($(ids_of returned1))"
  sql "UPDATE cod_order SET status = 'Shipped' WHERE id IN ($(ids_of shipped1))"
  sql "UPDATE cod_order SET \"assigneeId\" = $admin WHERE id IN ($(ids_of confirmed1 confirmed2 confirmed3 scheduled1 pending1 pending2 pending3))"
}

# resync_counters: order_counter equals the rows per (store, status), as the intake's own upserts keep it.
resync_counters() {
  sql "UPDATE order_counter SET count = 0"
  sql "INSERT INTO order_counter (id, \"businessId\", \"storeId\", status, count) SELECT (extract(epoch FROM clock_timestamp()) * 1000000)::bigint * 1000 + row_number() OVER (), \"businessId\", \"storeId\", status, count(*) FROM cod_order GROUP BY \"businessId\", \"storeId\", status ON CONFLICT (\"businessId\", \"storeId\", status) DO UPDATE SET count = EXCLUDED.count"
}

# clone_english_orders: one placed English-store order plus CLONE_ROWS copies, each with its own id, number and phone,
# older than every real order; the export of that store is then above the 500 rows a request may write.
clone_english_orders() {
  local seed_id
  place_seed "$en_store" "$en_variant" 'Karim Bouzid' "$(phone_of 90)" 0
  seed_id=$(psql_value "SELECT id FROM cod_order WHERE \"storeId\" = $en_store ORDER BY id LIMIT 1")
  [[ "$seed_id" =~ ^[0-9]+$ ]] || fail "no English-store order to copy"
  sql "INSERT INTO cod_order SELECT (s.r).* FROM (SELECT jsonb_populate_record(NULL::cod_order, to_jsonb(c) || jsonb_build_object('id', (c.id + g)::text, 'orderId', (c.\"orderId\"::numeric + 1000000 + g)::text, 'orderNumber', '#' || (70000000 + g)::text, 'quoteHash', NULL::text, 'phoneE164', '+2135' || lpad((1000000 + (g * 7919) % 90000000)::text, 8, '0'), 'customerName', 'Client ' || g::text, 'createdAt', c.\"createdAt\" - ((g + 60 * 24)::text || ' minutes')::interval, 'statusSince', c.\"createdAt\" - ((g + 60 * 24)::text || ' minutes')::interval)) AS r FROM cod_order c, generate_series(1, $CLONE_ROWS) g WHERE c.id = $seed_id) s"
}

# seed_orders: everything above, then the facts the browser script needs.
seed_orders() {
  ar_variants=("$ar_variant" "$(js 'b.variants[1].id' "$work/ar-product.json")")
  discover_places
  place_all_orders
  read_ids
  move_orders
  set_read_model
  clone_english_orders
  resync_counters
  reset_limits
}
