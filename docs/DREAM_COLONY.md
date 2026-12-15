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

### M1 · Harness foundation — not started

Exit evidence: persistent DB migrations, authentication for the headless API, typed events tested.

### M2 · Working AI harness — not started

Exit evidence: provider smoke test (real provider blocked here), scoped tools, durable tasks, approvals, cancellation, budget limits.

### M3 · Agents, avatars and the live map — not started

Exit evidence: three agents, avatar customization, live state events, minimal map with path finding.

### M4–M13 — not started

See [ROADMAP.md](dream-colony/ROADMAP.md).
