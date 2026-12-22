# shellcheck shell=bash
# Signed calls of the P5 monitoring endpoints (#554), sourced by P5.S1-otel.sh with its stack up, before the
# metrics are exported. Writes docs/evidence/P5.monitoring/api/client-events.md.
events=docs/evidence/P5.monitoring/api/client-events.md
mkdir -p "${events%/*}"
begin "$events" 'POST /store/client-events' 'A buyer’s browser reports a failed checkout step (#554), relayed and signed by the storefront.'
reset_limits
api_post /store/client-events "$demo_store" '{"event":"order_failed"}'
expect_status "client event" 204
emit_post "$events" 'A known event' /store/client-events
api_post /store/client-events "$demo_store" '{"event":"order_failed","phone":"0555000000"}'
expect_status "extra field" 400
emit_post "$events" 'Any other field is refused' /store/client-events
api_post /store/client-events unsigned '{"event":"order_failed"}'
expect_status unsigned 404
emit_post "$events" 'An unsigned call' /store/client-events

# Storefront pages, so its request and cache metrics have data.
for _ in 1 2 3 4; do
  for path in / /products; do
    site_call GET "$path" demo.localhost -
    expect_status "storefront $path" 200
  done
done
