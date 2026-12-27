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

## M11 source integrity review

An independently reproduced defect allowed a shape-valid permutation of
two registered kiosk coordinates in the 3D JSON to pass its existing
schema checks (the exact same service set and the same four positions).
This did not grant a new service but could contradict the canonical
cross-edition location mapping. The 3D loader now performs a bounded
raw read (at most 8 KiB, complete/unchanged length, UTF-8 round-trip) and
requires the same SHA-256 digest as the Godot 2D cross-edition reference
before its existing schema checks. A regression swaps two kiosk locations
and requires both direct parse refusal and actual empty registration in a
disposable project with tampered bundled bytes. Exact canonical byte and
digest consistency are checked by the Node registry test.

The two fixed transfer stops only open the existing map. Explicit travel
is allowed to the fixed Central arrival, courtyard, or twelve registered
kiosk approaches and uses the existing obstruction query; no transport
service, train ride, new authority, automatic polling, or persisted
operational state. The optional atmosphere reads local system clock only
and changes only the active known camera's duplicated environment.
Revert on indoor entry, disable, external camera change or scene exit.
No new location, network, weather or profile input enters either system.

The M11 lifecycle probe (see [PERFORMANCE](PERFORMANCE.md)) reuses actual
map/collision gates without beginning an observer request or update check;
bounded asset cache and no route-created profile writes are asserted.
Existing adversarial seed/decoration persistence refusal, observer
scope/lifecycle, viewport and physical route tests remain separate.
Registry v2 added only the exact Memory notebook approach; invalid raw registry bytes leave the east courtyard wall sealed and no annex/direct route available. The desk invokes the existing local traveler notebook only. The annex has no network, AI-memory retrieval, new content storage, plugin, or task execution authority. Registry v3 adds a single fixed Technology observation approach; both side corridors seal if canonical bytes differ. The west kiosk reuses the existing manual read-only CORE report/loopback observer with no automatic request, host scan, telemetry, saved token, provider call, or device authority. Racks are decorative. Registry v4 adds one bounded north office annex which reuses the existing imported crew roster and manual exact-ID observer. All three corridors seal if the registry pin fails. The manual count sign is local to the room, clears on failure/expiry/close, and never exposes identity or token. Unassigned desks provide no file, network, task, employee or profile authority. Registry v5 adds a fourth fixed annex and a local pasted-text-only review panel. Both physical and conventional review routes require the exact bundled registry pin. Bounded literal search and exact hash never execute source text, retrieve a file/website, invoke models, or persist data. Close or Escape clears source/query/results and control undo histories; a hidden host HUD cannot retain tab focus. All four corridors sealed on prior v5 valid-shape coordinate tamper. Registry v6 adds one fixed Enterprise reporting annex linked through a separate Research east bay. Both physical and conventional paste-only report routes require the exact registry pin; invalid bytes remove all five annexes. The strict aggregate schema does not authenticate supplied data or authorize actions. No identity, credentials, profile, file/network access, approval, dispatch, storage or provider integration is exposed; close clears text/results/undo. Existing v1/v2 local cosmetic save layout stays unchanged.

Source review and scripted probes do not certify native app security,
same-user path-race resistance, arbitrary external content imports,
screen-reader compatibility, or final packaged distribution.

Registry v7 adds only the fixed Retail sample aisle. Its Atrium shutter and all entry routes remain closed on any registry pin mismatch. Explicit catalogue verification resolves one of four fixed asset IDs, checks exact byte length and SHA-256 before presenting results (fresh bytes, not renderer cache), with no arbitrary paths, user files, import, network, plugin or storage authority. The existing explicit guarded cosmetic layout save is the only persistent action; it stores the seed and existing data-only decoration.

Registry v8 adds only the fixed Curtain reflection approach. The exact same registry pin gates west-Atrium opening, physical desk, map and conventional shortcut. Only one fixed local personal reflection file (8 KiB valid UTF-8) is read/written. Existing invalid/symbolically linked/directory records, preexisting pending paths, oversized input and stale bytes refuse; write goes to guarded sibling, exact readback and prior state rechecked before rename. Draft retained on refusal. The journal is plain, unencrypted local text, not a credential vault or sensitive storage. Godot’s DirAccess.is_link detects symbolic links but cannot detect hardlink aliases: a same-user hardlink at the fixed path may expose its target’s bytes. The isolated Linux fixture proves atomic rename detaches the synthetic alias and does not modify the original file, not that hardlink reads or same-user races are prevented. Only use a trusted private local profile; no claimed OS sandbox, encryption, AI memory, process or network authority.

Registry v9 adds the single Transit station. Exact pin gates the new east passage at X3/Z97.5 and its physical/conventional routes. Only five fixed local visitor approaches may be selected. Collision checked on explicit boarding and immediately before arrival; modal locks movement during three-second fictional journey, cancel clears pending destination. No filesystem, task, agent, credential, model, or external transport authority. Timed travel is session-local, not durable shared travel.

Retail furniture expansion keeps the exact v9 registry and existing guarded local layout filename. Canonical v3 adds one allowlisted string (room preset), no arbitrary paths, coordinates, assets or code. Only presets whose fixed side-bay footprints do not intersect the current visitor can preview. Existing invalid/symbolically linked or changed-on-disk layouts refuse save. Original v2 remains byte-compatible; explicit Original save leaves seed/decor unchanged. Same-user race/hardlink alias limitations of the existing fixed-file writer still apply; files are local unencrypted cosmetic data, not sensitive storage.

Rollback only restores the captured previously active furniture at the same actual visitor origin observed collision-clear, or passes the ordinary new-placement guard. Unexpected movement into a blocked prior footprint leaves the modal open with an explicit refusal; it never silently hides a partial preview. The conservative new-preset margin remains unchanged. If neither initial actual collision-clear nor the unchanged conservative baseline-furniture clearance test can prove safe restoration (including ordinary contact with active solid furniture), a different preset is disabled before any preview mutation; the room stays unchanged and close/cancel remains usable.


Registry v10 appends the Broadcast studio; the exact pin gates its bounded
physical and conventional routes. Explicit Read accepts only
`http://127.0.0.1:<1..65535>/overlay/<43 base64url characters>`, appends
`/state`, and sends one fixed bodyless HTTP/1.1 GET using direct numeric
IPv4 TCP. No proxies, redirects, DNS names, cookies, authorization headers,
automatic discovery, background polling or persistence. The parser caps
headers at 8192 bytes, body at 256 bytes, rejects duplicate headers,
noncompact/noncanonical JSON, unknown/duplicate providers, compression, known proxy-marked response headers,
non-200 responses and alternate framing; timeout is 3 monotonic seconds.
Only fixed labels from the restricted status projection are shown, not
arbitrary reply text. Input is hidden and replaced to discard undo, transport
buffers are cleared on finish or cancellation, and status display expires.
A same-user process at the selected localhost port can fabricate valid
counts/status; this is not authentication of a provider or organizational
authority. No stream metrics, chat, account tokens, real OBS publishing, or
model actions are handled. The clipboard and process memory are not a secure
credential vault.


The Retail generated aisle expedition does not extend registry authority,
launch tools, inspect files, or create additional persistent records. It
requires the existing exact pinned Retail kiosk. The fixed coordinate
envelope and finite 12-chunk index are non-user-configurable; no arbitrary
seed beyond the existing validated 0–9999 range, user assets or paths enter
the generator. Three chunks resident at once plus two solid frontier caps.
Entry waits for real physics registration, then checks the fixed approach.
Closing the directory while preparing cancels and unloads. Existing checked
Retail/City return refuse actual obstruction, and essential app controls
remain available. Only the explicit existing cosmetic layout save persists
a seed; fictional furniture and aisle exploration have no operational effect.


Fictional Retail supply mode is off on every expedition entry and restart.
It owns only bounded session-local scalar state and collected indices for the
twelve existing logical chunks. Props are non-colliding, at most three
resident overlays, with a static silhouette only in fictional night unless
calm visuals are enabled. No gameplay state controls movement, directory,
tasks, real inventory, permissions, provider or file operations. Explicit
disable and Escape during exploration remove the optional state and visual
effects immediately; returning unloads the scene. Timing pauses during
tools; local monotonic increments cap deliberate or suspended-process gaps.
The only seed comes from the existing guarded city cosmetic layout; no
scenario write path or persistence is introduced.


Broadcast decorative CRT bytes use a distinct fixed path and exact
size/SHA-256 pin before the existing mesh-only decoder; they cannot enter
the four-asset Retail catalogue by ID. The package input directory is
separately exact-allowlisted, checks ordinary files and equality against
the original Blender output, and refuses unexpected, altered or linked
inputs before export. The model adds no script, collider, external texture,
animation, application authority or status; its actual transformed
triangles are inside the existing cabinet/monitor collision union. Invalid
runtime bytes retain original visual and physical boxes.


The decorative Curtain drape uses a separate fixed path with size and
SHA-256 pin checked before a cached mesh can be reused. The source package
allowlist separately validates both its original Blender output and
manifest and refuses unexpected, altered or symbolic-linked inputs. The
mesh-only decoder adds no external resource, behavior, collision or tool
authority. Actual transformed triangles stay inside existing decorative
fold envelopes. Disposable same-process cached-byte tamper and missing
file fixtures verify the original fold fallback and working journal path.


The separate passive banquette mesh uses a fixed size/hash-pinned path
checked before cached reuse. Its original Blender output and manifest
are a new exact package allowlist independent of the three existing
asset folders. No arbitrary path, script, texture, collider or tool
authority is added. Both actual transformed meshes fit their original
solid bench envelope; fallback keeps the old visual and collision
body when bytes are absent or altered, including after a legitimate
cached decode in the disposable tamper fixture.

Retail layout sharing is data-only text using the existing canonical
layout decoder/schema. The read-only export is generated from previously
verified exact saved bytes, never the current preview, and rechecks the
fixed path identity using the existing save guard. No new persistent file
or path, clipboard API, network, app/tool authority or inventory is
introduced. The import field retains raw text and replaces >128-byte input
with an invalid sentinel; the actual preview reads and checks the bound
and compact ASCII syntax again before the canonical decoder. Unknown
fields, paths, invalid IDs, noncanonical JSON and stale/invalid existing
layout refuse before mutating cosmetic state. Existing exact furniture
candidate and rollback checks guard the visitor. The original guarded save
is still explicit and rechecks the exact confirmed share triple and visitor
state, prior bytes and pending-file protections. Cancel or closing restores
the prior session cosmetic values with the existing safe furniture rollback.
No claim is made that the local profile guard is an OS sandbox against
same-user races or that native clipboard selection/copy has been validated.


Retail's catalogue also offers **Review pasted text**, available by physical
Retail interaction or the conventional catalogue command without travel. It
reuses the existing literal evidence reviewer with a separate session-only
view, not a file chooser. The 32 KiB entered text and optional bounded
240-byte literal query produce digest, UTF-8 byte/line counts and at most 24
matching excerpts; these are not a digest of an external file or verified
research. Invalid text/control characters and oversize sources are refused.
Editing clears prior output before a new review; Back/Escape clears source,
query, report, selection and undo storage in the application. It grants no
filesystem, provider, network, indexing or persistence capability. The OS
clipboard is not read programmatically or cleared by this control.

Native file review is intentionally not enabled here: the existing 2D
selected-document helper uses FileAccess after path/extension/link checks,
but this Godot path cannot prove a regular file and atomically open it with
no-follow semantics across supported systems. A FIFO/device or replaced
parent path could invalidate the checks. Manually paste only text you
intend to review. No automatic document discovery, read, import, upload or
storage is implied. The catalogue's fixed bundled asset verification and
separately guarded layout saving remain independent.


The Godot 2D City reference now offers a read-only portable Retail layout
review. Paste exact canonical v1/v2/v3 text (128 UTF-8 bytes max); malformed,
extra, duplicate, reordered, noncanonical or unknown records and altered
registry bytes fail closed. It reports the unsigned snapshot's normalized
seed, courtyard decoration and room preset, and draws the actual six fixed
Retail v1 shelf footprints with the same seed-derived palette and the two
preset furnishing footprints. This is a 2D schematic of the saved-format
record, not the authoritative 3D scene, collision validation, live profile
or verified provenance. Courtyard decoration is reported but not rendered.
No file selection, external request, profile write, import, travel, model,
or save authority is provided. Editing invalidates the previous diagram;
Clear, Back and ordinary page navigation discard review data and undo.
Source parity tests compare actual 3D runtime mesh positions, dimensions
and material colors with the 2D schema for all presets/decoration modes at
four seeds (including both boundaries), plus invalid-record refusal. Native
graphical/accessibility and clipboard behavior are not inferred from the
headless test.


Curtain dream corridor is optional, session-only fictional exploration,
off on boot. The existing personal reflection panel exposes a separate
explicit 0–9999 numeric seed and Enter dream button (no journal save).
Three deterministic arrangements of two waiting rooms occupy a finite
isolated corridor, never an infinite world or agent simulation. The prior
pinned curtain and banquette meshes are purely decorative and retain solid
wall/bench envelopes or primitive fallback. F opens the ordinary directory;
the reflection journal and all essential tools remain available without
travel. Escape while walking and the explicit Return from dream action try
the fixed collision-checked Curtain approach, then Central and Archive
fallbacks; if all are obstructed the session stays loaded and the ordinary
directory remains available. Checked travel elsewhere clears the dream.
Pending preparation cancels if the panel closes or visitor moves. No
fictional activity alters files, tasks, memories, settings or agent state;
no seed, layout, journal or reward is saved through this feature. No audio,
AI execution or actual operational telemetry is implied. Source tests walk
both branches of all three arrangements, check rendered triangle clearance
and actual physics, verify repeated seed geometry, bounded teardown and
existing return/approval boundaries. Native rendering remains unverified.


The existing finite Retail expedition now supports an explicit 12 (default),
24 or 48 aisle length selected in the catalogue. The ordinary directory
shortcut still opens 12; entering never saves either the length or seed.
Every overlapping index retains the same v1 logical ID, design signature,
geometry and seed palette; the selected extent changes only the outer
boundary and displayed total. The 48-aisle endpoint is X1792 m, not an
unbounded/infinite environment. Exactly three adjacent chunks and two
solid caps remain resident, unloaded as the visitor crosses boundaries.
New selection is locked during an active excursion; pending/cancelled
or obstructed arrival resets to default without loading stale geometry.
F exposes the ordinary directory at any aisle, including the last.
Existing checked return (and conventional safe routes) unload the entire
session. The optional fictional supply mode is still off on every visit
and count-aware up to the selected 48, with no workflow/permission/tool
effects or progress prerequisite. Its collected state is discarded on
disable or return, and no new profile record is written. Source tests
physically walk from first to last of both extended lengths and back,
validate actual collisions and transformed visible triangles, compare
overlapping regenerated meshes and far-end fictional behavior, and measure
resident node/resource bounds. Timing is local headless evidence, not
native graphics, FPS or physical hardware validation.


### Portable 3D notebook recovery snapshot

The fixed local 3D notebook now has a separate owner-initiated recovery
view, accessible from the ordinary notebook and the Retail catalogue
(physical or conventional, no travel required). It does not read the note
on open; **Read saved notebook snapshot** explicitly reads the current
saved file, never an unsaved draft. The selectable, unencrypted text
contains the exact note and should not be shared if sensitive. It is not
an AI memory export, encrypted backup or credential vault. No clipboard
API, file dialog, arbitrary path, model or network request is used.

The exact canonical compact JSON schema `liminal-notebook-recovery/1`
contains only `schema`, UTF-8 byte count `bytes`, content `sha256`, and
`textBase64` (canonical standard Base64). The record is at most 11,264 UTF-8
bytes and the decoded note at most 8 KiB, including empty saved notes.
Malformed, duplicate, extra, noncanonical fields, wrong digest, invalid
UTF-8 and C0/C1 controls (except tab/LF), unsupported schemas and oversized
inputs are refused. Authored Unicode format controls are preserved in the
canonical bytes, not silently removed or rendered as active bidi formatting.
The preview displays all Unicode Cf characters and line/paragraph separators
as visible U+ escapes using `\u{XXXX}`; literal backslashes are doubled. The
shown byte count and SHA-256 always refer to original exact bytes, not the
escaped display. If a control-safe preview cannot be generated, restore is
refused. The saved Base64 snapshot remains exact.
Editing/paste review also clears the previous saved export, so the view
never mislabels a previously read snapshot as the current revision.
Preview shows exact decoded plain text and current saved revision digest
(or absence); editing invalidates it. Explicit Restore checks the same
snapshot, no unsaved notebook draft (including one introduced after
preview), exact current existence and bytes, and absent fixed pending
file, including identical-content/no-op restores. It verifies pending bytes, rechecks prior bytes and uses the
existing guarded same-directory rename/readback pattern. The original
ordinary notebook save route is not changed by this slice. Recovery never
overwrites an unsaved draft; manually save or revert it first. A changed,
unreadable or oversized current notebook or existing pending file refuses
rather than overwrites. Closing clears recovery text, selection and undo;
successful restore refreshes the clean notebook editor.

Only the existing fixed `user://archive-preview-v1.txt` and its fixed
pending sibling are accessed. The guard rejects symbolic links and
directory targets it can observe. Godot's portable file interface cannot
atomically prove regular-file/no-follow open, identify hardlinks or exclude
same-user filesystem replacement races; this remains a user-owned local
profile boundary, not an OS sandbox, concurrent multiwriter lock or
forensic backup utility. Do not place device/FIFO or arbitrary linked
files in this profile. Synthetic hardlink test verifies rename detaches the
target name without changing the outside inert fixture bytes; hardlinks are
not identifiable on read. Exact hashes are integrity checks, not source
authenticity. No other profile, permissions, agent or operational records
are changed by recovery.

## Independent release-boundary audit (2026-12-25, locally staged)

Exact audited source: `ab8b2c9cd4b97ac4ee3500d394c2355dd0f7c977`,
tree `9540fc61b43dfa84b1b84ab60a029b5ca0348217`. The independent
correction is `99f9acc65aa92e1a4a249cb5d83237b16f90e3e8`, tree
`af846a8d327963f6d9115055b4e51404fcd70724`. It is a source candidate,
not a release or merge authorization. This is a bounded audit of the
new CORE/civilization interfaces and shipping boundaries, not a full
penetration test of all editions, dependencies, scripts or host services.

### Godot 3D: actual adjacent-resource execution gap found and corrected

Before the change, the 3D configuration did not have the 2D edition's
override-disable flag, empty default audio bus layout path, or export
plugin that seals an empty native extension list into the project pack.
An actual 3D resource PCK exported by the installed official Godot 4.8
editor was started with the same Godot editor binary in runtime mode
(`--main-pack`) in an isolated disposable directory/profile. A harmless
adjacent override changed the project's displayed configuration name.
The repository's existing benign 2D planted-resource fixtures then made
the 3D runtime write two marker files for the override and the audio
layout. A planted extension-list entry also triggered an attempted
dynamic library open; the library did not exist and no native library
was supplied or executed. This is a real source/package boundary
failure, not a hypothetical external application compromise.

The correction disables project-setting override files (including the
related CLI override feature), sets the default audio bus layout path
empty, and enables the same three byte-identical reviewed 2D sealed
export files in the 3D editor. The default Master audio bus remains;
no music, audio content, playback code, procedural ambience, assets or
user operations were changed. Each 3D preset excludes the editor-only
addon resource files as well as its previous smoke-only scripts.
The separate release builder's flat-copy path now explicitly copies
only the three reviewed addon inputs, matches them byte-for-byte
against the 2D source, and rejects linked/changed inputs rather than
silently building an unsealed export. No unrelated addon, generated
UID file, import cache, smoke source or asset set is added to this
builder by the correction.

The new isolated `smoke-package-boundary.py` reuses the existing
synthetic marker test, copies the supplied package into a new scratch
folder without following app links, uses separate user data, checks
ordinary clean startup and then the startup with all five adjacent
fixture files. It is invoked by existing Linux, Windows and macOS 3D
native smoke paths. It never writes beside the supplied original
launcher or to an owner's profile. The previously exported vulnerable
PCK failed this same test before the correction; a corrected direct
PCK and one made from the release builder's copied clean project both
passed. Actual resource ZIP exports for all three preview presets
each contained 70 members, contained no smoke or editor addon members,
had exactly an LF-only `.godot/extension_list.cfg`, and passed ZIP CRC
checks. All 12 packaging/asset unit tests passed, including the new
copy/exclusion and changed/linked-source regressions. Existing Atrium,
Update Center (30 checks) and opt-in room ambience headless PCM
rehearsals passed in separate fresh profiles. No audible speaker-output
claim is made. These were editor-runtime exported-resource tests;
official platform export templates were not locally available. The
new Windows/macOS and native Linux package-launch gate must run on
the exact release head. Source/resource tests are not proof of native
distribution or OS trust. See the official
[ProjectSettings override documentation](https://docs.godotengine.org/en/stable/classes/class_projectsettings.html#class-projectsettings-property-application-config-disable-project-settings-override).

The earlier focused 3D distribution candidate
`f41d3e1bf8c05a0eca895eea6c3df437b15b8d89` has the same vulnerable
configuration and flat-copy builder. It must receive the equivalent
minimal correction before a fresh native CI gate and release. Do not
assume a passed unrelated preview job fixes this boundary.

### Other edition/package observations

- Exact audited **2D** source has project override disabled, an empty
  default audio layout path and the existing sealed export addon. An
  actual Linux resource ZIP contained 488 members: the new
  city-directory smoke was excluded and the extension list was exactly
  LF-only. The diagnostic-only contrast fixture from a separate
  candidate was not in this source. There remain 290 historical
  `tests/` members including 120 compiled scripts, and four compiled
  or remap members of the historical editor-only addon. This review
  does not establish that every historical packaged rehearsal is
  appropriate or reachable safely. The owner must decide what historical
  smoke functionality to retain, and a narrowly scoped editor-only
  addon exclusion can be separately verified without changing the
  existing smoke contracts. No 2D export settings were changed here.
- An offline, ignore-scripts clean npm install on the audited source
  installed 30 lockfile packages. Release version consistency (0.48.1),
  allowed-lockfile license and exact notice checks passed with no
  problems; only approved pinned `ws` 8.23.4 is an npm runtime
  dependency. 39 focused source tests (release-audit parser,
  release/check/packaging, pinned runtime and actual CORE project replay)
  passed. The online vulnerability audit was not run during this
  offline review; an earlier zero-vulnerability result is not a current
  dependency scan.
- A fresh **Electron Linux x64 portable folder** made with the previously
  verified official Electron 45.6.1 archive (SHA-256 checked again)
  passed the actual manifest verifier. It has 327 manifest members, all
  230 packaged `src/` files byte-for-byte identical to the audited
  Git blobs; no test tree, rehearsal script or other npm runtime module.
  App, Electron, Chromium, ws and third-party notices are all present.
  All 14 selected new CORE/civilization transport/session modules import
  successfully in the actual bundled Electron Run-As-Node runtime
  (Node 24.23.0) with network/listen/fetch and child-process functions
  replaced by throwing guards in the test. No such action occurred on
  import. This does not exercise GUI startup or a real provider.
  The earlier independently rebuilt archives at
  `25f579c0bd9e7a252367023e5a7457a65b6198a7` each have SHA-256
  `058d014214f203ae99624d43863e9e3b91a0f22ba83bde5d4a969733f02039db`;
  they were re-hashed during this audit but are not the current source
  archive or proof of its repeat packaging.
- The actual Godot asset validation tests verified the fixed original
  Blender kit (4 City assets and the standalone CRT, drape, banquette
  and fascia), asset manifests, bytes, geometry constraints and explicit
  preset allowlists. The original manifests declare MIT and the
  distribution notice checks verify the pinned Godot engine license and
  copyright bytes. No outside asset fetching was performed.

### Source-boundary observations and unresolved gates

The Electron renderer uses a self-only resource policy, no direct
network connection permission, sandbox/context isolation, disabled Node
integration, denied external window/navigation, main-frame sender check
and world-scoped API gate. New local Home Assistant, Docker and
resource MCP routes separately require native review and explicit current
dispatch; the private Twitch delivery, semantic embeddings and cloud
advisory routes remain opt-in with their existing scope/approval
controllers. The replay feature reads only an explicit current project's
actual historical state receipts in bounded pages, rejects stale/foreign
scope and canonical malformed data, and projects IDs/timestamps/states
without raw payloads or executing tasks. No new default execution,
external scan, credential lookup on import, publication or account
connection was found in the reviewed paths. Existing explicitly
authorized local tools are not an OS sandbox; a trusted local host and
authorized settings are still required.

There is no proof of every possible renderer/IPC interleaving, native
GUI/installer, live provider/daemon, physical Pi, signing/notarization or
physical-device upgrade/rollback. Review of historical 2D packaged
test/editor resources remains open. The exact changed source needs
independent review and fresh applicable native/export/reproducibility
gates. Do not mark stable, publish or treat previous archive tests as
current native proof solely from this audit.

#### Memory Annex physical recovery cabinet

The original render-only local notebook recovery cabinet opens the same
existing recovery panel via plain **V**, only while close to and facing
the exact visible owned fixed-transform cabinet in the Memory Annex.
The signed Notebook F route and conventional/Retail entry remain intact.
Opening only clears prior recovery contents; it does not read, preview,
restore or modify the saved file. Existing explicit Read/Preview/Restore,
unsaved draft and current revision/pending-file guards remain unchanged.
Physical Back/Escape clears source/result/undo and returns to HUD; hidden
or retained callbacks cannot affect another panel. No new I/O path, new
permission, network, shared AI memory or automatic backup. The portable
local file boundaries above remain applicable.

Exact f7aa2b65d3761327a5fc11abef163d1155e94e04,
tree9523156a1204cfc95e432c61f6614daf5cc44f46 preserved
cb18e2aa8ef3c4583e31405e14f6a93722614176. Author actual source recovery
13 stages and prior City route/atmosphere/device/history regressions pass.
Two clean independently archived author runtime PCKs identical
1,696,256 bytes SHA-256
c84517f31515c0b327f0ee8eb25938f8bf020ff9db5ab065562126000230d27a,
both mounted explicit disposable recovery/reopen, no smoke scripts and
five adjacent hostile fixtures ignored. Separate independent mounted
same-size PCK SHA-256
28eca3f6e446602ba9e9ee2cb22fa55b0b385d9d563cf94501eda2343de08c7e,
actual stored UTF-8 recovery and restart, unsafe symlink refusal with
inert outside target untouched. Original signed notebook F, actual walk
to cabinet, wall ray original collider x39.8, hidden/moved/foreign/
substituted/invalid registry and retained callbacks refused. Actual
84 triangles, headless ten sessions 2,112→2,112 nodes and 43→43
resources. Different export procedures have different checksums.
Not a native device/graphical/accessibility/FPS or OS sandbox claim.
