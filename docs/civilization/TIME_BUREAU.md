# Next Frontier · Time Bureau (Electron source vertical slice)

This is a bounded, local history reader, **not** a computer-activity recorder.
Open Command Mode → Memory Archive or Nexus → Curtain Archive (also available
through Atrium Station tools). Choose **Choose project replay**, choose one current
project, optionally select a UTC date, and start the finite replay. A blank date
preserves the existing all-retained-events replay. An unfinished or invalid native
calendar field is refused rather than treated as an intentionally blank date.
Changing the selection invalidates any prior cursor; replacing the picker
invalidates all callbacks retained from the old controls. Change the date/project or
leave the panel to discard the displayed page. Further pages require a click.

The daily view projects the existing Harness `task.state` events through the
same replay controller and SQLite event table. It uses the selected UTC
calendar day's half-open interval `[00:00:00, next 00:00:00)`; the displayed
states and event IDs come from the stored events. The daily counts describe
**the valid transitions on this page only**, not people, elapsed work, completed
jobs, all-day totals, or proof of execution. Only current task-to-project links
are used; old links, unrecorded transitions (including initial task creation),
noninteger dates and events outside the UTC day are not captured. Malformed
payloads encountered within the selected day are omitted and counted. The
existing 25-row pages, 200-page cap, 500-task membership cap, current listed
project membership, five-minute monotonic cursor expiry, frozen event-ID
high-water mark, one-use opaque cursor, and session/world checks remain in
force. This is a finite replay of retained rows, not tamper-evident evidence or
an immutable database snapshot against external changes.

No new database, retention policy, event type, worker, file access, model API,
network request, external export or mutation is introduced. The existing owner
Memory Archive supports separate memory record inspection and deletion; this
view does not delete or rewrite operational audit history. No screenshots,
screen recording, meeting audio, OCR, accessibility extraction, raw keystrokes,
password collection, application exclusions, private cloud handoff, or
background recording are implemented. These require their own privacy review,
opt-in and platform validation. Daily history is loaded only on an explicit
owner action. Neither Godot edition gains this UI yet. Data and keys must
remain in the active world; only event ID, task ID, UTC timestamp and
allowlisted state cross this IPC boundary, plus page/scope metadata.

Source validation: `node --test test/time-bureau-project-history.test.mjs
 test/core-project-replay.test.mjs test/memory-ui.test.mjs
 test/curtain-archive-ui.test.mjs test/curtain-archivist-ui.test.mjs
 test/curtain-journal-ui.test.mjs` (21/21 on Node 24.24.0, Linux x64,
focused baseline run). Tests use disposable actual Harness SQLite
profiles, explicit date-start/end milliseconds, multiple pages, foreign
projects/worlds, reopened storage, malformed/hostile requests, duplicate JSON
receipt refusal, stale date results, existing replay behavior, actual
Memory Archive DOM entry, and registered main/preload source via VM with real
Harness actions. Offline CORE rehearsal exits zero. This is source/VM evidence,
not native Electron rendering/accessibility, full-dataset indexing benchmark,
third-party capture integration or production validation. The first source
review found a detached picker callback could reissue the replaced selection.
The corrected source independently binds callbacks to the current picker and
validates the current date before reading or displaying any page. The original
21 focused tests plus the independent review probe (four tests) passed 25/25;
the actual Archive test also checks detached Start/Next/project/date callbacks,
programmatic selection mismatch, and incomplete native date validity before an
input event can disable the button. The earlier exact source baseline (before
this UI-only correction) ran 1,254 full tests: 1,208 passed, 27 skipped, and
19 unchanged restricted-host Discord Unix socket listen EPERM failures. No feature-wide
completion percentage is asserted; targeted Next Frontier items 3, 7 and 9
remain partial because this only observes LIMINAL's own retained task-state
history and is manual, not automatic daily activity summarization.
