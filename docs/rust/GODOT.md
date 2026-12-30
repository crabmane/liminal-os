# What the Godot editions have that the native edition has to know

Every `.gd` file of `editions/godot` (2D) and `editions/godot-3d` (3D), one line each. The kinds are:

- **a** the same thing as a desktop file that the native edition already has; the line names it and the difference.
- **b** only in Godot. Its rules and saved data go into `editions/rust/crates/worlds`.
- **c** a picture or a screen. The last column names the part of the app that shows it, once it is ported.
- **d** engine glue, or a check, that needs no counterpart.

The last column says where it stands: **ported** means rules and saved data, checked with translated tests and recordings from the official Godot 4.8 editor (`editions/rust/godot-cases`). A file that is not ported yet is described from its own header, its constants and `docs/GODOT-PORT.md`; the difference named for it is to be checked when it is ported.

The Rust workflow records all 12 groups with `TZ=UTC` and compares their bytes with `editions/rust/cases/godot-*.json`. Use UTC locally too, because the recorders compare the current run’s timestamps against a UTC interval. The Rust test `cargo test --locked -p liminal-worlds --test recorded` from `editions/rust` requires every registered group to be present and nonempty.

## What each edition saves

| Edition | Where | What |
|---|---|---|
| 2D | `user://colony-v1.json` | The whole profile: one JSON object, `version` 1, at most 1 MiB, one line, keys in the order of their code points. Sections are listed in `profile.gd`; `crew_teams`, `casebook`, `guide_checks` and others are there only once they are used. Unknown sections are kept. |
| 2D | `colony-v1.json.writer/` | A folder with a file `owner`: the app or worker that may write. One that was cut off leaves it. |
| 2D | `recovery-<24 hex digits>/profile.json` | A copy of the profile with dispatch paused and no saved approval. |
| 2D | `<name>-report-<24 hex digits>/`, `electron-memory-<24 hex digits>/` | Reports, copies of cleared rows and exports, each in a new folder. |
| 3D | `user://archive-preview-v1.txt` | One note, plain text, at most 8 KiB. |
| 3D | `user://traveler-v1.json` | Who is signed in: `liminal-3d-traveler/1`, an ID and a name. |

The two editions have separate user folders and share nothing by themselves. Numbers in the 2D profile keep about fourteen digits, and every number is a decimal once it was read again: `1` comes back as `1.0`. The native edition reads a **copy** and never writes a Godot profile. What it keeps of these worlds itself is `railway.json` in the folder of each of its own worlds, with the same text and limits (`src/railway.rs`); a copy of a Godot profile can be taken into it on the Railway screen, with its worker approval removed and its task board paused. The Time Machine does not back that file up yet.

## What a person would notice

- The 2D edition is one mall with a train to seven worlds. A ride takes twelve real seconds and has a ticket that can be cancelled; the desktop has rooms and a district map, and no such journeys.
- Community rooms are walked in, have doors and notices, and travel as one text of at most 6 KiB. The desktop shares worlds in another format; neither reads the other's.
- Sub-agents number at most 16, report to June, Kit or Moss or to each other, and are not the harness's agents. A crew file carries the ID and the name between the editions, nothing else.
- The colony simulation, casebook, research lab, crew life, wings, guide checks and workflows are smaller forms of the desktop's. Same samples and words, fewer places to use them.
- One request to a model at a time, each approved by itself, with a daily count for each provider. No shell, no tools, no background work.
- The 3D edition is a place to look at: notebook, traveler card, city, a cargo ride that keeps no score. It starts no work.

## 2D: `editions/godot/src`

| File | Kind | What it is | In Rust |
|---|---|---|---|
| `abyssal.gd` | b | Citations: a line of a chosen note or file with its hash and the person's own judgement | **ported** `abyssal.rs`; a report is a text, no file is written |
| `abyssal_panel.gd` | c | Its screen; also reads a long file in parts | **ported** `src/panels/rail/abyssal.rs`; a file is given by its typed path, and a report is copied, not saved as a file |
| `afterhours.gd` | b | Handoffs between departments, linked to tasks; at most 48 rows, reports | **ported** `afterhours.rs`; a report or a copy is a text, no file is written |
| `agent_policy.gd` | b | Switches that deny a crew member a provider or a tool, with a log of 48 changes | **ported** `agent_policy.rs` |
| `approved_handoff.gd` | b | One saved approval for a worker without a window, good for ten minutes | **ported** `approved_handoff.rs`: makes one and judges one; nothing carries it out |
| `atlas.gd` | b | Twelve districts, three services, the way with fewest stops; light of the hour | **ported** `atlas.rs` |
| `board_clearing.gd` | b | Takes finished tasks off a full board after saving a copy | **ported** `board_clearing.rs`; the copy is a text, no file is written |
| `brush.gd` | d | Collects shapes into one list for the canvas | `Brush` in `src/rail_art.rs` |
| `casebook.gd` | a | `core/casebook.rs`; the scene is shown whole, June always lends the voice, the ending marks no map | **ported** `casebook.rs`: nothing in the scene is timed, June always lends the voice, the ending marks no map |
| `casebook_panel.gd` | c | Its screen | the desktop's screen is here, `src/panels/case.rs`; the records of a Godot profile are not merged into it |
| `colony.gd` | a | `core/colony.rs`, smaller; ticks of 30 seconds, at most 120 after an absence; lives inside the profile | **ported** `colony.rs`: ticks of 30 seconds, 120 after an absence, three crew and up to sixteen guests, a task or a reply is heard of once; no model is told of moods |
| `colony_art.gd` | c | Twelve small buildings of the map | **ported** `src/rail_art.rs`; a glow is a fan of 24 slices, not a texture |
| `colony_panel.gd` | c | Screen of the colony and the factions | the desktop's screen is here, `src/panels/colony.rs`; the records of a Godot profile are not merged into it |
| `community_art.gd` | c | Pieces of a community room | **ported** `src/rail_art.rs` |
| `community_layout.gd` | b | A room as a grid of letters: walls, furniture, doors, notices; which are refused | **ported** `community_layout.rs` |
| `community_room.gd` | c | Walking in such a room | **ported** `src/panels/rail/rooms.rs`; the walker steps at once to where they are sent |
| `concourse.gd` | b | Platform 13 service concourse, proposed and not canon: a fixed place to walk | **ported** `concourse.rs`: zones, the way between two cells, the signs and what they say; drawn by `src/rail_concourse.rs` |
| `concourse_art.gd` | c | Its pieces | **ported** `src/rail_concourse.rs`, with the screen `src/panels/rail/concourse.rs`; the walker steps at once |
| `crew_card.gd` | b | Reads and writes a crew file, `liminal-identity/1`: IDs and names only | **ported** `crew_card.rs`: reads a desktop crew file and makes the text of one; saving it is left out |
| `crew_chat.gd` | b | One request to one provider, kept for five turns, never sent again by itself | not yet; nearest are `core/crew_chat.rs` and `harness/providers.rs` |
| `crew_life.gd` | a | `core/crew_life.rs`; names only, at most 60 friendships, touches no task | **ported** `crew_life.rs`: 60 friendships, only with somebody on the crew now, the hour is the device's |
| `crew_life_panel.gd` | c | Its screen | the desktop's screen is here, `src/panels/crew.rs`; the records of a Godot profile are not merged into it |
| `crew_memory.gd` | b | Per crew member references to notes, never sent anywhere | **ported** `crew_memory.rs` |
| `crossroads.gd` | b | A writing notebook: drafts, published canon and which characters know it | **ported** `crossroads.rs` |
| `crossroads_panel.gd` | c | Its screen | **ported** `src/panels/rail/crossroads.rs` |
| `custom_crew.gd` | b | At most 16 sub-agents, staff files and who reports to whom | **ported** `custom_crew.rs` |
| `dead_signal.gd` | b | Counts four fixed text patterns in chosen notes and files; a report holds no text | **ported** `dead_signal.rs`; choosing the files is not in it |
| `dead_signal_panel.gd` | c | Its screens, and taking files from one chosen folder | **partly** `src/panels/rail/dead_signal.rs`: one note, a pasted text, up to eight files of a typed folder. Not here: searching that folder for words |
| `demo_check.gd` | b | The bundled Arcade link check: one fixed answer, no file read | **ported** `demo_check.rs` |
| `discord_status.gd` | a | The desktop's `presence.js`, which is not in Rust yet either; off until turned on, fixed texts only | |
| `electron_memory.gd` | b | Exports one note as `liminal-memory/1` for the desktop | not yet; the reader belongs to the harness |
| `exact_text.gd` | b | JSON that every reader takes, and characters that cannot be seen | **ported** `exact_text.rs`; writing files is left out |
| `factions.gd` | a | `core/colony.rs` (factions); a colony has none until the person forms them | **ported** `factions.rs`: none until the person forms them, saved beside the colony, a name holds nothing that cannot be seen |
| `floor.gd` | c | The mall floor as it is walked | |
| `floor_art.gd` | c | Its pieces | **partly** `src/rail_art.rs`: the walker, the night sky, the bench, the fern and the parcels, which a community room uses |
| `guide_check.gd` | a | The sample check of the desktop's `shift.js` (`core/sample.rs`); three samples, nothing read or changed, at most 12 kept | **ported** `guide_check.rs`: three fixed samples, twelve checks, only the sample and the chosen guide are saved; a patch is a text, no file is written |
| `guide_check_panel.gd` | c | Its screen | not yet |
| `guide_flow.gd` | a | `core/workflow_graph.rs`; only for the sample checks, 5 to 12 steps, at most 20 recipes | **ported** `guide_flow.rs`: only the samples run, 5 to 12 steps, 20 recipes, a run keeps the decision alone; a draft is a text |
| `guide_flow_panel.gd` | c | Its screen | not yet |
| `guide_night.gd` | a | The night shift of `shift.js`; only while the app is open, a night more than 15 minutes late is missed | **ported** `guide_night.rs`: only while the app is open, a late night is missed and not made up for, twelve wait and twelve are kept |
| `guide_night_panel.gd` | c | Its screen | not yet |
| `hand_down.gd` | b | A lead passes a queued task to somebody who reports to them | **ported** `hand_down.rs` |
| `liminal_core.gd` | d | Holds the profile, queue and requests for the life of the app; its rules are in the files above | |
| `local_report.gd` | b | Writes one reviewed report into a new folder | left out: it only writes a file; the reviewed text comes from `afterhours.rs`, `team_report.rs` and the others |
| `map.gd` | c | The district map | **ported** `src/rail_view.rs`: the map and its four layers; the ride between districts is the Colony map's |
| `multiverse.gd` | b | Where each traveler is, rides, the journal of three SOMNIA sites; keeps what a newer build wrote | **ported** `multiverse.rs` |
| `offline_worker.gd` | d | Command line: runs one fixed check | |
| `painted_text.gd` | d | Writes a line on a canvas and notes it for the contrast check | |
| `poolnet.gd` | b | Focus sessions by the clock, a desk and a volume | **ported** `poolnet.rs` |
| `poolnet_panel.gd` | c | Its screen and sounds | **ported** `src/panels/rail/poolnet.rs`, without the sound of the ventilation: this app plays none |
| `portraits.gd` | c | Crew portraits | not yet |
| `profile.gd` | b | The profile file and its safety rules | **ported** `profile.rs`; reads a copy, keeps the text it would write |
| `profile_lease.gd` | b | One writer at a time | **partly**: whether a profile is in use; taking and stopping a lease are left out |
| `providers.gd` | a | `harness/providers.rs`; five fixed addresses, one request form each | |
| `rail_desk.gd` | b | A desk on the train: a page of words for each traveler | **ported** `rail_desk.rs` |
| `recovery_check.gd` | b | Says whether a chosen file is a paused recovery copy | **ported** `recovery_check.rs`; it only reads the chosen file |
| `reply_wait.gd` | b | Four limits for one reply: 2, 5, 10 or 30 minutes | **ported** `reply_wait.rs`; how long the app waits, never sent |
| `research.gd` | a | `core/colony_research.rs`; kept inside the profile | **ported** `research.rs`: only which result was made and kept is saved, no time is measured |
| `research_panel.gd` | c | Its screen | the desktop's screen is here, `src/panels/research.rs`; the records of a Godot profile are not merged into it |
| `runtime_status.gd` | d | Command line: prints a summary | |
| `scoped_text.gd` | b | Reads one chosen file or the names in one chosen folder, and says why not | **ported** `scoped_text.rs`: one file, a file in parts, one folder, the folders below it, and the search |
| `server_room.gd` | b | Numbers measured when the page is opened; nothing saved | **ported** `server_room.rs`: the page's words and the saved counts; the machine's numbers are given by whoever draws the page |
| `session_capture.gd` | a | `core/session_import.rs`; counts only, not attached to a staff session | **ported** `session_capture.rs`: the same counts as the desktop's, held to the shared `capture-parity.json` |
| `session_capture_panel.gd` | c | Its screen | **ported** `src/panels/rail/capture.rs`; the file is given by its typed path |
| `somnia.gd` | b | Outposts planned from a seed, and who was put where by hand | **ported** `somnia.rs` |
| `somnia_life.gd` | b | A made-up day at the outpost: a routine for each room and three supplies | **ported** `somnia_life.rs` |
| `somnia_panel.gd` | c | Its screen | **ported** `src/panels/rail/somnia.rs`, with the field journal; queueing a follow-up is left out, its board is only read |
| `spoken.gd` | d | What a screen reader is told of a painted view | |
| `station.gd` | c | Every page and the window | **partly** `src/panels/rail/network.rs` and `desk.rs`: the World Directory with its tickets, plans and journey log, and the carriage desk; `afterhours.rs`: departments, briefs, linked tasks, handoffs and the operations report, without queued follow-ups, clearing handoffs or typed expenses |
| `team_report.gd` | b | What each lead's team has on the board, counted | **ported** `team_report.rs`; the report is a text, no file is written |
| `told_scroll.gd` | d | A scrolled panel that a screen reader gets whole | |
| `typed_expenses.gd` | b | Costs typed in from bills, exact decimals, one currency at a time | **ported** `typed_expenses.rs` |
| `usage_ledger.gd` | b | Requests a day for each provider and the tokens they reported | **ported** `usage_ledger.rs` |
| `wing_buildings.gd` | a | `core/construction.rs`; one building in a wing, at most 64 | **ported** `wing_buildings.rs`: six kinds, no price or material, one in a wing, 64 in all |
| `wings.gd` | a | `crates/station`; one seed, one wing at a time, at most 256 nooks | **ported** `wings.rs`, drawn by `crates/station`: one seed, 256 nooks inside the profile, bulk changes with one undo; the drawing is left out |
| `wings_panel.gd` | c | Its screen | not yet |
| `workbench.gd` | b | The task board: at most 64 tasks, fixed recipes, an approval for each run | **ported** `workbench.rs`; a model task only changes its state, no request is made |
| `worker_once.gd` | d | Command line: starts `worker_run.gd` from the source tree | |
| `worker_run.gd` | d | Runs one approved task without a window | |
| `world_art.gd` | c | The seven worlds | **ported** `src/rail_art.rs`, shape for shape |
| `world_bundle.gd` | b | A package and its room in one text; preview, install, export | **ported** `world_bundle.rs` |
| `world_packages.gd` | b | The catalog of community packages, at most 20, and what they need | **ported** `world_packages.rs` |
| `world_packages_panel.gd` | c | Its screen | **ported** `src/panels/rail/rooms.rs`; a file is named by its path, no file dialog |
| `world_registry.gd` | b | Eight worlds and the lines to ETERNAL TRANSIT | **ported** `world_registry.rs` |
| `world_window.gd` | c | The picture of the world somebody is in | **ported** `src/rail_view.rs` |
| `../addons/sealed_export/plugin.gd`, `seal.gd` | d | Seals what an export of the app contains | |

The files under `editions/godot/tests` are all **d**. What they assert of the ported files is in `crates/worlds/tests/*_by_hand.rs` and `by_hand.rs`, each with its source; where the desktop and that edition share recorded answers (`tests/fixtures/*-parity.json`), the port is held to the same file.

## 3D: `editions/godot-3d`

| File | Kind | What it is | In Rust |
|---|---|---|---|
| `archive.gd` | c | The first room, its panels and the notebook; the rules of the note (8 KiB, an explicit save) are **b** | **on the screen** in `editions/rust/src/rooms3d` (the view “3D rooms”): the room, the notebook, the traveler card, the directory and the CORE report. The note and the card are kept in this edition's own profile, folder `rooms-3d`; a Godot 3D note or card is brought in from a typed path and only read. Left out: asking a running desktop for its counts, since this app has them in its own records |
| `atrium.gd` | c | The mall concourse | **on the screen** in `editions/rust/src/rooms3d`, every box where the original has it |
| `city.gd` | c | The Infinite City as it is walked | the app's own city (`editions/rust/src/city_view.rs`) is walked in its place, with working doors, platforms and rides. What only this file had is there too: a layout is walked for one visit without being kept, from the directory of the 3D rooms. Left out: an imported CORE report does not light the tower, since the city lights it from this app's own tasks |
| `city_furniture.gd` | a | `city/furnish.rs`; checks one room when it is entered | **ported** in `city_gen.rs`: `crates/city` does it; an arrangement that does not work leaves the whole room as it was |
| `city_gen.gd` | a | `city/generate.rs`; reads a `liminal-city/1` layout and never writes one | **ported** `city_gen.rs`: which layouts it takes and why not, and a room that stays as it was; blocks, rooms, stations and skies are `crates/city`'s |
| `core_snapshot.gd` | b | Reads a task summary or trace that a runtime wrote, version 1, and refuses anything else | **ported** `core_snapshot.rs` |
| `freight.gd` | b | Roofline Express: a cargo ride over the roofs; cargo and time last for the visit | **ported** `freight.rs`: how the shuttle moves and lands, and what is told; **on the screen** in `editions/rust/src/rooms3d`, with its keys, the lit pad and the small map |
| `motor_court.gd` | c | A courtyard with its own camera | **on the screen** in `editions/rust/src/rooms3d`: the court, the walk, the tour, Still and the rain, which is scenery. The weeds and branches fall as this edition's random numbers have them. Left out: lamps that light what is near them, shadows, glow, the wet and worn surfaces, the list of picture qualities, and the weather request |
| `road_weather.gd` | b | One weather request at a time, only when turned on for this visit | **ported** `road_weather.rs`: which sample may be shown; the request is left out, and the court says that its rain is simulated |
| `traveler.gd` | b | Signs in one traveler from a crew file: the ID and the name | **ported** `traveler.rs`; the 3D rooms write the card in this edition's own profile and remove it when the traveler signs out |
| `smoke.gd`, `smoke_atrium.gd`, `smoke_city.gd`, `smoke_core_live.gd`, `smoke_core_snapshot.gd`, `smoke_traveler.gd` | d | Checks | |

What the checks assert of the ported rules is in `crates/worlds/tests/preview_by_hand.rs`. `record_preview.gd` loads three of these files from beside the 2D project, since they need nothing else of theirs.

## What the port changed

- `profile.gd`: nothing is written. `Profile::saved` is the exact text that edition would have saved.
- A report, a copy, a patch, a draft or an export is a text that is returned, or a check named `may_save…`; saving it as a file is left out, and so is everything that would send, run or start something.
- A number too large for a decimal is refused; the engine reads it as infinite.
- `gd.rs` holds what the engine does with numbers, JSON, sorting and texts, and `classes.rs` its Unicode classes. Both are written from knowledge of the engine, not from its source in this repository, until `cases/godot-engine.json` is recorded.
