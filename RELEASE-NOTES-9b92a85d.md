BobFWTools 0.1.0 foundation release candidate.

Source revision:
9b92a85d25059bf44d49426412d98444b3e2f780

Verified release evidence:
- Exact-source universal macOS build (x86_64 + arm64)
- Developer ID Application signature, team 86NUJ8M3B8
- Hardened runtime + secure timestamp
- Apple app notarization Accepted and stapled
- Gatekeeper accepted notarized app
- Source SHA embedded in signed executable
- Signed DMG integrity/read-only mount/copy checks passed
- Apple DMG notarization Accepted and stapled
- Gatekeeper accepted notarized DMG
- v1 and v2 release provenance receipts generated
- Public artifact excludes qualified destructive-writer markers

This is intentionally a draft prerelease. The v2 receipt remains releaseQualified=false, hardwareQualified=false, executionAuthorized=false. Windows Authenticode/SmartScreen, physical Linux host installation, Windows/Linux ARM64, and physical target firmware/write qualification remain separate gates.
