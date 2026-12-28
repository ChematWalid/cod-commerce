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

export EV_SESSION=P6.S5 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=7
SCREEN_COUNT=52
ev_stack_env

trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins

# shellcheck source=lib/p4-rest.sh
. scripts/evidence/lib/p4-rest.sh
# shellcheck source=P6.S5-api.sh
. scripts/evidence/P6.S5-api.sh

reset_limits
study_api
((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"
grant_study_view
printf '{"channelToken":"%s"}' "$demo" >"$work/facts.json"
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P6.S5-screens.mjs "$api/dashboard" \
    "$work/shots" "$work/facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $tag had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/"
done

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P6.S5 (product study)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P6.S5.sh\` (with
\`P6.S5-api.sh\`, \`P6.S5-screens.mjs\` and \`scripts/evidence/lib/*\`). Data is synthetic.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\` (1280 and 375 wide).

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ ! -f scripts/evidence/P6.S5-seen.md ]] || command cat scripts/evidence/P6.S5-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
