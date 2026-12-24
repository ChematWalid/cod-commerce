#!/usr/bin/env bash
# Proof-of-working evidence for P5.S3 (CLAUDE.md §3a.14). The screenshots and API transcripts are made on GitHub by the
# browser workflow, from a live server with the synthetic demo data; this copies one run's into docs/evidence/P5.S3 and
# refuses a picture over 300 KB or a transcript holding a cookie or token.
#
#   bash scripts/evidence/P5.S3.sh <browser run id>      (gh run list --workflow browser.yml)
set -euo pipefail
cd "$(dirname "$0")/../.."

PNG_MAX_BYTES=$((300 * 1024))
TRANSCRIPTS=(list counts scan one process bulk cancel returnable open exchange-prefill exchange-quote exchange
  exchange-return)
# A secret header or field whose value is not the redaction.
SECRET_HEADER='^(authorization|cookie|set-cookie|vendure-token|vendure-auth-token|x-csrf-token):'
SECRET_FIELD='"[^"]*(token|password|secret|cookie|csrf|session)[^"]*": *[^ ]'
SECRET_VALUE='bearer [a-z0-9]|session(\.sig)?='

fail() {
  echo "evidence: $*" >&2
  exit 1
}

holds_secret() {
  command grep -Ei "$SECRET_HEADER|$SECRET_FIELD" "$1" | command grep -vF '[REDACTED]' >/dev/null ||
    command grep -Eqi "$SECRET_VALUE" "$1"
}

run=${1:-}
[[ $run =~ ^[0-9]+$ ]] || fail "give the id of a browser run"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
gh run download "$run" --dir "$tmp/artifacts" --pattern 'browser-screenshots-*'
mkdir -p "$tmp/screens" "$tmp/api"

while IFS= read -r -d '' png; do
  size=$(command stat -c %s "$png")
  ((size <= PNG_MAX_BYTES)) || fail "${png##*/} is $size bytes, over $PNG_MAX_BYTES"
  command cp -f "$png" "$tmp/screens/"
done < <(command find "$tmp/artifacts" -type f \( -name 'returns-*.png' -o -name 'exchange-*.png' \
  -o -name 'dashboard-returns-*.png' \) ! -name 'exchange-walk-failed-*' -print0)
[[ -n $(command ls -A "$tmp/screens") ]] || fail "run $run has no P5.S3 screenshot"

for name in "${TRANSCRIPTS[@]}"; do
  file=$(command find "$tmp/artifacts" -type f -path "*/api/$name.md" -print -quit)
  [[ -n $file ]] || fail "run $run has no api/$name.md"
  ! holds_secret "$file" || fail "api/$name.md holds a cookie or token"
  command cp -f "$file" "$tmp/api/"
done

out=docs/evidence/P5.S3
rm -rf "$out/screens" "$out/api"
mkdir -p "$out"
command cp -r "$tmp/screens" "$tmp/api" "$out/"
echo "EVIDENCE-OK: $(command ls "$out/screens" | command wc -l) screenshots, ${#TRANSCRIPTS[@]} transcripts in $out"
