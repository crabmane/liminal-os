---
title: The missing Platform 13
type: story
created: 2026-12-21
updated: 2026-12-31
sources:
  - code: docs/dream-colony/WORLD_DESIGN.md
  - code: src/core/casebook.js
  - code: src/core/crew-life.js
  - code: editions/godot/src/casebook.gd
  - code: docs/multiverse/briefs/001-platform-13-service-concourse.md
verified_at: f04587d6
---

# The missing Platform 13

The colony's original optional case. The directory lists twelve destinations and the founder's
ticket is stamped 13. Shipped in the Electron reference (`src/core/casebook.js:182`). The 2D Godot
reference now implements the case too (`editions/godot/src/casebook.gd:70`).
Native Rust parity is tracked separately. The Midnight Bureau's other fictional tales
are on [[midnight-bureau]]. District numbers below are
the ones on [[colony-districts]].

## Opening

The ticket from 12 is dated tomorrow. Laid over the directory at 01, it turns the blank
strip between Botanical and Hypernet silver, and three leads open in any order
(`docs/dream-colony/WORLD_DESIGN.md:79`).

## Three leads

| Lead | Walk | What goes in the casebook |
|---|---|---|
| Where (`src/core/casebook.js:25`) | 07, 09, 11, 04 | Map fragment: a platform fits behind the retaining wall between 08 and 12 |
| When (`src/core/casebook.js:37`) | 02, 06, 05 | Time stamp: 00:13, and a stop of 47 seconds |
| How (`src/core/casebook.js:47`) | 03, 10 | Punched ticket, read in a mirror: "Board where it rains indoors." |

Where it rains indoors is the rain garden in 08 Botanical (`src/core/casebook.js:51`).

## The last train

Back at 08, replay closing time and use the blank side of the ticket on the train toward
12. The cabin lights go out for 47 seconds of story time and the doors open onto a food
court. A woman in a paper crown lowers her sign. She speaks in the first agent's voice, or
the station announcer's when there is none: "You're here. We've been waiting thirteen
years." (`src/core/casebook.js:200`)

## The choice

Restore the stop as a night market where residents trade stories, or keep it off the public
map as a quiet garden reached with the ticket. Either way the direct train still runs 08 to
12 (`src/core/casebook.js:17`). The case can also be put away and reopened; nothing is lost
(`src/core/casebook.js:216`).

## Threads into the rest

- June and Kit's miniature of the mall has one more platform than the printed directory.
  See [[starter-crew-and-factions]].
- The Violet Loop's return leg from 08 to 12 is where the platform hides.

## Open questions

Nothing on main says who the woman in the paper crown is, who "we" are, or why thirteen
years. Treat any answer as new lore to be decided by the project owner, not as fact.

## Proposed lore, now on main: the Service Concourse

Environment Brief 001, the Platform 13 Service Concourse, merged with
[PR 143](https://github.com/crabmane/liminal-os/pull/143) on 2026-12-22. Its code and data
are on main: an optional place in the 2D Godot edition, opened from 12 Hypernet
(`docs/multiverse/briefs/001-platform-13-service-concourse.md:13`).

Its lore is still proposed. The brief's own status line reads "proposed environment, not
shipped canon" (`docs/multiverse/briefs/001-platform-13-service-concourse.md:3`), and reading the place opens no case, issues no ticket, unlocks
nothing and saves nothing (`docs/multiverse/briefs/001-platform-13-service-concourse.md:44`).

Nothing above depends on it. Whether it becomes settled story is the project owner's call.

## Traps

> ⚠️ The safety line is part of the story. The case is fiction kept in the colony save and
> apart from project history; it reads no files, changes no clocks, shows no fake errors
> and runs no code, and no task waits for it (`src/core/casebook.js:21`). A new beat that
> needs any of those is out of bounds.

> ⚠️ "Dated tomorrow" is written text, never clock arithmetic (`src/core/casebook.js:6`).
> Do not make the ticket compute a date.

> ⚠️ The walks are tested against the design's numbers (`src/core/casebook.js:57`). Change
> a lead's route in the design or the code alone and the test fails; change both.

> ⚠️ Fictional keys grant access only to fictional spaces, and story state stays separate
> from logs and permissions (`docs/dream-colony/WORLD_DESIGN.md:40`). The ticket must never
> unlock a real tool or setting.

> ⚠️ The Service Concourse is on main, and its lore is still proposed, not canon
> (`docs/multiverse/briefs/001-platform-13-service-concourse.md:3`). Do not move it into the case sections above or build a case beat on it until
> the project owner says it is settled story.
