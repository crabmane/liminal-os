# Build status

## v0.24.0 · Station town

The shell is rebuilt as a crew console in the spirit of agent-town and pixel-station harnesses, with LIMINAL OS's own names and art. Every feature and the whole core are unchanged; this is the renderer only.

- **Layout:** Crew dock on the left (roster with avatars, standings, building gear), the station map in the middle, the Comms operator console on the right with a station log, and a status bar along the bottom.
- **Honest telemetry:** the run lamp lights only while an approved check, model run, guide choice, worktree or worker check is in flight. A crew lamp lights only for a Staff Tower session recorded as active. Levels and standings count completed Staff Tower sessions. Nothing is simulated.
- **Building gear:** each building lists what it really does; scenery says "scenery only".
- **Art:** the mall sits under a night-station dome (starfield, ringed planet, deck plating tinted by district). Same 12 by 12 grid, room markers, sprites and hit targets.
- **Verified on Linux:** 89 automated tests, `node src/core/rehearse.js`, and `npm run accept:ui` (12 of 12) against the real Electron window under xvfb. Not verified: Windows CI for this version until the PR runs it, native Save As, and hand feel.

## v0.23.1 · M1 window acceptance
- `npm run accept:ui` (`scripts/accept-ui.js`) drives the real Electron window with Playwright and fails on any miss: keyboard walking and a blocked tile, WASD then E into a room, clicking a floor tile to walk, the sample check, Export patch (Save As answered by a main-process stub: writes, refuses an existing name, cancel writes nothing), receipt reopen after a full relaunch on the same profile, a step-to-frame time under 50 ms, total Electron working set under 1500 MB, and no renderer errors.
- Windows CI runs it on every push and PR to main, before packaging. Linux: `xvfb-run -a npm run accept:ui`.
- Linux result (Node 24.24.0, Electron 45.6.1, Xvfb): all 12 checks pass; median step-to-frame 33 ms (two frames at 60 Hz), 502 MB across 4 processes.
- Still needs a person on Windows: the real OS Save As dialog, and how walking feels by hand.

## v0.23.0 · The 2D edition becomes LIMINAL OS

- The 2D edition moved from `editions/closing-shift-2d` to the repository root and is now the app. Version jumps from 0.3.4 to 0.23.0, after the last 3D release (0.22.0).
- The 3D app is archived, unchanged, in `legacy/liminal-3d` (its own package.json; its 97 tests still pass there with `node --test "legacy/liminal-3d/test/*.test.*"`). It is no longer built or tested in CI.
- The package name stays `liminal-os-closing-shift-2d`, so the local 2D profile path does not move.
- Windows CI (`.github/workflows/windows.yml`) now runs from the root on every push and PR to main, except legacy-only changes.

## v0.3.4 · Rose-glass atrium
Original pixel art inspired by the supplied five-view mall concept sheet. Added a barrel skylight at mauve dusk, raised gallery façades with vines, the Dreamworld door-banner, a rose-and-brass directory kiosk with three glass screens, broken floor reflections, a clearly visible Passage Gate arch, and a cream-colored boxhead avatar. No original concept images, private links, extra NPC activity, or collision changes ship with the app.

The map still uses a cached static scene and moves only the avatar or updates room indicators. The export comes from the app renderer. The polished art is not a new room, agent capability, or second floor.

## v0.3.3 · Milestone hardening
Visual workflow editing, opted-in CLI trace summaries, walkable persistent passage nooks, selected-world recovery, Academy holdouts and an encrypted receipt-summary inbox. See the [milestone evidence](MILESTONES.md), including the successful hosted Windows launch and reopen, and residual acceptance gates.

## v0.3.2 · Workflow Graph
A scoped [dependency editor](WORKFLOW_GRAPH.md) now validates real step dependencies, saves immutable revisions, and pauses before a user-approved offline handoff. Five additional automated tests cover cycles, durable approval, stale input, rollback, and renderer controls. No live provider or native Windows claim.


## v0.3.1 · Integrated milestone preview
The release evidence and the remaining acceptance gates for M1–M9 are tracked in [MILESTONES.md](MILESTONES.md). The notes below describe earlier slices.


## M2: Closing Shift and Night Shift (implementation preview)
- Implemented a one-time, app-open, offline scheduler. A sample fingerprint binds approval; receipt, status, and audit complete atomically. Fake-clock tests cover restart, duplicate prevention, cutoff, pause, cancellation, changed inputs and recovery from an interrupted transaction. The scheduler is not activated for any real user job.
- Optional Ollama adapter: only the literal loopback address, bounded requests and response, 90-second chat timeout, no proxy/redirect/fallback path, and local GGUF model catalog validation. The model proposes a doc path from minimized fixture evidence; an independent deterministic check verifies it. Ambiguity does not call the model. Stop All cancels the request and rejects late responses. The draft stays isolated in memory; the original is untouched.
- Verified: automated core, renderer and simulated transport tests; a real Git patch check/applied only in a scratch copy. No live model/daemonic egress or Windows smoke claim. The cloud development host has no Ollama installation or local model. Run the live acceptance command in README on an authorized local-model host.
- Remaining M2 gates: real model run on both fixtures, actual Windows cold launch and native export, an app-managed Git worktree, and native scheduler sleep/resume smoke. A fixed one-time execution window is implemented; recurring scheduling and unattended inference are not. M3 is not marked complete or started by this change.

## Pixel edition
- Original bitmap character, arcade machine, blossom, fern, and fountain spray sprites. Tiles, floor reflections, and prop silhouettes use a fixed grid. On movement, the map keeps its static scenery and redraws only the walking sprite and any changed signage.
- The pixel preview is exported from the app map. Navigable rooms and all Closing Shift evidence behavior are unchanged. Tests verify sprite palettes and grid alignment, route integrity, scene reuse, and persisted receipts.

## Visual polish: The Dreamworld
- Original in-app neon atrium with glass roof, rainy backdrop, fountain centerpiece, blossom trees, elevator and escalator scenery. Department signage reflects actual destinations; the receipt checklist is derived from check evidence.
- The five ecosystem modules appear only as a clearly marked roadmap. No source artwork, private chat or pretend product screenshot is shipped. Preview image is generated from the real map renderer.
- The project is self-contained with separate setup and runtime data.

## M1 slice: local 2D map and truthful evidence loop
- Separate Electron shell with sandboxed preload; renderer code has no Node access. A narrow API accepts sample IDs and enumerated actions, not file paths or commands. Native patch export uses an OS dialog and exclusive creation.
- Four hand-authored destinations: Atrium, Storefront, Arcade QA and Customer Service. Grid traversal prevents crossing solid props, with a direct accessible directory and deterministic depth order. The story clock is cosmetic.
- Storefronts are local sample folders. Reads are bounded UTF-8, limited to simple inline documentation links and whitelisted source types. This is not a general Markdown parser or a sandbox for hostile concurrent filesystem changes.
- QA reads original files and checks a separate in-memory draft. It returns a real Git patch for review and never applies it. Ambiguity returns a recorded question, bound to the sample's content hash; valid follow-up is idempotent. SQLite transactions commit audit entries and receipts together. No separate background scheduler.
- Tested: `npm test` on Linux with Node 24; 8 test cases and 12 directed map routes. Renderer interactions tested via a DOM bridge against real storage and core logic. `node src/core/rehearse.js` also passed. Electron startup and native Windows smoke remain open.
- Next: run native smoke from README; then introduce an explicitly elected local model and an isolated patch workspace, with a second fixture that varies names and an ambiguity test. No publication or live service configured.
