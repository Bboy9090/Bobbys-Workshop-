# BOBFWTOOLS · Bob's Fantastic World Tools
Approved 2026-10-08. Product goal: one detected device, one honest diagnosis, one guided verified result.

## Non-negotiable UI contract
- A green workflow means an executable, device-bound action, not a capability label.
- Hide non-executable actions from the ready list; reveal explanation and prerequisites in troubleshooting.
- Every button has real state, bounded retries/timeouts, errors, evidence, and backend authorization.
- Avoid repeated hardware polling, overlapping scans, and automatic deep MTP enumeration.
- Separate detection, read-only diagnosis, preparation, execution, and post-repair verification.
- Never claim hardware certification from unit tests or UI rendering alone.

## Sequenced workstreams
### P0 · Reliability and AutoPilot
1. Capture reproducible UI hang traces; add scan cancellation/timeouts and stale-result handling.
2. Implement one-shot AutoPilot: USB → ADB/Fastboot/MTP → battery/storage/build → transport stability → eligibility.
3. Replace duplicate scan buttons with a single summary and actionable next steps.
4. Run Mac physical-device certification with Moto G 2026 plus disconnect/reconnect soak tests.
5. Finish ADB Deep Connection Doctor authorization guidance.

### P1 · Firmware and data safety
6. Firmware Matchmaker: trusted signed package discovery, model/SKU/build/region/partition/rollback comparisons, no inferred matches.
7. SafeFlash Guardian: device identity recheck, signed firmware, verified backup, logged steps, user confirmation per destructive stage; fail closed.
8. Encrypted private Backup Vault: destination permission and capacity, encryption, manifest, hashes, restore to isolated location and verified ownership.
9. Samsung Download, Motorola/Pixel Fastboot, Qualcomm EDL, MediaTek VCOM/BROM adapters; only OEM-authorized service paths.
10. OTA Update Repair and Bootloop Recovery Lab: grounded diagnostics before approved recovery.

### P2 · Service and quality
11. Carrier & Network Repair Doctor: SIM/eSIM, APN, IMS/VoLTE, mobile data; legitimate carrier profile repair.
12. Battery & Charging Clinic; Storage & Partition Health.
13. Phone-to-Phone Migration with user-selected content and integrity check.
14. Repair History & Customer Tickets with scoped customer records.
15. Post-Repair Quality Certification: known available checks and honest not-tested results.
16. Repair Brain with cited guidance and recommendation provenance; AI cannot authorize writes.
17. Workflow Composer with dry-run and per-stage gates; no unattended unsafe writes.
18. Device Laboratory: matrix of physical models/OS builds/transport modes, pass/fail evidence.

## Bob's Spin Roulette Reset
Fixed three-stage planning visual: T-Mobile → Verizon → T-Mobile.
This is a diagnostic/compatibility sequence, not an FRP workaround. Never execute cross-carrier writes solely from names or assumed compatibility. Each OEM-supported write separately requires matching firmware, authorization, backup and user approval.

## Current observed baseline
- Moto G 2026 ADB authorized on macOS with ADB_LIBUSB=1.
- Universal macOS application has built and launched in a prior pass.
- User experienced a GUI freeze; root cause and live regression certification unresolved.
- Interface combines diagnostic actions and includes USB/ADB guidance and three-stage planning.
- Firmware matching engine, signed flashing qualification, encrypted vault and cross-vendor certification remain incomplete.

## Branding
BOBFWTOOLS — BOB'S FANTASTIC WORLD TOOLS.
Bronx character, crisp high-contrast design, electric violet/cyan/copper, accessible focus, reduced motion, honest actionable states.
