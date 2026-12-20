#!/usr/bin/env bash
# Phase-end evidence for P4 (#521 bidi numbers in Arabic, #525 ban standing on orders): ONE image build and ONE stack for
# the screens of several P4 sessions, to save memory. It runs the real compose stack (project cod-evidence, lib/p3-s4-stack.sh),
# seeds the demo businesses, places four pairs of pending duplicate orders (for P4.S5b-screens.mjs's merge toast) and two
# buyers with one order each (one banned through POST /customers/:id/block), then shoots:
#   - the merge success toast (P4.S5b-screens.mjs, kept: list-merged-<ar|en>-<desktop|mobile>);
#   - the distribution team load (P4.S4-screens.mjs default, ar, desktop and mobile: dist-default-ar-*);
#   - the create form's phone hint and the #525 pages (P4-phase-end-screens.mjs: create-form-*, orders-banned-*,
#     order-banned-*, ban-dialog-*).
# Screenshots land in docs/evidence/P4-phase-end/screens and are copied to the screenshots folder. Never touches `cod` or
# `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4-phase-end.sh
#
# Run it from a detached worktree of the commit to prove. Data is synthetic; nothing secret is written (no transcripts).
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

export EV_SESSION=P4-phase-end EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
ev_stack_env

# The image of HEAD, built once and reused (P4.S7.sh's pattern): a loaded host exceeds the stack lib's limit.
build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

# The stack comes down at the end with its volumes kept (the next run starts with `down -v` itself).
on_exit() {
  local status=$?
  ((status == 0)) || docker compose logs --no-color --tail=40 api worker storefront >&2 || true
  docker rm -f "$STUB_CONTAINER" >/dev/null 2>&1 || true
  timeout 300 docker compose down --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap on_exit EXIT
build_image
mailpit="http://127.0.0.1:$MAILPIT_UI_HOST_PORT"
ev_stack_up mailpit
rm -rf "$out/screens"
mkdir -p "$out/screens" "$work/shots-merge" "$work/shots-dist" "$work/shots-own"
ev_signins
ev_catalog
# shellcheck source=P4.S6-api.sh
. scripts/evidence/P4.S6-api.sh
# The distribution page lists the members who receive orders (owner, Karim with a limit of 3, the paused clerk): "0 / 3".
# shellcheck source=P4.S4-api.sh
. scripts/evidence/P4.S4-api.sh
members_setup

Q_COD_IDS='query ($first: Int) { codOrders(first: $first) { items { id orderNumber } } }'
# place_for <label> <device> <name> <local phone> <quantity> -> ORDER_ID: one pending order through the signed intake, its
# public id read from the owner's codOrders page.
place_for() {
  local track
  reset_limits
  placed "$1" "$2" "$3" "$4" "$5"
  track=$(js 'b.track' "$work/b")
  gql "$Q_COD_IDS" '{"first":100}' "$owner" "$demo"; expect_ok "codOrders ids"
  ORDER_ID=$(TRACK=$track js 'b.data.codOrders.items.find((i)=>String(i.orderNumber).replace("#","")===process.env.TRACK.replace("#","")).id' "$work/b")
  [[ -n "$ORDER_ID" && "$ORDER_ID" != undefined ]] || fail "order $track is not in codOrders"
}

# Four pairs of duplicates (the older order one piece, the newer two), one pair per shot run: desktop-ar, desktop-en, mobile-ar, mobile-en.
declare -a KEPT=()
for n in 1 2 3 4; do
  phone=$(printf '05551234%02d' "$n")
  place_for "pair $n older" $((300 + 2 * n)) 'Pair Buyer' "$phone" 1; KEPT[n]=$ORDER_ID
  sleep 1 # the merge keeps the older order
  place_for "pair $n newer" $((301 + 2 * n)) 'Pair Buyer' "$phone" 2
done
export PAIRS_JSON=$work/pairs.json
node -e '
const k = process.argv.slice(1);
const pair = (n) => ({ phone: `05551234${String(n).padStart(2, "0")}`, keptId: k[n - 1] });
require("fs").writeFileSync(process.env.PAIRS_JSON, JSON.stringify({ "desktop-ar": pair(1), "desktop-en": pair(2), "mobile-ar": pair(3), "mobile-en": pair(4) }));' "${KEPT[@]:1}"

# The #525 buyers: one to ban, one clean (the Ban button's order).
BANNED_NAME='Lila Cherif' BANNED_PHONE=0555010005 CLEAN_NAME='Omar Brahimi' CLEAN_PHONE=0666010006
place_for "banned buyer's order" 100 "$BANNED_NAME" "$BANNED_PHONE" 1; BANNED_ORDER=$ORDER_ID
place_for "clean buyer's order" 101 "$CLEAN_NAME" "$CLEAN_PHONE" 1; CLEAN_ORDER=$ORDER_ID
# The customers projection is filled by the worker from the outbox: wait for the banned buyer's row, then ban it.
deadline=$((SECONDS + PROJECTION_WAIT_SECONDS))
banned_id=
while ((SECONDS < deadline)); do
  rest GET "/customers?limit=100" - "$owner" "$demo"
  if [[ "$status" == 200 ]]; then
    banned_id=$(NAME=$BANNED_NAME js 'b.items.find((i)=>i.name===process.env.NAME)?.id ?? ""' "$work/b" 2>/dev/null || true)
    [[ -n "$banned_id" ]] && break
  fi
  sleep 5
done
[[ -n "$banned_id" ]] || fail "the customers projection never listed $BANNED_NAME"
rest POST "/customers/$banned_id/block" '{"reason":"fake_orders","alsoCancelUnshipped":false}' "$owner" "$demo"
expect_status "block the buyer" 200
assert_js "block the buyer" 'b.created===true' "$work/b"

reset_limits
screens_failed=0
run_screens() { # run_screens <log> <command...>: a failed shot run is reported at the end, so the others still run
  local log=$1
  shift
  "$@" 2> >(command tee -a "$log" >&2) || screens_failed=1
  reset_limits
}
node_run=(timeout 2400 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON)
run_screens "$work/merge.log" "${node_run[@]}" scripts/evidence/P4.S5b-screens.mjs "$API_HOST_PORT" "$work/shots-merge" "$PAIRS_JSON"
for vp in desktop mobile; do
  run_screens "$work/dist.log" "${node_run[@]}" scripts/evidence/P4.S4-screens.mjs default ar "$vp" "$api/dashboard" "$work/shots-dist"
done
run_screens "$work/own.log" "${node_run[@]}" scripts/evidence/P4-phase-end-screens.mjs "$api/dashboard" "$work/shots-own" \
  "$BANNED_ORDER" "$CLEAN_ORDER" "$BANNED_PHONE"

# Keep only the shots this run is for.
command cp "$work"/shots-merge/list-merged-*.png "$work"/shots-dist/dist-default-*.png "$work"/shots-own/*.png "$out/screens/"
command cp "$work"/merge.log "$work"/dist.log "$work"/own.log "$out/" 2>/dev/null || true
for f in "$out"/*.log; do command mv "$f" "${f%.log}-assertions.txt"; done
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
((screens_failed == 0)) || fail "a screen run reported problems (see $out/*-assertions.txt)"
echo "EVIDENCE-OK"
