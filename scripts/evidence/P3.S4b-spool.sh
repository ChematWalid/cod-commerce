# shellcheck shell=bash
# The degraded-mode spool part of scripts/evidence/P3.S4b.sh (D3424, D3485–D3494), sourced after the API part and the
# placed screens: Postgres "going away" after the store guard, the 202 `{status:'received'}` of the api and the relay,
# the spool stream, the received screens, the replay placing every spooled order once Postgres is back, the
# intake_spool_length gauge as the OTel collector printed it (EV_OTEL=1), and the empty 503 when the api cannot reach
# Postgres at all (the store guard fails first, D3490).
#
# How the outage is made: a full stop of Postgres also fails the store guard, which reads the store row on every request
# (D3490), so it can only show the 503. The spool covers a Postgres that goes away after the guard passed (a failover,
# an operator shutdown, dropped connections). To get there on a live stack, the run adds, to this throwaway project's
# database only, a trigger that makes every insert into `cod_order` fail with SQLSTATE 57P01 (admin_shutdown, the error
# Postgres sends its sessions when an operator shuts it down) and removes it to "bring Postgres back". The intake
# transaction rolls back on it exactly as on a real shutdown; nothing in the application knows about the trigger.

f="$out/api/store-orders-spool.md"
SPOOL_STREAM="$APP_ENV:intake:spool"
SPOOL_IP=192.0.2.61 SPOOL_RELAY_IP=192.0.2.62 GUARD_IP=192.0.2.63
# Spooled submits: two below, then one per store and viewport in the received screens.
API_SPOOLED=2 SCREEN_SPOOLED_PER_STORE=2
REPLAY_WAIT_SECONDS=240
# The gauges are exported every 60 s (METRIC_EXPORT_INTERVAL_MS); the collector prints them as they arrive.
GAUGE_WAIT_SECONDS=240
TRIGGER=ev_postgres_going_away
Q_COD_ORDERS_PAGE='query ($storeId: String, $first: Int) { codOrders(storeId: $storeId, first: $first) { items { orderNumber status storeId channel phoneE164 total signals } nextCursor } }'

drop_trigger() { psql_value "DROP TRIGGER IF EXISTS $TRIGGER ON cod_order; DROP FUNCTION IF EXISTS $TRIGGER();" >/dev/null; }
add_trigger() {
  psql_value "CREATE FUNCTION $TRIGGER() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN RAISE EXCEPTION 'terminating connection due to administrator command' USING ERRCODE = 'admin_shutdown'; END \$\$; CREATE TRIGGER $TRIGGER BEFORE INSERT ON cod_order FOR EACH ROW EXECUTE FUNCTION $TRIGGER();" >/dev/null
}
spool_length() { valkey_value XLEN "$SPOOL_STREAM"; }
orders_of() { # orders_of <store-id> <channel>: how many orders codOrders lists for the store
  gql "$Q_COD_ORDERS_PAGE" "$(vars "{storeId:'$1',first:100}")" "$owner" "$2"; expect_ok "codOrders $1"
  js 'b.data.codOrders.items.length' "$work/b"
}
emit_spool_length() { # emit_spool_length <title>
  emit_cli "$f" "$1" "valkey-cli XLEN $SPOOL_STREAM" "$(spool_length)"
}
gauge_block() { # gauge_block <since>: the last intake_spool_length data point the collector printed since <since>
  docker compose logs --no-color --since "$1" otel-collector 2>/dev/null | command sed -E 's/^[^|]*\| ?//' | command awk '
    /-> Name: intake_spool_length$/ { block = $0; inside = 1; next }
    inside { block = block "\n" $0; if ($0 ~ /^ *Value: /) { last = block; inside = 0 } }
    END { print last }'
}
wait_gauge() { # wait_gauge <value> <since> -> GAUGE_BLOCK
  local deadline=$((SECONDS + GAUGE_WAIT_SECONDS))
  while :; do
    GAUGE_BLOCK=$(gauge_block "$2")
    # The debug exporter prints a gauge as a double (`Value: 6.000000`), so the value is compared as a number.
    [[ "$(printf '%s\n' "$GAUGE_BLOCK" | command awk '/^ *Value: /{ v = $2 } END { if (v != "") print v + 0 }')" == "$1" ]] && return 0
    ((SECONDS < deadline)) || return 1
    sleep 10
  done
}
emit_gauge() { # emit_gauge <value> <since> <title>: the block the collector printed, or a note that it printed none
  if wait_gauge "$1" "$2"; then
    printf '### %s\n\n```text\n%s\n```\n\n' "$3" "$GAUGE_BLOCK" >>"$f"
    return 0
  fi
  GAUGE_MISSED+=("$1")
  printf '### %s\n\nNot captured: the collector printed no `intake_spool_length` of %s within %ss. The gauge is covered by `plugins/platform-metrics/tests/unit/platform-gauges.service.test.ts`.\n\n' "$3" "$1" "$GAUGE_WAIT_SECONDS" >>"$f"
}
GAUGE_MISSED=()
# Findings this part records instead of failing: what the stack answered where the design says otherwise.
SPOOL_FINDINGS=()

begin "$f" "POST /store/orders while Postgres is away (the intake spool)" "When Postgres goes away after the store guard passed, the intake checks the quote token with the signer alone, appends the submit to the Valkey stream \`{APP_ENV}:intake:spool\` and answers 202 \`{ status: 'received' }\` (D3424, D3485); the flag \`intake.spool.enabled\` is on (D3489). The replay task (every 30 s, only while \`/readyz\` is green) places each entry through the same intake once Postgres is back, verifying at the time it was received, and deletes it only after its order committed (D3488). Here Postgres \"goes away\" through a trigger on this throwaway database that fails every \`cod_order\` insert with SQLSTATE 57P01, the error an operator shutdown sends (see the script's header); a full stop fails the store guard first and answers an empty 503 (D3490), shown last."
drop_trigger
reset_limits
demo_before=$(orders_of "$demo_store" "$demo"); en_before=$(orders_of "$en_store" "$en")
[[ "$(spool_length)" == 0 ]] || fail "the spool is not empty before the outage"
spool_since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
add_trigger
t=$(direct_token "$SPOOL_IP"); quote_tokens+=("$t")
api_post /store/orders "$demo_store" "$(draft "$t" 41 1)" "$SPOOL_IP"; expect_status "spooled" 202
assert_js "spooled" "JSON.stringify(b)==='{\"status\":\"received\"}'" "$work/b"
emit_post "$f" "A signed submit while every cod_order insert fails with 57P01: 202, received" /store/orders
stub_answer "$(pass_answer "$demo_store")"
tok_spool=EVIDENCE-TS-PASS-0201; turnstile_tokens+=("$tok_spool")
t=$(relay_token "$SPOOL_RELAY_IP"); quote_tokens+=("$t")
site_call POST /api/store/orders "$DEMO_HOST" "$(draft "$t" 42 1 "$tok_spool")" "Origin: http://$DEMO_HOST" "$json" "CF-Connecting-IP: $SPOOL_RELAY_IP"
expect_status "relay spooled" 202
assert_js "relay spooled" "JSON.stringify(b)==='{\"status\":\"received\"}'" "$work/b"
emit_site "$f" "The same through the storefront relay, with a Turnstile token the stub passes: the relay passes the 202 on" POST /api/store/orders
[[ "$(spool_length)" == "$API_SPOOLED" ]] || fail "the spool holds $(spool_length) entries, wanted $API_SPOOLED"
emit_spool_length "The spool stream after the two submits (its entries hold the draft and the screening, never shown here)"

run_screens received
spooled=$((API_SPOOLED + 2 * SCREEN_SPOOLED_PER_STORE))
[[ "$(spool_length)" == "$spooled" ]] || fail "the spool holds $(spool_length) entries, wanted $spooled"
emit_spool_length "After the received screens (one submit per store and viewport): $spooled entries; the replay keeps failing on the trigger and keeps them"
[[ "$(orders_of "$demo_store" "$demo")" == "$demo_before" ]] || fail "an order was placed during the outage"
if [[ "${EV_OTEL:-1}" == 1 ]]; then
  emit_gauge "$spooled" "$spool_since" "The intake_spool_length gauge (D3491) as the worker exported it over OTLP and the collector's debug exporter printed it"
fi

drop_trigger
back_at=$SECONDS
deadline=$((SECONDS + REPLAY_WAIT_SECONDS))
until [[ "$(spool_length)" == 0 ]]; do
  ((SECONDS < deadline)) || fail "the replay left $(spool_length) entries after ${REPLAY_WAIT_SECONDS}s"
  sleep 5
done
drained_after=$((SECONDS - back_at))
emit_spool_length "Postgres back (the trigger removed): the replay drained the spool within ${drained_after}s"
drained_since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
[[ "$(orders_of "$en_store" "$en")" == $((en_before + SCREEN_SPOOLED_PER_STORE)) ]] || fail "the English store has not every replayed order"
demo_after=$(orders_of "$demo_store" "$demo")
[[ "$demo_after" == $((demo_before + API_SPOOLED + SCREEN_SPOOLED_PER_STORE)) ]] || fail "the Arabic store lists $demo_after orders, wanted $((demo_before + API_SPOOLED + SCREEN_SPOOLED_PER_STORE))"
newest=$((API_SPOOLED + SCREEN_SPOOLED_PER_STORE))
gql "$Q_COD_ORDERS_PAGE" "$(vars "{storeId:'$demo_store',first:$newest}")" "$owner" "$demo"; expect_ok "replayed orders"
assert_js "replayed orders" "b.data.codOrders.items.length===$newest&&b.data.codOrders.items.every((o)=>o.status==='Pending'&&/^#[0-9]{8}\$/.test(o.orderNumber))" "$work/b"
emit_gql "$f" "codOrders of the Arabic store, newest first: the $newest spooled submits, each placed once by the replay with its number (the store went from $demo_before to $demo_after orders; the English store got its $SCREEN_SPOOLED_PER_STORE)" "$demo"
if [[ "${EV_OTEL:-1}" == 1 ]]; then
  emit_gauge 0 "$drained_since" "The gauge after the replay: 0"
fi

# The full outage: the api cannot reach Postgres (its pool goes through pgbouncer), so the store guard fails first.
t=$(direct_token "$GUARD_IP"); quote_tokens+=("$t")
timeout 120 docker compose stop pgbouncer >/dev/null
api_post /store/orders "$demo_store" "$(draft "$t" 43 1)" "$GUARD_IP"
guard_status=$status
command cp "$work/h" "$work/guard.h"; command cp "$work/b" "$work/guard.b"
timeout 120 docker compose start pgbouncer >/dev/null
wait_http 200 "$api/readyz" 180 || fail "api /readyz after pgbouncer came back"
command cp "$work/guard.h" "$work/h"; command cp "$work/guard.b" "$work/b"; status=$guard_status
if [[ "$status" == 503 && ! -s "$work/b" ]]; then
  emit_post "$f" "A signed submit while the api cannot reach Postgres at all (pgbouncer stopped): the store guard cannot read the store, an empty 503 (D3490); the storefront's form keeps the buyer's data" /store/orders
else
  SPOOL_FINDINGS+=("with pgbouncer stopped the intake answered HTTP $status (body $(command wc -c <"$work/b") bytes), not the empty 503 of D3490")
  emit_post "$f" "FINDING: a signed submit while the api cannot reach Postgres at all (pgbouncer stopped) answered $status, not the empty 503 of D3490" /store/orders
fi
