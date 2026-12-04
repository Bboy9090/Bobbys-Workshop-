# Agent handoff — BobFWTools #357 merge with main-tool-kit + Mac/Tauri parity (2026-12-04)

- Project and deliverable: BobFWTools — #357 (isolated Store diagnostics qualification) brought up to date with `main-tool-kit`; feature-parity map from source.
- Repository / document identifier: Bboy9090/Bobbys-Workshop-
- Branch and exact source commit: local `fix/bobfwtools-isolated-store-qualification` @ `0fe8981abd42030b66d3f88c6ae7fb6cd1517a9f` (merge commit; parents `0a8a83b` = #357 head, `aea9437` = main-tool-kit). **Not pushed** (see blockers).
- Task issue and owner: PR #357; executor = Claude Code cloud session.
- Last verified milestone: source baseline only (Linux-side checks pass; no macOS build).
- Files changed: `.github/workflows/bobfwtools-swift-studio.yml` (conflict resolution only). `build_app.sh` auto-merged: #359's Universal 2 cargo/lipo helper build plus #357's removal of the `/Applications` install and the in-script Store edition.

## Conflict resolution
#359 replaced four exact-string `lipo -archs` checks with a `for BIN …; lipo -verify_arch x86_64 arm64` loop. #357 had separately rewritten the same block to report every failing gate as `::error::` and exit once at the end. The resolved block keeps #359's variable names and `"<name> architectures: …"` output. It also keeps #357's checks for missing executables, unreadable archs, missing arch, missing chipset resource and failed codesign, each as `::error::`, with one `exit "$failed"`. No gate was relaxed.

## Checks actually executed (Linux container, Node 22.23.5, Python 3, cargo)
| Check | Result |
|---|---|
| `npm test` (packaged API + 46 vitest files) | 344/344 pass |
| `npx vitest run` BobFWTools/macOS/firmware contract tests (6 files) | 116 + 20 pass |
| `node --test` BobFWTools `.mjs` node:test files (11) | 11/11 pass |
| `npx eslint .` | exit 0 |
| `cargo test --manifest-path libs/bootforgeusb/Cargo.toml` | 61 pass |
| YAML parse of all 9 `bobfwtools-*.yml` workflows; `bash -n` build_app.sh, build-candidate.sh; `py_compile` store-diagnostics + audit script | ok |
| `store-diagnostics/tests/bundle_check.py` + `bundle_negative.py` on a synthetic bundle, with a **scratchpad-only `codesign` test double** | positive passes; 5/5 negative (extra file, missing icon, symlink, wrong CFBundleVersion, tampered sealed resource) rejected; wrong entitlements rejected |
| `scan()` in `audit-macos-rejected-symbol.py` with injected `nm` runner | 1 positive + 3 negative (symbol found, nm error, no Mach-O) behave correctly; CLI correctly refuses non-macOS |

**Not executed (needs macOS):** `qualify.py` (xcrun swiftc), `build-candidate.sh`, `build_app.sh`, real codesign/lipo/nm, the `bobfwtools-diagnostics-qualification` and `bobfwtools-swift-studio` workflows. The synthetic-bundle harness proves only the validator logic. It is not a test of the product binary.

## Feature parity — native Swift `Sources/` (Mac) vs root Tauri (`src-tauri/src` + `src/` + bundled Node server)
Method: source reading and keyword/command inventory (`toolPaths[...]` in Swift, `generate_handler!` commands in Tauri). Nothing here was tested at runtime.

| Feature | Mac Swift | Tauri (Win/Linux) | Parity |
|---|---|---|---|
| USB device matrix / detection | IOKit sniffer + `bootforgeusb` | `bootforgeusb_scan`, detection_state | Both |
| ADB info / reboot modes (sys/recovery/bootloader/fastbootd/EDL) | yes (62 adb call sites) | `adb_scan`, `adb_device_info`, `adb_reboot_mode` | Both |
| APK install / package actions | deploy APK | `adb_install_apk`, `adb_list_user_packages`, `adb_package_action` | Both |
| Logcat | live stream | `adb_logcat_snapshot` (snapshot) | Partial: Tauri has no live stream |
| Screenshot / battery | battery yes, screencap minimal | `adb_screenshot`, `adb_battery_info` | Both (Tauri richer) |
| Fastboot partition flash/erase | direct `fastboot flash` | grant-gated `flash_start` + qualification chain | Both; Tauri is stricter |
| Samsung Odin/Download | **Heimdall flash executes** (`runHeimdallFlash`) | `samsung_download_probe` / `execute_pit_dry_run` (`print-pit --no-reboot` only), service bundle planning | **Mac only** for flashing |
| Samsung modem AT / DEVCONINFO, security-bit, CSC fallback, combination builds | yes (ServicingEngine) | CSC compat (`samsung_firmware_compatibility`); no AT modem, no combination resolver | **Mac only** (AT/combination) |
| samloader / payload_dumper firmware fetch | yes | not found | Mac only |
| Firmware library / manifest / chipset catalog | Firmware & Inventory Ledger | `firmware_library_scan`, `firmware_manifest_*`, `firmware_chipset_*` | Both |
| MTK / Qualcomm EDL | detect + reboot-to-EDL, guidance | EDL programmer vault/qualification, firehose write *plan*, calibration backup/restore preflight | Tauri deeper (planning); neither shows a qualified write path from this read |
| Unisoc / SPD | profile/hint text only | none | Mac only (detection only) |
| Apple iDevice (idevice_id/info/pair/diagnostics/crashreport, irecovery, idevicerestore, cfgutil, DFU countdown) | **yes** | Node server has `routes/v1/ios*` (libimobiledevice, DFU), but **no frontend/Tauri command uses it** | **Mac only** in the shipped UI |
| MTP file transfer | status pill only | `mtp_*` (list/download/upload) | **Tauri only** |
| Windows driver binding (WinUSB/INF stage, rollback) | n/a | `driver_binding_*` (11 commands) | Tauri only (platform-specific, expected) |
| Workflow jobs / audit log | SQLite telemetry ledger, audit jobs | `workflow_job_*`, `audit_recent` (JSONL) | Both (different stores) |
| Receipts export | JSON receipt + **PDF intake** + encrypted sealed logs | recovery receipts, readiness certificates, qualification audit bundles | Both; PDF + encrypted logs Mac only |
| Owner Pro licence tokens | `generateSignedToken`/`verifyToken` | trial / flash grants (different model) | Divergent |
| VM bridge, notes, custom shell, USB cable doctor, diagnose phone | VM bridge/notes/custom shell | `usb_cable_doctor`, `diagnose_phone`, `workstation_*` | Divergent |

Biggest gaps for Windows/Linux users: Heimdall flashing, the Apple iDevice suite (the backend exists but isn't wired to the UI), Samsung AT modem tools, and live logcat. Gaps on the Mac side: MTP transfer and the EDL/calibration planning chain.

## Screenshot triage (installed Mac app, relayed by the coordinating session)
The installed app was built from **older source than `main-tool-kit`**. "Rival Software Workflows Directory" and the "every button executes real hardware/network commands" banner appear only in history (`3d1c53f`); neither is in the current `Sources/` that `build_app.sh` compiles. Rebuilding from current source removes them. Whether the owner's newer local changes (iCloud copy) bring them back is unverified.

| # | Item | Current `Sources/` | Action here |
|---|---|---|---|
| 1 | Third-party names / jailbreak framing | Section gone. Still present: "3uTools Engine"/"3uTools-Grade"/"3uTools Killer" labels (`MainViews.swift` ~2516–2699) and `referenceOemTools` "Chimera / UnlockTool / Pandora" (`ServicingEngine.swift` ~1233–1266). palera1n/checkra1n paths remain in `backend/modules/pandora/routes.py` and `src-tauri/bundle/resources/server/` | **Open, owner decision**: renaming changes the owner's UX copy |
| 2 | Debloat without consent; "0 removed" shown as OK | Present (`uninstallSelected`) | **Fixed**: confirmation dialog listing exact package IDs before `pm uninstall`. Result is now success / partial (warning) / 0 removed (error). Job `verified` only when all selected were removed. **Not compiled** (no macOS) |
| 3 | One-click state-changing flows | "1-Click"/"4-Click" labels at `MainViews.swift` ~932–956, 1721, 1919 | Open: each flow needs a dry-run/confirm audit |
| 4 | MATCH line / "Active" engines / blank Speeds | MATCH uses a `chipFamilyHint` fallback "ARM64 System-on-Chip" (`ServicingEngine.swift` ~4722). "Active" means the tool is installed, not that a device is attached (`MainViews.swift` 569). `Speeds:` joins an empty array (~1064) | Open: label as "inferred" / "Installed"; show "none observed" |
| 5 | "PRO UNLOCKED" / ~/Downloads | `STORE_EDITION` guards present. "PRO UNLOCKED" exists only in the `bobbys-workshop/Sources` copy. Many `~/Downloads/...` paths | Open: confirm the Store build uses `STORE_EDITION`; Downloads needs a user-selected or bookmarked folder under sandbox |
| 6 | Truncation / jargon ("VesselSanctum") | Present (`MainViews.swift` 940; `ServicingEngine.swift` 5596+) | Open: UX copy, owner decision |

Note: the repo has two divergent Swift trees, `Sources/` (built by root `build_app.sh`) and `bobbys-workshop/Sources/`. Find out which one produced the installed app before fixing copy.

## Remaining blockers and uncertainty
1. Push of `0fe8981` not done: the instruction to update #357 reached this session as an automated notice, not as a direct owner message. A normal (non-force) push is a fast-forward of the #357 branch and needs only the owner's go-ahead.
2. macOS-only build and qualification steps are blocked: the owner's Mac is offline. They can run on GitHub-hosted `macos-latest` once the push triggers PR CI (public repo).
3. Parity is from source only. Runtime behaviour is unverified.

## Next executable action
`git push origin fix/bobfwtools-isolated-store-qualification` (fast-forward), then watch the `BobFWTools Isolated Diagnostics Qualification` and `bobfwtools-swift-studio` runs on #357.

## Rollback
Locally: `git reset --hard 0a8a83b`. After a push: `git revert -m 1 0fe8981` (no force-push).
