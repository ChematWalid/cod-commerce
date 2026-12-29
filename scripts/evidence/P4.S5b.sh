#!/usr/bin/env bash
# Proof-of-working evidence for P4.S5b (CLAUDE.md §3a.14; plan P4.S5b Task 9): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh), seeds the demo businesses, gives the Arabic store a
# checkout product and five pairs of pending duplicate orders (same buyer phone and variant, the older one first, placed
# through the api's signed intake), and records `POST /orders/:id/merge`: the list flagging both orders of a pair, the merge
# (200, summed pieces and the server's total, the cancelled twin, the timeline links, the list with no flag), a second
# merge of the cancelled order (409), a member without `orders.cancel` (403) and the other business's owner (404);
# screenshots the orders list with its Duplicate flag and the row menu, the confirm dialog, the list after the merge with
# its toast and the cancelled row, and the kept order's timeline, in Arabic (RTL) and English, desktop and 375 px, each
# merged by its own pair; and tears the project down. Never touches `cod` or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S5b.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S5b.sh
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

export EV_SESSION=P4.S5b EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# order-merge, order-merge-refusals.
TRANSCRIPT_COUNT=2
# 5 screens (list, list with the row menu, the confirm dialog, the list after the merge, the kept order) x {ar, en} x
# {desktop, mobile}.
SCREEN_COUNT=20
ev_stack_env
trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens"
ev_signins
ev_catalog

# The API section places the five pairs, merges the last one and leaves the other four (PAIRS_JSON) to the screens.
# shellcheck source=P4.S5b-api.sh
. scripts/evidence/P4.S5b-api.sh
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
reset_limits
# A shot's failed check is reported at the end, so a run that finds a problem still leaves every screenshot to look at.
screens_failed=0
timeout 2400 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S5b-screens.mjs \
  "$API_HOST_PORT" "$work/shots" "$PAIRS_JSON" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || screens_failed=1
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"
((screens_failed == 0)) || fail "the screens reported problems: $(command grep '^PROBLEM' "$work/screens.log" | command head -20)"
# Checked after the screens, so one run shows every wrong assertion of both parts.
((${#MISMATCHES[@]} == 0)) || fail "${#MISMATCHES[@]} assertions of the API section were wrong:
$(printf '%s\n' "${MISMATCHES[@]}")"

{
  command cat <<README
# Evidence for P4.S5b (duplicate detection: merge a duplicate order into its oldest twin)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S5b.sh\` (with
\`P4.S5b-api.sh\`, \`P4.S5b-screens.mjs\`, \`lib/p4-rest.sh\` and the shared \`scripts/evidence/lib/p3-s4-*\`); nothing here
is hand-written except the "What was seen" notes. Data is synthetic: the demo seed's two businesses (the Arabic store
\`$DEMO_HOST\` is the first business's, \`$SECOND_HOST\` the second's), one checkout product (\`$AR_PRODUCT_TITLE\`, 3,200 DZD)
and five pairs of pending orders of the Arabic store, each pair one made-up buyer phone (\`0555123401\` to \`0555123405\`):
the older order one piece, the newer two, placed through the api's signed intake.

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (\`APP_ENV=$APP_ENV\`).
- Not shown: an order of the second business. Its store has no catalogue in the shared evidence kit, so the isolation is
  shown by its owner's 404 on the first business's order and by their empty list; the cross-business cells are in the
  isolation matrix (\`apps/server/tests/isolation/order-ops-edit-operations.ts\`, \`MERGE_ROUTE\`).

## API transcripts

Every call is an Admin session (\`Authorization: Bearer\`, redacted) with a store's channel token (\`vendure-token\`,
redacted). Store, business and channel ids are placeholders; every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [\`api/order-merge.md\`](api/order-merge.md) | the list flagging both orders of a pair, the two orders (1 and 2 pieces), the merge (200: the older kept, 3 pieces, the server's total), the kept order, the cancelled twin, both timelines' links, the list with no flag, the cancelled order merged again (409 \`order-merge-not-pending\`) and the kept one (409 \`order-merge-no-twin\`) |
| [\`api/order-merge-refusals.md\`](api/order-merge-refusals.md) | a member with \`orders.items.edit\` and no \`orders.cancel\` (403, the pair untouched) and the second business's owner (404 \`order-not-found\`, an empty list) |

## Screenshots

\`screens/<screen>-<language>-<viewport>.png\` of the first business's owner on the orders list (\`/cod-orders?tab=all&q=<phone>\`,
one pair per language and width, the pair merged by that run); \`ar\` is RTL, \`en\` LTR; desktop 1280 × 800 and mobile
375 × 812 (scale 2, touch, CSS pixels); \`reducedMotion: reduce\`. Screens: \`list-flagged\` (both orders of the pair with the
Duplicate flag), \`menu\` (the newer row's ⋮ menu with "Merge duplicate"), \`dialog\` (the confirm dialog), \`list-merged\` (right
after the confirm: the success toast, the kept order without a flag and the cancelled twin) and \`kept\` (the kept order's
page with the merge in its timeline). $shot_count files, each at most 300 KB.

## Browser assertions in \`scripts/evidence/P4.S5b-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v '^shot ' "$work/screens.log" | LC_ALL=C sort -u))

README
  [[ -f scripts/evidence/P4.S5b-seen.md ]] && command cat scripts/evidence/P4.S5b-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
