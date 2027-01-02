# shellcheck shell=bash
# The API part of scripts/evidence/P5.S2.sh: seeds dispatched parcels in every stage and records one transcript per
# tracking endpoint. Defines seed_parcels, tracking_api and page_check.
# shortcut: people, orders and REST helpers come from P5.S1-api.sh, which only defines functions when sourced.
# shellcheck source=P5.S1-api.sh
. scripts/evidence/P5.S1-api.sh

JOB_WAIT_SECONDS=240
LABEL_DPI=200
NOTE_EVENT_ID=8000000000000000001
BATCH_ID=8000000000000000002
declare -A IDS=() NUMBERS=()

# parcel_order <key> <name> <address> [note]: a Confirmed order of the demo store, of ORDER_UNITS units (1 by default).
parcel_order() {
  local key=$1 body total
  body=$(S="$demo_store" N="$2" A="$3" T="${4:-}" V="$ar_variant" Q="${ORDER_UNITS:-1}" X="${ALSO_VARIANT:-}" P="+21355501$(printf '%04d' "${#IDS[@]}")" node -e 'const e=process.env; console.log(JSON.stringify({storeId:e.S,orderClient:{name:e.N,phone:e.P,wilayaCode:"16",communeOns:"1601",address:e.A,deliveryType:"home",...(e.T?{note:e.T}:{})},orderItems:[{variantId:e.V,quantity:Number(e.Q)},...(e.X?[{variantId:e.X,quantity:1}]:[])]}))')
  rest POST /orders/quote "$body" "$owner" "$demo"; expect_status "quote $key" 200
  total=$(js 'b.total' "$work/b")
  status=$(curl -sS -X POST -D "$work/h" -o "$work/b" --max-time 30 -H "$json" -H "Authorization: Bearer $owner" \
    -H "vendure-token: $demo" -H "Idempotency-Key: $(command cat /proc/sys/kernel/random/uuid)" \
    --data "$(B="$body" T="$total" node -e 'console.log(JSON.stringify({...JSON.parse(process.env.B),expectedTotal:Number(process.env.T)}))')" \
    -w '%{http_code}' "$api/orders") || status=000
  [[ "$status" =~ ^20 ]] || fail "create order $key: HTTP $status $(command head -c 800 "$work/b")"
  IDS[$key]=$(js 'b.id' "$work/b"); NUMBERS[$key]=$(js 'b.orderNumber' "$work/b")
  rest POST "/orders/confirm/${IDS[$key]}" '{}' "$owner" "$demo"
  [[ "$status" =~ ^20 ]] || fail "confirm $key: HTTP $status"
}

move() { # move <key> <stage...>: by hand, one history entry each
  local key=$1 stage
  shift
  for stage in "$@"; do
    rest PATCH "/orders/tracking/${IDS[$key]}" "{\"trackingStatus\":\"$stage\"}" "$owner" "$demo"
    expect_status "$key to $stage" 200
  done
}

ids_body() { local k out=(); for k in "$@"; do out+=("${IDS[$k]}"); done; printf '{"ids":%s}' "$(ids_json "${out[@]}")"; }

# run_sql <statement>: must touch exactly one row.
run_sql() { local done; done=$(sql_one "$1"); [[ "$done" == 'UPDATE 1' || "$done" == 'INSERT 0 1' ]] || fail "plant: $done: $1"; }

seed_parcels() {
  rest POST /delivery/carriers "$(connect_body 'Centre courier' "$courier")" "$owner" "$demo"; expect_status connect 201
  account=$(js 'b.id' "$work/b"); remember_id ACCOUNT "$account"
  reset_limits
  parcel_order deliver 'Nour Belaid' '1 Rue Didouche Mourad'
  parcel_order return 'Karim Messaoudi' '14 Boulevard Zirout Youcef'
  parcel_order disagree 'Samia Kaci' '3 Cité des Pins'
  parcel_order leftopen 'Nadia Cherif' '27 Rue Larbi Ben M’hidi'
  parcel_order awaiting 'Omar Brahimi' 'Lotissement 5, villa 12'
  parcel_order desk 'ليلى شريف' 'شارع العربي بن مهيدي 22'
  parcel_order transit 'Yacine Haddad' '8 Rue des Frères Bouadou'
  parcel_order province 'سفيان مرابط' 'حي 500 مسكن، عمارة 7'
  parcel_order delivery 'Amel Zerrouki' '2 Chemin Cheikh Bachir'
  parcel_order suspended 'Rachid Ouali' '40 Rue Hassiba Ben Bouali'
  parcel_order failed 'هاجر بوعلام' 'تعاونية النور، رقم 9'
  parcel_order returning 'Walid Ferhat' '11 Avenue Pasteur'
  reset_limits
  parcel_order long 'Mohamed Abderrahmane Benyoucef-Khelladi محمد عبد الرحمن بن يوسف الخلادي' \
    'Résidence les Jardins de la Méditerranée, bâtiment C, escalier 4, 7ème étage porte 28, derrière la nouvelle polyclinique — حي الأمير عبد القادر، بالقرب من المسجد الكبير ومحطة الترامواي، الطابق السابع' \
    'Appeler avant de venir, deux fois si nécessaire. يرجى الاتصال قبل المجيء وعدم ترك الطرد عند الجيران مهما كان السبب، شكرا جزيلا. Code porte 4521B.'
  parcel_order arabic 'أمينة بن علي' 'حي 1 نوفمبر، عمارة ب، الطابق الثالث' 'الرجاء الاتصال قبل التسليم'
  parcel_order undispatch 'Lina Toumi' '6 Rue Ahmed Zabana'
  reset_limits
  local all=() k
  for k in "${!IDS[@]}"; do all+=("${IDS[$k]}"); done
  rest POST /orders/dispatch "$(dispatch_body "$account" "${all[@]}")" "$owner" "$demo"; expect_status dispatch 202
  wait_batch "$(js 'b.dispatchBatchId' "$work/b")"
  assert_js "all dispatched" "b.dispatchedOrders.length===${#all[@]}" "$work/b"
  move awaiting awaiting-validation
  move desk in-desk
  move province in-desk in-transit arrived-at-province
  move delivery in-desk in-transit arrived-at-province out-for-delivery
  move suspended in-transit suspended
  move failed out-for-delivery delivery-failed
  move returning delivery-failed returning
  reset_limits
}

customer_of() { # customer_of <name>: the projected customer's id, once the worker has it
  local deadline=$((SECONDS + JOB_WAIT_SECONDS))
  while :; do
    rest GET "/customers?search=${1// /%20}" - "$owner" "$demo"; expect_status "search" 200
    [[ "$(js 'b.total' "$work/b")" == 1 ]] && break
    ((SECONDS < deadline)) || fail "no customer $1"
    sleep 2
  done
  js 'b.items[0].id' "$work/b"
}

# left_open <key>: its parcel is delivered, its order as a fulfilment marked by hand before it shipped leaves it (#636).
left_open() {
  rest POST "/orders/deliver/${IDS[$1]}" - "$owner" "$demo"; expect_status "deliver $1" 201
  run_sql "UPDATE \"order\" SET state = 'Confirmed' WHERE id = (SELECT \"orderId\" FROM cod_order WHERE id = ${IDS[$1]})"
  run_sql "UPDATE payment SET state = 'Authorized' WHERE \"orderId\" = (SELECT \"orderId\" FROM cod_order WHERE id = ${IDS[$1]})"
  run_sql "UPDATE cod_order SET status = 'Confirmed' WHERE id = ${IDS[$1]}"
}

plant_facts() {
  local k
  # The two warnings of a parcel taken over (issue 662), which only a lost carrier answer brings about.
  run_sql "UPDATE parcel SET \"reasonDetail\" = 'outdated' WHERE \"codOrderId\" = ${IDS[desk]}"
  run_sql "UPDATE parcel SET \"reasonDetail\" = 'orderNotShipped' WHERE \"codOrderId\" = ${IDS[province]}"
  for k in transit suspended; do
    run_sql "UPDATE cod_order SET \"lateSince\" = now() - interval '1 day', \"trackingStatusSince\" = now() - interval '4 days' WHERE id = ${IDS[$k]}"
    run_sql "UPDATE parcel SET \"dispatchedAt\" = now() - interval '6 days' WHERE \"codOrderId\" = ${IDS[$k]}"
  done
  run_sql "UPDATE cod_order SET \"rawTrackingStatus\" = 'Client injoignable' WHERE id = ${IDS[suspended]}"
  run_sql "INSERT INTO parcel_event (\"businessId\",\"storeId\",\"recordedAt\",id,\"parcelId\",\"codOrderId\",kind,\"occurredAt\",source,note,\"driverPhone\") SELECT \"businessId\",\"storeId\",now(),$NOTE_EVENT_ID,id,\"codOrderId\",'note',now(),'carrier','الزبون لا يرد، سأعيد المحاولة غدا صباحا','+213661000001' FROM parcel WHERE \"codOrderId\" = ${IDS[delivery]}"
  run_sql "UPDATE cod_order SET \"hasCourierNotes\" = true WHERE id = ${IDS[delivery]}"
}

# transcript <file> <title> <method> <path> <body|-> <status> [session channel]
transcript() {
  local f="$out/api/$1.md"
  rest "$3" "$4" "$5" "${7:-$owner}" "${8:-$demo}"; expect_status "$2" "$6"
  emit_rest "$f" "$2" "$3" "$4" "$5"
}
foreign() { transcript "$1" "$2" "$3" "$4" "$5" "$6" "$second_owner" "$second"; }

status_api() {
  begin "$out/api/status.md" "PATCH /orders/tracking/:id" "Sets the stage of a parcel whose carrier reports none (\`tracking.update\`)."
  transcript status "In the desk to in transit" PATCH "/orders/tracking/${IDS[transit]}" '{"trackingStatus":"in-transit"}' 200
  transcript status "A final stage is refused here: 422" PATCH "/orders/tracking/${IDS[transit]}" '{"trackingStatus":"delivered"}' 422
  foreign status "Another business's parcel: 404" PATCH "/orders/tracking/${IDS[transit]}" '{"trackingStatus":"in-transit"}' 404
  begin "$out/api/deliver.md" "POST /orders/deliver/:id" "Delivered and paid, for good (\`orders.mark-delivered\`)."
  transcript deliver "Deliver" POST "/orders/deliver/${IDS[deliver]}" - 201
  transcript deliver "Again: nothing moves a finished parcel" POST "/orders/deliver/${IDS[deliver]}" - 409
  foreign deliver "Another business's parcel: 404" POST "/orders/deliver/${IDS[transit]}" - 404
  left_open leftopen
  transcript deliver "An order left Confirmed though its parcel is delivered follows it" POST "/orders/deliver/${IDS[leftopen]}" - 201
  assert_js "left open" 'b.status==="Delivered"&&b.canCloseOrder===false' "$work/b"
  local paid; paid=$(sql_one "SELECT state FROM payment WHERE \"orderId\" = (SELECT \"orderId\" FROM cod_order WHERE id = ${IDS[leftopen]})")
  [[ "$paid" == Settled ]] || fail "the cash of the closed order is '$paid'"
  begin "$out/api/return.md" "POST /orders/return/:id" "The parcel came back: the order is Returned and restocked."
  transcript return "Return" POST "/orders/return/${IDS[return]}" - 201
  foreign return "Another business's parcel: 404" POST "/orders/return/${IDS[transit]}" - 404
}

label_status_api() {
  rest POST /custom-status '{"kind":"label","name":"زبون مهم","color":"purple"}' "$owner" "$demo"; expect_status "label status" 201
  local label; label=$(js 'b.id' "$work/b"); remember_id LABEL "$label"
  rest PUT /order-settings '{"requireCancelReason":false,"useLabelStatuses":true}' "$owner" "$demo"; expect_status settings 200
  local body; body=$(ids_body transit province | command sed "s/}$/,\"statusId\":\"$label\"}/")
  begin "$out/api/label-status.md" "PUT /orders/tracking/label-status" "The business's own label on dispatched parcels; a null status clears it."
  transcript label-status "Label two parcels" PUT /orders/tracking/label-status "$body" 200
  foreign label-status "Another business: 404, nothing written" PUT /orders/tracking/label-status "$body" 404
}

read_api() {
  local q="view=all&storeIds=$demo_store"
  begin "$out/api/list.md" "GET /orders/tracking" "A keyset page, newest dispatch first."
  transcript list "Late parcels only" GET "/orders/tracking?$q&late=1" - 200
  assert_js late 'b.items.length===2&&b.items.every((r)=>r.late)' "$work/b"
  transcript list "Delivered, awaiting payment" GET "/orders/tracking?view=delivered&storeIds=$demo_store&payout=awaiting" - 200
  foreign list "The other business's owner sees none of them" GET "/orders/tracking?view=all" - 200
  assert_js "foreign list" 'b.items.length===0' "$work/b"
  begin "$out/api/counts.md" "GET /orders/tracking/counts" "Each tab's count within the other filters."
  transcript counts "The five tabs" GET "/orders/tracking/counts?storeIds=$demo_store" - 200
  foreign counts "The other business's owner: zeros" GET /orders/tracking/counts - 200
  assert_js "foreign counts" 'b.every((c)=>c.count===0)' "$work/b"
  begin "$out/api/detail.md" "GET /orders/tracking/:id" "One parcel: the row, address, history, notes and what may be done."
  transcript detail "A parcel out for delivery with a courier's note" GET "/orders/tracking/${IDS[delivery]}" - 200
  assert_js detail 'b.notes.length===1&&b.history.length>=4' "$work/b"
  foreign detail "Another business's parcel: 404" GET "/orders/tracking/${IDS[delivery]}" - 404
}

# A finished refresh batch of the owner's, planted: a networkless carrier never queues one.
batch_api() {
  gql 'query { activeAdministrator { id } }' '{}' "$owner" "$demo"; expect_ok "me"
  local me; me=$(js 'b.data.activeAdministrator.id' "$work/b")
  run_sql "INSERT INTO parcel_action (\"businessId\",\"storeId\",id,\"batchId\",\"groupId\",\"parcelId\",\"carrierAccountId\",kind,status,attempts,\"requestedById\",\"createdAt\",\"settledAt\") SELECT \"businessId\",\"storeId\",$BATCH_ID,$BATCH_ID,$BATCH_ID,id,\"carrierAccountId\",'refresh','done',1,$me,now(),now() FROM parcel WHERE \"codOrderId\" = ${IDS[transit]}"
  begin "$out/api/actions-batch.md" "GET /orders/tracking/actions/:batchId" "Where a batch stands, for its requester only. The batch is planted by SQL: the Private Courier has no network, so no request of this run queued one."
  transcript actions-batch "The requester's finished batch" GET "/orders/tracking/actions/$BATCH_ID" - 200
  foreign actions-batch "Another business: 404" GET "/orders/tracking/actions/$BATCH_ID" - 404
}

actions_api() {
  begin "$out/api/undispatch.md" "POST /orders/undispatch" "Takes parcels back before they leave; the order is Confirmed again (\`orders.dispatch\`)."
  foreign undispatch "Another business: each order not found" POST /orders/undispatch "$(ids_body undispatch)" 202
  assert_js "foreign undispatch" 'b.results[0].code==="tracking.parcel-not-found"' "$work/b"
  transcript undispatch "One to take back and one already on the road" POST /orders/undispatch "$(ids_body undispatch delivery)" 202
  assert_js undispatch 'b.results[0].status==="done"&&b.results[1].status==="failed"' "$work/b"
  begin "$out/api/validate.md" "POST /orders/validate" "Tells carriers the parcels are ready. The Private Courier has no validation."
  transcript validate "Answered per order" POST /orders/validate "$(ids_body awaiting)" 202
  begin "$out/api/refresh.md" "POST /orders/tracking/refresh" "Asks carriers where parcels are. The Private Courier cannot be asked."
  transcript refresh "Answered per order" POST /orders/tracking/refresh "$(ids_body transit deliver)" 202
  batch_api
}

wait_job() { # wait_job <path>: until the job is done
  local deadline=$((SECONDS + JOB_WAIT_SECONDS))
  while :; do
    rest GET "$1" - "$owner" "$demo"; expect_status "$1" 200
    case "$(js 'b.status' "$work/b")" in done) return 0 ;; failed) fail "$1 failed: $(command cat "$work/b")" ;; esac
    ((SECONDS < deadline)) || fail "$1 is not done"
    sleep 2
  done
}

labels_api() {
  local f="$out/api/labels.md" job url page key read
  begin "$f" "POST /orders/labels and GET /orders/labels/:id" "One PDF of our own labels, a page per order, made by the worker (\`orders.print-labels\`)."
  transcript labels "Two parcels: 202, queued" POST /orders/labels "$(ids_body arabic long)" 202
  job=$(js 'b.id' "$work/b"); remember_id LABEL_JOB "$job"
  wait_job "/orders/labels/$job"
  url=$(js 'b.file.url' "$work/b")
  emit_rest "$f" "Done, with a private link (signature redacted)" GET "/orders/labels/$job" -
  curl -fsS -o "$work/labels.pdf" "$url" || fail "the label PDF did not download"
  foreign labels "Another business's job: 404" GET "/orders/labels/$job" - 404
  page=1
  for key in ar long; do
    pdftoppm -r "$LABEL_DPI" -png -singlefile -f "$page" -l "$page" "$work/labels.pdf" "$work/shots/label-$key"
    read=$(zbarimg -q --raw "$work/shots/label-$key.png") || fail "zbarimg reads no barcode on page $page"
    local order=arabic; [[ $key == long ]] && order=long
    [[ "$read" == "${NUMBERS[$order]}" ]] || fail "the barcode reads '$read', not '${NUMBERS[$order]}'"
    emit_cli "$f" "Barcode of page $page (order ${NUMBERS[$order]})" "zbarimg -q --raw label-$key.png" "$read"
    page=$((page + 1))
  done
}

export_api() {
  local f="$out/api/export.md" job body
  body="{\"storeId\":\"$demo_store\",\"scope\":\"all\",\"template\":\"deliveries\",\"format\":\"xlsx\",\"query\":{\"view\":\"all\"}}"
  begin "$f" "POST /orders/tracking/export" "The deliveries spreadsheet over the order export job (\`tracking.view-all\` and \`orders.view-all\`)."
  transcript export "Start" POST /orders/tracking/export "$body" 200
  job=$(js 'b.id' "$work/b"); remember_id EXPORT_JOB "$job"
  wait_job "/orders/exports/$job"
  emit_rest "$f" "Done: GET /orders/exports/:id" GET "/orders/exports/$job" -
  foreign export "Another business cannot export this store: 403" POST /orders/tracking/export "$body" 403
}

tracking_api() {
  status_api
  label_status_api
  plant_facts
  reset_limits
  read_api
  actions_api
  reset_limits
  labels_api
  export_api
  # The order page's notice and the drawer's way out of it.
  left_open disagree
  local k entries=""
  for k in "${!IDS[@]}"; do entries+="\"$k\":{\"id\":\"${IDS[$k]}\",\"number\":\"${NUMBERS[$k]}\"},"; done
  printf '{"channelToken":"%s","orders":{%s}}' "$demo" "${entries%,}" >"$work/facts.json"
}

# The repository's RTL/LTR browser check, the tracking page only.
page_check() {
  if DASHBOARD_URL="$api/dashboard" SCREENSHOT_DIR="$work/rtl" timeout 900 pnpm --filter @cod/server run test:browser \
    tests/browser/dashboard-rtl.browser.test.ts -t tracking >"$work/page-check.log" 2>&1; then
    PAGE_CHECK=passed
  else
    command tail -40 "$work/page-check.log" >&2
    PAGE_CHECK=FAILED
    echo "EVIDENCE FINDING: the /tracking page check failed" >>"$work/screens.log"
  fi
  command grep -E 'Tests |✓|×' "$work/page-check.log" || true
}
