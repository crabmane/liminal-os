# AI University · retained delegation practice evidence evaluation

Open Residential HR Department, or HR Department directly through Station
Finder. Choose a current employee's **Evaluate retained delegation practice**
button. It reviews the highest retained tool-call row ID in the newest
10,000-row-ID window that is a linked, settled delegate call from that
employee with a recorded terminal parent task. This is row-ID order, not a
wall-clock sort or a complete lifetime history. It does not select a better
outcome if the newest candidate cannot be verified. The same action can show
an actual failed or cancelled child, even if the parent was recorded done.

The fixed rubric is deliberately not an agent proficiency score:

- Parent and child scope/lineage correspond: pass only for exact linked
  stored rows in the same existing project and a distinct child employee.
- Recorded child terminal status followed by matching parent return: pass
  only when corresponding typed receipts are in order and agree with stored
  statuses and the exact delegate call.
- Child task recorded done: pass for a consistent `done` row and terminal
  event; not met for consistent `failed` or `cancelled` evidence.
- Parent task recorded done: same comparison, independent of child outcome.

Missing, inconsistent or over-limit evidence produces an unavailable report
with all criteria unknown, not a guessed score or inferred failure. A pass
means only that the recorded evidence meets that specific mechanical
criterion; it does not certify the deliverable, prove live model execution,
measure skill or authorize an action. Both parent and child have distinct
scripted markers when recorded (`task.created` or retained `step.model`);
absence of a scripted marker does not prove live model capability. No score,
certification, rank, permission, provider or employee profile is changed.

The new native action is bound to current employee UUID and employment
version, current selected world and unique physical already-open Harness
identity before/after. No runtime starts. It uses one read transaction and
bounded fixed projections: at most 10,000 tool-call row IDs considered, one
candidate, and up to 256 relevant typed events per task with 32,768-byte per
row / 2 MiB retained event-byte limits. The stored delegate call's exact
canonical arguments and digest, same-project child parent/depth/employee
references, child title and goal correspondence, terminal row metadata,
strict typed events and ordering are revalidated. This checks only the direct
parent-to-child handoff, not the parent's complete ancestry or earlier
delegations. The task's historical
assignee name is not reconstructed from their current name. The renderer
receives only fixed statuses/criteria, script markers, task/project/call IDs
and cited event IDs, not names, goals, model names, credentials, raw check,
tool or project outputs. The evidence is stored locally, not signed proof.

The renderer refuses mismatched shapes, scope, receipt order or criterion
values. It reuses the corrected HR mounted route and operation epoch guards;
old controls and displayed evidence are synchronously revoked on explicit
route reopen/exit, Stop/Resume before acknowledgement, accepted world or
pause change and matching employee changes. A stale model or held reply
cannot adopt the current view. No writes, inference, paid services, commands,
new data store or task execution occur in the evaluation action.

This is one narrow NF-023-1 operation distinct from accepted-check rank and
follow-up practice suggestions. General standardized competency evaluations,
actual learned/model capabilities, broader validation, performance, desktop
accessibility and cross-edition/native package behavior remain open.

## Frozen source validation

Exact source `80a5b7ea8a67a70dead91c59a1baa6562e00446f` (tree
`6b9c893a2975cf48b3979d87c40e0a87b3de1ddd`): 45/45 related HR/Academy and
Runner regression tests passed. Independent exact-source review passed
19/19 checks and independently confirmed that a corrupted newest eligible
handoff is refused without falling back to an older favorable record.
Actual fixtures included successful handoff, cancelled child, failed child
and failed parent outcomes. Full source suite: 1,512 total, 1,466 passed,
27 opt-in skips, 19 unchanged restricted-host Discord AF_UNIX `listen EPERM`
failures. Offline CORE exited 0. Only NF-023-1 is verified; no competency
score, certification, full ancestry, native platform or release validation.
