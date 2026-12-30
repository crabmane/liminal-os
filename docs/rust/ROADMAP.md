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
| R1 | Dependency-free Rust city identity, deterministic hash/RNG, subway coordinates and trip logic, real application directory; compare original contract and run native CLI across supported OS/architectures | Source implemented; native compilation/CI outstanding |
| R2 | Typed persistence and read-only import of authorized Electron SQLite/Godot JSON snapshots, migrations and backup/rollback; cross-edition stable IDs, no implicit writes | Open |
| R3 | Unified agent runtime: durable tasks, events, budgets, memory, permissions, consent, provider adapters, workflows, organization isolation; real fixture and opt-in live tests | Open |
| R4 | Functional conventional desktop interface with equivalent accessible controls; no fake applications or telemetry | Open |
| R5 | One scene model with real 2D isometric and immersive 3D views; original city assets, navigation, collision, transit, room editing, cinematic/lightweight rendering, switching modes without losing work | Open |
| R6 | Migrate all remaining Infinity, Enterprise, Multiverse, and supporting workflows using feature-level parity map; owner migration rehearsal on test copies | Open |
| R7 | Cross-platform native packages, security/accessibility/performance/recovery and signing validation, then cutover; preserve documented fallback if anything fails | Open |

A gate is not verified by compilation alone. Report each actual platform, tested operations and unknowns. No 100% or stable release claim until all mandatory gates pass.

## R1 entry point

```sh
node scripts/rust-contract.mjs --check
cargo test --manifest-path editions/rust/Cargo.toml --offline --locked
cargo run --manifest-path editions/rust/Cargo.toml --offline --locked -- directory Treasury
cargo run --manifest-path editions/rust/Cargo.toml --offline --locked -- trip 1 1 3 0
```

The executable implements read-only generated district/station identity, transit descriptions and application directory; it does **not** open apps, render 2D/3D, control agents, access real profiles or start a background service. The generated data and test vectors are derived from the existing `liminal-city/1` fixture and panel registry; the Node generator is migration/test tooling, not a Rust runtime dependency. No crates need to be downloaded. The original JS/GDScript remain authoritative until broader parity is verified. The initial bounded CLI uses district coordinates -4000 through 4000 and generated city names, excluding saved layout edits and station entrance geometry.

Evidence in the source checkout: Rust contract generation/check runs against actual repository data; the local development machine has no `rustc` or `cargo`. The new GitHub Actions job uses the hosted runners' installed toolchains, builds offline and exercises the executable on Windows x64, Linux x64/ARM64 and macOS Intel/Apple Silicon. These are required checks, not claimed passing before the run. A physical Raspberry Pi is separate evidence.

Next: after R1 compiles and runs, pick native storage/rendering dependencies through security/license review and port a real persisted vertical slice. Keep all existing CI checks and no removal of working functionality.
