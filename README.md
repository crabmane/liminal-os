# LIMINAL OS: The Dreamworld
## Closing Shift (2D)

**Trying the HR Department?** See [the private preview guide](HR_START_HERE.md) first. On Windows, run **Setup-Windows.cmd** with Node.js 24 installed, then **Start-HR-Preview.cmd** for a separate HR preview profile. Open **07 Residential District → HR Department**.

LIMINAL OS is now this offline, 2D isometric station town for Windows-first testing: a pixel mall under a night-station dome, with a Crew dock, a Comms console and a status bar around it. A lit lamp always means a real run or a recorded active session. The earlier 3D app (v0.22.0) was removed in v0.26.5; it is in the git history up to v0.26.4. This app keeps its own local profile, separate from the 3D app's data. No account, AI subscription, or cloud service is needed. Optionally, you can talk with each crew member through a local Ollama model or your own signed-in Claude Code, one approved message at a time.

![Actual renderer map export: the Central Atrium, Storefront, Arcade QA and Customer Service, with the first generated wings around it](preview/Mall-Map.svg)

The mall uses original hand-drawn bitmap sprites, stair-stepped isometric tiles, and a fixed two-unit pixel grid. Change the character maps in `src/ui/sprites.mjs` to redraw the sprites. The elevator and escalators are scenery. Exchange, Network, Academy, Studios and Multiverse are roadmap items, not working integrations.

The station clock shows this device’s local time, including seconds. In **Comfort and display → Light**, **Follow local time** changes the map lighting at 6 a.m. (dawn), 7 a.m. (day), 6 p.m. (dusk), and 8 p.m. (night). No network or location access is needed. Previously saved fixed lighting modes still work, and the live clock stays on in every mode.

## Windows quick start

1. Install **Node.js 24** (includes npm). Git is recommended so the test suite can verify that the exported patch is accepted by Git.
2. Extract the entire ZIP to a normal folder, not directly into another project. Double-click **Setup-Windows.cmd**. Setup downloads the pinned Electron and test dependencies and runs the checks.
3. Double-click **Start-Closing-Shift.cmd**. If Electron has not downloaded its binary yet, the first launch also needs Internet.
4. In the **Atrium**, visit **Storefront** and click **Claim sample**. Visit **Arcade QA**, read the scope, and click **Approve and run local check**.
5. **Customer Service** opens with the failing original link, passing draft and exact patch. **Export patch…** creates a new file you choose. It does not edit the original. Close the app, reopen, visit **Customer Service → Open latest receipt** to verify the saved result.
6. Try **Claim two-guide sample**. The check will ask which guide is intended and will not produce a patch until you choose. Both guides remain intact.

The app opens on the **colony map**: twelve numbered districts on floating islands around the Nexus, joined by walkways, two rail lines and a lift (the world design is in [WORLD_DESIGN.md](docs/dream-colony/WORLD_DESIGN.md)). Click a district, or pick it in the directory along the bottom, and the console shows what it holds: its tool (Command Mode, Plugin Store, Memory Archive and the rest), its rooms and its routes. The arrow keys move between districts, E goes inside, and C or the **Local view** button switches between the colony map and the floor itself. The **Overview** window lists what the map shows, with a legend and four layer switches (walkways, transit, service deck, hidden rooms; keys 1 to 4) that show or hide parts of the drawing and change nothing else. Each district's console also shows its plan from the world design and a **Transit** picker: choose a stop, read the destination and the next interchange, and **Board** to ride the Violet Loop, the Glass Shuttle or the south lift there (T goes to the picker). A ride only moves the map's selection; no task waits for it. Click any avatar for its real job record, or an explicit idle state with one labelled line of off-duty story. **Crew Quarters**, in the Residential district, lists pairs with a completed review between them: save one as a suggestion for future reviews (it assigns nothing), and a shared scene at home and a room decoration come on offer as a simulation kept in the colony save. One optional story, **The missing Platform 13**, starts at the ticket booth in 12 Hypernet and is kept in the **Casebook** there: it is labelled fiction, reads no files, changes no clocks and runs no code, no task waits for it, and it can be put away at any time.

On the local floor the map fills the window and you look down on the colony like an overseer. Drag or use WASD to pan, the mouse wheel or + and − to zoom, and H to come back over the atrium. Click a tile or a colonist to open its inspect card; the arrow keys move the selection cursor a tile at a time, and E (or Go in on the card) enters a room at a doorway. The colonist bar along the top shows every crew member's job and lamp, and the bottom bar holds the room directory (keyboard-accessible direct travel) and the Command Mode, Colony, Overview and Console windows. **Stop All** pauses new dispatch and cancels the app's local model request. An independent Ollama process may take time to stop computing. You can still read existing receipts.

## Linux and Raspberry Pi 5

The app also runs on 64-bit Linux, x64 or arm64, which includes a Raspberry Pi 5 on Raspberry Pi OS 64-bit. From source: install Node.js 24 and git, then run `./setup-linux.sh` and `./start-liminal.sh`. A portable folder that needs no Node.js comes from `npm run package:linux`, or as the `linux-arm64` and `linux-x64` artifacts of the Linux workflow on GitHub. `LIMINAL_GPU=off` draws without the graphics card. The arm64 build is checked on GitHub's arm64 runner but has not yet run on a real Pi. Setup, troubleshooting (blank window on 16K-page kernels, sandbox permissions) and optional Ollama or Claude Code on the Pi: [docs/RASPBERRY-PI.md](docs/RASPBERRY-PI.md).

## macOS and the Godot preview

- [Electron macOS build](docs/MACOS.md): package the existing feature set for Apple Silicon or Intel.
- [Godot preview](docs/GODOT-PORT.md): a separate native edition targeting macOS, Windows and Linux. It has its own local profile, and is not yet a replacement for the full desktop app.

## Install, results and releases

How to install, verify a package, choose a model, back up and remove the app: [docs/INSTALL.md](docs/INSTALL.md). The optional Discord status, off by default, and exactly what it shares: [docs/DISCORD.md](docs/DISCORD.md). What has been run end to end, where, and what has not: [docs/E2E_RESULTS.md](docs/E2E_RESULTS.md). Before a version is tagged: [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md). Third-party licences: [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).

## M2 preview: Night Shift and local inference

- **Night Shift:** At **Arcade QA**, choose a time and approve one offline run for the selected sample, or approve a **nightly series**: the same check at the same local time for 2 to 7 nights in a row. The app must be open to execute. Each job can start during the 15 minutes beginning at its time; afterward it is marked missed, and a missed, blocked or cancelled night never touches the other nights. It never runs new or changed sample contents without fresh approval. Cancel a queued job, cancel the rest of a series with one button, or use **Stop All**. A series ends within 7 days and at most 12 jobs wait at once. No automatic wake, startup, open-ended recurring schedule, model, or cloud service.
- **Local model:** An Ollama daemon must already be running at `127.0.0.1:11434` with a local GGUF model installed. Disable its cloud features according to [Ollama’s instructions](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). At Arcade QA, choose **Find installed models**, confirm the setting, select a model, and approve the run. The app sends only sample guide paths and first lines, validates the model’s selected path independently, and records the model name and reported token counts. It does not install or pull models, run commands, fall back to a provider, or modify the sample. The checkbox confirms your daemon configuration; the app does not enforce Ollama's OS-level outbound traffic policy.
- **Colony and factions:** Open **Colony** from the dock or the Atrium. Needs, jobs, colony stock, events and factions are a simulation layered on your Staff Tower crew. Real sessions only nudge it, and nothing in it starts or changes real work.
- **Crew chat:** Click a crew member's avatar, or **Talk** on their roster row. Choose **Local Ollama** (as above) or **Claude Code** (your own native `claude` on PATH, signed in; it sends the conversation and the crew member's name, role, faction and simulated mood to Anthropic under your account and may use your plan's usage). Each message needs **Approve and send**. The crew member can only talk: Claude Code runs with every tool, MCP server and slash command off. Stop All cancels a reply.
- **Live acceptance:** On a host with Ollama already configured, run `node scripts/smoke-local-model.js YOUR_MODEL:TAG --ollama-cloud-disabled`. This checks the normal and renamed samples and verifies that an ambiguous sample goes to human choice without invoking the model. It creates a disposable local profile. No paid service is needed.

## CLI / troubleshooting

- **Setup hangs or cannot find npm:** reopen the folder after installing Node and run `node --version`. Use Node 24. If workspace restrictions prevent downloading Electron, try the offline kernel from PowerShell with `node src/core/rehearse.js`.
- **Inspect a receipt without graphics:** run `npm.cmd run rehearse`. It prints the real before/after evidence and the path to a disposable profile. Pass an explicit scratch directory with `node src/core/rehearse.js <folder>` to reuse it.
- **Choose a separate test profile:** set `$env:LIMINAL_2D_PROFILE = Join-Path $env:TEMP ("liminal-2d-" + [guid]::NewGuid())` in PowerShell before `npm.cmd start`. Reuse that terminal to see the same receipts. The normal profile is the application's Electron user-data directory plus `closing-shift`.
- **Export refuses the filename:** pick a new filename. The app will not overwrite existing files.
- **A saved guide choice was rejected:** the sample changed or a guide was already selected. Start another check rather than reusing a stale receipt.

## Beyond Closing Shift

From the Atrium, open **Staff Tower**, **Workflows**, **Workflow Graph**, **Layout Studio**, **Ecosystem**, **World Directory**, or **Maintenance**. Every new world starts paused and keeps its own project IDs, database, and layout. **Stop All** pauses every world. Use the World Directory’s private-worker check only if you want to send the selected disposable sample to a temporary authenticated receiver on the same computer.

Outbox can independently apply a verified receipt in a temporary Git worktree with local Git installed. It never changes the original sample or another repository. Maintenance exports a new checksum-verified backup directory containing the active world’s workflow database, samples, Staff records, housing, and ecosystem data. You can restore the backup to a new paused profile using the CLI described in the [milestone evidence](docs/MILESTONES.md).

The [Workflow Graph guide](docs/WORKFLOW_GRAPH.md) covers the visual dependency editor, versioned plans, saved review gates, and local handoff draft export.

The station is an open world: walk out through the **Passage Gate**, or any doorway on the east and south sides, and keep going. The generated wings are part of the same floor, they stream in as you walk, and each one has a nook you can furnish, one at a time or a whole block of wings at once ([guide](docs/M4-passage.md)). Staff Tower can attach a locally previewed CLI transcript summary. Optional Academy enrollment adds three synthetic checker gates before promotion. Customer Service can also seal an approved receipt summary to an encrypted file for manual transfer; sharing a file never creates a receipt on the other end.

## Verified and not verified

The v0.3.4 graphics pass ran 86 automated tests on Linux: real fixture files, SQLite reopen, actual Git patch application to a scratch copy, all 12 directed room-to-room routes, ambiguity, stale choice, scope checks, pause/recovery, and renderer controls through an automated DOM bridge connected to the real kernel. That bridge is not an Electron IPC or native window test. [Hosted Windows acceptance](docs/MILESTONES.md#hosted-windows-evidence) for v0.3.3 passed all 85 tests and opened and reopened the packaged app in a native window. Native Save As, hands-on movement, and a manual receipt reopen remain unverified.

The standard path remains a scripted rehearsal. The optional Ollama path and the Night Shift scheduler (one-time jobs and bounded nightly series) are an M2 preview: provider responses were exercised using a test transport, not live inference. No real checkout is read or changed. No auto-merge, unattended inference, live team agents, publishing, or paid feature. The disposable worktree check is not a general repository manager. More in [Build status](docs/BUILD_STATUS.md).
