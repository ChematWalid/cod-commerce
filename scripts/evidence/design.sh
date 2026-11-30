#!/usr/bin/env bash
# Screenshots of the design system work (DESIGN.md): the storefront (home, product with the COD form, cart, checkout
# empty and filled, the validation errors) and the merchant dashboard (login, products, orders, light and dark), Arabic
# (RTL) and English, desktop 1280 and phone 375. Reuses the P3.S4 evidence stack (lib/p3-s4-stack.sh: compose project
# cod-evidence, host ports +20000, demo seed, one checkout product per store). Never touches `cod` or `cod-verify`.
#
#   bash scripts/evidence/design.sh up            # build the image of HEAD, start and seed the stack, leave it up
#   bash scripts/evidence/design.sh shots <dir>   # rebuild the image of HEAD, restart the app roles, shoot into <dir>
#   bash scripts/evidence/design.sh store-shots <dir>  # the storefront only: ar demo, fr second, en demo2, own catalogues
#   bash scripts/evidence/design.sh down          # remove the stack and its volumes
#
# Data is synthetic; the owner signs in with the .env.example placeholder password, never a real one.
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

export EV_SESSION=design EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
STATE_DIR=${EV_DESIGN_STATE:-/tmp/cod-design-evidence}
ev_stack_env

# The image of HEAD, built once and reused: a loaded host can take longer than the stack lib's 25-minute build limit.
build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

# Rebuilds the image of HEAD if needed and restarts the api and storefront on it, rate limits reset.
app_up() {
  build_image
  ev_build_or_reuse
  timeout "$UP_TIMEOUT_SECONDS" docker compose up -d --no-deps api storefront
  wait_healthy api storefront
  wait_http 200 "$api/readyz" 120 || fail "api /readyz"
  wait_http 200 "$site/livez" 60 || fail "storefront /livez"
  reset_limits
}

case "${1:-}" in
  up)
    build_image
    trap on_exit EXIT
    ev_stack_up
    ev_signins
    ev_catalog
    mkdir -p "$STATE_DIR"
    # The French store (second business) joins the screens with the seed's own products.
    FR_STORE_ID=$second_store node -e '
const fs = require("fs"); const facts = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); const e = process.env;
facts.stores.push({ key: "fr", host: e.SECOND_HOST, name: e.SECOND_NAME, locale: "fr", storeId: e.FR_STORE_ID, dir: "ltr" });
fs.writeFileSync(process.argv[2], JSON.stringify(facts, null, 2));' "$EV_STORES_JSON" "$STATE_DIR/stores.json"
    trap - EXIT
    rm -rf "$work"
    echo "stack up; stores in $STATE_DIR/stores.json"
    ;;
  shots)
    [[ -n "${2:-}" ]] || fail "usage: design.sh shots <dir>"
    app_up
    EV_STORES_JSON=$STATE_DIR/stores.json timeout 1200 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
      scripts/evidence/design-screens.mjs "$STOREFRONT_HOST_PORT" "$API_HOST_PORT" "$2"
    rm -rf "$work"
    ;;
  store-shots)
    [[ -n "${2:-}" ]] || fail "usage: design.sh store-shots <dir>"
    app_up
    # Each language from a store seeded in it (ar demo, fr second, en demo2), so no page mixes two languages.
    EV_STORES_JSON=$STATE_DIR/stores.json DESIGN_SCREENS=storefront timeout 1200 node \
      --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/design-screens.mjs \
      "$STOREFRONT_HOST_PORT" "$API_HOST_PORT" "$2"
    rm -rf "$work"
    ;;
  down)
    trap on_exit EXIT
    ;;
  *) fail "usage: design.sh up|shots <dir>|store-shots <dir>|down" ;;
esac
