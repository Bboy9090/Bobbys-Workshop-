# App Review rejection remediation — hold, not release approval

Archive: archive/pre-bobfwtools-cleanup-20261130 at de313242013c774362b1c820296b2b06a89098af. Preserve both Swift source trees, artwork, Rust engines and React UI. The installed Mac reference remains unidentified.

The Store workflow previously compiled the standard Tauri binary. The native Swift script copied the professional app with its helpers before compiling STORE_EDITION. Neither process proves removal of rejected functionality. Both Store packaging routes and the submission workflow are blocked by this candidate; no Store artifact produced. The native owner packaging script no longer terminates or replaces the installed application.

Run on macOS against the exact rejected artifact (not a replacement build):
`python3 scripts/audit-macos-rejected-symbol.py /path/to/BobFWTools.app > rejected-symbol-inventory.json`
Inspect all architectures and dependent code. This narrow audit reports the named symbol and inspection errors, not complete API compliance. Fix the actual dependency using supported APIs; do not strip, rename, obfuscate or suppress the symbol. Preserve the exact rejected package SHA256 and source provenance. No review approval inferred.

Next: identify preferred installed app via Info.plist, executable hash and screenshot; determine SwiftUI versus Tauri. Native SwiftUI cannot compile directly as a Windows executable: faithfully port the original views using a supported Windows UI stack, reuse shared diagnostic contracts, and compare against captured reference screens. Do not redesign or add hidden functionality. Store edition must have a separately built diagnostics-only dependency graph, no rejected commands/helpers, no unlock path or remote activation. Review all UI and binaries, sign and verify the exact candidate, disclose all functionality in Review Notes, obtain explicit upload authorization.

Legacy Next Wave Python package publication is retired from this candidate; original workflow remains recoverable in archive. Existing releases and local installations unchanged. No live hardware tests, no new installer, no Apple upload. Guidelines: https://developer.apple.com/app-store/review/guidelines/
