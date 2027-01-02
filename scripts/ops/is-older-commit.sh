#!/usr/bin/env bash
set -euo pipefail
readonly candidate=$1 running=$2

[[ "$candidate" != "$running" ]] || exit 1
for commit in "$candidate" "$running"; do
  git cat-file -e "$commit^{commit}" 2>/dev/null || {
    echo "is-older-commit: $commit is not in this checkout, so the two cannot be compared" >&2
    exit 1
  }
done
git merge-base --is-ancestor "$candidate" "$running"
