# shellcheck shell=bash
# shellcheck disable=SC2154 # work, SITE, API, ... are set by scripts/ops/chaos-local.sh, which sources this file.
# shellcheck disable=SC2016 # GraphQL variables and JavaScript in single quotes, not shell.
# The three chaos steps of scripts/ops/chaos-local.sh, sourced by it: uses its helpers (get, expect, pending,
# psql_value, restarts, wait_healthy, wait_http) and variables (SITE, API, STORE, work, ...). Appends to
# $work/details.md; each expectation goes through `expect`.

detail() { printf '%s\n' "$*" >>"$work/details.md"; }
json_body() { detail '```json'; body_json >>"$work/details.md"; detail '```'; }

Q_LOGIN='mutation ($username: String!, $password: String!) { login(username: $username, password: $password) { __typename } }'
Q_CHANNEL='query { me { channels { token } } }'
Q_CREATE='mutation ($input: CreateCatalogProductInput!) { createCatalogProduct(input: $input) { product { id } } }'
Q_PRODUCTS='query { catalogProducts(options: { take: 5 }) { items { id } } }'

# gql <query> <vars-json>: one Admin API call as the owner; status in $gql_status, body in $work/b.
gql() {
  local body
  body=$(Q="$1" V="$2" node -e 'console.log(JSON.stringify({query:process.env.Q,variables:JSON.parse(process.env.V)}))')
  local -a args=(-s -D "$work/h" -o "$work/b" --max-time 10 -H 'Content-Type: application/json' --data "$body")
  [[ -n "${owner_token:-}" ]] && args+=(-H "Authorization: Bearer $owner_token")
  [[ -n "${channel_token:-}" ]] && args+=(-H "vendure-token: $channel_token")
  gql_status=$(curl "${args[@]}" -w '%{http_code}' "$API/admin-api?languageCode=en" || echo 000)
}
gql_ok() { [[ "$gql_status" == 200 ]] && node -e 'process.exit(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).errors?1:0)' "$work/b" 2>/dev/null; }

login_owner() {
  owner_token='' channel_token=''
  gql "$Q_LOGIN" "$(U="$OWNER" P="$DEMO_OWNER_PASSWORD" node -e 'console.log(JSON.stringify({username:process.env.U,password:process.env.P}))')"
  gql_ok || fail "owner login answered $gql_status"
  owner_token=$(command grep -i '^vendure-auth-token:' "$work/h" | command head -1 | command awk '{print $2}' | command tr -d '\r')
  [[ -n "$owner_token" ]] || fail "owner login: no auth token header"
  gql "$Q_CHANNEL" '{}'
  channel_token=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).data.me.channels[0].token)' "$work/b")
}

# The warmed pages of the store: home and its listed products.
store_pages() {
  get "$SITE/api/store/products?take=5" "$STORE" >/dev/null
  echo /
  node -e 'for (const { slug } of JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).items) console.log(`/product/${encodeURIComponent(slug)}`)' "$work/b"
}

chaos_valkey() {
  local pages page result ok=0 started readyz
  WARMUP_ORIGIN="$SITE" WARMUP_HOSTS="$STORE" WARMUP_TOP_N=5 scripts/ops/warm-up.sh >/dev/null 2>&1 || true
  mapfile -t pages < <(store_pages)
  for page in "${pages[@]}"; do get "$SITE$page" "$STORE" >/dev/null; done
  detail "### 1. Valkey stopped"
  detail
  detail "| Request (Host \`$STORE\`) | Valkey up: status, s, x-nextjs-cache | Valkey stopped: status, s, x-nextjs-cache |"
  detail "|---|---|---|"
  declare -A before
  for page in "${pages[@]}"; do before[$page]=$(get "$SITE$page" "$STORE"); done
  docker compose stop valkey >/dev/null
  sleep 3
  for page in "${pages[@]}" "/search?q=chaos"; do
    result=$(get "$SITE$page" "$STORE")
    detail "| \`GET $page\` | ${before[$page]:-not warmed} | $result |"
    [[ "$page" == /search* || "${result%% *}" == 200 ]] || ok=1
  done
  expect "Warmed storefront pages with Valkey stopped" "200" \
    "${#pages[@]} pages, $( ((ok == 0)) && echo "all 200" || echo "not all 200") (details)" "$ok"
  valkey_readiness
  docker compose start valkey >/dev/null
  started=$SECONDS
  wait_http 200 "$API/readyz" "$RECOVERY_LIMIT_S" >/dev/null 2>&1 && readyz=0 || readyz=1
  expect "api /readyz after Valkey is back" "200 within ${RECOVERY_LIMIT_S} s, no restart" \
    "$( ((readyz == 0)) && echo "200 after $((SECONDS - started)) s" || echo "not 200 after ${RECOVERY_LIMIT_S} s"), restarts $(restarts api)" \
    "$( ((readyz == 0)) && [[ $(restarts api) == 0 ]] && echo 0 || echo 1)"
  detail
}

valkey_readiness() {
  local url result
  for url in "$API/readyz" "$WORKER_READYZ" "$SITE/readyz" "$SITE/api/readyz"; do
    result=$(get "$url" "$STORE")
    detail
    detail "\`GET ${url#http://127.0.0.1:}\` with Valkey stopped: ${result%% *}"
    json_body
    case "$url" in
      "$API/readyz") expect "api /readyz with Valkey stopped" "503, redis check not ok" "${result%% *}: $(body_json)" \
        "$([[ "${result%% *}" == 503 ]] && command grep -qF '"redis":{"ok":false' "$work/b" && echo 0 || echo 1)" ;;
      "$SITE/readyz") expect "storefront /readyz with Valkey stopped" "200, redis check not ok" "${result%% *}: $(body_json)" \
        "$([[ "${result%% *}" == 200 ]] && command grep -qF '"redis":{"ok":false' "$work/b" && echo 0 || echo 1)" ;;
    esac
  done
}

# gauge_points: "<timestamp> <value>" of every outbox_pending point the collector printed.
gauge_points() {
  docker compose logs --no-color --no-log-prefix otel-collector 2>/dev/null | command sed -E 's/^[[:space:]]+//' |
    command awk '/^-> Name: outbox_pending$/ { f = 1; next } f && /^Timestamp:/ { ts = $2 "T" $3 } f && /^Value:/ { print ts, $2; f = 0 }'
}
gauge_after() { gauge_points | command awk -v since="$1" '$1 >= since'; }

chaos_worker() {
  local base stopped_at restarted_at grown samples="" i drained=1 started points
  detail "### 2. Worker stopped"
  detail
  base=$(pending)
  detail "outbox_pending points before the stop (collector, \`timestamp value\`): $(gauge_points | command tail -3 | command paste -sd ';' -)"
  stopped_at=$(date -u +%Y-%m-%dT%H:%M:%S)
  docker compose stop worker >/dev/null
  for ((i = 1; i <= PROBE_PRODUCTS; i++)); do
    gql "$Q_CREATE" "{\"input\":{\"title\":\"Chaos probe $i\",\"status\":\"active\",\"price\":1000,\"sku\":\"CHAOS-$i\"}}"
    gql_ok || detail "create probe $i answered $gql_status"
  done
  for i in 0 15 30; do
    ((i == 0)) || sleep 15
    samples+="${i}s: $(pending); "
  done
  grown=$(pending)
  detail "Pending outbox events (SQL, the gauge's own query): before the stop $base; after $PROBE_PRODUCTS products with the worker stopped: $samples"
  expect "Outbox pending with the worker stopped" "grows by >= $PROBE_PRODUCTS" "$base -> $grown" "$( ((grown - base >= PROBE_PRODUCTS)) && echo 0 || echo 1)"
  points=$(gauge_after "$stopped_at" | command paste -sd ';' -)
  expect "outbox_pending gauge while the worker is stopped" "shows the backlog" "${points:-no point (the worker exports it)}" \
    "$(command awk -v p="$points" -v n="$grown" 'BEGIN { split(p, a, ";"); for (i in a) { split(a[i], kv, " "); if (kv[2] + 0 >= n && n > 0) { print 0; exit } } print 1 }')"
  restarted_at=$(date -u +%Y-%m-%dT%H:%M:%S)
  docker compose start worker >/dev/null
  wait_healthy worker
  started=$SECONDS
  for ((i = 0; i < RECOVERY_LIMIT_S; i++)); do [[ $(pending) == 0 ]] && { drained=0; break; }; sleep 1; done
  expect "Outbox drained after the worker is back" "0 pending within ${RECOVERY_LIMIT_S} s" \
    "$( ((drained == 0)) && echo "0 after $((SECONDS - started)) s" || echo "$(pending) after ${RECOVERY_LIMIT_S} s")" "$drained"
  sleep "$GAUGE_WAIT_S"
  detail
  detail "outbox_pending points after the restart: $(gauge_after "$restarted_at" | command paste -sd ';' -)"
  detail
}

# pg_probe: one Admin API read (a real query through PgBouncer) and the api's /readyz, as "<gql> <readyz>".
pg_probe() {
  local readyz q=ok
  gql "$Q_PRODUCTS" '{}'
  gql_ok || q="$gql_status"
  readyz=$(curl -s -o /dev/null --max-time 5 -w '%{http_code}' "$API/readyz" || echo 000)
  echo "$q $readyz"
}

chaos_postgres() {
  local killed started probe bad=0 first_ok="" t trace=""
  detail "### 3. Every Postgres client connection terminated"
  detail
  killed=$(psql_value "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend'")
  started=$SECONDS
  while ((SECONDS - started < PG_PROBE_S)); do
    t=$((SECONDS - started))
    probe=$(pg_probe)
    [[ "$probe" == "ok 200" ]] || bad=$((bad + 1))
    [[ "$probe" == "ok 200" && -z "$first_ok" ]] && first_ok=$t
    trace+="${t}s ${probe// //}; "
    sleep 1
  done
  detail "Terminated $killed client backends. Probes (Admin API read / api \`/readyz\`), one per second: $trace"
  detail
  expect "api after terminating every Postgres connection" "Admin API read and /readyz ok again, no restart" \
    "first ok after ${first_ok:-never} s, $bad failed probes in ${PG_PROBE_S} s, restarts $(restarts api)" \
    "$([[ -n "$first_ok" && $(pg_probe) == "ok 200" && $(restarts api) == 0 ]] && echo 0 || echo 1)"
}
