# LIMINAL OS — The Dreamworld

**A local-first AI workspace hidden inside an explorable liminal multiverse.**

LIMINAL OS brings project work, AI agents, memory, task approvals and automation into a persistent, interconnected world inspired by empty shopping malls, retro computing, dreamcore, and PS1/PS2-era environments. Tools are available through both the world and conventional menus; nobody has to complete a game objective to access essential work.

This is a free, MIT-licensed desktop project in active development. The Electron edition is at **version 0.48.1** (a source candidate — see [build status](docs/BUILD_STATUS.md)); there is **no published GitHub release yet** and this is **not a production-ready 1.0**. Build from source using the quick starts below, or use the preview artifacts described in the installation guide where available. No account, paid subscription, or cloud service is needed for offline scripted workflows. Optional AI models require your own configured runtime or API access; provider fees and data handling depend on that choice.

**Station Finder (Electron)** opens with **Find** or **Ctrl+K** (**⌘K** on Mac). Search by name, app code, landmark or crew role. Try `>mem` for Memory Archive, `#11` for the Backrooms or `@June` to inspect June if she is on your roster. Press Enter to open the selection, or choose **Show boarding card** to plan a train ride to its district. Your five most recent Finder destinations clear on world change or restart.

Try the [Brief foundry](docs/INDUSTRIAL_DISTRICT.md) in Electron under **Command Mode → Automation Plant**. Follow a brief through five agent tasks, inspect the split and merge on the conveyor map and decide whether to archive the result.

## Choose an edition

| Edition | What is available | Start here |
| --- | --- | --- |
| **Electron — Closing Shift (2D)** | The existing isometric desktop app and broadest feature set: persistent agents, project/receipt workflows, local memory, custom worlds, HR, crew quarters and more. | [Installation](docs/INSTALL.md) · [Development](docs/DEVELOPING.md) |
| **Godot 4.8 — isometric 2D** | Separate native preview with mall navigation, world tools, task board, permissions, identity exchange, HR and optional model chat. Full parity is still in progress. | [Godot port and controls](docs/GODOT-PORT.md) · `editions/godot` |
| **Godot 4.8 — 3D** | Separate source preview with first-person exploration of Archive 01 and the Central Atrium, a CORE observation desk (imported snapshots, plus an opt-in, local-only live observer), local notebook and explicit traveler identity import. It renders and observes; it does not run models or own the agent runtime. Crew Quarters remains an Electron/2D feature, not a 3D one. | [3D preview guide](editions/godot-3d/README.md) · `editions/godot-3d` |

Each edition has its own local profile. The Electron desktop remains supported during the Godot migration. Do not assume that profiles, features, plugins or model settings automatically transfer between editions.

The Electron edition includes a skippable first-launch **Arrival** and replayable **Employee Orientation** overlay. It is an atmospheric layer over the existing workspace, persists its preferences locally, labels fictional presentation separately from real status, and never gates essential work. See [Arrival, Departure, and Employee Orientation](docs/ARRIVAL_ORIENTATION.md) for implementation evidence and remaining milestones.

The [Living Digital Civilization roadmap](docs/civilization/ROADMAP.md) and [feature inventory](docs/civilization/FEATURE_INVENTORY.json) track the newer expansion source separately from shipped release evidence. Scope and test results are linked for each milestone; pending broad requirements are not counted as verified.

## What you can explore

- **Central mall / Nexus:** a twelve-district isometric colony, connected rooms and transit.
- **Agent workforce:** assign tasks, inspect real execution and receipts, manage teams and permissions, and use approved model requests. Scripted demos are explicitly labelled as not AI.
- **Multiverse:** SOMNIA (colony), AFTERHOURS (organizations), DEAD SIGNAL (technical research), CROSSROADS (creative work), ABYSSAL (evidence), POOLNET (focus), ETERNAL TRANSIT (rail), and HYPERNET (community catalog). These have different levels of implementation in the Godot preview; see the [roadmap](docs/multiverse/ROADMAP.md) and [development evidence](docs/multiverse/DEVELOPMENT_STATUS.md).
- **Personalization and simulation:** custom layouts and wings, crew portraits, fictional events, and a real-time local clock. Fictional activity is separate from actual work.
- **Integrations:** optional local Ollama, LM Studio and Magnitude, Claude/Claude Code and OpenAI-compatible model support where documented. Discord Rich Presence is opt-in and needs a registered application ID; it has not been verified with a real Discord client.

### Recent expansion source (under verification)

- **Aesthetic Engine and Dream Radio:** optional six contrast-checked Electron palettes, device-wide fixed district overrides, a reversible Godot 3D outdoor Vintage Hotel palette, and one original 88.7 offline instrumental loop with explicit local controls in all three source editions. Godot 3D includes an interactive tabletop radio in the Atrium; core work remains independent of presentation. Native sound, graphical fidelity and full pack customization are still open. [Appearance status](docs/AESTHETIC_STATUS.json) · [Dream Radio](docs/multiverse/DREAM_RADIO.md).

- **Workforce:** existing Electron HR and Employee Office can explicitly review a bounded actual workforce snapshot, with a short-lived one-use local read for both Godot clients. [Transport scope](docs/civilization/WORKFORCE_LOCAL_TRANSPORT.md).
- **Employee Office and Calendar:** review actual historical desk assignments and deliberately associate local appointments with active employees. Existing owner appointments are preserved; neither feature starts work or implies attendance. [Office evidence](docs/civilization/OFFICE_ASSIGNMENT_EVIDENCE.md) · [Calendar](docs/civilization/EMPLOYEE_CALENDAR.md).
- **System resources:** the Electron Server Room can explicitly measure aggregate local CPU utilization without background polling. [CPU measurement limits](docs/civilization/LOCAL_CPU_UTILIZATION.md). A separate explicitly requested Linux AMDGPU activity read is available only when the documented sysfs interface can be validated; [scope and limits](docs/civilization/LOCAL_AMDGPU_UTILIZATION.md). No hardware test claim.
- **Workspace shelves:** explicitly review bounded safe metadata for the selected project through Engineering Evidence and optionally preview one selected, unchanged small text file; no automatic content reads or general filesystem access. Linux only with guarded identity checks. [Workspace scope](docs/civilization/WORKSPACE_SHELVES.md). Separate explicit [owner-only Memory review](docs/civilization/WORKSPACE_MEMORY_REVIEW.md) can save eligible normalized text after exact content review; saved record is excluded from automatic agent retrieval, not a file ACL.
- **Time Tracker:** explicit local owner Start/Stop/Interrupt with persisted optional project association; no inference of employee work. [Clock and recovery limits](docs/civilization/LOCAL_TIME_TRACKER.md). Manual historical summaries: [Godot 2D](docs/civilization/TIME_TRACKER_HISTORY_REVIEW.md) and [Godot 3D](docs/civilization/GODOT_3D_TIME_TRACKER_HISTORY.md).
- **Local Calculator:** offline bounded arithmetic in the Electron Nexus/desktop and both Godot editions. [Electron](docs/civilization/LOCAL_CALCULATOR.md) · [Godot 2D](docs/civilization/GODOT_2D_CALCULATOR.md) · [Godot 3D](docs/civilization/GODOT_3D_CALCULATOR.md). The 3D Atrium directory has an original [Blender console asset](assets/calculator/README.md) with verified legacy visual fallback.
- **3D City:** search fifteen currently built destinations and explicitly travel through the existing collision-checked route. [City design](docs/city/CITY_DESIGN.md).
- **Beyond the Curtain:** follow the [Red Room, Infinite Retail and Broadcast District evidence](docs/civilization/BEYOND_THE_CURTAIN.md) for reviewed local/synthetic foundation work. Live streaming accounts, platform approvals and native interoperability still need validation.

These are development-branch source/fixture results, not a new stable release or proof of native device/installer support.

**Trying the HR Department?** See [the HR preview guide](HR_START_HERE.md) first. On Windows, run **Setup-Windows.cmd** with Node.js 24 installed, then **Start-HR-Preview.cmd** for a separate HR preview profile. Open **07 Residential District → HR Department**.

## Closing Shift (2D) — the established desktop edition

![Actual renderer map export: the Central Atrium, Storefront, Arcade QA and Customer Service, with the first generated wings around it](preview/Mall-Map.svg)

The mall uses original hand-drawn bitmap sprites, stair-stepped isometric tiles, and a fixed two-unit pixel grid. Change the character maps in `src/ui/sprites.mjs` to redraw the sprites. Decorative scenery is not a working service. See the edition guides and roadmap for the scope of each real integration.

The station clock shows this device’s local time, including seconds. In **Comfort and display → Light**, **Follow local time** changes the map lighting at 6 a.m. (dawn), 7 a.m. (day), 6 p.m. (dusk), and 8 p.m. (night). No network or location access is needed. Previously saved fixed lighting modes still work, and the live clock stays on in every mode.

**Desktop → Open classic desktop** opens the optional late-90s workspace. Drag title bars, resize a window from its corner, minimize to the taskbar, or toggle CRT scanlines. Palm Court is rendered locally. Station counts come from the current world. Start, pinned shortcuts and the weather window open the existing tools. Escape returns to the map. A pending approval also brings the main workspace back.

**Comfort and display → Live weather** is optional. Enter decimal coordinates for a nearby city center, press Enable live weather and review the rounded location in the native prompt. This saves a 0.1° grid point on the device, shared across its worlds. Open-Meteo sees this point and your IP address on startup, about every 15 minutes while open, and during retries. No GPS. **Disconnect and forget** stops requests and deletes the location. The station clock stays on device time. With Follow local time, the map and Palm Court use sunrise and sunset at the selected point. Fixed lighting, reduced motion and low effects are respected.

The map and skylight interpret wind, cloud, fog, rain and snow from [Open-Meteo current model estimates](https://open-meteo.com/en/docs) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [non-commercial endpoint](https://open-meteo.com/en/terms)). Open the weather badge to check the reading time. After a failed update a cached reading is labelled until it expires at 30 minutes. Then effects clear and lighting returns to the device clock. No offline simulation is presented as a current observation.

**Palm Court screensaver** (Electron) starts after five minutes of inactivity in the focused app. Open **Comfort and display → Idle screensaver → Preview Palm Court** for a continuous walk past shuttered shops, palms and lanterns. Choose Off or a delay from 1 to 30 minutes. Less motion and Low effects hold one frame. Move the pointer, tap, scroll or press a key to return. Approval requests wake the view. It draws offline inside the app window and leaves the computer’s lock and sleep settings alone.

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

The ARM64 portable build includes an optional [Pi launcher](docs/RASPBERRY-PI.md#low-power-2d-launcher). Run `python3 liminal_pi.py` for a low-power session or add `--auto` to choose a profile at launch. You can enable the [app menu and desktop sign-in shortcuts](docs/RASPBERRY-PI.md#app-menu-and-desktop-sign-in) separately.

The app also runs on 64-bit Linux, x64 or arm64, which includes a Raspberry Pi 5 on Raspberry Pi OS 64-bit. From source: install Node.js 24 and git, then run `./setup-linux.sh` and `./start-liminal.sh`. A portable folder that needs no Node.js comes from `npm run package:linux`, or as the `linux-arm64` and `linux-x64` artifacts of the Linux workflow on GitHub. `LIMINAL_GPU=off` draws without the graphics card. The arm64 build is checked on GitHub's arm64 runner but has not yet run on a real Pi. Setup, troubleshooting (blank window on 16K-page kernels, sandbox permissions) and optional Ollama or Claude Code on the Pi: [docs/RASPBERRY-PI.md](docs/RASPBERRY-PI.md).

## macOS and native Godot editions

- [Electron macOS build](docs/MACOS.md): package the existing feature set for Apple Silicon or Intel.
- [Godot 2D preview](docs/GODOT-PORT.md): a separate native edition targeting macOS, Windows and Linux. It has its own local profile, and is not yet a replacement for the full desktop app.
- [Godot 3D Archive preview](editions/godot-3d/README.md): open the separate project in Godot 4.8 or run `godot --path editions/godot-3d`. Windows x64, Linux x64, and macOS universal preview builds have hosted launch evidence; full 3D gameplay, driver and performance validation are in development. Raspberry Pi is a 2D target only.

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

## Development status and release evidence

The project is **not yet a production-ready 1.0 release**. Use the [live GitHub Actions results](https://github.com/crabmane/liminal-os/actions), [Multiverse roadmap](docs/multiverse/ROADMAP.md), [development status](docs/multiverse/DEVELOPMENT_STATUS.md), and [release checklist](docs/RELEASE_CHECKLIST.md) to distinguish implementation from verified packaging and remaining work.

As of 25 December 2026, the Electron edition is version **0.48.1** and there is **no published GitHub release**; the current build is a source candidate (see [build status](docs/BUILD_STATUS.md), including the Living Hypernet candidate notes). Recent merges to `main` include the Godot 3D Central Atrium and CORE observation desk ([PR #213](https://github.com/crabmane/liminal-os/pull/213)), the opt-in local-only live observer for that desk ([PR #215](https://github.com/crabmane/liminal-os/pull/215)), packaged-app paste/limits/Wayland checks ([PR #222](https://github.com/crabmane/liminal-os/pull/222)), text-contrast measurement on Windows, macOS and Wayland ([PR #223](https://github.com/crabmane/liminal-os/pull/223)), a roadmap status refresh ([PR #225](https://github.com/crabmane/liminal-os/pull/225)), macOS Escape/Command+Q handling ([PR #224](https://github.com/crabmane/liminal-os/pull/224)), and the Electron Arrival / Employee Orientation experience. Earlier, [PR #214](https://github.com/crabmane/liminal-os/pull/214) merged after all 22 applicable hosted checks passed on its exact head, including Godot exports, package startup and upgrade rehearsals, and Electron acceptance across Windows x64, Linux x64/ARM64 and macOS Intel/Apple Silicon. That evidence is from hosted test environments, not a claim of testing every physical computer. The 3D preview has its own tests and remains separate from those 2D acceptance gates.

Work in draft pull requests is **not shipped** until it merges: at the time of writing that includes full-screen large-text contrast measurement ([PR #226](https://github.com/crabmane/liminal-os/pull/226)) and a secure System Update Center ([PR #227](https://github.com/crabmane/liminal-os/pull/227)) — there is no in-app updater on `main` today. Follow the PRs for their actual review and test status, rather than treating in-progress work as shipped. The one open roadmap issue tracks optional Discord Rich Presence ([#32](https://github.com/crabmane/liminal-os/issues/32)); Discord support remains opt-in and unverified with a real Discord client, as noted above.

Still open: full Electron–Godot parity and migration evidence, expanded 3D worlds and scoped runtime actions, real-device performance/accessibility, physical Raspberry Pi testing, signing/notarization and authorized live model/provider testing. No claim of live paid-provider inference is made from synthetic fixtures.

## Privacy, permissions and safety

- Default scripted and offline workflows do not need credentials. Optional models may send explicitly approved inputs to a provider; chat subscriptions do not automatically grant API access.
- Each edition uses a separate local profile. Import only files you explicitly choose and trust; do not assume profiles or permissions transfer.
- Review exact operations, files and recipients before allowing model/tool calls or writes. Use **Stop All** to pause new dispatch and cancel ongoing work when supported. No generic unlimited shell or model access from the renderer.
- Optional workers, network services, plugins and Discord have separate permissions and configuration. They are not required to run the offline application. Do not expose local endpoints or paste secrets into project files.
- Download source or artifacts from this repository, verify checksums, and prefer disposable test profiles. Preview packages are not a substitute for signed or notarized production releases.

Read the [installation guide](docs/INSTALL.md) for backup and recovery and the [third-party licenses](docs/THIRD_PARTY_LICENSES.md) for dependencies.

## Contributing

The [master roadmap](docs/master-roadmap/README.md) collects proposed improvements, an eight-phase implementation prompt, acceptance criteria and visual briefs.

Start with [AGENTS.md](AGENTS.md), [CLAUDE.md](CLAUDE.md), the [development guide](docs/DEVELOPING.md), and the [roadmap](docs/multiverse/ROADMAP.md). Keep changes focused, preserve both desktop editions, use disposable profiles and actual test evidence, and keep optional services opt-in. Bugs and suggestions belong in [GitHub Issues](https://github.com/crabmane/liminal-os/issues).

Licensed under the [MIT License](LICENSE).

### Infinite City (Godot 3D source preview)

The [Infinite City design](docs/city/CITY_DESIGN.md) adds a first
walkable Central plaza connected to Crew Quarters, with physical kiosks
for existing scoped tools and optional local cosmetic seed persistence.
The rest of its districts are planned, not released. This does not
change the existing Electron/2D workflows or certify a stable release.

### Beyond the Curtain (development roadmap)
The [Beyond the Curtain roadmap](docs/civilization/BEYOND_THE_CURTAIN.md)
tracks original supernatural reflection rooms, deterministic retail/storage
spaces, and opt-in Twitch, YouTube Live and Kick chat integration. These
are planned or independently staged slices, not a claim of live connections
or native stable release. The [Broadcast setup guide](docs/civilization/BROADCAST_SETUP.md)
explains the current Electron source candidate and required owner setup. The
[master civilization inventory](docs/civilization/FEATURE_INVENTORY.json)
tracks scoped acceptance and outstanding validation.
