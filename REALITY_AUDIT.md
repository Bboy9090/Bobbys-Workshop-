# REALITY AUDIT — `Bobbys-Workshop-`

**Audited:** 2026-11-27 03:11 UTC
**Governing Standard:** Zero Illusion Engineering Standard (ZIES v1.0 — see `ZERO_ILLUSION_STANDARD.md`)
**Desktop Artifact:** `dist_windows/BobbysWorkshop.exe`
**Overall Desktop Evidence Classification:** `REAL — AUTOMATED TESTED`
**UI / Runtime Source:** Real compiled React/Vite frontend (dist/) + live Win32 PnP/USB & Disk APIs

## Verified Real Capabilities
- **[REAL]** Compiled production React/Vite UI bundled inside .exe
- **[REAL]** Live Win32_PnPEntity USB VID/PID & Win32_DiskDrive enumeration with failure transparency
- **[REAL]** Live GUI window launch verified on Windows

## Unresolved Blockers, Limitations & Unverified Scope
- **[LIMITATION / PARTIAL / UNVERIFIED]** Physical mobile device flashing (ADB/Fastboot/EDL/DFU/MTK) requires authorized physical test hardware and native vendor drivers — UNVERIFIED on physical phones from this host
- **[LIMITATION / PARTIAL / UNVERIFIED]** Full Express/FastAPI/Tauri Rust native backend not compiled here (Rust/MSVC toolchain not installed on this host)


## Update 2026-12-22 — offline licence cache (branch `fix/licence-per-install-signing-key`, commit `b275266c8b97d698850494c799d6bc2acac4cadd`)
- **[FIXED — host-tested]** The offline licence cache no longer uses a signing key compiled into the binary. Each install generates its own random key in the app data folder.
- **[LIMITATION]** The key sits beside the cache on the same machine, so this blocks forgery by copying a cache file. It does not stop a user who can read the app data folder. Real enforcement needs server-side verification.
- **[UNVERIFIED]** Activation against the live licensing endpoint and cache behaviour on a physical machine.
- **[LIMITATION]** The old key remains in public git history and must be treated as compromised.
