#!/usr/bin/env bash
# Proof-of-working evidence for P3.S5a (CLAUDE.md §3a.14): re-runs every local check of the session against the role
# image, one after the other, each on its own compose project (never `cod`), and writes docs/evidence/P3.S5a/README.md
# with each step's result, duration and output:
#   image    scripts/ops/image-check.sh        (reuses the image; EV_BUILD=1 builds it first)
#   restore  scripts/ops/restore-test.sh       (pgBackRest point-in-time restore, twice)
#   k6       scripts/ops/k6-check.sh           (warm-up, smoke, 60 s constant load, flash sale)
#   otel     scripts/evidence/P3.S5a-otel.sh   (collector metrics dump, slow-query report)
#   scrub    scripts/ops/otel-scrub-check.sh   (spans and a log record through the collector's transform/scrub)
#   chaos    scripts/ops/chaos-local.sh        (Valkey, worker and Postgres-connection chaos)
# A failing step is recorded and the next one still runs; the script exits 1 when any step failed.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 3600 bash scripts/evidence/P3.S5a.sh
#   EV_STEPS="chaos k6" ... runs only those steps (the README keeps the other rows of the last full run)
#
# Data is synthetic; no value of .env is ever printed. Never add `set -x`.
set -euo pipefail
cd "$(dirname "$0")/../.."

readonly ALL_STEPS="image restore k6 otel scrub chaos"
readonly STEP_TIMEOUT_S=2400
steps=${EV_STEPS:-$ALL_STEPS}
out=docs/evidence/P3.S5a
results=$out/run-results.tsv
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0

command_of() {
  case "$1" in
    image) echo "env IC_SKIP_BUILD=$([[ "${EV_BUILD:-}" == 1 ]] && echo 0 || echo 1) bash scripts/ops/image-check.sh" ;;
    restore) echo "bash scripts/ops/restore-test.sh" ;;
    k6) echo "bash scripts/ops/k6-check.sh" ;;
    otel) echo "bash scripts/evidence/P3.S5a-otel.sh" ;;
    scrub) echo "bash scripts/ops/otel-scrub-check.sh" ;;
    chaos) echo "bash scripts/ops/chaos-local.sh" ;;
    *) return 1 ;;
  esac
}
output_of() {
  case "$1" in
    image) echo "image-check.md, api/api-readyz.md, sbom/summary.md" ;;
    restore) echo "restore-test.md" ;;
    k6) echo "k6/" ;;
    otel) echo "otel/metrics-dump.md, otel/slow-queries.md" ;;
    scrub) echo "otel/scrub-check.md" ;;
    chaos) echo "chaos-local.md" ;;
  esac
}

# run_step <name>: runs one step with its own timeout, keeps the tail of its log, records the row.
run_step() {
  local name=$1 cmd started status=PASS
  cmd=$(command_of "$name") || { echo "P3.S5a: unknown step '$name'" >&2; exit 64; }
  echo "P3.S5a: step $name: $cmd"
  started=$SECONDS
  # shellcheck disable=SC2086 # the command line is a fixed string of command_of.
  timeout "$STEP_TIMEOUT_S" $cmd >"$work/$name.log" 2>&1 || status=FAIL
  [[ "$status" == PASS ]] || { failed=$((failed + 1)); command tail -n 30 "$work/$name.log" >&2; }
  command grep -v "^$name	" "$results" 2>/dev/null >"$work/results.tsv" || true
  printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$status" "$((SECONDS - started))" "$(date -u +%Y-%m-%dT%H:%MZ)" "$cmd" >>"$work/results.tsv"
  command cp "$work/results.tsv" "$results"
}

write_readme() {
  {
    echo "# Evidence for P3.S5a (image, ops code, IaC and observability as code)"
    echo
    echo "Produced by \`scripts/evidence/P3.S5a.sh\` from live local runs (CLAUDE.md §3a.14), last at commit"
    echo "\`$(git rev-parse --short HEAD)\`. Each step runs on its own compose project; data is synthetic."
    echo
    echo "| Step | Result | Seconds | Finished (UTC) | Command | Output |"
    echo "|---|---|---|---|---|---|"
    local name status secs at cmd
    for name in $ALL_STEPS; do
      IFS=$'\t' read -r _ status secs at cmd < <(command grep "^$name	" "$results" || printf '%s\tnot run\t-\t-\t-\n' "$name")
      echo "| $name | $status | $secs | $at | \`$cmd\` | $(output_of "$name") |"
    done
    echo
    echo "Also in this folder, from their own scripts: \`ansible-check.md\` (scripts/ops/ansible-check.sh),"
    echo "\`garage-lifecycle.md\` (scripts/ops/garage-lifecycle-check.sh)."
    echo "What the chaos results mean: \`docs/ops/chaos-local.md\`. Image findings: \`docs/ops/image-vulns.md\`."
  } >"$out/README.md"
}

mkdir -p "$out"
for step in $steps; do run_step "$step"; done
write_readme
if ((failed > 0)); then
  echo "P3.S5a: $failed step(s) failed ($out/README.md)" >&2
  exit 1
fi
echo "P3.S5a-EVIDENCE-OK ($out/README.md)"
