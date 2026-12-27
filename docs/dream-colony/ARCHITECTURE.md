# Dream Colony architecture (M0)

The specification is [MASTER_PROMPT.md](MASTER_PROMPT.md); the milestone gates are [ROADMAP.md](ROADMAP.md); progress and evidence live in [../DREAM_COLONY.md](../DREAM_COLONY.md). This file records the decisions taken in M0 and why.

## Repository inventory (2026-12-15, main `b92e2a3`, v0.30.1)

- Electron 45.6.1 desktop app, Node 24, no native npm modules. Storage is Node's built-in `node:sqlite` (SQLite 3.54.1, WAL, FTS5 available). Renderer is plain ES modules and SVG/DOM pixel art, sandboxed, no network (every renderer `http(s)` request is cancelled in `src/desktop/main.js`), one allowlisted IPC channel `liminal2d:call`.
- `src/core`: worlds (`multiverse.js`, one folder and set of databases per world), the offline check and receipts (`shift.js`), Staff Tower crew and sessions (`staff.js`), colony simulation and factions (`colony.js`), crew chat through local Ollama or the user's own Claude Code CLI (`crew-chat.js`, `ollama.js`), workflows and the workflow graph, the ecosystem (data-only packs), layout and wing nooks, backups, private loopback worker, world share.
- `src/ui`: isometric station town (`map.mjs`, `sprites.mjs`, `neighborhood.mjs`), the panels, and the open world of streamed wings.
- Tests: 163 `node:test` tests (162 pass, 1 skipped by design), `npm run rehearse` (headless check), `npm run accept:ui` (real Electron window under Playwright, 25 checks), `npm run accept:native` (Windows Save As). CI: Windows x64, Linux x64 and Linux arm64.
- Packaging: `npm run package:win`, `npm run package:linux` (x64 and arm64 portable folders with checksums).

## Decisions

### D1. Build on the existing app; no rewrite

The spec suggests TypeScript, React, Vite, PixiJS, a Python/FastAPI backend and Tauri, and also says to inspect the existing repository before choosing or changing the stack (sections 19 and 26). The existing app already ships the isometric world, crew avatars, factions, an offline-first security posture, Windows and Pi arm64 packaging and a large test suite. A second runtime (Python) would double the install on a Raspberry Pi, and a framework rewrite would discard tested behaviour for no user-visible gain. So: keep Electron + Node 24 + `node:sqlite` + plain ES modules, and add the Dream Colony as new layers. Revisit only if a measured limit (renderer frame time, bundle size) forces it.

### D2. A separate harness layer, shared by the window and headless mode

`src/harness/` holds the AI harness and has no Electron import. The desktop main process wraps it in IPC actions; `src/harness/cli.js` drives the same code without graphics (headless mode, spec section 18), and can serve a loopback HTTP API with a bearer token. All modes share one state: the world's `harness.db`.

### D3. Storage: one `harness.db` per world, forward-only migrations

`PRAGMA user_version` numbers the schema; each migration runs in one transaction; a database newer than the code is refused rather than guessed at. WAL, foreign keys and a busy timeout as elsewhere in the app. Since M12 the file is in the world's backup set (Maintenance → Back up, restored with `scripts/restore-backup.js`). A backup is untrusted: its `harness.db` must have exactly the schema this app makes at that version (no extra trigger, view or table) and plain project folder names, and a restored harness starts with nothing armed (work in flight cancelled, approvals void, checks and plugins removed, all settings erased except a reconstructed, strictly validated occupied Employee Office record with a fresh revision, schedules off, workers revoked, remote model endpoints off). The office record confers no authority; invalid or orphaned records are omitted, and archived staff stay offline. Schema 10 adds nullable professional class ID and revision columns to the existing employee row, without changing legacy profession or plugin-role values. Classes appear only in HR; they offer owner-reviewed task drafts, not model instructions, permissions or automatic work. Backup restores only valid descriptive class IDs on existing UUIDs with fresh revisions, discarding malformed metadata. Workspace files are not in a backup; each project gets an empty workspace.

### D4. Typed events

Every state change in the harness (agent, task, step, tool call, approval, budget, provider) is an event with a declared type and validated fields, appended to the `events` table and pushed to in-process subscribers (the window, the headless server's event stream). Avatars and the Observatory read these events; nothing in the world may show work that has no event behind it.

### D5. Providers: provider-neutral adapters, local first

Adapters share one interface (`chat({messages, tools, signal}) → {text, toolCalls, usage}`):

- `ollama`: Ollama's native `/api/chat` with `tools` on loopback (`127.0.0.1:11434`). Tool calls come back as `message.tool_calls[].function.{name, arguments(object)}`; results go back as `{role:'tool', tool_name, content}` (docs.ollama.com/capabilities/tool-calling, checked 2026-12-15).
- `openai-compatible`: `/v1/chat/completions` with `tools`, which covers llama.cpp's `llama-server --jinja`, LM Studio, Ollama's `/v1` endpoint, OpenRouter and OpenAI. Tool calls are `tool_calls[].{id, type:'function', function:{name, arguments(string)}}`; results go back as `{role:'tool', tool_call_id, content}` (llama.cpp server README and docs/function-calling.md, checked 2026-12-15). Loopback endpoints need no key. A non-loopback endpoint must be `https`, must be allowed explicitly, and takes its key from an environment variable named in the config; keys are never written to the database, events or memory.
- `claude-code`: the user's own `claude` CLI in print mode with every built-in tool, MCP server and slash command off (as crew chat already does). Our tools are offered through a JSON text protocol, and the reply must be one JSON object. It runs under the user's own sign-in; the app does not assume a subscription allows automation, and says so.
- `scripted`: a deterministic provider that replays a fixed script. It exists for automated tests and an explicit demo; every task, step and agent that uses it is labelled "scripted (not AI)" and it can never be chosen by accident.

No adapter falls back to another provider by itself.

### D6. Tools are scoped, risk-rated and approved per call

Each tool declares a schema and a risk: `read` (runs), `write` (needs an approval bound to that exact call), `deny` (never offered). File tools are confined to the project's workspace folder under the world, by real path, with symlinks, absolute paths and `..` refused. There is no shell tool until OS-level isolation exists (spec section 21: application checks alone are insufficient); M8 adds it only where isolation can be established, and denies it otherwise.

### D7. Bounded execution

Per task: a step limit, a token budget (from provider usage, or an estimate marked as such; checked before each model call against an estimate of its input, with the remainder sent as the reply cap to Ollama and OpenAI-compatible endpoints once 4,096 tokens or fewer remain; Claude Code takes no reply cap, the input estimate can be wrong, so this is not a guarantee; a delegated sub-task spends from its parent's budget), an optional cost ceiling for priced providers, a per-call timeout and a wall-clock limit. Global: bounded concurrency. Delegation depth and fan-out are capped, so agents cannot spawn without end. Cancellation aborts the provider call in flight. Every step is persisted before it is acted on, so a restart resumes a task from its last checkpoint instead of repeating a tool call.

### D8. Simulation stays labelled

Needs, moods, factions, idle walking and cosmetic events stay a simulation layered on real state (as since v0.27.0). Real execution states come only from harness events.

## Spec to code map

| Spec section | Exists today | Planned |
|---|---|---|
| 4 Colony world, districts | Atrium, open world of wings, Crew Neighborhood, station map | M4: Nexus and district buildings tied to real capabilities |
| 5–7 Agents, professions, avatars | Staff Tower crew (4 roles), avatars, factions | M3: harness agents with professions, modular avatars, live states |
| 8 Management sim | Colony needs, jobs, factions (labelled sim) | M5: departments, priorities, real resource telemetry |
| 9 Harness | Single-shot model calls only | M2: queue, tools, approvals, budgets, cancellation, recovery, delegation |
| 10 Providers | Ollama (loopback), Claude Code (chat only) | M2: provider-neutral adapters above |
| 11 Memory | Workflow notes and search | M6: layered memory, FTS5 search, attribution, export, deletion |
| 12 Workflows | Workflow cards and graph, versions, review gates | M7: runnable graphs driving harness tasks |
| 13 Dev tools | Disposable git worktree verification | M8: isolated workspaces, test and review workflows |
| 14 Plugins | Data-only packs with digests and rollback | M9: SDK, manifests, restricted sample plugin |
| 15 Distributed | M10: Relay Tower worker link (TLS-PSK, join codes, heartbeats, requeue, revoke) and the `liminal-worker` program; workers run model calls only ([WORKERS.md](../WORKERS.md)) | Real Pi run; OS isolation (M12) |
| 18 Modes | Colony (world) and panels | M2/M3: Command mode panel and headless CLI/server |
| 20 Pi | arm64 package, `LIMINAL_GPU=off`, CI on arm64, worker launcher in the package | M12: measured on a real Pi |
| 21 Security | Sandboxed renderer, no renderer network, approvals | Threat model in [THREAT_MODEL.md](THREAT_MODEL.md), carried through every milestone |
