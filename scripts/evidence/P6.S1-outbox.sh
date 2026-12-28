# shellcheck shell=bash
# shellcheck source=P5.S2-api.sh
. scripts/evidence/P5.S2-api.sh
# shellcheck source=lib/p4-rest.sh
. scripts/evidence/lib/p4-rest.sh

CONSUMER=inventory-orders
FAILED_WAIT_SECONDS=420
RECONCILED_WAIT_SECONDS=600
RETRY_SCRIPT=apps/server/dist/main-outbox-retry.js
RETRY_COMMAND="docker compose run --rm --no-deps --entrypoint node migrate $RETRY_SCRIPT"

figures_sql() {
  printf '%s' "SELECT (SELECT \"stockOnHand\" FROM stock_level WHERE \"productVariantId\" = $ar_variant) AS on_shelf," \
    " (SELECT count(*) FROM goods_back WHERE \"codOrderId\" = ${IDS[back]}) AS return_rows," \
    " (SELECT string_agg(reason || ' ' || bucket || ' ' || direction || ' ' || quantity, ', ' ORDER BY \"recordedAt\", id)" \
    " FROM inventory_movement WHERE \"codOrderId\" = ${IDS[back]}) AS history"
}
figures() { sql_one "$(figures_sql)"; }
show_sql() { emit_cli "$ops" "$1" "psql -At -c '$2'" "$(sql_one "$2")"; }

of_the_order() {
  printf '%s' "FROM outbox_delivery d JOIN outbox_event e ON e.id = d.\"outboxId\" AND e.\"createdAt\" = d.\"createdAt\"" \
    " WHERE d.\"businessId\" = $demo_business AND d.consumer = '$CONSUMER' AND e.\"aggregateId\" = ${IDS[back]} AND e.topic IN ($1)"
}
delivery_sql() {
  printf '%s' "SELECT status, attempts, \"lastError\" FROM outbox_delivery WHERE \"outboxId\" = $outbox_id AND consumer = '$CONSUMER'"
}

wait_deliveries() {
  local wanted=$1 topics=$2 seconds=$3 deadline=$((SECONDS + $3))
  until [[ "$(sql_one "SELECT string_agg(DISTINCT d.status, ',') $(of_the_order "$topics")")" == "$wanted" ]]; do
    ((SECONDS < deadline)) || fail "the $CONSUMER deliveries did not end '$wanted' in $seconds s"
    sleep 5
  done
}

worker_lines() { docker compose logs --no-color worker | command sed -E 's/\x1b\[[0-9;]*m//g' | command grep -E "$1" | command tail -1; }

put_back() {
  local title=$1 business=$2 wanted=$3 said=$4 output code=0
  output=$(timeout 600 docker compose run --rm --no-deps --entrypoint node migrate "$RETRY_SCRIPT" \
    "$outbox_id" "$CONSUMER" "$business" 2>&1) || code=$?
  output=$(command sed -E 's/\x1b\[[0-9;]*m//g' <<<"$output")
  emit_cli "$ops" "$title (exit $code)" "$RETRY_COMMAND $outbox_id $CONSUMER $business" "$output"
  if [[ "$wanted" == accepted ]]; then ((code == 0)) || fail "$title: exit $code: $output"; else ((code != 0)) || fail "$title: was not refused"; fi
  command grep -qF "$said" <<<"$output" || fail "$title: the output does not say '$said': $output"
}

prepare_one_order() {
  reset_limits
  as_owner
  new_product 'Synthetic jacket'
  ar_variant=$VARIANT_ID
  count_item "$ar_variant"
  setup_people
  rest POST /delivery/carriers "$(connect_body 'Centre courier' "$courier")" "$owner" "$demo"; expect_status connect 201
  account=$(js 'b.id' "$work/b"); remember_id ACCOUNT "$account"
  parcel_order back 'Nour Belaid' '1 Rue Didouche Mourad'
}

dispatch_the_order() {
  rest POST /orders/dispatch "$(dispatch_body "$account" "${IDS[back]}")" "$owner" "$demo"; expect_status dispatch 202
  wait_batch "$(js 'b.dispatchBatchId' "$work/b")"
}

open_a_return() {
  local item
  rest POST "/orders/deliver/${IDS[back]}" - "$owner" "$demo"; expect_status deliver 201
  rest GET "/orders/${IDS[back]}/returnable" - "$owner" "$demo"; expect_status returnable 200
  item=$(js 'b.items[0].itemId' "$work/b")
  rest POST "/orders/${IDS[back]}/returns" "{\"items\":[{\"itemId\":\"$item\",\"quantity\":1}]}" "$owner" "$demo"
  expect_status "open return" 201
  return_id=$(js 'b.id' "$work/b")
}

refuse_sent_goods() {
  sql_one 'CREATE FUNCTION evidence_refuse_row() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION $m$evidence: goods_out takes no row$m$; END $$; CREATE TRIGGER evidence_refuse_row BEFORE INSERT ON goods_out FOR EACH ROW EXECUTE FUNCTION evidence_refuse_row()' >/dev/null
}
take_sent_goods_again() {
  sql_one 'DROP TRIGGER evidence_refuse_row ON goods_out; DROP FUNCTION evidence_refuse_row()' >/dev/null
}

process_the_return() {
  local body="{\"products\":[{\"variantId\":\"$ar_variant\",\"totalQuantity\":1,\"damageQuantity\":0}]}"
  rest POST "/orders/returns/process/$return_id" "$body" "$owner" "$demo"
  expect_status "process return" 200
  emit_rest "$ops" "A return of the unit is processed: 1 arrived, none damaged" POST "/orders/returns/process/$return_id" "$body"
  [[ "$(figures)" == '5|1|'*return_restocked* ]] || fail "the figures after the return: '$(figures)'"
  show_sql "Its unit is on the shelf at once: a return moves its stock itself, with no delivery" "$(figures_sql)"
}

outbox_retry() {
  local account line failed_row
  prepare_one_order
  ops="$out/ops/outbox-retry.md"
  begin "$ops" "Put a failed delivery back (docs/ops/runbook.md)" "A dispatched order of one unit, whose \`$CONSUMER\` deliveries fail for good because a database trigger, added and dropped by the script, refuses its row in \`goods_out\`. The queue's own 8 attempts are waited for as they are."
  show_sql "Before the order is dispatched: 5 counted" "$(figures_sql)"
  refuse_sent_goods
  emit_cli "$ops" "The cause" "psql" "CREATE TRIGGER evidence_refuse_row BEFORE INSERT ON goods_out: raises an exception"
  dispatch_the_order
  wait_deliveries failed "'order.dispatched', 'order.fulfilment_changed'" "$FAILED_WAIT_SECONDS"
  outbox_id=$(sql_one "SELECT d.\"outboxId\" $(of_the_order "'order.dispatched'")")
  line=$(worker_lines "Outbox delivery $outbox_id:$CONSUMER of business $demo_business failed")
  [[ -n "$line" ]] || fail "the worker did not log the failed delivery"
  emit_cli "$ops" "The worker's log" "docker compose logs worker" "$(worker_lines "inventory\.sync_failed.*$outbox_id")"$'\n'"$line"
  failed_row=$(sql_one "$(delivery_sql)")
  [[ "$failed_row" == 'failed|8|'* ]] || fail "the delivery is '$failed_row'"
  show_sql "The delivery ended failed" "$(delivery_sql)"
  [[ "$(figures)" == '4|0|' ]] || fail "the figures after the failure: '$(figures)'"
  show_sql "The figures are behind: the unit left the shelf, and the history does not say so" "$(figures_sql)"
  put_back "Another business's id: refused" "$second_business" refused 'has no failed delivery'
  [[ "$(sql_one "$(delivery_sql)")" == "$failed_row" ]] || fail "another business changed the delivery"
  take_sent_goods_again
  emit_cli "$ops" "The cause is removed" "psql" "DROP TRIGGER evidence_refuse_row ON goods_out"
  put_back "The runbook's command" "$demo_business" accepted outbox.retry.reopened
  wait_deliveries done "'order.dispatched'" "$RECONCILED_WAIT_SECONDS"
  show_sql "The job-reconciler queued it, and it ended done" "$(delivery_sql)"
  [[ "$(figures)" == '4|0|order_dispatched shelf out 1' ]] || fail "the figures after the retry: '$(figures)'"
  show_sql "The figures are right: the history has the unit that left, once" "$(figures_sql)"
  put_back "The same command again: refused" "$demo_business" refused 'has no failed delivery'
  open_a_return
  process_the_return
}
