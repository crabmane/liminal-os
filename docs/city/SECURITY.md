# City privacy and security boundaries

The renderer does not start an agent, dispatch tasks, grant authority,
read another edition's database, or infer activity from a decorative
building. Physical kiosks call the exact existing local tool panels.
CORE observation remains explicitly initiated, read-only and scoped;
crew portraits are not live presence. Merely opening Update Center
does not make a network request.

The only new mutable city state is the local 3D profile's fixed
`city-layout-v1.json`: a canonical bounded JSON v1 seed-only or v2 seed/decoration record,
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

The Crew gallery census opens no file or network endpoint by itself.
Only an explicitly selected and separately confirmed local 8 KiB JSON
file is parsed. Both Godot clients share an identical flat schema
validator rejecting nonstandard lexical JSON (including trailing commas,
leading zeros, escapes and non-integer literal spellings), surplus/duplicate fields, malformed values,
unsupported versions and inconsistent totals. 3D rejects linked,
hidden, oversized, invalid UTF-8, UNC and device-path files. Local
mount aliases, hardlinks and same-user path races remain OS limitations;
this is not an operating-system sandbox. The report contains no
identities, content, credentials or tool permissions, does not claim
authorization or currency of the counts, and is cleared on exit.
The canonical city building registry is unchanged.

M5 adds a memory-only physical label for validated, explicitly requested
identity-scoped counts. No token, identity identifier, historical census,
profile writes, provider calls or autonomous requests enter the sign.
A 60-second monotonic expiry, new read, and existing close/back path
clear the label and accessible report. A refused or unavailable report
never becomes a zero count. A strict bounded JSON lexical grammar
rejects alternate numeric syntax, comments, extra members and trailing
commas before existing shape/identity/count validation. Existing
employment scope revocation remains authoritative at the next manual
request; no live presence or immediate revocation monitoring is claimed.

M6 changes only visibility of the four exact pre-existing mesh-only
decorative nodes. The record adds a fixed enum, never paths, geometry,
coordinates, operational state or owner identities. On load and preview,
v1 bytes remain untouched; explicit save writes v2 at the same fixed
path using the earlier bounded exact-byte compare and pending-file
checks. Unsupported versions, unknown fields/decorations and ambiguous
JSON fail closed. Older builds refuse v2 unchanged; retain a private
v1 backup for rollback. No same-OS-user race guarantee is claimed.
