# shellcheck shell=bash
# The REST helpers of the P4 order evidence scripts (moved out of P4.S3-api.sh): `rest` calls an endpoint as a session and
# channel, `emit_rest` writes the call as a redacted transcript, `step` runs one call, asserts its status and body and
# writes it. Sourced after lib/p3-s4-http.sh; the caller sets ACTOR_SESSION and ACTOR_CHANNEL (`step` acts as them).

rest() { # rest <method> <path> <body|-> <session> <channel> [idempotency-key] -> $status, $work/h, $work/b
  local -a args=(-sS -X "$1" -D "$work/h" -o "$work/b" --max-time 60 -H "Authorization: Bearer $4" -H "vendure-token: $5")
  [[ "$1" != GET ]] && args+=(-H "$json") # every write says JSON, a bodiless one too (CSRF guard, D4981)
  [[ "$3" != - ]] && args+=(--data "$3")
  [[ -n "${6:-}" ]] && args+=(-H "Idempotency-Key: $6")
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$2") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$2"
}
emit_rest() { # emit_rest <file> <title> <method> <path> <body|-> [idempotency-key]: the last `rest` call, tokens redacted
  local headers="Authorization: Bearer [REDACTED]"$'\nvendure-token: [REDACTED]'
  [[ "$3" != GET ]] && headers+=$'\n'"$json"
  [[ -n "${6:-}" ]] && headers+=$'\n'"Idempotency-Key: $6"
  SHOWN_HEADERS=$headers SHOWN_BODY=$5 TITLE=$2 METHOD=$3 URL="$api$4" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
# A mismatch is recorded and the run goes on, so one run shows every wrong assertion; the driver fails at the end.
MISMATCHES=()
# step <file> <title> <method> <path> <body|-> <status> [assert-js] [idempotency-key]: one call as the current actor.
step() {
  rest "$3" "$4" "$5" "$ACTOR_SESSION" "$ACTOR_CHANNEL" "${8:-}"
  if [[ "$status" != "$6" ]]; then
    MISMATCHES+=("$2: HTTP $status, wanted $6: $(command head -c 300 "$work/b")")
  elif [[ -n "${7:-}" && "$6" != 204 && "$(js "$7" "$work/b")" != true ]]; then
    MISMATCHES+=("$2: '$7' is not true for $(command head -c 300 "$work/b")")
  fi
  emit_rest "$1" "$2" "$3" "$4" "$5" "${8:-}"
}
