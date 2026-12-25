# Versioned city spatial contract v3

The canonical JSON registry is bundled as a pure data file under
`src/core/city-layout.json` and copied exactly to
`editions/godot-3d/city-layout.json` and
`editions/godot/data/city-layout.json`. The source test compares bytes
and both readers require the same pinned digest;
the Godot packager explicitly copies only that named JSON and includes it
in each preset. Electron package assembly already includes core JSON
files; no Electron renderer or state writer consumes it yet.

The document contains version, fixed city ID, coordinate convention,
default cosmetic seed, twelve stable district IDs, and six fixed
building IDs with district, name, X/Z location, and one of six fixed
service IDs. Central and the limited Memory notebook and Technology CORE annexes are tagged
`playable-source`. The original four Central building IDs, positions,
service IDs and route order remain unchanged. Existing `memory.notebook`
uses service ID `notebook` at (34,118) and opens the **same** local
3D traveler notebook as Central Archive; it is not a shared memory store.
New `technology.core` uses service ID `core-observer` at (-34,118) and opens the same explicit manual CORE observer/report panel as Central CORE. It does not add device telemetry, network discovery, polling, or write authority. Only the exact bundled v3 registry is accepted by the current readers.
The runtime permits only fixed notebook, CORE, crew and update routes,
with a collision-checked approach to each physical kiosk. It has no interpreted
commands, URLs, plugins, script loading or provider controls.
Labels are static bundled text, not a live process report.

A future extension must introduce another validated registry version,
real typed application permission scopes, immutable operational
identifiers and verified capability mapping; an arbitrary string
cannot become a service. Persistence for the first spatial slice is
a strict canonical v1 (seed and version) or v2 (seed, version and
allowlisted decoration) JSON record at the same fixed path in the 3D
profile; explicit save migrates v1 to v2, never automatically; it is not cross-edition writable state.
