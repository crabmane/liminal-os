# End-to-end results

What has been run end to end, where, and what has not. Updated for v0.42.0 (M13). Each row names the commit it ran on; a later commit is only covered where it says so.

## Through the real app window (`npm run accept:ui`)

`scripts/accept-ui.js` starts the real Electron app with a throwaway profile, drives it through Playwright like a person (keys, clicks, native dialogs stubbed only where noted), relaunches it, and fails if the renderer logs an error or Chromium tries any outbound request. The agents in it are scripted (labelled, not AI) except where a worker process is real.

| Where | Commit | Result |
|---|---|---|
| Linux x64 container, from source, xvfb | v0.42.0 (M13) | 43 of 43 (also 43 of 43 at 0f1d9c4, v0.41.0) |
| Linux x64 container, packaged folder, xvfb | v0.42.0 (M13) | 44 of 44 (adds: the app under test is the copy inside the package) |
| GitHub Actions linux-x64 and linux-arm64 (source, packaged, archive) | d619baf | passed |
| GitHub Actions windows-x64 (`npm test`, then source, native Save As, packaged) | 033064e to d658471 | passed at M0 only. From M1 to M12 `npm test` failed or hit the 15-minute job limit, so the window checks never ran: test folders were deleted before the harness inside them closed (Windows refuses), and the hang hid four real failures. Fixed in 57c3835 and d619baf, including a product bug: Git for Windows converted agents' line endings. |
| GitHub Actions windows-x64 | d619baf | npm test, rehearse and Electron install passed; window checks: all passed but the two department checks (not reproduced on Linux; most likely a timing race on the slower runner, so the M13 commit makes the choice again until the panel shows it). At 604796a `npm test` failed twice on Windows only: the licence notice was checked out with CRLF line endings, and the recovery drill's last run passed its fixed two-minute limit while still finishing tasks (the same run took 93 s at d619baf). cbbf2eb compares the notice's text and stops a drill run only after a minute without progress; its Windows run then showed the drill's real cause, a product bug: the runner's lock trusted the pid in `harness.lock`, Windows had given a killed runner's pid to another live process, and every later run only watched. The runner now holds an OS file lock that SQLite takes on `harness/harness.mutex`, which the system drops when its process ends however it ends. Result: see PR 17 checks. |
| Owner's PC, Windows 11, Ryzen 7 9800X3D, Radeon RX 9070 XT | 7a0ae76 and 37ffcad (v0.26.x) | 23 of 23 both times, GPU compositing on; the Dream Colony checks did not exist yet |

The checks cover: keyboard and camera, rooms and wings streaming (peak 29 wings, frame median 17 ms here), building and furnishing, patch export with Save As, the nightly series, the colony simulation (labelled), crew chat (sends nothing before approval), Command Mode running an agent through a write approval, departments and the task board, the Memory Archive, a workflow run through a real agent task, the Engineering Lab (repository, confirmed check, commit), the Plugin Store (sandboxed tool, theme), the Relay Tower with a real worker process, Comfort and display, and every one of those surviving a relaunch. Memory stayed under 1500 MB across 4 processes (672 MB here).

## The harness without the window

| What | Where | Commit | Result |
|---|---|---|---|
| `npm test` (unit, integration, adversarial, backup, recovery, release) | Linux x64 container | v0.42.0 (M13) | 297 tests, 296 pass, 1 skipped by design |
| `npm run rehearse` | Linux x64 container | v0.42.0 (M13) | ok |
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
- A passing recovery drill on Windows (it found the lock bug there; the fix waits on PR 17's Windows check), and the hard-link and FIFO tests anywhere but POSIX.
- Hand feel, sound cues and the colony-sim map by hand on the owner's PC.
- An independent review of the Dream Colony diff and of [SECURITY_REVIEW.md](dream-colony/SECURITY_REVIEW.md).
