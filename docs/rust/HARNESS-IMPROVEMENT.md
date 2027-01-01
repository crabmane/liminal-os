# Continuous Harness Improvement — native Rust (R3)

Owner approved integrating the supplied Continuous Harness Improvement Protocol into LIMINAL OS Rust on 2026-12-31 CT. This does not authorize the runtime to modify its own permissions, governing instructions, credentials, source code, approval requirements, evaluation standards or user preferences. Every improvement that changes autonomous behavior requires bounded authority, evidence, regression checks and rollback.

## Audit and first slice

The existing Harness has one SQLite store per world. It already records terminal task states and token usage, workflow runs/steps/linked attempts and retry history, task archiving/retention, Planning Room plans, and Academy versioned owner-authored instructions and reviewed corrections. Projects are workspace records without a terminal status; a stopped plan can resume. Do not equate a closed workflow with an entire completed project, or fictional activity with execution.

First working slice: derive a deterministic, bounded retrospective from the existing committed workflow terminal run and step rows. These are durable records already updated as part of workflow completion/failure/cancellation, so the report is automatically available without a new job or manual invocation and can be reconstructed after reopening. Retain the normal 200-run per-workflow policy; this first slice is not an independent permanent ledger. Read-only callers see counts, elapsed time including waits, linked agent usage when present (estimated/unknown clearly marked), and fixed evidence-based review suggestions, not raw goals, prompts, tool outputs, errors, input, credentials or private content. Show it in the existing Automation Plant detail and automatically retrieve the latest past closed run of that workflow and current project before the next run. No feedback is injected into a model prompt; no extra calls, authority, auto approvals or retry-policy changes. No report failure can prevent existing workflow controls. No real provider used or external action authorized.

Validation candidate: controlled first run waits for real owner approval, is denied and closes failed, records one failed approval; an attached re-open of its actual disposable harness reconstructs the same report; the next displayed run sees that lesson before launch and still waits for a fresh approval. The user/tester approves, the run records one completed and zero failed station instead of one failed; cancellation and project reassignment covered. This demonstrates retrieval of a previous lesson and measured subsequent differing outcome following a human decision, not proof of causal model improvement. Native CI pending. Do not call this project-level closeout or claim all requirements complete.

## Remaining phases

1. Explicit persistent project closeout/abandon/failure lifecycle and typed, idempotent report storage using existing authoritative DB after coordinating schema migration with the active Sovereign work; transactional boundaries, scoped retention/export/delete and recovery tests.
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
