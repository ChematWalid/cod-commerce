# shellcheck shell=bash
# The HTTP helpers of the P3.S4 evidence scripts (from P3.S4b on; P3.S4a.sh carries the same inline): Admin GraphQL calls
# and sign-ins, the api's signed calls (cod-internal-v1, ADR 0008), the storefront relay by Host, placeholders and the
# transcript writers (scripts/evidence/transcript.mjs). Sourced after lib/p3-s4-stack.sh and `ev_stack_env`; every call
# leaves $status, $work/h (the response headers as curl -D writes them) and $work/b (the body).

js() { node -e 'const b=JSON.parse(require("fs").readFileSync(process.argv[2],"utf8")); const r=eval(process.argv[1]); console.log(typeof r==="string"?r:JSON.stringify(r))' "$1" "$2"; }
assert_js() { [[ "$(js "$2" "$3")" == true ]] || fail "$1: '$2' is not true for $(command head -c 2000 "$3")"; }
expect_status() { [[ "$status" == "$2" ]] || fail "$1: HTTP $status, wanted $2: $(command head -c 1500 "$work/b")"; }
expect_ok() { assert_js "$1" '!b.errors' "$work/b"; }
vars() { node -e 'console.log(JSON.stringify(eval("("+process.argv[1]+")")))' "$1"; }
begin() { printf '# %s\n\n%s\n\n' "$2" "$3" >"$1"; }
json='Content-Type: application/json'
status=000

declare -A PLACEHOLDERS=()
remember() {
  [[ -n "$2" && "$2" != undefined ]] || fail "remember $1: empty"
  ((${#2} >= MIN_PLACEHOLDER_VALUE_LENGTH)) || fail "remember $1: too short to replace safely"
  PLACEHOLDERS[$2]=$1
}
remember_id() { [[ "$2" =~ $SNOWFLAKE_RE ]] || fail "$1: not a snowflake id"; remember "$1" "$2"; }
# Placeholders for the remembered values; quote tokens, Turnstile tokens and passwords are never printed.
normalise_file() {
  local map="" k
  for k in "${!PLACEHOLDERS[@]}"; do map+="$k=${PLACEHOLDERS[$k]},"; done
  IDMAP=$map node -e '
const fs = require("fs");
let t = fs.readFileSync(process.argv[1], "utf8");
for (const [v, p] of process.env.IDMAP.split(",").filter(Boolean).map((e) => e.split("=")).sort((a, b) => b[0].length - a[0].length)) t = t.split(v).join("<" + p + ">");
for (const field of ["quoteToken", "turnstileToken", "password"]) t = t.replace(new RegExp(`("${field}": ")[^"]+"`, "g"), "$1[REDACTED]\"");
t = t.replace(/(X-Amz-(?:Signature|Credential|Security-Token)=)[^&"\s]+/g, "$1[REDACTED]");
fs.writeFileSync(process.argv[1], t);' "$1"
}

gql() { # gql <query> <vars-json> <session|-> <channel|->
  local body
  body=$(Q="$1" V="$2" node -e 'console.log(JSON.stringify({query:process.env.Q,variables:JSON.parse(process.env.V)}))')
  GQL_BODY=$body
  local -a args=(-sS -X POST -D "$work/h" -o "$work/b" --max-time 30 -H "$json" --data "$body")
  [[ "$3" != - ]] && args+=(-H "Authorization: Bearer $3")
  [[ "$4" != - ]] && args+=(-H "vendure-token: $4")
  status=$(curl "${args[@]}" -w '%{http_code}' "$api/admin-api?languageCode=en") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api"
}
emit_gql() { # emit_gql <file> <title> <channel-token>: the last gql call, its session token redacted
  SHOWN_HEADERS="$json"$'\nAuthorization: Bearer [REDACTED]\nvendure-token: '"$3" SHOWN_BODY=$GQL_BODY TITLE=$2 METHOD=POST \
    URL="$api/admin-api?languageCode=en" KEEP_HEADERS=date node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}

session_tokens=() cookies=()
header_token() { command grep -i '^vendure-auth-token:' "$work/h" | command head -1 | command tr -d '\r' | command awk '{print $2}'; }
Q_LOGIN='mutation ($username: String!, $password: String!) { login(username: $username, password: $password) { __typename ... on CurrentUser { identifier } ... on ErrorResult { errorCode message } } }'
login() { # login <user> -> $LAST_TOKEN
  local c
  gql "$Q_LOGIN" "$(U="$1" P="$DEMO_OWNER_PASSWORD" node -e 'console.log(JSON.stringify({username:process.env.U,password:process.env.P}))')" - -
  assert_js "login $1" 'b.data.login.__typename==="CurrentUser"' "$work/b"
  LAST_TOKEN=$(header_token)
  [[ -n "$LAST_TOKEN" ]] || fail "login $1: no auth token header"
  session_tokens+=("$LAST_TOKEN")
  while read -r c; do [[ -n "$c" ]] && cookies+=("$c"); done < <(command grep -i '^set-cookie:' "$work/h" | command sed -E 's/^[^=]+=([^;[:space:]]+).*/\1/')
}

Q_ME='query { me { channels { token } } }'
Q_STORES='query { stores { id businessId subdomain channelToken } }'
store_field() { # store_field <session> <subdomain> <field>
  local any
  gql "$Q_ME" '{}' "$1" -
  any=$(js 'b.data.me.channels[0].token' "$work/b")
  gql "$Q_STORES" '{}' "$1" "$any"
  js "b.data.stores.find((s)=>s.subdomain==='$2').$3" "$work/b"
}

# The owners' sessions and the stores' channel tokens and ids, each remembered for its placeholder.
ev_signins() {
  reset_limits
  login "$OWNER"; owner=$LAST_TOKEN
  login "$SECOND_OWNER"; second_owner=$LAST_TOKEN
  demo=$(store_field "$owner" demo channelToken); en=$(store_field "$owner" demo2 channelToken)
  second=$(store_field "$second_owner" second channelToken)
  remember CHANNEL_DEMO "$demo"; remember CHANNEL_EN "$en"; remember CHANNEL_SECOND "$second"
  demo_store=$(store_field "$owner" demo id); en_store=$(store_field "$owner" demo2 id)
  second_store=$(store_field "$second_owner" second id)
  remember_id STORE_DEMO "$demo_store"; remember_id STORE_EN "$en_store"; remember_id STORE_SECOND "$second_store"
  demo_business=$(store_field "$owner" demo businessId); second_business=$(store_field "$second_owner" second businessId)
  remember_id BUSINESS_DEMO "$demo_business"; remember_id BUSINESS_SECOND "$second_business"
}

# --- signed calls of the api (cod-internal-v1, ADR 0008) ---------------------------------------------------------
# Signed with @cod/shared/internal-auth as the server package resolves it (its built output); a signature is accepted for
# 60 seconds. A client IP, when given, is signed too: it is the buyer address the api's buckets key by (D3302).
SIGN_NODE='
const { createRequire } = require("module");
const { readFileSync } = require("fs");
const { parseInternalKeys, signInternalRequest } = createRequire(require("path").resolve("apps/server/package.json"))("@cod/shared/internal-auth");
const e = process.env;
const key = parseInternalKeys(e.INTERNAL_HMAC_KEYS).find((k) => k.kid === e.INTERNAL_HMAC_ACTIVE_KID);
if (!key) throw new Error("the active kid is not among INTERNAL_HMAC_KEYS");
const sign = (method, pathWithQuery, body, storeId, clientIp) => signInternalRequest(
  { method, pathWithQuery, body, ...(storeId ? { storeId } : {}), ...(clientIp ? { clientIp } : {}) }, key, Date.now() / 1000);
'
SIGN_ARGS=() SIGN_SHOWN=''
sign_for() { # sign_for <method> <path-with-query> <store-id|-> [body-file|-] [client-ip] -> SIGN_ARGS, SIGN_SHOWN
  local lines line
  lines=$(M="$1" P="$2" S="$3" F="${4:--}" CIP="${5:-}" node -e "$SIGN_NODE"'
const signed = sign(e.M, e.P, e.F === "-" ? "" : readFileSync(e.F), e.S === "-" ? "" : e.S, e.CIP);
for (const [k, v] of Object.entries(signed)) console.log(k + ": " + v);')
  SIGN_ARGS=()
  while IFS= read -r line; do [[ -n "$line" ]] && SIGN_ARGS+=(-H "$line"); done <<<"$lines"
  ((${#SIGN_ARGS[@]} >= 6)) || fail "signing $1 $2 produced no headers"
  SIGN_SHOWN=$'x-internal-kid: '"$INTERNAL_HMAC_ACTIVE_KID"$'\nx-internal-ts: <unix seconds>\nx-internal-sig: [REDACTED]'
  [[ "$3" != - ]] && SIGN_SHOWN+=$'\nx-store-id: '"$3"
  [[ -n "${5:-}" ]] && SIGN_SHOWN+=$'\nx-client-ip: '"$5"
  return 0
}
api_get() { # api_get <path> <store-id|-|unsigned> -> SHOWN
  local -a args=(-sS -D "$work/h" -o "$work/b" --max-time 30)
  SHOWN=''
  if [[ "$2" != unsigned ]]; then sign_for GET "$1" "$2"; args+=("${SIGN_ARGS[@]}"); SHOWN=$SIGN_SHOWN; fi
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$1") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$1"
}
api_post() { # api_post <path> <store-id|-|unsigned> <body-json> [client-ip] -> SHOWN, SENT
  SENT=$3
  printf '%s' "$3" >"$work/req.json"
  local -a args=(-sS -X POST -D "$work/h" -o "$work/b" --max-time 60 -H "$json" --data-binary "@$work/req.json")
  SHOWN=$json
  if [[ "$2" != unsigned ]]; then
    sign_for POST "$1" "$2" "$work/req.json" "${4:-}"
    args+=("${SIGN_ARGS[@]}")
    SHOWN+=$'\n'"$SIGN_SHOWN"
  fi
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$1") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$1"
}
emit_post() { # emit_post <file> <title> <path>: the last api_post (or signed_burst), with its request body
  SHOWN_HEADERS=$SHOWN SHOWN_BODY=$SENT TITLE=$2 METHOD=POST URL="$api$3" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}

# signed_burst <path> <body-json> <store-id|-> <client-ip> <max> <refused-js> -> $status, BURST_CALLS, SHOWN, SENT
# Posts the same body signed until <refused-js> (over status, headers, body text) holds, at most <max> times, in one
# node process so the burst outruns the buckets' refill; $work/h and $work/b hold the refused call as curl -D writes it.
signed_burst() {
  local result
  printf '%s' "$2" >"$work/req.json"
  result=$(P="$1" F="$work/req.json" S="$3" CIP="$4" N="$5" R="$6" API="$api" node -e "$SIGN_NODE"'
const fs = require("fs");
const body = readFileSync(e.F);
const refused = new Function("status", "headers", "body", "return (" + e.R + ");");
(async () => {
  for (let i = 1; i <= Number(e.N); i++) {
    const headers = { "content-type": "application/json", ...sign("POST", e.P, body, e.S === "-" ? "" : e.S, e.CIP) };
    const response = await fetch(e.API + e.P, { method: "POST", headers, body });
    const text = await response.text();
    if (!refused(response.status, response.headers, text)) continue;
    const lines = [`HTTP/1.1 ${response.status} ${response.statusText}`.trim(), ...[...response.headers].map(([k, v]) => `${k}: ${v}`)];
    fs.writeFileSync(process.argv[1], lines.join("\r\n") + "\r\n\r\n");
    fs.writeFileSync(process.argv[2], text);
    console.log(response.status + " " + i);
    return;
  }
  throw new Error("no refusal within " + e.N + " calls");
})().catch((error) => { console.error(error.message); process.exit(1); });' "$work/h" "$work/b") || fail "the signed burst on $1 failed"
  read -r status BURST_CALLS <<<"$result"
  SENT=$2
  SHOWN=$json$'\nx-internal-kid: '"$INTERNAL_HMAC_ACTIVE_KID"$'\nx-internal-ts: <unix seconds>\nx-internal-sig: [REDACTED]'
  [[ "$3" != - ]] && SHOWN+=$'\nx-store-id: '"$3"
  SHOWN+=$'\nx-client-ip: '"$4"
  return 0
}

# site_call <method> <path> <host> <body|-> [extra header...] -> SITE_SHOWN, SENT (the storefront, by Host)
site_call() {
  local method=$1 path=$2 host=$3 body=$4 hdr
  shift 4
  local -a args=(-sS -X "$method" -D "$work/h" -o "$work/b" --max-time 60 -H "Host: $host")
  SITE_SHOWN="Host: $host"
  for hdr in "$@"; do args+=(-H "$hdr"); SITE_SHOWN+=$'\n'"$hdr"; done
  SENT=-
  if [[ "$body" != - ]]; then printf '%s' "$body" >"$work/req.json"; args+=(--data-binary "@$work/req.json"); SENT=$body; fi
  status=$(curl "${args[@]}" -w '%{http_code}' "$site$path") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $site$path"
}
emit_site() { # emit_site <file> <title> <method> <path>
  SHOWN_HEADERS=$SITE_SHOWN SHOWN_BODY=$SENT TITLE=$2 METHOD=$3 URL="$site$4" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}

# emit_cli <file> <title> <command shown> <output>: a command's output on the stack, as a fenced block.
emit_cli() { printf '### %s\n\n```console\n$ %s\n%s\n```\n\n' "$2" "$3" "$4" >>"$1"; }
