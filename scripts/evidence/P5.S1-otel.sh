#!/usr/bin/env bash
# The observability evidence of P5.S1 (ADR 0015, 0019 §6): the built api and worker of HEAD export over OTLP to the pinned
# collector of docker-compose.yml, which also forwards metrics to a throwaway Prometheus (its OTLP receiver names series
# as Grafana Cloud does: unit and _total suffixes). Two rounds of dispatches (succeeded, failed, one preflight refusal,
# one account connected), then: the raw metric points and spans the collector printed, the labels of the carriers series,
# every expression of ops/grafana/dashboards/delivery.json and of the dispatch alerts run through Prometheus's HTTP API.
# Writes docs/evidence/P5.S1/otel/ and tears the cod-evidence project down. No image is pulled; no carrier is called.
#
#   flock -o -w 3600 /tmp/cod-heavy-jobs.lock timeout 3600 bash scripts/evidence/P5.S1-otel.sh
#
# Host side as P5.S1.sh. The collector runs without its tail sampler here, so every span reaches the debug exporter.
set -euo pipefail
cd "$(dirname "$0")/../.."
# shellcheck source=../lib/wait-http.sh
. scripts/lib/wait-http.sh
# shellcheck source=lib/p3-s4-stack.sh
. scripts/evidence/lib/p3-s4-stack.sh
# shellcheck source=lib/p3-s4-http.sh
. scripts/evidence/lib/p3-s4-http.sh
# shellcheck source=lib/p3-s4-catalog.sh
. scripts/evidence/lib/p3-s4-catalog.sh

export EV_SESSION="${EV_SESSION:-P5.S1}" EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# Longer than the server's metric export interval (60 s), so every series has two samples for rate().
EXPORT_WAIT_SECONDS=75
PROMETHEUS_PORT=29090
ev_stack_env

PROMETHEUS_IMAGE=$(scripts/ops/tool.sh image promtool)
COLLECTOR_IMAGE=$(scripts/ops/tool.sh image otelcol)
for image in "$PROMETHEUS_IMAGE" "$COLLECTOR_IMAGE"; do
  docker image inspect "${image/:*@/@}" >/dev/null 2>&1 || fail "$image is not on this machine (never pulled here)"
done

cat >"$work/prom.yaml" <<'YAML'
exporters:
  otlphttp/prom:
    endpoint: http://prometheus:9090/api/v1/otlp
service:
  pipelines:
    traces:
      processors: [memory_limiter, transform/scrub, batch]
    metrics:
      exporters: [debug, otlphttp/prom]
YAML
cat >"$work/override.yml" <<YAML
services:
  otel-collector:
    pull_policy: never
    command: ['--config=/etc/otelcol-contrib/config.yaml', '--config=/etc/otelcol-contrib/prom.yaml']
    volumes: ['$work/prom.yaml:/etc/otelcol-contrib/prom.yaml:ro']
    mem_limit: 400m
  prometheus:
    pull_policy: never
    image: $PROMETHEUS_IMAGE
    command: ['--config.file=/etc/prometheus/prometheus.yml', '--web.enable-otlp-receiver']
    ports: ['127.0.0.1:$PROMETHEUS_PORT:9090']
YAML
chmod 644 "$work/prom.yaml"
export COMPOSE_FILE="docker-compose.yml:$work/override.yml" COMPOSE_PROFILES=ops COLLECTOR_DEBUG_VERBOSITY=detailed
export COMPOSE_OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318

trap on_exit EXIT
ev_image_commit
if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
  timeout "${EV_BUILD_TIMEOUT_SECONDS:-3000}" docker compose build migrate
  docker tag "$APP_IMAGE" "$built_tag"
fi
export EV_SKIP_BUILD=1
ev_stack_up prometheus otel-collector
otel=$out/otel
rm -rf "$otel"
mkdir -p "$otel"
ev_signins
ev_catalog
# shellcheck source=P5.S1-api.sh
. scripts/evidence/P5.S1-api.sh
setup_people

# One round: an account connected, two orders dispatched, one refused before any parcel, and one that fails in the job
# (it is cancelled while the worker is paused, so the job finds it not confirmed).
round() {
  local first second pending late account batch
  reset_limits
  rest POST /delivery/carriers "$(connect_body "Signals courier $1" "$courier")" "$owner" "$demo"; expect_status connect 201
  account=$(js 'b.id' "$work/b")
  new_order "Signal Buyer $1" yes; first=$ORDER_ID
  new_order "Signal Buyer $1" yes; second=$ORDER_ID
  new_order "Signal Buyer $1" no; pending=$ORDER_ID
  new_order "Signal Buyer $1" yes; late=$ORDER_ID
  rest POST /orders/dispatch "$(dispatch_body "$account" "$first" "$second" "$pending")" "$owner" "$demo"; expect_status dispatch 202
  batch=$(js 'b.dispatchBatchId' "$work/b")
  wait_batch "$batch"
  docker compose pause worker >/dev/null
  rest POST /orders/dispatch "$(dispatch_body "$account" "$late")" "$owner" "$demo"; expect_status "late dispatch" 202
  batch=$(js 'b.dispatchBatchId' "$work/b")
  rest POST "/orders/cancel/$late" '{}' "$owner" "$demo"; [[ "$status" =~ ^20 ]] || fail "cancel the queued order: $status $(command head -c 500 "$work/b")"
  docker compose unpause worker >/dev/null
  wait_batch "$batch"
  assert_js "the paused order failed" 'b.nonDispatchedOrders.length===1&&b.failureReasons[0].reason==="notConfirmed"' "$work/b"
}

# shellcheck source=/dev/null
[[ -z "${OTEL_CALLS:-}" ]] || . "$OTEL_CALLS"

round one
sleep "$EXPORT_WAIT_SECONDS"
round two
sleep "$EXPORT_WAIT_SECONDS"

docker compose logs --no-color --no-log-prefix otel-collector >"$work/collector.log" 2>&1
node "${OTEL_REPORT:-scripts/evidence/P5.S1-otel-report.mjs}" "$work/collector.log" "http://127.0.0.1:$PROMETHEUS_PORT" "$otel" "$image_commit"
for secret in "${secret_values[@]}" "${session_tokens[@]}"; do
  if command grep -rqaF -- "$secret" "$otel"; then fail "a secret appears in $otel"; fi
done
# A further check against this run's data, while the stack is still up (P5 monitoring: the Grafana check).
if [ -n "${OTEL_AFTER:-}" ]; then bash "$OTEL_AFTER"; fi
echo "EVIDENCE-OK: $otel/README.md"
