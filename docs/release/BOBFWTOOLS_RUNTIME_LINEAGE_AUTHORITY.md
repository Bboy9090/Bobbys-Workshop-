# BobFWTools Runtime Lineage Authority

## Purpose

This document separates the actively qualified BobFWTools product lanes from preserved legacy/reference material. It is a source-lineage contract, not release or store-acceptance evidence.

## Active product authority

### Cross-platform Tauri desktop

The root workspace is authoritative for the active cross-platform desktop product:

- `package.json`
- `src/`
- `src-tauri/`
- `libs/bootforgeusb/`
- `scripts/`

Windows and Linux packaging workflows build this root Tauri workspace. The credentialed Mac App Store package workflow also builds the root Tauri application at:

`src-tauri/target/universal-apple-darwin/release/bundle/macos/BobFWTools.app`

That workflow remains the only repository lane that imports real Mac App Store signing material, embeds the provisioning profile, signs the application and installer package, verifies signatures, and emits source/package-bound receipts. A green preflight or locally built package does not prove App Store Connect upload, Apple review approval, or publication.

### Native macOS Swift studio

The root native Swift sources and root build script are authoritative for the qualified native macOS owner/store-submission ZIP lane:

- `Sources/`
- `Resources/`
- `build_app.sh`
- `dist/Owner-Private-Only/`
- `dist/Store-Submission/`

The Native Swift Studio workflow qualifies this lane. It is separate from the Tauri Mac App Store package lane.

## Preserved divergent lineage

The nested `bobbys-workshop/` tree is not byte-identical to the root implementation. It is preserved as divergent legacy/reference lineage until its UI, features, device behavior, and artwork are compared against the authoritative Mac experience.

Do not delete, overwrite, or silently promote the nested implementation. Any future archival decision must identify which unique behavior or artwork would be lost and preserve it first.

## Legacy manual Mac App Store packaging

`store_packaging/apple_app_store/build_mas_pkg.sh` targets the nested Swift store bundle and does not import or require an Apple installer signing identity. Its output is therefore a legacy/manual unsigned package artifact, not evidence of an App Store-submittable signed package.

The credentialed GitHub Actions workflow `.github/workflows/bobfwtools-mac-app-store-package.yml` is the authoritative signed-package qualification lane.

## Truth boundaries

- Package existence is not signing evidence.
- Signing evidence is not App Store Connect upload evidence.
- Upload evidence is not Apple review approval.
- Apple review approval is not proof of device servicing behavior on physical hardware.
- Windows/Linux installer construction is not parity evidence with the preferred Mac UX until the same workflows and user-visible functions are compared directly.
