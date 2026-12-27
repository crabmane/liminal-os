# AI University · retained specialization profile history

Open the Residential HR Department or choose HR Department directly in the
Station Finder/launcher. On an active employee's existing professional class
card, **Review specialization history** reads their currently saved class and
actual retained `agent.class` transitions (recorded event ID, UTC timestamp,
previous and selected built-in class). Unselected classes are shown as “No
class selected.” A draft class change clears the readout and cannot be used
to request history for an unsaved selection. Reopen the current staff file
if the employee was dismissed, rehired, or the saved class changed.

The new read is bound to the selected current employee UUID, exact saved
class revision (including a null initial revision) and current employment
version. It only uses the already-open selected-world Harness through native
main-frame/current-world IPC and checks unique physical identity before and
after the read. A single transaction projects only bounded class metadata
and the employee's typed class events in the newest 10,000 global event IDs;
it does not materialize a full employee record, task, provider or permissions
row. At most 32 class change events are reviewed. Exceeding the count returns
an explicit unavailable result, not a misleading partial timeline. Strict
UTF-8, canonical exact event fields, known class IDs, legal non-no-op
transitions, null task association, increasing event IDs and a contiguous
retained chain ending in the currently saved class are required. Malformed,
changed or inconsistent evidence is refused without mutation. If no event
rows remain (e.g. after retention or a restored selection), only the saved
class and lack of retained events are shown. Older records outside the window
are not examined. Recorded event order may differ from clock order; this is
local retained history, not a complete or signed attestation.

The renderer rechecks exact saved revision, employee, employment, fixed class
catalogue IDs and the chain. It clears prior results at draft selection,
explicit class save, matching class/hire/fire events, route re-opening or
exit (old controls synchronously disabled while next HR state loads), Stop/Resume before native acknowledgement, and accepted world change;
pending results cannot replace the current view. Existing assignments,
profession, provider, work, approvals and budgets are untouched. Nothing
exports, writes, dispatches, infers skill or model performance, or grants
permissions. No new persistence or runtime is created.

This covers the narrow NF-026-1 retained specialization profile history;
more advanced specialization evidence, native accessibility and package
validation, device/platform performance and cross-edition behavior remain
unverified.

## Frozen corrected source validation

Exact corrected source `16f98d90790a1f55cbf0ea673da98e50a4bb6a16` (tree
`e63e291512e5c952c6a466412ac440ee01dd9814`): 19/19 related HR/Academy
regression source tests passed. Independent review reproduced an earlier
source's old connected card during a held same-route HR state reload and
held Resume acknowledgement. The correction binds the mounted route and
operation epoch, synchronously marks prior controls stale, and separately
checks the binding when late controls are constructed. Independent re-review
approved the corrected source: both retained callbacks make zero new reads.
Actual mounted tests also force old callbacks during held Stop and Resume
and after acknowledgement and discard a late HR model after changing routes.
Full corrected source suite: 1,502 total, 1,456 passed, 27 opt-in skips, 19
unchanged restricted-host Discord AF_UNIX `listen EPERM` failures. Offline CORE
exited 0. This verifies NF-026-1 only, not full specialization, capability,
complete historical authenticity, native packaging or release validation.
