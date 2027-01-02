# shellcheck shell=bash
# The transcripts of the P6 finance scripts (moved out of P6.S3-api.sh): one file per route, opened by `describe_routes`
# and filled by `shown`; `probe` keeps a call that `probed` sends again as someone who may not make it. Sourced after
# lib/p4-rest.sh and P6.S1-api.sh (`new_key`).

PROBES=()

transcript_of() { printf '%s/api/%s.md' "$out" "$1"; }

describe_routes() { # describe_routes: lines of <name>|<route>|<text> on stdin
  local name route text
  while IFS='|' read -r name route text; do begin "$(transcript_of "$name")" "$route" "$text"; done
}

once_body() { vars "{$1,idempotencyKey:'$(new_key)'}"; }

shown() { step "$(transcript_of "$1")" "${@:2}"; }

probe() { PROBES+=("$1|$2|$3|$4|${5:-}"); } # probe <name> <method> <path> <body|-> [code of the 404 of another business]

probed() { # probed <title> <403|404>
  local title=$1 wanted=$2 entry file method path body code check
  for entry in "${PROBES[@]}"; do
    IFS='|' read -r file method path body code <<<"$entry"
    [[ "$wanted" == 403 || -n "$code" ]] || continue
    check=''
    [[ "$wanted" == 403 ]] || check="b.code==='$code'"
    shown "$file" "$title" "$method" "$path" "$body" "$wanted" "$check"
  done
}

remember_idempotency_keys() {
  local key
  while read -r key; do remember IDEMPOTENCY_KEY "$key"; done < <(command grep -hoE '"idempotencyKey": "[^"]{16,}"' "$out"/api/*.md | command cut -d'"' -f4 | LC_ALL=C sort -u)
}
