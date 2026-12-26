# NF-097 · Department performance (Electron source slice)

From Residential District → **HR Department** (the existing HR Station
entry), open **Review department performance**, select one listed department,
and click **Read department report**. The picker reads an already-open
local Harness. The report does not initialize a runtime, create a task,
execute a model, scan a workspace, change a permission, schedule work,
export data, or add a storage service. It remains available while dispatch
is paused. Reload the report after changing staffing. No automatic review
runs in the background.

## Meaning and denominators

- Current active members: current saved department assignment and no recorded
  firing. Former staff are excluded even if their historical records remain.
- Retained tasks: all projects in this world's existing Harness, but only
  tasks belonging to those current active members. These are **current
  membership** counts, not historical department assignment at execution.
- Done / terminal: done records divided by done + failed + cancelled records.
  Queued, running, waiting and approval are shown separately. A recorded done
  state does not verify correctness, model inference, user approval, hours
  worked, or actual live activity. With no denominator we display unavailable.
- Owner-accepted checked tasks / recorded done: distinct task IDs whose
  saved acceptance evidence revalidates through the existing checked-task
  acceptance validator. The approval, check, task, fingerprints and linked
  events are checked as retained by that validator. If a detailed check cache
  row was pruned, the validator relies on retained typed evidence. This does
  not verify the current filesystem or prove that stored records are signed
  or untampered. Duplicate/malformed/unlinked records are excluded and
  counted. Scripted and no-scripted-marker buckets are distinguished; the
  latter is not proof of real model use.

## Safe bounds and scope

The report shares the existing workforce row/count validation inside one
SQLite read transaction, not a second operational database or an unbounded
call to every employee's review. The existing workforce cap is 500 selected
roster entries and 1,000,000 matched task rows; over-limit or invalid relevant
references/statuses are refused. Department selector IDs and display names
stay in the owner-local panel. The report returns only the selected world,
opaque scope, department ID, fixed state enum/counts, and accepted-evidence
counts/status; no task/employee identity, task title, goals, output, credentials,
check output or model names cross the report IPC boundary. The scope requires
the exact already-open world instance, and the same-world wrong profile root
is refused. No external transfer occurs.

The checked-evidence review examines at most 32 `performance.accepted` rows
for current active department members. If more exist, accepted metrics are
explicitly unavailable (not partial or zero). Before validation, each
candidate task must have at most 1,000 same-task/agent events, at most 256
related tool/approval records per table, and at most 2 MiB summed stored
field bytes across the relevant selected task/project/events/calls/approvals
and linked check. The preflight accounts for every declared table column,
including INTEGER-affinity fields (SQLite permits malformed text/BLOBs there),
and the reused checked-task validator selects only the columns it needs.
Stored tool-call arguments must match exact UTF-8 JSON.stringify bytes; an
ambiguous duplicate property cannot be validated by semantic digest alone.
Scope mismatches or malformed/noncanonical typed receipts
are excluded; over-limit evidence yields an unavailable acceptance metric.
The underlying task-state counts remain distinct. This bounds selected rows
and payloads, not a wall-time guarantee for a very large SQLite database;
there is no production-scale latency or RAM benchmark yet.

The HR UI checks exact response shape/count relationships and the current
mount/selection before and after async reads. Replacing the picker invalidates
its old controls, and changing selection or world discards old results.

## Evidence and limitations

`node --test --test-concurrency=2 test/department-performance.test.mjs
 test/performance-review.test.mjs test/workforce.test.js test/workforce-ui.test.mjs
 test/hr-ui.test.mjs test/workforce-private-native.test.js
 test/workforce-private-station.test.mjs test/colony-performance.test.js
 test/frontier-feature-manifest.test.js` on Linux Node 24.24.0: 20 tests,
15 passed, five existing opt-in private-network rehearsals skipped, zero
failures before the independent-review correction. Focused runner elapsed 4.74 s; the two new tests completed in about
0.70 s combined test-runner elapsed (not a production resource benchmark).
The actual disposable Harness creates and runs a scripted local check after
an exact user approval, separates verified owner acceptance from plain done,
excludes a former and foreign department, observes real current transfers,
refuses duplicates/forged links/corrupt typed event JSON, tests the record and
byte limits, and reopens the actual SQLite profile. The Station DOM entry is
exercised with stale controls, a delayed world response, forged response
fields/counts and exact registered main/preload source IPC in a VM. No live AI
provider was used. Offline CORE rehearsal exits zero. Independent review found
SQLite numeric-affinity byte caps could be bypassed and duplicate tool argument
keys could pass the old semantic digest. The corrected report preflights every
column and narrows verifier selections; actual disposable SQLite probes put
oversized TEXT/BLOB data into each previously omitted numeric-affinity column
in the tasks, approvals, tool_calls, projects and check_runs tables. Duplicate
JSON tool arguments are rejected. Corrected focused regressions pass; the full
suite before this correction had 1,374 tests, 1,328 passed, 27 skipped and 19
unchanged restricted-host Discord Unix socket listen EPERM failures (141.14 s).

This supports only NF-097's bounded useful source operation. It does not
complete the department reporting feature or the cross-platform requirements.
Actual provider/financial ledger comparisons, historical department
membership at execution, richer outcome analysis, management decisions,
production-scale resource measurements, native graphical/accessibility and
Godot edition parity, migration/backup rehearsals and signed/tamper-evident
proof are still unverified or unimplemented. Never use this report to
promote, dismiss, rank, or grant tools to employees automatically.
