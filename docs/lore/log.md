# Work log

Append-only. Newest entries at the bottom.

---

## [2026-12-21] setup | docs/ wiki scaffolded

- Categories: places - people - stories - worlds
- Baseline commit: `278cb11`
- Created: `docs/{CLAUDE,index,log}.md`, `raw/`, 4 `.claude/commands/docs-*`,
  and `.claude/scripts/docs-lint.py`

## [2026-12-21] seed | started in grow mode

- Correction to the entry above: the wiki is in `docs/lore/`, so read its paths as
  `docs/lore/{CLAUDE,index,log}.md` and `docs/lore/raw/`.
- Written from the sources, not split from an existing document:
  [[colony-districts]], [[starter-crew-and-factions]], [[missing-platform-13]],
  [[world-registry]]. All at `verified_at: 278cb11`.
- Read for them: `docs/dream-colony/WORLD_DESIGN.md`, `src/core/casebook.js`,
  `src/core/crew-life.js` (pair scenes), `src/core/colony.js` (seed constants),
  `src/harness/desktop.js` (starter crew), `editions/godot/data/atlas.json`,
  `editions/godot/generate-atlas.mjs`, `editions/godot/data/world_registry.json`,
  `editions/godot/src/world_registry.gd`.
- Not covered yet: the seven other worlds' own lore, district rooms and interiors, the
  Greenhouse colony and Passage Gate wings, `docs/DREAM_COLONY.md`, and how factions
  change during play.
- Contract changes from the scaffold: `docs/lore/` as the home, the status words, the
  source-to-page table, and the note that the plugin's hooks do not see this wiki.
- The Platform 13 Service Concourse (draft PR 143) is recorded as Proposed on
  [[missing-platform-13]] only.

## [2026-12-22] sync | Service Concourse merged

- PR 143 merged on 2026-12-22, so the entry above that calls the concourse "draft PR 143"
  and "Proposed" is out of date. Its code, data and brief are on main.
- [[missing-platform-13]]: the section "Proposed, not on main" is now "Proposed lore, now on
  main: the Service Concourse". It cites the brief and stays out of the case sections, because
  the brief itself says "proposed environment, not shipped canon". Canon stays the project
  owner's call.
- The page was re-checked at `ee7cf9e`. Its three earlier sources are unchanged since
  `278cb11`.

## [2026-12-31] grow | the city and a proposed founding mythology

- Added [[infinite-city]], [[forgotten-depths]], [[eternal-transit]],
  [[first-closing-shift]] [[sovereign-charter]] and [[midnight-bureau]]. Reference anchors reviewed at
  `f04587d6`; original stories are unverified drafts, not canon or shipped scenes.
- Indexed all ten pages for GitHub readers and introduced six explicit owner
  canon decisions (LOR-01 through LOR-06). The old case and world graph are unchanged. Refreshed the four existing pages against current source; Godot reference Casebook and the Midnight Bureau now have accurate source notes.
- No application code, saved profiles, permissions, or operational state changed.
