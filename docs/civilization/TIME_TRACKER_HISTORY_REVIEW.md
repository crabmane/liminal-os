# Phase 4 — manual historical Time Tracker counts (Electron → Godot 2D)

In the existing Electron Time Tracker, explicitly select **Preview historical
counts for Godot**. The authoritative opened Harness checks the exact current
world, instance scope and saved record revision before producing a historical
snapshot. No timer is started/stopped, no clock is sampled, and no project or
employee roster is exported. The preview shows the readonly canonical JSON field and a derived exact duration summary.
It never writes to the clipboard, filesystem or a network. Manually select
and copy the JSON yourself if desired. The preview is cleared on any refresh,
change attempt, panel departure or accepted world switch. Stale/denied
revision and scope yield no report; an old asynchronous reply cannot display
in a new panel.

The closed canonical ASCII JSON contract is at most 256 bytes, exactly:

```
{"format":"liminal-time-tracker-history/1","edition":"electron","scope":"selected-world-history","counts":{"total":2,"stopped":1,"interrupted":1},"recordedWallMs":12345}
```

The example is synthetic. `total = stopped + interrupted`, total at most 100,
and recordedWallMs is the exact sum of stored stopped-record elapsed
milliseconds (at most stopped × 86,400,000). No duration is guessed for
interrupted records. With no stopped records, the encoded zero is the empty
sum; Godot displays that no stopped duration was recorded, not a measured
zero session. Active timers are entirely excluded. The Electron preview and both Godot
manual/approved-local receivers show total as raw milliseconds and
`H:MM:SS.mmm` (hours do not wrap), plus average per stopped record rounded
down to a whole millisecond. Interrupted records are excluded from the
average. With no stopped record both are unavailable; a real stopped
zero duration is distinct. This is display-only arithmetic on existing
values, not a new report field, record-level duration, or distribution. No individual durations,
IDs, revisions, world/project names, record timestamps, notes, tasks, or
other identities occur in the pasted JSON. Aggregate time can still disclose
activity; it does not establish attendance, billable hours, actual work,
employee productivity, agent activity or uptime.

Open **Review Time Tracker history** in Godot 2D Nexus or F6 World Directory.
Paste the exact JSON into the dedicated local text field and press Review
historical counts. The reader checks the exact canonical ordering/ASCII
lexical form and consistency constraints without trusting a permissive JSON
parser. Duplicate, extra, noncanonical, negative, float, oversized, inconsistent
and foreign-format content is refused. The result gives a SHA-256 digest of the
entered text and unverified historical counts. It makes no authentication or
live-sync claim, never creates a timer, does not persist data, and has no URL,
network, clipboard, automatic import, or loopback capability. In particular
the existing workforce/operations local receiver is not extended to accept
Time Tracker history. Editing/focus invalidates the prior review; oversize
input and undo history are scrubbed even if Review precedes the deferred
edit signal. Clear/Back/F6 revoke stale controls and discard source/result.
Reopening and restart begin empty.

## Evidence

`node --test test/time-tracker-portable.test.mjs` and existing Time Tracker,
Station, launcher and colony route regressions: 28/28. Actual SQLite-backed
source preview excludes active timer and all private labels/IDs, historical
duration aggregation, explicit Station preview, no clipboard action, stale
revision/foreign scope refused, pending old world response discarded.

`python3 editions/godot/tests/time_tracker_history_smoke.py godot`:
actual Node HarnessHub creates four disposable SQLite owner reports
(empty; stopped 12,345 ms + interrupted with active timer excluded; second
interrupted; 100 stopped × 24 hours, 8,640,000,000 ms exact). Godot 4.8
headless tests 25 cases (4 valid + 21 hostile) including exact byte/hash
comparison, and actual Nexus/F6 Station keyboard route, review, edit, refusal,
oversized immediate/deferred scrub, stale callbacks, manual Clear, Back and
separate process reopen. Profile bytes and mtime remain unchanged; writer
lease released. Godot may replace a supplied embedded NUL on JSON fixture
decoding; the resulting malformed text is still refused. Existing Calculator
83-case and mall-hub source regressions pass. All four existing presets
exclude the new test stage and generated UID, Python driver and Node fixture.
Actual Linux x64 PCK export 2,980,140 bytes SHA-256
`8cade118d0499d2e68f14a1be135ea49f464f2fae32a14f6aad4b72a188c3150`, includes
runtime parser, excludes new test paths, starts using local official Godot
headlessly and exits after three frames in an isolated profile. No native GUI,
actual physical copy/paste, signed package or Godot 3D Time Tracker parity
claim; this is a portable historical review, not a second authoritative timer.
