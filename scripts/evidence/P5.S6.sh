#!/usr/bin/env bash
# Proof-of-working evidence for P5.S6 (CLAUDE.md §3a.14): the real compose stack under its own project (cod-evidence,
# lib/p3-s4-stack.sh) with synthetic carriers in place of ZR Express and Maystro, then api/*.md (one transcript per flow)
# and screens/*.png (ar and en, desktop and phone). Tears the project down.
#
#   flock -o -w 5400 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.S6.sh
#
# **No request can reach a carrier.** The image's one way out to carriers (`guarded-carrier-http.js`) is replaced in the
# containers (lib/p5-synthetic-carrier.sh) by a client that only speaks to P5.S6-carrier-stub.mjs on the project's
# network, and the run stops when the module is not found or not replaced.
#
# Host side it needs what P5.S1.sh needs. EV_SKIP_BUILD=1 reuses the image of the last product commit.
# The README's "What was seen" part is scripts/evidence/P5.S6-seen.md.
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
# shellcheck source=lib/p5-synthetic-carrier.sh
. scripts/evidence/lib/p5-synthetic-carrier.sh

export EV_SESSION=P5.S6 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=12
# three connect forms, the accounts, the refused dispatch = 5 x {ar, en} x {desktop, mobile}.
SCREEN_COUNT=20
ev_stack_env

trap on_exit EXIT
build_image
use_synthetic_carrier scripts/evidence/P5.S6-carrier-stub.mjs
ev_stack_up carrier
assert_synthetic_carrier
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins
ev_catalog

# shellcheck source=P5.S6-api.sh
. scripts/evidence/P5.S6-api.sh

reset_limits
flag_carriers_api
connect_api
noest_api
reset_limits
zr_api
maystro_api
reset_limits
isolation_api
volumetric_api
write_carrier_facts
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P5.S6-screens.mjs "$api/dashboard" \
    "$work/shots" "$work/facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $tag had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/" # kept as they come: a later failure loses $work
done
assert_noest_unasked

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P5.S6 (ZR Express, Maystro and NOEST)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P5.S6.sh\` (with
\`P5.S6-api.sh\`, \`P5.S6-screens.mjs\` and \`scripts/evidence/lib/*\`); only "What was seen" is hand-written. Data is synthetic.

**No carrier was called.** The api and the worker run with their one way out to carriers replaced by a client that only
speaks to synthetic carriers (\`P5.S6-carrier-stub.mjs\`), written from the \`API-SOURCE.md\` of \`plugins/carrier-zr\` and
\`plugins/carrier-maystro\`. So this proves our side of the exchange, not the carriers' APIs: that needs real accounts, and
the platform flag stays off until then. NOEST was asked nothing at all, which the run checks at the synthetic carriers.

Not shown: an exchange parcel, the validation of a ZR Express parcel by hand, Maystro's own labels, statuses that are
polled, and two first dispatches of one variant with Maystro at the same moment.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [\`api/%s\`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\` (1280 and 375 wide).

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P5.S6-seen.md ]] && command cat scripts/evidence/P5.S6-seen.md
} >"$out/README.md"

secret_values+=("$ZR_KEY" "$ZR_WEBHOOK_SECRET" "$ZR_SIGNING_TEXT" "$MAYSTRO_TOKEN" "$NOEST_GUID" "$NOEST_TOKEN")
ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
