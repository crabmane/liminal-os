# Petition Court (Rust edition)

Original LIMINAL OS simulation: inhabitants petition from recorded colony state, the operator
rules approve / deny / defer, approved petitions become court projects sited by the settlement
from recorded city districts. Inspired by an abstract "approve, don't place" mechanic only; no
third-party name, text, art or branding is used.

## Where it lives

- Core: `editions/rust/crates/core/src/petition_court.rs` (`liminal_core::petition_court::Court`)
  — petition generation over a recorded-state snapshot (12 kinds, every petition cites its
  triggering records; empty state generates nothing), deterministic rule-based advisor notes
  (labelled, never model judgement), human-only rulings enforced in the core (agent actors get
  a 403-style refusal), append-only audit, autonomous siting with honest `blocked` when no site
  is recorded, levy over household balances with unknown never treated as zero, computed
  pressure indicator, growth tiers (Kiosk Row → Concourse → Grand Hall) on recorded milestones
  only. Unit tests and an end-to-end court-day scenario are in the same file.
- Persistence: `CourtStore` (same core file, opened beside `CrewLife` in
  `editions/rust/src/session.rs`) keeps one court per project in the colony save
  (`colony.db`): `court_state(project, body, revision, updated)` holds the versioned court
  body as JSON, and `court_audit(project, seq, body)` is append-only, keyed by
  `(project, seq)`. A save names the revision it read and is refused when the stored
  revision has moved, so a stale sitting cannot overwrite a newer one; the audit sequence
  continues across sittings and is never reissued. Restore refuses unknown petition kinds,
  statuses or body versions rather than guessing. An empty project has no court row; none
  is invented for it. The whole-file backup of `colony.db` carries both tables, so no
  backup change was needed.
- Surface: Petition Court section of the Colony panel
  (`editions/rust/src/panels/colony.rs`), reachable wherever Colony is. The panel reads the
  court kept for the current project (one project's court is never carried into another)
  and keeps it after convene, each ruling, completion, levy-rate change and levy cycle.
  Manual convene only — no in-world court clock is recorded, so cadence is labelled
  unavailable rather than invented.

## Honest labels

- Implemented: core logic + tests, Colony panel section, audit, levy/pressure/tier
  computation, per-project persistence with revision guard and append-only audit.
- Simulated: the whole court. It dispatches no real work, grants no permission, and moves no
  real money, per the edition rules that fiction cannot dispatch tasks or grant permissions.
  An approved petition is a court project, complete only on recorded evidence.
- Sovereign S1, partial only: this slice is the persistence foundation for the Sovereign
  District phase S1 persistent-governance schema (PR #303 roadmap) and claims none of its
  criteria in full. A structured petition now persists and a decision is kept with its
  audit, but no decision is bound to a world revision, there is no governance schema
  beyond the court tables, and nothing follows from a ruling outside the simulation.
- Unknown, not zero: household balances are not recorded per faction in this edition, so the
  panel passes them as unknown, they are stored as JSON null, and the levy lists them
  instead of inventing arrears.
- Godot parity: not yet recorded. No parity recordings were added for petition/ruling flows.
- CLI/API: the core `Court` API is the programmatic surface; no CLI command was added.

## Proof

Core unit tests cover empty-state generation, record citation, agent-ruling refusal,
approve/deny/defer transitions, blocked siting, evidence-gated completion, levy unknown-balance
handling, pressure bounds, tier milestones, the end-to-end court day, and persistence:
round-trip restore (kinds, statuses, audit, unknown balance as null), per-project isolation,
stale-revision refusal, audit sequence continuity after restore, empty project having no
court, and restore refusing unknown kinds/statuses/versions. Exact counts are in the PR
report, not claimed here.

## Sovereign structured petition (harness, S1 partial)

Separate from the simulation above, `editions/rust/crates/harness/src/sovereign.rs`
records a structured petition derived from a recorded blocked/failed
task: evidence citing that task, category, benefit, dependencies, security, risk
class, alternatives, acceptance, rollback, and cost in cents or null when unknown
(never zero). Creation is idempotent by key; revision moves the digest, so an owner
decision bound to a stale revision/digest is refused. All eight owner decisions are
recorded. Approving queues exactly one linked task through `create_task`, only for a
low-risk petition under a dispatch-verified preset (manual/advisory/local-only) run
by a scripted (not AI) or local-model agent; unknown cost, unverified presets and
paid providers refuse with nothing queued. Known cost is reserved atomically against
an owner-set project budget in the same transaction and can be settled to the actual
recorded cost; exhausted budget refuses. Restored petitions are void and inert, and
restored reservations are released, so a backup cannot regrant approval. The
sovereign tables are a native-only extension of harness.db created on first
sovereign use, not a numbered migration: the recorded answers of the original
replay schema 26, its object digest and its event-type list unchanged, and the
first sovereign call after a restore disarms imported petitions before
answering. Sovereign event types are validated like the recorded ones but
listed separately as native additions.

Not claimed: no panel surface yet, no citizen projection, supervised/budget-constrained/
enterprise enforcement, paid-provider admission, or any Sovereign acceptance criterion
in full. The court simulation above remains simulation; this harness petition is the
only path that queues real work, and only as bounded above.
