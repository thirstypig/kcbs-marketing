#!/usr/bin/env bash
# Proof that a branch doesn't change the production site: builds `main` and the current
# branch (production mode), then compares the two dist/ folders file by file.
# Builds main in place on a detached HEAD (no worktree), so the working tree must be clean.
set -euo pipefail
branch=$(git rev-parse --abbrev-ref HEAD)
[ -z "$(git status --porcelain)" ] || { echo "Commit or stash your changes first."; exit 1; }
tmp=$(mktemp -d)
trap 'git checkout -q "$branch"' EXIT
git checkout -q --detach main
npx astro build >/dev/null && cp -R dist "$tmp/main"
git checkout -q "$branch"
npx astro build >/dev/null && cp -R dist "$tmp/branch"
if diff -r "$tmp/main" "$tmp/branch" >"$tmp/diff.txt"; then
  echo "Production output identical: main vs $branch ($(find "$tmp/main" -type f | wc -l | tr -d ' ') files)"
else
  echo "Production output DIFFERS between main and $branch:"; grep -E '^(Only in|diff )' "$tmp/diff.txt" | sed 's#'"$tmp"'/##g'; exit 1
fi
