# LIMINAL OS lore -- documentation

The places, people, stories and worlds of LIMINAL OS, each claim tied to the file on main
that says it.

This directory is a wiki maintained by an LLM: linked markdown pages, nothing outside the
repository. The rules, and what the words Shipped, Design and Proposed mean here, are in
[`CLAUDE.md`](CLAUDE.md).

## Start here

New to the world, read in this order:

1. [[colony-districts]] -- the mall you stand in
2. [[starter-crew-and-factions]] -- who lives there
3. [[missing-platform-13]] -- the one story so far
4. [[world-registry]] -- what lies past the station

Writing a new place: [[colony-districts]] then [[world-registry]].
Touching the case: [[missing-platform-13]] then [[colony-districts]].

---

## places

- [[colony-districts]] -- the twelve districts, levels, rail lines, gates and hidden doors

## people

- [[starter-crew-and-factions]] -- June, Kit and Moss, and the three seed factions

## stories

- [[missing-platform-13]] -- the optional case, its leads, endings and safety line

## worlds

- [[world-registry]] -- the eight worlds and how ETERNAL TRANSIT joins them

---

## Using this wiki

```
/docs-sync     right after a deploy or release -- reads only what changed since verified_at
/docs-lint     integrity check (orphans, broken links, broken sources, stale, unverified)
/docs-query    ask the docs. If it is not there, the answer says so
/docs-status   commits not yet reflected, stale pages, recent work
```

Every page carries `verified_at`, the commit it was checked against. Change a source, run
`/docs-sync`.
