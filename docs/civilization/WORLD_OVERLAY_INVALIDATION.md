# World-switch overlay invalidation

Electron already designated Expansion, Conference, Server Room, Broadcast,
Curtain Archive/Council/Advisory, Enterprise, Engineering Evidence, Website
Studio, Retail layout, Calendar and DreamNotes to close after a world switch.
However, the old mounted holder could remain visible after the authoritative
new summary while later crew/case/research operations awaited their responses.

The existing close list now synchronously invalidates and removes the former
mounted holder, invoking any registered cleanup, immediately after accepting a
changed world's summary. Existing navigation messages and choices remain.
It does not close additional overlays or change ordinary passive same-world
refresh; intentional unsaved draft behavior is preserved. Server Room and
Curtain Archive retain their previously implemented pause-change invalidation;
other panels' pause semantics and separate Workforce HR/Office work are
unchanged. Backend world scoping remains authoritative; this is a renderer
visibility/lifecycle fix, not additional data access authority.

Actual Station DOM + disposable SQLite tests hold the later harness-state
refresh after the new summary: the appointment and unsaved calendar draft,
saved note and unsaved note body are no longer mounted at that point. Same-world
passive refresh keeps existing editor and draft; late prior-world note response
cannot repaint. No write or additional world is opened for these checks.

Validation:
`node --test test/world-overlay-invalidation.test.mjs test/calendar.test.mjs test/dream-notes.test.mjs test/conference-board.test.mjs test/enterprise-panel.test.mjs test/enterprise-engineering-evidence-ui.test.mjs test/enterprise-website-ui.test.mjs test/archivist-state-receipts.test.mjs test/curtain-archivist-ui.test.mjs test/curtain-archive-ui.test.mjs test/curtain-advisory-ui.test.mjs test/retail-layout-panel.test.mjs test/broadcast-district-ui.test.mjs test/docker-server-room.test.mjs test/resource-mcp-server-room.test.mjs`
(45 tests passing in the Linux source/DOM fixture; no native GUI claim).

## Ordered refresh and operational interaction follow-up

The older summary regression is corrected with a latest-initiated generation
and locally staged dependent colony/harness/staff/case/research reads. Only
the exact still-current generation/data/project can commit; callers recheck
their returned generation before rendering. Background readers sequence their
own commits and reject stale world epochs. The accepted changed-world summary
invalidates prior harness/theme/station references.

Already authorized operations remain backend-owned. UI continuations capture
the accepted world epoch and explicit operation/route generation, not a
repeated world ID. Stop/Resume, accepted pause transitions, intentional new
routes and project selection changes invalidate older continuations. A late
result cannot fetch a receipt, reroute, focus, or display an old notice over
the current view. A normal completion with no newer interaction still reads
and opens its scoped receipt. Passive same-world refresh alone does not
invalidate unsaved editors.

`node --test test/refresh-generation.test.mjs test/world-overlay-invalidation.test.mjs`
exercises actual app DOM with controlled synthetic summary and every later
projection response, same-world reorder, true A→B→A, stale background reader,
held authorized run across ABA/Stop/route/project changes, and legitimate
current-route completion. Existing private Calendar/DreamNotes held-refresh
fixtures also pass. No live provider, backend command or native GUI claim.
