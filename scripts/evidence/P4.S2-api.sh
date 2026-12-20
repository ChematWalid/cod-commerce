# shellcheck shell=bash
# The API part of scripts/evidence/P4.S2.sh, sourced before the seed (P4.S2-seed.sh) so both share `rest`: every REST
# endpoint order-ops adds in P4.S2 (list, counts, bulk, export, export status), called as the demo owner's Admin session,
# plus a row action (the one the Confirm button sends) and the other business's owner getting nothing of the first. Only
# functions are defined here; the driver calls them in order (`api_main`, then `api_queued_start` before the browser run
# and `api_queued_finish` after it). Uses the driver's helpers and variables (owner, second_owner, demo, en, second, ...).

LAST_SESSION=- LAST_CHANNEL=-
# A mismatch is recorded and the run goes on, so one run shows every wrong assertion; the driver fails at the end.
MISMATCHES=()
ACTOR_SESSION='' ACTOR_CHANNEL=''
QUEUED_EXPORT_ID=''
declare -A TAB_ROWS=()

rest() { # rest <method> <path> <body|-> <session> <channel> -> $status, $work/h, $work/b
  local -a args=(-sS -X "$1" -D "$work/h" -o "$work/b" --max-time 60 -H "Authorization: Bearer $4" -H "vendure-token: $5")
  [[ "$1" != GET ]] && args+=(-H "$json") # every write says JSON, a bodiless one too (CSRF guard, D4981)
  [[ "$3" != - ]] && args+=(--data "$3")
  LAST_SESSION=$4 LAST_CHANNEL=$5
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$2") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$2"
}
emit_rest() { # emit_rest <file> <title> <method> <path> <body|->: the last `rest` call, session and channel redacted
  local headers="Authorization: Bearer [REDACTED]"$'\n'"vendure-token: [REDACTED]"
  [[ "$3" != GET ]] && headers+=$'\n'"$json"
  SHOWN_HEADERS=$headers SHOWN_BODY=$5 TITLE=$2 METHOD=$3 URL="$api$4" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
mismatch() { MISMATCHES+=("$1"); }
# step <file> <title> <method> <path> <body|-> <status|"a b"> [assert-js]: one call as the current actor, checked, written.
step() {
  rest "$3" "$4" "$5" "$ACTOR_SESSION" "$ACTOR_CHANNEL"
  if [[ " $6 " != *" $status "* ]]; then
    mismatch "$2: HTTP $status, wanted $6: $(command head -c 300 "$work/b")"
  elif [[ -n "${7:-}" && "$status" == 2* && "$status" != 204 && "$(js "$7" "$work/b")" != true ]]; then
    mismatch "$2: '$7' is not true for $(command head -c 400 "$work/b")"
  fi
  emit_rest "$1" "$2" "$3" "$4" "$5"
}
urienc() { node -e 'console.log(encodeURIComponent(process.argv[1]))' "$1"; }
get_object() { # get_object <url> -> $status, $work/h, $work/b: a presigned GET
  status=$(curl -sS -X GET -D "$work/h" -o "$work/b" --max-time 60 -w '%{http_code}' "$1") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from the object store"
}
# emit_download <file> <title> <url> <lines>: the file at the presigned link, its first lines only for a text file.
emit_download() {
  get_object "$3"
  [[ "$status" == 200 ]] || mismatch "$2: download answered $status"
  DOWNLOAD_LINES=$(command wc -l <"$work/b")
  if [[ "$(command grep -ci '^content-type: text/csv' "$work/h")" != 0 ]]; then
    command head -n "$4" "$work/b" >"$work/b.head" && command mv "$work/b.head" "$work/b"
    command sed -i '1s/^\xEF\xBB\xBF//' "$work/b"
  fi
  SHOWN_HEADERS='' SHOWN_BODY=- TITLE=$2 METHOD=GET URL=$3 node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
# counts_are <tab:count>...: the tabs of the last /orders/counts answer, in a JS check.
counts_check() { # counts_check <all> <to-confirm> <callbacks> <ready>
  printf 'b.length===4&&b.find((t)=>t.tab==="all").count===%s&&b.find((t)=>t.tab==="to-confirm").count===%s&&b.find((t)=>t.tab==="callbacks").count===%s&&b.find((t)=>t.tab==="ready").count===%s&&b.every((t)=>t.capped===false)' "$1" "$2" "$3" "$4"
}

# --- the list --------------------------------------------------------------------------------------------------------
api_list() {
  local f="$out/api/orders-list.md" q cursor_after cursor_before first_ids code
  code=${place_codes[1]}
  begin "$f" "GET /orders" "The merchant orders list (D4200, D4214): one query string, the dashboard's URL state, newest first. A keyset page answers \`items\`, \`pageInfo\` (cursors both ways) and, for an unfiltered tab, its \`totalCount\`. \`storeIds\` narrows to stores the caller may list; every other filter narrows and combines. Reads need \`orders.view\`. \`status\` is the read model's state name; the API vocabulary is used in the filters."
  q="tab=to-confirm&limit=5&storeIds=$demo_store"
  step "$f" "The default view: the To confirm tab, five rows, with the tab's total" GET "/orders?$q" - 200 'b.items.length===5&&b.items.every((i)=>i.status==="Pending")&&b.pageInfo.hasNextPage===true&&b.pageInfo.hasPreviousPage===false&&b.totalCount.tab==="to-confirm"&&b.totalCount.count===16'
  first_ids=$(js 'b.items.map((i)=>i.id).join(",")' "$work/b")
  cursor_after=$(urienc "$(js 'b.pageInfo.endCursor' "$work/b")")
  step "$f" "The next page: after the last row's cursor" GET "/orders?$q&after=$cursor_after" - 200 'b.items.length===5&&b.pageInfo.hasPreviousPage===true'
  cursor_before=$(urienc "$(js 'b.pageInfo.startCursor' "$work/b")")
  step "$f" "The previous page: before the second page's first row, the first page again" GET "/orders?$q&before=$cursor_before" - 200 "b.items.map((i)=>i.id).join(',')==='$first_ids'"
  step "$f" "Delivered and returned orders on the All tab (two statuses of one filter)" GET "/orders?tab=all&statuses=delivered,returned&storeIds=$demo_store" - 200 'b.items.length===5&&b.items.every((i)=>["Delivered","Returned"].includes(i.status))&&b.totalCount===null'
  step "$f" "One wilaya ($code)" GET "/orders?tab=all&wilayaCodes=$code&storeIds=$demo_store" - 200 "b.items.length>=1&&b.items.every((i)=>i.wilayaCode==='$code')"
  step "$f" "Duplicates only: the pending pair of one phone and product" GET "/orders?tab=all&duplicates=only&storeIds=$demo_store" - 200 'b.items.length===2&&b.items.every((i)=>i.isDuplicate===true)'
  step "$f" "Assigned to me and confirmed (two filters combine)" GET "/orders?tab=all&assignee=me&statuses=confirmed&storeIds=$demo_store" - 200 "b.items.length===3&&b.items.every((i)=>i.assigneeId==='$ADMIN_ID')"
  step "$f" "The last 24 hours, cancelled orders left out" GET "/orders?tab=all&datePreset=24h&excludedStatuses=canceled&storeIds=$demo_store" - 200 'b.items.length===4'
  step "$f" "Home delivery without a discount, at least one item" GET "/orders?tab=all&deliveryType=home&hasDiscount=false&itemCountMin=1&limit=3&storeIds=$demo_store" - 200 'b.items.length===3&&b.items.every((i)=>i.deliveryType==="home")'
  step "$f" "A returning buyer: the third order of one phone lists two earlier ones" GET "/orders?tab=to-confirm&q=$(urienc "$RET_PHONE")&storeIds=$demo_store" - 200 'b.items.length===1&&b.items[0].buyerOrdersBefore===2'
  step "$f" "An unknown filter value: 400" GET "/orders?tab=all&statuses=nonsense" - 400
  step "$f" "A page of 500 rows: 400, the most is 100" GET "/orders?limit=500" - 400
}

api_search() {
  local f="$out/api/orders-search.md" track
  begin "$f" "GET /orders?q=" "Search over number, buyer name, phone and the products of the order (D4204, D4205). The text is normalised: Arabic letter variants (alef and hamza forms, the final heh and teh marbuta, diacritics) read alike, Latin text is case and accent insensitive, and a phone matches in any common format."
  step "$f" "An Arabic name typed without the hamza (ايمان finds إيمان خليفي)" GET "/orders?tab=all&q=$(urienc 'ايمان')&storeIds=$demo_store" - 200 'b.items.length===1&&b.items[0].customerName==="إيمان خليفي"'
  step "$f" "The final heh for the teh marbuta (فاطمه finds فاطمة الزهراء)" GET "/orders?tab=all&q=$(urienc 'فاطمه')&storeIds=$demo_store" - 200 'b.items.length===1&&b.items[0].customerName==="فاطمة الزهراء"'
  step "$f" "A Latin name in lower case" GET "/orders?tab=all&q=amina&storeIds=$demo_store" - 200 'b.items.length===3&&b.items.every((i)=>i.customerName==="Amina Benali")'
  step "$f" "Two words of a buyer's name (the trigram path)" GET "/orders?tab=all&q=$(urienc 'Amina Benali')&storeIds=$demo_store" - 200 'b.items.length===3&&b.items.every((i)=>i.customerName==="Amina Benali")'
  step "$f" "A phone as typed at home" GET "/orders?tab=all&q=$(urienc "$RET_PHONE")&storeIds=$demo_store" - 200 'b.items.length===3'
  step "$f" "The same phone in the international form" GET "/orders?tab=all&q=$(urienc "$(e164_of "$RET_PHONE")")&storeIds=$demo_store" - 200 'b.items.length===3'
  step "$f" "The same phone without the trunk zero" GET "/orders?tab=all&q=$(urienc "${RET_PHONE#0}")&storeIds=$demo_store" - 200 'b.items.length===3'
  track=${TRACK_OF[pending4]}
  step "$f" "An order number, typed with its # (digits alone are words, matched by similarity)" GET "/orders?tab=all&q=$(urienc "$track")&storeIds=$demo_store" - 200 'b.items.length===1'
  step "$f" "A word of the product's name" GET "/orders?tab=all&q=$(urienc 'كتان')&limit=100&storeIds=$demo_store" - 200 'b.items.length===34'
  step "$f" "Nothing matches: an empty page, not an error" GET "/orders?tab=all&q=zzzzzz&storeIds=$demo_store" - 200 'b.items.length===0&&b.pageInfo.hasNextPage===false'
}

# --- the counts ------------------------------------------------------------------------------------------------------
api_counts() {
  local f="$out/api/orders-counts.md" tab
  begin "$f" "GET /orders/counts" "Every tab's count within the query's stores and excluded statuses (D4202), read from the per-store counter, not by scanning the orders; a count above 1000 would answer \`capped: true\`. The counts equal the rows of each tab (checked below against the list)."
  step "$f" "The Arabic store: four tabs" GET "/orders/counts?storeIds=$demo_store" - 200 "$(counts_check 34 16 3 7)"
  step "$f" "Cancelled orders excluded from the All tab" GET "/orders/counts?storeIds=$demo_store&excludedStatuses=canceled" - 200 'b.find((t)=>t.tab==="all").count===32'
  step "$f" "The English store: its 521 pending orders (copies above 500 make its export a job)" GET "/orders/counts?storeIds=$en_store" - 200 "$(counts_check 521 521 0 0)"
  for tab in all to-confirm callbacks ready; do
    rest GET "/orders?tab=$tab&limit=100&storeIds=$demo_store" - "$owner" "$demo"
    TAB_ROWS[$tab]=$(js 'b.items.length' "$work/b")
  done
  rest GET "/orders/counts?storeIds=$demo_store" - "$owner" "$demo"
  for tab in all to-confirm callbacks ready; do
    [[ "$(T=$tab js 'b.find((t)=>t.tab===process.env.T).count' "$work/b")" == "${TAB_ROWS[$tab]}" ]] || mismatch "the $tab count differs from its rows (${TAB_ROWS[$tab]})"
  done
}

# --- bulk and the row action -----------------------------------------------------------------------------------------
api_bulk() {
  local f="$out/api/orders-bulk.md" fake=9000000000000000001 body
  begin "$f" "POST /orders/bulk" "A status change for up to 100 orders, one by one as \`PATCH /orders/:id\` (D4210). It always answers \`200\` with a result per id in request order: \`ok\`, or the refusal's \`code\` for that order only. A delivered order cannot be confirmed; an id that is not the caller's to act on reads as not found, never as another business's order. The guard asks \`orders.view\`; each order's own permission is checked on its store."
  body=$(printf '{"ids":["%s","%s","%s","%s","%s"],"status":"confirmed"}' "${ID_OF[pending8]}" "${ID_OF[pending9]}" "${ID_OF[pending10]}" "${ID_OF[delivered2]}" "$fake")
  step "$f" "Confirm five orders: three change, a delivered one and an unknown id are refused" POST /orders/bulk "$body" 200 \
    'b.length===5&&b.slice(0,3).every((r)=>r.ok===true)&&b[3].ok===false&&b[4].ok===false&&b[4].code==="order-ops.order-not-found"'
  step "$f" "No ids: 400" POST /orders/bulk '{"ids":[],"status":"confirmed"}' 400
  step "$f" "The same ids twice: each is changed once (the second call finds them confirmed)" POST /orders/bulk "$(printf '{"ids":["%s","%s"],"status":"confirmed"}' "${ID_OF[pending8]}" "${ID_OF[pending8]}")" 200 'b.length===1&&b[0].ok===true'
  step "$f" "The counts after: three orders moved from To confirm to Ready" GET "/orders/counts?storeIds=$demo_store" - 200 "$(counts_check 34 13 3 10)"
}

api_row_action() {
  local f="$out/api/orders-row-action.md"
  begin "$f" "PATCH /orders/:id: the row's Confirm button" "The list's Confirm button sends \`PATCH /orders/:id {status: confirmed}\` (P4.S1); the cancel row action opens the reason dialog first. The call answers the order as it now stands, and the tab counts follow."
  step "$f" "Confirm one pending order from the API" PATCH "/orders/${ID_OF[pending7]}" '{"status":"confirmed"}' 200
  step "$f" "The counts after: one more Ready, one fewer To confirm" GET "/orders/counts?storeIds=$demo_store" - 200 "$(counts_check 34 12 3 11)"
}

# --- export ----------------------------------------------------------------------------------------------------------
api_export() {
  local f="$out/api/orders-export.md" body job url
  begin "$f" "POST /orders/export and GET /orders/exports/:id" "An export of one store's orders, the list's query narrowed to it (D4209). Up to 500 rows it is written during the request and answered \`done\` with a presigned download link (an hour); above, it is a job (see \`orders-export-queued.md\`). Needs \`orders.view\` and \`orders.view-all\` on the store. The delivery sheet has what a courier needs, the accounting sheet money only, with no buyer name, phone or address."
  body=$(printf '{"storeId":"%s","scope":"all","template":"delivery-sheet","format":"csv","query":{"tab":"to-confirm"}}' "$demo_store")
  step "$f" "Delivery sheet, CSV, the To confirm tab: written at once" POST /orders/export "$body" 200 'b.status==="done"&&b.rowCount===12&&typeof b.downloadUrl==="string"&&b.errorCode===null'
  job=$(js 'b.id' "$work/b"); url=$(js 'b.downloadUrl' "$work/b")
  emit_download "$f" "The download link: the file's first lines (phones in the national form couriers dial)" "$url" 4
  ((DOWNLOAD_LINES >= 12)) || mismatch "the delivery sheet has $DOWNLOAD_LINES lines, wanted 13"
  step "$f" "The export's status" GET "/orders/exports/$job" - 200 'b.status==="done"&&b.rowCount===12'
  rest GET "/orders?tab=all&limit=5&storeIds=$demo_store" - "$ACTOR_SESSION" "$ACTOR_CHANNEL"
  body=$(printf '{"storeId":"%s","scope":"page","template":"accounting","format":"xlsx","query":{"tab":"all","limit":5,"ids":%s}}' "$demo_store" "$(js 'b.items.map((i)=>i.id)' "$work/b")")
  step "$f" "Accounting sheet, Excel, this page only (five rows)" POST /orders/export "$body" 200 'b.status==="done"&&b.rowCount===5&&b.format==="xlsx"'
  emit_download "$f" "The download link: the Excel file" "$(js 'b.downloadUrl' "$work/b")" 4
  step "$f" "A body off the contract (unknown template): 400" POST /orders/export "$(printf '{"storeId":"%s","scope":"all","template":"all-the-things","format":"csv"}' "$demo_store")" 400
}

# api_queued_start: the English store has 521 pending orders, above the 500 a request may write. The worker is stopped so
# the job stays queued while the browser shows it; api_queued_finish starts it again and follows the job to its file.
api_queued_start() {
  local f="$out/api/orders-export-queued.md" body
  begin "$f" "A large export: a job on the worker" "Above 500 rows the request answers \`queued\` at once and a worker writes the file (D4207, D4209); the status endpoint follows it to \`done\` and a download link. The worker was stopped for the first calls, so the job is seen waiting, then started."
  timeout 120 docker compose stop worker >/dev/null || fail "the worker did not stop"
  body=$(printf '{"storeId":"%s","scope":"all","template":"everything","format":"csv","query":{"tab":"to-confirm"}}' "$en_store")
  step "$f" "Everything, CSV, 521 orders: queued, no link yet" POST /orders/export "$body" 200 'b.status==="queued"&&b.downloadUrl===null'
  QUEUED_EXPORT_ID=$(js 'b.id' "$work/b")
  step "$f" "The status while the worker is down: still queued" GET "/orders/exports/$QUEUED_EXPORT_ID" - 200 'b.status==="queued"'
}

api_queued_finish() {
  local f="$out/api/orders-export-queued.md" deadline=$((SECONDS + 300)) url
  timeout 120 docker compose start worker >/dev/null || fail "the worker did not start"
  wait_healthy worker
  while :; do
    rest GET "/orders/exports/$QUEUED_EXPORT_ID" - "$owner" "$demo"
    [[ "$(js 'b.status==="done"' "$work/b")" == true ]] && break
    ((SECONDS < deadline)) || fail "the queued export is not done: $(command head -c 300 "$work/b")"
    sleep 5
  done
  emit_rest "$f" "The status once the worker has written it: done with its link and its row count" GET "/orders/exports/$QUEUED_EXPORT_ID" -
  assert_js "queued export" 'b.rowCount===521&&typeof b.downloadUrl==="string"' "$work/b"
  url=$(js 'b.downloadUrl' "$work/b")
  emit_download "$f" "The download link: the first lines of the 521-order file" "$url" 4
  ((DOWNLOAD_LINES >= 521)) || mismatch "the queued export has $DOWNLOAD_LINES lines, wanted 522"
}

# --- the other business ------------------------------------------------------------------------------------------------
api_isolation() {
  local f="$out/api/orders-isolation.md" body
  begin "$f" "The other business's owner" "Everything above is the first business's. The second business's owner (an Admin session of another business, with its own store) lists, counts, changes and exports in its own scope only: it sees none of the first business's orders, and the first business's ids, stores and exports read as not found or refused."
  ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
  step "$f" "Its own orders: none" GET "/orders?tab=all" - 200 'b.items.length===0&&b.pageInfo.hasNextPage===false'
  step "$f" "Its own counts: zero everywhere" GET /orders/counts - 200 "$(counts_check 0 0 0 0)"
  step "$f" "The first business's store named in the query: refused" GET "/orders?tab=all&storeIds=$demo_store" - "403 404"
  body=$(printf '{"ids":["%s","%s"],"status":"confirmed"}' "${ID_OF[pending1]}" "${ID_OF[batch1]}")
  step "$f" "A bulk change naming the first business's orders: each id not found, nothing changed" POST /orders/bulk "$body" 200 'b.length===2&&b.every((r)=>r.ok===false&&r.code==="order-ops.order-not-found")'
  step "$f" "An export of the first business's store: refused" POST /orders/export "$(printf '{"storeId":"%s","scope":"all","template":"everything","format":"csv"}' "$demo_store")" "403 404"
  step "$f" "The first business's export job: not found" GET "/orders/exports/$QUEUED_EXPORT_ID" - 404
  ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
  step "$f" "The first business's pending order is still pending (nothing was changed)" GET "/orders?tab=all&q=$(urienc "${TRACK_OF[pending1]}")&storeIds=$demo_store" - 200 'b.items.length===1&&b.items[0].status==="Pending"'
}

api_main() {
  ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
  api_list
  api_search
  api_counts
  api_bulk
  api_row_action
  api_export
}
