# Research Institute — retained research links (NF-040)

Electron entry: **Memory Archive** from Archive district, Atrium tools,
Station desktop launcher or Station Finder (`>MEM`) →
**Research Institute · offline collection**.

1. Choose **Choose research project**, an existing project, then **Load
   research records**. Review the current page of up to twelve saved
   revisions, including titles and title/body fingerprints.
2. Select two to six records and choose **Map retained research links**
   within 60 seconds. The private collection and the provenance coverage
   assessment are separate operations using the same one-use page; reload
   before another action. No copy approval is needed for mapping.
3. Read the numbered node list and explicit edge list. An edge identifies
   exact byte equality of the same field among two selected, current
   retained memory rows. There are three relations: same recorded source
   reference, same recorded agent identifier, same recorded task
   identifier. Matching recorded fields are not verification of the
   underlying website, document, identity, task or its execution.

No normalization, semantic inference, source truth, agreement or contradiction
is inferred. Values that are absent, malformed, unsafe or unavailable do not
make edges, even if the same invalid bytes occur in multiple records. A
node with zero edges is isolated **within this selection**, not disconnected
from all project knowledge. This is a complementary selected-evidence
view, not a replacement for the existing memory knowledge graph which
can resolve eligible actual stored project/task/agent relationships.

## Contract and bounds

`liminal-research-links/1` returns the current world, scope, project,
ordered `nodes` (reviewed memory ID, current version, title/body SHA-256)
and `edges` (from/to reviewed memory IDs, fixed relation). Pair order
is deterministic according to the explicit selected node order, with
up to 6 nodes and 45 edges (3 kinds per 15 distinct pairs). No self,
reversed or duplicate edge is emitted. The UI validates exact keys,
ordered node correspondence, dense bounded arrays, endpoints and
canonical relation order before rendering. Titles already visible on the
page supply the labels, not a new disclosure. Source references, linked
agent/task IDs, fingerprints of those metadata values, bodies, names, task
results and raw paths/URLs never enter the response. The UI does not open
any linked record, source or network destination.

The existing strict one-use selected research page checks exact project,
version, origin, stored time and title/body fingerprint and bounded current
metadata tags in one read-only transaction. A unique already-open
physical Harness directory/database identity is checked before and after.
Expired, replayed, foreign/unselected/deleted/changed rows or scope drift
fail without a result. Nonmaterialized metadata compares its unavailable
category rather than unknown bytes; such metadata cannot establish equality.
Only safe bounded recorded current bytes participate (source reference
<=400 UTF-16 units and 1,600 bytes; UUID identifiers <=36 bytes).
No row changes, events, external lookup, extra database, provider,
agent, tool or file action. This is the local owner renderer boundary,
not a grant to agents or proof of multi-tenant isolation.

The graph is not persisted, exported or sent. Selection changes, page
reload, Archive/Finder reopen, world or route change and Stop/Resume
(including held/failed acknowledgement) remove stale controls/results.
An accepted independent pause transition clears the selection before
later refresh awaits, without removing the ordinary Archive.

## Verification and remaining work

Actual source tests:

```sh
node --test --test-concurrency=1 test/research-links.test.mjs \
  test/research-provenance.test.mjs test/research-collection.test.mjs \
  test/knowledge-graph.test.mjs
```

14/14 pass on exact source 9f91a2605543b0d4d6b7d55c1f59327a9291abe8,
tree 1a4f5e26eb17f497a8bfa94748379a188a142f45. The five new tests
cover actual retained SQLite equal and distinct values, 45-edge maximum,
malformed/oversized and absent values, private sentinel absence, reopened
scope, no writes/events, changed/deleted records, malformed selection,
alias before read, world drift and deadline; actual mounted Archive
select/map/read, forged extra fields, stale/detached/inert/Finder/world
held response, exact native main-frame/world handler, and held/failing/
successful Stop/Resume plus independent accepted pause removal. The
existing provenance, collection and general knowledge graph tests pass.
Exact full source: 1,503 total / 1,457 pass / 27 existing opt-in skips /
19 unchanged restricted-host Discord AF_UNIX listen EPERM failures
(all nineteen confirmed); CORE rehearsal exit 0.

NF-040-1 is one useful bounded operation only. Full evidence graph across
collections, resolved archival citation relationships, independently
verified source identity and contradiction links, native GUI and platform/
accessibility/resource measurements and Godot parity remain open.
