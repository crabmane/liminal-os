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
| M10 to M12 | Not started | |

## Rules this work keeps

- A building or character shows real state or says it is scenery. A scripted run is labelled "scripted (not AI)".
- Fiction (the Forgotten District, events, moods) lives in its own records and cannot start a task, grant a permission or change a real file.
- Every city tool is also reachable from an ordinary menu without walking.
- Performance numbers are measured and dated, with the machine named. No target is reported as a result.
- No merge, release or spend without the owner.
