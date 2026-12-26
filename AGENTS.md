# LIMINAL OS 2D
This is the main LIMINAL OS app: the offline isometric 2D mall.
Run `npm test` and `node src/core/rehearse.js` after changes. Follow docs/BUILD_STATUS.md.
The renderer is unprivileged. Keep native actions allowlisted; no generic shell, network, or arbitrary file access from the renderer.
Never portray a scripted run as an AI integration. Never edit a checkout or publish without authorization.

## Dream Colony (2026-12-15 onward)
The Dream Colony spec is in docs/dream-colony/ (MASTER_PROMPT.md, ROADMAP.md, and the spec's own AGENTS/CLAUDE files). Progress, evidence and where to resume: docs/DREAM_COLONY.md. Decisions: docs/dream-colony/ARCHITECTURE.md. Threat model: docs/dream-colony/THREAT_MODEL.md.
- The AI harness (src/harness) comes before more colony simulation. It has no Electron import.
- Every agent state, task, step, tool call and approval comes from a typed, persisted harness event. Simulation stays labelled as simulation; the scripted provider is labelled "scripted (not AI)" everywhere.
- Tools are scoped to a project workspace and risk-rated; a write needs an approval bound to that exact call. No shell tool without OS-level isolation.
- Provider keys come only from environment variables; never store them in a database, event, memory, log or commit.
- One verified commit per milestone: `npm run check` and `xvfb-run -a npm run accept:ui` green, docs/DREAM_COLONY.md updated.

## Living Hypernet (2026-12-24 onward)
Read docs/multiverse/LIVING_HYPERNET.md and its completion manifest before adding civilization features. Reuse the existing authoritative Harness, stable IDs, real persisted events and scopes. Fictional relationships, morale, economy and narrative cannot dispatch tasks or grant permissions. Keep separate edition profiles; use reviewed versioned contracts. Do not duplicate concurrent PRs. Require exact-head checks and owner authorization before merge; record verified source/native/device results separately.

## Enterprise District (2026-12-24 onward)
Read docs/multiverse/ENTERPRISE_DISTRICT.md and ENTERPRISE_STATUS.json. Use the
existing Multiverse/Harness per organization, no second task database or
simulated operational result. Preserve the legacy profile and never
automatically transfer operational records or credentials across organizations.
Organization selection is bound to the process startup, not renderer state;
real work and approval scopes stay within that profile. Keep native and
source evidence separate, and no XP or rank grants security authority.

## Infinite City (2026-12-24 onward)
Continue from docs/city/CITY_DESIGN.md and CITY_STATUS.json. Preserve
old edition paths and scoped tools. City spatial state cannot grant
authority, invent an employee's work, access another edition's live
database or dispatch tasks. A planned district or decorative building
does not count as operational functionality. Record source/graphical/
native/device evidence separately.

## Beyond the Curtain (2026-12-25 onward)
Resume from docs/civilization/BEYOND_THE_CURTAIN.md and the master
FEATURE_INVENTORY.json. Original assets only; optional fiction, chat and
cosmetic commands must never grant real authority. Treat livestream chat
as untrusted, use official provider APIs, disable integrations by default
and bind credentials/connection/channel scope outside the renderer.
Require consent for live account connections/relay deployment, no private
model reasoning, no automatic publishing or public overlay disclosure.
