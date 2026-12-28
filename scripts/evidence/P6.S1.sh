#!/usr/bin/env bash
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
# shellcheck source=lib/p3-s4-checks.sh
. scripts/evidence/lib/p3-s4-checks.sh

export EV_SESSION=P6.S1 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=8
ev_stack_env

trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/ops" "$out/screens"
mkdir -p "$out/api" "$out/ops" "$out/screens"
ev_signins

# shellcheck source=P6.S1-api.sh
. scripts/evidence/P6.S1-api.sh

inventory_api

((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"

# shellcheck source=P6.S1-outbox.sh
. scripts/evidence/P6.S1-outbox.sh

outbox_retry

# shellcheck source=P6.S1-sold-out.sh
. scripts/evidence/P6.S1-sold-out.sh

sold_out_evidence
((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"

{
  command cat <<README
# Evidence for P6.S1 (inventory: counting, adding, adjusting, editing, stop counting, sold out follows stock)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P6.S1.sh\` (with \`P6.S1-api.sh\` and
\`P6.S1-outbox.sh\`, \`P6.S1-sold-out.sh\`, \`P6.S1-sold-out-screens.mjs\` and \`scripts/evidence/lib/*\`). Data is synthetic. One stock total is set by SQL to reach the largest countable figure.

## Operations

[\`ops/outbox-retry.md\`](ops/outbox-retry.md): a failed stock event put back with the runbook's command.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## Screens

Sold out follows stock, in [\`screens/\`](screens/): the dashboard (ar, en) and the storefront (ar, fr, en), desktop and 390 px.

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)
README
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
