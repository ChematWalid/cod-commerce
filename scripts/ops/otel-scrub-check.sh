#!/usr/bin/env bash
# Feeds synthetic spans and a log record through the live collector of docker-compose.yml (own project, ops profile,
# nothing published, no receiver target running) and checks what the debug exporter printed after transform/scrub:
# a Redis EVALSHA statement keeps only its command name (old and new semantic conventions), a SQL literal becomes '?',
# and a log message loses its phone number, e-mail and IP address. Writes the evidence to
# docs/evidence/P3.S5a/otel/scrub-check.md and exits 1 when anything identifying got through. Never touches `cod`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 600 bash scripts/ops/otel-scrub-check.sh
#
# Data is synthetic: documentation addresses (RFC 5737, example.com) and a made-up phone number.
set -euo pipefail
cd "$(dirname "$0")/../.."

set -a
# shellcheck source=/dev/null # the committed placeholders: synthetic values only.
. ./.env.example
set +a
export COMPOSE_PROJECT_NAME=cod-p3s5a-scrub COMPOSE_PROFILES=ops COLLECTOR_DEBUG_VERBOSITY=detailed
readonly NODE_IMAGE='node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c'
readonly OUT=docs/evidence/P3.S5a/otel/scrub-check.md
readonly CLIENT_IP='203.0.113.7' PHONE='0555 12 34 56' EMAIL='buyer@example.com'

cleanup() { docker compose down -v --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker compose up -d --no-deps otel-collector
network="${COMPOSE_PROJECT_NAME}_default"

# One trace per span, each with status ERROR so tail sampling keeps it; times are "now" so nothing is dropped as stale.
docker run --rm -i --network "$network" -e CLIENT_IP="$CLIENT_IP" -e PHONE="$PHONE" -e EMAIL="$EMAIL" "$NODE_IMAGE" \
  node --input-type=module - <<'JS'
const { CLIENT_IP, PHONE, EMAIL } = process.env;
const now = BigInt(Date.now()) * 1_000_000n;
const str = (key, value) => ({ key, value: { stringValue: value } });
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const span = (name, attributes) => ({
  traceId: hex(16), spanId: hex(8), name, kind: 3, status: { code: 2 },
  startTimeUnixNano: String(now), endTimeUnixNano: String(now + 2_000_000n), attributes,
});
const resource = { attributes: [str('service.name', 'cod-scrub-check')] };
const traces = { resourceSpans: [{ resource, scopeSpans: [{ scope: { name: 'scrub-check' }, spans: [
  span('evalsha', [str('db.system', 'redis'), str('db.statement', `evalsha 9f1c 1 rl:checkout:${CLIENT_IP} 10 60`)]),
  span('evalsha', [str('db.system.name', 'valkey'),
    str('db.query.text', `evalsha 7a2b 8 bull:dispatch:wait {"phone":"${PHONE}"}`)]),
  span('select', [str('db.system', 'postgresql'), str('db.statement', `SELECT 1 FROM buyer WHERE phone = '${PHONE}'`)]),
] }] }] };
const logs = { resourceLogs: [{ resource, scopeLogs: [{ scope: { name: 'scrub-check' }, logRecords: [{
  timeUnixNano: String(now), severityText: 'INFO', severityNumber: 9,
  body: { stringValue: `order placed for ${PHONE} (+213 555 12 34 56) by ${EMAIL} from ${CLIENT_IP}` },
}] }] }] };
for (const [path, body] of [['v1/traces', traces], ['v1/logs', logs]]) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const res = await fetch(`http://otel-collector:4318/${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
      console.log(`${path}: HTTP ${res.status}`);
      break;
    } catch (error) {
      if (attempt >= 30) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}
JS

# tail_sampling decides after 10 s and the batch flushes every 5 s.
logs=''
for _ in $(seq 1 30); do
  logs="$(docker compose logs --no-color --no-log-prefix otel-collector 2>&1)"
  if [[ $(grep -c 'Span #' <<<"$logs") -ge 3 ]] && grep -q 'LogRecord #' <<<"$logs"; then break; fi
  sleep 2
done

printed="$(grep -E -- '-> (db\.statement|db\.query\.text)|^Body:|[[:space:]]Body:' <<<"$logs" | sed -E 's/^[[:space:]]+//')"
failures=()
grep -qF "$CLIENT_IP" <<<"$logs" && failures+=("the client address $CLIENT_IP got through")
grep -qE '0555|555 12|\+213' <<<"$logs" && failures+=('a phone number got through')
grep -qF "$EMAIL" <<<"$logs" && failures+=('an e-mail address got through')
[[ $(grep -c -- '-> db.statement: Str(evalsha)' <<<"$logs") -eq 1 ]] || failures+=('db.statement of the redis span is not "evalsha"')
[[ $(grep -c -- '-> db.query.text: Str(evalsha)' <<<"$logs") -eq 1 ]] || failures+=('db.query.text of the valkey span is not "evalsha"')
grep -qF "phone = '?'" <<<"$logs" || failures+=('the SQL literal was not replaced')
grep -qF 'Body: Str(order placed for <phone> (<phone>) by <email> from <ip>)' <<<"$logs" ||
  failures+=('the log message was not redacted')

mkdir -p "$(dirname "$OUT")"
{
  echo '# P3.S5a: collector scrub check (transform/scrub, live collector)'
  echo
  echo "Recorded $(date -u +%Y-%m-%dT%H:%MZ) by \`scripts/ops/otel-scrub-check.sh\` against the collector of"
  echo "docker-compose.yml (project \`$COMPOSE_PROJECT_NAME\`, debug exporter at \`detailed\`). Synthetic input:"
  echo
  echo "- redis span, \`db.statement\` = \`evalsha 9f1c 1 rl:checkout:<client ip> 10 60\`"
  echo "- valkey span (new conventions), \`db.query.text\` = \`evalsha 7a2b 8 bull:dispatch:wait {\"phone\":…}\`"
  echo "- postgresql span, \`db.statement\` with a quoted phone literal"
  echo '- log record whose message holds a phone number (two forms), an e-mail and a client address'
  echo
  echo '## What the debug exporter printed'
  echo
  echo '```text'
  echo "$printed"
  echo '```'
  echo
  if [[ ${#failures[@]} -eq 0 ]]; then
    echo 'Result: PASS (no client address, phone number or e-mail address reached the exporter).'
  else
    echo 'Result: FAIL'
    printf -- '- %s\n' "${failures[@]}"
  fi
} >"$OUT"

cat "$OUT"
[[ ${#failures[@]} -eq 0 ]]
