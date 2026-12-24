#!/usr/bin/env bash
# Proof-of-working evidence for P5.S2 (CLAUDE.md §3a.14; plan P5.S2 Task 16): the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh) with synthetic dispatched parcels in every stage, then
# api/*.md (one transcript per tracking endpoint), screens/*.png (tracking list, drawer, dialogs, the order page notice;
# ar and en, desktop and phone), two label pages from real printed PDFs with their barcode read back by zbarimg, and the
# RTL/LTR page check of /tracking. Tears the project down. Data is synthetic; no carrier is called.
#
#   flock -o -w 5400 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.S2.sh
#
# Host side it needs what P5.S1.sh needs, plus pdftoppm and zbarimg. The README's "What was seen" part is
# scripts/evidence/P5.S2-seen.md.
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

export EV_SESSION=P5.S2 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=13
# list, filters, filter panel, filtered list, bulk bar, undispatch confirm, results, export ready, labels busy, labels ready, drawer overview,
# history, notes, deliver confirm, close confirm, order notice, two parcel warnings on the order page and in the drawer =
# 20 x {ar, en} x {desktop, mobile}, plus the two labels.
SCREEN_COUNT=82
ev_stack_env
# The private download links of labels and exports must be reachable from this host.
export S3_PUBLIC_ENDPOINT="http://127.0.0.1:$GARAGE_S3_HOST_PORT"

trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins
ev_catalog

# shellcheck source=P5.S2-api.sh
. scripts/evidence/P5.S2-api.sh

reset_limits
setup_people
seed_parcels
tracking_api
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P5.S2-screens.mjs "$api/dashboard" \
    "$work/shots" "$work/facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $tag had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/" # kept as they come: a later failure loses $work
done
page_check

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P5.S2 (tracking page, parcel drawer and labels)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P5.S2.sh\` (with
\`P5.S2-api.sh\`, \`P5.S2-screens.mjs\` and \`scripts/evidence/lib/p3-s4-*\`); only "What was seen" is hand-written.
Data is synthetic. **No carrier was called**: the only adapter is the Private Courier, which has no network, so
validate and refresh answer \`tracking.action-not-supported\`. Facts no endpoint can produce are planted by SQL: late
marks, older dispatch and stage times, one carrier word, one courier note, two orders set back to Confirmed (the
order page notice and closing it) and one finished refresh batch (the batch poll).

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.
- Page check of \`/tracking\` (\`dashboard-rtl.browser.test.ts -t tracking\`): $PAGE_CHECK

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [`api/%s`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\` (1280 and 375 wide), and \`screens/label-{ar,long}.png\`: pages of the PDF
the worker made, rendered by pdftoppm; zbarimg's read-back is in \`api/labels.md\`.

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P5.S2-seen.md ]] && command cat scripts/evidence/P5.S2-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
