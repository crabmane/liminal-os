# Versioned city spatial contract v1

The canonical JSON registry is bundled as a pure data file under
`src/core/city-layout.json` and copied exactly to
`editions/godot-3d/city-layout.json`. The source test compares bytes;
the Godot packager explicitly copies only that named JSON and includes it
in each preset. Electron package assembly already includes core JSON
files; no Electron renderer or state writer consumes it yet.

The document contains version, fixed city ID, coordinate convention,
default cosmetic seed, twelve stable district IDs, and four fixed
building IDs with district, name, X/Z location, and one of four known
local services. Central alone is tagged `playable-source`.
The runtime permits only notebook, CORE, crew, and update routes,
bounded to the fixed plaza kiosk locations. It has no interpreted
commands, URLs, plugins, script loading or provider controls.
Labels are static bundled text, not a live process report.

A future extension must introduce a new validated registry version,
real typed application permission scopes, immutable operational
identifiers and verified capability mapping; an arbitrary string
cannot become a service. Persistence for the first spatial slice is
a strict canonical v1 JSON record containing only seed and version
in the 3D profile; it is not cross-edition writable state.
