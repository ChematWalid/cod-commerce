#!/usr/bin/env bash
# The dashboards of this run's data in Grafana: checked and shot (called by P5.S1-otel.sh with its stack still up).
set -euo pipefail
cd "$(dirname "$0")/../.."
PROM_CONTAINER="$(docker compose ps -q prometheus)" SHOTS_DIR="$PWD/docs/evidence/P5.monitoring/screens" \
  bash scripts/ops/grafana-check.sh
