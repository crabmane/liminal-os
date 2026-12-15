# LIMINAL OS: The Dream Colony, build tracker

The owner's ask (2026-12-15): follow [the spec](dream-colony/MASTER_PROMPT.md) and [roadmap](dream-colony/ROADMAP.md) from M0, a working AI harness before more colony simulation, one verified commit per milestone, honest blockers, nothing published or deployed without the owner's say-so. The owner chose to build it in this repository (not liminal-os-pi5).

**Resume point:** the first milestone below whose status is not "verified". Decisions are in [ARCHITECTURE.md](dream-colony/ARCHITECTURE.md), threats in [THREAT_MODEL.md](dream-colony/THREAT_MODEL.md), commands in [DEVELOPING.md](DEVELOPING.md).

## Blockers (need the owner or hardware)

- **No real model can run in the build container.** Model downloads (Ollama library, Hugging Face, GitHub releases) are refused by its network. The MVP gate needs a real provider, so it cannot be marked verified from here. To close it: on the PC, pick a local model (for example one Ollama lists with tool support), pull it, confirm Ollama's cloud features are off, then run `npm run harness -- smoke --provider ollama --model <name>`.
- Windows hand feel, a real Raspberry Pi 5, and any paid API need the owner's machine, hardware or keys.

## Milestones

### M0 · Discovery and decisions — verified

- Scope: repository inventory, spec-to-code map, decisions D1–D8 (keep Electron + Node 24 + `node:sqlite`; a separate `src/harness` layer; `harness.db` per world; typed events; provider-neutral adapters; scoped and approved tools; bounded execution; simulation stays labelled), official-doc checks of Ollama `/api/chat` tool calling and llama.cpp `llama-server` OpenAI-compatible tool calling, threat model T1–T11, reproducible dev commands (`.nvmrc`, `npm run check`, DEVELOPING.md), project subagents in `.claude/agents/`.
- Files: `docs/DREAM_COLONY.md`, `docs/DEVELOPING.md`, `docs/dream-colony/*`, `AGENTS.md`, `CLAUDE.md`, `.claude/agents/*`, `.nvmrc`, `package.json` (check script).
- Tests: `npm run check` (163 tests: 162 pass, 1 skipped by design; rehearse ok). No code changed.
- Security: the spec's own SVG visuals were checked for scripts (none). Threat model written.
- Known issues: none new.
- Next: M1.

### M1 · Harness foundation — verified

- Scope: `src/harness/db.js` (one `harness.db` per world; forward-only migrations by `user_version`, each in one transaction; a newer file is refused before any pragma touches it), `src/harness/events.js` (14 typed events with validated fields, the spec's 12 real agent states, persisted before subscribers hear them, deferred until commit inside a transaction), `src/harness/auth.js` (256-bit token in a 0600 file, constant-time check), `src/harness/server.js` (loopback-only HTTP, bearer token, refuses any Origin header and any foreign Host header, 64 KB JSON bodies), `src/harness/index.js` (the per-world harness; projects with their own workspace folder).
- Tests: `test/harness-foundation.test.js`, 8 tests. `npm run check`: 171 tests, 170 pass, 1 skipped by design; rehearse ok. The newer-schema test failed before the fix that checks the version ahead of the WAL pragma (the pragma rewrote the file header).
- Security: T6 (local API) covered by tests: non-loopback bind refused, wrong or missing token 401, Origin and foreign Host 403, oversized body refused.
- Known issues: the API had no endpoints that change anything (added in M2).
- Next: M2.

### M2 · Working AI harness — verified (real model still owed: see Blockers)

- Scope: `providers.js` (local Ollama `/api/chat` with native tool calls, loopback only, cloud models refused; OpenAI-compatible `/v1/chat/completions` for llama.cpp, LM Studio and similar, plain http only on loopback, a remote endpoint only with `remote: true`, https and the *name* of a key variable read at call time; the owner's own Claude Code CLI with its tools, MCP and session saving off and a one-JSON-object tool protocol; a scripted provider labelled "scripted (not AI)" everywhere it shows). `tools.js` (list, read, search run at once; `write_file` waits for an approval bound to the sha256 of tool and arguments and used once; `delegate` hands a sub-task to another agent, 2 levels deep, 3 per task; no shell; paths stay in the project workspace, no `..`, absolute, drive or colon paths, reserved Windows names or links; secrets masked in tool output). `runner.js` (one task per agent, two at once; every step stored before it is acted on; step, token, time and per-call limits; Cancel aborts the call in flight and drops a late reply; Stop All requeues; one process per world via a lock file, other processes' changes picked up within 1.5 s). Crash recovery in `index.js`: running tasks requeue, an interrupted read runs again, an interrupted write is never repeated and the agent is told. `cli.js` (`npm run harness -- help`) and `api.js` (state, events, agents, projects, tasks, approvals, cancel, stop, resume over the M1 loopback server). Migration 2 adds the call's provider id and sub-task link.
- Tests: `test/harness-runner.test.js` (18), `test/harness-cli.test.js` (4). `npm run check`: 193 tests, 192 pass, 1 skipped by design; rehearse ok. `xvfb-run -a npm run accept:ui`: 25 of 25. The denied-write test hung the suite before the fix (a denied call kept a state the runner treats as open); a guard now fails a task whose call does not advance instead of spinning.
- Provider proof: the adapters were checked against the official Ollama and OpenAI-compatible formats with local fake servers, and `smoke` passed end to end against a fake Ollama endpoint. **No real model has answered yet** (none can run here). The command that closes it is in Blockers.
- Security: T1 (injection cannot reach a write without approval), T2 (path escape), T3 (approval bound and single use), T4 (budgets, delegation caps), T5 (keys by variable name, masked output), T7 (no plain-http or cloud route), T8 (scripted labelled) and T9 (no repeated write after a crash) covered by tests. Self-reviewed; the fresh reviewer subagent could not start in this session (a plugin hook rewrote its input), so an independent review is still owed before merge.
- Known issues: Stop All from a second process is not shared (use the process that runs the world); Windows has no `O_NOFOLLOW`, so links are refused by the per-component check before each open.
- Next: M3.

### M3 · Agents, avatars and the live map — verified (real model still owed: see Blockers)

- Scope: `src/harness/desktop.js` (HarnessHub) opens one harness per world under `<world root>/harness/`, follows Stop All (stops every world's agents) and Resume (restarts the active world's), closes a world's harness before it is archived and on quit, and pushes every harness event to the window on its own channel (`onHarness` in the preload). The window's actions are allowlisted like every other IPC call: state, agent create and update, a starter crew, project, task, task detail, events, approve or deny, cancel. The window offers only local providers (Ollama on loopback, a loopback OpenAI-compatible server, the owner's own Claude Code CLI, and the scripted demo); remote endpoints and key variables stay command-line only, and "scripted" from the window always means the fixed, labelled demo script (the renderer cannot send a script). Sub-tasks come only from the agents' `delegate` tool. `src/ui/command-panel.mjs` is **Command Mode** (dock button, Station tools, or a click on an agent): starter crew (Vesper the Architect, Rivet the Engineer, Lumen the Oracle) with a provider and model picker ("Find local models" asks the existing local Ollama route), add an agent, avatar editor (body, skin, hair, hair colour, outfit, accessory) with live preview, projects, tasks, cancel, task detail (messages, tool calls, report, tokens), "Waiting for you" approvals, and recent activity. `avatarSprite()` in `sprites.mjs` builds an original 18 by 14 pixel sprite from the parts. On the floor and in the roster, agents are crew: their badge and the run lamp follow the recorded harness state (approval shows the review badge), they walk to their atrium posts while working and home to the Crew Neighborhood when idle, using the map's existing path finding (`world.path`). Scripted agents say "scripted, not AI" in the roster, tooltip and activity log.
- Tests: `test/harness-desktop.test.js` (3: window provider rules; scripted crew through approval to a written file with events pushed; paused world, resume, Stop All, cancel, close releases the lock, reopen from disk), `test/command-ui.test.mjs` (2: every avatar part combination draws; Command Mode end to end in the DOM against a real hub). `npm run check`: 198 tests, 197 pass, 1 skipped by design; rehearse ok. `xvfb-run -a npm run accept:ui`: 27 of 27, adding "Command Mode runs a labelled scripted agent through a write approval" (file not written before approval, written after, three avatar sprites, review badge while waiting) and "Command Mode agents and their finished task survive a relaunch".
- Security: no new renderer privilege (no shell, network or file access; every action goes through the allowlisted IPC with the same sender, frame and scope checks); T1, T3 and T8 re-checked through the window path by the tests above. Self-reviewed; an independent review is still owed before merge (the reviewer subagent cannot start in this session).
- Known issues: a world backup does not yet include `harness/harness.db`; the avatar editor has fixed palettes (no free colour picker).
- Next: M4 (living world: construction, functional buildings, deterministic chunk generation, saved changes).

### M4–M13 — not started

See [ROADMAP.md](dream-colony/ROADMAP.md).
