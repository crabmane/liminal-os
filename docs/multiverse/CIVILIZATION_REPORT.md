# Counts-only civilization report v1

Owner-operated offline handoff from an existing Electron Harness world to the Godot 2D World Directory and Godot 3D Crew gallery:

```sh
npm run harness -- civilization export --dir /path/to/your/world --out /path/to/new-report.json
```

Choose an existing local world, and a new filename. The command opens its existing harness.db with SQLite read-only and query-only, not Harness startup (which may recover interrupted jobs). It never creates a world or changes task state. Refuses mismatched schema, invalid office record, impossible department links, out-of-range counts and existing output. SQLite may maintain read-side WAL bookkeeping; this is not a copying or backup mechanism.

Open **World Directory → Review Electron civilization report**, choose the JSON file, confirm reading it, view the aggregate snapshot, and return. Nothing is saved, transferred over the network or imported as an identity. It does not link the separate profiles, identify agents or assert that the snapshot is current. Unsigned file, not authenticated evidence.

Exact schema: format `liminal-civilization/1`, edition `electron`, active and former employee counts, department count, active assigned and unassigned counts, office enum vacant/active/former. Only whole counts 0–1,000,000 within consistent totals; no names, IDs, task text, paths, model or permission data. Godot rejects unknown and duplicate fields, trailing commas, leading-zero/non-integer count literals, escapes, unsupported formats, invalid counts, inconsistent totals, invalid UTF-8, links and files above its existing 8 KiB file-review limit.

## Source verification

`LIMINAL_CIVILIZATION_GODOT=godot node --test test/civilization-report.test.js` (set to the absolute Godot executable path where needed) creates a real SQLite Harness world, department and archived office occupant. It calls the real Electron-independent CLI and uses the resulting file in the real Godot scene. The read-only stage checks prior profile state unchanged, chooser confirmation, label values and thirteen hostile/missing/oversized variants. The Node test checks database bytes unchanged with a running task present, exclusive output, corrupt/missing profile refusal. Native dialogue interaction, headless shared core and packaged cross-platform tests remain open. The 3D source rehearsal uses the same actual CLI fixture, navigates from the Central map to the physical Crew kiosk, opens the census, tests chooser then explicit confirmation and refusal of malformed/linked/duplicate/oversized input, and verifies neither the report nor the existing database/profile is changed. Both Godot editions use byte-identical pure validators. This is a data-only source slice, not synchronization or writable shared authority.

The integrated 3D Linux-preview resource pack from candidate
`77a1c346` repeated byte-for-byte (464892 bytes, SHA-256
`cdc2830ee961679db341ced13d0c307a862358d0120fb93a5e519c3e0a65018e`).
The actual CLI-generated aggregate was then reviewed through the mounted
pack with the disposable source database and report unchanged. This
validates packed resources/headless interaction, not native installation.
