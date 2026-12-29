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

## The Infinite City (2026-12-28 onward)
Read docs/city/IMPLEMENTATION_ROADMAP.md and docs/city/CITY_DESIGN.md before city work. The city is a view of the existing app, not a second one.
- One contract (`liminal-city/1`, src/core/city) is read by Node, the window and the Godot 3D edition. After changing it run `node scripts/city-contract.js` and `node scripts/city-assets.js`; tests in both editions compare the same sample blocks. Blocks are in whole metres; kit parts and rooms use hundredths.
- Every prop, piece of furniture and character is a part of the kit (src/core/city/kit.mjs): original, flat-coloured, no outside asset, never renamed. docs/city/ASSET_PIPELINE.md has the rules; `readGlb` is the only way a 3D file enters the city.
- A building opens a real panel, or says why it does not ("Not built yet", "Scenery", "No app is assigned"). Never draw activity that no recorded event caused; label scenery as scenery.
- Only the owner's edits are saved (tables `city_*` in the world's housing.db). The city adds no harness.db migration and no runtime. Fiction never writes to real records.
- The window stays unprivileged: city operations go through the allowlist with validated arguments. No third-party runtime package; the renderer is src/ui/city/gl.mjs.
- A file from outside (a layout, a `.glb`) is hostile until checked: read it through `src/core/chosen-file.js`, keep every refusal a plain sentence, and extend `test/city-security.test.mjs` when a reader changes. docs/city/SECURITY.md lists what was reviewed.
- No performance number without a run of `npm run bench:city` and the machine named beside it (docs/city/PERFORMANCE.md). After a change to the saved city or its recovery, run `test/city-recovery.test.mjs` and `xvfb-run -a npm run accept:city`.
- A milestone is verified only with its acceptance commands recorded in the roadmap's status table. Measure performance; never report a target as a result.
