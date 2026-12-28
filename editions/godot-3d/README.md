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


**Crew Quarters identity gallery.** Walk through the rear doorway of Central
Atrium or use Mall directory → Visit Crew Quarters. Press F at the crew desk
or choose Inspect Crew roster directly from the directory. Select a real
Electron or Godot 2D `liminal-identity/1` crew export. Up to 16 distinct,
validated identities appear as original low-poly portraits in the gallery.
The list shows names, stable source IDs and professions if supplied. Next
identity and Clear imported portraits are accessible by keyboard. The portraits
are a gallery, not simulated agent movement, real-time availability, or task
progress. A malformed file does not replace the previous gallery. The selected
crew file path and roster are never written or retained after quitting; importing
does not sign in, create or change an agent, grant permissions, invoke models or
access an existing runtime profile. The separately signed-in traveler retains
its existing ID across rooms. Other editions remain unchanged.

`python3 editions/godot-3d/smoke-crew-quarters.py /absolute/path/to/godot`
generates actual cards from separate disposable Electron and Godot 2D worlds,
uses the scene's physical doorway and keyboard directory/station, cycles all
16 identity IDs and checks the panel fits the configured 960×600 viewport, selects
identity details, rejects a malformed file, replaces and clears portraits,
checks the persisted notebook and traveler as well as both source editions
byte for byte across two starts. This is a headless scene rehearsal (file-dialog
answer provided by the test), not native rendered evidence or live agent
control. The source test is excluded from exported previews.


### Optional selected-agent observer (Electron only)
The existing aggregate CORE observer is unchanged. To view actual stored task
counts for exactly one identity in Crew Quarters, start the headless runtime
with a **separate** opt-in local listener. The ordinary serve command runs
queued work and can use configured providers; only start it after reviewing
your queue, worker settings and model budget. For a no-provider rehearsal use
a disposable scripted world.

```sh
node src/harness/cli.js serve --dir /path/to/authorized/world --port 0 --crew-observer-port 0 --crew-observer-agent UUID
```

Replace UUID with the exact exported identity ID. Both crew observer options
are required. A distinct port is allocated and the path of a separate
`crew-observer-token-UUID-vN` file is printed, not the token. This token is bound
to that identity and its current employment version. A dismissal or rehire
invalidates the earlier running capability; a new opt-in session after rehire
requires the newly versioned token. Never copy tokens between scope files.
In Crew Quarters, import the crew file, select the matching identity, choose
Read selected agent task counts, then enter only the announced crew observer
port and its token. Press Read counts. The token is masked and cleared each
time; leaving the panel clears the result, settings, and pending request.
No background polling or real provider invocation comes from this UI.

The endpoint is only GET /v1/crew-summary on 127.0.0.1. It checks that the exact
identity is still active at the original employment version. It returns seven
bounded counts and the matching ID, or an explicit unavailable report, not
names, titles, goals, messages, memory, model configuration, or control access.
The response is validated against the selected identity; an aggregate observer
or a different identity's server cannot supply counts. The controls for
approval, assignment, cancellation and providers are not implemented here.

`node --test test/harness-crew-observer.test.js test/harness-observer.test.js test/harness-cli.test.js`
checks actual local CLI listeners, separate tokens, origin/control route refusal,
per-agent task counts and employment-version invalidation. The 3D scene test
`python3 editions/godot-3d/smoke-crew-live.py /absolute/path/to/godot` uses a real
disposable scripted runtime with two distinct identities and three tasks,
successful selected-agent counts, wrong credentials/identity, refusal of a
redirect, cancellation on panel close, no token in output or extra profile
writes. Source/headless evidence only; native rendering, real providers, Godot
2D live bridge and scoped mutation controls remain unverified or open.

Local verification: 11 focused Node CLI/observer tests passed; both Crew
Quarters rehearsals, earlier CORE reports/live observer, traveler refusals and
atrium restart all passed. The offline rehearsal passed. The full Node suite
ran with pinned cached dependencies: 457 passed, one skipped and 19 Discord
socket tests failed at Unix-domain bind with `EPERM` in the restricted local
environment. The unchanged baseline's Discord suite reproduced the same 19
bind failures. This is not a full green run; the native hosted checks remain
required. No test thresholds were changed or skipped to hide those failures.

## System Update Center (metadata only)

Open **Mall directory → System Update Center** by Tab/Enter or pointer. Opening this panel makes no network request. **Check official release** contacts only the fixed public GitHub latest release endpoint for this repository, with an eight-second timeout, bounded response, no redirects and no credentials. GitHub receives ordinary network metadata and a generic app user-agent; the notebook, traveler card, CORE observer secrets and reports are not sent. Leave the panel or choose **Cancel check** to cancel the request. The explicit browser button opens only the fixed repository releases page (or a validated `vMAJOR.MINOR.PATCH` tag page), not a direct archive link. Publisher notes are bounded, plain quoted text; do not follow instructions within them.

The 3D source build version is the unprefixed `application/config/version` in this project's `project.godot`, initialized to `0.48.1`. This does not assert a published release. Update this setting when intentionally preparing a newer official version; compare to a corresponding stable `vMAJOR.MINOR.PATCH` release tag. The separate 3D project has **no compatible published release archive naming contract**, so it can discover newer release metadata but **never offers a 3D update asset**, even if an arbitrary 3D-looking ZIP or a compatible 2D archive is attached. No automatic network polling, download, checksum verification, installer, execution, restart, file write or profile migration is included. The CI 3D preview builds are not official Release assets.

Before any future manual update, explicitly save the notebook draft you want to retain, close the 3D preview, and keep the old application and an untouched private copy of the `liminal-os-3d-preview` user directory (`archive-preview-v1.txt`, `traveler-v1.json` when signed in). Do not overwrite that only copy. Use independently validated official packages in a new empty folder, follow operating-system protections, and test with disposable data before opening the saved profile. Roll back with the retained build and compatible pre-update copy; do not assume a newer profile can downgrade.

The [2D Update Center guide](../godot/UPDATE_CENTER.md) documents the shared checker and the exact 2D archive rule. The separate exported projects include byte-identical copies of that source. `smoke-linux.sh` compares them and runs the 3D headless keyboard smoke; it checks the real Mall Directory entry, explicitly injected metadata, cancellation, safe no-asset behavior, preserved saved notebook and unsaved draft, and unchanged traveler data and user-directory file list. The test does not contact GitHub, open a browser, download/install, or validate native interactive graphics. Future 3D compatible-asset offers require a separately reviewed exact name/platform contract plus native package evidence.

### Integrated 3D source verification (2026-12-25)

Crew Quarters, the per-identity observer and the metadata-only Update Center
now coexist in the same scene. Both panels suspend movement; opening one closes
the other, cancelling any outstanding request. The two new runtime scripts'
UIDs are pinned, and all crew and updater smoke scripts are excluded from
normal exports. The earlier archive hashes apply to the earlier source tree;
this changed runtime requires fresh exports and native verification.

Linux source rehearsals on Godot 4.8-stable passed: real 16-identity roster and
read-only scoped observer (scripted task, not AI), original CORE report and
observer, traveler with 47 refused files, notebook and atrium reopen, and all
30 Update Center assertions including cross-panel cancellation and note/draft
preservation. The 11 focused Node CLI/observer tests and seven 3D packaging
fixture tests passed. Full Node suite: 505 pass, one designed skip, 19 known
Discord Unix socket bind EPERM failures; offline rehearsal exited successfully.
No native graphical or final packaged app, signing, or live AI test is claimed.

### Packaged Crew Quarters rehearsal staged (2026-12-25 UTC)

The existing disposable Linux X11 graphical rehearsal now also visits Crew
Quarters by the Mall Directory, checks rendered room pixels, opens the
empty roster, checks its rendered change and focus, closes it, returns to
the Archive and verifies the same saved notebook bytes. Only the existing
explicit test flag writes the roster-open/closed focus marker. The real
identity source rehearsal now runs twice without that flag and once with
it; the third run verifies the actual roster marker and asserts that no
saved profile or source-card data changed except that marker. That source
rehearsal passed locally. The new graphical journey itself has not run on
this host; native X11 screenshots remain a hosted gate, and Windows/macOS
Crew Quarters graphical journeys are still open. This does not claim
native identity import, model usage or a final release.

### Infinite City Central District source slice

The [city design](../../docs/city/CITY_DESIGN.md) extends this same scene.
Walk out of Crew Quarters' rear doorway or choose **Visit City Central**
from Mall Directory. Four signed kiosks open the existing notebook,
read-only CORE observer, crew gallery and manual Update Center.
**City district directory and layout** lists Central and the limited Memory notebook annex as playable and the other
ten future districts as planned. A preview changes only facade
colors; explicit Save persists a bounded local seed. It never modifies
notebook, identity, task or provider data. Native city graphics and
installation evidence remain pending.

From the mall directory, choose **City navigation map** for a schematic
of the registered Central kiosks and your actual X/Z location and
facing. Choose a named kiosk approach to travel there safely, then press
F to use the original tool. This modal map works without network or
saved preferences, does not display unbuilt districts, and includes a
text coordinate equivalent and keyboard navigation. Native graphical
accessibility and additional camera modes are still unverified.

At the Crew gallery, choose **Review civilization census** to inspect
an explicitly exported, counts-only Electron world report. Choose a
local file and confirm reading it. This is an unsigned, historical
aggregate; no live status, agent identity import, network request or
profile write takes place. See the
[report guide](../../docs/multiverse/CIVILIZATION_REPORT.md).

The covered Memory annex can be reached by walking east at the middle of the
courtyard or via the appended **Visit Memory notebook annex** directory
action. Its actual desk at X34 / Z118 opens the same private 3D notebook
through F; the checked approach is (34,119). This is not a new AI-memory
database. The Central schematic remains Central-only and offers the annex
as a separate checked shortcut. Run `python3 smoke-city-memory.py /path/to/godot`
for source collision, notebook restart, compact navigation and registry-refusal
rehearsals; not native graphical acceptance.

The six original Memory reading-annex shelving visuals now show original
empty double-sided open walnut-tone cabinetry with recessed backing and
bronze edging during the ordinary first-person visit on supported normal
renderers. This small shared mesh replaces the flat visual only, with the
same original solid footprints, eighteen trim bars and local F/V tool
routes. There are no fabricated book records or shared memory inventory.
Low-power, unrelated camera, modal or room exit releases the refinement
and restores the original visuals. No new setting or profile file; the
four optional High detail requests remain independent. See
[City atmosphere evidence](../../docs/city/CITY_ATMOSPHERE.md).

The roofed **Technology CORE annex** connects to the west of the same
courtyard, with checked map and directory approach (-34,119).
Press F at its CORE terminal (-34,118) for the existing report viewer
or explicitly initiate the existing local read-only observer service.
The static racks are not detected devices; no network discovery,
hardware telemetry, device controls, automatic requests or shared
profile state is added. The same source rehearsal covers both annexes.

The roofed **Agent crew annex** opens through the north courtyard bay at
X=-4/Z128; its fixed desk at (-4,152), checked approach (-4,153), opens
the existing imported crew roster through F. The optional manual
selected-ID read-only observer and historical census are unchanged in scope.
Unassigned desks do not indicate live occupants, employees, assigned
housing, or actual work. Validated manual counts can appear only on the
local Crew sign and clear on close, refusal or expiry. Both direct and
map shortcuts remain keyboard-accessible; the existing schematic is
Central-only. Run the same source walkthrough and crew observer fixture
for evidence, not native graphical or live AI acceptance.

The roofed **Research evidence annex** opens through a separate north-east
courtyard bay at X=+6/Z128. Its actual desk (10,152), checked approach
(10,153), opens a session-only pasted-text review via F; **Review pasted
source here** in the directory opens the same tool without travel. Paste up
to 32 KiB, optionally search a literal phrase, and explicitly review for
an exact SHA-256 digest and matching lines. Text is inspected, not verified
as fact. No file, network, AI calls or persisted review data are involved.
Escape/Close clear text, results and undo, and return focus. Source-only
rehearsal runs through the existing annex driver, not a claim of native UI
or live research acceptance.

The roofed **Enterprise operations annex** links east of Research at
X=16/Z150. Its desk (40,150), checked approach (40,151), opens the local
report review through F, or choose **Review ops / workforce** without
travel. Paste the inner counts-only result JSON (up to 8 KiB) from a
separately authorized organization operations MCP command to review its
closed schema, aggregate counts and exact input hash. This is a manually
supplied, unverified historical snapshot, never authenticated or live.
Nothing is fetched, dispatched, approved, stored, or shared. Escape/Close
clears input/results/undo and restores focus. The hosted source driver
tests two actual selected disposable MCP scopes, not live operations.

On supported normal first-person visits, the two existing Research and
Enterprise F consoles now have original chamfered cabinet framing,
recessed service panel and blank smoked-green glass surrounded by a thin
bezel. These are the same original body and display visual nodes, exact
solid footprints, registry identifiers and action labels. The glass shows
no fabricated operational metrics or simulated activity. Low-power,
modal, independent camera or room exit restores the owned original
lightweight visuals. No extra preference, textures, lights, provider
connection or authority; the Enterprise radio and four optional High
detail requests are unchanged. See [City atmosphere
validation](../../docs/city/CITY_ATMOSPHERE.md).

**Retail sample aisle**: walk east through the Atrium at Z22 to the signed catalogue kiosk (36,22), or use the city map/directory. Open the same bundled asset catalogue without travel from the directory. Select one of four included assets and explicitly verify actual byte length and SHA-256 against its built-in pin. The six decorative shelves change color with the existing cosmetic seed; type a seed (ASCII digits, 0–9999), Tab/Preview or Enter, and explicitly save to retain the preview on restart. Invalid or changed-but-unpreviewed input cannot save a previous preview. This is a bounded original sample aisle, not a user file browser, marketplace, storage system or infinite streaming world.

**Curtain Archive**: an optional original fictional theatre west of Atrium at Z22, with a personal reflection journal (desk −36,22). Visit via the map or use **Open reflection journal** from the directory without travel. Type up to 8 KiB UTF-8 and Save explicitly. Unsaved changes stay in the running session; saved notes reopen across starts. Existing invalid or externally changed notes are not overwritten. Notes are plain unencrypted local files, not sensitive storage; use a trusted local profile. Symbolic links are refused but hardlink aliases are not detectable by Godot. This fixed local note is separate from the Archive notebook and is neither AI memory nor actual task evidence.

**ETERNAL TRANSIT local station**: walk east from the Central–Courtyard passage at Z97.5, or select the station in the directory/map. Press F at the desk, choose a local destination and explicitly board a fictional three-second transfer. It moves your visitor on checked arrival only; Cancel/Escape before arrival leaves your position unchanged. The same desk opens from the directory without travel, and existing instant shortcuts remain. No live transport, real timetable, simulated agent trips or saved journeys.

**Lower-station quality:** Tab from Mall directory to the existing Lift
control, then **Station visuals**; Enter cycles Original → Wall detail →
High detail → Original. Original uses the original lightweight station.
Wall detail is the existing enamel-and-bronze wall kit, still available
in low-power mode. High detail retains that kit and adds actual
meter-scale mapped terrazzo/stone and plaster to ten original hall
meshes, plus rounded brushed-metal frame geometry around the three
existing lower-hall ceiling fixtures. The five original station/passage
lights, lower and upper lift, collision, signs, doors and registered
services are unchanged. No extra light, imported asset, network or saved
quality setting is introduced. High detail suspends on leaving the
ordinary lower hall or opening a tool. Low-power mode releases the
additional high resources and falls back to Wall detail; the cycle
skips High detail until ordinary rendering is available. High quality
is the intended visual direction, but remains explicit pending real
native GPU and display validation. See [City atmosphere](../../docs/city/CITY_ATMOSPHERE.md).

**Retail furniture:** choose Original aisle, Display counters, or Quiet seating at the existing bundled catalogue; explicitly Preview room, then Save current cosmetic preview to keep it across restarts. Cancel room preview or Close/Escape restores the unsaved furniture preset; existing seed preview behavior is unchanged. Display counters and benches have actual fixed collision, and a preset that would overlap your visitor is refused. If touching active furniture makes restoration unsafe, close the desk, move clear, and reopen before changing furniture. Touching the distant fixed catalogue desk is not itself a restriction. The main aisle remains available. No real user files, storage, shopping or agent activity are involved.

### Optional Vintage Hotel city palette

Outside in the existing Central plaza, passage and courtyard, use **City palette: Classic / Hotel** (Tab after Local-time light, then Enter) to choose muted warm stone and tobacco-brass-like ambient colors. This is a session-only camera lighting option, independent of the local-time light switch. With local-time light on, the palette blends the existing clock-derived colors without changing energy; with it off, it preserves baseline energy. Indoor lighting, controls, navigation, materials and operational state remain untouched. Selecting Classic restores the original camera environment when local-time light is off. No weather, location access, network, music or extra rendering pass is introduced.

The Godot 4.8 headless atmosphere smoke checks actual Camera3D environment values, reversible keyboard control, overview/first-person handoff, indoor exit, external environment ownership and button bounds at 960×600 and 600×960. City navigation and local device resource read/reopen smokes also passed. Native rendered quality, device-specific display performance and subjective atmosphere are still unverified.

### DREAM RADIO · 88.7

From any location, open **Mall directory → Dream Radio here** to play or resume the bundled original Skylight at 88.7 instrumental, pause, stop or change the local volume. The fictional station is not a broadcast; it needs no credentials, internet, media path or import. The exact reviewed 2D recording bytes and SHA-256 validation are reused, with a separate 3D application-owned player. Audio starts stopped every launch, may continue while exploring, and can be stopped explicitly on returning to the panel. The physical Atrium radio and the same pinned original prop on the Enterprise operations lounge table open that single 3D player with plain F from the visible front, facing the prop. The Enterprise plate reports actual stopped/paused/playing-offline/unavailable state, not broadcast metadata. Missing or altered bytes disable playback controls. Closing the application frees the player; no playback preference or operational state is saved. This does not synchronize audio between editions.

Godot 4.8 headless tests covered actual keyboard directory access, play/pause/resume/stop/volume, panel focus return and hidden-control refusal, fixed asset integrity and missing/tampered source copies. A fresh Linux PCK was mounted in a separate directory, verifying the raw asset, absence of the test script and actual player play/stop. These are engine-state tests, not physical audibility or native release evidence.

The distribution driver's clean-copy stage independently requires the one allowlisted radio filename, exact 729,976-byte length and SHA-256, and equality to the reviewed Godot 2D raw recording. It refuses extra inputs, altered/missing files and links. The driver runs the source radio smoke from outside the clean shipping project before export. An actual clean-copy Linux PCK export and external mount passed the same player and exclusion checks; this is still not a native installer or audio-device test.

### Central first-person field of view (session only)

While walking in Central City, the conventional HUD exposes **Narrow**,
**Widen** and **Reset FOV** after the City palette button in the keyboard
focus order. Each press adjusts the existing perspective camera by five
degrees between 60° and 90°. The live angle is shown as text, and Reset
restores the original 75° default. Bounds are refused without changing the
camera; no movement, camera tween, or new collision or permission is involved.

The chosen angle follows the same first-person camera during this session,
including indoor visits, and resets when a new scene/app starts. Adjustments
are available only in Central when the actual first-person camera is current,
not while the overhead view, a modal tool, or an unrelated camera is active.
The fixed orthographic City overview retains its own projection and framing.
No preference file, city layout, traveler, notebook or operational data is
written. Existing local lighting/palette selections remain separate.

The existing source `smoke-city-overview.py` now checks actual keyboard
controls, compact portrait viewport bounds, invalid and limit values, overview
and first-person restoration, and a new scene returning to the default. This
is headless scene evidence, not a native graphics/performance or physical
accessibility certification.

Integrated source validation (26 December 2026): two independent clean-copy
Godot 4.8 editor resource-pack exports each produced 1,636,240 bytes with
SHA-256 `1e1b291ef86a5f50e584472e53ae410f361494592d2fd43bef8314af3d2e0d78`.
The same external City overview/FOV test passed mounted against each pack;
the clean shipping source copy excludes the test. The mounted editor-runtime
package-boundary rehearsal ignored all five adjacent synthetic override
fixtures. All 19 3D packaging Python checks passed. This verifies runtime
resource-pack reproducibility and headless behavior, not a native installer,
GPU rendering, or an AAA graphical benchmark.

### Optional raised destination marker

In **City map → Search destinations**, select an existing registered
approach, then use **Raised marker** (Tab after **Guide + target ring**).
This keeps the original straight-line guide and adds a narrow, static
amber diamond/stem above the original floor ring. One mesh, 176 triangles,
normal depth (walls may hide it), no collision, shadow, light, animation,
pathfinding, automatic travel, tracking or persistent setting. Selecting
an original guide style or Clear removes/replaces the mesh. The original
text and ring choices remain available; modal views and generated scenes
suspend the same guide. This is an optional wayfinding aid, not a verified
native visual/performance or AAA graphics claim.

### Optional 3D edge antialiasing (session only)

In Central's conventional first-person HUD, Tab after **Reset FOV** reaches
the **3D AA** controls: **Off**, **2x**, **4x**, and **Reset AA**. The label
reports the viewport's selected MSAA setting, not measured visual quality.
The application starts in GL Compatibility with its original Off setting;
higher modes are an explicit opt-in and may reduce rendering performance,
especially on integrated graphics. Off keeps the lowest MSAA sampling cost.
Reset AA restores the mode this scene originally observed.

Godot exposes [viewport 3D MSAA](https://docs.godotengine.org/en/stable/classes/class_viewport.html#class-viewport-property-msaa-3d)
at runtime; the [renderer comparison](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html)
describes Compatibility support and its limitations. The controls change
only that one viewport property. No renderer switch, 2D antialiasing change,
automatic hardware tuning, GPU query, power-mode change, data write, or
network request occurs. All 3D cameras in that viewport retain the selected
mode as you travel or enter the overhead view. Adjustment is hidden and
refused during modal tools, overview, unrelated camera use, and indoor visits;
return to Central first-person to change it. Scene exit restores the prior
mode if the setting is still owned by this scene; observed independent
viewport changes are not overwritten. No preference persists to a new app.

The existing headless City overview test exercises the actual Viewport mode,
keyboard controls, portrait viewport bounds, strict enum refusal, reset,
scene exit, independent mode changes and unchanged 2D/low-power choices.
This does not prove native MSAA is visually effective on a particular GPU,
measure FPS, or establish AAA graphical quality or physical device behavior.

Integrated antialiasing source validation (26 December 2026): two independent
clean-copy Godot 4.8 editor resource packs each produced 1,638,592 bytes,
SHA-256 `c65bfa0bcfbbcb3f8f079d5113fa728da27c873109fd8d379a19451ddd732028`.
The external overview, FOV and MSAA control rehearsal passed mounted against
both. The shipping copy excludes the test. Editor-runtime package-boundary
check ignored all five adjacent override fixtures and 19 packaging Python
tests passed. These are resource-pack and headless viewport-property checks,
not evidence of native visual effectiveness, FPS or device performance.
## High-detail Atrium surfaces

From Archive, open **Mall directory → Visit Atrium**, then Tab from the
directory through the lighting controls to **Surfaces: Lightweight** and
press Enter to choose **Surfaces: High detail**. Enter again restores the
lightweight original materials and render meshes. The controls also work by pointer.
The optional **Atrium light: Detail shadows** uses the existing two
downlights for additional real-time shadow/specular response; the surface
toggle never adds extra lights or changes the separate light selection.

High detail replaces the Atrium's flat material response on 64 existing
floor, walls, columns and trim, shutter/slat, ceiling, basin and
still-water meshes. Original terrazzo, plaster, brushed metal and water
are represented by meter-scale, triplanar physically based albedo,
normal and roughness maps with mipmaps and anisotropic filtering. The
same profile adds real rounded edges to the six pillar shafts, their
twelve pieces of plinth/capital trim, basin shell and two bench tops.
Five deterministic closed, smooth-normal mesh types replace only the
original render meshes, inside the exact original box bounds. The
original collision bodies, node IDs, visitor, signed travel and
directory controls are unchanged; the very small visual bevels do not
alter the solid collision envelope. No new obstacles or lights are
created. All textures and rounded-edge geometry are generated locally
from fixed procedural code, not fetched or imported.
The profile is session-only. Opening a tool, leaving the Atrium, or
switching camera suspends the detailed materials and meshes; explicit
Lightweight releases them. Low-power mode refuses high detail and
releases both plans; returning to ordinary mode does not silently
re-enable them. No persistence or graphics-device settings are changed.

The visual direction is high-fidelity rather than PS2 styling. These
first bounded material and geometry slices deliberately remain opt-in
because native rendering quality and GPU performance have not yet been measured; do not make an
expensive automatic setting the default without actual graphics evidence.
The lightweight route remains available on lower-resource devices.
See [City atmosphere](../../docs/city/CITY_ATMOSPHERE.md) for precise
source and packaged-resource evidence and remaining art/lighting work.

## Roofline Express

Open **Mall directory → Roofline Express · flight simulation** from either room. Your courier leaves the mall for the print works, hotel and cold store before returning. Follow the white shuttle dot to the amber landing square on the north-up radar. Lift with Space, steer with WASD, release to brake, then hold Shift to descend within 4.2 metres of the destination at less than 2 m/s horizontal speed. Hover support prevents a wrong landing. Press P for assisted flight to the next stop. Steering manually takes over again. Tab pauses, R restarts and Escape returns to the same room and notebook draft.

This optional four-stop game uses temporary fictional freight. It never opens a project, runs an agent or spends credits. The district is a bounded rooftop course. It has no ground traffic, persistent score or planetary travel. The existing Atrium rehearsal includes takeoff, bounds, pause, assisted deliveries, camera return and notebook isolation.

### Central exterior high detail (optional)
In Central first-person view, Tab from Open Archive to **City surfaces**.
The original lightweight profile is still the initial setting. High detail
adds original mapped asphalt, concrete slabs and unseeded building surfaces,
and two real downward shadow-casting street lights below existing diffusers.
It does not alter the seeded façade bands, street markings, collision,
navigation, kiosk identity, camera or local-time/Hotel/mist controls.
The session-only choice suspends outside Central or while a tool/view owns
the visitor. Select Lightweight to release the optional resources. Low-power
mode prevents selection and releases the high-detail profile immediately.
This is a step toward the high-fidelity desktop default; actual native GPU
visual and performance qualification is still required before changing it.

### Curtain Archive high detail (optional)
At the existing Curtain Archive, use the same contextual quality HUD row
(Tab from Open Archive) now labeled **Curtain surfaces**. High detail
uses original periodic micro-weave and brushed-metal maps on the exact
pinned drape and banquette material slots, preserving their wine, teal,
brass and dark trim colors and existing meshes. It enables shadows on the
three existing main waiting-room lamps; no lights or colliders are added.
The two original GLB pin checks are repeated on explicit activation and
resume. Missing assets retain original fallbacks; a refused pin/ownership
check leaves Lightweight with an explanatory retry label. Reflection journal
and finite Dream routes do not inherit the profile. The room toggle itself saves nothing; the shared Graphics Remember action is separate.
This remains explicit pending native GPU rendering and performance proof.

### Shared 3D graphics settings and optional remembered requests
Open **Mall directory → Graphics** by pointer or Tab/Enter. A single
explicit **Request high detail in supported rooms** action now requests
the existing actual Atrium, lower Transit, Central and fixed Curtain
high-detail profiles. While this tool is open none are active; each
existing quality control validates and lazily activates its own actual
resources on entry. Other rooms and procedural Dream remain original.
The status distinguishes requests from active visuals, unavailable routes
or original assets, the existing independent Station Wall detail and the
actual engine-reported current rendering method and driver. Headless mode
explicitly does not prove rendered pixels or GPU performance.

**Clear all high-detail requests** releases the mapped resources and
rounded geometry/light allocations owned by the existing profiles.
Station High detail returns to Original; separately selected inexpensive
Wall detail and the independent Atrium accent lights retain their choices.
Manual per-room controls still override their own request. Low-power mode
prevents new high selection and clears existing high requests/caches,
without silently reactivating them when it ends. Current requests are session-only unless you explicitly
choose Remember as described below. No existing profile migration, hardware
tuning or auto-restart.

The shipping preview still starts with the existing GL Compatibility
configuration. On a supported native desktop, after closing the preview,
an explicit optional diagnostic launch can request Forward+ with Godot's
documented command-line rendering method, for example:
`godot --path editions/godot-3d --rendering-method forward_plus`.
For a native exported executable, use the same argument with the appropriate
platform executable (on macOS the executable inside Contents/MacOS).
If a native launch fails, close it and relaunch with
`--rendering-method gl_compatibility` or the unchanged default.
No renderer or driver is forced at runtime; Godot may choose a supported
fallback. Graphics reports the engine's actual reported method/driver, not
a claim that a capable GPU was detected. See the official
[Godot command-line options](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html)
and [renderer comparison](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html).
Native launch, shadows, image quality and performance must be qualified
before making high quality the default on supported hardware or enabling
renderer-specific effects such as screen-space AO/reflections/GI. The
current goal remains high fidelity, with a separate low-power fallback.


**Remember current requests for next start.** The Graphics tool's separate
Remember button saves only the four visible high-detail requests (Atrium,
Transit, Central, Curtain), not active visuals, renderer selection, GPU
measurements, Wall detail, accent lights, identity or world data. The fixed
device-local `display-v1.json` in the isolated 3D user directory is
`liminal-3d-display/1`, at most 128 bytes, with exactly four booleans.
Nothing is saved on request, room changes, startup or close. To remember a
lightweight startup, clear the high requests and explicitly press Remember.
On a normal new start, the requests are loaded without allocating any high
maps, and each eligible room validates its own original geometry and pins
when visited. Invalid/unavailable records keep the original startup state;
session-only controls remain usable. Low-power or unsupported renderer
startup applies no high requests, disables Remember and preserves saved
choices; returning normal within that session does not silently enable
high. Status reports remembered choices separately from current requests.

The fixed record uses bounded canonical exact bytes, a prior-byte check,
atomic creation of a sibling `display-v1.json.tmp` directory, verified
payload replacement and exact readback. A nonregular/symlink/directory or
changed/malformed target, or conflicting temp location, refuses a save.
Ambiguous temporary data is retained. These engine path/byte checks are
not a same-user race or hardlink sandbox, nor native filesystem validation.
Existing traveler, notebook, City layout, portable appearance, Electron and
Godot 2D profiles are unaffected. Older 3D versions can ignore this
separate presentation-only file without changing existing world schemas.
The normal default for a new unsaved device remains Lightweight pending
native GPU qualification of the intended high-fidelity default.

Use `python editions/godot-3d/smoke-graphics-preferences.py /path/to/godot`
for the actual disposable multi-process preference/hostile-file fixture.
The harness prints and validates Godot's actual profile directory is inside
its temporary sandbox before creating any fixture.

### Prepared Atrium material resolution

The existing Atrium High detail option uses original prepared 512×512
terrazzo albedo/roughness/normal maps, with the same tile scale and
geometry. The actual contextual status reads **High detail · 512**
when active. Missing or invalid fixed pins use the existing original
procedural 256 material instead, explicitly labeled **High · 256 fallback**.
To retry, choose Lightweight then High detail. Other room material
families remain unchanged. Low-power still selects original with no
high-detail maps. Prepare original map assets offline with
`python assets/surface_maps/generate_terrazzo.py <new-output-directory>`;
shipping accepts only the reviewed fixed filenames, exact sizes and
hashes, not arbitrary replacement textures. Both actual source and sealed
Linux resource-pack paths are verified; native rendered visual quality
and GPU/FPS measurements still require hardware qualification. See
[City atmosphere evidence](../../docs/city/CITY_ATMOSPHERE.md).

**Technology Annex rack appearance.** The ordinary first-person visit uses six original beveled, brushed-steel cabinet shells and 36 inset two-sided vent panels, with passive slats and handles. The bodies share three bounded procedural 256×256 PBR maps; the panels use plain physical materials. The original collision footprints, signed CORE route, resource terminal and explicit read-only operations remain unchanged. The racks are decorative, not device telemetry. Low-power, unsupported renderer, another room, modal or foreign camera restores the original simple visuals and releases resources. No new settings, third-party material, live hardware reading, or measured graphical performance is claimed.

**Agent Annex empty cubicle appearance.** Six existing unassigned desk bodies, separate worktops and privacy partitions receive bounded original cabinet/handle and beveled laminate geometry with subdued woven-fabric PBR maps on the partitions. The original collision boxes remain authoritative, including the visually recessed knee space. The visit-only ordinary first-person view releases details on low power, unsupported renderer, other room, modal or foreign camera; no new settings, computers, occupant identities or simulated work. Existing signed F Crew and H manual Work History routes are unchanged. Native graphics and device performance remain unverified.
