#!/usr/bin/env bash
# Loads every dashboard of ops/grafana/dashboards into the pinned Grafana by file provisioning and runs each panel
# query against a Prometheus; fails when a dashboard does not load or a query errors (an empty answer is no error).
#
#   scripts/ops/grafana-check.sh
#
# PROM_CONTAINER: a running Prometheus to read (default: an empty throwaway one). SHOTS_DIR: one screenshot per
# dashboard is written there. Both containers sit on an internal docker network: nothing reaches outside, nothing is
# published; the host reaches Grafana on the bridge address. Anonymous viewing only. Everything is removed on exit.
set -euo pipefail
cd "$(dirname "$0")/../.."
readonly NET=cod-grafana-check GRAFANA=cod-grafana-check-ui PROM=cod-grafana-check-prom DS_UID=cod-prom
grafana_image=$(scripts/ops/tool.sh image grafana)
prometheus_image=$(scripts/ops/tool.sh image promtool)
work=$(mktemp -d)
cleanup() {
  [ "$?" = 0 ] || docker logs --tail 15 "$GRAFANA" 2>&1 | cut -c1-250 || true
  docker rm -fv "$GRAFANA" "$PROM" >/dev/null 2>&1 || true
  [ -z "${PROM_CONTAINER:-}" ] || docker network disconnect "$NET" "$PROM_CONTAINER" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

docker network create --internal "$NET" >/dev/null
if [ -n "${PROM_CONTAINER:-}" ]; then
  docker network connect --alias prom "$NET" "$PROM_CONTAINER"
else
  docker run -d --pull never --name "$PROM" --network "$NET" --network-alias prom "$prometheus_image" >/dev/null
fi

mkdir -p "$work/provisioning/datasources" "$work/provisioning/dashboards" "$work/dashboards"
printf 'apiVersion: 1\ndatasources:\n  - {name: Prometheus, type: prometheus, uid: %s, url: "http://prom:9090", isDefault: true, jsonData: {timeInterval: 60s}}\n' \
  "$DS_UID" >"$work/provisioning/datasources/prom.yaml"
printf 'apiVersion: 1\nproviders:\n  - {name: cod, type: file, options: {path: /var/lib/cod-dashboards}}\n' \
  >"$work/provisioning/dashboards/cod.yaml"
# File provisioning does not fill a dashboard's import input, as the import screen does: write the data source in.
for file in ops/grafana/dashboards/*.json; do
  command sed "s/\${DS_PROMETHEUS}/$DS_UID/g" "$file" >"$work/dashboards/$(basename "$file")"
done
chmod -R a+rX "$work"

docker run -d --pull never --name "$GRAFANA" --network "$NET" --memory 600m --tmpfs /var/lib/grafana:mode=1777 \
  -e GF_AUTH_ANONYMOUS_ENABLED=true -e GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer -e GF_AUTH_DISABLE_LOGIN_FORM=true \
  -e GF_ANALYTICS_REPORTING_ENABLED=false -e GF_ANALYTICS_CHECK_FOR_UPDATES=false \
  -e GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES=false -e GF_PLUGINS_PREINSTALL_DISABLED=true \
  -e GF_NEWS_NEWS_FEED_ENABLED=false \
  -v "$work/provisioning:/etc/grafana/provisioning:ro" -v "$work/dashboards:/var/lib/cod-dashboards:ro" \
  "$grafana_image" >/dev/null
address=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$GRAFANA")
node scripts/ops/grafana-check.mjs "http://$address:3000" ops/grafana/dashboards "$DS_UID" "${SHOTS_DIR:-}"
