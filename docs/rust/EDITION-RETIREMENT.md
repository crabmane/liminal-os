# Edition retirement — one unified Rust application

Owner decision, 2026-12-30: retire the separate Electron and Godot editions in favor of Rust. This is a product direction, not a statement that migration or release validation is complete.

| Edition | Active development | Retained purpose |
| --- | --- | --- |
| Rust (`editions/rust`) | Yes, sole target | Conventional desktop, isometric 2D, immersive 3D, lightweight/headless modes as capabilities are validated |
| Electron (Closing Shift) | No new features | Original behavioral reference, existing working installation and recovery fallback |
| Godot 2D (`editions/godot`) | No new features | Reference for contracts, railway, world data and migration |
| Godot 3D (`editions/godot-3d`) | No new features | Reference for immersive city, assets, identity and recovery |

Browser and Raspberry Pi capabilities remain roadmap requirements where feasible, not separate products to develop in parallel. Do not claim a native build or physical-device support without evidence.

## Effective now

- Implement all new features and roadmap expansions in Rust. Port existing behavior and reusable assets instead of rebuilding them as new legacy features.
- Keep the legacy source, test fixtures, previous available artifacts, and user profiles intact. Run relevant legacy tests and comparisons as migration evidence; security/regression fixes are permitted when needed to preserve the migration or fallback.
- Do not publish new standalone legacy releases or merge old legacy feature branches solely to advance those editions. Outstanding legacy work should be assessed for reuse in Rust. Do not close or overwrite another contributor's work.
- Public documentation must distinguish the unified preview from the legacy features listed in historical guides. The existing release policy remains in force.

## Before physical removal or cutover

1. Establish verified feature-level parity from [ROADMAP.md](ROADMAP.md) and [PARITY.md](PARITY.md), including desktop tools, 2D and 3D views, security and offline operation. A source-file tally is not feature parity.
2. Validate copy-based migrations, backups, consent reset, updates, rollback, platform installation and actual runtime on the supported targets. Never let two runtimes write the same live profile.
3. Confirm a stable native release meets signing, accessibility, performance, security and packaging gates; preserve existing downloads and an independently usable fallback.
4. Only then propose removal of legacy build/release paths with explicit owner review. Preserve the historical Git reference, migration fixtures, license/provenance records and instructions needed to recover original data.

The user can continue using previous installations while native migration proceeds. No profile is moved or deleted by this policy; no release or cutover is claimed.
