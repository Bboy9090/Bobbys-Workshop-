#!/usr/bin/env bash
# Local qualification only. Does not sign, notarize, publish, or create mock resources.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then echo 'macOS required' >&2; exit 2; fi
if [[ ! -f src-tauri/tauri.readonly.conf.json ]]; then echo 'Missing read-only Tauri config' >&2; exit 2; fi
if [[ ! -d src-tauri/resources ]]; then echo 'Missing native resource directory' >&2; exit 2; fi
if [[ ! -f src-tauri/Cargo.toml ]]; then echo 'Missing Rust manifest' >&2; exit 2; fi
if grep -Eq 'device-write-operations|qualified-flash|legacy-backends' src-tauri/tauri.readonly.conf.json; then
  echo 'Review read-only configuration: prohibited feature name detected' >&2; exit 2
fi
npm run typecheck
npm test
cargo test --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile
npm run tauri:build:macos:ci
APP='src-tauri/target/universal-apple-darwin/release/bundle/macos/BobFWTools.app'
if [[ ! -d "$APP" ]]; then echo 'Expected application bundle missing' >&2; exit 2; fi
printf 'LOCAL_BUILD_VERIFIED: %s\n' "$APP"
printf 'NOT_SIGNED_OR_NOTARIZED_BY_THIS_SCRIPT\nRELEASE_HOLD_ACTIVE\n'
