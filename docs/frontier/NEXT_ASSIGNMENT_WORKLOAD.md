# HR: next assignment workload preview (NF-094)

The existing Electron **HR Department** (physical Residential District, conventional Station launcher or Finder) has a **Next assignment workload preview**. This is a bounded planning recommendation for a *new, not-yet-queued assignment*, not an existing unassigned task. The existing task schema requires an assigned employee and the existing Command Mode task creation remains unchanged. The preview never pre-fills that form, assigns or reassigns a task, changes an employee or a class, schedules execution, invokes a provider, requests an approval or changes a permission.

Choose a current project and, optionally, an exact **saved professional class**, then click **Preview next assignment workload**. The project names are the existing owner-visible choices; control/format/direction characters and backslashes are escaped, and each choice includes a short project UUID (full UUID in a prefix collision). The recommendation returns the selected project ID, optional class, aggregate exclusions and the equally scored least-queue examples only. It does not expose unrelated project names, project contents, task titles/goals/results, task IDs, credentials, provider settings, budgets, memories or permissions.

## Selection and ranking

The snapshot is derived from actual persisted employee and task records in the current world (and only that active, uniquely identified physical Harness). A saved class is descriptive, **not** a verified capability, permission, certification, skill or evidence that someone can perform the proposed assignment.

The roster is split into mutually exclusive categories. An employee is counted once, by the first applicable rule in this order:

1. Former employee (recorded dismissal).
2. Recorded offline state.
3. A recorded approval/waiting task or recorded approval, blocked or dependencies state.
4. One or more recorded running tasks.
5. Other recorded state outside idle/completed/failed, with no preceding rule.
6. No saved class when a specific class filter was selected.
7. Different saved class when that exact filter was selected.

Remaining employees are candidates under these conservative *recorded-state* rules. Even recorded idle, completed or failed state does not establish live availability, working hours, model capacity or actual suitability. Queued tasks still count. A top candidate is not a promise that new work can be started.

For the candidates, count actual queued tasks across **all projects in this selected world** (aggregate only, so an employee is not treated as free merely because their other work is outside the selected project), and separately count the selected project's queued tasks. Delegated queued tasks count as individual records. Terminal tasks do not count toward the queue. Rank lower world queue first, then lower selected-project queue. Every employee with the same minimum pair is tied; at most 12 equal-score examples are shown in stable UUID order, with the full tie count. The ordering of equal examples is not a preference. A valid result with no candidates states that no suggestion was made under these rules, not that no person or model is available. Invalid or oversized records return **unavailable**, not a zero workload.

This is distinct from the existing descriptive workforce snapshot, worker capacity measurements, Workday review and HR class history. It estimates neither work effort nor fairness, real-time utilization, project capability, model health, cost, security authority or executable capacity. An owner separately chooses a Task agent and queues in Command Mode, where existing controls and permission rules still apply.

## Bounds and lifecycle

The native action validates the exact selected project before reading world queue metadata. One read-only SQLite transaction validates a bounded roster of at most 128 employee records (including former), 128 projects, and 10,000 retained task metadata rows (including terminal statuses). The query never selects task prose or provider data; it checks canonical UUID references, stored class/revision and recorded state, task status and parent/depth relationships. Any invalid active record, task reference/status or over-limit input refuses the entire preview; it does not silently truncate a queue. Former employees remain excluded without reading their name/class details. The current unique physical-world scope is checked before and after the transaction; a different, closed or aliased store and changed selection cannot return the old report. No new service or database is opened by the preview.

Changing project/class, a relevant recorded task/employee event, explicit HR reopen, direct map/view routes, Finder/idle, Stop/Resume or world changes clears old results or revokes mounted controls; stale pending responses cannot render under another selection. A fresh owner click is required. The renderer also rejects impossible aggregate counts: the eligible count multiplied by the minimum displayed world queue cannot exceed the bounded task-row limit. This is snapshot validation, not ongoing workload monitoring. Native packaged and Godot integration and actual hardware/resource measurements remain open.

## Verified source evidence

- Exact final corrected source `0bfd05285b16ed18187c840afb81f1c078fd7d03`, tree `f1df8edfc712ab29edeefab5e8a1e791899534c1`.
- Author 24/24 related tests (six new actual workload-preview source/SQLite/mounted tests plus 18 workforce, class history and employee-tool-policy tests). Actual saved project and agent identities, queued tasks/child assignments, actual persisted status transitions and class changes, actual former employee dismissal, no provider execution; fixtures do not claim live running/availability. Cross-project counts and minimum tie rule, overlapping exclusion precedence, exact class/no-class, bounds, corrupted terminal/active metadata, foreign project before global lookup, current unique physical scope, alias and mid-read drift, restart, unchanged DB/WAL/tasks and zero provider dispatch. Actual production main handler/preload source scope, mounted physical/conventional HR, escaped similar project names, no unrelated project name in result, forged impossible aggregate, held map/reopen/Stop/Resume/world and actual event invalidation.
- Independent 23/23 final exact tests, plus direct aggregate boundary (two eligible at 5,000 world queued is allowed; 5,001 or 10,000 each refused), project UUID prefix collision and bidi labels correct. No new permission, task mutation or false availability claim.
- Exact final full source: 1,581 total / 1,534 passed / 28 skipped / 19 unchanged restricted-host Discord AF_UNIX listen EPERM failures. CORE exit 0; the full restricted-host suite is not green.
- One narrow criterion NF-094-1 verified; standalone 57/400 narrow criteria (14.25%), 0/100 fully verified features. Capacity-aware production balancing/scheduling, model/worker availability, budget/permission integration, native package/Godot and platform validation, performance measurements and stable release remain open.
