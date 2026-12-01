# BobFWTools Diagnostics — App Review readiness

## Review scope
This target is a standalone macOS utility for enumerating USB registry observations and computing SHA-256 of a user-selected local regular file. It does not modify attached devices, execute external commands, download executable code, or include the professional servicing engine. Do not advertise the professional edition's features in this listing.

## Release gates
- Prior isolated qualification: https://github.com/Bboy9090/Bobbys-Workshop-/actions/runs/46630989242 (passed on 394f5ce1aa1cc25294cce6a1cbcc562df2ff0687).
- Signed entitlement allowlist added at 82e56b87fd42d7bb9cbad45b399d1d848778da26; rerun required.
- Physically launch the sandboxed application, observe USB insertion/removal with refresh, inspect empty inventory and failure states, select a local file, compare digest against independent shasum, and exercise cancel/denied-access cases. Record OS and architecture.
- Verify actual App Store Connect bundle ID, latest submitted version/build, listing, screenshots, privacy disclosures and export-compliance answers. The source version 5.0.1 (501) is provisional.
- Provide a matching App Store distribution profile, Apple Distribution signing identity and Mac Installer Distribution identity on an authorized Mac. Verify signed code, profile/team/bundle match, entitlements and exact package contents; repeat symbol audit on the final artifact. Record SHA-256 and source commit.
- Review privacy policy URL and data disclosures against actual code and any added dependencies. No network collection is implemented in the inspected diagnostic source. Do not claim a privacy policy exists without checking.
- No upload or publication until mandatory gates pass and owner authorizes submission.

## Proposed reviewer notes (use only after final artifact verification)
This build replaces the prior Store implementation with a standalone sandboxed diagnostics utility. Refresh USB inventory displays observed USB product names and vendor/product identifiers. Choose file calculates SHA-256 locally. A USB device is optional for the file checksum workflow. The app does not modify device firmware, facilitate jailbreaking, execute external commands or contain dormant professional servicing functionality. The previously reported private symbol is screened in the final binary; attach verified evidence before making that claim to review.

## References
https://developer.apple.com/app-store/review/guidelines/
https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac/
https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile
https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution

## Checkpoint
Draft PR #356, isolated remediation branch. No merge, upload or distribution signing performed. Professional Rust and Windows packaging defects remain separate blockers. Central coordination record not verified in this session.
