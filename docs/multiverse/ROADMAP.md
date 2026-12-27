# LIMINAL OS Multiverse roadmap

The current app remains usable throughout the migration. Deliver focused PRs and working vertical slices; do not merge without owner authorization. The phases below are acceptance gates, not shipping claims. See [status](DEVELOPMENT_STATUS.md) for evidence.

| Phase | Deliverable | Exit evidence |
| --- | --- | --- |
| 1 | Stabilize Electron and the Godot preview | Compare actual features, preserve profiles; confirm exact-head packaged smokes for Windows, macOS and Linux, with performance and failed checks called out. |
| 2 | Shared headless LIMINAL CORE and provider adapters | Real persisted task runs independently of rendering; test typed start/stop/approve, resume, exact model/endpoint binding, usage caps and cancellation using fixtures before live provider consent. |
| 3 | Universal identities, memory and permission boundaries | An immutable agent ID survives moving across worlds and restoring an isolated profile; task history and grants survive unchanged, revoked grants stay revoked, memory access is scoped. |
| 4 | World registry and loader | Validate versioned manifests and stable IDs; load only selected content; reject arbitrary code, duplicate IDs and malformed save data. |
| 5 | Expand the mall hub | Walk or navigate by keyboard to the station; open the same real project/crew tools from menus without depending on virtual progression. |
| 6 | ETERNAL TRANSIT | Persist journey and destination on restart, including missed time; attain a confirmed arrival independently of task dispatch; verify cancellation, monotonic progress and clock changes. |
| 7 | SOMNIA | Save one procedural colony outpost, rooms and explicit assignments. Separate fictional routines/resources from verified project work; inspect one complete collaborative workflow. |
| 8 | AFTERHOURS | Test a department project handoff and measured usage/expense report; no external activity or transaction without separate authorization. |
| 9 | DEAD SIGNAL | Verify a scoped local repo review and report; defensively inspect authorized sources without exploit or autonomous offensive tooling; no implicit Git writes or network access. |
| 10 | CROSSROADS | Start and reopen a creative universe with canonical revisions, character knowledge and export, without mixing fictional state with real agent permissions. |
| 11 | ABYSSAL | Ingest an approved document fixture, locate evidence, and export a traceable report that separates confirmed, inferred and unknown claims. |
| 12 | POOLNET | Persist a focus session, sound preferences and a quiet project workspace; verify restoration, keyboard accessibility and idle resource use. |
| 13 | Community world SDK | Install, validate, update and safely remove one third-party data package from a disposable profile; enforce compatibility, permissions and dependency validation. |
| 14 | Release baseline | Reproducible checksums, clean install/upgrade/rollback, threat review and package validation across supported platforms. Record native device and signing/notarization status separately. |

The first slice can touch gates 3–7 without completing any of them. Reuse the existing offline kernel rather than duplicating permissions or introducing a second runtime solely for world traversal.

## Edition tracks

These tracks share the roadmap gates above. Evidence from one renderer does not qualify another for release.

| Track | Status and next milestone | Exit evidence |
| --- | --- | --- |
| Electron desktop | Keep the existing desktop edition working as the feature baseline. | Existing acceptance and package checks stay green; existing profiles are untouched. |
| Godot 2D isometric (`editions/godot`) | Continue the current pixel-art mall and Multiverse preview. Prioritize Electron parity, packaged interactions, and a low-resource mode before adding visual scope. | Verify the same offline fixture from source and in packages on Windows, macOS and Linux. Track accessibility and measure idle CPU, memory and frame pacing on real devices. Raspberry Pi is a 2D target only; claim support only after testing physical hardware. |
| Godot 3D (separate preview) | Playable Archive 01 and connected central mall atrium; the same notebook and traveler card are accessible from both. The 3D directory can inspect explicit versioned CORE summary/task-trace snapshots from Electron and Godot 2D without profile access. An optional separately authenticated Electron loopback observer supplies real aggregate task counts on manual refresh. Next: native package evidence, additional rooms, shared runtime agent/task UI and approved execution. See [the separate 3D release gates](GODOT_3D_ROADMAP.md). Expand only after each slice is verified. | Keyboard and pointer can reach and exit the tool; one explicit Archive operation persists through restart in a disposable 3D profile. Verify source behavior and package build/start/restart on Windows, macOS and Linux independently of 2D. Measure frame time and memory on named hardware; no 3D Raspberry Pi promise. |

Reuse stable district IDs, schemas, and scoped runtime interfaces as they become available; rendering does not own task execution or permissions. Do not duplicate an agent runtime for the 3D shell, open another edition's live profile, or silently migrate data. Start with isolated profiles and fixture-backed contract tests. Optional portability requires a reviewed, versioned import/export path. No change to Greenhouse or Passage Gate routing is implied by the new tracks.

The first 3D code PR can be independent: add an isolated Godot project and one bundled room, with the smallest tested Archive seam. Do not change 2D's entry point or export presets. A room mockup alone does not close the milestone.

## Next work after the comfort controls

- **World functionality:** Prioritize AFTERHOURS usage/handoff evidence with a custom traveler, then ABYSSAL's independent document and export rehearsal. On 19 December 2026 the owner decided that the Greenhouse and the Passage Gate each get a small port of their Electron tool. Both small ports were built and merged on 21 December 2026. The same day the owner chose to swap the two rooms to tools the Godot 2D edition already had: the Greenhouse now opens the SOMNIA outpost planner and the Passage Gate opens the Community Catalog, so every room on the mall floor still opens a tool. The colony simulation and the generated wings were not removed; they open from the Botanical District and the Backrooms Sandbox.
- **Edition parity:** After read-only text sizing, test effects and interactive package behavior. Compare installed editions against the same fixture, not against a live profile or the other edition's data directory.
- **System Update Center (three edition source slices):** Electron and Godot 2D/3D provide an operator-initiated, bounded check of the official public stable GitHub release and literal release notes. Electron and Godot 2D match documented edition/platform archive names; Electron verifies selected local bytes against the reported SHA-256 digest, when present. Godot 2D displays digest metadata and manual verification guidance; 3D is metadata-only until an exact release asset naming contract exists. The Godot projects package byte-identical checker source. Offline by default; no automatic download, installation, restart, downgrade or publication. [Electron guide](../SYSTEM_UPDATE.md), [Godot 2D guide](../../editions/godot/UPDATE_CENTER.md), [Godot 3D guide](../../editions/godot-3d/README.md). On 24 December 2026 a separate public endpoint request returned HTTP 404; the actual Node direct HTTPS request in the sandbox returned offline, so no live app network success or available release is claimed. Verified integrated Electron update tests, Godot 2D (84 assertions), Godot 3D (26 assertions), and Godot app smoke. Remaining: native package and live transport evidence, compatible published assets and digest verification, hands-on upgrade/rollback with copied profiles, signing/notarization, 3D archive contract. This does not close milestone 14.
- **Release evidence:** Run an exact-candidate package rehearsal, then record hands-on upgrade, rollback, accessibility and platform trust separately. A test fixture is not live model validation, and an ad hoc seal is not notarization.

## Optional desktop integrations

- [Discord Rich Presence](https://github.com/crabmane/liminal-os/issues/32): opt-in app presence, with a separate switch for the current built-in world. No private project, agent, or task details are shared. This is not a dependency for the core release gates. **Built on 23 December 2026 for the main app, off by default** ([what it shares](../DISCORD.md)), and for the isometric Godot edition ([Discord status](../GODOT-PORT.md)). It cannot be switched on until the owner registers an application with Discord and puts its public ID in the build, and it has not been seen in a real Discord app.

## Living Hypernet expansion (2026-12-24)

[Living Hypernet architecture, roadmap and completion criteria](LIVING_HYPERNET.md) extend the existing 14 gates without replacing them. Start with one real employee, one physical office and usable terminal tied to the same task/memory/usage records; keep fictional society and real operations separate. Consult the [feature manifest](LIVING_HYPERNET_STATUS.json) for expansion-specific evidence, not a release percentage.

## Enterprise District expansion (2026-12-24)

The [Enterprise District](ENTERPRISE_DISTRICT.md) is an additive organization
management and business workflow expansion based on the existing authoritative
Harness and Multiverse. Its separate [owner acceptance manifest](ENTERPRISE_STATUS.json)
tracks 16 product criteria and a launch-workflow demonstration, without marking
existing multiverse or stable-release criteria complete. Complete the
organization storage boundary before adding training, cross-organization
knowledge or business workflows. Preserve currently working Electron,
Godot 2D and Godot 3D paths. No new paid service or public release is required
to use the local core.

## Infinite City expansion (2026-12-24)

The [Infinite City design](../city/CITY_DESIGN.md) and
[M0–M12 integration roadmap](../city/IMPLEMENTATION_ROADMAP.md) extend
the existing 3D scene without replacing the Electron or Godot 2D apps.
A first Central District source slice provides a real collision-aware
plaza, persistent cosmetic seed, and physical plus conventional access
to four existing tools. Eleven districts remain explicitly planned.
See [status manifest](../city/CITY_STATUS.json); no stable city release
or complete expansion is claimed.

## Living Digital Civilization unified roadmap (2026-12-25)

The owner's expanded [ten-phase integration roadmap](../civilization/ROADMAP.md)
and [machine-readable feature inventory](../civilization/FEATURE_INVENTORY.json)
coordinate the existing Multiverse, Living Hypernet, Enterprise and Infinite
City workstreams and add explicit home infrastructure and creative production
gates. These are acceptance targets, not a replacement runtime or a shipping
claim. Continue to record narrow feature evidence in each existing manifest,
and verify the actual integrated candidate under the release checklist.
