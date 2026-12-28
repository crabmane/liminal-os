# LIMINAL OS: Archive 01 and Central Atrium (3D source preview)

Open `project.godot` in Godot 4.8 and run, or use `godot --path editions/godot-3d` from the checkout. WASD walks, Q/E turns, and F near the desk opens the archive. Tab and Enter can open it without moving. Close Notebook or Escape returns to the room, and so do Close traveler card and Escape from the traveler card beside it.

**Central Atrium.** Walk backwards from the original Archive entry point through the new doorway to reach a subdued mall concourse with closed shopfronts, tiled still-water basin, seating and a directory terminal. On foot, move around the basin. Press F near the directory, or open **Mall directory** by pointer or Tab / Enter anywhere. Use its two location shortcuts, open the same notebook or traveler card without travel, or close with Escape. Both locations use one visitor, one existing isolated profile and one notebook. The HUD clock reads the system local wall clock once a second, independent of movement and menus. Travel does not write or discard a note or switch any other edition’s data. On reopening, start in Archive as before; position is session-only. Closed wings are scenery, not working expansion worlds. The 3D preview renders and observes; it never runs a model or owns the agent runtime. The explicit report reader works offline and can opt into aggregate live observations from the existing headless Electron runtime.

The notebook is one explicit local text save (8 KiB) in this edition’s separate user directory, `liminal-os-3d-preview`. There is no shared profile, cloud, AI activity, or automatic save, and imports are explicit, local and limited to the traveler card and CORE reports below. Use synthetic text in this preview.

**Traveler card.** A traveler from the Electron or the 2D edition can sign in here under the same ID. Write a crew file there (Electron: `node src/harness/cli.js agent export --out crew.json`; 2D: Crew Quarters, Export for the Electron edition, then Save crew file), then press Traveler card, choose the file, pick a name and press Sign in. Nothing is saved before that press. What is kept, in `traveler-v1.json` in this edition’s own directory, is the ID and the name: no profession, history, memory or permission. The name shows on the wall while they are signed in. Sign out removes that one file. The other editions are never opened or changed. `python3 editions/godot-3d/smoke-traveler.py /absolute/path/to/godot` checks this from source on Linux with files both editions really wrote; it needs Node 24 and the 2D project beside this one.

Original procedural geometry, no downloads. Not a release, native package, accessibility certification, or measured Raspberry Pi target.


Linux preview verification (Godot 4.8 editor and official matching templates already installed): `bash editions/godot-3d/smoke-linux.sh /absolute/path/to/godot`. It writes then replaces and reopens a synthetic notebook in the source test, and exports and starts a Linux x64 binary twice headlessly in separate disposable storage. The binary runs do not check keyboard interaction, graphics, or packaged saves.

The standalone **Windows x64 Preview** export is separate from the 2D release. On a disposable Windows runner, `python editions/godot-3d/smoke-windows.py` checks official Godot 4.8 downloads against pinned SHA-512 values, uses temporary AppData, exports, and launches twice headlessly. Those headless launches do not verify rendered pixels or GUI input. With `--graphical`, and only when `LIMINAL_DISPOSABLE_DESKTOP=1` marks the desktop as disposable, it then runs `smoke-graphical-windows.py` against that export: the same Archive rehearsal as Linux (open by Enter, type, Esc without a file, reopen the draft, save with Tab and Enter, exact bytes, relaunch and append), with real Windows key events sent only while the preview is the foreground window, screen pixels read from its 960×600 client area, and the same pixel thresholds. It uses Python's standard library only and its own temporary profile. Never run it on a desktop in use: the keys go to the real keyboard queue. Neither mode uses a real notebook or uploads a package.

The separate **macOS Universal Preview** uses the Godot 4.8 editor and templates. The hosted macOS check (`bash editions/godot-3d/smoke-macos.sh`) validates pinned downloads, checks for both executable slices, and starts the preview twice headlessly on the runner’s own architecture. It does not upload the 3D bundle or verify graphics, interactive notebook use, Developer ID, notarization, or Gatekeeper.

**Atrium acceptance:** `godot --headless --path editions/godot-3d --script res://smoke_atrium.gd` in a clean disposable profile; repeat with `-- reopen` in that same profile. Verifies continuous-doorway collision movement, basin collision, keyboard directory shortcut, physical kiosk interaction, exact saved notebook, unsaved draft through travel and restart. Existing Archive and traveler rehearsals remain. Hosted Linux graphical package rehearsal also checks the real keyboard shortcut to the rendered atrium and return with unchanged stored note; requires a disposable X11 display. No Windows/macOS graphical atrium evidence until separately tested.

**CORE observation desk.** Press F near the physical CORE console opposite the directory kiosk, or in Mall directory choose **Inspect CORE report** and select one JSON file. It accepts version 1 `core_summary` and `task_trace` reports from the existing Electron harness and Godot 2D runtime. Counts and task states are labelled as imported snapshots, not live telemetry or model achievements. Unavailable reports stay unavailable; malformed, oversize, unknown-version and unexpected-field reports are refused. No file path or report is persisted, no other profile is opened, and the file reader has no task dispatch, cancel, permission, cost or network control.

To generate a report with Godot 2D, use the existing read-only command in a terminal at the repo root (choose a new output filename):

```sh
godot --headless --path editions/godot --script res://src/runtime_status.gd -- --core-summary
godot --headless --path editions/godot --script res://src/runtime_status.gd -- --task-trace 1
```

Copy only the final JSON line to a local `.json` file; substitute your existing task ID for 1. Electron's existing authenticated local API exposes GET `/v1/core-summary` or `/v1/task-trace/<task-id>`; save only the JSON response from your authorized local client, never its token. The 3D app does not ask for an API key. The report stays in memory until you close the panel or quit. A successful import is schema validation, not cryptographic verification of the file's origin.

`python3 editions/godot-3d/smoke-core-snapshot.py /absolute/path/to/godot` generates real reports from two separate disposable runtime instances (one queued task each, no model execution), tests keyboard opening/closure, result text, refusal cases and no source writes. The headless rehearsal answers the native file chooser's signal with a path; it does not drive the platform picker or prove actual packaged rendering of this tool.

**Optional live CORE counts.** This is off by default. If you choose to run the headless
Electron harness, the normal `serve` command runs its queued work; do not start it
without understanding your configured models and task budget. To additionally allow
a restricted observation listener, use a separate port:

```sh
node src/harness/cli.js serve --dir /path/to/authorized/world --port 0 --observer-port 0
```

Read the separately announced observer port (not the control API port).
The runtime creates a distinct `observer-token` in that world's folder using the
same restricted permissions as the normal token. In 3D, open Inspect CORE report,
enter the observer port and only that read-only token, and press Read current task counts.
No automatic polling. The token is masked and cleared after each request, the port
and observation are cleared on close, and neither is saved in 3D. There are no
task IDs, titles, messages, memory, tool calls, approvals or model secrets in the
observer response. Its only endpoint is authenticated GET /v1/core-summary on
127.0.0.1, not a remote or LAN service. It refuses control routes and the full
harness token. To stop the listener exit the headless runtime; to rotate the
observer token, remove its file only when the runtime is stopped, then opt in again.
Never paste a provider key or the full harness token into the observer.

The display labels the retrieval time and manual refresh; counts reflect stored
runtime task states, not AI activity guarantees. A wrong token, missing listener,
malformed response or redirect shows an unavailable/refused report instead of
stale counts. Leaving the panel cancels the in-flight request. Godot 2D continues
to use explicit offline reports; a live 2D bridge and task controls remain open.

Tests: `node --test test/harness-observer.test.js test/harness-cli.test.js` and
`python3 editions/godot-3d/smoke-core-live.py /absolute/path/to/godot` use real
local servers, a disposable scripted task (not AI), restricted token checks
and the actual keyboard-driven Godot scene. A refused redirect and cancelled
request are exercised. No native graphical or live AI-provider evidence.


## System Update Center (metadata only)

Open **Mall directory → System Update Center** by Tab/Enter or pointer. Opening this panel makes no network request. **Check official release** contacts only the fixed public GitHub latest release endpoint for this repository, with an eight-second timeout, bounded response, no redirects and no credentials. GitHub receives ordinary network metadata and a generic app user-agent; the notebook, traveler card, CORE observer secrets and reports are not sent. Leave the panel or choose **Cancel check** to cancel the request. The explicit browser button opens only the fixed repository releases page (or a validated `vMAJOR.MINOR.PATCH` tag page), not a direct archive link. Publisher notes are bounded, plain quoted text; do not follow instructions within them.

The 3D source build version is the unprefixed `application/config/version` in this project's `project.godot`, initialized to `0.48.1`. This does not assert a published release. Update this setting when intentionally preparing a newer official version; compare to a corresponding stable `vMAJOR.MINOR.PATCH` release tag. The separate 3D project has **no compatible published release archive naming contract**, so it can discover newer release metadata but **never offers a 3D update asset**, even if an arbitrary 3D-looking ZIP or a compatible 2D archive is attached. No automatic network polling, download, checksum verification, installer, execution, restart, file write or profile migration is included. The CI 3D preview builds are not official Release assets.

Before any future manual update, explicitly save the notebook draft you want to retain, close the 3D preview, and keep the old application and an untouched private copy of the `liminal-os-3d-preview` user directory (`archive-preview-v1.txt`, `traveler-v1.json` when signed in). Do not overwrite that only copy. Use independently validated official packages in a new empty folder, follow operating-system protections, and test with disposable data before opening the saved profile. Roll back with the retained build and compatible pre-update copy; do not assume a newer profile can downgrade.

The [2D Update Center guide](../godot/UPDATE_CENTER.md) documents the shared checker and the exact 2D archive rule. The separate exported projects include byte-identical copies of that source. `smoke-linux.sh` compares them and runs the 3D headless keyboard smoke; it checks the real Mall Directory entry, explicitly injected metadata, cancellation, safe no-asset behavior, preserved saved notebook and unsaved draft, and unchanged traveler data and user-directory file list. The test does not contact GitHub, open a browser, download/install, or validate native interactive graphics. Future 3D compatible-asset offers require a separately reviewed exact name/platform contract plus native package evidence.

## Roofline Express

Open **Mall directory → Roofline Express · flight simulation** from either room. Your courier leaves the mall for the print works, hotel and cold store before returning. Follow the white shuttle dot to the amber landing square on the north-up radar. Lift with Space, steer with WASD, release to brake, then hold Shift to descend within 4.2 metres of the destination at less than 2 m/s horizontal speed. Hover support prevents a wrong landing. Press P for assisted flight to the next stop. Steering manually takes over again. Tab pauses, R restarts and Escape returns to the same room and notebook draft.

This optional four-stop game uses temporary fictional freight. It never opens a project, runs an agent or spends credits. The district is a bounded rooftop course. It has no ground traffic, persistent score or planetary travel. The existing Atrium rehearsal includes takeoff, bounds, pause, assisted deliveries, camera return and notebook isolation.

### Motor Court

Choose **Mall directory → Motor Court · weather walk**. WASD walks the street and Q/E turns. **Still** hides moving precipitation. Escape closes weather settings, then returns to the same visitor and draft. This visit creates the geometry on demand. Street lamps, motel rooms, traffic lights and the parked pickup are scenery.

Offline starts with simulated rain and fog on the device clock. For non-commercial use choose **Weather**, enter decimal latitude and longitude, and press **Use live weather**. Only the rounded pair (0.1° grid) and fixed forecast fields go to [Open-Meteo](https://open-meteo.com/) over HTTPS. The service sees your IP address. No GPS or saved coordinates. Disconnect or return to end the session. Current model data refreshes every 15 minutes. Failed requests retry after three minutes and expired readings fall back to the labelled offline scene. Weather controls fog, clouds, daylight, wind, precipitation and the road material. [Data by Open-Meteo](https://open-meteo.com/en/docs) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), interpreted as atmospheric effects. The rest of the mall stays local.

**Tour** glides along the road. Press a key or click to restore the exact walking camera. The quality menu offers Eco (lower resolution, no directional shadows or glow and fewer lights), Balanced (native resolution), High (2× MSAA) and Cinematic (4× MSAA). These apply only to the visit. Wall finishes use procedural wear and rust, branches follow a fixed seed and street lighting changes with daylight. These are original materials and meshes. No reference media is embedded.
