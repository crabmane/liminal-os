# Unified LIMINAL OS in Rust

Owner directive, 2026-12-29: convert all current editions (desktop, 2D and 3D) to **one Rust version**. This is a migration of the same product, not a new universe or three incompatible Rust clients.

## Current baseline and target

The inspected baseline is Electron v0.50.0 (Node/SQLite harness, UI, 2D and 3D city) plus separate Godot 4.8 2D and 3D previews. The latter have differing runtime capabilities and profiles. They already share explicit versioned contracts, including the seeded city, but **not** a live database. The Electron application has the largest working feature set. Project Infinity, Enterprise and Infinite City remain requirements; do not treat their roadmap scores as migration progress.

Target: one native Rust executable, one authoritative local runtime and permission gateway, a conventional desktop UI and switchable 2D isometric, 3D immersive and lightweight/headless presentations. Reuse stable IDs, asset data/GLBs, canonical contracts and existing behavior. Do not equate a Rust wrapper around Electron or Godot with conversion. A native renderer selection must demonstrate a first real 2D/3D scene, accessible conventional controls, graphics fallbacks, licensing, build size and measured performance before adoption. No mandatory paid provider.

Keep the existing applications and their profiles fully operational until each corresponding migration gate passes. Never let two runtimes write the same live profile; first build a separately stored read-only import, then an explicitly approved, verified backup-and-migrate operation with rollback to originals. Never migrate provider credentials, approvals or running tasks as granted authority. No new native shell/network/tool privileges simply because presentation is Rust.

## Delivery gates

| Gate | Verified outcome required | Status |
| --- | --- | --- |
| R0 | Audit existing main, active PRs and canonical contracts; establish Rust migration path without deleting old editions | Initial audit recorded |
| R1 | Dependency-free Rust city identity, deterministic hash/RNG, subway coordinates and trip logic, real application directory; compare original contract and run native CLI across supported OS/architectures | Done: compiled and tested on all five systems by pull request 288 |
| R2 | Typed persistence and read-only import of authorized Electron SQLite/Godot JSON snapshots, migrations and backup/rollback; cross-edition stable IDs, no implicit writes | Open |
| R3 | Unified agent runtime: durable tasks, events, budgets, memory, permissions, consent, provider adapters, workflows, organization isolation; real fixture and opt-in live tests | Open |
| R4 | Functional conventional desktop interface with equivalent accessible controls; no fake applications or telemetry | Open |
| R5 | One scene model with real 2D isometric and immersive 3D views; original city assets, navigation, collision, transit, room editing, cinematic/lightweight rendering, switching modes without losing work | Open |
| R6 | Migrate all remaining Infinity, Enterprise, Multiverse, and supporting workflows using feature-level parity map; owner migration rehearsal on test copies | Open |
| R7 | Cross-platform native packages, security/accessibility/performance/recovery and signing validation, then cutover; preserve documented fallback if anything fails | Open |

A gate is not verified by compilation alone. Report each actual platform, tested operations and unknowns. No 100% or stable release claim until all mandatory gates pass.

## Where it stands

- [What is moved and what is not](PARITY.md), one line per source file of the other editions.
- [Why this setup](SETUP.md), and what was rejected.
- [How to run and check it](../../editions/rust/README.md).

R2 has begun: the native edition reads a copy of an Electron profile and never writes to the original. Godot snapshots, writing, backup and moving a real profile are still open. R5 has begun: one scene drives a 2D and a 3D view of the mall; the city, rooms, transit and cinematic look are open. R3, R4 and R6 follow in dependency order: stores, then the agent runtime, then each tool's panel.

Rules that hold throughout: a piece is ported only when its answers, refusals included, match what the original answered in recorded cases or the original's own tests. The other editions keep working unchanged. Merging, moving a real profile, retiring an edition and publishing each wait for the owner.

### Migration takeover — 2026-12-30

Baseline: draft PR 289 at `66e16f30d5eecefedaced9ecc2827e454c9ccee1`. Its generated source inventory lists 235/376 ported (62.5%), 101 partial and 40 unstarted. This is a source-file metric, not the percentage of accepted release requirements. Linux x64 and ARM64 Rust checks passed on that baseline; Windows and both macOS Rust checks failed. The Godot comparison failed because two engine-generated recordings had not yet been committed. The legacy Windows job was cancelled. Do not credit the new cutover gates.

This candidate brings in the two actual Godot 4.8 recordings emitted by job 163197908097 (chosen and notebooks; 11 cases, 909 steps), requires all twelve recordings at compile time, corrects replay accounting to count executed rather than skipped cases, preserves the original filesystem case behavior on the actual native volume, and makes test-only paths and shell output portable. Missing RAM telemetry is now an unknown estimate rather than a false claim that a local model cannot fit. No real model was contacted, and the owner must still explicitly request a measurement.

Local Node 24.24.0: all four changed original-answer suites regenerated and checked; 22 cases, 693 steps. Shared contract, station, city, city-life, colony, home and parity generators passed; `git diff --check` passed. No Rust compiler is installed in this local executor, so Rust build/tests and native portability of this candidate remain unverified until the GitHub matrix completes. The pending companion PR 291 addresses earlier Godot fixtures/provider/worktree changes; it is not blindly merged or overwritten. Existing desktop and Godot application code and user profiles are unchanged. The next gate is to fix remaining exact-head Rust/legacy check failures, review R2 backup/migration and R3 runtime authorization, and only then expand the remaining roadmap.

Follow-up at 13:36 UTC: the first hosted candidate's Godot recording comparison passed. Both Linux jobs hit two real replay discrepancies: a 404 error payload gained a synthetic key during fixture normalization, and the newly required crew adoption recording expected its stable ID. Windows also exposed an existing file being treated as a missing parent (then mkdir refused). The corrective slice preserves the 404 payload, records the adopted ID as the original does (also corrected in the overlapping PR 292), and checks intermediate path components before any create attempt. A regression test calls the production path guard directly for a regular file, a child beneath it, and valid missing/directory cases. The original Node implementation refused traversal beneath an existing file and preserved its bytes; the seven Web Studio fixture scenarios (292 steps) regenerated exactly on Linux. Rust's corrected candidate still requires native CI; no test was removed. PR 292 is an overlapping integration candidate; compare exact-head results and do not merge both.

### Profile-volume free space — 2026-12-31

R4/R6 slice, pending hosted native checks: Local Models and Maintenance now read the filesystem holding the selected Rust profile using the already-locked Rustix 1.1.7 safe descriptor API on Linux and macOS. The read is performed with existing requested background errands, uses an existing directory only, refuses a final symlink, does not enumerate mounts or disclose paths, and does not modify anything. Available blocks and total blocks are multiplied by the filesystem allocation unit with overflow and invalid-counter checks. Zero free bytes is a valid measurement; unavailable values stay unknown. The original GB rounding and health thresholds are retained. This is not capacity of an arbitrary model path or a physical-drive inventory; a mounted filesystem may be virtual or remote. Windows remains explicitly not reported, as does automatic cache repair.

Added native fixture tests for real volume counters, invalid inputs, zero free, overflow, missing/file/alias refusal, and the existing Server Room and Maintenance journeys. Local Node 24: 48 targeted original health, local-model and communications tests passed, CORE rehearsal exited zero and generated parity/diff checks passed. Full local npm invocation was blocked by the environment’s GitHub-only network rule; no additional install was needed for focused tests, which used previously installed locked dependencies. No local Rust compiler available. Native tests and combined legacy regression checks must pass before integration; no hardware or real user profile measurement was performed. No source-file completion credit or additional gate claimed.

Follow-up on PR #300: Linux x64/ARM64, Windows x64, Intel Mac and Godot comparison passed on head `7aabc0cd`. Apple Silicon compiled and ran the new disk and UI tests successfully, but failed the independent loopback server shutdown replay (job 163676254097, exact-port rebind). The listener was joined but its accepted caller threads were detached and could still hold sockets, including queued requests waiting until the receiver was dropped. This candidate drops the queue before joining the listener and all accepted caller threads, shuts sockets down during both stop paths, and refuses to queue/read on a closed server. It retains the immediate exact-port rebind assertion, rejects timeout as a successful disconnect and adds a three-caller shutdown test (complete, partial and idle request). This addresses the observed lifetime gap; the Apple Silicon rebind cause is not proven until new CI completes. No socket permissions, bind address, timeout or approval behavior widened. No native test was run locally. All six exact-head checks remain required.

### Time Machine destination-volume preflight — 2026-12-31

PR #300 merged as `7f6a03fafb47599ce949c34454e5f2c3b103ff2a`: all six exact-head checks passed on `4d211ec0c5c7c3dbbe7100edb5a56d6e02f19472`, including the new profile-volume checks and immediate API port release on both Macs. Updated the partial inventory without adding completion credit.

Follow-on R2/R4 slice: primary version-3 backup preflight now reads the actual validated destination filesystem's available bytes on Linux/macOS after database staging, before writing the backup. It applies the existing container estimate, shared temporary-copy allowance and 200 MiB reserve; a failed reading refuses the primary backup on those platforms. The existing synthetic override still accepts zero, and Windows remains explicitly unknown. No new privileges, profile migration, changes to backup format, second-copy storage guarantee or automatic purge. Capacity is a point-in-time estimate, not reserved space; I/O failures still follow the existing cleanup path. Tests cover real and missing destination counters, zero and staging boundaries, a low-space Time Machine refusal preserving the earlier file, index and verification record, and the primary UI platform notice. Local Node 24: 62 original backup/Time Machine tests passed, 28 recorded cases and 900 steps regenerated exactly, CORE rehearsal exit zero, parity and diff checks passed. Native matrix pending; no local Rust compiler.

### Main reconciliation and longer monorail journeys — 2026-12-31

Main advanced to `f04587d6` (including owner's merges #287 and #255). The combined Rust PR #289's five native matrix jobs failed before native compilation at the original city-answer check (e.g. Linux x64 job 163784141704: city.json out of date). Preserve the newer legacy reference changes; do not regenerate a fixture without porting the behavior. The Rust city planner now models three or four actual selectable monorail boardings with deterministic monotonic legs, refuses longer plans, retains direct and one-change plans and the existing tie order, and exposes the same descriptive itinerary through the existing building card. No new transport service or real-time claim.

Added seven original-answer cases at actual destination building doors and a native unit test for east/west trips, the outer limits, each menu-selected leg, and the hard four-board cap. Local Node 24: all 22 original transit and DOM tests passed; 1,849 city fixture cases generated and checked, generated parity check passed, and diff check passed. Rust compile/native smoke tests remain pending. The newly changed campaign-to-website handoff and diagnostic preview are not credited as Rust ports. The source inventory is conservatively 232/376 ported, 104 partial, 40 unstarted on the newer reference, until native evidence supports reclassification. No additional release gate claimed.

The longer journeys landed in PR #306; all six checks passed on `b79baa5b`. The combined integration matrix is being revalidated after the independent Petition Court simulation merge. No broad parity or release gate is claimed.

### Current visual direction

See [Cinematic Night](CINEMATIC-NIGHT.md): high-fidelity late-night urban nostalgia, modern raster fallback, and first bounded CPU path-traced still. Real-time GPU path tracing and visual quality validation remain open.

### Legacy Windows acceptance time allowance — 2027-01-01

Combined draft #289 at `ec78bd922acc6c96c273c0afe40147669db4f44e` passed the six native/reference checks and four other legacy platform checks. The independent legacy Windows acceptance job [53145139119, attempt 1](https://github.com/crabmane/liminal-os/actions/runs/53145139119/job/164571537509) passed npm tests, real development and packaged app journeys, both Save As checks, package checks and stock PowerShell verification, then hit the 40-minute job cap during the second reproducibility build. It had made, expanded and verified the first ZIP (365 files). [Attempt 2](https://github.com/crabmane/liminal-os/actions/runs/53145139119/job/164592352859) again reached the cap, this time late in the packaged city journey (the app exited at cancellation); no independent failing assertion established a new source regression. Neither cancelled attempt establishes Windows archive acceptance.

Increase only the bounded legacy Windows job allowance from 40 to 60 minutes on the existing GitHub-hosted runner. All individual tests, native commands, archive byte comparison, artifact upload, runner, permissions, triggers and concurrency remain unchanged. The focused Rust integration PR runs the usual native/reference matrix; the full legacy Windows job runs on the combined PR targeting main after integration. Its exact-head result, including the second-build byte comparison and artifact, remains required before subsequent integration. No release or gate-completion credit.

## Post-release expansion — The Night Desk (optional VR)

**Deferred until after the first verified, published stable unified Rust desktop release.** The owner approved adding [The Night Desk VR brief](POST-RELEASE-VR.md) on 2026-12-31 (local time). This is a separate post-R7 expansion, not a condition of the first stable release. Do not add XR code, dependencies, CI gates or headset polling to the current migration. Desktop, 2D, 3D and lightweight operation remain the priority. The first future evaluation compares native Rust OpenXR (preferred Windows x64 PC VR, subject to renderer/device proof) with the existing Project Infinity WebXR/Godot OpenXR criterion; do not revise or credit `21-vr-ar` without review and evidence. Start with a seated, reversible desk workflow using the existing project, Memory Archive, permissions and draft; expand to city traversal only after the desk passes. Headset-specific performance and real-device validation remain required. No VR implementation, platform support, merge of the implementation or release is authorized by this planning entry.

## R3 follow-up — Continuous Harness Improvement

The [owner-approved protocol and incremental implementation](HARNESS-IMPROVEMENT.md) adds a closed-loop, evidence-based learning path to the unified Rust harness. Start with automatic read-only retrospectives from durable closed workflow runs and scoped retrieval before the next run. Explicit project terminal lifecycle, permanent improvement records, validated Academy/skill promotion and longitudinal measurements are separate remaining gates. No automatic permission or governing-instruction changes, no new provider calls, and no full project-level completion claim.
