#!/usr/bin/env bash
set -euo pipefail
fail(){ echo "BobFWTools release source rejected: $*" >&2; exit 1; }
[[ $# -le 1 ]] || fail "expected zero or one source revision"
ROOT="$(git rev-parse --show-toplevel)" || fail "not a Git checkout"
[[ "$(pwd -P)" == "$(cd "$ROOT" && pwd -P)" ]] || fail "run from the repository root"
REV="$(git rev-parse --verify HEAD)" || fail "cannot resolve HEAD"
[[ "$REV" =~ ^[a-f0-9]{40}$ ]] || fail "invalid source revision"
if [[ $# == 1 ]]; then
  [[ "$REV" == "$1" ]] || fail "source revision changed since build started"
fi
STATUS="$(git status --porcelain=v1 --untracked-files=all --ignore-submodules=none)" || fail "cannot inspect source status"
[[ -z "$STATUS" ]] || fail "tracked or untracked source changes exist; use a reviewed clean checkout"
# Prevent common local index flags from hiding tracked modifications.
INDEX="$(git ls-files -v)" || fail "cannot inspect index"
if printf '%s\n' "$INDEX" | grep -E '^([a-z]|S) ' >/dev/null; then
  fail "assume-unchanged or skip-worktree entries exist; use a full clean checkout"
fi
printf '%s\n' "$REV"
