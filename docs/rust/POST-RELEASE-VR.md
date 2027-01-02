> **Roadmap status:** approved for post-release planning only, not started. The following owner-provided implementation brief is preserved for after the first stable Rust desktop release. It is not authorization to change launch code, dependencies, required checks, or the release date now. Project Infinity `21-vr-ar` remains uncredited; future implementation, criterion changes, merge and publishing require their applicable approvals.

# LIMINAL OS VR — The Night Desk

## Implementation prompt for Claude Code or Codex

Work in [crabmane/liminal-os](https://github.com/crabmane/liminal-os). Add **Enter VR** as an optional way to inhabit the same LIMINAL OS workspace after its first stable public desktop release. Preserve the existing desktop, 2D and 3D experiences. Keep the feature off by default.

**Respect the release boundary.** Identify the published stable release, its tag and commit, the supported development branch and any active XR work. Preview builds and prereleases do not qualify. If the stable release is still pending, return a design and test plan only. Leave launch code, dependencies, CI requirements and release dates untouched. After release, work on an isolated branch from the supported development line, within the owner's authorization. Leave publishing and merging to a separate instruction.

## Make this the first minute

The user has an unfinished project open. They choose **Enter VR**. After a short fade they're sitting at a desk in their own room, facing the same project. Rain ticks against the window if the saved weather calls for it. Across the freeway a few office windows are still lit. A strip of warm light shines under the door.

A brass desk lamp pools light over a card catalog marked **04 · The Archive**. Pulling a drawer brings up the user's actual project memories. They lift a card, turn it over to see its source and version, and set it upright beside the monitor. From their chair they can add a note, see it saved, then choose **Return to desktop**. Their unfinished work is right where they left it. The new note is already in the Archive.

Build that entire interaction first. The desk is a proposed interface. Reuse the user's room, its furnishings and the existing record IDs. If no project is selected, offer a picker. If the drawer is empty, show an empty drawer with **Create first note**. Never manufacture records to dress the scene.

## Choose the integration path against the release

1. Read the applicable `AGENTS.md`, `CLAUDE.md`, release notes, `docs/rust/ROADMAP.md`, `docs/city/CITY_DESIGN.md`, `docs/infinity/MANIFEST.json` and `docs/lore/index.md`. Check their current equivalents if files moved. Inspect the shipped renderer, profile owner, input loop, permission checks and recovery path before choosing an engine.
2. Find Project Infinity item `21-vr-ar`. Its original evaluation names WebXR and Godot OpenXR. Compare both with native Rust OpenXR on shared scene reuse, stereo rendering, profile isolation, input, dependencies and packaging. Recommend **native OpenXR on Windows x64 PC VR** first if the unified Rust edition is shipping and the renderer can present reliably. Record the decision. If a native choice requires a change to the written criterion, propose that change explicitly and leave the criterion open pending review.
3. Use [Rust PR #289](https://github.com/crabmane/liminal-os/pull/289) as a starting map. Recheck `editions/rust/src/` for `gpu.rs`, `view3d.rs`, `rooms3d.rs`, `session.rs` and `panels/memory.rs`. Preserve the application's safe-Rust policy. Prove the active graphics device, backend, formats, synchronization and OpenXR swapchain can work together before expanding the scene. Prefer a reviewed binding with a safe interface. Document any unresolved interop issue and continue independent tests.
4. Use one authoritative session, profile writer, agent harness and permission gateway. Render from the same scene and state. A separate Godot proof, if needed, must use a disposable scene or reviewed read-only snapshot. Never open another edition's live database. Keep older editions operational.
5. Isolate XR dependencies behind an optional build feature and a runtime setting. With VR off, skip loader initialization, headset polling and eye-buffer allocation. Preserve conventional builds on Windows, Linux, macOS, Apple Silicon and lightweight targets. Track each additional headset, runtime and platform separately. A PC-connected headset test establishes no standalone headset support.

## Build in three milestones

### 1. Enter, look around and leave

- Add **Enter VR** beside the view selector and **Return to desktop** in both the headset menu and desktop window. Include a keyboard escape route. Save the active view, world, project, panel, draft, selection and focus before transition.
- Start seated at a stable desk anchor. Render the actual room in stereo with six-degree-of-freedom head tracking, correct physical scale, per-eye poses and projections. Use the runtime's predicted display time and frame cadence. Honor visibility, focus, tracking validity and `shouldRender`. Keep model calls, storage and asset decoding off the frame loop.
- On focus or tracking loss, suspend interaction, release grabs and clear pressed inputs. Require a fresh input after recovery. On unplug, session loss, runtime exit or failed initialization, release XR resources and restore the desktop with a plain explanation. Keep unsaved work and existing jobs intact. Safe Mode must always start outside VR.

**Pass when** a tester can enter the room, lean around the lamp, read the monitor with either eye and leave five times without losing a draft or duplicating a session. Test a missing runtime and a disconnect during interaction.

### 2. Make the desk useful

- Support direct grab and a controller ray with select, scroll, back, place, recenter and menu actions. Give every physical gesture a single-button alternative. Allow either hand, seated reach, scalable text, high contrast, reduced motion, an on-screen keyboard and physical keyboard input.
- Open the existing Memory Archive through the same queries and authorization checks as desktop. Show the current scope, title, source and version. **Pin** changes the local arrangement only. **Save note** shows the destination and commits once through the existing write path. A read-only profile stays read-only. If a record changes underneath the user, preserve their draft and offer a reload.
- Provide a compact **Station Finder** accessible from the desk or controller menu. Let the user open any supported tool without walking. For tools without a VR interface, offer **Continue on desktop** with the intended destination.
- In the first release, let the user inspect real agent tasks and pending approvals. Send consequential decisions to the existing desktop Approval Office for fresh confirmation against the exact request. Looking at a button, touching a prop, dropping an object or hearing an agent speak never grants authority.
- Keep private panels out of spectator output by default. Keep raw motion and space data transient. Exclude them from logs, analytics and model prompts. Leave microphone, eye tracking, hand tracking, passthrough and room mapping off unless separately implemented and explicitly enabled.

**Pass when** a tester can find a known project memory, inspect it, save one new note and return to the original draft. Reopen the app and verify the new note exists exactly once. Repeat with a read-only profile, a canceled save and a disconnect during save. Reconcile uncertain results against the existing store before offering a retry.

### 3. Open the door to the Infinite City

Expand only after the desk works. Keep the same world seed, room edits, district identifiers and transit rules. Offer these destinations through travel and direct access.

| Destination | What the user can do |
| --- | --- |
| 01 · The Nexus | Place the existing colony map on a table, select a district, and open its real tools or travel there. |
| 04 · The Archive | Browse the same collection at room scale. Carry a memory card to a reading desk without copying its contents into another store. |
| Governance Chamber | When governance services exist, take a seat, review a petition, compare evidence and hear configured agents discuss it. Show sources, costs and actual speaker state. Keep scripted dialogue clearly labeled. |
| Infinite City | Visit familiar offices, ride working transit or skip the ride. Let the user return to their desk from anywhere. |
| 12 · Hypernet and 01 · The Nexus | In the optional Platform 13 case, let the user hold tomorrow's ticket against the directory. Reveal the silver strip between Botanical and Hypernet through the existing case logic. Keep story progress separate from work permissions. |

Default to teleport and adjustable snap turning. Offer smooth movement and turning by choice. Keep a fixed horizon, respect system boundaries and provide instant transfers with a short fade. Never force camera movement, head bob, motion blur or a moving train ride.

## Keep the night believable

Aim for cinematic late-night urban nostalgia. Use rain-dark concrete, smoked glass, brushed brass, tired carpet, cool slate shadows and sodium-amber pools of light. Let a distant elevator chime and the low air-conditioning hum establish scale. Keep sound optional with visual cues. Put the old-camcorder look in the lighting and color grade. Keep text clear and the image steady. Avoid PS2 filtering, heavy grain, forced lens effects and bright neon overlays.

Reuse the approved asset pipeline and the user's time and weather settings. Make no new location request. Start with efficient raster lighting, baked indirect light where appropriate, reflection probes, culling and level of detail. Reduce reflections, shadow cost and background detail before sacrificing text clarity. Reserve experimental path tracing for separately requested stills outside the active headset loop.

## Prove it before calling it supported

- **Automated tests** cover mode transitions, projection and scale, input cancellation, permission refusals, duplicate saves, lost devices, safe startup and desktop restoration. Run the release branch's required checks with XR disabled and enabled. Where applicable run `cargo test --workspace --locked` in `editions/rust`, the Rust contract and parity checks, `npm test` and `node src/core/rehearse.js`. Record commands and failures.
- **Physical headset tests** cover the desk, a busy destination and return to desktop. Log the exact build, headset, connection, runtime, GPU, driver, refresh rate, per-eye resolution and preset. Run a 15-minute session. Report CPU and GPU frame times at the median and 95th percentile, dropped and reprojected frames where available, and memory growth. At 90 Hz the frame interval is about 11.1 ms. Treat it as a budget, never as a measured result.
- **Release evidence** separates source checks, simulated input, actual headset use and untested configurations. Without hardware, complete the safe implementation and automated work, supply a repeatable device checklist and leave hardware acceptance open. Update the Infinity manifest only for criteria backed by evidence. Regenerate derived reports through the repository tooling. Leave AR and standalone builds outside this scope.
- **Handoff** includes the architecture decision, changed files, exact build and launch commands, controls, measured results, known limits and rollback steps. Verify that disabling VR restores ordinary operation without a profile conversion. Keep the expansion optional even after it passes.

Use the [Khronos OpenXR session specification](https://github.com/KhronosGroup/OpenXR-Docs/blob/main/specification/sources/chapters/session.adoc) and [frame submission guide](https://github.com/KhronosGroup/OpenXR-Guide/blob/main/chapters/frame_submission.md) to check the implementation against the runtime version you target.
