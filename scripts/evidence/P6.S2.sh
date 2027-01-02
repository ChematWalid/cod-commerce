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

export EV_SESSION=P6.S2 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
SCREEN_COUNT=208
ev_stack_env
export S3_PUBLIC_ENDPOINT=http://127.0.0.1:$GARAGE_S3_HOST_PORT

trap on_exit EXIT
ev_stack_up
S3_ENDPOINT=$S3_PUBLIC_ENDPOINT timeout 60 node scripts/garage-cors.mjs >"$work/cors.log" 2>&1 ||
  fail "garage CORS: $(command cat "$work/cors.log")"
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins

# shellcheck source=P5.S2-api.sh
. scripts/evidence/P5.S2-api.sh
# shellcheck source=P6.S1-api.sh
. scripts/evidence/P6.S1-api.sh
# shellcheck source=P6.S1-sold-out.sh
. scripts/evidence/P6.S1-sold-out.sh
# shellcheck source=P6.S1-stock-sheet.sh
. scripts/evidence/P6.S1-stock-sheet.sh
# shellcheck source=P6.S2-api.sh
. scripts/evidence/P6.S2-api.sh
# shellcheck source=P6.S2-packaging-api.sh
. scripts/evidence/P6.S2-packaging-api.sh

setup_people
begin_transcripts
seed_locations
seed_packaging
seed_parcels_from_places
follow_packaging
short_default
one_location_store
((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"

write_facts() {
  F="$work/facts.json" node -e 'require("fs").writeFileSync(process.env.F, process.argv[1])' "$(vars "{
    owner:'$OWNER',member:'$CLERK',channelToken:'$demo',storeId:'$demo_store',oneChannelToken:'$en',oneStoreId:'$en_store',
    product:'$BAG',oneProduct:'$TOTE',red:'$red',blue:'$blue',depot:'$depot',shop:'$shop',depotName:'$DEPOT_NAME',shopName:'$SHOP_NAME',
    boxName:'$BOX_NAME',giftName:'$GIFT_NAME',paperName:'$PAPER_NAME',scarf:'$SCARF',
    hub:'$HUB_NAME',account:'Places courier',returnId:'$waiting_return',short:{id:'${IDS[short]}',number:'${NUMBERS[short]}'}}")"
}

screens() {
  local script=$1 group=$2 tag
  for tag in ar-desktop ar-mobile en-desktop en-mobile; do
    reset_limits
    timeout 600 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "scripts/evidence/$script.mjs" \
      "$api/dashboard" "$work/shots" "$work/facts.json" "$tag" "$group" >>"$work/shots.txt" \
      2> >(command tee -a "$work/screens.log" >&2) || MISMATCHES+=("$script $group $tag failed")
  done
}

write_facts
screens P6.S2-screens owner
screens P6.S2-packaging-screens owner
screens P6.S2-screens one-location
screens P6.S2-packaging-screens empty
as_member inventory.stock.view inventory.locations.view
screens P6.S2-screens view-only
as_member inventory.packaging.view
screens P6.S2-packaging-screens view-only
as_member inventory.stock.view
screens P6.S2-screens no-key
screens P6.S2-packaging-screens no-key
as_owner
command cp -f "$work"/shots/*.png "$out/screens/" || MISMATCHES+=("no screenshot was kept")
shots=$(command ls "$out/screens" | command wc -l)
((shots == SCREEN_COUNT)) || MISMATCHES+=("$shots screenshots, wanted $SCREEN_COUNT")

packaging_reads_api
send_short_from_main
writes_at_location_api
reads_api
sheet_api
consolidate_api
((${#MISMATCHES[@]} == 0)) || fail "$(printf '%s\n' "${MISMATCHES[@]}")"

{
  command cat <<README
# Evidence for P6.S2 (stock locations, transfers and packaging)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P6.S2.sh\` (with \`P6.S2-api.sh\`, \`P6.S2-screens.mjs\`, their \`P6.S2-packaging-*\` twins and \`scripts/evidence/lib/*\`). Data is synthetic. No carrier was called: the parcels go with a courier of the business. What the screenshots show is in [\`scripts/evidence/P6.S2-seen.md\`](../../../scripts/evidence/P6.S2-seen.md).

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## Screens

\`screens/{places,packaging}-<screen>-{ar,en}-{desktop,mobile}.png\`, desktop and 390 px.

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
