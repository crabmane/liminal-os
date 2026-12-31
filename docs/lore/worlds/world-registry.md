---
title: The eight worlds
type: world
created: 2026-12-21
updated: 2026-12-31
sources:
  - code: editions/godot/data/world_registry.json
  - code: editions/godot/src/world_registry.gd
  - code: docs/multiverse/WORLD_SDK.md
verified_at: f04587d6
---

# The eight worlds

The mall is one world of eight. The others are reached through a midnight station called
ETERNAL TRANSIT. Shipped in the Godot editions' world directory
(`editions/godot/data/world_registry.json:3`). Each line below is the directory's own description. For a dedicated station page
and proposed lore, see [[eternal-transit]].

| World | What the directory says |
|---|---|
| LIMINAL OS | The original mall, Archive and project hub. See [[colony-districts]] |
| ETERNAL TRANSIT | Transfer between the mall and SOMNIA from this midnight station |
| SOMNIA | A pastel dream colony with its own local expedition records |
| AFTERHOURS | The Midnight Corporation: a shared department floor for organizing crew, local briefs and actual existing work |
| DEAD SIGNAL | The Infinite Network: a local review terminal for a selected Archive note. No network or repository changes |
| CROSSROADS | A frontier depot keeping creative universes, canon and character knowledge apart |
| ABYSSAL | A deep-sea evidence archive for claims and pinned local sources |
| POOLNET | A quiet poolroom for private focus sessions that survive restart |

## How they connect

A hub and spokes (`editions/godot/data/world_registry.json:53`). The mall links only to
ETERNAL TRANSIT, and ETERNAL TRANSIT links to each of the other six. There is no direct
path between two spoke worlds. In the mall, 12 Hypernet is the district for links to other
worlds.

The approved community tile-room catalog is not the registered transit graph.
It can hold reviewed local room metadata, maps, furnishings, notices and linked
rooms, without adding registered worlds or executing scripts
(`docs/multiverse/WORLD_SDK.md`).

## Traps

> ⚠️ The directory is a fixed list, not a place to add lore. The loader accepts exactly
> eight worlds whose ids it already knows, exactly seven links, and four text fields per
> world, in a file no larger than 8192 bytes (`editions/godot/src/world_registry.gd:4`).
> Add a ninth world to the JSON alone and the whole directory is rejected as invalid. A new world is a code, data and test
> change.

> ⚠️ Every link must touch ETERNAL TRANSIT; the loader rejects any other edge
> (`editions/godot/src/world_registry.gd`). Do not write lore with a shortcut between two
> spoke worlds unless the code changes too.

> ⚠️ The registry is a data-only graph for builds of LIMINAL OS, not a community installer
> or executable SDK (`docs/multiverse/WORLD_SDK.md`). A reviewed community room bundle is not an installed transit destination;
> writing a story does not install or publish a world.

> ⚠️ "Canon" in this repo's data means the creative universes a user keeps in CROSSROADS.
> It does not mean this wiki. What counts as settled story for LIMINAL OS itself is the
> project owner's call; see the status words in the wiki contract.

> ⚠️ AFTERHOURS the world is not "After Hours", the wing behind the mall's West gate. See
> [[colony-districts]].
