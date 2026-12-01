#!/bin/bash
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || { echo "macOS required" >&2; exit 1; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:?Specify a NEW output directory}"
[[ ! -e "$OUT" && ! -L "$OUT" ]] || { echo "Output exists" >&2; exit 1; }
mkdir "$OUT"
OUT="$(cd "$OUT" && pwd)"
APP="$OUT/BobFWTools.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$ROOT/store-diagnostics/Info.plist" "$APP/Contents/Info.plist"
cp "$ROOT/store_packaging/macos/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
for arch in arm64 x86_64; do
  xcrun swiftc -O -parse-as-library -target "$arch-apple-macos12.0" \
    "$ROOT/store-diagnostics/Sources/DiagnosticsApp.swift" -o "$OUT/BobFWTools-$arch"
done
lipo -create "$OUT/BobFWTools-arm64" "$OUT/BobFWTools-x86_64" -output "$APP/Contents/MacOS/BobFWTools"
python3 "$ROOT/scripts/audit-macos-rejected-symbol.py" "$APP" > "$OUT/symbol-inventory.json"
codesign --force --sign - --entitlements "$ROOT/store-diagnostics/entitlements.plist" "$APP"
codesign --verify --deep --strict "$APP"
lipo "$APP/Contents/MacOS/BobFWTools" -verify_arch arm64 x86_64
lipo -archs "$APP/Contents/MacOS/BobFWTools"
shasum -a 256 "$APP/Contents/MacOS/BobFWTools"
echo "Local ad-hoc diagnostics candidate only; not signed for distribution or approved."
