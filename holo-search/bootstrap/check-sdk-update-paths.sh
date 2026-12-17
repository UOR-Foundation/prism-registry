#!/bin/bash
set -euo pipefail
# Validate both sides of a rename, never execute a guard from the proposed tree.
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
git diff --no-ext-diff --no-renames --name-status -z HEAD > "$temp/changes"
git diff --no-ext-diff --no-renames --summary HEAD > "$temp/summary"
test ! -s "$temp/summary"
while IFS= read -r -d '' status && IFS= read -r -d '' path; do
  case "$path" in
    .devcontainer/devcontainer.json|.github/workflows/prismpm.yml|prismpm.lock|standards.lock) ;;
    *) printf 'SDK proposal changes an unrelated path: %s\n' "$path" >&2; exit 1 ;;
  esac
  test "$status" = M
  test -f "$path" && test ! -L "$path"
done < "$temp/changes"
git ls-files --others --exclude-standard -z > "$temp/untracked"
test ! -s "$temp/untracked"
