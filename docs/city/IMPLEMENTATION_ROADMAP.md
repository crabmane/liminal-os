# The Infinite City: implementation roadmap

The owner's brief (2026-12-25) asks for a persistent, explorable 3D city that works as a spatial
operating environment for LIMINAL OS. This file is the plan and the ledger for that work. It adds to
the binding documents and replaces none of them: [AGENTS.md](../../AGENTS.md),
[Living Hypernet](../multiverse/LIVING_HYPERNET.md) (the city is its Phase 6 and part of Phase 7),
[Godot 3D gates](../multiverse/GODOT_3D_ROADMAP.md) and both threat models.

A milestone is **verified** only when its acceptance checks ran green and the result is recorded here
with the command that produced it. Nothing here is a release. Publishing is the owner's step.

## M0. Repository audit (2026-12-28, main `a246389`, v0.48.1)

Baseline on Linux x64: `npm test` ran 664 tests, 663 passed, 1 skipped by design.

| What exists | Where | How the city uses it |
| --- | --- | --- |
| Authoritative agent runtime: agents, departments, projects, tasks, approvals, memory, workflows, plugins, workers, typed persisted events | `src/harness/` (`harness.db`, 10 migrations) | Read only. Every character, light and board in the city is drawn from `harnessState` and the live event stream. The city adds no migration and no second runtime. |
| Twelve-district colony map, transit planner, layers | `src/ui/colony-map.mjs` | Stays as it is. Each city building opens the same panels (`openPanel`). The map and the city are two views of one app. |
| Generated wings, nooks, furnishings | `src/core/layout.js` (`housing.db`) | The city's saved edits live in the same file, in tables named `city_*`. One spatial store per world, covered by the existing world backup. |
| Eleven building kinds that each open a real panel | `src/core/construction.js` | Same rule for the city: a building is a way in, never a fake capability. Kinds are carried over into the city's type registry. |
| Measured device telemetry, token usage | `src/core/telemetry.js`, `Harness.usage()` | Technology district readouts. A value the platform does not report shows as unknown. |
| Opt-in weather with rounded coordinates | `src/core/weather.js` | City weather reuses it. Offline it is a labelled simulation on the device clock. |
| Plugin SDK 1.0.0 (data-only contributions, sandboxed tools) | `src/harness/plugins.js`, `docs/PLUGIN_SDK.md` | Plugins may contribute building types as data. No plugin code runs in the window. |
| Unprivileged window, one allowlisted IPC entry, strict CSP | `src/desktop/main.js`, `preload.js`, `src/ui/index.html` | City operations are added to that allowlist with validated arguments. The renderer gets no file, shell or network access. |
| Godot 3D preview: Archive, Atrium, Motor Court, Roofline Express, strict snapshot import, opt-in observer | `editions/godot-3d/` | The city is one more place reached from the Mall directory. It reads the same contract and never shares a profile. |
| Zero runtime npm packages; reproducible archives; licence audit | `scripts/release-check.js` | The city ships no third-party runtime code. See the renderer decision in [CITY_DESIGN.md](CITY_DESIGN.md). |
| Hosted CI on Windows, Linux x64/arm64, macOS, Godot | `.github/workflows/` | City tests run inside the existing jobs. |

Work in flight by other sessions when this was written: PR 254 (Palm Court lighting), draft PR 227
(System Update Center), and the Enterprise District thread (organizations, HR, treasury and their
services). The city shows that thread's real state and never copies it.

## Milestones and acceptance

Each line under "Accept when" is a check with a command. "Here" means this cloud container
(Linux x64, software OpenGL). Native Windows, macOS and Raspberry Pi results are recorded separately.

| # | Milestone | Accept when |
| --- | --- | --- |
| M1 | City foundation | Versioned contract `liminal-city/1`; twelve districts registered with stable IDs; saved edits survive closing and reopening the world; the window shows a walkable 3D city and the same places as a plain list; Godot builds the same blocks from the same seed (shared fixture). |
| M2 | Navigation | Walk, sprint, collide with buildings; first-person, third-person, isometric, top-down and free cameras; world map; minimap; fast travel; field of view, reduced motion, remappable keys; gamepad where the platform reports one. |
| M3 | Modular architecture | One kit of original low-poly parts with fixed dimensions and names; roads, buildings and interiors assembled from it; GLB export; Blender scripts that build and validate the kit. |
| M4 | Functional buildings | Building registration API with the brief's thirteen fields; existing apps reachable by walking in or from the directory; telemetry on Technology buildings from measured values; plugins can register types as data; search finds an agent, app, project or document and leads to its place. |
| M5 | Living AI employees | Every active agent is a persistent character with a workplace; its pose and board come from recorded events; idle agents look idle; scenery pedestrians are labelled scenery; no model call is made for behaviour. |
| M6 | City management | Build, move, remove and rename buildings; roads; custom districts; assign apps; relocate employees; interiors; save, load, export and import layouts and templates; themes; undo. No currency gates any tool. |
| M7 | Procedural expansion | Deterministic chunks past the first twelve districts; streaming in and out around the camera; edits kept when the city grows; underground, rooftops and hidden passages; stable IDs proven by test. |
| M8 | Transportation | Subway, monorail, bus, roads, elevators and fast-travel terminals joined into one route planner; rides are scenery plus a change of place; links to the colony map and the other worlds. |
| M9 | Atmosphere | Day and night on the device clock; rain, fog and seasons; lit windows from real occupancy; original ambient audio that can be switched off; the Forgotten District and optional events, with tests that fiction changes no real record. |
| M10 | Cross-platform | The Godot city reads layouts the Electron city exported and the reverse; opt-in live counts through the existing observer; packaged builds start on every hosted platform. |
| M11 | Optimization and security | Measured frame times per preset in a benchmark report; security review against the threat models; accessibility pass; recovery drill for a damaged city store; full regression. |
| M12 | Release | Documents, install notes, screenshots and release notes ready for the owner. Publishing is the owner's step. |

## Status

| # | State | Evidence |
| --- | --- | --- |
| M0 | Verified here | This audit; baseline test run above. |
| M1 | Verified here (Linux x64, software WebGL) | v0.49.0. `npm test`: `test/city-core.test.mjs` (contract, districts, every app has a building), `test/city-store.test.js` (saving, undo, import, damaged store), `test/city-ui.test.mjs` (walking, cameras, block builder, panel, 2D fallback). `xvfb-run -a npm run accept:city`: 18 of 18 in the real window, including a full relaunch. Godot 4.8 headless: `smoke_city.gd` (same 26 sample blocks as Electron, walk, wall, door card, Mall directory round trip). Not yet run on Windows, macOS, a Raspberry Pi or a real graphics card. |
| M2 | Verified here (Linux x64, software WebGL) | v0.49.1. `test/city-nav.test.mjs`: view choices and their file, key rules, controller mapping, map picking in both overhead cameras, the fast-travel menu, the building card, City Hall's settings. `accept:city`: 25 of 25, with fast travel, a map click, a remapped key and settings kept across a relaunch. Open: a controller has not been tried with real hardware; the Godot edition's map and fast travel come with M10. |
| M3 | Verified here (Linux x64, software WebGL; Blender 5.3.1 Python module) | v0.49.2. The kit (`src/core/city/kit.mjs`, 50 parts), its exported files (`assets/city/`, [KIT.md](KIT.md)) and the pipeline ([ASSET_PIPELINE.md](ASSET_PIPELINE.md)); street furniture and building details drawn from the kit in both editions; a simpler far-away version of each block; a generated room for every building with a terminal that opens what the door opens. `test/city-kit.test.mjs` (12 tests: solids, kit rules, placing, files current, sixteen refused GLB files, furniture never blocks a door, far-away blocks, every room reachable on foot, the go-inside flow with a stand-in renderer, the same walking speed at 50, 5 and 4 frames a second). The hosted Linux and Windows runs of `accept:city` on v0.49.1 failed their walking check on slow runners; the frame-rate fix here is the answer to that. `accept:city`: 28 of 28, with going inside, using the terminal and coming back out. Blender 5.3.1 (`bpy`): `validate_kit.py` 50 of 50, `build_kit.py` 50 parts, Blender's exports read back by the app's reader. Godot 4.8 headless: `smoke_city.gd` still matches the 26 sample blocks with the new street furniture. Open: rooms exist in the Electron edition only (Godot draws the street furniture; its rooms come with M10); one room per building, no upper floors; first person only inside. |
| M4 | Verified here (Linux x64, software WebGL) | v0.49.3. [BUILDING_API.md](BUILDING_API.md): the thirteen-field record (`registration`), live readings from recorded state and this computer's measurements (`live.mjs`), search that leads to a place (`cityIndex`), plugin building types (`city-buildings` capability). `test/city-live.test.mjs` (7 tests) and one more in `test/harness-plugins.test.js`. `accept:city`: 29 of 29, with a building card that reads what is recorded. Open: a plugin type can be placed only through the store operation until M6; no token or cost figure per building yet. |
| M5 | Verified here (Linux x64, software WebGL) | v0.49.4. `src/core/city/people.mjs`: workplaces and seats that survive later hires, poses from recorded state only, people by the door or at their seat, scenery passers-by from the seed. The window draws them with name signs and status lights, the building card and record name who works there, City Hall has a People list, and fast travel goes to an agent and turns to face it. `test/city-people.test.mjs` (7 tests, including that the view asks the app for nothing but the saved city, view choices and recorded state). `accept:city`: 30 of 30, with a hired agent found by name, idle by its workplace door. Open: no walking between places (a change of state is a change of place at the next reading); the Enterprise District's suspension flag is read when present but is not on main yet; the Godot edition has no people. |
| M6 | Verified here (Linux x64, software WebGL) | v0.49.5. City Hall's building tools (`src/ui/city/build.mjs`), each one allowlisted operation: place from a template, change, move, turn and remove buildings; parks, plazas and pedestrian streets per block; names and colours for outer districts; kit parts and checked `.glb` models stood in the street; five themes; three example layouts; a workplace for any agent. The saved document gained `posts`, `districts`, `blocks`, `props`, `models` and `theme`; imported files live in `city_assets`. `test/city-build.test.mjs` (12 tests). `accept:city`: 35 of 35, with a theme, a bench and an imported model applied through City Hall's own buttons and a file that is no model refused in words. The upgrade rehearsal has a profile captured with this version. Open: roads stay on the grid; the first twelve districts are fixed; rooms are chosen, not furnished; no single-building template export; the Godot edition reads none of it (M10). |
| M7 | Verified here (Linux x64, software WebGL) | v0.49.6. `src/core/city/spaces.mjs`: the service level under a block with tunnels to its neighbours, walkable roofs in world space, paired unmarked passages, and a room's doors to all three; `outerName`, owner zoning of outer districts (`chunk(seed, cx, cz, zoning)`, `blockOf`), and owner-placed buildings that outlast a new zone or seed. One saved thing: found passages (`city_found`, operation `cityFound`). `test/city-expand.test.mjs` (9 tests): determinism far out, ids, zoning under every zone and three seeds, every door reachable and two-sided, passage pairs stable under removal, the loaded city bounded over 400 blocks of walking, and the view following a lift, stairs, a tunnel and an unmarked door. `accept:city`: 38 of 38, with the lift to a roof, the stairs to a service level and the way back out walked with real keys. Open: one floor per room; no trains below yet (M8); not in the Godot edition (M10). |
| M8 | Verified here (Linux x64, software WebGL) | v0.49.7. `src/core/city/transit.mjs`: a subway station per district on a column line and a row line, `trip`, a planner (`routeTo`) shown on the building card, bus lines read from the generated stops, and traffic as a pure function of seed and time. Stairs on plaza and park blocks (`blockOf`), platforms as walkable rooms (`platformOf`), a rides menu, stations in fast travel, a third renderer layer for traffic with a switch. `test/city-transit.test.mjs` (8 tests): every station reachable and two-sided, the stairs clear and giving way to an owner's building, rides and the planner, bus lines, traffic steady and in lane, a full ride through the view that writes nothing, and the 2D map. `accept:city`: 41 of 41, with a station found by fast travel, its stairs, a ride to another district and back, and traffic counted on the street. Open: no monorail; rides are cuts; buses on north-south streets only; traffic does not stop or turn; not in the Godot edition (M10). |
| M9 | Verified here (Linux x64, software WebGL; sound against a stand-in, not heard) | v0.49.8. `src/core/city/atmosphere.mjs`: the hour (clock or fixed), the season, weather generated from seed and calendar or taken from the app's own optional live reading, its effect on light, fog and wet streets, drops around the camera, and the two strange-hours sceneries of the Forgotten District. `src/ui/city/ambience.mjs`: synthesized ambient sound. Five new view choices, a fourth renderer layer, a sky line in the HUD. `test/city-atmosphere.test.mjs` (10 tests), including that weather needs no call, that sound makes no audio context while off, and that strange hours are fiction that saves nothing. `accept:city`: 43 of 43, with the hour, season and weather chosen in City controls and rain counted in the 3D view. Open: no thunder, settling snow, music or traffic sound; not in the Godot edition (M10). |
| M10 | Verified here (Linux x64: Godot 4.8 headless, software WebGL, the packaged Linux folder). Not yet run on macOS or against a packaged Windows build | v0.49.9. The shared fixture carries a sample layout, the twelve blocks it must produce and fifteen files that must be refused (`scripts/city-contract.js`); `city_gen.gd` gained `read_layout`, `zoning_of`, `apply_edits` and `block_of`, and `city.gd` a file dialog, so the Godot city loads a layout saved in City Hall. `smoke_city.gd` compares both and prints `CITY LAYOUT OK blocks=12 refused=15`; the hosted Godot job now requires that line. Task counts read by hand in the Archive's report panel light the Godot city's task buildings and are told on the card as a reading, never as live. A floors change now changes a building's height in both editions (it kept the old height before; `test/city-expand.test.mjs`). `scripts/accept-city.js --package <folder>` drives a packaged build: 44 of 44 against the Linux x64 portable folder made here, and the hosted Linux job runs it on x64 and arm64. Open, as a follow-up change: the same window run on macOS and against the packaged Windows build. Nothing goes from Godot to Electron, because the Godot city saves nothing. |
| M11 | Verified here (Linux x64, software WebGL). No machine with a graphics card, no Windows, macOS or Raspberry Pi measurement; the security review is the author's own | v0.49.10. `scripts/bench-city.js` (`npm run bench:city`) measures every preset in the real window and names the machine and the renderer; [PERFORMANCE.md](PERFORMANCE.md) has the tables. Its first finding is fixed: the picture is drawn straight into a small canvas, which took the two lightest presets from about 50 to 60 frames a second on software rendering. [SECURITY.md](SECURITY.md): more than 12,000 damaged and hostile layout and model files, every store operation with hostile values, the window's confinement and world scoping as tests; eight faults found and fixed (a model file that could keep the main process busy for minutes and a named pipe that could hold it for good among them). Accessibility: hints follow remapped keys, a screen reader hears what is in reach, text over the picture has a measured contrast. Recovery: a saved city damaged in eight ways is named, kept and recovered from City Hall, in tests and in the real window (`accept:city`, 49 of 49); a world backup is shown to hold the city. |
| M12 | The city's part is written; the release itself is the owner's step and another thread's work | [GUIDE.md](GUIDE.md) (how to use it, with ten pictures taken from the real window at a fixed clear noon), the count of the brief's criteria below, the multiplayer design in [SECURITY.md](SECURITY.md). The shared release files (`docs/releases/`, `docs/INSTALL.md`, `docs/RELEASE_CHECKLIST.md`, the README's release text, the release version) are written by the release work from these. The hosted macOS job and the packaged Windows job run the city's window check from v0.49.10 on, and the hosted Linux jobs also rehearse the 2D city of a device without WebGL2 (`ACCEPT_CITY_2D=1`, 33 of 33 here); what they reported is in the pull request's checks, not on this page. |

## After M12: the gaps

The count below lists what the brief asked for and M0 to M12 did not build. They are remaining
work, taken in this order. Each row is done only when its acceptance line is shown by a test or
a run in the real window, and its status is written here as it is verified.

| # | Name | Acceptance | Status |
|---|---|---|---|
| M13 | Living streets | An agent whose recorded state changes walks from where it was to where it belongs (door to seat, seat to door) instead of jumping; a subway or bus ride and a lift are short rides you can watch, and cuts under reduced motion; passers-by and traffic have a density choice, not only on and off. | Verified here (Linux x64, software WebGL), no version change. `walks.mjs` (a way round the buildings and through the room; `test/city-walks.test.mjs`, 5 tests), `rides.mjs` (bus, lift, train, the tunnel; `test/city-rides.test.mjs`, 9 tests: a watched ride and a skipped one end in the same place with the same words, reduced motion and the 2D map are cuts, a ride writes nothing), street life of three settings in City controls (the usual setting is unchanged, so the contract files did not change). `accept:city` watches the lift rise, skips the lift down with the use key and rides a train through the tunnel. Found on the way and fixed with a test: the frame-rate hint counted its first second from the process clock, so it came sooner or later with how long the app had been running. Not done: walks between buildings further than 140 metres apart (a cut), other riders, the inside of a bus. |
| M14 | Rooms you furnish | Furniture from the kit can be placed, moved and removed inside any building's room and is saved with the city; one building with its room can be saved as a template file and placed from it. | Verified here (Linux x64: software WebGL, Godot 4.8 headless). v0.49.11 (the saved city gained `rooms`, so the upgrade rehearsal has a new capture). `furnish.mjs`, the store's four room operations and two template operations (34 allowlisted city operations now), City Hall's "This room" box and template buttons, the Godot reader (24 refused files in the shared fixture). `test/city-rooms.test.mjs`, 12 tests: every field checked, doors and seats stay, a blocked door, terminal or seat is refused, 380 generated rooms pass the check as they are, undo, a hostile layout loses only its bad rooms, a template round trip piece for piece, 1,500 damaged templates. `accept:city` furnishes a room from City Hall, saves the building as a file and places it. Not done: dragging furniture with the pointer; walls, floors and room sizes; rooms in the Godot edition (M18). |
| M15 | The city at work | Recorded events show as scenes, each from real state only: a meeting room lit when two or more agents work on the same project, a project office open while its project has open tasks, an alert at the operations centre for a failed task, a counter at the archive for memories kept, each agent's recorded usage on its workplace's board. The map from above has overlays for projects, infrastructure and usage. | Verified here (Linux x64, software WebGL), no version change (one more choice in the view's settings file, with a default). `scenes.mjs`: `scenesOf`, `scenesAt` and `overlayOf`, all pure and read from the two calls the city already made. `test/city-scenes.test.mjs`, 8 tests: each scene's rule and its sentence on and off, a failure older than a day or dated ahead is no alert, an empty record lights nothing on any building, hostile names are cleaned, the three overlays with their legends, and in the window the lit sign, the label, the card, the room's board, the roof colours and City Hall's list, all going dark with the record. `accept:city` (58 of 58; 2D 35 of 35): a memory the owner keeps lights the archive's counter, City Hall says it, and an overlay shows its legend. Not done: agents are not moved into the meeting room (a character stays where its own state puts it); spending limits are not shown against use; the Godot edition shows no scenes. |
| M16 | More of the places | A monorail line with stations; the Forgotten District's depths (a corridor that goes on, a hidden mall level), marked fiction; one optional game in the Entertainment District that touches nothing else; road and sidewalk pieces to lay inside a block. | Not started |
| M17 | Agents as individuals | Each agent's clothing can be chosen and is saved; an agent can be given a home and stands there when off duty; the character's card shows its department, supervisor, skills, permissions, tasks and usage from the records the HR and Enterprise screens keep. | Not started |
| M18 | The Godot city catches up | The Godot city shows the hour, the season and the generated weather from the same tables, lists stations and travels between them, and walks into a generated room. | Not started |
| M19 | Speed, again | Blocks outside the camera's view are not drawn; a new benchmark run says what that bought. | Not started |

**Cannot be built here, and why.** Three.js and React (this repository ships no runtime package;
`scripts/release-check.js` fails a build that would). Assets modelled by hand in Blender (there is
no Blender window here; the scripts build and check the kit). Baked lighting and texture atlases
(the renderer has one flat light and no textures, by design). Multiplayer itself (the brief asks
for a design, which is in [SECURITY.md](SECURITY.md), and for it to stay off). **Needs the owner
or a machine:** a Raspberry Pi, a machine with a graphics card, a real controller, a real screen
reader, sound by ear, and a full independent security review.

## Where the brief stands

The owner's brief ends with a definition of completion and asks that completion be counted from
verified criteria, never claimed at 100% while something is unfinished or unchecked. This is that
count, as of M11 (v0.49.10). "Checked here" means the Linux x64 cloud container this was built
in; "hosted" means this repository's GitHub Actions runners.

| The brief's criterion | Where it stands | Evidence |
|---|---|---|
| Users can explore a persistent 3D city | Met | `accept:city`: walk, five cameras, rooms, roof, service level, subway, in the real window. |
| Existing applications are accessible through physical buildings | Met | `test/city-core.test.mjs`: every panel the app has is opened by a named building. `accept:city` opens Command Mode and the Executive Headquarters from their buildings. |
| Real AI employees are represented by persistent characters | Met in part | Each agent has a workplace, a seat and a state label from recorded state (`test/city-people.test.mjs`), and walks between the door and the seat when that state changes (`test/city-walks.test.mjs`, M13). Clothing, schedules and a residence are not in the city. |
| Users can customize and expand the city | Met in part | Buildings, parks, plazas, pedestrian streets, outer districts, themes, kit parts, imported models, layouts (`test/city-build.test.mjs`, `test/city-expand.test.mjs`), furnished rooms and building template files (`test/city-rooms.test.mjs`, M14). Roads cannot be drawn and the first twelve districts cannot be redrawn. |
| City modifications survive application restarts | Met | `accept:city` relaunches the app and finds the rename, the settings and the remapped key. |
| Actual operational events update the environment | Met | Windows, labels and seats follow recorded state, read when the city opens, every 15 seconds, and at once when the app announces an event of this world (`accept:city`: a hired agent is in the city within five seconds; 182 ms here). Scenes stand for recorded events since M15: a meeting, an open project office, a failed-task alert, the memory counter, the token board (`test/city-scenes.test.mjs`). Agents are not walked into the meeting room. |
| Both conventional and spatial interfaces remain functional | Met | `accept:ui` 91 of 91; City Hall lists every building and tool. |
| Existing functionality passes regression testing | Met here and on hosted Linux and Windows | `npm test` 902 tests; hosted macOS runs of this work had not finished when this was written. |
| Security and permission boundaries are enforced | Met, by the author's own review | [SECURITY.md](SECURITY.md) and its tests. A second reader covered two files of the boundary and stopped; no full independent review. |
| Supported platforms have documented validation evidence | Met in part | Linux x64 and arm64: the city's window run from source and on the packaged folder, and the 2D city (hosted). Windows x64: from source (hosted). The packaged Windows build and macOS: the hosted jobs run the city from v0.49.10 on, and had not reported when this was written. Raspberry Pi: never run; the 2D rehearsal on hosted arm64 Linux is the nearest thing. |
| No critical feature depends on fabricated data or simulated execution | Met | Buildings and people show recorded state or say they are scenery; tests assert the view reads nothing else and that fiction saves nothing. |

**Asked for in the brief and not built.** By its section:

- *Districts (4).* Entertainment minigames; a monorail; buildings are generated looks, not rooms
  you own and furnish; the Forgotten District has the casebook, the passages and the strange
  hours, not non-Euclidean halls or hidden mall levels. Travel between LIMINAL OS worlds goes
  through the World Directory's building, not by train.
- *Population (5).* Customizable clothing, schedules, residences. Skills, permissions, memory,
  task history, tokens and limits live in the HR and Enterprise screens the buildings open, not on
  the character.
- *Activity (6).* A budget against spending limits (the Treasury shows what was used, not what is left). (Scenes for recorded events are there since M15.)
- *Building (7).* Drawing roads and sidewalks. (Furnishing rooms and saving one building as a
  template are there since M14.)
- *Exploration (8).* Stairs are cuts. (The lift, the bus and the train are rides since M13.)
- *Performance (13).* Frustum and occlusion culling, baked lighting and texture atlases (the
  renderer has no textures and one flat light; the measurements in [PERFORMANCE.md](PERFORMANCE.md)
  are why culling was left out). (Street life has three settings since M13.)
- *Technology (12).* Three.js and React were preferred; this repository ships no runtime package,
  so the city has its own small renderer and plain modules (see Decisions in the design).
- *Assets (14).* Buildings are made from four solids and a look table, not modelled one by one.
  The kit's 50 parts are original; Blender builds and checks them, it did not author them by hand.
- *Interface (15).* Project, infrastructure and financial overlays on the map. (Interior
  customization is City Hall's "This room" since M14.)
- *Multiplayer (16).* Not built. The design it would have to follow is in [SECURITY.md](SECURITY.md).
- *Godot edition.* Streets, buildings, doors, a loaded layout and task counts read by hand. No
  rooms, subway, people, weather or tools.
- *Deliverables (20).* Pictures are in `docs/city/pictures/`. A 31-second recording of a walk (the plaza, the cameras, fast travel, inside a building) was made from the real window and given to the owner with the project's files; it is not in the repository.

**Never checked:** a Raspberry Pi, a machine with a graphics card, a real controller, a
real screen reader, ambient sound by ear, the observer between two running editions.

## Rules this work keeps

- A building or character shows real state or says it is scenery. A scripted run is labelled "scripted (not AI)".
- Fiction (the Forgotten District, events, moods) lives in its own records and cannot start a task, grant a permission or change a real file.
- Every city tool is also reachable from an ordinary menu without walking.
- Performance numbers are measured and dated, with the machine named. No target is reported as a result.
- A finished milestone merges when its hosted checks are green (the owner's standing choice of 28 December 2026). No release and no spend without the owner.
