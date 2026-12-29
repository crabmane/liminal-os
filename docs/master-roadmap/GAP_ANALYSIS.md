# Gap analysis

Read on 2026-12-28 against commit `af44e05` (version 0.48.1). A newer and finer reading, by feature, is [Project Infinity: progress](../infinity/PROGRESS.md). The master prompt asks for this before any feature work.
Each row was settled by opening the source file it names, not by a README. "Implemented" means the code runs in the
app and has tests; it does not mean the acceptance gate in `ACCEPTANCE.md` was passed on real hardware.

Words used: **implemented**, **partial**, **missing**, **blocked** (needs an account, a device, a key or a decision by the
owner), **not applicable** (a standing rule of the repository rules it out). "City" and "Enterprise" name the two builds
that own a row now: the Infinite City and the Enterprise District. Rows they own are not built from this list.

## The 32 categories

| # | Category | State | What is there | What is not |
|---|---|---|---|---|
| 1 | Personal AI | partial | Local and cloud agents with approvals and a token cap (`src/harness/providers.js`, `runner.js`); local model list and chat (`src/core/ollama.js`); which installed models fit this computer, and a measured speed (`src/core/model-fit.js`, `src/desktop/local-models.js`) | Routing by fit, voice, vision, embeddings |
| 2 | Agents | partial | Teams, sub-tasks, professions, retries, human approval (`runner.js`, `hr.js`, `office.js`) | Reputation from evidence, cloning, conflict resolution, execution replay |
| 3 | Memory archive | partial | Four layers, keyword search, versions, sources, export, import, deletion (`src/harness/memory.js`) | Meaning-based search, graph, expiry, contradiction detection, encryption at rest |
| 4 | Infinite City | City | Colony map and districts (`src/ui/colony-map.mjs`) | See `docs/city` on that branch |
| 5 | Procedural worlds | City | Deterministic floor and shift seeds (`src/core/layout.js`, `shift.js`) | Endless generation, streaming |
| 6 | Living Hypernet | partial | Schedules, relationships, factions, simulation labels (`src/core/colony.js`, `crew-life.js`) | See `docs/multiverse/LIVING_HYPERNET_STATUS.json`: 1 of 18 gates complete |
| 7 | Multiverse | partial | Separate worlds, backup, carry between editions (`src/core/multiverse.js`, `docs/multiverse/`) | No phase exit is claimed yet |
| 8 | Enterprise | Enterprise | Departments, hiring, usage ledger (`src/harness/hr.js`, `economy.js`) | See the Enterprise District's own audit |
| 9 | Business builder | Enterprise | None | All of it |
| 10 | Project management | partial | Projects, tasks, checks, reports (`src/harness/desktop.js`, `devtools.js`) | Board, timeline, risk register, time tracking |
| 11 | Development district | partial | Project files, fixed checks, commits, patch export (`src/harness/devtools.js`) | Editor, debugger, terminal (a shell needs isolation from the operating system first) |
| 12 | Game studio | missing | Studio templates only (`src/core/ecosystem.js`) | All real tooling |
| 13 | Desktop | partial | Station Desktop windows, Station Finder on Ctrl K, comfort settings (`src/ui/desktop-panel.mjs`, `station-finder.mjs`, `comfort.mjs`) | Snapping, file manager, notes, reminders, clipboard, macros |
| 14 | Homelab | blocked | Worker computers (`src/harness/workers.js`) | Every named service needs a real server and credentials to test against |
| 15 | Hardware | partial | Processor count, memory, load, the app's own processes (`src/core/telemetry.js`); graphics cards, their memory where the driver reports it, free disk space (`src/core/graphics.js`) | Temperatures, power, network, battery; graphics memory on Intel, Apple and Windows AMD cards |
| 16 | Remote access | partial | Token-guarded local API and enrolled workers (`src/harness/server.js`, `worker-cli.js`) | Pairing over the internet, sync, phone companions |
| 17 | Graphics | partial | Two Godot editions with weather and lighting (`editions/godot-3d`) | See `PHOTOREALITY.md`, remaining work |
| 18 | Themes | partial | Plugin themes with a readability check (`src/harness/plugins.js`, `scripts/accept-ui.js`) | The full set of named themes |
| 19 | Cinematics | partial | Arrival, orientation, departure, idle atrium (`src/ui/cinematic.mjs`, `departure-scene.mjs`, `idle-court.mjs`) | Departure in the Godot editions, photo mode, camera director |
| 20 | Dream Radio | partial | Ten genres played from files you pick each session (`src/ui/dream-radio.mjs`) | Remembered folders, internet radio, streaming services, sleep timer |
| 21 | Social and recreation | partial | Crew quarters, casebook, worlds (`src/core/layout.js`, `case-panel.mjs`) | Multiplayer, stream chat |
| 22 | Architecture | partial | One harness store with a window, a CLI and an API (`src/harness/index.js`) | The Godot editions keep their own store; carrying is by file |
| 23 | Security | partial | Scoped tools, bound approvals, plugin permissions, Stop All, masking (`src/harness/tools.js`, `plugins.js`), sealed activity record | Encrypted backups, isolation of plugin code |
| 24 | Performance | partial | Low power profile, repeatable benchmarks (`src/core/display.js`, `docs/BENCHMARKS.md`) | Measured targets on named hardware |
| 25 | Distribution | partial | Repeatable archives for five systems, upgrade rehearsals, a release workflow (`scripts/`, `.github/workflows/`) | Installers, signing, signed updates (pull request 227) |
| 26 | SDK | partial | Plugin manifests, versions, permissions, rollback (`src/harness/plugins.js`, `plugin-host.js`) | Signed packages, more extension kinds |
| 27 | Digital twin | partial | Server Room reads the real machine (`src/ui/server-panel.mjs`) | The buildings do not follow the readings |
| 28 | Dream Engine | missing | None | All of it |
| 29 | Night Shift | partial | Daily and repeated workflows with an archived report (`src/harness/automation.js`) | A morning summary of the night |
| 30 | Mission control | partial | Command desk, approvals, usage (`src/ui/command-panel.mjs`) | Briefings |
| 31 | Civilization laboratory | partial | Labelled colony simulation (`src/core/colony.js`) | Separate experiments that can be compared |
| 32 | LIMINAL LABS | partial | CLOSING SHIFT is the desktop app; AFTERHOURS and a Midnight Bureau folio exist (`editions/godot/src/afterhours.gd`, `docs/multiverse/LIVING_HYPERNET.md`) | Most of the other listed names have no world behind them |

## The 100 features of the Next Frontier prompt

| Features | State | Evidence or reason |
|---|---|---|
| 1, 2, 4 screen capture, reading text from pictures, meeting transcription | missing | No source. Each needs explicit consent and a model or a system permission |
| 3, 9 activity and session history | partial | Every event is kept with its task (`src/harness/events.js`); there is no search over events |
| 5 meaning-based memory search | partial | Keyword search only, by design (`src/harness/memory.js`, first comment) |
| 6, 40 knowledge and research graphs | missing | No source |
| 7 daily summaries | partial | A daily workflow can write and archive one; none is built in |
| 8 memory tags | missing | No column or field |
| 10 retention, export, deletion | partial | Export, import and real deletion exist; no expiry |
| 11 visual workflow editor | partial | Steps are edited as a list and shown as a floor (`src/ui/automation-panel.mjs`); not drag and drop |
| 12, 16, 18, 19 schedules, conditions, retries, human approval | implemented | `src/harness/automation.js` |
| 13 event triggers | partial | One event: a task in the project finishes |
| 14, 15 webhooks and a connector framework | missing | Enterprise plans connectors; the app opens no public port |
| 17 durable background work | partial | Runs are stored and continue after a restart; nothing runs while the app is closed |
| 20 versions and templates | implemented | Versions, recovery of an older plan, built-in and plugin templates |
| 21, 22 skills and instruction packages | partial | Checked registry, in memory only (`src/core/skill-registry.js`); instruction packages (`src/core/ecosystem.js`) |
| 23, 24 evaluations and benchmarks | partial | Fixed academy cases (`src/core/academy.js`); the Server Room measures one installed local model's speed (`src/desktop/local-models.js`); no comparison across tasks |
| 25, 27, 29, 30 prompt versions, datasets, arena, recommendations | missing | No source |
| 26, 28 specializations and history | partial | Professions and task history per employee (`src/harness/hr.js`, `office.js`) |
| 31, 32, 34, 35, 37, 38 internet research | missing | Agents have no internet tool; that is a deliberate limit today |
| 33, 36, 39 citations, offline collections, reports | partial | Sources on every memory, imported documents, archived reports |
| 41, 42, 49 permissions, plugin manifests, emergency stop | implemented | `tools.js`, `plugins.js`, Stop All in `runner.js` |
| 43 sandboxed tools | partial | Separate process with a permission list; no isolation by the operating system (`docs/dream-colony/SECURITY_REVIEW.md`, finding 1) |
| 44 system key storage | not applicable | Keys come only from environment variables (`AGENTS.md`) |
| 45 tamper-evident audit | partial | Events are hash-chained and compared once per app run (`src/core/record-seal.js`); someone who can rewrite both the record and its seal is caught only by a code kept elsewhere |
| 46 dependency scanning | partial | The release check refuses any runtime package; the audit is a release step done by hand |
| 47, 48 suspicious activity and quarantine | partial | Skills are quarantined; the patrol gets its numbers typed in |
| 50 incident recovery | implemented | Backup, restore and a drill (`src/core/multiverse.js`, `npm run drill`) |
| 51, 53 processor and memory | implemented | `src/core/telemetry.js` |
| 52, 54, 60 graphics card, storage, detection | partial | The Server Room lists cards, measured graphics memory on NVIDIA and on AMD under Linux, and free disk space (`src/core/graphics.js`); no drive health |
| 55, 56, 59 network, scheduling by resources | missing | Not read anywhere |
| 57 power profiles | partial | Display and movement only |
| 58 worker discovery | partial | Workers are enrolled by hand with a code |
| 61 apartments | implemented | Crew quarters |
| 62 personal assistants | partial | Any agent can be chatted with |
| 63, 64, 67, 69 reminders, calendar, local voice, routines | missing | No source |
| 65, 66 smart home | blocked | Needs a Home Assistant server and a token |
| 68, 70 sync and remote access | partial | World files are carried by hand between editions |
| 71 to 79 creative production | missing | Enterprise plans the creative studio; generators need a local server or a paid account |
| 80 project versions | partial | Commits to the project's own repository |
| 81 command palette | implemented | Station Finder, navigation only |
| 82, 83, 85, 87 universal search, own shortcuts, macros, deep links | missing | No source |
| 84 workspace profiles | partial | Separate worlds |
| 86, 89 notifications and one inbox | partial | Approvals are counted on the desk; the Station Board sends optional desktop notices, not yet seen on a real desktop; no single inbox |
| 88 artifacts | implemented | Reports, patches and archives with their source task |
| 90 model routing | partial | Each agent names its provider; nothing chooses for you |
| 91 departments | implemented | `src/harness/hr.js` |
| 92 agent to agent work | partial | A lead hands sub-tasks to its team |
| 93, 95, 97 department budgets, economy, performance reports | Enterprise | Usage ledger exists (`src/harness/economy.js`) |
| 94 workload balancing | partial | One task per agent, a few at once, by priority |
| 96, 98, 99, 100 proposals, joint work, history, policies | partial | Shift proposals, mixed providers in one team, stored events, fixed policies in code |

`focus-cave`, `quest-board`, `black-box`, `post-office`, `activity-heatmap` and `mall-hours` in `src/core` had tests and
no screen until the Station Board.

## What is built next from this list, in order

1. **Local model fit** (categories 1 and 15; features 52, 54, 60 and part of 24): the first priority in `ROADMAP.md`. Built; not yet tried on a real graphics card.
2. **Station tools fed by real events** (features 86 and 89, and the modules without a screen). Built as the Station Board; desktop notices not yet seen on a real desktop.
3. **Sealed activity record** (feature 45; category 23). Built; its limits are in [Build status](../BUILD_STATUS.md#record-seal).
4. **Departure** (category 19). Built in the Electron edition; the Godot editions have none. See [Departure](../ARRIVAL_ORIENTATION.md#departure).

Everything else stays open here with its state. The roadmap itself says not to ship every experimental feature in one
release, so the next stable release names these gaps instead of waiting for them.
