#!/usr/bin/env bash
# Live proof of the P5 monitoring signals (issues 555, 556, 628): the run of P5.S1-otel.sh (built api and worker,
# pinned collector, throwaway Prometheus, two rounds of dispatches that use jobs, the outbox and scheduled tasks),
# reported by P5.monitoring-report.mjs. Writes docs/evidence/P5.monitoring/otel/.
#
#   flock -o -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.monitoring.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
OTEL_AFTER=scripts/evidence/P5.monitoring-grafana.sh EV_SESSION=P5.monitoring OTEL_CALLS=scripts/evidence/P5.monitoring-calls.sh OTEL_REPORT=scripts/evidence/P5.monitoring-report.mjs exec bash scripts/evidence/P5.S1-otel.sh
