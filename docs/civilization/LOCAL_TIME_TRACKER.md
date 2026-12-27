# Phase 4 — private owner Time Tracker (Electron)

Open **Nexus → Time Tracker** or **Station desktop → Personal → Time
Tracker**. Optionally select a real existing project in this world before
Start. The Start and Stop buttons record one local owner timer per selected
world. Refresh elapsed / reload makes a new explicit device-wall-clock
measurement; the screen is a snapshot with checked time, not an invented
ticking counter. Closing the view, switching worlds, Stop All for agent tasks,
or closing the app does not silently stop or reassign the timer. Its elapsed
wall time includes time while the application is closed. It does not prove
attendance, active work, employee productivity, billable hours or device
uptime, and does not start tasks, agents, models, permissions, reminders,
external services, or background processes.

A maximum of 24 hours measured per timer and 100 history rows is supported.
No row is silently removed; starting after the cap refuses. When the device
clock is unavailable, earlier than the active start/observed clock in this
open harness, or elapsed exceeds 24 hours, the app refuses to record a
duration. Explicit Interrupt and Confirm interruption record an unknown
duration/end rather than guessing. Within one open harness an observed
rollback stays refused even if the clock is corrected before Stop. Across
restarts the persisted start and prior recorded times are checked; device
wall-clock jumps not observed in that process cannot be independently
detected. This is a local wall-clock stopwatch, not secure timekeeping.
The next timer cannot start with a clock earlier than the last recorded
session start/end. No automatic retry or outcome inference.

The record uses the existing Harness SQLite settings store at a distinct
canonical v1 key, not a separate database or timer runtime. Strict bounded
byte decoding, exact field sets/types, canonical JSON serialization, UUIDs,
project existence, chronology, finite UTC milliseconds and per-record
duration consistency all must pass. Invalid data is not overwritten. A
renderer write requires current opened world/instance scope and exact
revision, plus exact active timer ID for Stop/Interrupt; no caller clock,
employee association, path or tool input is accepted. An unavailable/stale
reply requires reload before another change. A world change immediately
detaches and scrubs the old view before slow later refresh work, without
altering original stored timers. The optional known display pin is only a
launcher preference.

Verified backup restore preserves valid completed/interrupted local records,
converts an existing active timer to an interrupted record with unknown
elapsed/end, and issues a fresh revision. Invalid/unlinked data is omitted by
the existing safe settings wipe instead of being trusted. Restore never arms
a running timer or invents its finish.

## Evidence

`node --test test/time-tracker.test.js test/time-tracker-station.test.mjs`

Actual disposable SQLite persistence/reopen, real wall sampling and injected
rollback/time-limit fixtures, exact current-world/instance/revision refusal,
duplicate/oversize-NUL/noncanonical/foreign-project refusal, 100-record
capacity without eviction, no task/approval creation, and actual existing
world backup/restore interruption. Real Station source in Linkedom with
actual Hub/SQLite through both Nexus and desktop route proves optional project
link, explicit start/stop/interrupt, elapsed refresh, stale revision refusal,
and accepted world change while original read and later harness refresh are
held: private old panel is scrubbed; stale holder cannot send or display a
late reply; other world remains empty; original timer remains in its own
profile. Native GUI/screen reader, physical device clock changes, Godot Time
Tracker parity, cross-edition synchronization, and complete Phase 4 remain
unverified. POOLNET's existing Godot focus-session timer is distinct; no
automatic linkage or migration.
