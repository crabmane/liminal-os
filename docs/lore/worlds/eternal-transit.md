---
title: ETERNAL TRANSIT — The Midnight Station
type: world
created: 2026-12-31
updated: 2026-12-31
sources:
  - code: editions/godot/data/world_registry.json
  - code: docs/multiverse/WORLD_SDK.md
  - code: docs/dream-colony/WORLD_DESIGN.md
verified_at: f04587d6
---

# ETERNAL TRANSIT — The Midnight Station

## Shipped reference directory

ETERNAL TRANSIT is the midnight station and transfer point for the eight
registered worlds. The routes form a hub-and-spoke graph, not a collection
of direct shortcuts. See [[world-registry]] for the full registry
(`editions/godot/data/world_registry.json:10`, `editions/godot/data/world_registry.json:53`). The colony's own
Violet Loop and Glass Shuttle belong to [[colony-districts]], not this graph.

## Design draft — The timetable without a date (unverified)

The station has no advertised opening ceremony. A broad arrivals hall smells of
rain on concrete. Brass clocks stand above the counters, their hands marking
different hours. The newest directory includes every registered destination;
the oldest is printed on translucent paper with its dates cut away.

Suggested fictional rules:

- The terminal's official departure board remains accurate about available routes.
  Unreliable old posters and stories are visibly fictional.
- Passengers use tickets as story souvenirs, not as access credentials.
- The corridor that returns to the mall must always remain available.
- A station employee called the *Night Dispatcher* (new fictional role, not a
  configured agent) keeps an archive of departures that never existed. Their
  account is a possible narrator, never an authority over real schedules.

Open question ET-01: does the Dispatcher recognize the ticket stamped 13, or only
the handwriting? No source answers this. Do not reveal it without owner approval.
The existing case remains as documented in [[missing-platform-13]].

> ⚠️ Do not add new world IDs, direct routes, real schedules or capability grants via
> lore. The checked registry is a data-only graph, and the original proposal is
> not a new executable integration.
