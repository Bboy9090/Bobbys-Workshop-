#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
echo 'Stage 2 read-only local verification (no device writes)'
git diff --check
npm run typecheck
npm test
cargo test --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile registry_integration_tests
cargo test --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile fault_injection::tests
cargo test --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile read_only_extractor::tests
cargo test --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile samsung_pit_simulation::tests
cargo check --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile
echo 'Local checks passed; hardware and distribution remain separately unverified.'
