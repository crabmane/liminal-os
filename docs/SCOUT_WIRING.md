# Scout wiring — UI surface for the six Feature Scout modules

Follow-up to `docs/FEATURE_SCOUT_2026-12-26.md`, which landed six core
modules and explicitly did **not** claim UI/world wiring. This change adds
that layer for the Electron edition, following the existing
sealed-receipt pattern (`src/desktop/sealed-receipt-api.js` +
`src/ui/sealed-receipt-panel.mjs`):

| Piece | File |
|---|---|
| Allowlisted desktop actions | `src/desktop/scout-api.js` |
| Panel (context inspector, budget receipts/kill switch, skill registry, traces via actions, anomaly patrol, watchtower dashboard) | `src/ui/scout-panel.mjs` |
| Tests | `test/scout-wiring.test.js` |

## Honest-state behaviour

- Unconfigured context/budget report as `null` ("not started" / "no
  envelope set; spend is not authorized by default"), never as zeroes.
- The $0 budget envelope is the kill switch: every authorization refused.
- Skill text is never echoed in state/list views; findings show pattern,
  severity and line only.
- Watchtower probes are **recorded, never run** by this layer (the
  renderer/main stay offline by design). An unprobed monitor is
  `unknown`, never `up`.
- State is per-world, in memory, reset on world switch/pause via
  `clear()`. Persistence is **not** claimed (`scoutState().persisted`
  is `false`).

## Integration (three small edits, by hand)

This PR intentionally adds new files only; registering the panel needs
three one-line edits in files this PR does not rewrite:

1. `src/desktop/main.js`: require the factory next to the sealed-receipt
   one, instantiate it, spread `...scout.actions` into the `api` object,
   and call `scout.clear()` wherever `sealedReceipts.clear()` is called
   (pause, world switch/archive, quit).
2. `src/ui/app.mjs`: import `scoutPanel` from `./scout-panel.mjs`, add
   `scout: scoutPanel` to the `modules` map in `mountSection`, add a
   `scout` caption, and add a "Scout tools" button in Station tools.
3. No preload change: actions ride the existing sender-checked,
   scope-checked `liminal2d:call` dispatch. No workflow files touched.

Until those edits land, the panel is not reachable in the app — that is
the labelled partial. The actions and panel are unit-tested standalone
(`test/scout-wiring.test.js`, fakes mirroring the core modules' public
shapes; CI runs them against the real tree).

## Godot edition

Not wired: the scout core modules are Node modules in this repo, and no
honest Godot surface exists for them yet. Claiming one would be
simulation. A Godot panel should consume the same recorded state (e.g.
watchtower/patrol snapshots) once a shared-state contract exists.

## Next scout batch (same PR series)

Six deferred candidates built as core modules with tests, chosen for
no-credentials/no-hardware verifiability: Focus Cave, Verified Quest
Board, The Black Box, Post Office, Activity Heatmap, Mall Hours
(`src/core/{focus-cave,quest-board,black-box,post-office,activity-heatmap,mall-hours}.js`,
`test/scout-batch.test.js`). They are now shown in the
Electron window by the Station Board (`src/core/station-board.js`,
`src/desktop/station-api.js`, `src/ui/station-panel.mjs`). No Godot
surface exists for them.
