#!/usr/bin/env bash
# The dashboards of this run's data in Grafana: checked and shot (called by P5.S1-otel.sh with its stack still up).
set -euo pipefail
cd "$(dirname "$0")/../.."
PROM_CONTAINER="$(docker compose ps -q prometheus)" SHOTS_DIR="$PWD/docs/evidence/P5.monitoring/screens" \
  bash scripts/ops/grafana-check.sh

# The storefront's own series reached Prometheus, and the browser report was counted (#554).
values=docs/evidence/P5.monitoring/api/storefront-metrics.md
printf '# Storefront series after the run (#554)\n\n' >"$values"
for query in \
  'sum by (event) (storefront_client_issues_total) > 0' \
  'sum by (route, status) (storefront_request_duration_seconds_count)' \
  'sum by (layer, result) (storefront_cache_lookups_total)'; do
  answer=$(curl -sS --max-time 30 --get http://127.0.0.1:29090/api/v1/query --data-urlencode "query=$query" |
    node -e 'const r=JSON.parse(require("fs").readFileSync(0,"utf8")).data.result; if (r.length===0) process.exit(1); console.log(r.map((s)=>JSON.stringify(s.metric)+" "+s.value[1]).sort().join("\n"))') ||
    { echo "no series for $query" >&2; exit 1; }
  printf '## `%s`\n\n```text\n%s\n```\n\n' "$query" "$answer" >>"$values"
done
