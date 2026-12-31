---
title: The Infinite City
type: place
created: 2026-12-31
updated: 2026-12-31
sources:
  - code: src/core/city/districts.mjs
  - code: docs/city/DISTRICTS.md
  - code: docs/city/CITY_DESIGN.md
verified_at: f04587d6
---

# The Infinite City

## Shipped reference geography

The city is the street-level view of the same operating environment, not an additional
world; compare [[colony-districts]]. The central plaza anchors twelve districts in a
four-by-three plan; beyond them, new blocks grow from the world seed
(`src/core/city/districts.mjs:1`, `docs/city/DISTRICTS.md:5`).
These are names from the existing map, not evidence of complete native Rust parity.

| Row | West to east |
| --- | --- |
| North row | Forgotten · Memory · Research · Technology |
| Middle row | Agent · Central · Enterprise · Creative |
| South row | Residential · Transit · Commercial · Entertainment |

The city directory and stable building identifiers are listed in
[the generated district atlas](../../city/DISTRICTS.md). City Hall, the Infinite
Library, the Staff Tower and the World Terminal are recognizable landmarks. The
Forgotten District contains an abandoned corporate tower, hotel ballroom and
Forgotten Platform. Those are scenery or optional fiction in the shipped reference
(`docs/city/DISTRICTS.md:163`); see [[forgotten-depths]].

## Design draft — the City of Unfinished Addresses (unverified)

Residents call the old mall *the Interior*. They speak of the city as *the Exterior*.
Neither word claims a separate dimension: a different view can make the same doorway
seem like another building. The original mall directory is kept intact in the
Central Administration Tower because new streets do not erase old destinations.

A recurring motif: each generation adds a brass address plate to its buildings,
but the first row of plates is blank. The blank plates are not missing database
records. They are a fictional mystery about who named the city before the founder arrived.

Suggested landmark textures: municipal brass, rain-dark concrete, cream tile, paper
directories, warm lights in occupied workspaces and clearly labelled scenery elsewhere.
No new actual city district or location ID is proposed by this page.

> ⚠️ Do not equate the city district number with the mall district number. The map
> is a different view with explicit stable identifiers.

> ⚠️ A fictional building, a new address or a decorative light may never imply
> a real purchase, task execution, failure, permission or agent consciousness.
