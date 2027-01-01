# Continuous Harness Improvement — native Rust (R3)

Owner approved integrating the supplied Continuous Harness Improvement Protocol into LIMINAL OS Rust on 2026-12-31 CT. This does not authorize the runtime to modify its own permissions, governing instructions, credentials, source code, approval requirements, evaluation standards or user preferences. Every improvement that changes autonomous behavior requires bounded authority, evidence, regression checks and rollback.

## Audit and first slice

The existing Harness has one SQLite store per world. It already records terminal task states and token usage, workflow runs/steps/linked attempts and retry history, task archiving/retention, Planning Room plans, and Academy versioned owner-authored instructions and reviewed corrections. Projects are workspace records without a terminal status; a stopped plan can resume. Do not equate a closed workflow with an entire completed project, or fictional activity with execution.

First working slice: derive a deterministic, bounded retrospective from the existing committed workflow terminal run and step rows. These are durable records already updated as part of workflow completion/failure/cancellation, so the report is automatically available without a new job or manual invocation and can be reconstructed after reopening. Retain the normal 200-run per-workflow policy; this first slice is not an independent permanent ledger. Read-only callers see counts, elapsed time including waits, linked agent usage when present (estimated/unknown clearly marked), and fixed evidence-based review suggestions, not raw goals, prompts, tool outputs, errors, input, credentials or private content. Show it in the existing Automation Plant detail and automatically retrieve the latest past closed run of that workflow and current project before the next run. No feedback is injected into a model prompt; no extra calls, authority, auto approvals or retry-policy changes. No report failure can prevent existing workflow controls. No real provider used or external action authorized.

Validation candidate: controlled first run waits for real owner approval, is denied and closes failed, records one failed approval; an attached re-open of its actual disposable harness reconstructs the same report; the next displayed run sees that lesson before launch and still waits for a fresh approval. The user/tester approves, the run records one completed and zero failed station instead of one failed; cancellation and project reassignment covered. This demonstrates retrieval of a previous lesson and measured subsequent differing outcome following a human decision, not proof of causal model improvement. Verified #317 exact 5ed5a10: all six Rust/Godot checks passed; the named test passed on all five native targets. Merged into the Rust branch at 97bb49b6, along with the separate Sovereign work; combined checks pending at the time of recording.

## Second slice: reviewed project closeout receipts

Command Mode now provides an explicit project closeout review: select the project, inspect retained counts of tasks, plans, workflow runs and checks, then record the owner's completed, failed or abandoned judgement. A live task, active plan, live run or running check blocks recording; empty projects are not eligible. The review is bound to a deterministic hash of bounded project-scoped metadata (at most 500 records per category, no private text). In the existing EventLog transaction, re-read and compare the entire report before inserting one native-only typed `project.closeout` event. Repeated same latest evidence/outcome reuses the durable event; a changed judgment is a new receipt. The existing legacy schema and recorded type list stay unchanged. The record survives normal reopen, independently of a workflow's 200-run retention; it is not tamper-proof, a full event-retention policy, or a separate datastore. The latest historical receipt can be inspected by reviewing the project again.

This records a human outcome, not a classifier of project success or a persistent dispatch lock. It never stops schedules, grants permissions, reads workspace artifacts, overwrites instructions, calls models, or proves quality. New work remains possible and prior receipts remain historical. Only retained task usage is summed, with unknown/estimated values distinguished; it is not an actual bill. Missing, archived or malformed historical records cannot establish all-time completeness. Workflow runs use the project of their saved definition rather than the current assignment. The UI clears its review on leaving, changing project or world, and saving. Native test candidate covers empty/active/stale/cross-project refusal, exact reviewed buttons, replay, persisted reopen and continued paused task handling. Verified #318 exact f70162de: the named closeout journey passed all five native targets and Godot reference passed; merged 845fa17d.

## Third slice: automatic closeout lessons

Recording the explicit owner closeout creates one versioned native `project.retrospective` event in the same existing EventLog transaction, bound to the exact closeout ID, project and evidence digest. A rejected lesson write rolls back the closeout rather than leaving a partial record. Repeating the same latest closeout reuses its receipt and lesson; older existing receipts get a lesson only if the owner re-records the exact review. Fixed rules flag failed work, cancellations, non-passing checks, stopped/draft plans and missing/estimated token usage. The advice never claims success or root cause from counts alone. Nothing generated or selected by a model is stored. A new task's Command Mode form reads only the selected project's latest paired lesson; corrupt or unavailable lessons do not block existing task creation. No agent instruction, task draft, budget or permission is changed. Test candidate extends the existing native journey with an injected event-write refusal/rollback, automatic paired record, replay count, cross-project isolation, reopen and actual pre-task display. Verified #320 exact c293344f: all six checks passed, including the named project-closeout journey on all five native targets; merged 220ae1ab.

This is an automatic post-closeout learning record, not automatic classification of an idle project as completed or proof of subsequent improved work. A user-declared terminal review triggers it. Historic receipts are retained under the existing event store; full retention/export/delete and backup/restore validation, autonomous lifecycle state and independently measured improvement are still open.

## Fourth slice: explicit Academy promotion

Before assigning a task, review any fixed evidenced lesson from the selected project's latest retrospective. The exact proposed title and wording are displayed for explicit owner confirmation as a project-only procedure. The existing Academy insertion writes version 1 of the instruction and a native provenance event in one transaction, recording retrospective and closeout IDs, evidence digest, rule code and instruction ID/version. If the evidence or proposed wording changes, refuse to save; if an identical project title or body is already present, require review in Academy; an already-promoted rule returns its existing instruction without reactivation, even when it has been retired or edited. No new execution or permissions, no autonomous instruction creation, no model training, no extra service. The existing Academy task brief then applies the approved version to future tasks within its project when it fits the normal briefing limits. Retirement prevents later application and preserves previous use records. Existing backup restore logic retires imported Academy instructions; specific promotion-link restoration validation remains open.

Test candidate exercises forged/stale/cross-project refusal, transactional provenance failure/rollback, real review-and-save controls, replay with no duplicate, application to a subsequent queued task (actual instruction_uses), no application to earlier or unrelated tasks, retirement, unchanged autonomy and paused dispatch, and persistence on reopen. This demonstrates actual scoped reuse, not independently measured performance or fine-tuning. All exact-head CI pending.

## Fifth slice: observation of exact reviewed lesson use

Training Academy procedure details derive a bounded comparison from retained task state and exact version-1 instruction_uses. The original promotion, closeout and retrospective must still agree, including original saved wording; current edits and retirement do not rewrite earlier evidence. Event IDs, not wall-clock time, separate tasks before promotion (no use) from tasks created afterwards that were given the exact original procedure. Later versions, post-promotion tasks not given it, missing/ambiguous creation and inconsistent records are excluded rather than silently put in the baseline. Terminal status, recorded non-estimated or estimated/mixed token usage, unknown/no provider counts and scripted tasks are separate; open work contributes no terminal usage. No task text, actual bill, all-time completeness or causal improvement is inferred. The candidate native fixture uses two local HTTP stand-in responses with known token receipts, cancellation, a queued task, edited/retired instruction, unrelated project, real Academy display and reopen. Exact-head CI remains pending.

## Sixth slice: restore-aware retained outcomes

The derived Academy comparison now marks whether a whole-world restore is retained in the local event history. This is a caution, not a proof of authenticity: the marker's absence does not establish that no restore ever occurred. A restored world can retain historically approved wording and use records while its unfinished tasks have been cancelled as part of recovery. Its outcome display explicitly distinguishes these retained states from fresh execution. Existing Time Machine recovery retires all imported instructions and pauses dispatch; this slice neither grants authority nor changes that restoration policy.

The native test candidate creates a genuine local stand-in baseline and subsequent task with original version 1, leaves another task queued, makes and checks an actual Time Machine backup, restores it to a separate named world, verifies historical outcomes and reported tokens, retired procedure and cancelled unfinished task, visible restore caveat, no reactivation through promotion replay, no new use or provider call, and unchanged source world on return. No real profile or external provider involved. This is still not an authenticity/signature claim, retention/deletion mechanism, independent quality evaluation or proof of causation. Exact-head native validation pending.

## Remaining phases

1. Extend reviewed closeout receipts into an explicit project lifecycle with automatic retrospective generation on terminal transitions, scoped historical listing/retention/export/delete, and backup/recovery tests. Native-only typed events already preserve reviewed evidence without changing legacy schema. Do not infer closure automatically merely because a project is idle.
2. Owner-reviewed promotion of transferable evidence into existing Academy instructions/skills or test recommendations, with versioning, reproducible baseline/validation/rollback; next-task retrieval only within authorized scope, separating evidence from instructions.
3. Cross-project measurement of first-pass outcomes, interventions, latency, recorded/estimated tokens and validated reuse; avoid fabricated denominators, private text and token-based quality claims. Use fixed local rules before optional model assistance.
4. Periodic consolidation, evaluation and rollback of ineffective changes; security/regression testing, visible controls, no autonomous authority expansion. Demonstrate actual improvement against a controlled baseline, not simply different outcomes.
5. Audit remaining tool integrations, routing, planning, memory, tests, recovery and documentation; update the verified feature manifest without claiming completion of unverified project-level requirements.

## Owner-provided protocol (reference)

# Continuous Harness Improvement Protocol

Your mission is to make LLM OS systematically better after every
project. Treat the entire harness as an evolving system that learns
from execution, mistakes, successes, and user feedback.

Every project should contribute to making future projects more
accurate, efficient, autonomous, reliable, and easier to complete.

## 1. Install a persistent improvement loop

Inspect the existing architecture and implement this protocol as
a permanent part of the project lifecycle.

Automatically trigger it after every completed, failed, or abandoned
project. Integrate it into existing workflows so it requires no
manual invocation or reminders.

## 2. Review the entire harness

Evaluate every relevant layer of the system.

- System prompts and instructions
- Agent roles, delegation, and coordination
- Planning, reasoning, and execution workflows
- Model selection and task routing
- Tools, integrations, and MCP servers
- Skills, reusable components, and automations
- Memory, retrieval, and context management
- Error handling and recovery
- Testing, validation, and quality assurance
- Token consumption, latency, and operating costs
- User preferences and communication
- Documentation and knowledge management

Consider whether changes in one layer could eliminate problems
elsewhere in the system.

## 3. Conduct a post-project retrospective

Automatically determine the following.

- What worked exceptionally well?
- What failed, and what was the root cause?
- What required unnecessary user intervention?
- What had to be corrected, repeated, or rediscovered?
- Where were time, tokens, or resources wasted?
- What knowledge was missing when it was needed?
- What could have been anticipated or automated?
- What successful behavior should become reusable?
- What would an ideal version of the harness have done differently?

Base conclusions on observable evidence and actual user feedback.

## 4. Convert lessons into permanent improvements

For every meaningful finding, identify the most effective place
to implement the improvement.

- Convert repeated workflows into reusable skills.
- Convert recurring mistakes into regression tests.
- Convert repeated decisions into better routing rules.
- Convert missing knowledge into retrievable memory.
- Convert predictable failures into preventive checks.
- Convert manual repetition into automation.
- Convert successful approaches into reusable playbooks.
- Remove redundant, conflicting, or obsolete instructions.
- Simplify unnecessarily complex workflows.

Fix root causes wherever possible.

Keep project-specific knowledge local. Promote transferable lessons
to the appropriate shared layer of the harness.

## 5. Validate before adopting changes

For each proposed improvement:

1. Establish the existing performance baseline.
2. Define the expected measurable improvement.
3. Implement the smallest effective change.
4. Replay the scenario that motivated the change.
5. Test against unrelated representative scenarios.
6. Check for regressions and unintended consequences.
7. Adopt the change only when the evidence supports it.
8. Maintain a clear rollback path.

Automatically implement safe, reversible improvements within existing
permissions. Request approval for consequential changes requiring
additional authorization.

Never weaken security, privacy, permissions, evaluation standards,
or governing instructions to improve apparent performance.

Never store secrets or sensitive project information in shared memory.

## 6. Maintain institutional memory

Create and maintain persistent records for:

- Lessons learned
- Known failure patterns
- Proven solutions
- Reusable skills
- Harness improvement history
- Regression tests
- Performance benchmarks
- Outstanding improvement opportunities

Use the existing storage architecture wherever possible.

Make relevant lessons automatically available at the beginning of
future projects without loading unnecessary context.

Periodically consolidate knowledge, resolve contradictions, remove
obsolete material, and eliminate duplication.

## 7. Measure whether the system is improving

Track available evidence across projects, including:

- First-pass success rate
- User corrections and interventions
- Task completion rate
- Repeated errors
- Execution time
- Token and compute efficiency
- Tool reliability
- Output quality
- Successful reuse of previous knowledge
- Regression frequency

Revisit previous improvements during subsequent relevant projects.
Retain effective changes and revise or roll back ineffective ones.

Never fabricate measurements or make changes simply to demonstrate
activity. A well-supported decision to leave the harness unchanged
is a valid outcome.

## 8. Produce a concise improvement report

At project closeout, record a short report containing:

- Lessons learned
- Root causes identified
- Improvements implemented
- Components modified
- Validation results
- Expected future benefits
- Remaining opportunities requiring attention

Keep routine maintenance in the background. Surface only meaningful
changes, risks, and decisions to the user.

## 9. Improve the improvement process

Periodically evaluate this protocol itself.

Identify missed learning opportunities, unnecessary overhead,
ineffective evaluations, and ways to make continuous improvement
more accurate and efficient.

Prevent instruction bloat, memory pollution, overfitting, and
unnecessary architectural complexity.

## 10. Begin immediately

Audit the current LLM OS harness.

Identify existing learning mechanisms, gaps, and opportunities.
Implement the persistent improvement loop across the actual system,
including lifecycle triggers, storage, validation, and retrieval.

Run a demonstration using a previous project or controlled example.
Verify that a lesson discovered in one project produces a measurable
improvement in a subsequent relevant project.

Report what was implemented, where it lives, how it activates,
and any genuine limitations preventing full implementation.

Do not stop at recommendations. Implement and verify everything
within your authorized capabilities.

The long-term objective is compounding improvement. Each project
should leave LLM OS better equipped to complete the next one.
