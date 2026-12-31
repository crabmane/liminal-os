---
title: Midnight Bureau field folio
type: story
created: 2026-12-31
updated: 2026-12-31
sources:
  - code: src/core/casebook.js
  - code: docs/city/DISTRICTS.md
verified_at: f04587d6
---

# Midnight Bureau field folio

## Shipped reference stories

The Bureau is an optional casebook feature, distinct from [[missing-platform-13]].
It can be reached from the Midnight District or the [[infinite-city]]'s Forgotten
District. The folio chooses among three fixed fictional scenes
(`src/core/casebook.js:59`, `docs/city/DISTRICTS.md:171`):

| Case | Fictional clue |
| --- | --- |
| The unlisted ballroom | A brass key opens a room absent from old hotel plans; a seating chart describes a room that never existed. |
| A call from the thirteenth floor | An abandoned switchboard rings for a removed extension; a paper directory calls it a wardrobe. |
| The duplicate lobby | A mirror shows another reception desk; two guestbooks carry signatures facing opposite ways. |

The feature is opt-in. It uses the identity and time of a persisted completion event
to select one story, not task content or output. The user examines a clue and may
archive or seal the fictional account. Disabling the folio preserves its progress;
an unverified source is unavailable (`src/core/casebook.js:117`).

## Design draft — future investigations (unverified)

[[forgotten-depths]] contains the suggested independent case FD-01. The Bureau
does not yet have a persistent cast or a stated origin. Its fictional records can
contradict one another, but its operational status must always be factual.

> ⚠️ A real completion event only selects an optional fictional story; its
> completion is not evidence of an anomaly, intrusion or security finding.
> Nothing in the folio starts work or grants capability.
