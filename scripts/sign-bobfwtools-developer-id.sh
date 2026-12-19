#!/usr/bin/env bash
set -euo pipefail

SOURCE_APP="${1:-src-tauri/target/universal-apple-darwin/release/bundle/macos/BobFWTools.app}"
OUTPUT_APP="${2:-src-tauri/target/universal-apple-darwin/release/bundle/macos/BobFWTools-DeveloperID.app}"
IDENTITY="${BOBFW_DEVELOPER_IDENTITY:-}"
EXPECTED_TEAM_ID="${BOBFW_EXPECTED_TEAM_ID:-}"
ENTITLEMENTS="${BOBFW_ENTITLEMENTS_PATH:-src-tauri/entitlements.developer-id.plist}"

fail() {
  echo "BobFWTools Developer ID signing failed: $*" >&2
  exit 1
}

[[ -d "$SOURCE_APP" ]] || fail "source app not found: $SOURCE_APP"
[[ -n "$IDENTITY" ]] || fail "BOBFW_DEVELOPER_IDENTITY is not set"
[[ -f "$ENTITLEMENTS" ]] || fail "Developer ID entitlements not found: $ENTITLEMENTS"
plutil -lint "$ENTITLEMENTS" >/dev/null
security find-identity -v -p codesigning | grep -F "$IDENTITY" >/dev/null || fail "requested signing identity is not available"

[[ ! -e "$OUTPUT_APP" && ! -L "$OUTPUT_APP" ]] || fail "output app already exists; preserve it and select a fresh destination"
ditto "$SOURCE_APP" "$OUTPUT_APP"

# Sign nested Mach-O libraries, frameworks, and helper binaries inside-out before signing the outer bundle.
find "$OUTPUT_APP/Contents" -type f \( -name "*.dylib" -o -name "*.so" -o -perm +111 \) ! -path "$OUTPUT_APP/Contents/MacOS/*" | while IFS= read -r item; do
  if file -b "$item" | grep -q "Mach-O"; then
    codesign --force --options runtime --timestamp --sign "$IDENTITY" "$item"
  fi
done
if [[ -d "$OUTPUT_APP/Contents/Frameworks" ]]; then
  find "$OUTPUT_APP/Contents/Frameworks" -maxdepth 1 \( -name "*.framework" -o -name "*.app" \) | while IFS= read -r bundle; do
    codesign --force --options runtime --timestamp --sign "$IDENTITY" "$bundle"
  done
fi

codesign \
  --force \
  --options runtime \
  --timestamp \
  --entitlements "$ENTITLEMENTS" \
  --sign "$IDENTITY" \
  "$OUTPUT_APP"

codesign --verify --deep --strict --verbose=2 "$OUTPUT_APP"
bash scripts/verify-bobfwtools-macos-app.sh "$OUTPUT_APP"

SIGNATURE_DETAILS="$(codesign -dv --verbose=4 "$OUTPUT_APP" 2>&1)"
printf '%s\n' "$SIGNATURE_DETAILS" | grep -F 'Authority=Developer ID Application:' >/dev/null || fail "Developer ID Application authority missing"
TEAM_ID="$(printf '%s\n' "$SIGNATURE_DETAILS" | awk -F= '/^TeamIdentifier=/ {print $2; exit}')"
[[ -n "$TEAM_ID" ]] || fail "signed app is missing TeamIdentifier"
if [[ -n "$EXPECTED_TEAM_ID" && "$TEAM_ID" != "$EXPECTED_TEAM_ID" ]]; then
  fail "Developer ID TeamIdentifier does not match the expected Apple team"
fi

echo "Developer ID signing: PASS"
echo "team_id=$TEAM_ID"
echo "output=$OUTPUT_APP"
