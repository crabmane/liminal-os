# Versioned city spatial contract v9

The canonical JSON registry is bundled as a pure data file under
`src/core/city-layout.json` and copied exactly to
`editions/godot-3d/city-layout.json` and
`editions/godot/data/city-layout.json`. The source test compares bytes
and both readers require the same pinned digest;
the Godot packager explicitly copies only that named JSON and includes it
in each preset. Electron package assembly already includes core JSON
files; no Electron renderer or state writer consumes it yet.

The document contains version, fixed city ID, coordinate convention,
default cosmetic seed, twelve stable district IDs, and twelve fixed
building IDs with district, name, X/Z location, and one of twelve fixed
service IDs. Central and the limited Memory notebook, Technology CORE, Agent crew, Research evidence, Enterprise operations, Commercial Retail, Forgotten Curtain, Transit station and Broadcast studio annexes are tagged
`playable-source`. The original four Central building IDs, positions,
service IDs and route order remain unchanged. Existing `memory.notebook`
uses service ID `notebook` at (34,118) and opens the **same** local
3D traveler notebook as Central Archive; it is not a shared memory store.
Existing `technology.core` uses service ID `core-observer` at (-34,118) and opens the same explicit manual CORE observer/report panel as Central CORE. It does not add device telemetry, network discovery, polling, or write authority. Existing `agent.crew` uses service ID `crew-workplace` at (-4,152) with the same read-only imported roster and explicit selected-ID observer as Central Crew. No employment controls, assigned residence/desk, live presence or profile writes. Existing `research.evidence` uses service `evidence-review` at (10,152); opens a session-local pasted text reviewer (literal line matches and SHA-256) with no fetch, AI, file or verified-fact claims. Existing `enterprise.operations` uses service `operations-report` at (40,150), accepts only manually pasted historical counts matching the existing organization operations report contract; no connection, authentication, dispatch, approval or persisted report. Existing `commercial.assets` uses service `asset-catalogue` at (36,22), checked approach (36,23); only the four shipped, size/hash-pinned GLB assets are explicitly verified, without access to user files or external assets. Existing `forgotten.reflection` uses service `reflection-journal` at (-36,22), checked approach (-36,23), a separate guarded local user-authored note, not AI memory or operational evidence. New `transit.station` uses service `visitor-transfer` at (24,97), checked approach (24,98), a three-second fictional local visitor journey or immediate directory transfer, no agent travel or persistence. New `entertainment.broadcast` uses service `broadcast-status` at (28,70), checked approach (28,71), a single explicit local OBS status capability read; no stream, chat or account authority. Only the exact bundled v10 registry is accepted by the current readers.
The runtime permits only fixed notebook, CORE, crew and update routes,
with a collision-checked approach to each physical kiosk. It has no interpreted
commands, URLs, plugins, script loading or provider controls.
District and building labels are static bundled text; the two Crew kiosks can display only a validated, explicitly read and expiring task-count snapshot, scoped to the local room, never live presence.

A future extension must introduce another validated registry version,
real typed application permission scopes, immutable operational
identifiers and verified capability mapping; an arbitrary string
cannot become a service. Persistence for the first spatial slice is
a strict canonical v1 (seed and version), v2 (seed, version and
allowlisted decoration) or v3 (v2 fields plus one allowlisted Retail furniture
preset) JSON record at the same fixed path in the 3D profile. Legacy v1/v2
loads default to the original aisle. An explicit save with the original
room retains canonical v2 format; nondefault furniture alone opts into v3.
Explicitly saving Original reverts to v2, retaining seed/decor. No automatic
write or cross-edition writable state.
