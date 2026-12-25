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

Separate outstanding observation: a synthetic held older summary can currently
arrive after a newer world summary and regress the displayed world label.
That overlapping-refresh ordering concern is distinct from this immediate
holder invalidation and is not claimed fixed here.
