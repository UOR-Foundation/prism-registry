#!/bin/bash
set -euo pipefail
guard=$(cd "$(dirname "$0")" && pwd)/check-sdk-update-paths.sh
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
cd "$temp"
git init -q
git config user.name fixture
git config user.email fixture@example.invalid
mkdir -p .devcontainer .github/workflows bootstrap
for path in .devcontainer/devcontainer.json .github/workflows/prismpm.yml prismpm.lock standards.lock GOVERNANCE.md bootstrap/check-sdk-update-paths.sh; do
  printf 'original\n' > "$path"
done
git add .
git commit -qm fixture
reject() { if bash "$guard"; then echo 'unexpected acceptance' >&2; exit 1; fi; }
printf 'new SDK\n' > prismpm.lock
bash "$guard"
printf 'changed policy\n' > GOVERNANCE.md
reject
git restore .
git mv -f GOVERNANCE.md standards.lock
reject
git reset -q --hard HEAD
printf 'unexpected\n' > unrelated
reject
rm unrelated
chmod +x prismpm.lock
reject
git restore .
rm prismpm.lock
ln -s standards.lock prismpm.lock
reject
git restore .
printf 'false\n' > bootstrap/check-sdk-update-paths.sh
reject
git restore .
bash "$guard"
echo 'SDK proposal path guard: positive and six negative controls passed'
