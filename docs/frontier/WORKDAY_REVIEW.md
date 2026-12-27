# Central Command Center — Workday review (NF-085)

The **Workday review** is a fixed, reusable manual quick action. Open
**Station desktop → Work**, **Station Finder `>DAY`**, the **Nexus**
district or **Atrium → Station tools**. The ordinary launcher pin is
optional; no physical traversal is required. Choose a local calendar
date (initially today) and press **Read workday review**. One explicit
read returns a selected-world snapshot of:

- Retained tasks with recorded queued, running, approval, dependency
  waiting and failed statuses, separately. Failed includes retained
  historical failed tasks; all task status counts are current records,
  **not** limited by the chosen calendar date.
- Pending tool approval records and waiting workflow review records,
  matching the existing approval attention inbox predicates. These are
  two different kinds of records; the same work can be represented in
  more than one group.
- Saved appointments whose actual instant intervals intersect the
  selected civil day, including overnight and overlapping appointments.
  The chosen date only filters this appointment count.

Counts are never added into a single workload or inferred urgency.
A recorded running task does not prove actual ongoing computation,
and a recorded approval does not prove the request is still eligible.
The calendar count is not attendance, reminders, duration, availability,
or a forecast. This quick action helps review all three sources without
opening/read-refreshing them separately. The report includes the
snapshot instant and direct, fixed buttons to Task triage, Command Mode,
Approval attention inbox, Automation Plant and Calendar. Those
desks retain their existing review and explicit authorization controls.

## Contract, scope and lifecycle

`liminal-workday-review/1` returns the current world, selected system
civil-day window, snapshot timestamp, five task groups, two approval
groups and one appointment group. Each group has only status, count
and reason. Counts are exact for the known matching retained state
predicates, up to the cap. Each task count reads at most 1,001 matching
rows in SQLite with a count-only projection; above 1,000 it is
unavailable, not truncated or guessed. Approval groups reuse the exact
existing snapshot predicates, timestamp validation and 1,000-record
cap; a malformed time is unavailable. The existing calendar decoder
validates the single bounded settings record (100 appointments,
100,000 bytes), then uses the same civil-day window and intersection
projection as Daily agenda; invalid or unavailable saved calendar is
unavailable, not zero. A missing saved calendar is the existing
valid empty calendar. System timezone drift during the snapshot
or invalid local clock refuses the result.

A single read-only transaction across the already-open unique physical
Harness binds exactly the active accepted world/profile before and after
SQL. No opening another runtime, arbitrary root, user-supplied command,
tool/agent dispatch, network, external data or new database. No
task/approval IDs, titles, goals, messages, errors, result, tool
arguments, agent information, calendar titles or appointment
timestamps returned. The bounded calendar settings row is validated
in main, never returned by this action. No save, clipboard, polling,
notification or action history. The static launcher route is a
user-selectable existing local preference; the report is not persisted.

The renderer accepts a strict response schema and known groups only.
Date changes, route/world/operation transitions, stale or disabled/inert
controls, modal ownership and forged replies cannot render or redirect
a current report. The old report is cleared synchronously on both
Stop and Resume, including held or failed acknowledgement, and
independently accepted pause/world change before other refresh awaits.
No automatic retry follows a failure. Reopen or explicitly read again.

## Verification and remaining work

```sh
node --test --test-concurrency=1 test/workday-review.test.mjs \
  test/approval-attention.test.mjs test/daily-agenda.test.mjs \
  test/desktop-launcher.test.mjs test/station-finder.test.mjs
```

Related 21/21 passed; final modal ownership correction focused 4/4.
Exact final source `75c9071dfdb1648477eb3f64fe608caf28d9f6c6`,
tree `a805991ce2c339121b9bb155fee70f24ecbda011`. Tests exercise
actual retained SQLite counts, actual pending scripted tool and
workflow gate records, known task status fixtures (not execution
claims), 1,000/1,001 bound, invalid saved calendar/approval timestamps,
cross-midnight and DST calendar count, private sentinel absence
and no writes/events; reopening, unopened/foreign/alias/after-read
world refusal, exact native handler/frame scope; actual mounted Nexus,
desktop and Finder, one explicit click, fixed route, no automatic
refresh, date/forged response rejection, held modal cancellation and
retry, held/failing/successful Stop and Resume, accepted pause and
world change. Existing approval, agenda, Launcher and Finder tests
passed unchanged. Full exact source: 1,511 total / 1,465 passed /
27 existing opt-in skips / 19 unchanged restricted-host Discord AF_UNIX
listen EPERM failures (all 19 confirmed); CORE rehearsal exit 0.

This credits only NF-085-1, a useful fixed manual quick action. No
arbitrary macro recording/replay, scheduled execution, command runner,
new task inbox, multi-organization aggregation, operational inference,
live/native GUI platform, resource measurement, accessibility or Godot
parity claim.
