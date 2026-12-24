#!/usr/bin/env bash
set -euo pipefail
fail(){ echo "BobFWTools DMG signing failed: $*" >&2; exit 1; }
[[ $# == 1 && -f "$1" && ! -L "$1" ]] || fail "one regular DMG path required"
DMG="$1"
IDENTITY="${BOBFW_DEVELOPER_IDENTITY:-}"
TEAM="${BOBFW_EXPECTED_TEAM_ID:-}"
[[ -n "$IDENTITY" && -n "$TEAM" ]] || fail "Developer ID identity and expected team are required"
codesign --timestamp --sign "$IDENTITY" "$DMG"
codesign --verify --strict "$DMG"
DETAILS="$(codesign -dv --verbose=4 "$DMG" 2>&1)"
ACTUAL_TEAM="$(printf '%s\n' "$DETAILS" | awk -F= '/^TeamIdentifier=/ {print $2; exit}')"
[[ "$ACTUAL_TEAM" == "$TEAM" ]] || fail "DMG signing team mismatch"
printf '%s\n' "$DETAILS" | grep -F 'Authority=Developer ID Application:' >/dev/null || fail "DMG Developer ID authority missing"
echo "DMG signature verified before notarization"
