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
- Surface: Petition Court section of the Colony panel
  (`editions/rust/src/panels/colony.rs`), reachable wherever Colony is. Manual convene only —
  no in-world court clock is recorded, so cadence is labelled unavailable rather than invented.

## Honest labels

- Implemented: core logic + tests, Colony panel section, audit, levy/pressure/tier computation.
- Simulated: the whole court. It dispatches no real work, grants no permission, and moves no
  real money, per the edition rules that fiction cannot dispatch tasks or grant permissions.
  An approved petition is a court project, complete only on recorded evidence.
- Not persisted: court state is in memory for the sitting (like the Scout panel). Persistent
  governance schema is Sovereign District phase S1 territory (PR #303 roadmap); this slice does
  not claim those criteria and does not touch the files #303 changes.
- Unknown, not zero: household balances are not recorded per faction in this edition, so the
  panel passes them as unknown and the levy lists them instead of inventing arrears.
- Godot parity: not yet recorded. No parity recordings were added for petition/ruling flows.
- CLI/API: the core `Court` API is the programmatic surface; no CLI command was added.

## Proof

CI on the PR head is the verification (no local Rust toolchain in the authoring sandbox):
core unit tests including empty-state generation, record citation, agent-ruling refusal,
approve/deny/defer transitions, blocked siting, evidence-gated completion, levy unknown-balance
handling, pressure bounds, tier milestones, and the end-to-end court day. Exact counts are in
the PR report, not claimed here.
