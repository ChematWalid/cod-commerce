# shellcheck shell=bash
# A synthetic carrier in place of a real one, for the evidence of a carrier adapter (P5.S4 on). **No request can reach a
# carrier:** the image's one way out to carriers (`guarded-carrier-http.js`) is replaced in the containers by
# P5.S4-carrier-http.cjs, which only speaks to the stub on the project's network. Sourced after lib/p3-s4-stack.sh.

build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

# use_synthetic_carrier <stub>: adds the synthetic carrier to the project and mounts the replacement over every copy of the
# module in the image.
use_synthetic_carrier() {
  local stub=$1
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
    entrypoint: ['node', '/stub.mjs', '8790', '/geo-seed.json', '/wilaya-data.json']
    volumes:
      - $PWD/scripts/evidence/$stub:/stub.mjs:ro
      - $PWD/plugins/geo/infrastructure/seed/geo-seed.json:/geo-seed.json:ro
      - $PWD/packages/shared/src/wilayas/wilaya-data.json:/wilaya-data.json:ro
YAML
  export COMPOSE_FILE="$PWD/docker-compose.yml:$work/carrier.yml"
}

use_exchange_carrier() {
  local role
  {
    echo 'services:'
    for role in api worker; do
      command cat <<YAML
  $role:
    volumes:
      - $PWD/apps/server/tests/browser/exchange-carrier.cjs:/app/apps/server/tests/browser/exchange-carrier.cjs:ro
    command: ['node', '--enable-source-maps', '--require', './apps/server/tests/browser/exchange-carrier.cjs', 'apps/server/dist/main-$role.js']
YAML
    done
  } >"$work/exchange.yml"
  export COMPOSE_FILE="$COMPOSE_FILE:$work/exchange.yml"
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
