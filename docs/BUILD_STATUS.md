# Build status

## v0.26.2 · First run on a real PC, and a self-check that works there

v0.26.1 was built and run on a real Windows PC for the first time. The tests, the rehearsal, the window checks and the package all passed there, and the run found two faults in the packaged self-check that no hosted run had met. This version fixes them and records the run.

- **The machine:** Windows 11 Home 26H2 (build 26300.10248), x64, Ryzen 7 9800X3D, 31 GB of memory, Radeon RX 9070 XT (driver 32.0.32029.2010) on a 2560 by 1440 display at 480 Hz, Windows PowerShell 5.1.26100.10248. Node 24.24.0 was unpacked beside the checkout; the run kept its checkout, package, temp and cache folders inside one fresh folder.
- **What passed there (commit `7a0ae76`):** `npm ci`; `npm test` with 114 of 115 passing and 1 skipped (the redirected-fixture test makes symlinks, which are not enabled for that Windows account); the offline rehearsal; all 23 window checks; `npm run package:win` and its `--verify` with 114 files; and the packaged window, which opened and reopened on the same disposable profile once the script was given its folder by name. No Firewall, UAC or SmartScreen prompt appeared. The app's normal data folder on that PC had the same timestamp and item count before and after.
- **Window numbers on the real GPU:** Chromium composited and rasterized on the GPU (device `1002:7550`). 31 ms median and 31 ms worst step-to-frame, a 15 ms median and 16 ms 95th-percentile frame over 191 frames on the wing walk, a peak of 28 wings and 4,487 map nodes, and 562 MB across 4 processes. Read the frame numbers with care: 15 ms is about 64 frames a second on a display that refreshes 480 times a second, so the page's frame clock was not following the display during this run. Why was not looked into; the run was unattended, and a screen that is asleep or a locked session would do it (a guess). These numbers show the walk holds its budget with real GPU drawing. They are not display-rate numbers and say nothing about how the walk feels.
- **Bug 1, the script lost its own folder:** `smoke-windows.ps1` took its package folder from `$PSScriptRoot` in a `param()` default. Windows PowerShell 5.1 started with `-File` leaves that empty for a script with `[CmdletBinding()]` (shown on the PC with a two-line probe), so the script stopped at "Cannot bind argument to parameter 'LiteralPath' because it is an empty string" (twice on the PC). The default is now taken in the script body. The hosted job had never met this: it calls the script from PowerShell 7 with `&`.
- **Bug 2, the read-me's command was refused:** that PC, a stock Windows 11 Home, has no execution policy set at any scope, which means Restricted, and `powershell -NoProfile -File .\smoke-windows.ps1 -VerifyOnly` ended at "running scripts is disabled on this system" before the script loaded. The three commands in `docs/M6-packaging.md` (shipped as `PORTABLE-READ-ME.md`) now carry `-ExecutionPolicy Bypass`, which covers that one command and changes no setting on the PC.
- **Guards:** a new test pins both texts, and fails with either fix taken out. The Windows job has a new last step that takes the self-check command out of the packaged read-me and runs it in Windows PowerShell under a process policy of Restricted. The step first checks that its stand-in works: a new PowerShell must report Restricted and must refuse the same command without the switch.
- **Frame clock in the window test:** `npm run accept:ui` now measures the page's frame clock while nothing moves, prints it in the environment line with the page's visibility, and warns when that clock is slower than the display, so the next real-PC run says by itself whether its frame numbers are display-rate numbers.
- **Hosted runs of v0.26.1:** [Windows run 49083343220](https://github.com/crabmane/liminal-os/actions/runs/49083343220) and [Linux run 49083343372](https://github.com/crabmane/liminal-os/actions/runs/49083343372) passed on `7a0ae76`: 115 tests and 23 of 23 window checks each, both with software drawing. Windows measured 31 ms median step-to-frame, a 16 ms median frame and 481 MB, and verified and opened the 114-file package. Linux measured 33 ms, 17 ms and 717 MB; one of its 20 step samples took 6.8 s (the check reads the median; not looked into).
- **Verified on Linux** (Node 24.24.0, Electron 45.6.1, Xvfb): 116 automated tests, `node src/core/rehearse.js`, and all 23 window checks; the new environment line read `"page":"visible","frameClockMs":16.7`. The container has no PowerShell, so the script fix and the new Windows step were not run here.
- **Not verified yet:** the two fixes on Windows. The hosted job and a second run on the PC are that proof; their results are added here when they exist. **Not done on the PC:** the manual prompts of the full smoke, any native dialog, hand feel, an upgrade from an earlier version, and the live local-model check (Ollama is installed there but was not started, and no model was run).

## v0.26.1 · Offline start-up and a self-contained window test

A hardening pass, found while preparing the window test for a real PC.

- **A hidden request, stopped:** on a cold start Electron asked a Google CDN (`redirector.gvt1.com`) for an English spell-check dictionary. The request came from the browser itself, so the filter that cancels page requests never saw it. The app now empties the spell checker's language list before any window exists: nothing is fetched, and text fields are no longer spell-checked. Seen on Linux; whether a Windows start-up sent it is not known yet.
- **Proof in the window test:** `npm run accept:ui` sends every http and https request Chromium makes to a loopback listener that writes down the host and refuses it, and fails if that list is not empty. It does not see the main process's own Node sockets; the optional local-model adapter is held to loopback by the core tests.
- **Self-contained:** the run gives Electron its own scratch data folder (cache, settings, single-instance lock) beside the scratch profile, checks from the main process that both are in use, and removes its three scratch folders at the end, also when the run fails. It can run next to an installed copy of the app.
- **Environment line:** the run prints the platform, the Electron and Chromium versions, whether Chromium composites on the GPU, the active graphics device and the display's refresh rate, so frame numbers can be read against the machine they came from.
- **Acceptance:** 23 checks, two of them new. A Linux job (`.github/workflows/linux.yml`) runs the tests, the rehearsal and the window test on every push and PR to main, beside the Windows one.
- **Verified on Linux** (Node 24.24.0, Electron 45.6.1, Xvfb): 115 automated tests, `node src/core/rehearse.js`, and all 23 window checks. The new request check failed before the fix and passes with it; neither `spellcheck: false` on the window nor `setSpellCheckerEnabled(false)` stopped the request. A Chromium net log named the address: `https://redirector.gvt1.com/edgedl/chrome/dict/en-us-10-2.bdic`. Windows followed, on a hosted runner and on a real PC: see v0.26.2.

## v0.26.0 · Nightly series and bulk nooks

Two milestone pieces: M2's recurring schedule, built as a bounded nightly series, and M4's bulk nook editing.

- **Nightly series (M2):** the Night Shift panel can approve the same sample check for 2 to 7 nights in a row with one approval. Each night is an ordinary one-time shift at the same local clock time, with its own 15-minute window, receipt and audit entry, so pause, cutoff and restart behave as before. The sample fingerprint is taken once, at approval; a night whose sample has changed or gone is blocked, not run, and the other nights are untouched. A series must end within 7 days and at most 12 shifts wait at once. Asking again for exactly the same series changes nothing; any other overlap is refused whole. One button cancels the nights of a series that have not run yet. The list always shows every queued shift.
- **Not built, on purpose:** open-ended recurrence, waking the machine, and start at login. The app must be open for a shift to run.
- **Bulk nooks (M4):** in a wing, "Many nooks at once" puts the chosen furnishing in every nook of the 3 by 3 or 5 by 5 block of wings around the walker (Empty empties them), clears every nook of the current seed, and undoes the newest bulk change. A bulk change happens whole or not at all against the 256 nook limit and takes at most 25 wings. Undo is one level and survives a restart: it puts back only the nooks that still hold what the change left, counts the ones edited since and leaves them alone, and is refused and kept if it would no longer fit. The map updates at once.
- **Core:** `night_jobs` gains a `series` column (added to older profiles on open) and `schedule` takes `nights`. New table `wing_bulk_undo`. Five new allowlisted calls: `cancelSeries`, `wingsOverview`, `furnishWings`, `clearWings` and `undoWings`. The renderer still sends only a seed, wing coordinates and a furnishing name.
- **Acceptance:** `npm run accept:ui` has 21 checks. The four new ones furnish the block around the walker and undo it, then queue a three-night series and cancel it, all in the real window through the main-process allowlist.
- **Verified on Linux** (Node 24.24.0, Electron 45.6.1, Xvfb): 115 automated tests, `node src/core/rehearse.js`, and all 21 window checks. One run measured a 33 ms median step-to-frame, a 17 ms median frame on the wing walk, a peak of 28 wings and about 4,500 map nodes in the page, and 637 MB across 4 processes. Every storage rule (11) and panel rule (21) of the bulk controls was also broken on purpose once to see a test fail. Windows CI passed for this version too ([run 49077167178](https://github.com/crabmane/liminal-os/actions/runs/49077167178)): the same 115 tests and 21 window checks, a 31 ms median step-to-frame, a 16 ms median frame on the wing walk, 468 MB across 4 processes, and a verified 114-file package whose window opened and reopened. Not verified: a real Windows GPU, hand feel, and a series running across real nights (the scheduler tests use a fake clock).

## v0.25.0 · Open world

The atrium and the generated wings are now one floor on one map. This is M4's seamless whole-mall streaming; the separate wing canvas is gone.

- **One floor:** walk out through the Passage Gate, or any of the three other doorways on the east and south sides, and keep going. Wings tile the plane around those two sides; the dome side to the north-west stays empty. Every wing keeps its four aligned gates and its open centre cross, so there is always a way through. Nobody is teleported: stepping onto a wing only switches the console to the Passage Gate panel.
- **Streaming:** only the wings near the view are in the page. They are built ahead of the walker and dropped behind it, so the page stays about the same size however far the walk goes. Outside the atrium the view follows the walker with a dead zone; inside it the classic framing holds.
- **Walking:** WASD and arrow keys, the four console buttons and click-to-walk share one rule for the whole floor. A click searches a bounded area around both ends, so it can never scan the station.
- **Nooks:** each wing's gold-ringed nook is read from storage once per visit and saved through the same two allowlisted calls as before. A furnished nook shows on the map. The hub has none.
- **Core:** unchanged. Same IPC names, same tables, same 256 nook limit and seed rule.
- **Acceptance:** `npm run accept:ui` has 17 checks. The five new ones walk 44 tiles east through the wings in the real window: same canvas, wings stream in and out, median frame time, click-to-walk on a deck tile, and Return to the Atrium.
- **Verified on Linux** (Node 24.24.0, Electron 45.6.1, Xvfb): 96 automated tests, `node src/core/rehearse.js`, and all 17 window checks. One run measured a 17 ms median frame on the wing walk, a peak of 28 wings and about 4,500 map nodes in the page, and 633 MB across 4 processes. Windows CI passed for this version too ([run 49072246495](https://github.com/crabmane/liminal-os/actions/runs/49072246495)): the same 96 tests and 17 window checks, a 16 ms median frame on the wing walk and 471 MB across 4 processes. Not verified: a real Windows GPU and hand feel. Bulk nook editing arrived in v0.26.0.

## v0.24.0 · Station town

The shell is rebuilt as a crew console in the spirit of agent-town and pixel-station harnesses, with LIMINAL OS's own names and art. Every feature is unchanged and this is a renderer change, apart from one small core fix carried over from the world polish work: the bundled MCP evidence call now settles only after its child process has exited, so Windows no longer holds the profile open.

- **Layout:** Crew dock on the left (roster with avatars, standings, building gear), the station map in the middle, the Comms operator console on the right with a station log, and a status bar along the bottom.
- **Honest telemetry:** the run lamp lights only while an approved check, model run, guide choice, worktree or worker check is in flight. A crew lamp lights only for a Staff Tower session recorded as active. Levels and standings count completed Staff Tower sessions. Nothing is simulated.
- **Building gear:** each building lists what it really does; scenery says "scenery only".
- **Art:** the mall sits under a night-station dome (starfield, ringed planet, deck plating tinted by district). Same 12 by 12 grid, room markers, sprites and hit targets.
- **Verified on Linux:** 89 automated tests, `node src/core/rehearse.js`, and `npm run accept:ui` (12 of 12) against the real Electron window under xvfb. Windows CI passed for this version too ([run 49065386677](https://github.com/crabmane/liminal-os/actions/runs/49065386677)): the same 89 tests and 12 window checks. Not verified: native Save As and hand feel.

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
