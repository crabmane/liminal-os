# LIMINAL OS — The Dreamworld

**A world beyond the interface.**

LIMINAL OS is a free, open-source, local-first AI operating environment that turns your workspace into an explorable digital civilization. Manage projects, AI employees, memory, approvals, business operations and automation from a retro desktop, an isometric mall or an immersive 3D city. The atmosphere draws on dreamcore, empty malls, hotel corridors and corporate surrealism, from lightweight retro graphics to the newer Cinematic look.

![Actual LIMINAL OS Infinite City render in the Cinematic preset at night, with rain and street lighting](docs/city/pictures/21-cinematic-night-rain.jpg)

*In-app legacy Electron development screenshot from the Cinematic City guide, not concept art or a Rust rendering claim. Rendering and performance vary by device.*

[Native preview](editions/rust/README.md) · [Edition status](#choose-an-edition) · [Legacy installation](docs/INSTALL.md) · [City guide](docs/city/GUIDE.md) · [Enterprise District](docs/enterprise/ENTERPRISE_DISTRICT.md) · [Lore wiki](docs/lore/index.md) · [Master roadmap](docs/master-roadmap/README.md) · [GitHub Actions](https://github.com/crabmane/liminal-os/actions)

**Status:** Native Rust is the sole active development edition, with desktop, 2D and 3D modes in one application. It is still a migration preview, not a stable release. The Electron v0.50.0 candidate and both Godot 4.8 previews are legacy references. MIT license; Windows, macOS and Linux remain targets. There is **no published GitHub release yet**. See [edition retirement](docs/rust/EDITION-RETIREMENT.md), [build status](docs/BUILD_STATUS.md) and the [release checklist](docs/RELEASE_CHECKLIST.md).

### Ecosystem highlights (legacy reference features and native preview)

- **AI workforce and Enterprise District:** local organization profiles, HR, employee autonomy and budgets, Training Academy, Knowledge Library, Memory Bank, Planning Room, Approval Office, Model Lab, cron schedules, CRM, Ledger and Campaign Desk. Each is connected to actual stored records and scoped workflows; no automatic external publishing.
- **Your room:** a private room you furnish in 2D, 3D or first person, with a PC whose desktop chats with your AI agents.
- **Infinite City:** persistent, seeded districts, editable buildings and furnished rooms, transit rides, employee cards, operational overlays, original modular assets and a Cinematic graphics option with lighter presets and a 2D fallback.
- **Productivity and offline tools:** Station Finder, Command Mode, workflow graphs, receipts, local memory, recovery, classic desktop, local-file Dream Radio and Palm Court screensaver.
- **One active edition:** native Rust combines desktop tools and multiple spatial views. The legacy Electron and Godot features below describe the reference implementations; consult the [Rust parity list](docs/rust/PARITY.md) for what has actually been ported.

Essential tools remain available through conventional menus without game objectives. No account, paid subscription or cloud service is necessary for offline scripted workflows. Optional AI models need your own configured runtime or approved API access; scripted work is labelled not AI, and fictional scenery never represents unrecorded execution.

**Station Finder (Electron)** opens with **Find** or **Ctrl+K** (**⌘K** on Mac). Search by name, app code, landmark or crew role. Try `>mem` for Memory Archive, `#11` for the Backrooms or `@June` to inspect June if she is on your roster. Press Enter to open the selection, or choose **Show boarding card** to plan a train ride to its district. Your five most recent Finder destinations clear on world change or restart.

Try the [Brief foundry](docs/INDUSTRIAL_DISTRICT.md) in Electron under **Command Mode → Automation Plant**. Follow a brief through five agent tasks, inspect the split and merge on the conveyor map and decide whether to archive the result.

**Rust unification in progress:** [migration roadmap](docs/rust/ROADMAP.md) · [native preview guide](editions/rust/README.md). The previous editions are frozen for new features but remain available as references and recovery paths until verified cutover.

## Choose an edition

| Edition | What is available | Start here |
| --- | --- | --- |
| **Rust — unified (only active edition)** | Native preview with conventional tools, 2D and 3D views; feature and migration parity are incomplete. | [Native start guide](editions/rust/README.md) · [Parity](docs/rust/PARITY.md) |
| **Legacy Electron — Closing Shift (2D)** | The existing isometric desktop app and broadest feature set: persistent agents, project/receipt workflows, local memory, custom worlds, HR, crew quarters and more. | [Installation](docs/INSTALL.md) · [Development](docs/DEVELOPING.md) |
| **Legacy Godot 4.8 — isometric 2D** | Separate native preview with mall navigation, world tools, task board, permissions, identity exchange, HR and optional model chat. Full parity is still in progress. | [Godot port and controls](docs/GODOT-PORT.md) · `editions/godot` |
| **Legacy Godot 4.8 — 3D** | Separate source preview with first-person Archive 01, Central Atrium, Motor Court and Infinite City exploration, generated weather, stations and rooms, imported city layouts, local notebook and CORE observation desk (explicit snapshots or opt-in local observer). It renders and observes; it does not run models or own the agent runtime. Feature parity is incomplete. | [3D preview guide](editions/godot-3d/README.md) · `editions/godot-3d` |

Each legacy edition and the native preview have separate local profiles. Do not assume that profiles, features, plugins or model settings automatically transfer. Keep original profiles and use only reviewed copy-based migration. The legacy instructions below are historical and for fallback, not a new product roadmap.

The Electron edition includes a skippable first-launch **Arrival** and replayable **Employee Orientation** overlay. It is an atmospheric layer over the existing workspace, persists its preferences locally, labels fictional presentation separately from real status, and never gates essential work. An optional four-second **departure** plays only for **End shift and quit** in Settings; every other way of closing the app is immediate. See [Arrival, Departure, and Employee Orientation](docs/ARRIVAL_ORIENTATION.md) for implementation evidence and remaining milestones.

## What you can explore

- **Central mall / Nexus:** a twelve-district isometric colony, connected rooms and transit.
- **Agent workforce:** assign tasks, inspect real execution and receipts, manage teams and permissions, and use approved model requests. Scripted demos are explicitly labelled as not AI.
- **Multiverse:** SOMNIA (colony), AFTERHOURS (organizations), DEAD SIGNAL (technical research), CROSSROADS (creative work), ABYSSAL (evidence), POOLNET (focus), ETERNAL TRANSIT (rail), and HYPERNET (community catalog). These have different levels of implementation in the Godot preview; see the [roadmap](docs/multiverse/ROADMAP.md) and [development evidence](docs/multiverse/DEVELOPMENT_STATUS.md).
- **Personalization and simulation:** custom layouts and wings, crew portraits, fictional events, and a real-time local clock. Fictional activity is separate from actual work.
- **Integrations:** optional local Ollama, LM Studio and Magnitude, Claude/Claude Code and OpenAI-compatible model support where documented. Discord Rich Presence is opt-in and needs a registered application ID; it has not been verified with a real Discord client.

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

The app opens on the **colony map**: twelve numbered districts on floating islands around the Nexus, joined by walkways, two rail lines and a lift (the world design is in [WORLD_DESIGN.md](docs/dream-colony/WORLD_DESIGN.md)). Click a district, or pick it in the directory along the bottom, and the console shows what it holds: its tool (Command Mode, Plugin Store, Memory Archive and the rest), its rooms and its routes. The arrow keys move between districts, E goes inside, and C or the **Local view** button switches between the colony map and the floor itself. The **Overview** window lists what the map shows, with a legend and four layer switches (walkways, transit, service deck, hidden rooms; keys 1 to 4) that show or hide parts of the drawing and change nothing else. The **3D map** button (or V) draws the same colony as a space you can turn, tilt and zoom, with the same names, numbers, crew and rides on it; the flat map is what the app starts with until you choose otherwise, and what it keeps on a computer that cannot draw 3D or in a low-power session. Each district's console also shows its plan from the world design and a **Transit** picker: choose a stop, read the destination and the next interchange, and **Board** to ride the Violet Loop, the Glass Shuttle or the south lift there (T goes to the picker). A ride only moves the map's selection; no task waits for it. Click any avatar for its real job record, or an explicit idle state with one labelled line of off-duty story. **Crew Quarters**, in the Residential district, lists pairs with a completed review between them: save one as a suggestion for future reviews (it assigns nothing), and a shared scene at home and a room decoration come on offer as a simulation kept in the colony save. One optional story, **The missing Platform 13**, starts at the ticket booth in 12 Hypernet and is kept in the **Casebook** there: it is labelled fiction, reads no files, changes no clocks and runs no code, no task waits for it, and it can be put away at any time.

On the local floor the map fills the window and you look down on the colony like an overseer. Drag or use WASD to pan, the mouse wheel or + and − to zoom, and H to come back over the atrium. Click a tile or a colonist to open its inspect card; the arrow keys move the selection cursor a tile at a time, and E (or Go in on the card) enters a room at a doorway. The colonist bar along the top shows every crew member's job and lamp, and the bottom bar holds the room directory (keyboard-accessible direct travel) and the Command Mode, Colony, Overview and Console windows. **Stop All** pauses new dispatch and cancels the app's local model request. An independent Ollama process may take time to stop computing. You can still read existing receipts.

## Linux and Raspberry Pi 5

The ARM64 portable build includes an optional [Pi launcher](docs/RASPBERRY-PI.md#low-power-2d-launcher). Run `python3 liminal_pi.py` for a low-power session or add `--auto` to choose a profile at launch. You can enable the [app menu and desktop sign-in shortcuts](docs/RASPBERRY-PI.md#app-menu-and-desktop-sign-in) separately.

The app also runs on 64-bit Linux, x64 or arm64, which includes a Raspberry Pi 5 on Raspberry Pi OS 64-bit. From source: install Node.js 24 and git, then run `./setup-linux.sh` and `./start-liminal.sh`. A portable folder that needs no Node.js comes from `npm run package:linux`, or as the `linux-arm64` and `linux-x64` artifacts of the Linux workflow on GitHub. `LIMINAL_GPU=off` draws without the graphics card. The ARM64 build has hosted runner evidence. An owner-reported Raspberry Pi run on 28 December 2026 was successful, but its exact build and graphics preset were not recorded; reproducible physical-device, driver and memory testing remains open. Setup, troubleshooting (blank window on 16K-page kernels, sandbox permissions) and optional Ollama or Claude Code on the Pi: [docs/RASPBERRY-PI.md](docs/RASPBERRY-PI.md).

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

Outbox can independently apply a verified receipt in a temporary Git worktree with local Git installed. It never changes the original sample or another repository. **Time Machine** backs the active world up into one file, project files included, by hand or on a schedule, and brings back a file, a project or a whole world ([guide](docs/infinity/BACKUPS.md)).

**Maintenance** checks the databases, the runner, links, schedules, disk space and programs and offers named repairs. **Security Center** shows what each agent, plugin and part may do, every connection the app made, and secrets left in a project. If two starts in a row do not finish, the app offers **safe mode**: nothing runs by itself and nothing saved is changed. **Comfort and display → Performance profile** sets effects, map, city graphics and tasks at once in one choice, from very low power to workstation.

The [Workflow Graph guide](docs/WORKFLOW_GRAPH.md) covers the visual dependency editor, versioned plans, saved review gates, and local handoff draft export.

The station is an open world: walk out through the **Passage Gate**, or any doorway on the east and south sides, and keep going. The generated wings are part of the same floor, they stream in as you walk, and each one has a nook you can furnish, one at a time or a whole block of wings at once ([guide](docs/M4-passage.md)). Staff Tower can attach a locally previewed CLI transcript summary. Optional Academy enrollment adds three synthetic checker gates before promotion. Customer Service can also seal an approved receipt summary to an encrypted file for manual transfer; sharing a file never creates a receipt on the other end.

## Your room

Press **My room** in the dock for a private room of your own, in 2D, in 3D or in first person (**F**). **Decorate** gives you 100 pieces of furniture, walls, floors, light and furnished rooms to start from; everything can be recoloured, moved and undone. Sit down at the **PC** in it for a simulated desktop: chat with your AI agents (each message is an ordinary recorded task of that agent, or an approved crew chat), keep notes, draw pictures and hang them on your wall. The room belongs to its world and is in that world's backup. See [Your Room](docs/home/YOUR_ROOM.md).

## The Infinite City

Click **City** in the dock to explore a persistent 3D view of the same Electron application. A building opens a real tool where one exists; unimplemented locations say so.

![Actual Infinite City development capture: furnished room](docs/city/pictures/22-cinematic-room.jpg)

- **Explore:** twelve central districts and reproducibly generated outer blocks, first-/third-person, isometric, top-down and free camera, fast travel, subway, bus, monorail, lifts and optional fictional hidden passages.
- **Meet people:** passers-by look, wave, step aside, answer when you say hello and open umbrellas in the rain; pigeons go up and cars brake for you. They are scenery with written lines, not agents and not AI, and one switch turns it off.
- **Customize:** City Hall lets you place and restyle buildings, arrange furnishings, import checked static GLB models, choose homes and clothing for employees, and export layouts and building templates. Original modular assets are tracked in the [kit](docs/city/KIT.md).
- **See work:** recorded events drive agent poses, project/approval indicators and real usage overlays. Scenery and fictional events are labelled separately; idle agents do not pretend to run AI tasks.
- **Choose the look:** Cinematic adds procedural material relief, sun shadows, sky and cloud effects, lit streets and windows, reflections and atmospheric haze. Automatic and lower-cost presets, reduced effects, and the 2D map preserve accessibility. Native driver and actual GPU performance validation are still being measured; no AAA frame-rate claim.
- **Other editions:** the Godot 3D preview reads the same city contract and can load exported layouts, generate the matching sky and rooms, list stations and inspect explicitly imported task counts. Editing, watched rides, people and live agent work remain incomplete there.

[City guide](docs/city/GUIDE.md) · [Milestones and open gaps](docs/city/IMPLEMENTATION_ROADMAP.md) · [Performance evidence](docs/city/PERFORMANCE.md) · [Security design](docs/city/SECURITY.md)

## The Enterprise District

An AI business workspace built on the existing local agent runtime. Each world keeps its organization and data separate. The current Electron implementation includes:

| Workplace | Real tools |
| --- | --- |
| Executive Headquarters and HR | Organization identity and policies, employee profiles, training, autonomy and spending limits |
| Knowledge Library and Memory Bank | Scoped document shelves, prior revisions, retrieval records, retention and task-generated summaries |
| Planning Room and Approval Office | Objective decomposition into ordered tasks and a consolidated view of approvals |
| Model Lab and Workflow Hall | User-configured provider fallbacks, health checks and cron schedules |
| Sales Floor, Ledger and Campaign Desk | Local contact records and drafts, owner-entered financial records and labelled model-cost estimates, review and approval of campaign wording |

![Actual Electron Knowledge Library screen](docs/enterprise/evidence/knowledge-library.png)

These are development features, not a hosted business service. No contact outreach or campaign content is published by the application; provider credentials and live inference have their own authorization and validation requirements. The phases and limitations are tracked in the [Enterprise roadmap](docs/enterprise/ENTERPRISE_DISTRICT.md) and its [feature status](docs/enterprise/ENTERPRISE_DISTRICT_STATUS.json).

## Development status and release evidence

The project is **not yet a production-ready 1.0 release**. Use the [live GitHub Actions results](https://github.com/crabmane/liminal-os/actions), [Multiverse roadmap](docs/multiverse/ROADMAP.md), [development status](docs/multiverse/DEVELOPMENT_STATUS.md), and [release checklist](docs/RELEASE_CHECKLIST.md) to distinguish implementation from verified packaging and remaining work.

As of 29 December 2026, the Electron source candidate is **0.50.0**. Recent work merged to `main` includes the Infinite City foundation and later city features ([#260](https://github.com/crabmane/liminal-os/pull/260), [#266](https://github.com/crabmane/liminal-os/pull/266), [#269](https://github.com/crabmane/liminal-os/pull/269)), Enterprise District organization and workforce ([#259](https://github.com/crabmane/liminal-os/pull/259)) and knowledge, planning, scheduling and business desks ([#264](https://github.com/crabmane/liminal-os/pull/264)), and additional Cinematic rendering work ([#270](https://github.com/crabmane/liminal-os/pull/270)). The latest merged code is not a verified stable release; review the [exact-commit CI results](https://github.com/crabmane/liminal-os/actions).

Open work is **not shipped**: OLED burn-in mitigation ([#261](https://github.com/crabmane/liminal-os/pull/261)), Godot Station Finder ([#258](https://github.com/crabmane/liminal-os/pull/258)), contrast evidence ([#255](https://github.com/crabmane/liminal-os/pull/255)) and the secure System Update Center ([#227](https://github.com/crabmane/liminal-os/pull/227)). These links report their actual review and merge status. Discord Rich Presence ([#32](https://github.com/crabmane/liminal-os/issues/32)) is opt-in and real client verification remains open.

**Still open:** full Electron–Godot parity, cross-edition migration/recovery, broader integrations and authorized live models, 3D parity, repeatable native installation, real-device graphics and accessibility measurements, security review, signed/notarized packages and release acceptance. Hosted checks are not equivalent to all hands-on installations. No claim of live paid-provider inference is made from synthetic fixtures.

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
