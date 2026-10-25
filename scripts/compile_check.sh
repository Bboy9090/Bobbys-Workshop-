#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
PORT_TEST=3002
SERVER_PID=''
cleanup() { if [[ -n "$SERVER_PID" ]]; then kill "$SERVER_PID" 2>/dev/null || true; wait "$SERVER_PID" 2>/dev/null || true; fi; }
trap cleanup EXIT INT TERM
npm run typecheck
if [[ ! -f src-tauri/resources/server/index.js ]]; then echo 'PACKAGED_SERVER_MISSING' >&2; exit 1; fi
if ! node -e 'const n=require("net");const s=n.createServer();s.once("error",()=>process.exit(1));s.listen(3002,"127.0.0.1",()=>s.close(()=>process.exit(0)))'; then echo 'PORT_3002_OCCUPIED: refuse to test against an unidentified server' >&2; exit 1; fi
PORT="$PORT_TEST" node src-tauri/resources/server/index.js > /tmp/bobfw-packaged-server-matrix.log 2>&1 &
SERVER_PID=$!
ready=0
for i in {1..30}; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then break; fi
  if curl --fail --silent --max-time 1 "http://127.0.0.1:$PORT_TEST/api/v1/health" | node -e 'let x="";process.stdin.on("data",c=>x+=c).on("end",()=>{try{const o=JSON.parse(x);process.exit(o.ok===true&&o.meta?.apiVersion==="v1"?0:1)}catch{process.exit(1)}})' ; then ready=1; break; fi
  sleep 1
done
if [[ "$ready" != 1 ]]; then echo 'PACKAGED_SERVER_HEALTH_FAILED' >&2; exit 1; fi
API_BASE_URL="http://127.0.0.1:$PORT_TEST" TEST_API_URL="http://127.0.0.1:$PORT_TEST" npm run test:legacy -- --run
cargo check --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile
cargo test --manifest-path src-tauri/Cargo.toml --features diagnostic-release-profile
if [[ -f crates/phoenix-service-engine/Cargo.toml ]]; then
 cargo check --manifest-path crates/phoenix-service-engine/Cargo.toml
 cargo test --manifest-path crates/phoenix-service-engine/Cargo.toml
else
 echo 'PHOENIX_NOT_IMPLEMENTED: standalone crate absent; Phoenix qualification remains blocked'
fi
echo 'DIAGNOSTIC_MATRIX_PASS: Phoenix is a separate release gate'
