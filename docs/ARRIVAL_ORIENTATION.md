# Arrival, Departure, and Employee Orientation

## Implemented in the Electron edition

The first production slice of the Arrival & Departure update is now present in the Electron renderer:

- `src/core/cinematic.js` stores validated preferences and orientation progress beside the existing display profile, using a temporary file and atomic rename.
- `src/ui/cinematic.mjs` provides a skippable arrival sequence, an eight-chapter Employee Orientation overlay, replay support, reduced-motion timing, and explicit fictional/real status labels.
- The arrival sequence reads the already-loaded application summary for project, crew, and queued-shift counts. It does not infer telemetry, call a model, access the network, or start work.
- Orientation validation checks live summary state or the station actually opened. It does not mark a chapter complete merely because a button was pressed.
- Settings exposes opening, closing, tutorial, shortened-arrival, and replay controls. Essential workspace access is never gated behind the overlay.
- **End shift and quit** in Settings plays an optional departure and then closes the app. See [Departure](#departure).

The cinematic is intentionally implemented as an overlay on the existing Electron architecture rather than introducing a second renderer. This keeps the current offline and accessibility behavior intact.

## Safety boundaries

All fictional scene text is labelled as atmosphere. Operational status lines are derived from the existing summary API. The current arrival does not claim that background work continues, does not display fabricated CPU/GPU/RAM readings, and does not perform paid inference or external actions. The departure and the Godot editions' own scenes are separate: neither Godot edition has a departure yet.

## Departure

Only the **End shift and quit** button plays it. Closing the window, the system's quit shortcut and a system shutdown go straight to the normal close, also while a departure is on the screen.

- From 0 to 2 seconds the live view draws back into the picture on the lobby's directory. From 2 to 4 seconds the ceiling strips go out one after another and the doors close with the directory lit between them, ending on the brass seam the arrival opens from. With reduced motion, low effects or the shortened choice it is one still picture.
- `src/desktop/departure.js`, in the main process, decides when the app is gone. The window only draws. The app quits when the scene reports its end, when **Quit now** or Escape is pressed, or after five seconds whatever the window does. A second press starts nothing new. With the departure turned off the button quits at once.
- The counts on the screen are read at that moment: tasks running in this app, approvals waiting in this world, night shifts queued. A count that cannot be read is left out. The text says that a running task stops, and that text typed but not saved is not kept.
- A task that was running is found interrupted on the next start and goes back to the queue, as after any other close.
- **Replay departure** never quits, changes no saved choice and gives the keyboard focus back.
- If the optional Discord status is on, taking it back can use up to one more second after the window is gone, as it does on every quit.

## Evidence

- `node --check` passes for each changed JavaScript module.
- `npm test` is the required full regression command; the persistence tests are in `test/cinematic.test.js`, the departure's in `test/departure.test.js` and `test/departure-ui.test.mjs`.
- `npm run accept:ui` runs the departure in the real window (`scripts/accept-departure.js`): a replay, a quit with a task under way, a window that stops answering, a window closed half way, and the choice to have no scene kept over a relaunch.
- Godot runtime integration and audio assets are not claimed by this milestone. A person has not yet watched the departure on a real Windows or macOS desktop.

## Next milestones

The [After Closing implementation prompt](AFTER_CLOSING_PROMPT.md) covers the proposed graphics, cutscenes and hands-on tutorial across all three editions.

1. Add reviewed data-driven scene definitions and audio assets under the existing offline/licensing policy.
2. Port the state contract and the departure to the Godot editions, keeping them separate from Electron world saves.
