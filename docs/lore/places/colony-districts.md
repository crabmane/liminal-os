---
title: The colony's twelve districts
type: place
created: 2026-12-21
updated: 2026-12-31
sources:
  - code: docs/dream-colony/WORLD_DESIGN.md
  - code: src/ui/colony-map.mjs
  - code: editions/godot/generate-atlas.mjs
  - code: editions/godot/data/atlas.json
verified_at: f04587d6
---

# The colony's twelve districts

The colony is one mall with twelve public districts around a central dome, joined by
bridges, two rail lines and a lift. The founder arrives at 12 Hypernet holding a ticket
stamped 13, and the directory at 01 The Nexus lists twelve destinations
(`docs/dream-colony/WORLD_DESIGN.md:10`). That missing number is the hook for
[[missing-platform-13]]. The mall is one of eight worlds; see [[world-registry]].

## The directory

Shipped. Landmarks and roles are the map data's own words
(`editions/godot/data/atlas.json:2`, from `src/ui/colony-map.mjs:29`).

| No. | District | Landmark | What it holds |
|---|---|---|---|
| 01 | The Nexus | Central glass rotunda with the floating cube | Colony administration: agents, projects, tasks, approvals, settings |
| 02 | Infinite Mall | Southeast fountain and dolphin billboard | Plugin stores, themes, sample storefronts, the receipt counter |
| 03 | Engineering District | Blue lab above the east bridge | Developer offices: repositories, checks, the offline test bench |
| 04 | The Archive | Northwest stacks behind the luminous book | Colony memory and documents |
| 05 | The Observatory | Northeast telescope and midnight sky | System resources on this device, model usage and costs |
| 06 | Industrial District | East loading docks under copper pipes | Automation pipelines, schedules, workflow graphs |
| 07 | Residential District | Western pool courtyard and apartments | Crew homes and profiles; idle crew are drawn here |
| 08 | Botanical District | Southwest glasshouses and indoor rain | Gardens and the colony simulation: stock, moods, factions |
| 09 | Midnight District | West neon cinema and rain-dark arcade | After-hours work and diagnostics: Night Shift, verified backups |
| 10 | The Dreamscape | North stairway above the pink clouds | Experiments and worldbuilding: furnish and theme the colony |
| 11 | Backrooms Sandbox | Northwest yellow service maze | The sandbox: generated wings and nooks past the Passage Gate |
| 12 | Hypernet Transit Hub | Southern station and violet train hall | Links to other machines and other worlds |

The crew who live in 07 and the factions kept in 08 are on [[starter-crew-and-factions]].

## Other views and expanded tools

The district numbering remains unchanged. The existing colony map now also links
Nexus to Executive Headquarters and City Hall, Archive to Knowledge Library,
Residential to Training Academy, and Midnight to the optional Midnight Bureau
(`src/ui/colony-map.mjs:29`). These are reference features, not Rust parity claims.
See [[infinite-city]] for the different street-level numbering.

## Levels

Design (`docs/dream-colony/WORLD_DESIGN.md:35`). L1 is the public concourse: a continuous
arcade, two side galleries and nine glass spokes. L2 is transit. L3 is the service deck of
maintenance paths, pipes and conduits under the arcade. L4 is the hidden rooms: mirrored
concourses, dreams and disposable test environments, each behind a distinct door.

## Getting around

Shipped (`editions/godot/data/atlas.json:466`), as the design gives it
(`docs/dream-colony/WORLD_DESIGN.md:42`).

- **Violet Loop** (rail, a loop): 12, 08, 07, 09, 04, 10, 03, 06, 02 and back to 12, or in
  reverse. The missing platform lies on the return from 08 to 12.
- **Glass Shuttle** (rail): 11, 04, 01, 03, 05. Change lines at Archive or Engineering.
- **South lift**: 12 to 01, the shortest trip from arrivals to the command desk.

## Four doors out

Shipped as gates (`editions/godot/data/atlas.json:511`); the wings behind them are design
(`docs/dream-colony/WORLD_DESIGN.md:93`).

| Gate | From | First expansion |
|---|---|---|
| North | 10 Dreamscape | Skylight Galleries, with a planetarium and model shops |
| East | 06 Industrial | Freight Annex, with shuttered big-box stores and a service railway |
| South | 12 Hypernet | Lower Concourse, with a flooded food court and unused platforms |
| West | 09 Midnight | After Hours, with apartments over an endless video arcade |

Two hidden doors ship as well (`editions/godot/data/atlas.json:553`): the Dream door in 10,
for sketching a layout before anything is placed, and the Sandbox door in 11, where the
Passage Gate opens generated wings you can walk out of at any time.

## Traps

> ⚠️ `editions/godot/data/atlas.json` is generated. `editions/godot/generate-atlas.mjs`
> writes it from `src/ui/colony-map.mjs` and `src/ui/map.mjs`, so a hand edit to the JSON
> is lost the next time the generator runs. Change the source, then regenerate.

> ⚠️ The design doc calls its routes, block sizes, expansion gates and mystery "proposed
> design choices" (`docs/dream-colony/WORLD_DESIGN.md:14`), yet the routes and gates are
> in the map data on main. Read "proposed" there as the design's own caution, not as "not
> built". Cite the data for what ships and the design for intent.

> ⚠️ District numbers are story coordinates. The case keeps its walks as numbers and a
> test compares them with the design's own (`src/core/casebook.js:57`). Renumbering or
> reordering a district breaks that route.

> ⚠️ There is no public 13. Twelve districts, twelve directory entries. Platform 13 exists
> only inside the optional case. Do not add it to this table.

> ⚠️ Two names look alike and are not the same thing. "After Hours" here is a wing behind
> the West gate; AFTERHOURS is a separate world in [[world-registry]]. "Lower Concourse"
> is the wing behind the South gate; the Platform 13 Service Concourse is a proposed place
> noted on [[missing-platform-13]]. Whether either pair is linked in the story is
> (unverified): no source on main says so.
