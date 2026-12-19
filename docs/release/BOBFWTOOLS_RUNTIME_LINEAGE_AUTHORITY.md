# BobFWTools Runtime Lineage Authority

## Purpose

This document separates the actively qualified BobFWTools product lanes from preserved legacy/reference material. It is a source-lineage contract, not release or store-acceptance evidence.

## Direct distribution decision — 2026-12-19

BobFWTools is intended for independent direct-to-consumer distribution under Bobby’s Workshop of Apps and Games. Mac App Store and Microsoft Store submission and review are no longer release prerequisites for this product. Historical store workflows, artifacts and divergent implementations remain preserved; they do not authorize promotion or publication.

The planned commercial desktop installer lineage is the root Tauri application. The separate Swift studio remains a native owner/qualification lane until reviewed parity and an explicit promotion decision exist. A Swift build or historical store build is not proof of the direct Tauri installer.

Direct macOS release qualification remains source-bound Developer ID signing, notarization, stapling, Gatekeeper and testing of the exact distributed installer. Windows requires exact-installer signature and runtime evidence. Legitimate repair safety, customer authorization, qualified hardware gates and licensing authority remain independent of store policy. No release is qualified by this decision alone.

## Active product authority

### Cross-platform Tauri desktop

The root workspace is authoritative for the active cross-platform desktop product:

- `package.json`
- `src/`
- `src-tauri/`
- `libs/bootforgeusb/`
- `scripts/`

Windows and Linux packaging workflows build this root Tauri workspace. The historical credentialed Mac App Store package workflow also builds the root Tauri application at:

`src-tauri/target/universal-apple-darwin/release/bundle/macos/BobFWTools.app`

That historical workflow is the lineage that imports Mac App Store signing material, embeds the provisioning profile, signs the application and installer package, verifies signatures, and emits source/package-bound receipts. A green preflight or locally built package does not prove App Store Connect upload, Apple review approval, or publication.

### Native macOS Swift studio

The root native Swift sources and root build script are authoritative for the separate native macOS owner ZIP and historical store-submission ZIP lane:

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

The credentialed GitHub Actions workflow `.github/workflows/bobfwtools-mac-app-store-package.yml` is the historical App Store signed-package lineage, not a direct-release requirement.

## Truth boundaries

- Package existence is not signing evidence.
- Signing evidence is not App Store Connect upload evidence.
- Upload evidence is not Apple review approval.
- Apple review approval is not proof of device servicing behavior on physical hardware.
- Windows/Linux installer construction is not parity evidence with the preferred Mac UX until the same workflows and user-visible functions are compared directly.
