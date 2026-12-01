# Bobby's Workshop — Portfolio Brand, Release & Quality Matrix

Updated: 2026-12-01

This file is the portfolio-level source of truth for repository lineage, public product identity, verified release evidence, and next quality gates.

## Portfolio operating standard

**Scope:** every original repository owned by `Bboy9090`, plus local-only projects once the authorized development machine is reachable.

**Excluded from product-elevation scope:** upstream forks and archived empty stubs unless the owner explicitly reactivates them.

**Release truth:** planned, implemented, unit-tested, integration-tested, packaged, signed, physically proven, store-submitted, and store-approved are different states. No project may skip those distinctions.

**GUI/UX standard:** every customer-facing product gets a lane-specific design system, accessible interaction model, real loading/error/empty states, device-appropriate navigation, polished motion where useful, and screenshots generated from real qualified runtime UI.

**Engineering standard:** no production placeholders, fake data, hardcoded success, dead controls, silent fallbacks, hidden errors, or tests weakened to conceal defects. Test fixtures and simulations must remain disclosed and isolated.

**Compatibility standard:** public branding may change without casually renaming persisted IDs, bundle IDs, database keys, API routes, cache keys, update identifiers, or other compatibility-critical internals.

## Estate census

Verified GitHub owner inventory on 2026-12-01:

- **36 repositories owned by Bboy9090**
- **1 confirmed fork excluded:** `Bag-of-osx-and-ios-security--tools` → upstream `ashishb/osx-and-ios-security-awesome`
- **2 archived empty stubs excluded from active execution:** `sh1mer-build`, `sh1mmer-build`
- **33 active original repositories in portfolio scope**
- **Local-only project inventory:** BLOCKED because all connected Desktop Commander machines are currently offline; local projects are unverified, not absent.

## Tier A — Customer-facing products / flagship release lanes

| Repository | Product / role | Verified state | Next professional-quality gate |
|---|---|---|---|
| `Bobbys-Workshop-` | Bobby's Workshop / BobFWTools release home | Portfolio control plane exists; BobFWTools provisioning gate merged; Mac App Store archive/package lane active | Complete exact App Store package qualification, then App Store Connect submission evidence; preserve direct Developer ID lane separately |
| `bluephoenix-native` | ARCWYRE OS family / Phoenix Prime Kernel | Hygiene and exact-head source discipline materially repaired; runtime/storage qualification still active | Eliminate remaining genuine native runtime/storage/network failures, retain boot evidence, then qualify exact release image |
| `PhoenixCore-` | Boot It Back + Phoenix Key public surfaces; PhoenixCore internal orchestration | Public brand boundary merged; prior release/app-reality/boot-matrix evidence exists | Complete customer-surface migration, device/media validation, and physical recovery/write evidence |
| `Bootforge-usb` | Internal BootForge/libbootforge recovery-media engine | Internal-only boundary merged | Keep engine compatibility stable; expand deterministic media/device tests without public-brand duplication |
| `atlas-verify` | Bobby's Case File | Public metadata/README aligned; provenance/audit-oriented product lineage established | Finish production UI polish, source/confidence/conflict UX, report/export qualification, deployment/store packaging where applicable |
| `GhostWriter-` | Bobby's Word Bench | Public rename merged; public PWA/portal asset cleanup lane active | Finish public-surface asset migration, final icon/splash replacement, packaging, accessibility, and release evidence |
| `Sonic_codex` | Bobby's Audio Bench — AEGIS Edition | Public rename merged; PWA/mobile-store foundation exists | Finish visible legacy-name cleanup, final production assets, audio-quality/runtime qualification, and packaging |
| `Rainstorms` | Bobby's Story Bench | Public rename merged; mobile/store qualification foundation exists | Finish Story Bench production assets, generation/export UX, audio/story reliability, store screenshots and exact artifact evidence |
| `SagaArchitect` | Phoenix Creator Bench | Public rename merged | Finish live product-surface naming, production assets, creator workflow E2E, export/integration qualification |
| `Ultimate-SoulCodex` | Soul Codex | Public identity retained; privacy-release receipt/audit gates merged | Complete exact App Store Connect privacy reconciliation for next binary; continue Aurelion provenance/accessibility/mobile validation |
| `Legends-of-Kai-Jax-The-memory-Hero` | Legends of Kai-Jax: The Memory Hero | Release audit and asset-authority foundation merged; store authority now intentionally blocked on approved GLBs | Import owner-approved Kai/Jax/Kai-Jax GLBs with hashes/provenance/receipt, then rendered Android/device/store validation |
| `Bobs-Bunny-Carrot-City` | Bob's Bunny: Carrot City | Active original game repo; prior release-development lane exists | Fresh exact-head audit: gameplay completeness, original art/canon, performance, device controls, Android release artifact and store package |
| `dads-million-miles` | Dad's Million Miles | Direction gate merged; narration late-failure repair merged | Lock primary artifact/medium, qualify audio on the vertical slice, preserve private/public family boundary, then package companion app |
| `Super_Bobbys_World_of_Secret_Rooms` | Existing systems/compliance platform + isolated House of Hidden Doors bootstrap export | House of Hidden Doors explicitly split from compliance runtime; playable bootstrap lane active | Finish vertical-slice qualification, migrate entertainment bootstrap into dedicated repo when repository creation is available, keep compliance runtime separate |
| `ghostwire` | GhostWire security product | Active original security repo | Fresh ZIES audit of detection/remediation claims, safe malware-analysis boundaries, E2E scanning evidence, GUI quality and packaging |
| `REFORGE-OS` | Reforge OS / system product | Active original repo | Determine product overlap vs ARCWYRE, preserve unique value, then audit build/boot/runtime evidence and public positioning |
| `CloudSpaceGuard` | Cloud/security utility | Active original repo | Fresh functionality/security/UX audit, eliminate no-ops, add reproducible tests and packaging |
| `omnidriver` | Driver/device utility | Active original repo | Fresh platform-capability audit, real driver/device integration checks, signed packaging and failure-safe UX |
| `patient-bag-inventor` | Patient Bag Inventor | Active original repo | Fresh product/UX/data-integrity audit; establish deployment, privacy, persistence and packaging evidence |
| `universal-cart-brows` | Universal Cart Brows | Active original repo | Fresh product-definition and E2E audit; prove actual integrations before monetization/release work |
| `VelocitySystems` | Velocity Systems | Active original repo | Fresh architecture/product-definition audit; identify real customer lane, functionality gaps, GUI and release target |
| `alazais-palace` | Original private product/project | Active original repo | Fresh product/canon/runtime audit before any changes |
| `BXTrapmetricsFlipEngine` | Flip/metrics engine | Active original repo | Fresh business-logic/data-integrity audit; prove calculations, inputs, persistence and UI outputs |
| `scode` | Original private TypeScript project | Active original repo | Identify authoritative product role and lineage; audit before modification |
| `studio-sync` | Studio synchronization/internal tool | Active original repo | Audit synchronization truth, conflict handling, persistence, authorization and failure recovery |
| `Puttogether` | Original web project | Active but low recent activity | Determine whether product is active, prototype, or archive candidate before investing release work |
| `nextwave-app-redesigns` | Design/redesign working repo | Active original support repo | Treat as design-source/support repo, not proof that production apps contain those designs; reconcile approved assets into canonical products |
| `soul-codex-privacy` | Soul Codex privacy/support surface | Active original support site | Keep policy text and deployed app behavior synchronized; qualify public URL and release references |
| `Bboy9090` | GitHub profile/portfolio metadata repo | Active original repo | Keep portfolio presentation accurate; never use profile claims as release evidence |

## Tier B — Security portfolio / lab repos

These repos are original portfolio assets but are not substitutes for the production GhostWire product.

| Repository | Role | Next gate |
|---|---|---|
| `ghostwire-detection-lab` | Detection engineering lab | Reproducible benign test corpus, documented detections, false-positive analysis, CI evidence |
| `ghostwire-dfir-toolkit` | DFIR toolkit | Safe evidence handling, deterministic parsers, chain-of-custody friendly output, sample-case tests |
| `ghostwire-network-defense-lab` | Network-defense lab | Isolated lab traffic, documented detections, safe PCAP/test fixtures, reproducible analysis |

Lab repos may use disclosed synthetic fixtures. They must never be cited as proof that the production GhostWire application has the same capability unless the integration is actually implemented and tested.

## Tier C — Internal / support / estate-management repos

| Repository | Role | Rule |
|---|---|---|
| `nextwave-app-redesigns` | UI/UX design exploration | Approved concepts must be reconciled into canonical product repos before being called implemented |
| `studio-sync` | Sync/integration support | Internal status is not deployment proof |
| `soul-codex-privacy` | Public policy/support surface | Must match current production behavior and store disclosures |
| `Bboy9090` | Profile/readme surface | Portfolio claims must cite actual project/release evidence |

## Excluded / inactive lineage

| Repository | Reason |
|---|---|
| `Bag-of-osx-and-ios-security--tools` | Confirmed fork of `ashishb/osx-and-ios-security-awesome`; not an original Bobby's Workshop product |
| `sh1mer-build` | Archived empty stub |
| `sh1mmer-build` | Archived empty stub |

## Local-only project lane

Current state: **BLOCKED — inventory unavailable because every registered Desktop Commander device is offline.**

When the authorized Mac reconnects:

1. Inventory likely development roots without modifying files.
2. Detect Git and non-Git project directories.
3. Record project name, path, stack, last modification, Git remote if any, dirty state, build manifests, and release artifacts.
4. Read each project's `AGENTS.md`, `INTEGRITY_POLICY.md`, and project-specific instructions before edits when present.
5. Compare local projects against this GitHub census to identify:
   - local-only originals,
   - duplicate clones,
   - abandoned experiments,
   - unpublished release candidates,
   - projects already represented by canonical repos.
6. Promote only intentional originals into repositories; do not publish private material automatically.

## Definition of top-tier completion

A customer-facing product is not complete until the relevant items below are proven for its lane:

1. **Product truth**
   - No fake data/no-op buttons/hardcoded success in production.
   - Every visible feature works or is explicitly unavailable/experimental.
   - Errors are actionable and do not silently fall back to misleading behavior.

2. **GUI / interaction**
   - Product-specific visual identity; no forced one-theme-fits-all portfolio skin.
   - Keyboard/touch/mouse/controller behavior as appropriate.
   - Safe areas, responsive layouts, accessibility semantics, focus states, reduced-motion handling.
   - Real loading, empty, offline, permission-denied and failure states.
   - Motion/animation supports comprehension rather than blocking work.

3. **Architecture / data**
   - Frontend/backend contracts tested end-to-end.
   - Persistent data has versioning/migration/recovery strategy.
   - Calculations and transformations independently checked.
   - External provider results carry provenance/freshness/confidence where applicable.

4. **Security / privacy**
   - No committed secrets.
   - Least privilege and explicit permission boundaries.
   - Audit/evidence paths cannot report success when work failed.
   - Privacy policy/store disclosures match actual behavior.

5. **Build / CI**
   - Clean checkout can reproduce dependencies and build.
   - Relevant unit/integration/E2E tests run in CI.
   - Negative cases and failure modes are tested.
   - Generated artifacts are not mistaken for source.

6. **Platform qualification**
   - Exact release artifact hashes recorded.
   - Signed/notarized/package validation as appropriate.
   - Physical-device or emulator evidence where the feature depends on real hardware.
   - Cross-platform claims proven separately for each platform.

7. **Store compliance**
   - Bundle/package IDs and version/build numbers are correct.
   - Icons/splashes/screenshots are generated from approved production assets.
   - Privacy/data-safety/age/content declarations match shipped behavior.
   - Reviewer access and paywall/subscription review paths are functional where applicable.
   - Submission and approval are recorded separately from source readiness.

8. **Release evidence**
   - Exact source SHA.
   - Exact artifact SHA-256.
   - Qualification receipt/log references.
   - Known limitations and remaining blockers.
   - No “ready” claim from concept art, documentation, or a previous binary.

## Current portfolio-wide priority order

**P0 — Release-integrity and active products**
1. BobFWTools Mac App Store archive/package/submission evidence.
2. ARCWYRE remaining genuine runtime/storage/network qualification.
3. Kai-Jax approved core character assets + rendered-device/store qualification.
4. House of Hidden Doors playable vertical slice + dedicated entertainment lineage.
5. Soul Codex next-binary privacy/Aurelion qualification.
6. Word Bench / Audio Bench / Story Bench / Creator Bench / Case File production asset and public-surface migration.

**P1 — Existing apps and utilities**
7. Bob's Bunny fresh release audit.
8. GhostWire production ZIES/security/GUI audit.
9. Boot It Back / Phoenix Key physical recovery/media evidence.
10. Dad's Million Miles medium/audio/release vertical slice.
11. Reforge OS vs ARCWYRE product-boundary audit.
12. CloudSpaceGuard, OmniDriver, Patient Bag Inventor fresh release audits.

**P2 — Product-definition and portfolio-support work**
13. Universal Cart Brows, VelocitySystems, BXTrapmetricsFlipEngine, alazais-palace, scode.
14. GhostWire lab repos as reproducible portfolio evidence.
15. Studio Sync / Nextwave redesign support repos.
16. Profile/privacy/support sites.

**P3 — Local-only estate**
17. Reconnect authorized Mac and perform non-destructive local project census.
18. Promote intentional local originals into governed repos only after lineage review.

## Governance notes

- `AGENTS.md` exists in Bobby's Workshop and defines the central coordination model.
- No `INTEGRITY_POLICY.md` was present at the Bobby's Workshop root on this verified branch as of this update; absence is recorded rather than silently assumed.
- `.github/copilot-instructions.md` was read before this matrix update and remains the repository's truth/production directive.
- Policy files are instructions, not evidence that the software complies with them.
