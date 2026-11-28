#!/usr/bin/env bash
# shellcheck disable=SC2016 # backticks are Markdown in the reports, not command substitution
# Local go-live rehearsal for P3.S5b (D3524, CLAUDE.md §3a.14): the P3.S5a ops code run for real against a throwaway
# Debian 12 "staging node" on this machine, with no account, secret or VPS. Writes docs/evidence/P3.S5b/.
#   1. target    a privileged debian:12.12 container with systemd and sshd; an ephemeral SSH key (generated in the
#                temp dir, held by an ssh-agent, never printed, deleted on exit) in root's authorized_keys;
#   2. ansible   infra/ansible/site.yml applied for real as root (only host-kernel and swap skipped: from a
#                privileged container they would change this laptop's kernel), then rerun as the operator: changed=0;
#   3. registry  registry:2 in the target's network namespace; the role image pushed as two tags through an SSH
#                local forward (the target's Docker pulls from localhost, insecure by Docker's loopback rule);
#   4. deploy    kamal proxy boot_config (network aliases), kamal deploy --skip-push of tag 1 (the pre-deploy hook
#                migrates first), the demo seed, the k6 smoke through kamal-proxy for two stores;
#   5. roll      kamal deploy of tag 2 under k6 constant load: the 5xx count during the roll;
#   6. rollback  kamal rollback to tag 1, then the smoke again.
# A failing step is recorded and later steps that do not depend on it still run; the script exits 1 on any FAIL.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 3600 bash scripts/evidence/P3.S5b.sh
#   IMAGE=<ref> RATE=10 KEEP_TARGET=1 ... (KEEP_TARGET leaves the target running for debugging; the key is still
#   deleted, so remove the containers by hand: docker rm -f cod-rehearsal-target cod-rehearsal-registry)
#
# Values are the committed .env.example and evidence-script placeholders. Never add `set -x`.
set -euo pipefail
cd "$(dirname "$0")/../.."
repo_root=$(pwd -P)

readonly DEBIAN_IMAGE='debian:12.12@sha256:c66c66fac809bfb56a8001b12f08181a49b6db832d2c8ddabe22b6374264055f'
readonly REGISTRY_IMAGE='registry:2.8.3@sha256:a3d8aaa63ed8681a604f1dea0aa03f100d5895b6a58ace528858a7b332415373'
readonly TARGET_IMAGE=cod-rehearsal-target:debian-12.12
readonly NETWORK=cod-rehearsal TARGET=cod-rehearsal-target REGISTRY=cod-rehearsal-registry
readonly DOCKER_VOLUME=cod-rehearsal-docker CONTAINERD_VOLUME=cod-rehearsal-containerd
readonly REGISTRY_PORT=5055 FORWARD_PORT=5055
readonly REPO_PATH=example/platform
readonly TAG1=rehearsal-1 TAG2=rehearsal-2
readonly SERVICE_LABEL=platform
readonly STORES="demo.localhost second.localhost"
IMAGE=${IMAGE:-cod-platform:image-check}
RATE=${RATE:-10}
ROLL_LOAD_S=${ROLL_LOAD_S:-300}
ROLL_START_DELAY_S=${ROLL_START_DELAY_S:-20}

out=docs/evidence/P3.S5b
results=$out/run-results.tsv
mkdir -p "$out/logs" "$out/k6"
tmp=$(mktemp -d)
chmod 700 "$tmp"
failed=0
agent_pid='' forward_pid=''

cleanup() {
  if [[ -n "$forward_pid" ]]; then kill "$forward_pid" 2>/dev/null || true; fi
  if [[ -n "$agent_pid" ]]; then kill "$agent_pid" 2>/dev/null || true; fi
  rm -f .kamal/secrets.rehearsal
  if [[ "${KEEP_TARGET:-}" != 1 ]]; then
    docker rm -f "$REGISTRY" "$TARGET" >/dev/null 2>&1 || true
    docker volume rm "$DOCKER_VOLUME" "$CONTAINERD_VOLUME" >/dev/null 2>&1 || true
    docker network rm "$NETWORK" >/dev/null 2>&1 || true
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT

log() { echo "P3.S5b: $*" >&2; }

# record <step> <PASS|FAIL> <seconds> <note>
record() {
  [[ "$2" == PASS ]] || failed=$((failed + 1))
  command grep -v "^$1	" "$results" 2>/dev/null >"$tmp/results.tsv" || true
  printf '%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$(date -u +%Y-%m-%dT%H:%MZ)" "$4" >>"$tmp/results.tsv"
  command cp "$tmp/results.tsv" "$results"
}

# keep <file> <log>: copies a run log into the evidence, refusing one that carries key material.
keep() {
  if command grep -q -- '-----BEGIN' "$2"; then
    echo "refused to keep $1: it contains key material" >"$out/logs/$1"
    return 1
  fi
  command sed "s#$tmp#<tmp>#g" "$2" >"$out/logs/$1"
}

target_exec() { docker exec "$TARGET" "$@"; }

# --- 1. target -----------------------------------------------------------------------------------------------------
build_target() {
  docker build -q -t "$TARGET_IMAGE" - >/dev/null <<EOF
FROM $DEBIAN_IMAGE
# What a provider's Debian 12 image already has: systemd, sshd, python3 (Ansible), iproute2 (default route fact).
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \\
      systemd systemd-sysv dbus openssh-server python3 iproute2 ca-certificates && \\
    rm -rf /var/lib/apt/lists/* && systemctl enable ssh && \\
    rm -f /etc/machine-id && systemd-machine-id-setup
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
EOF
}

start_target() {
  docker rm -f "$REGISTRY" "$TARGET" >/dev/null 2>&1 || true
  docker volume rm "$DOCKER_VOLUME" "$CONTAINERD_VOLUME" >/dev/null 2>&1 || true
  docker network rm "$NETWORK" >/dev/null 2>&1 || true
  docker network create "$NETWORK" >/dev/null
  # Privileged for systemd and the Docker daemon Ansible installs; its own cgroup namespace keeps systemd off the
  # host's tree. Docker 29 keeps images in containerd's store: both stores get volumes, since overlayfs cannot
  # create whiteouts on the container's own overlay root ("failed to convert whiteout file"). The memory cap bounds the whole node (data tier + app roles, twice during a roll).
  docker run -d --name "$TARGET" --hostname staging-1 --network "$NETWORK" --privileged --cgroupns=private \
    --memory 6g --tmpfs /run --tmpfs /run/lock -v "$DOCKER_VOLUME:/var/lib/docker" \
    -v "$CONTAINERD_VOLUME:/var/lib/containerd" "$TARGET_IMAGE" >/dev/null
  target_ip=$(docker inspect -f "{{(index .NetworkSettings.Networks \"$NETWORK\").IPAddress}}" "$TARGET")
  subnet=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' "$NETWORK")
  local i
  for ((i = 0; i < 60; i++)); do
    target_exec systemctl is-active -q ssh 2>/dev/null && break
    sleep 1
  done
  target_exec systemctl is-active -q ssh || { log 'sshd did not start in the target'; return 1; }
}

ssh_key() {
  # Generated into the temp dir (mode 700); only the public half ever leaves it.
  ssh-keygen -q -t ed25519 -N '' -C cod-rehearsal-ephemeral -f "$tmp/id_ed25519" || return 1
  docker exec -i "$TARGET" sh -c 'install -d -m 700 /root/.ssh && cat >/root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys' \
    <"$tmp/id_ed25519.pub"
  target_exec test -s /root/.ssh/authorized_keys || { log 'root authorized_keys is empty'; return 1; }
  eval "$(ssh-agent -a "$tmp/agent.sock")" >/dev/null
  agent_pid=$SSH_AGENT_PID
  ssh-add -q "$tmp/id_ed25519" 2>/dev/null
  mkdir -p "$tmp/home/.ssh"
  ssh-keyscan -q -t ed25519 "$target_ip" >"$tmp/home/.ssh/known_hosts" 2>/dev/null
  [[ -s "$tmp/home/.ssh/known_hosts" ]] || { log 'could not read the target host key'; return 1; }
}

# The laptop's ssh, with none of the user's config, keys or known hosts: only the agent's ephemeral key.
ssh_target() {
  SSH_AUTH_SOCK="$tmp/agent.sock" ssh -F /dev/null -o BatchMode=yes -o UserKnownHostsFile="$tmp/home/.ssh/known_hosts" \
    -o IdentityFile=none "$@"
}

# --- 2. ansible ----------------------------------------------------------------------------------------------------
# The tools run with HOME at the temp dir, so tool.sh hands them its known_hosts and the agent, never the user's.
tool() { HOME="$tmp/home" SSH_AUTH_SOCK="$tmp/agent.sock" TOOL_NETWORK="$NETWORK" "$repo_root/scripts/ops/tool.sh" "$@"; }

rehearsal_vars() {
  # Data tier: the .env.example placeholders (the same values the app's secrets below are built from).
  printf '{"ansible_host":"%s","operator_ssh_public_keys":["%s"],"firewall_edge_ranges_extra":["%s"],' \
    "$target_ip" "$(command cat "$tmp/id_ed25519.pub")" "$subnet"
  printf '"data_tier_postgres_password":"%s","data_tier_garage_rpc_secret":"%s","data_tier_garage_admin_token":"%s",' \
    "$POSTGRES_PASSWORD" "$GARAGE_RPC_SECRET" "$GARAGE_ADMIN_TOKEN"
  printf '"data_tier_s3_access_key":"%s","data_tier_s3_secret_key":"%s"}' "$S3_ACCESS_KEY" "$S3_SECRET_KEY"
}

# ansible_run <n> <user>: one site.yml apply; the recap goes to $tmp/recap.
ansible_run() {
  local n=$1 user=$2 status=0
  (cd infra/ansible && tool ansible-playbook -i tests/rehearsal-inventory.yml site.yml \
    --skip-tags host-kernel,swap -e "$(rehearsal_vars)" -e "ansible_user=$user") >"$tmp/ansible-$n.log" 2>&1 || status=$?
  keep "ansible-apply-$n.log" "$tmp/ansible-$n.log" || true
  command grep -E '^cod-rehearsal-target +: ok=' "$tmp/ansible-$n.log" | command tr -s ' ' | tail -n 1 >"$tmp/recap" || true
  return "$status"
}

changed_tasks() {
  # The task headers followed by a "changed:" line in a run log.
  awk '/^TASK \[/{task=$0} /^changed:/{print task}' "$1" | sort -u
}

# --- 3. registry ---------------------------------------------------------------------------------------------------
start_registry() {
  docker run -d --name "$REGISTRY" --network "container:$TARGET" -e "REGISTRY_HTTP_ADDR=127.0.0.1:$REGISTRY_PORT" \
    "$REGISTRY_IMAGE" >/dev/null
  # The laptop's Docker pushes to its own loopback; the forward carries it to the registry on the target's.
  ssh_target -N -o ExitOnForwardFailure=yes -L "127.0.0.1:$FORWARD_PORT:127.0.0.1:$REGISTRY_PORT" "cod@$target_ip" &
  forward_pid=$!
  local i
  for ((i = 0; i < 30; i++)); do
    curl -fsS -o /dev/null "http://127.0.0.1:$FORWARD_PORT/v2/" 2>/dev/null && return 0
    sleep 1
  done
  log 'the registry is not reachable through the forward'
  return 1
}

# push_tag <tag> <labelled 0|1>: pushes $IMAGE, optionally with the `service` label Kamal checks for.
push_tag() {
  local ref="localhost:$FORWARD_PORT/$REPO_PATH:$1"
  if [[ "$2" == 1 ]]; then
    printf 'FROM %s\nLABEL service="%s"\n' "$IMAGE" "$SERVICE_LABEL" | docker build -q -t "$ref" - >/dev/null
  else
    docker tag "$IMAGE" "$ref"
  fi
  docker push -q "$ref" >/dev/null
  docker rmi "$ref" >/dev/null
}

# --- 4-6. kamal ----------------------------------------------------------------------------------------------------
load_values() {
  set -a
  # shellcheck disable=SC1091 # the committed placeholders, never the local .env
  . ./.env.example
  set +a
  # The synthetic values the P3.S5a evidence scripts use where .env.example leaves a placeholder (k6-check.sh).
  export INTERNAL_HMAC_KEYS=k1:evidence-internal-hmac-key-synthetic-0000000001 INTERNAL_HMAC_ACTIVE_KID=k1
  export TENANT_SECRET_KEKS=k1:3a5c7e9f1b2d4f60718293a4b5c6d7e8f9a0b1c2d3e4f5061728394a5b6c7d8e TENANT_SECRET_ACTIVE_KID=k1
  export AUTH_TOKEN_SECRET=evidence-auth-token-secret-synthetic-0123456789
  export DATABASE_URL="postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@pgbouncer:5432/$POSTGRES_DB"
  export DATABASE_URL_DIRECT="postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@postgres:5432/$POSTGRES_DB"
  export KAMAL_REGISTRY_PASSWORD=change-me-rehearsal-registry ORIGIN_CA_CERTIFICATE_PEM='' ORIGIN_CA_PRIVATE_KEY_PEM=''
  export GITHUB_REPOSITORY_OWNER=example KAMAL_REGISTRY_USERNAME=rehearsal REHEARSAL_HOST="$target_ip"
}

kamal_env_names() {
  local names="GITHUB_REPOSITORY_OWNER KAMAL_REGISTRY_USERNAME REHEARSAL_HOST"
  names+=" $(command sed -n 's/^\([A-Z0-9_]*\)=.*/\1/p' .kamal/secrets.example | command tr '\n' ' ')"
  echo "$names"
}

kamal() { TOOL_ENV="$(kamal_env_names)" tool kamal "$@" -d rehearsal; }

# kamal_step <log name> <kamal args...>: runs kamal, keeps its log, returns its status.
kamal_step() {
  local name=$1 status=0
  shift
  kamal "$@" >"$tmp/$name.log" 2>&1 || status=$?
  keep "$name.log" "$tmp/$name.log" || true
  return "$status"
}

k6() {
  local script=$1 host=$2
  shift 2
  tool k6 run --quiet -e ORIGIN="http://$target_ip" -e STORE_HOST="$host" -e SUMMARY_DIR="$out/k6" "$@" "ops/k6/$script"
}

smoke_both() {
  local label=$1 host ok=0
  for host in $STORES; do
    k6 smoke.js "$host" >"$tmp/smoke.log" 2>&1 || ok=1
    keep "k6-smoke-$label-${host%%.*}.log" "$tmp/smoke.log" || true
    [[ -f "$out/k6/smoke.md" ]] && command mv "$out/k6/smoke.md" "$out/k6/smoke-$label-${host%%.*}.md"
    rm -f "$out/k6/smoke.json"
  done
  return "$ok"
}

# The two stores must list different products through the same proxy (host-based tenant resolution).
tenants_apart() {
  local a b
  a=$(curl -fsS -H 'Host: demo.localhost' "http://$target_ip/api/store/products?take=50" | command grep -o '"slug":"[^"]*"' | sort)
  b=$(curl -fsS -H 'Host: second.localhost' "http://$target_ip/api/store/products?take=50" | command grep -o '"slug":"[^"]*"' | sort)
  [[ -n "$a" && -n "$b" && "$a" != "$b" ]]
}

running_versions() {
  target_exec docker ps --filter label=service=platform --format '{{.Names}} {{.Image}} {{.Status}}' | sort
}

seed_demo() {
  kamal_step seed-demo app exec --primary --roles=api --version="$TAG1" \
    "env ROLE=migrate DEMO_OWNER_PASSWORD=$DEMO_OWNER_PASSWORD node --enable-source-maps apps/server/dist/main-seed-demo.js"
}

# --- run -----------------------------------------------------------------------------------------------------------
# timed <step> <function>: runs the step in this shell (its variables and background processes stay), with its
# stdout, the one-line note, captured in a file.
timed() {
  local name=$1 started note status=0
  shift
  log "step $name"
  started=$SECONDS
  "$@" >"$tmp/note" || status=$?
  note=$(command tr '\n' ' ' <"$tmp/note" | command sed 's/ *$//')
  if ((status == 0)); then record "$name" PASS "$((SECONDS - started))" "$note"; return 0; fi
  record "$name" FAIL "$((SECONDS - started))" "${note:-see logs/}"
  return 1
}

step_target() {
  build_target && start_target && ssh_key && echo "debian 12.12 + systemd + sshd at $target_ip ($subnet)"
}

step_ansible_apply() {
  ansible_run 1 root || { echo "apply failed: $(command cat "$tmp/recap")"; return 1; }
  echo "$(command cat "$tmp/recap") (as root; skipped: host-kernel, swap)"
}

step_ansible_idempotence() {
  ansible_run 2 cod || { echo "rerun failed: $(command cat "$tmp/recap")"; return 1; }
  changed_tasks "$tmp/ansible-2.log" >"$out/logs/ansible-rerun-changed.txt"
  command grep -q 'changed=0 ' "$tmp/recap" || { echo "not idempotent: $(command cat "$tmp/recap")"; return 1; }
  echo "$(command cat "$tmp/recap") (as cod, root login closed)"
}

step_root_closed() {
  # After the baseline, root must be refused and the operator admitted (README step 6).
  if ssh_target "root@$target_ip" true 2>/dev/null; then
    echo 'root can still log in'
    return 1
  fi
  ssh_target "cod@$target_ip" 'docker compose --project-name cod ps --format "{{.Service}}={{.Health}}"' >"$tmp/dt" ||
    { echo 'operator login failed'; return 1; }
  echo "root refused, cod admitted; data tier: $(command tr '\n' ' ' <"$tmp/dt")"
}

step_registry() {
  start_registry && push_tag "$TAG1-unlabelled" 0 && push_tag "$TAG1" 1 && push_tag "$TAG2" 1 &&
    echo "$IMAGE pushed as $TAG1-unlabelled, $TAG1, $TAG2 (labelled service=$SERVICE_LABEL)"
}

step_unlabelled() {
  # The CI image carries no `service` label (Dockerfile, image.yml); Kamal's pull step refuses such an image.
  if kamal_step deploy-unlabelled deploy --skip-push --version="$TAG1-unlabelled"; then
    echo 'deployed although unlabelled'
    return 1
  fi
  command grep -q "missing the 'service' label" "$tmp/deploy-unlabelled.log" || { echo 'failed for another reason'; return 1; }
  echo "refused as expected: missing the 'service' label (fixed in the Dockerfile, see handoff)"
}

step_deploy() {
  kamal_step proxy-boot-config proxy boot_config set \
    --docker-options network-alias=api.internal network-alias=storefront.internal || { echo 'proxy boot_config'; return 1; }
  kamal_step deploy-1 deploy --skip-push --version="$TAG1" || { echo 'kamal deploy failed'; return 1; }
  command grep -q 'Running the pre-deploy hook' "$tmp/deploy-1.log" || { echo 'no pre-deploy hook in the log'; return 1; }
  running_versions >"$out/logs/containers-after-deploy-1.txt"
  echo "deployed $TAG1; pre-deploy hook ran the migrate role first"
}

step_smoke() {
  seed_demo || { echo 'demo seed failed'; return 1; }
  smoke_both deploy-1 || { echo 'smoke failed'; return 1; }
  tenants_apart || { echo 'the two stores list the same products'; return 1; }
  echo 'smoke passed for demo.localhost and second.localhost; each lists its own catalog'
}

step_roll() {
  local k6_status=0 deploy_status=0 errors
  k6 constant-load.js demo.localhost -e RATE="$RATE" -e DURATION="${ROLL_LOAD_S}s" -e P95_MS=3000 \
    >"$tmp/roll-k6.log" 2>&1 &
  local k6_pid=$!
  sleep "$ROLL_START_DELAY_S"
  local started=$SECONDS
  kamal_step deploy-2 deploy --skip-push --version="$TAG2" || deploy_status=$?
  local deploy_s=$((SECONDS - started))
  wait "$k6_pid" || k6_status=$?
  keep k6-roll.log "$tmp/roll-k6.log" || true
  running_versions >"$out/logs/containers-after-deploy-2.txt"
  errors=$(command grep -o '| server_errors | count [0-9]*' "$out/k6/constant-load.md" 2>/dev/null | command grep -o '[0-9]*$' || echo 0)
  ((deploy_status == 0)) || { echo "kamal deploy of $TAG2 failed; 5xx during the attempt: $errors"; return 1; }
  ((deploy_s + ROLL_START_DELAY_S < ROLL_LOAD_S)) || { echo "the roll ($deploy_s s) outlasted the load"; return 1; }
  [[ "$errors" == 0 ]] || { echo "$errors 5xx during the roll to $TAG2 (deploy $deploy_s s, k6 exit $k6_status)"; return 1; }
  echo "rolled to $TAG2 in $deploy_s s under $RATE req/s: 0 5xx (k6 exit $k6_status)"
}

step_rollback() {
  kamal_step rollback rollback "$TAG1" || { echo 'kamal rollback failed'; return 1; }
  running_versions >"$out/logs/containers-after-rollback.txt"
  command grep -q "$TAG1" "$out/logs/containers-after-rollback.txt" || { echo "no $TAG1 container after rollback"; return 1; }
  smoke_both rollback || { echo 'smoke after rollback failed'; return 1; }
  echo "rolled back to $TAG1; smoke passed for both stores"
}

write_readme() {
  {
    echo '# Evidence for P3.S5b (local go-live rehearsal, D3524)'
    echo
    echo "Produced by \`scripts/evidence/P3.S5b.sh\` from a live local run at commit \`$(git rev-parse --short HEAD)\`."
    echo 'The "staging node" is a throwaway privileged `debian:12.12` container with systemd and sshd; values are the'
    echo 'committed `.env.example` placeholders; the SSH key was generated for the run and deleted after it.'
    echo
    echo '| Step | Result | Seconds | Finished (UTC) | Note |'
    echo '|---|---|---|---|---|'
    local name status secs at note
    while IFS=$'\t' read -r name status secs at note; do
      echo "| $name | $status | $secs | $at | $note |"
    done <"$results"
    echo
    echo 'Logs: `logs/` (Ansible applies, Kamal deploy/redeploy/rollback, container lists); k6 summaries: `k6/`.'
    echo 'Not exercised here (they would change the laptop kernel from a privileged container): `sysctl -p`'
    echo '(`host-kernel`) and the swap file (`swap`). Everything account-bound is issue #313.'
  } >"$out/README.md"
}

rm -f "$results"
load_values_early() {
  set -a
  # shellcheck disable=SC1091 # the committed placeholders
  . ./.env.example
  set +a
}
load_values_early
docker image inspect "$IMAGE" >/dev/null 2>&1 || { log "no image $IMAGE; build it with scripts/ops/image-check.sh"; exit 1; }

if timed target step_target; then
  (cd infra/ansible && tool ansible-galaxy collection install -r requirements.yml -p .ansible/collections >/dev/null)
  if timed ansible-apply step_ansible_apply; then
    timed ansible-idempotence step_ansible_idempotence || true
    timed root-closed step_root_closed || true
    load_values
    command cp .kamal/secrets.example .kamal/secrets.rehearsal
    if timed registry step_registry; then
      timed deploy-unlabelled step_unlabelled || true
      if timed deploy step_deploy; then
        timed smoke step_smoke || true
        timed roll step_roll || true
        timed rollback step_rollback || true
      fi
    fi
  fi
fi
write_readme
log "done: $failed failed step(s); see $out/README.md"
((failed == 0))
