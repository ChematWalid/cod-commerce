#!/usr/bin/env bash
# Proof-of-working evidence for P4.S1 (CLAUDE.md §3a.14; plan P4.S1 Task 15): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh), seeds the demo businesses, gives the Arabic store a
# checkout product and eight pending orders through the api's intake, and records every REST endpoint order-ops adds:
# the cancel reasons (CRUD and "suggested"), the order settings, the custom statuses, the order actions (confirm and its
# second call, cancel with no reason needed, the reason-required and ask-for-note refusals, restore, a custom status,
# schedule, trust-device, mark-spam), the timeline and comments, the duplicate prefill, the duplicate and pre-confirm,
# and the other business's owner getting 404; screenshots Settings → Status customization (empty, filled, and the
# create-status dialog) in Arabic (RTL) and English, desktop and 375 px; and tears the project down. Never touches `cod`
# or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S1.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S1.sh
#
# EV_KEEP_ON_FAIL=1 leaves a failed run's stack up. Host side it needs the built shared package
# (`pnpm --filter @cod/shared build`) and Playwright's Chromium (`apps/storefront`'s playwright-core).
#
# Data is synthetic. Store and business ids and channel tokens are placeholders after their use is asserted; quote tokens,
# passwords, session tokens and signatures are never written. The keys default to the .env.example placeholders, never a
# minted value.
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

export EV_SESSION=P4.S1 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# cancel-reasons, order-settings, custom-status, order-actions, order-timeline-comments, order-duplicate, order-isolation.
TRANSCRIPT_COUNT=7
# 3 screens (empty, filled, dialog) x {ar, en} x {desktop, mobile}.
SCREEN_COUNT=12
ev_stack_env
trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens"
ev_signins
ev_catalog

run_screens() { # run_screens empty|filled
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S1-screens.mjs \
    "$API_HOST_PORT" "$work/shots" "$1" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)
}

# The empty states come first: the API section below seeds the reasons and the statuses.
run_screens empty
# shellcheck source=P4.S1-api.sh
. scripts/evidence/P4.S1-api.sh
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
((${#MISMATCHES[@]} == 0)) || fail "${#MISMATCHES[@]} assertions of the API section were wrong:
$(printf '%s\n' "${MISMATCHES[@]}")"
run_screens filled
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P4.S1 (order states: custom statuses, cancel reasons, order actions, timeline and comments, duplicate)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S1.sh\` (with
\`P4.S1-api.sh\`, \`P4.S1-screens.mjs\` and the shared \`scripts/evidence/lib/p3-s4-*\`); nothing here is hand-written
except the "What was seen" notes. Data is synthetic: the demo seed's two businesses (the Arabic store \`$DEMO_HOST\` is the
first business's, \`$SECOND_HOST\` the second's), one checkout product (\`$AR_PRODUCT_TITLE\`), a made-up buyer
(\`$BUYER_NAME\`, \`$BUYER_PHONE\`) and eight pending orders of the first store placed through the api's signed intake.

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (\`APP_ENV=$APP_ENV\`).

## API transcripts

Every call is the business owner's Admin session (\`Authorization: Bearer\`, redacted) with the store's channel token
(\`vendure-token\`, redacted). Store, business and channel ids are placeholders; every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [\`api/cancel-reasons.md\`](api/cancel-reasons.md) | \`GET\` empty, \`POST /suggested\` (seven rows, asked twice), \`POST\` a reason, the duplicate name 409, \`PATCH\`, the empty \`PATCH\` 400, \`DELETE\` (archive), the list with order counts |
| [\`api/order-settings.md\`](api/order-settings.md) | \`GET\` the defaults, \`PUT\` off the contract 400 (the writes are in \`custom-status.md\`) |
| [\`api/custom-status.md\`](api/custom-status.md) | \`GET\` empty, \`POST\` an order status and a Tracking label, duplicate 409, an API status name 400, \`PATCH\`, the list; then \`PUT /order-settings\` with both switches on |
| [\`api/order-actions.md\`](api/order-actions.md) | \`confirm\` and its second call, an unknown id 404, \`cancel\` with the policy on (reason required 422, note required 422, the reason and note 200), the restore, the policy off (a cancel with nothing 200), \`PATCH\` with a custom status by name and a label name refused, \`schedule\` (past 400, tomorrow 200), \`trust-device\` twice, \`mark-spam\` (pending 200, confirmed 409) |
| [\`api/order-timeline-comments.md\`](api/order-timeline-comments.md) | The timeline, the comments list, add (201), empty body 400, list, delete (204), delete again 404 |
| [\`api/order-duplicate.md\`](api/order-duplicate.md) | \`duplicate-prefill\`, \`duplicate\` (201, a new pending order), a priced line refused 400, \`pre-confirm\` |
| [\`api/order-isolation.md\`](api/order-isolation.md) | The second business's owner: confirm, timeline and a reason edit of the first business's ids all 404, their own lists empty |

## Screenshots

\`screens/statuses-<state>-<language>-<viewport>.png\`: Settings → Status customization (\`/dashboard/stores/active/settings/statuses\`)
of the first business's owner; \`ar\` is RTL, \`en\` LTR; desktop 1280 × 800 and mobile 375 × 812 (scale 2, touch, shot at CSS
pixels); \`reducedMotion: reduce\`. States: \`empty\` (no custom status, no cancel reason: the two empty states, whole page),
\`filled\` (after "Use suggested reasons" and two custom statuses, an order status and a Tracking label, both switches on, whole
page) and \`dialog\` (the create-status dialog with a name typed, viewport). $shot_count files, each at most 300 KB.

## Browser assertions in \`scripts/evidence/P4.S1-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v '^shot ' "$work/screens.log" | LC_ALL=C sort -u))

README
  [[ -f scripts/evidence/P4.S1-seen.md ]] && command cat scripts/evidence/P4.S1-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
