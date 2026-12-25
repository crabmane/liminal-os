# City privacy and security boundaries

The renderer does not start an agent, dispatch tasks, grant authority,
read another edition's database, or infer activity from a decorative
building. Physical kiosks call the exact existing local tool panels.
CORE observation remains explicitly initiated, read-only and scoped;
crew portraits are not live presence. Merely opening Update Center
does not make a network request.

The only new mutable city state is the local 3D profile's fixed
`city-layout-v1.json`: a canonical bounded JSON version/seed record,
without identities, credentials, paths, project names or task data.
Absent state loads an offline default, visits and previews never write,
and malformed, linked, oversized or stale records are refused.
Explicit save writes a fixed staging file and renames it; no user-entered
path or generic filesystem bridge is added. Godot's file operations are
not a sandbox against a malicious same-OS-user directory replacement or
concurrent-writer race. This is not a signed backup or shared writable
city database. Separate edition profiles, organization isolation, native
approval workflows, and existing release gates remain binding.

No multiplayer, user-supplied asset import, plugin-code execution, location/weather
network lookup, arbitrary IPC method or cloud service is enabled.

Navigation accepts only the fixed City arrival or the four exact IDs
from the built-in validated registry, derives an approach from the
registered kiosk, and refuses a physics obstruction before moving.
The map is non-interactive scenery plus keyboard-accessible buttons;
no arbitrary coordinate, planned district target, runtime action, or
persistent profile write is exposed. Arriving at a kiosk is independent
of interacting with its existing tool. It never initiates network or
model calls. Existing tool approval and scope checks remain unchanged.

M3 uses only the fixed original GLB byte allowlist, verifies size and
SHA-256 before parsing, and rejects non-mesh or scripted nodes. The
original validated embedded buffers have no external URI, third-party
assets or operational authority. Invalid assets leave existing tools
and collision intact. General-purpose asset importing remains disabled.
