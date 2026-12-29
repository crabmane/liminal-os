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
| Tests | `test/scout-wiring.test.js`, `test/scout-mounted.test.mjs` |

## Honest-state behaviour

- Unconfigured context/budget report as `null` ("not started" / "no
  envelope set; spend is not authorized by default"), never as zeroes.
- The $0 **local Scout envelope** refuses every later Scout budget authorization.
  It does not control actual provider spending or global dispatch, and recorded
  local envelope amounts are caller-supplied receipts, not confirmed charges.
- Skill text is never echoed in state/list views; findings show pattern,
  severity and line only.
- Watchtower records caller-supplied probe outcomes; it never runs or verifies
  probes in this layer. An unprobed monitor is `unknown`, never `up`.
  A recorded outcome is not independent system health telemetry.
- The single active-world state is in memory and reset on Stop All, world
  switch/archive and quit via `clear()`. Persistence is **not** claimed
  (`scoutState().persisted` is `false`).

## Electron integration (source verified, native validation outstanding)

PR #249 registers the previously separate API and panel. The current
source synchronization retains all existing Update Center and sealed
receipt registrations as well as the Scout tool:

1. `src/desktop/main.js` instantiates the local Scout API once, includes
   its actions in the existing sender- and world-scope-checked IPC
   dispatch, and clears its state alongside sealed receipts on Stop All,
   world switch/archive and quit. No new root-action bypass, preload
   capability, workflow or plugin authority is added.
2. `src/ui/app.mjs` registers both Scout and Update Center panels and
   titles. Open **Scout tools** from the ordinary Station tools or via
   the Observatory link. The current panel renders the local summaries
   and exposes the local $0 envelope and patrol-reset buttons; the
   other allowlisted core actions do not have complete interactive
   editors here.
3. Scout controls bind to the actual mounted world and generation.
   Stop/world changes and replaced or detached routes revoke old
   controls. A delayed success or error is not reported in a new
   world; a success notice is published only after the fresh summary
   confirms the original scope.

The actual renderer DOM fixture and real local Scout factory verify
normal current actions, stale connected controls during refresh, Stop,
route replacement and delayed responses; no native desktop or live
service execution is implied. The earlier unmounted status in the
historical #247 evidence described that earlier commit, not the
registered source now being validated.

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
