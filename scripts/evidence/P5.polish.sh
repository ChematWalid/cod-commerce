#!/usr/bin/env bash
# Proof-of-working evidence for issues 596 and 599 (CLAUDE.md §3a.14): the real compose stack under its own project
# (cod-evidence, lib/p3-s4-stack.sh) with synthetic orders, then screens/*.png: the storefront's page of a held order
# (ar, en), and the dashboard's tables, filter panel, status colours and badges (ar and en, desktop and phone, the status
# dialog in dark too). The browser also measures column edges, page gutters and the panel's close button. No new endpoint, so
# no transcript. Tears the project down. No carrier is called.
#
#   flock -o -w 5400 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.polish.sh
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

export EV_SESSION=P5.polish EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
# 8 dashboard screens x {ar, en} x {desktop, mobile}, and the received page of two stores x {desktop, mobile}.
SCREEN_COUNT=36
ev_stack_env

trap on_exit EXIT
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots" # api stays empty: ev_final_checks reads it
ev_signins
ev_catalog

# Only its functions are used: parcel_order, move, ids_body (and P5.S1's people, P4.S6's spam rules).
# shellcheck source=P5.S2-api.sh
. scripts/evidence/P5.S2-api.sh

reset_limits
setup_people
parcel_order first 'Nour Belaid' '1 Rue Didouche Mourad'
parcel_order second 'Karim Messaoudi' '14 Boulevard Zirout Youcef'
parcel_order arabic 'ليلى شريف' 'شارع العربي بن مهيدي 22'

# The clerk's one open order is their limit: "At the limit" on the distribution page.
rest GET '/employees?tab=all' - "$owner" "$demo"; expect_status members 200
clerk_member=$(js "b.items.find((m)=>m.email==='$CLERK').id" "$work/b")
rest POST "/employees/$clerk_member/limit" '{"maxOpenOrders":1}' "$owner" "$demo"; expect_status limit 200
rest POST /orders/assignee "{\"orderIds\":[\"${IDS[first]}\"],\"assigneeId\":\"$courier\"}" "$owner" "$demo"; expect_status assign 200
rest POST /orders/assignment-rules "$(vars "{name:'Alger',enabled:true,conditions:{wilayaCodes:['16']},targetIds:['$courier']}")" "$owner" "$demo"
expect_status "assignment rule" 201
reset_limits
rest POST /cancel-reasons/suggested - "$owner" "$demo"; expect_status reasons 200
for color in orange pink red; do
  rest POST /custom-status "{\"name\":\"Statut $color\",\"color\":\"$color\"}" "$owner" "$demo"; expect_status "status $color" 201
done
flag_conditions='[{"field":"fill_time","op":"lte","value":3}]'
rest POST /spam/rules "$(rule_body 'Form filled in seconds' true flag "$flag_conditions")" "$owner" "$demo"; expect_status "spam rule" 201

run_screens() { # run_screens <script> <args...>
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$@" \
    >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $* had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/" || true # kept as they come: a later failure loses $work
}
run_screens scripts/evidence/P4.S5-screens.mjs storefront "$STOREFRONT_HOST_PORT" "$work/shots"
printf '{"channelToken":"%s"}' "$demo" >"$work/facts.json"
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  run_screens scripts/evidence/P5.polish-screens.mjs "$api/dashboard" "$work/shots" "$work/facts.json" "$tag"
done

shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for issues 596 and 599 (Arabic screens, contrast, the received page)

Screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P5.polish.sh\` (with
\`P5.polish-screens.mjs\` and the storefront part of \`P4.S5-screens.mjs\`). Data is synthetic; no carrier is called. Contrast
is measured from the theme tokens in \`apps/server/tests/unit/dashboard-theme.test.ts\`.

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)
README
  if [[ -f scripts/evidence/P5.polish-seen.md ]]; then
    echo
    command cat scripts/evidence/P5.polish-seen.md
  fi
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
