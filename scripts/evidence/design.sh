#!/usr/bin/env bash
# Screenshots of the design system work (DESIGN.md): the storefront (home, product with the COD form, cart, checkout
# empty and filled, the validation errors) and the merchant dashboard (login, products, orders, light and dark), Arabic
# (RTL) and English, desktop 1280 and phone 375. Reuses the P3.S4 evidence stack (lib/p3-s4-stack.sh: compose project
# cod-evidence, host ports +20000, demo seed, one checkout product per store). Never touches `cod` or `cod-verify`.
#
#   bash scripts/evidence/design.sh up            # build the image of HEAD, start and seed the stack, leave it up
#   bash scripts/evidence/design.sh shots <dir>   # rebuild the image of HEAD, restart the app roles, shoot into <dir>
#   bash scripts/evidence/design.sh store-shots <dir>  # the storefront only: the demo store in ar, fr, then en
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

Q_STORE_LANGUAGE='mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { id } }'

# Sets the demo store's language, waits until its home page is served in it, and writes a stores.json with that
# store alone under the language's key: one store, so every language shows the same products and prices.
demo_store_in() { # demo_store_in <locale> <stores-json-out>
  gql "$Q_STORE_LANGUAGE" "$(vars "{id:'$demo_store',input:{language:'$1'}}")" "$owner" "$demo"
  expect_ok "demo store language $1"
  local deadline=$((SECONDS + 180))
  local page=''
  # The store's language is on its wrapper div; <html> always starts in the platform's Arabic (D3221).
  until [[ "$page" == *"<div lang=\"$1\""* ]]; do
    page=$(curl -fsS -H "Host: $DEMO_HOST" "$site/" || true)
    [[ "$page" == *"<div lang=\"$1\""* ]] && break
    ((SECONDS < deadline)) || fail "the demo store is not served in $1 after 180 s"
    sleep 3
  done
  node -e '
const fs = require("fs"); const [, from, to, locale] = process.argv; const facts = JSON.parse(fs.readFileSync(from, "utf8"));
const demo = facts.stores.find((store) => store.key === "ar");
facts.stores = [{ ...demo, key: locale, locale, dir: locale === "ar" ? "rtl" : "ltr" }];
fs.writeFileSync(to, JSON.stringify(facts, null, 2));' "$STATE_DIR/stores.json" "$2" "$1"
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
    ev_signins
    # The demo store goes back to Arabic even when a run fails halfway.
    trap 'demo_store_in ar "$work/stores-ar.json" || true; rm -rf "$work"' EXIT
    for locale in ar fr en; do
      demo_store_in "$locale" "$work/stores-$locale.json"
      EV_STORES_JSON=$work/stores-$locale.json DESIGN_SCREENS=storefront timeout 1200 node \
        --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/design-screens.mjs \
        "$STOREFRONT_HOST_PORT" "$API_HOST_PORT" "$2"
    done
    ;;
  down)
    trap on_exit EXIT
    ;;
  *) fail "usage: design.sh up|shots <dir>|store-shots <dir>|down" ;;
esac
