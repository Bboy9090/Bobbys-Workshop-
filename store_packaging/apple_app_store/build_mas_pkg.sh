#!/usr/bin/env bash
# build_mas_pkg.sh — LEGACY manual packager for the preserved nested Swift store bundle.
# This script does not import an Apple installer signing identity and its output is NOT App Store submission evidence.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
STORE_APP="${ROOT_DIR}/bobbys-workshop/dist/Store-Submission/BobFWTools.app"
OUT_PKG="${ROOT_DIR}/bobbys-workshop/dist/Store-Submission/BobFWTools-MacAppStore-5.0.0.pkg"

if [ ! -d "${STORE_APP}" ]; then
    echo "Error: Store bundle not found at ${STORE_APP}. Run bobbys-workshop/build_app.sh first." >&2
    exit 1
fi

xattr -cr "${STORE_APP}" 2>/dev/null || true
productbuild --component "${STORE_APP}" /Applications "${OUT_PKG}"
echo "[LEGACY/UNSIGNED] Manual package created: ${OUT_PKG}"
echo "This is not signed Mac App Store package evidence. Use .github/workflows/bobfwtools-mac-app-store-package.yml for the credentialed qualification lane."
