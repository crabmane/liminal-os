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
