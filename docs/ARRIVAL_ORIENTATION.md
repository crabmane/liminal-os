# Arrival, Departure, and Employee Orientation

## Implemented in the Electron edition

The first production slice of the Arrival & Departure update is now present in the Electron renderer:

- `src/core/cinematic.js` stores validated preferences and orientation progress beside the existing display profile, using a temporary file and atomic rename.
- `src/ui/cinematic.mjs` provides a skippable arrival sequence, an eight-chapter Employee Orientation overlay, replay support, reduced-motion timing, and explicit fictional/real status labels.
- The arrival sequence reads the already-loaded application summary for project, crew, and queued-shift counts. It does not infer telemetry, call a model, access the network, or start work.
- Orientation validation checks live summary state or the station actually opened. It does not mark a chapter complete merely because a button was pressed.
- Settings exposes opening, closing, tutorial, shortened-arrival, and replay controls. Essential workspace access is never gated behind the overlay.

The cinematic is intentionally implemented as an overlay on the existing Electron architecture rather than introducing a second renderer. This keeps the current offline and accessibility behavior intact.

## Safety boundaries

All fictional scene text is labelled as atmosphere. Operational status lines are derived from the existing summary API. The current arrival does not claim that background work continues, does not display fabricated CPU/GPU/RAM readings, and does not perform paid inference or external actions. The closing sequence hook and full 3D/Godot cinematic integration remain future work.

## Evidence

- `node --check` passes for each changed JavaScript module.
- `npm test` is the required full regression command; the new persistence tests are in `test/cinematic.test.js`.
- Godot runtime integration, native packaging, visual acceptance, audio assets, real shutdown choreography, and cross-platform evidence are not claimed by this milestone.

## Next milestones

The [After Closing implementation prompt](AFTER_CLOSING_PROMPT.md) covers the proposed graphics, cutscenes and hands-on tutorial across all three editions.

1. Add a safe main-process shutdown summary and optional departure overlay without delaying emergency exit.
2. Add reviewed data-driven scene definitions and audio assets under the existing offline/licensing policy.
3. Port the state contract to the Godot archive edition, keeping it separate from Electron world saves.
4. Add window-level acceptance tests for skip, replay, persistence, reduced motion, and active-task shutdown behavior.

## First-run acceptance regression (f9b2c635)

The hosted first-run acceptance attempted to interact with the colony while
the new arrival dialog intercepted the pointer. Window-level shortcuts also
still affected the workspace while the modal was open. The arrival now keeps
keyboard focus within its controls, makes the underlying workspace inert,
and restores focus and existing inert attributes on dismissal. Escape records
the arrival as seen; cancelling the presentation timer resolves its pending
wait rather than leaving a suspended initialization. Opening a relevant
orientation station closes the modal so its actual controls can be used;
resume through Comfort and display. This is not a simulated task completion.

Both real Electron acceptance entry points now require the visible arrival,
check pointer obstruction and keyboard isolation, use the real skip/begin
and orientation controls, verify the saved first chapter, and enter the
workspace before running the unchanged existing journeys. Same-profile
relaunches verify arrival does not replay. The closing-sequence hook remains
future work. Source DOM/persistence tests pass. Native graphical acceptance
must run on the hosted platform; this checkout has no graphical runner.

### Comfort preference consistency

The Comfort and display panel now reads the saved arrival/orientation flags
from the local main process, rather than presenting renderer defaults. A
pending save temporarily disables only the affected arrival controls. A
rejected or malformed save response triggers a canonical read-back; when
that cannot be confirmed, the controls remain unavailable until reopened.
Passive redraws keep the already mounted verified surface usable and do
not steal focus or issue duplicate reads. A genuine close/reopen refreshes
the persisted state. No change to the cinematic runtime's scope,
permissions or existing native launch/relaunch acceptance gates.

Validation: five new actual disk-backed UI tests plus eleven existing
cinematic, Comfort and Presence tests passed on the source candidate.
Native window behavior on this follow-up still requires the applicable
hosted checks; this is not release approval.
The full Node suite reported 534 tests: 514 passed, one intended skip and
19 previously reproduced host AF_UNIX permission failures in the Discord
socket fixtures. The offline rehearsal exited successfully.
