#!/usr/bin/env bash
# Proof-of-working evidence for P5.S4 (CLAUDE.md §3a.14): the real compose stack under its own project (cod-evidence,
# lib/p3-s4-stack.sh) with a synthetic carrier in place of Yalidine, then api/*.md (one transcript per flow) and
# screens/*.png (ar and en, desktop and phone, and the printed carrier label). Tears the project down.
#
#   flock -o -w 5400 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P5.S4.sh
#
# **No request can reach a carrier.** The image's one way out to carriers (`guarded-carrier-http.js`) is replaced in the
# containers by P5.S4-carrier-http.cjs, which only speaks to P5.S4-carrier-stub.mjs on the project's network. So the
# https, certificate and public-address checks of the real module are not shown here; their tests are in
# plugins/carriers/tests/unit/guarded-carrier-http*.test.ts.
#
# Host side it needs what P5.S1.sh needs, plus pdftoppm. EV_SKIP_BUILD=1 reuses the image of the last product commit.
# The README's "What was seen" part is scripts/evidence/P5.S4-seen.md.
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

export EV_SESSION=P5.S4 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
export EV_MIN_QUOTE_TOKENS=0
TRANSCRIPT_COUNT=10
# flags, connect form, accounts, row menu, prices asked, webhook address, delete refused, pricing carrier, pricing list,
# commune prices = 10 x {ar, en} x {desktop, mobile}, plus the carrier's label.
SCREEN_COUNT=41
ev_stack_env
# The private download link of the labels must be reachable from this host.
export S3_PUBLIC_ENDPOINT="http://127.0.0.1:$GARAGE_S3_HOST_PORT"

build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

# Adds the synthetic carrier to the project and mounts the replacement over every copy of the module in the image.
use_synthetic_carrier() {
  local modules module mounts=''
  modules=$(timeout 300 docker run --rm --entrypoint find "$built_tag" /app/apps/server -type f -path '*plugin-carriers*/dist/infrastructure/guarded-carrier-http.js')
  [[ -n "$modules" ]] || fail "the image has no guarded-carrier-http.js: a run would reach the real carrier"
  for module in $modules; do mounts+="      - $PWD/scripts/evidence/P5.S4-carrier-http.cjs:$module:ro"$'\n'; done
  command cat >"$work/carrier.yml" <<YAML
services:
  api:
    volumes:
$mounts  worker:
    volumes:
$mounts  carrier:
    image: $APP_IMAGE
    entrypoint: ['node', '/stub.mjs', '8790', '/geo-seed.json']
    volumes:
      - $PWD/scripts/evidence/P5.S4-carrier-stub.mjs:/stub.mjs:ro
      - $PWD/plugins/geo/infrastructure/seed/geo-seed.json:/geo-seed.json:ro
YAML
  export COMPOSE_FILE="$PWD/docker-compose.yml:$work/carrier.yml"
}

# Both app roles must run the replacement before anything connects an account.
assert_synthetic_carrier() {
  local role
  for role in api worker; do
    # shellcheck disable=SC2016 # expanded in the container
    docker compose exec -T "$role" sh -c 'for f in $(find /app/apps/server -type f -path "*plugin-carriers*/dist/infrastructure/guarded-carrier-http.js"); do grep -q "http://carrier:8790" "$f" || exit 1; done' ||
      fail "the $role could reach a real carrier"
  done
}

trap on_exit EXIT
build_image
use_synthetic_carrier
ev_stack_up carrier
assert_synthetic_carrier
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens" "$work/shots"
ev_signins
ev_catalog

# shellcheck source=P5.S4-api.sh
. scripts/evidence/P5.S4-api.sh

reset_limits
flag_api
accounts_api
prices_api
reset_limits
parcels_api
write_facts
for tag in ar-desktop ar-mobile en-desktop en-mobile; do
  reset_limits
  timeout 1500 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P5.S4-screens.mjs "$api/dashboard" \
    "$work/shots" "$work/facts.json" "$tag" >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2) || echo "evidence: $tag had failures" >&2
  command cp -f "$work"/shots/*.png "$out/screens/" # kept as they come: a later failure loses $work
done

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P5.S4 (Yalidine, price sync and carrier webhooks)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P5.S4.sh\` (with
\`P5.S4-api.sh\`, \`P5.S4-screens.mjs\` and \`scripts/evidence/lib/*\`); only "What was seen" is hand-written. Data is synthetic.

**No carrier was called.** The api and the worker run with their one way out to carriers replaced by a client that only
speaks to a synthetic carrier (\`P5.S4-carrier-stub.mjs\`), written from \`plugins/carrier-yalidine/API-SOURCE.md\`. So this
proves our side of the exchange, not Yalidine's API: that needs a real account, and the platform flag stays off until then.

Not shown, because no endpoint or screen can produce it yet: an exchange parcel (P5.S3 builds its screen; see
\`plugins/carrier-yalidine/tests/contract\`), and the price states "never" and "unusable".

- Image tagged \`$built_tag\`, last image-relevant commit \`$image_commit\`.

## API transcripts

| File | Endpoint |
| --- | --- |
$(for f in "$out"/api/*.md; do printf '| [\`api/%s\`](api/%s) | %s |\n' "$(basename "$f")" "$(basename "$f")" "$(command head -1 "$f" | command sed 's/^# //')"; done)

## Screenshots

\`screens/<name>-{ar,en}-{desktop,mobile}.png\` (1280 and 375 wide), and \`screens/label-carrier.png\`: the PDF the worker
made of the synthetic carrier's label, rendered by pdftoppm.

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P5.S4-seen.md ]] && command cat scripts/evidence/P5.S4-seen.md
} >"$out/README.md"

secret_values+=("$WEBHOOK_SECRET")
ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
