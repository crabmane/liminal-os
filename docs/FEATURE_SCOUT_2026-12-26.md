# LIMINAL OS — Feature Scout, 2026-12-26

Amric's instruction: "Scour the internet to find more features and functions
that I can add to Liminal OS and then add them and merge them to the GitHub
repo."

Three research scouts mined adjacent categories: AI agent OS/workspaces,
virtual offices/worlds + gamified productivity, and local-first/open-source
tools. Concepts only — every implementation below is original code, no
copied code, branding, or assets. Guardrail applied to all candidates:
rewards and world state must be driven by verified real events; unknown is
never shown as healthy; estimates are labelled.

## Ranked candidate list (36 ideas)

### Agent OS / workspace scout
1. **External Agent Mailbox** — outside agents check in, leave messages,
   honest last-seen presence (CentraMind https://centramind.app/run-automate). M.
2. **Context Bill of Materials** — per-run context inspector, block-by-block
   token accounting, invisible overhead, run diffing
   (https://glama.ai/mcp/servers/sohaibsohail98/mcp-context-inspector). S–M. **BUILT**
3. **Budget Envelopes + Run Receipts** — pre-call spend refusal, $0 kill
   switch, itemized receipts, cost per trusted outcome
   (https://tyk.io/docs/ai-management/agents/track-and-cap-agent-token-spend). M. **BUILT**
4. **Eval & Regression Lab** — trace-to-dataset, golden tasks, trajectory
   scoring (https://www.langchain.com/resources/langsmith-vs-braintrust). M–L.
5. **Skills Registry** — pinned immutable versions, publish-time security
   scan, quarantine, run provenance (https://skillreg.dev/). S–M. **BUILT**
6. **MCP Gateway & Private Registry** — govern outbound tools, schema
   pinning, health checks (https://www.querynow.com/ai-agents/mcp/mcp-gateways-and-registries). M–L.
7. **Bi-Temporal Memory** — valid_at/invalid_at, supersede never overwrite,
   point-in-time queries (Zep/Graphiti, Letta/Mem0 comparisons). M.
8. **Sleep-Time Consolidation** — night-shift memory tidying with human
   sign-off queue (Letta). M.
9. **Parallel Worktree Constellation + Attention Watchdog** — N coding
   agents in isolated worktrees, hung-session detection
   (https://news.ycombinator.com/item?id=47115578). L, Electron-first.
10. **Agent Sandbox Rooms** — isolated browser, live takeover, replay
    (https://www.browserbase.com/browsers). L, Electron-first.
11. **Local Model Fitting Room** — hardware-aware model lifecycle/memory
    estimator (https://lmstudio.ai/blog/lmstudio-v0.3.27). M, Electron-first.
12. **A2A Agent Cards** — machine-readable visitor kiosk for foreign agents
    (https://www.neurals.ca/tech/gemini/a2a-protocol/). M.

### Virtual worlds / spatial / gamified scout
1. **Knock, Lock & Proximity Bubbles** — proximity conversation, knock =
   permission request (Gather/WorkAdventure/Kumospace/Sococo). M.
2. **Anomaly Patrol** — Exit 8 loop where anomalies are real config drift /
   stalled cron / flaky services (https://horrorgames.gg/exit-8). M. **BUILT (engine)**
3. **Focus Cave** — body-doubling sessions with your agents, goal declared,
   witnessed work, honest check-in (Focusmate/Flow Club/Caveday). S–M.
4. **Ghost Replay** — timeline scrubber rewinding the mall from the event
   log (digital twins, https://ombrulla.com/solutions/digital-twin). M–L.
5. **Mall-as-Ambient-Orb** — peripheral glanceable state, fog = error rate
   (https://www.orbl.app/blog/what-is-an-ambient-computer). S–M, Electron-first.
6. **Activity Heatmap Overlay** — telemetry painted on architecture
   (https://www.feelplace.com/solutions/digital-twin/). S–M.
7. **Verified Quest Board & Party Boss** — quests complete only on verified
   events, boss HP = real backlog count (Habitica/LifeUp). M.
8. **Memory Palace District** — spatial second brain gallery
   (Heptabase/Scrintal). M–L.
9. **Async Traces** — preset-phrase messages + failure bloodstains left by
   past self and agents (Souls/Death Stranding). S–M. **BUILT**
10. **Mall Hours** — NPC schedules bound to real cron/calendar state
    (Stardew/Animal Crossing). M, Godot-first.
11. **Zone Panels & In-World Build Mode** — declarative spatial extension
    (https://docs.workadventu.re/map-building/tiled-editor/opening-a-website/). M–L.
12. **Visitor Mode** — redacted read-only guest tours (Mozilla Hubs
    successors). L, privacy-sensitive, never on by default.

### Local-first tools scout
1. **Morning Atrium** — Glance-style feed wall, stale feeds visibly aged
   (https://github.com/glanceapp/glance, AGPL — concept only). M.
2. **Watchtower** — external uptime/host monitoring, unknown never healthy
   (https://github.com/louislam/uptime-kuma MIT, https://github.com/henrygd/beszel MIT). M. **BUILT (core)**
3. **The Hoard** — bookmark/read-later/web-archive vault
   (Karakeep AGPL concept-only, ArchiveBox MIT). M–L.
4. **Sentinel Noticeboards** — semantic website-change diffs
   (https://github.com/dgtlmoon/changedetection.io). M.
5. **Clipboard Reliquary** — history/pins/transforms/snippets
   (Maccy MIT, Espanso GPL concept-only). S–M, Electron-first.
6. **The Black Box** — searchable shell/agent-session history with exit
   codes (https://github.com/atuinsh/atuin MIT). S–M.
7. **Time Office** — opt-in local activity timeline
   (https://github.com/ActivityWatch/activitywatch MPL-2.0). M–L, privacy-sensitive.
8. **Mailroom** — scanned-document OCR intake (Paperless-ngx GPL,
   integration/clean-room only). L.
9. **Sketch Walls** — persistent whiteboards in project rooms
   (https://github.com/excalidraw/excalidraw MIT). S–M.
10. **Parallel Corridors** — CRDT documents, offline merge, time travel
    (Automerge MIT, Syncthing MPL-2.0). L.
11. **Photo Booth** — screenshot capture + annotation for agent handoffs
    (Flameshot GPL, reimplement interaction). S–M.
12. **Post Office** — self-hosted notification topics + delivery receipts
    (https://github.com/binwiederhier/ntfy, Apache-2.0 terms). S–M.

## Selected and built this run (6)

Chosen for: honest-real-state fit, self-contained core-module shape that
matches the GitHub repo's `src/core/*.js` + `node:test` architecture,
verifiable without credentials/hardware, no workflow-file changes needed.

| Feature | Module | Tests |
|---|---|---|
| Context Bill of Materials | `src/core/context-bom.js` | `test/context-bom.test.js` |
| Budget Envelopes + Receipts | `src/core/budget-envelope.js` | `test/budget-envelope.test.js` |
| Skills Registry | `src/core/skill-registry.js` | `test/skill-registry.test.js` |
| Async Traces | `src/core/traces.js` | `test/traces.test.js` |
| Anomaly Patrol engine | `src/core/anomaly-patrol.js` | `test/anomaly-patrol.test.js` |
| Watchtower core | `src/core/watchtower.js` | `test/watchtower.test.js` |

These land as core modules with tests. UI/world wiring (post-office room,
patrol corridor, watchtower lights, fitting-room booth) is the follow-up
layer in each edition and is **not** claimed done by this PR.

## Deferred, with reasons

- External Agent Mailbox, MCP Gateway, A2A Cards: need auth/token design
  review before exposure surface grows.
- Eval Lab, Bi-Temporal Memory, Sleep-Time Consolidation: schema-level
  changes; deserve their own milestone with migration tests.
- Worktree Constellation, Sandbox Rooms, Model Fitting Room, Clipboard,
  Time Office, Ambient Orb: Electron/desktop-hardware features; build in
  the desktop edition with device testing.
- Ghost Replay, Memory Palace, Visitor Mode, Parallel Corridors: large;
  Visitor Mode additionally needs redaction design first.
- Morning Atrium, Hoard, Sentinel, Mailroom: outbound fetching of
  untrusted web content; needs SSRF/egress policy alignment first.
- Focus Cave, Quest Board, Heatmap, Knock/Lock, Mall Hours, Zone Panels,
  Black Box, Sketch Walls, Photo Booth, Post Office: strong next batch,
  mostly UI/world-layer work on top of existing systems.

### Restore trust boundary (core-only)

Skill snapshots are untrusted portable records, not signed approvals or execution
credentials. Restoring validates bounded plain-data input, exact records, unique IDs
and sequence numbers, text hashes and each historical run's referenced content hash.
Findings are recomputed under the caller-supplied registry URL policy; a snapshot
cannot carry its own allowlist into that policy, and a publish cannot override it.
Every restored version (including an originally clean/approved version) starts
quarantined with no verified approver. A trusted host must obtain a new explicit
review before stamping new runs. Historical run rows are structurally checked,
not independently authenticated, and do not confer permission. The scanner is
heuristic analysis of text, not an execution or egress sandbox. Callers must not
treat a clean scanner result or an asserted `approve` label as OS authorization.

Trace restore verifies bounded exact data and unique IDs, recalculates sequence
floors, refuses agent free text, invalid counters or dates, redacts imported user
text/failure summaries again and reapplies maximum text and ring limits. Existing
truncation remains visible. A zero failure query limit now returns no records.
Snapshots are limited to 4 MiB of input/plain data and depth 16; excessive records
or invalid imported config are refused. Redaction recognizes defined patterns,
not all possible secrets. These modules remain core-only and do not access
devices, networks, provider credentials, live approvals or dispatch.

The live Skill Registry and Trace Store now enforce the same serialized 4 MiB,
100,000-node, depth-16 and array limits **before** adding or replacing each
record (including approval, rating, run stamps and ring replacement). No
accepted mutation can silently create an oversized export; refusal leaves
existing records and their sequence unchanged. The skill budget reserves the
small growth of quarantine-on-restore. Imports that are larger after applying
a deliberately different scan policy or restoring/redacting old malformed
data are refused instead of partially loading. JSON escaping counts toward
the serialized limit; lone UTF-16 surrogate code units are rejected instead
of being silently normalized to the same UTF-8 replacement glyph/hash.

Each live store now rejects same-store reentry during public state operations
(including expiry-pruning reads). An injected clock or coercion callback must
not call back into that store. An uncaught callback error leaves the candidate
operation uncommitted and releases the guard; a callback may use another store.
This is synchronous consistency protection, not a cross-store transaction or
a claim that arbitrary host callbacks are sandboxed.
