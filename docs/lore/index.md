# LIMINAL OS lore -- documentation

The places, people, stories and worlds of LIMINAL OS, with verified reference geography and clearly labelled original narrative drafts. Story decisions require owner approval. This wiki does not grant permissions or certify native feature parity.

This directory is a wiki maintained by an LLM: linked markdown pages, nothing outside the
repository. The rules, and what the words Shipped, Design and Proposed mean here, are in
[`CLAUDE.md`](CLAUDE.md).

## Start here

New to the world, read in this order:

1. [[colony-districts]] -- the mall you stand in
2. [[starter-crew-and-factions]] -- who lives there
3. [[missing-platform-13]] -- the original optional case
4. [[world-registry]] -- what lies past the station
5. [[infinite-city]] -- the city surrounding the mall
6. [[first-closing-shift]] -- proposed opening chapter, chronology and canon decisions

Writing a new place: [[colony-districts]] then [[world-registry]].
Touching the case: [[missing-platform-13]] then [[colony-districts]].

---

## places

- [[colony-districts]] -- the twelve districts, levels, rail lines, gates and hidden doors
- [[infinite-city]] -- the sourced city geography and a new draft civic mythology
- [[forgotten-depths]] -- the generated corridors and proposed mystery FD-01

## people

- [[starter-crew-and-factions]] -- June, Kit and Moss, and the three seed factions

## stories

- [[missing-platform-13]] -- the optional case, its leads, endings and safety line
- [[midnight-bureau]] -- three reference fictional folio investigations
- [[first-closing-shift]] -- proposed origin chapter, timeline and canon-review ledger
- [[sovereign-charter]] -- proposed civic mythology for the future governance district

## worlds

- [[world-registry]] -- the eight worlds and how ETERNAL TRANSIT joins them
- [[eternal-transit]] -- the midnight station and proposed Night Dispatcher

---

## Browse on GitHub

[Colony atlas](places/colony-districts.md) · [Infinite City](places/infinite-city.md) · [Forgotten Depths](places/forgotten-depths.md) · [Starter crew](people/starter-crew-and-factions.md) · [Platform 13](stories/missing-platform-13.md) · [Midnight Bureau](stories/midnight-bureau.md) · [First Closing Shift and canon decisions](stories/first-closing-shift.md) · [Sovereign Charter](stories/sovereign-charter.md) · [World registry](worlds/world-registry.md) · [ETERNAL TRANSIT](worlds/eternal-transit.md)

## Using this wiki

```
/docs-sync     right after a deploy or release -- reads only what changed since verified_at
/docs-lint     integrity check (orphans, broken links, broken sources, stale, unverified)
/docs-query    ask the docs. If it is not there, the answer says so
/docs-status   commits not yet reflected, stale pages, recent work
```

Every page carries `verified_at`, the commit it was checked against. Change a source, run
`/docs-sync`.
