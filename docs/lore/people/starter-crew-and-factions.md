---
title: The starter crew and the seed factions
type: people
created: 2026-12-21
updated: 2026-12-31
sources:
  - code: docs/dream-colony/WORLD_DESIGN.md
  - code: src/harness/desktop.js
  - code: src/core/crew-life.js
  - code: src/core/colony.js
  - code: editions/godot/src/multiverse.gd
verified_at: f04587d6
---

# The starter crew and the seed factions

Who lives in the colony when a founder first arrives. Their homes are in 07 Residential
and the factions are kept in 08 Botanical; both are on [[colony-districts]].

## June, Kit and Moss

Shipped. A new world can start a crew of three (`src/harness/desktop.js:74`); the 2D Godot
edition names the same three (`editions/godot/src/multiverse.gd`).

| Name | Profession in code | Life outside the queue (`docs/dream-colony/WORLD_DESIGN.md:62`) |
|---|---|---|
| June | Archivist | Collects old shop directories |
| Kit | Engineer | Builds tiny train stations |
| Moss | Sentinel | Tends the night-blooming flowers |

When the founder pairs two crew on a completed review, the pair gets a shared scene at home
and a room decoration (`docs/dream-colony/WORLD_DESIGN.md:62`, built in
`src/core/crew-life.js:31`).

- June and Kit lay the old directories on the kitchen table and build a miniature of the
  mall. It has one more platform than the printed directory
  (`src/core/crew-life.js:36`). That is the crew's thread into [[missing-platform-13]].
- A pair with Moss shares the night flowers.
- Any other pair gets one of the shared scenes, and always the same one for that pair.

## Lantern Guild, Tidewater Circle, Static Choir

Shipped in the Electron core (`src/core/colony.js:18`). No `.gd` file names these three as
of this commit, so their place in the Godot edition was unverified at the original review. Native faction parity is not asserted by this page.

| Faction | Motto | Role that joins it by default |
|---|---|---|
| Lantern Guild | We keep the lights on. | Coordinator, Builder |
| Tidewater Circle | Slow water carves stone. | Reviewer |
| Static Choir | Every signal is a song. | Researcher |

Starting relations (`src/core/colony.js:23`): Lantern Guild and Tidewater Circle +10,
Static Choir and Lantern Guild -10, Static Choir and Tidewater Circle 0. The colony holds
at most six factions (`src/core/colony.js:14`), so the seeds leave room for three more.
How a new one is founded is (unverified): not read for this page.

The new proposed founding chapter uses the existing three professions and hobbies; see
[[first-closing-shift]]. It does not change the starter roster or faction constants.

## Traps

> ⚠️ The pair scenes match on the names June, Kit and Moss, trimmed and lowercased
> (`src/core/crew-life.js:33`). Rename a starter and that pair falls back to a shared
> scene; the miniature with the extra platform never appears.

> ⚠️ Moss is "the reviewer" in the design and `Sentinel` in code. Both are right. A world
> that already has agents keeps them and nothing is renamed (`src/harness/desktop.js:74`),
> so do not "fix" one to match the other.

> ⚠️ Hobbies are fiction; skills are not. A crew member's skills are evidenced by reviewed
> work and configured tools (`docs/dream-colony/WORLD_DESIGN.md:64`). Lore must never
> grant a crew member an ability, and a scripted scene is never an AI integration
> (`AGENTS.md`).

> ⚠️ Faction names, mottos and starting relations are constants that tests name
> (`test/colony.test.js`). Changing one is a code and test change, not a wiki edit.
