# NF-089 · Retained task triage inbox (Electron source slice)

Open **Station desktop → Work → Task triage inbox**, **Nexus → Task triage
inbox**, or **Atrium → Station tools**. This is a read-only view from the
existing authoritative local Harness, not a new task queue. The companion
[Approval attention inbox](APPROVAL_ATTENTION.md) covers recorded tool and
workflow approval queues; this panel does not duplicate those queues.

Choose a status and select **Read retained tasks**:

- **Queued**: stored priority descending, creation time oldest first,
  then original row order (the same order as the runner's scan, not its
  eventual scheduling decisions).
- **Waiting**: recorded `tasks.status = 'waiting'`, oldest stored update
  time first. This can include tasks awaiting subtasks. It does not infer
  a verified blocker, a waiting user approval, or duration in a state.
- **Failed**: retained failed task rows, newest recorded finish time first.

The result covers all local projects in the current world, including
older tasks excluded from the existing recent 50-row state view, and
shows up to 24 matching records from a maximum reviewed set of 1,000.
The count is exact for that set, and the display explicitly says how
many rows of the count are shown. If more than 1,000 rows match, the
entire view is unavailable, not a misleading partial count. No
cross-organization, cross-world, or all-application scan occurs.

Each selected record shows its stable task reference, title, current
stored project/employee names, priority and stored creation/update/finish
timestamps (UTC where applicable). Former employees' retained names are
not proof of current employment. Times are stored wall-clock record
values, not measured elapsed time or deadlines. The view is a snapshot,
not live execution, task correctness, or predicted dispatch eligibility.
A new explicit read replaces it; changing the filter clears old results.
No background poll is added.

**Open Command Mode task board** navigates to the existing task board
for established commands. That board retains its existing display limits
and may not show every old record listed here; this is not a deep link to
an exact row. **Open Approval attention inbox** navigates to the separate
approval queue review (with decisions in its original source desks).
Neither navigation itself starts, retries, queues, cancels, reprioritizes
or approves an operation. No additional task execution or editing action
is added here. The triage list and its references are useful even when
the older record is not in the Command board's short visible list.

Each row also offers **Open exact task in Curtain Archive**, a separate
read-only, one-use local deep link to that exact retained task's event
receipts. See [the deep-link contract](TASK_TRIAGE_DEEP_LINK.md) for its
selection, scope and limits. It does not open a generic Command board.

## Boundary and limits

- Native action requires exactly the active world ID and a fixed filter
  enum through the existing trusted-main-frame/world IPC gate. The main
  process resolves the current profile root and already-open Harness;
  a wrong world/root, closed Harness, invalid filter or database error
  cannot appear as an empty queue. Reading does not initialize a Harness;
  the ordinary Station's separate lifecycle remains unchanged.
- One SQLite read transaction, one fixed prepared status query, bounded
  1,001-row result before ordering, capped metadata byte lengths and
  strict UTF-8 decoding; no raw task goals, messages, errors, outputs,
  budgets, credentials, workspace paths, tool arguments, memories,
  model or provider settings are read into JS. Validate task and joined
  identity references, known priority, integer timestamps, terminal vs
  unfinished state and nonambiguous label metadata. Invalid selected
  rows refuse the view instead of fabricating labels/counts. Only after
  validation are up to 24 displayed records projected to the renderer.
  The native row key used for deterministic ordering and internal
  joined IDs are not returned.
- No database changes, model calls, file/network access outside the
  existing read-only local DB action, new permissions, recording service,
  or automatic dispatch. No additional store or migration needed. Stop
  All retains its effects; these recorded metadata remain readable
  while paused. Changing the world, accepted pause state or leaving
  the panel discards the old snapshot; changing filters invalidates a
  delayed read, and old attached/detached controls cannot navigate or
  paint a different panel. No report history, read receipt or state
  change is persisted by this inbox. Task state persistence and restart
  recovery remain the Harness's responsibility.
- The bounded query limits rows/materialized metadata and renderer size,
  not a hard SQLite deadline against a privileged corrupt DB or large
  platform-specific scan. This is an owner-local view, not isolation
  from a hostile same-user process. The status predicates apply only to
  the selected actual stored state, not every imaginable corrupt status.

This demonstrates only the bounded NF-089-1 task triage operation. A
universal cross-application/organization writable task inbox, exact
historical source-task deep linking, notifications lifecycle, general
recovery workflows, native graphical/platform accessibility and
performance measurements remain open. No native installer, real provider
or Godot validation claim follows.

## Verification

```sh
node --test test/task-triage.test.mjs test/approval-attention.test.mjs \
  test/command-board-ui.test.mjs test/desktop-launcher.test.mjs \
  test/station-finder.test.mjs
```

Tests run against disposable actual SQLite Harness rows through the native
action; old records beyond 50, multiple projects, stored queue priorities,
waiting and failed statuses, cancellation exclusions, existing actual
restart recovery of a running record into queued, strict malformed row
and oversized/capped fixtures, no read writes, and current-root/closed
world behavior. Mounted actual Station through Linkedom verifies direct
launcher, filter-specific results, no automatic reads, error/refusal,
held/detached stale controls, generic Command board navigation and
isolated world changes. Exact production main IPC and preload source
handlers are independently executed with lexical fixture dependencies.
The tasks are source/scripted fixtures, not live inference.
