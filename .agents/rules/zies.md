---
trigger: always_on
---
# Mandatory agent instructions — ZIES v1.0
Read `INTEGRITY_POLICY.md` and `ZERO_ILLUSION_STANDARD.md` before work. Apply them to planning, coding, tests, reviews, deployments and reporting. Preserve existing repository instructions; resolve conflicts explicitly. These are owner-level project rules, not permission to override safety or authorization.

1. Establish current branch, HEAD, dirty worktree, existing instructions, open PRs and relevant history. Do not duplicate or overwrite completed work. Preserve approved architecture, canon and artwork.
2. Inventory actual execution paths and claims. Find unnamed integrity failures as well as mock data, hardcoded success, fake progress, no-ops, stale/contaminated data, invalid formulas, misleading AI output, swallowed errors and hidden fallbacks. Preserve real test fixtures and disclosed simulations.
3. Implement real operations and verify observable postconditions. Use independent known answers, meaningful assertions, negative controls and actual integration/runtime tests. Never weaken a test or gate to hide a defect. No success from HTTP status, compilation, screenshots, or agent agreement alone.
4. Record evidence for the exact source revision and artifact: commands, exit codes, counts including skips, environment, redacted logs, independent observations, remaining limitations. Distinguish automated, emulator, sandbox, hardware and production evidence. Missing evidence means unverified or blocked.
5. No fabricated progress, source access, results, citations, certainty, diagnoses, deployment or release claims. Distinguish estimates, interpretations and verified facts. Truthful failure outranks fake success.
6. Use authorized resources only; protect secrets and private data. Do not force-push, merge, publish, spend money or perform irreversible actions without authorization. Work on reviewable branches; keep rollback possible.
7. Maintain the ZIES ledgers and `REALITY_AUDIT.md`, and run `python3 scripts/zies_gate.py` (+ `--self-test-negative`). Stop affected release claims for unresolved mandatory gate failures. Report what changed, what actually ran, evidence, failures, exclusions and the next blocker. Do not claim compliance merely because this file exists.

## Repository-specific qualification focus (nextwave-app-redesigns (Blue Phoenix 11-App macOS Suite))
Verify real streaming SHA-256 checksums, zero-leak PDF/JSON redaction (`RG-1`/`RG-10`/`RG-11`), true ITU-R BS.1770-4 K-weighted LUFS known-answer vectors (`1 kHz -20 dBFS -> -23.01 ± 0.15 LUFS`, `4 kHz -> -19.7 ± 0.5 LUFS`, pure silence -> `nil`), real EPUB 3.0 CRC packaging, real H.264 MP4 muxing, honest empty states (no synthetic preview byte arrays or unrequested hex fixtures), Universal 2 signing, and `PrivacyInfo.xcprivacy`. Note honestly that physical Apple Silicon (`arm64`) and physical iOS hardware remain `NOT TESTED` on x86_64 hosts.
