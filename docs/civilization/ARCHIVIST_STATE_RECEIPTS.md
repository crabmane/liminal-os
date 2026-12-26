# Archivist project state receipts

The existing Curtain Archive already provides a world-wide unfinished work
report, per-task retrospective and literal memory retrieval. This additional
read-only view compares **stored task status against the latest stored
`task.state` event** for one explicitly selected project. It does not repeat
the unfinished work list or infer forgotten work, completion or active agents.

Open **Curtain Archive → Choose project state receipts**, select one listed
project and choose **Compare stored states and receipts**. Each bounded row
contains task ID, sanitized display title, recorded task status/update time,
and, if valid, the latest event receipt ID, UTC timestamp and status. Categories:

- **Recorded states agree:** the two stored state strings match, not proof of
  successful work, execution, quality, a release gate or current permission.
- **Recorded states differ:** the two stored strings disagree. This may reflect
  history, recovery, editing or a corrupt record; no automatic correction.
- **Stored row state unavailable:** a canonical receipt exists but the current
  row has an unsupported state.
- **No task.state receipt returned:** no exact matching event type exists.
  A newly created task can legitimately have only a task-created receipt.
- **Latest receipt invalid:** malformed UTF-8/BOM/oversized/noncanonical event or invalid
  timestamp/ID; an earlier valid receipt is not substituted. The original bounded
  SQLite BLOB bytes are decoded fatally and compared to exact canonical UTF-8.
  A genuine encoded U+FFFD is distinct from malformed UTF-8.

Only current task links to the selected project are included. A task moved to
another project appears under its current project when manually reviewed again;
the event ID describes the task's stored history, not proof it happened within
that current project. The view is historical as of the explicit read and does
not follow mutable task state live. It displays at most 50 task IDs ordered
lexically, flags additional records and skips malformed IDs. Existing project
roster is bounded to 100 validated current projects. No raw goal, result, error,
event reason, provider or memory content crosses the renderer boundary.

The existing opened Harness/organization world context and opaque scope are
required. Reopening/switching invalidates the old scope; no read starts a runner,
opens a closed world, invokes any model/tool, writes data, or authorizes an
action. Paused worlds can still be reviewed explicitly. On a newly accepted world or
pause change the existing Curtain holder is removed synchronously, before any
later crew/case/research await, and existing semantic cleanup is invoked.
Late responses cannot repaint the removed panel.

Validation:
`node --test test/archivist-state-receipts.test.mjs test/curtain-archive-ui.test.mjs test/curtain-archivist-ui.test.mjs`
uses actual disposable SQLite and DOM fixtures for stored agreement/disagreement,
missing and corrupt latest events, project transfer, foreign/world/reopen
refusal, caps, no writes, explicit project selection, and stale delayed
render response. This is not a native GUI or live provider test.
