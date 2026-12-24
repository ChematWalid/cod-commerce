# shellcheck shell=bash
# The synthetic carrier of the P5 carrier evidence scripts (moved out of P5.S4.sh): the image, the replacement of its one
# way out to carriers (P5.S4-carrier-http.cjs, mounted over every copy of `guarded-carrier-http.js`) and the check that
# both app roles run it, so no request of a run can reach a carrier. Sourced after lib/p3-s4-stack.sh and `ev_stack_env`;
# the driver calls build_image, use_synthetic_carrier, `ev_stack_up carrier`, then assert_synthetic_carrier.

build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

# use_synthetic_carrier <stub.mjs>: adds that synthetic carrier to the project and mounts the replacement over every copy
# of the module in the image.
use_synthetic_carrier() {
  local stub=$1 modules module mounts=''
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
      - $PWD/$stub:/stub.mjs:ro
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
