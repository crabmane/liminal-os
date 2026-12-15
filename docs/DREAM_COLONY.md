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
- Known issues: the API has no endpoints that change anything yet (M2).
- Next: M2.

### M2 · Working AI harness — not started

Exit evidence: provider smoke test (real provider blocked here), scoped tools, durable tasks, approvals, cancellation, budget limits.

### M3 · Agents, avatars and the live map — not started

Exit evidence: three agents, avatar customization, live state events, minimal map with path finding.

### M4–M13 — not started

See [ROADMAP.md](dream-colony/ROADMAP.md).
