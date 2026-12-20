#!/usr/bin/env bash
# Proof-of-working evidence for P4.S4 (CLAUDE.md §3a.14; plan P4.S4 Task 11): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh), seeds the demo businesses, and for the first business:
# invites a member who may only edit the orders assigned to them, pauses the orders clerk, sets a limit, saves the
# distribution settings and two exception rules, makes a second product with a product manager, places eight orders that
# are assigned automatically (evenly, by a rule, by the product's manager), then runs a manual assign, a bulk assign with
# mixed outcomes, a take-back, and the reclaim (the worker's scheduled task, run on demand, with the clock moved by data
# until the order is flagged). It records:
#   - api/assignment-settings.md, assignment-rules.md, assignment-summary.md, assignee.md, assignment-detail.md,
#     assignment-reclaim.md and assignment-isolation.md (the second business);
# and screenshots Team -> Order distribution (as a business that never saved a setting sees it, then configured), an
# exception's dialog, the orders list with its bulk Assign dialog (the members and their states, then the answer by
# outcome) and the order page's Assignment panel, Arabic (RTL) and English, desktop 1280 and phone 375; then tears the
# project down. Never touches `cod` or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 7200 bash scripts/evidence/P4.S4.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 7200 bash scripts/evidence/P4.S4.sh
#
# Host side it needs `cp .env.example .env`, `pnpm install --frozen-lockfile`, the built shared package
# (`pnpm --filter @cod/shared build`) and Playwright's Chromium. Build in a detached worktree of the commit to prove: the
# image is built from the working tree (napkin: never edit a tracked file while a run is going). The README's "What was
# seen" part is scripts/evidence/P4.S4-seen.md, appended when it exists.
#
# Data is synthetic. Store, business, order, member and rule ids are placeholders after their use is asserted; invitation
# tokens, passwords, session tokens and signatures are never written. The keys and passwords default to the .env.example
# placeholders and the .env values the run reads, never a minted value.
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

export EV_SESSION=P4.S4 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# assignment-settings, assignment-rules, assignment-summary, assignee, assignment-detail, assignment-reclaim,
# assignment-isolation.
TRANSCRIPT_COUNT=7
# default, page, rule dialog, bulk picker, bulk result, order panel = 6 screens x {ar, en} x {desktop, mobile}.
SCREEN_COUNT=24
ev_stack_env
mailpit="http://127.0.0.1:$MAILPIT_UI_HOST_PORT"

# The image of HEAD, built once and reused (design.sh's pattern): a loaded host exceeds the stack lib's time limit.
build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

trap on_exit EXIT
build_image
ev_stack_up mailpit
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins
ev_catalog

# shellcheck source=P4.S4-api.sh
. scripts/evidence/P4.S4-api.sh

# run_screens <default|filled> [panel-order-id]: one browser run per language and viewport, the same state each time.
run_screens() {
  local lang vp
  for lang in ar en; do
    for vp in desktop mobile; do
      reset_limits
      [[ "$1" == filled ]] && baseline_orders
      timeout 1800 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S4-screens.mjs "$1" "$lang" "$vp" \
        "$api/dashboard" "$work/shots" ${2:+"$2"} >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)
    done
  done
}

members_setup
run_screens default
settings_api
rules_api
product_manager_setup
orders_api
assignee_api
detail_api
summary_api "Open orders before the reclaim: one unassigned (taken back), the clerk paused with no load, Karim past his limit of 3 by hand" 200 \
  'b.mode==="evenly"&&b.unassignedOpen===1&&b.flagged===0&&b.members.length>=3&&b.members.some((m)=>m.state==="paused")&&b.members.every((m)=>typeof m.name==="string")'
ACTOR_SESSION=$karim summary_api "Karim has no team.members.view: 403, no member is named" 403
reclaim_api
summary_api "After the reclaim: one order flagged for a manager" 200 'b.flagged===1'
# Karim's limit is set to what he holds, so the page shows a full member beside the paused one.
karim_open=$(js 'b.members.find((m)=>m.administratorId==="'"$K_ADMIN"'").openOrders' "$work/b")
set_limit "$karim_open"
isolation_api
reset_limits
((${#MISMATCHES[@]} == 0)) || fail "${#MISMATCHES[@]} assertions of the API section were wrong:
$(printf '%s\n' "${MISMATCHES[@]}")"
transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"

run_screens filled "$RECLAIMED"
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P4.S4 (assignment and order distribution)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S4.sh\` (with
\`P4.S4-api.sh\`, \`P4.S4-screens.mjs\` and the shared \`scripts/evidence/lib/\`); nothing here is hand-written except the
"What was seen" notes. Data is synthetic: the demo seed's two businesses (\`$DEMO_HOST\` Arabic and \`$EN_HOST\` English of
the first, \`$SECOND_HOST\` of the second), two checkout products in the first store and one in the English store, made-up
buyers on documentation addresses (RFC 5737), and three members who receive orders: the owner (no limit), Karim (an orders
editor who sees the first store only, limit 3, later set to what he holds) and the orders clerk (paused).

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront, mailpit (the invitation mail only). The orders go through the api's
  signed intake; the worker assigns them from the outbox. The reclaim is the worker's scheduled task
  \`distribution-reclaim\`, run on demand by platform staff; the clock is moved by SQL (an order's \`assignedAt\` three days
  back), because no endpoint can age an order.

## API transcripts

Every call is a business owner's Admin session (\`Authorization: Bearer\`, redacted) with the store's channel token
(\`vendure-token\`, redacted), except Karim's (his own session) and the platform staff's task run. Store, business, order,
member and rule ids are placeholders (\`<STORE_DEMO>\`, \`<ORDER_O1>\`, \`<RULE_BIG>\`, …); every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [\`api/assignment-settings.md\`](api/assignment-settings.md) | \`GET\` the defaults, \`PUT\` (evenly, two hand-overs, Sunday in two ranges), read back, 422 \`invalid-input\` and \`reclaim-exceeds-week\`, Karim's 403 |
| [\`api/assignment-rules.md\`](api/assignment-rules.md) | list (empty), three rules created (201), a foreign store and a foreign target (422), no condition (422), update, reorder, a reorder with a missing id (422), delete (204) and again (404), the final list |
| [\`api/assignment-summary.md\`](api/assignment-summary.md) | the members with load and state, \`unassignedOpen\`, \`flagged\`, before and after the reclaim; Karim's 403 |
| [\`api/assignee.md\`](api/assignee.md) | \`POST /orders/assignee\`: one order to a paused member, unchanged, a bulk with mixed outcomes (assigned, refused, not-found, unchanged), take back (\`null\`), 422 for another business's member, a repeated id and no order, Karim's 403 |
| [\`api/assignment-detail.md\`](api/assignment-detail.md) | \`GET /orders/:id/detail\`'s \`assignment\` block for an order a rule, a product manager and a hand assigned, and one taken back; Karim sees no \`assign\` action |
| [\`api/assignment-reclaim.md\`](api/assignment-reclaim.md) | the task \`distribution-reclaim\` run twice: moved to the owner (one hop), then back to Karim and flagged (two hops) |
| [\`api/assignment-isolation.md\`](api/assignment-isolation.md) | the second business's owner: its own defaults, no rules, its own members; the first business's order \`not-found\`, its member and rules refused |

## Screenshots

\`screens/<name>-<language>-<viewport>.png\`, at most 300 KB each, $shot_count files, desktop 1280 × 800 and mobile
375 × 812 (touch), \`reducedMotion: reduce\`, each \`-{ar,en}-{desktop,mobile}\`:

- \`dist-default\`: Team, Order distribution, as a business that never saved a setting sees it (mode Nobody, no exception);
- \`dist-page\`: the same page configured (evenly, reclaim, working hours), two exceptions (one switched off), the members' loads (a paused one, a full one);
- \`dist-rule-dialog\`: an exception opened for edit;
- \`bulk-assign\`: the orders list with three orders ticked and the Assign dialog on the member list;
- \`bulk-assign-result\`: the same dialog after the hand-over, counted by outcome;
- \`order-assignment\`: the Assignment panel of the reclaimed order (assignee, how, hand-overs, the flag, the history).

The 403 and 409 states of the page are not reachable from a signed-in owner without a second account in the browser; their
answers are in the transcripts (\`assignment-settings.md\`, \`assignee.md\`, \`assignment-summary.md\`).

## Browser assertions in \`scripts/evidence/P4.S4-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v -e '^shot ' -e '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u))

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P4.S4-seen.md ]] && command cat scripts/evidence/P4.S4-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
