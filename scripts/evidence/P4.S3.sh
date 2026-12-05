#!/usr/bin/env bash
# Proof-of-working evidence for P4.S3 (CLAUDE.md §3a.14; plan P4.S3 Task 14): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh), seeds the demo businesses, gives the Arabic store a
# checkout product with a published quantity offer and two one-piece pending orders through the api's intake, and
# records every REST endpoint P4.S3 adds: the order detail, the agent upsell (offer options, reprice preview, the switch),
# edit and its preview (a stale total 409 then 200), manual discounts, the buyer's contact, custom fields, client history,
# create and duplicate with their idempotency keys (and the replay), and the other business's owner getting 404;
# screenshots the detail with its upsell panel, the create form (empty, filled), the duplicate form with its banner and the
# edit form in Arabic (RTL) and English, desktop and 375 px; and tears the project down. Never touches `cod` or
# `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S3.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S3.sh
#
# Run it from a tree pinned to a commit (a detached second worktree): the build reads the tree and the run reads it
# again to the end, so another session's edits would reach the image or the run. EV_KEEP_ON_FAIL=1 leaves a failed run's
# stack up. Host side it needs `cp .env.example .env`, `pnpm install --frozen-lockfile`, the built shared package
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

export EV_SESSION=P4.S3 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# order-detail, order-upsell, order-edit, order-discounts, order-contact, order-custom-fields, order-client-history,
# order-create, order-isolation.
TRANSCRIPT_COUNT=9
# 6 screens (detail, upsell panel, create empty, create filled, duplicate, edit) x {ar, en} x {desktop, mobile}.
SCREEN_COUNT=24
ev_stack_env
trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens"
ev_signins
ev_catalog

# The API section places the orders and leaves ORDER_SHOT, the one-piece order the screens use, untouched.
# shellcheck source=P4.S3-api.sh
. scripts/evidence/P4.S3-api.sh
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
reset_limits
# A shot's failed check is reported at the end, so a run that finds a problem still leaves every screenshot to look at.
screens_failed=0
timeout 2400 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S3-screens.mjs \
  "$API_HOST_PORT" "$work/shots" "$ORDER_SHOT" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || screens_failed=1
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"
((screens_failed == 0)) || fail "the screens reported problems: $(command grep '^PROBLEM' "$work/screens.log" | command head -20)"
# Checked after the screens, so one run shows every wrong assertion of both parts.
((${#MISMATCHES[@]} == 0)) || fail "${#MISMATCHES[@]} assertions of the API section were wrong:
$(printf '%s\n' "${MISMATCHES[@]}")"

{
  command cat <<README
# Evidence for P4.S3 (order detail, edit, discounts, agent upsell, create and duplicate, custom fields, client history)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S3.sh\` (with
\`P4.S3-api.sh\`, \`P4.S3-screens.mjs\` and the shared \`scripts/evidence/lib/p3-s4-*\`); nothing here is hand-written
except the "What was seen" notes. Data is synthetic: the demo seed's two businesses (the Arabic store \`$DEMO_HOST\` is the
first business's, \`$SECOND_HOST\` the second's), one checkout product (\`$AR_PRODUCT_TITLE\`, 3,200 DZD) with a published
quantity offer (10 % from two pieces, 15 % and free delivery from three), a made-up buyer (\`$BUYER_NAME\`, \`$BUYER_PHONE\`)
and pending orders of the first store placed through the api's signed intake.

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (\`APP_ENV=$APP_ENV\`).

## API transcripts

Every call is the business owner's Admin session (\`Authorization: Bearer\`, redacted) with the store's channel token
(\`vendure-token\`, redacted). Store, business and channel ids are placeholders; every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [\`api/order-detail.md\`](api/order-detail.md) | \`GET /orders/:id/detail\` of a one-piece pending order, and of the same order after the edits |
| [\`api/order-upsell.md\`](api/order-upsell.md) | \`offer-options\` (the tiers above one piece), \`reprice-preview\`, then at two pieces and the switch to three (an \`edit\` with the option's total) |
| [\`api/order-edit.md\`](api/order-edit.md) | \`edit-preview\`, \`edit\` with a stale total (409, the fresh preview), then at the named total (200) |
| [\`api/order-discounts.md\`](api/order-discounts.md) | add a manual discount, one above the goods (422), a body with no note (400), remove it, remove it again (404) |
| [\`api/order-contact.md\`](api/order-contact.md) | \`PATCH /orders/:id/contact\` and an invalid phone (400) |
| [\`api/order-custom-fields.md\`](api/order-custom-fields.md) | the definitions (two fields, a refused one), the order's missing field, a bad value (400), both values |
| [\`api/order-client-history.md\`](api/order-client-history.md) | the buyer's counts and latest orders, a foreign phone (403) |
| [\`api/order-create.md\`](api/order-create.md) | quote, create (409 stale total, 400 no key, 201), the replay (the same order), the key reused for another cart (422), the duplicate prefill, the duplicate and its replay |
| [\`api/order-isolation.md\`](api/order-isolation.md) | the second business's owner: detail, options, edit, discount, contact, custom fields and history of the first business's order all 404 |

## Screenshots

\`screens/<screen>-<language>-<viewport>.png\` of the first business's owner on one one-piece pending order of the Arabic
store; \`ar\` is RTL, \`en\` LTR; desktop 1280 × 800 and mobile 375 × 812 (scale 2, touch, shot at CSS pixels);
\`reducedMotion: reduce\`. Screens: \`detail\` (\`/cod-orders/<id>\`, whole page with the upsell panel), \`upsell\` (the panel
alone), \`create-empty\` and \`create-filled\` (\`/cod-orders/create\`, a product added through the picker and a buyer typed,
nothing placed), \`duplicate\` (\`/cod-orders/create?duplicate=<id>\`, with its banner) and \`edit\`
(\`/cod-orders/<id>/edit\`). $shot_count files, each at most 300 KB.

## Browser assertions in \`scripts/evidence/P4.S3-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v '^shot ' "$work/screens.log" | LC_ALL=C sort -u))

README
  [[ -f scripts/evidence/P4.S3-seen.md ]] && command cat scripts/evidence/P4.S3-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
