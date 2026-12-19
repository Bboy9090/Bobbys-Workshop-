#!/usr/bin/env bash
set -euo pipefail
CHECK="$(cd "$(dirname "$0")/.." && pwd)/verify-bobfwtools-release-source.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
git init -q
git config user.name Fixture
git config user.email fixture@example.invalid
printf 'source\n' > tracked
git add tracked
git commit -qm initial
REV="$(git rev-parse HEAD)"
pass(){ [[ "$(bash "$CHECK" "$@")" == "$(git rev-parse HEAD)" ]]; echo "PASS: clean or expected HEAD"; }
reject(){ local expected="$1"; shift; local result; if result="$(bash "$CHECK" "$@" 2>&1)"; then echo "Unexpected success: $expected" >&2; exit 1; fi; [[ "$result" == *"$expected"* ]]; echo "PASS: $expected"; }
pass
pass "$REV"
printf 'changed\n' >> tracked
reject "source changes"
git restore tracked
printf 'new\n' > untracked
reject "source changes"
rm untracked
printf 'staged\n' >> tracked
git add tracked
reject "source changes"
git restore --staged --worktree tracked
git update-index --assume-unchanged tracked
reject "assume-unchanged"
git update-index --no-assume-unchanged tracked
git update-index --skip-worktree tracked
reject "skip-worktree"
git update-index --no-skip-worktree tracked
git commit --allow-empty -qm next
reject "revision changed" "$REV"
pass
mkdir sub
(cd sub && reject "repository root")
