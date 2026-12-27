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
`test/scout-batch.test.js`). UI/world surfaces for these are follow-ups,
not claimed here.

### Offline batch-two privacy and event validation (source candidate)

Focus Cave now validates a closing observation before writing its end time or
outcome. An invalid clock, end before the start or any recorded check-in, or
nonfinite duration leaves the active session unchanged and permits a later
valid close. Check-ins with nonfinite elapsed duration are refused too. Reentrant observations of the same session during an injected
clock or accessor are refused without changing it, even if the callback catches
the nested refusal. This is a same-process synchronous guard, not a durable
concurrency or hostile-code sandbox. A check-in is a supplied local record, not independently verified
attendance.

The Black Box no longer stores arbitrary command text or caller-supplied
session identifiers. Its `command` field is a fixed exact label (`npm test`,
`git status`), a fixed allowlisted command family with `[arguments withheld]`,
or `[command withheld]`. Search operates only on those labels. No command
arguments, quoted credential values, headers, paths, environment values,
session identifiers, or raw command history are retained, regardless of
whether a secret-detection heuristic would recognize them. The receipt reports
caller-supplied exit status and finite time (or unknown); it does not execute
or independently attest to a command. Inputs and receipt count are bounded;
invalid input does not create a receipt or consume its sequence number. The
local data-only envelope refuses accessors, proxies and extra fields rather
than evaluating or retaining them.

These in-memory batch-two helpers remain unmounted (`src/desktop`, renderer,
preload and Godot are unchanged). They do not capture terminal history, run
processes, access credentials, send network requests, or persist data. This
is data minimization rather than universal secret detection. A future actual
receipt integration must use an authorized trusted source, scope the event to
its session/world, and review privacy and permissions before exposing history.

Verification on Linux source candidate `a5a8548a16581a09c520372037a964dc11fab4b2`
(tree `0b14cb86e86ac54d08d3505de122e25aa2ed7325`, based on main
`95259f4e627dff0b501797867365d8973e5cd164`): the exact lockfile installed
with lifecycle scripts disabled; `node --test test/scout-batch.test.js`
passed 11/11, and independent adversarial review passed the reentrant and
finite-duration refusals and data-only receipt boundary. Full `npm test`:
664 tests, 644 passed, 1 skipped, 19 failed solely in the existing Discord
Unix-domain-socket `listen EPERM` environment restriction. The full suite
is not green. The unchanged CORE offline rehearsal passed on parent
`48463fc485414298308918d91e71120d23c21d90`; no native, mounted, provider,
or release evidence was established for batch-two helpers.

### Offline batch-two reports are not verified evidence

Post Office is a local in-memory message and caller-reported receipt queue.
`publish` enqueues a message for the subscribers present at that moment. No
transport runs. `confirm` records `reported-delivered` or `reported-failed`;
these terminal states cannot be flipped, while identical replay is idempotent.
The summary explicitly has `deliveryVerified: false`. Names are bounded to
128 characters and message bodies to 2,000. Limits per instance are 32 topics,
32 subscribers per topic, 128 messages total and 2,048 receipts total. Reads
and rejected operations never allocate topics or consume capacity or IDs.
When a limit is reached, the operation refuses instead of silently evicting
history. Message bodies and names are local supplied data, not independently
verified identities; this helper is not an access-control boundary.

Quest Board retains bounded manual proposals, not authenticated task evidence.
`recordEvent({reported:true,...})` may add a matching report marked
`caller-reported-unverified`; the former `verified:true` flag is accepted only
as a legacy report request, never proof. Both flags together are refused.
Every quest remains `open`, `evidence` remains null, and `completed` is empty.
A caller's backlog number is exposed only as `reportedHp`, with its provenance
label; verified HP and boss outcome remain unknown even when it is zero. The
limits are 128 quests and 256 reports per instance. Every matching report is
validated before any are added if the shared limit would be exceeded. Neither
module can send messages, award progression, change permissions, or access
credentials, files, providers, or the network. Their strict data-only input
seam rejects unknown fields, accessors and proxies. They are still not mounted
or persisted. Actual authenticated delivery and scoped persisted Harness
proof are prerequisites before treating any report as verified activity.

Linux verification on exact source `b8c45a47db3155c754e4461ebbfe8d00ab7e8f1d`
(tree `8fd62711aa12f053f26507a5a1e89ac6b4e9cc0a`; preserved detached
as `37be62a9a8f32d5934ebf24e5565f7359c5a49dc`): 15/15 focused tests
passed, plus an independent review with eight grouped adversarial probes.
The exact lockfile installed with lifecycle scripts disabled; CORE scripted
rehearsal passed and full Node tests had 668 total, 648 passed, 1 skipped,
19 failed solely from existing Discord Unix-domain-socket `listen EPERM`
restrictions. The suite is not green. No mounted UI, authenticated receipt,
transport, live service or platform release verification is claimed.
