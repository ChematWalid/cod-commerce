#!/usr/bin/env bash
set -euo pipefail
pattern="$(dirname "$0")/../../.githooks/ai-attribution.pattern"
[[ -s "$pattern" ]]
found=0

refuse_matches() {
  if grep -iEf "$pattern"; then
    echo "::error::AI attribution found in the $1"
    found=1
  fi
}

commits=$(git log --format='%B%nauthored-by: %an <%ae>%ncommitted-by: %cn <%ce>' "$BASE_SHA..$HEAD_SHA")
refuse_matches "commit messages or identities" <<<"$commits"
refuse_matches "PR title or body" <<<"$PR_TITLE"$'\n'"$PR_BODY"
exit "$found"
