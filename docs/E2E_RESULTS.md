# End-to-end results

What has been run end to end, where, and what has not. Updated for v0.47.0 (the optional Platform 13 case, R5). Each row names the commit it ran on; a later commit is only covered where it says so.

## Through the real app window (`npm run accept:ui`)

`scripts/accept-ui.js` starts the real Electron app with a throwaway profile, drives it through Playwright like a person (keys, clicks, native dialogs stubbed only where noted), relaunches it, and fails if the renderer logs an error or Chromium tries any outbound request. The agents in it are scripted (labelled, not AI) except where a worker process is real.

| Where | Commit | Result |
|---|---|---|
| Linux x64 container, from source, xvfb | v0.47.0 (R5) | 53 of 53 at 1280x1024 and at 1024x768 (51 of 51 at v0.46.0; 49 of 49 at v0.45.0; 48 of 48 at v0.44.0; 47 of 47 at v0.43.0; 44 of 44 at v0.42.0, before the colony map) |
| Linux x64 container, packaged folder, xvfb | v0.42.0 (M13) | 44 of 44 (adds: the app under test is the copy inside the package) |
| GitHub Actions linux-x64 and linux-arm64 (source, packaged, archive) | d619baf | passed |
| GitHub Actions windows-x64, linux-x64 and linux-arm64, every step | 329c0d8 (v0.44.0, R2 and its check fixes) | passed (window checks 48 of 48 on each; on Windows also the native Save As, the package and the packaged Save As) |
| GitHub Actions windows-x64, linux-x64 and linux-arm64, every step | cea6ca8 (v0.45.0, R3 and its Windows test fix) | passed. At 04015bc windows-x64 failed one new test: the checkout's CRLF line ends broke the test's reading of the world design table; the product was not wrong |
| GitHub Actions windows-x64 (`npm test`, then source, native Save As, packaged) | 033064e to d658471 | passed at M0 only. From M1 to M12 `npm test` failed or hit the 15-minute job limit, so the window checks never ran: test folders were deleted before the harness inside them closed (Windows refuses), and the hang hid four real failures. Fixed in 57c3835 and d619baf, including a product bug: Git for Windows converted agents' line endings. |
| GitHub Actions windows-x64 | d619baf | npm test, rehearse and Electron install passed; window checks: all passed but the two department checks (first guessed to be a timing race; the real cause is below). At 604796a `npm test` failed twice on Windows only: the licence notice was checked out with CRLF line endings, and the recovery drill's last run passed its fixed two-minute limit while still finishing tasks (the same run took 93 s at d619baf). cbbf2eb compares the notice's text and stops a drill run only after a minute without progress, but measured progress by a timer in the child, and the drill failed the same way at cbbf2eb and 73f7405. The cause: the scripted work runs back to back in promise callbacks, so the child's timer barely fires until the run is over (twice in a 2 s run on Linux), and the open task count barely moves because the tasks interleave and finish together. The drill's last run is slow on hosted Windows (about 93 s at d619baf against 2 s on Linux) and was killed while still working. The child now reports progress as events happen; with every fsync slowed to 15 ms on Linux the old guard reproduced the Windows failure exactly (90 tasks unfinished, 87 approvals) and the new one passed. While chasing this, 73f7405 fixed a separate bug that was not the drill's cause: the runner's lock trusted a pid, which Windows soon reuses, so a crashed colony's world could stay read-only; it is now an OS file lock. At c8be344 `npm test` passed on Windows (297 tests, 285 pass, 12 skipped there by design, 0 fail; the drill took 79 s) and so did rehearse; the window checks failed only the two department checks again. Their real cause: the hosted runner's screen is 1024x768, and at that size the colonist bar ran under the console, so Rivet's Command button could not be clicked, and the header pushed the page sideways. Reproduced on Linux under a 1024x768 xvfb screen (same two failures), fixed in the stylesheet, and pinned by a new window check that fails without the fix; 44 of 44 then passed here at 1024x768 and at 1280x1024. At cfeec35 every Windows window check passed (44 of 44); the next step, the real Save As dialog, stopped at its start: `scripts/accept-native.js` still waited for the walker the colony-sim map removed in v0.36.0 (it runs only on Windows, so nothing here had run it since). It now waits for the map cursor; a Linux dry run of its steps up to the dialog reached the receipt. At b4f3330 the whole windows-x64 job passed for the first time since M0: `npm test` (297 tests, 285 pass, 12 skipped there by design, 0 fail; the drill took 113 s), rehearse, 44 of 44 window checks, the real Save As dialog from source (12 of 12) and from the packaged build (13 of 13), the package verify (158 files, 0.42.0) and the read-me self-check on a stock execution policy; linux-x64 and linux-arm64 passed too. |
| Owner's PC, Windows 11, Ryzen 7 9800X3D, Radeon RX 9070 XT | 7a0ae76 and 37ffcad (v0.26.x) | 23 of 23 both times, GPU compositing on; the Dream Colony checks did not exist yet |

The checks cover: keyboard and camera, rooms and wings streaming (peak 29 wings, frame median 17 ms here), building and furnishing, patch export with Save As, the nightly series, the colony simulation (labelled), crew chat (sends nothing before approval), Command Mode running an agent through a write approval, departments and the task board, the Memory Archive, a workflow run through a real agent task, the Engineering Lab (repository, confirmed check, commit), the Plugin Store (sandboxed tool, theme), the Relay Tower with a real worker process, Comfort and display, and every one of those surviving a relaunch. Memory stayed under 1500 MB across 4 processes (672 MB here).

## The harness without the window

| What | Where | Commit | Result |
|---|---|---|---|
| `npm test` (unit, integration, adversarial, backup, recovery, release) | Linux x64 container | v0.47.0 (R5) | 337 tests, 336 pass, 1 skipped by design |
| `npm run rehearse` | Linux x64 container | v0.43.0 (R1) | ok |
| Real model: `npm run harness -- smoke --provider claude-code` (tool read, correct answer, token counts) | Owner's PC, Windows 11, Claude Code 2.1.346 | 4ccc6b8 | passed, about 20 to 28 seconds a turn |
| Recovery drill: SIGKILL at random moments, 3 seeds x 150 tasks | Linux x64 container | 0f1d9c4 tree | passed: no broken database, no write run twice |
| Worker over TLS-PSK between processes, source and packaged | Linux x64 container | 90e7319 onward | passed |
| Reproducible package: built twice, archives byte for byte equal | Linux x64 container | v0.42.0 (M13) | passed (156 files); at v0.41.0 a build made 20 minutes earlier also gave the same archive hash |

## MVP gate

The spec's gate: a graphical and headless user can launch, configure a real model, create three agents with avatars, create a project, assign real tasks, watch them run, collaborate, approve sensitive actions, cancel tasks, inspect logs and recover state across restarts, and it is not verified unless a real provider was tested.

| Part | Status |
|---|---|
| Headless, with a real model | Verified on the owner's PC with Claude Code (4ccc6b8) |
| Graphical, every step with the scripted provider | Verified by `accept:ui` (above) |
| Graphical, with a real model | **Not yet run.** Needs a run on the owner's PC (Command Mode, provider Claude Code). Until then the MVP gate is not marked verified. |

## Not run anywhere yet

- A real Raspberry Pi 5 (the linux-arm64 CI runner stands in for it).
- A worker across two real machines on a network.
- The hard-link and FIFO tests anywhere but POSIX (they skip on Windows by design).
- Hand feel, sound cues and the colony-sim map by hand on the owner's PC.
- An independent review of the Dream Colony diff and of [SECURITY_REVIEW.md](dream-colony/SECURITY_REVIEW.md).
