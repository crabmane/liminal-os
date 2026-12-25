# City preview release handoff (M12)

**Not a stable release.** Review target: staged candidate
`db301f117ef58b1b9ef5c32ac5a006b0c2d3b04c`, exact source tree
`2aa9f4371a1a271eba0fd4d94ef2d29861074951`. The isolated local review
checkout has the identical tree (local commit `5c2c8697169e250653302d5a2976acbb6d061da4`).
Evidence is historical once source changes.

## Independent exact-tree source check

The independent Linux x64 checkout ran Godot 4.8 source rehearsals:
`city_directory_smoke.py` (2D actual UI + tampered registry refusal),
`smoke-city.py` (actual route/persistence), `smoke-city-navigation.py`,
`smoke-city-overview.py`, and `smoke-city-atmosphere.py`; all returned
their success markers. `node --test test/city-layout.test.js` passed 1/1;
`python -m unittest discover -s editions/godot-3d -p 'test_*.py'` passed
9/9 (package verifier fixtures, not genuine native binaries). Four pinned
GLB mesh checks also printed their valid geometry bounds. No user profile,
published archive or device was used. This is independent exact-tree source
evidence only, not a full Node suite, rendered GUI or installer test.

## What remains to ship

- [ ] Synchronize with current main and independently review the **final** diff.
  The current staged tree is not the new main containing the opening/orientation
  experience and its proposed acceptance fix. Preserve both existing features
  and separate edition profiles when reconciling.
- [ ] Exact-head Electron and Godot CI all green, including the full dependency
  audit (dev included), source regressions, packaged smoke/upgrade journeys and
  3D distribution jobs. Cancelled/timeouts are not passes.
- [ ] Build, verify and independently repeat all claimed archives using the
  pinned editor/templates and repository packaging scripts. Current 3D
  targets are Linux x64, Windows x64 and macOS universal; there is no 3D
  Pi or Linux ARM64 binary contract. 2D Linux ARM64 is not physical Pi proof.
  Archive integrity/architecture and two headless starts do not prove
  graphical interaction. See [distribution contract](../../editions/godot-3d/DISTRIBUTION.md).
- [ ] On each actual claimed OS/architecture, verify installed trust and
  run the manual city checklist below; record failure as failure. macOS
  ad-hoc seal integrity is not Developer ID or notarization. Windows
  unsigned ZIPs are not a publisher signature. Never bypass OS protection.
- [ ] Independent security review of final shipped contents: registry pins,
  asset byte pins, scope/refusal semantics, no secret in diff/archive,
  no diagnostic test scripts in final asset, and no unreviewed plugin
  capabilities. Same-user filesystem races, arbitrary asset imports and
  future multiplayer remain outside the current contract.
- [ ] Document previous-version upgrade and rollback on real devices,
  actual performance, legible screenshots from the real executable and
  accessibility observations. No extrapolation from headless measurements.
- [ ] Exact release commit/version, reviewed archive names, SHA-256 and byte
  counts, release notes and retained previous binaries/backups. Follow
  [the release checklist](../RELEASE_CHECKLIST.md) and owner-approved merge
  and publication rules. Do not publish an Actions preview as a stable release.

## Beginner device checklist (not yet executed)

Use a separate disposable OS account/VM, offline unless explicitly testing
an already-authorized local observer. Never use the only copy of your own
profile. These are portable archives, not installers.

1. Obtain the exact reviewed archive and independent SHA-256 from the
   same candidate. Record commit, filename and size. On Windows use
   PowerShell `Get-FileHash -Algorithm SHA256 -LiteralPath '<archive>'`;
   Linux use `sha256sum -- '<archive>'`; macOS use
   `shasum -a 256 '<archive>'`. Stop on mismatch. Extract in a new empty
   folder; use the operating system's normal security checks. Record OS,
   CPU architecture, GPU/driver, resolution, security prompt and any refusal.
2. Start the 3D executable, not the editor or a .pck resource archive. Open
   Mall directory → Visit City Central. Walk WASD, turn Q/E, use F near
   a kiosk. Check visible floor/collision, plaza boundaries and all four
   signed local tools. Save one synthetic notebook note and verify it
   stays with that edition. The Update Center must not request metadata
   until explicitly asked; do not initiate a paid model request.
3. Tab/Enter into City navigation map. Compare actual X/Z/facing and
   map marker visually; select each fixed approach. Use F at the two
   signed fixed-transfer stops to open the destination choice, then
   explicitly travel between Central and courtyard. Walk the passage
   both ways and verify solid perimeter/structures prevent escape.
   The courtyard itself is exploration-only, not an operational district or train ride. Walk its east passage into Memory annex, verify roofed indoor light, solid shelters/shelves and original notebook access; return physically. Verify direct directory and map annex shortcuts and same note read after restart, with no AI memory or shared profile implied. Walk west into the Technology CORE annex: confirm real kiosk panel opens without a request, rack collision, return/directory/map paths, explicit local observer read only, close clears token and report, no inferred device telemetry. Walk the north bay at X=-4 through the Agent annex, inspect solid unassigned desks and physical F; check manual imported crew permissions, exact selected-ID read, local-only sign, expiry/reset and compact focus. No live occupancy or employment actions implied. Walk separate north-east X=+6 Research bay, open F and conventional desk without travel, paste plain fixture, check exact digest/literal lines and compact controls, no auto source fetch/network, close/Escape clears all text and undo. Walk the Research east bay into Enterprise: verify actual collision and both physical F / conventional operation-report review, manually paste two separately authorized fixture result texts, correct aggregate counts and hash per input, no live/authenticated claim or authority; compact focus and close/Escape scrub.
   Occupied-target refusal is already source-tested with inserted obstacles;
   do not modify the native executable just to recreate that test.
4. In Central choose City overview; verify actual displayed boundaries,
   no walking or F interaction while enabled, and Escape restores first
   person and keyboard focus. Try both a large display and a 960 × 600 window.
   Enable the optional local-clock atmosphere outdoors; return indoors
   and confirm original indoor appearance. Disable and confirm return.
5. Open City district directory and layout. Preview seed 231 and each
   decoration preset; compare visuals and ensure no operational kiosk or
   collider moved. Close without saving, quit/reopen and check saved values
   did not change. Then explicitly choose Save current preview locally,
   quit and reopen and verify the saved seed/preset and unchanged note.
6. Crew gallery: imported portraits are not presence. If testing a
   disposable authorized counts-only census, choose its local file and
   separately confirm reading; inspect the unsigned historical label and
   close. If a disposable real local observer is already authorized, test an
   explicit scoped read, wrong-token refusal and 60-second expiry. Never
   put observer tokens or personal profiles in screenshots/logs. A test
   with no observer should show neutral status; do not fabricate a response.
7. Start the **separate** Godot 2D app in its own disposable profile.
   F6 → Infinite City · cross-edition directory opens the read-only
   registry; verify 3D-only features and planned districts are labelled,
   the existing Archive/Crew/Update tools open, F6 returns, and neither
   profile changes as a consequence of visiting the reference.
8. For device performance, measure a sustained walk and overview on that
   real device, record elapsed duration, frame-time distribution, memory
   and CPU/GPU tool used, display resolution and renderer. Note flicker,
   clipping, readable labels, keyboard-only focus, reduced-motion needs
   and controller/screen-reader limitations. If collecting screenshots,
   show the actual candidate, no private files or secrets, and record the
   exact commit. Do not turn a headless RSS result into a 60/30 FPS claim.

## Backup, previous-version upgrade and rollback

Close **all** app windows/workers first. The Godot 3D custom user directory
is `liminal-os-3d-preview` (Godot 2D instead uses its own
`LIMINAL OS Godot` profile). Locate it using the OS user-data location:
Linux `$XDG_DATA_HOME/liminal-os-3d-preview` (default
`~/.local/share/liminal-os-3d-preview`), Windows
`%APPDATA%\liminal-os-3d-preview`, macOS
`~/Library/Application Support/liminal-os-3d-preview`. Confirm the path
actually exists before copying it; a launcher or isolated environment can
choose a different root. Copy the entire directory to a private location
outside the new profile, keeping the original untouched. The file
`city-layout-v1.json` is the fixed layout filename even when its content
is version 2; other possible files include `archive-preview-v1.txt`
and `traveler-v1.json`. Never share backups publicly.

Use an actual previous seed-only source/build and a **copy** of its
disposable profile. Record hashes first. Start the candidate: v1 seed is
read as Original decoration, opening/previewing remains read-only. Check
the old note and an identity card if present; save a chosen preset once
with the real Save control. The layout now contains canonical version 2
(seed + fixed decoration), and must reopen unchanged. Preserve the
pre-upgrade copy. A v1-only build rejects v2 unchanged; there is no
automatic downgrade. Roll back by closing all processes and opening
the retained older binary against a fresh copy of the original compatible
backup, not the upgraded profile; do not delete the only backup or
reconstruct a purported old record by manually changing its version.
If a pending file, link or stale layout is refused, stop and investigate,
not overwrite the record. These migration refusal paths are verified in
source only; native rollback is still a device acceptance gate.

## Exact staged package evidence

At `db301f117ef58b1b9ef5c32ac5a006b0c2d3b04c`, two clean local exports
for each of seven actual Godot target archives matched byte-for-byte.
[2D archive evidence](M12_GODOT2D_PACKAGE_EVIDENCE.md) and
[3D distribution evidence](../../editions/godot-3d/DISTRIBUTION.md) record
checksums, notices and architecture. Both actual Linux x64 executables
started/restarted headlessly from disposable unrelated directories; 2D
startup/recovery and 3D registry marker were verified, and the 2D embedded
resource directory rehearsal passed. No native Windows/macOS/Linux ARM64
execution, GUI, device installation, signing, or final merged-head proof.
These remain partial, not a stable release.

Retail v7 hands-on check: walk from Atrium through the east shutter; verify the signed desk and all four built-in asset hashes; preview a seed and explicitly save, return/reopen, verify the same shelf palette and previous Central tool routes. Inspect native graphics, compact layouts and keyboard accessibility; do not infer real inventory or marketplace support.

Curtain v8 hands-on check: walk west from Atrium, inspect original low-poly theatre, write a personal note and save explicitly, restart and reopen. Check compact layouts, keyboard, map/direct return, and confirm the Archive notebook and operational records remain unchanged. No cross-edition memory, live AI, or narrative-world completion claim.

Transit v9 hands-on check: walk to the station from Central passage, choose each fixed local destination, watch the actual three-second wait and arrival, cancel on a later ride, verify unchanged visitor, old map routes and native keyboard/graphics. No real train service or saved journey claim.

Retail room hands-on check: at the physical desk and from the conventional shortcut, preview Display counters and Quiet seating, inspect actual furniture/clear aisle, cancel with button and Close/Escape, save and restart, then explicitly save Original (preserved v2 format). Check collision refusal near candidate furniture, contrast and native graphics. This is not an inventory or procedural survival release.

### Retail room customization scoped source/PCK evidence (2026-12-25)

The independently approved exact author commit
`f288af2538c6725239751e965602705fd3df85ae` (tree
`15f78c32e28ad5e46714b425ceae009d0597a531`) adds two original
fixed collision-enabled side-bay furnishing choices with existing
Original default. The existing v9 logical registry and original asset
identities remain byte-identical. The old local v1/v2 migration stays
supported; nondefault room layout uses canonical v3, restoring Original
writes v2. Preview/save/cancel remain explicit and stale/invalid
persisted layouts fail closed. No operational files or permissions change.

Independent testing reproduced two real ordinary walking rollback
regressions in preceding candidates, not hypothetical teleports.
The final source preserves a physical F approach touching the fixed
catalogue kiosk, both empty and active preset; independently verified
actual collision-clear counter edge Cancel/Escape restores known
baseline, contact against existing counters refuses a changed preview
before mutation, moving clear then permits it, and abnormal moved
visitor leaves the modal visibly open until safe restore. Four hostile
v3 records were rejected without byte changes. The whole legacy actual
route/persistence `smoke-city.py` passed. Previous false-positive
readiness refusal at unrelated fixed kiosk is corrected with a
baseline-specific conservative dry-run proof; new-placement clearance
was not weakened.

Two clean Godot 4.8 export-pack runs of that exact source produced
byte-identical 538,704-byte Linux x64 data packs, SHA-256
`0bbe503c7e5f22bec960e5f8762eeb5cfaa1c3f9fd03d271ea7090dd8d228f06`.
Actual mounted runtime verified immutable v9 registry, runtime-only
resources, operations/research panels, prior timed Transit and real
imported mesh probes, then four successive Retail stages validating
exact v3→reopen→v2→reopen disk records, ordinary physical boundary
rollback exact baseline bytes, and three hostile layout records
untouched. This is real headless mounted script/PCK evidence,
not a native graphical installation, FPS claim, full chunk streaming,
survival, or verified shared file storage.

### Original Broadcast studio, v10 bounded registry and local status reader

Exact independently approved author commit
`d14e520f733dfaa900708b0fe6fd123b63adf8a4` (tree
`0205d989028accca2b723f83e08faf1d90169cd3`) appends the
original Entertainment Broadcast studio and connected solid roofed
passage from Transit; all twelve previous building rows remain
unchanged, only Entertainment changes from planned to playable-source.
All three canonical v10 registry copies SHA-256
`03a1321ffc397fbdc268d8ecfa24139116756efae6355f61041135eb004d6957`.
Exact actual tampered coordinate in otherwise valid-shape registry
refuses annex and prior route/map entry. Godot2D reference/tamper
keyboard and Node canonical validation passed. Actual transformed
imported GLB visible mesh paths/previous navigation and physical F
approach, direct collision-checked visit and no-travel conventional
terminal tested. Compact both 600×960 and 960×600 all 27 directory
and 16 map actions bounds passed with preserved focus order.

The terminal takes an explicitly operator-provided exact numeric
IPv4 loopback OBS source capability, sends one fixed bodyless
HTTP GET to its state path via direct StreamPeerTCP (no hostname
lookup, proxy, redirect, retry, external address or automatic
discovery). Capability/transport buffers clear after explicit read
or Escape/close; never persist. Strict response framing and no
proxy-marking headers, bounded 8192-byte header/256-byte body
and 3-second monotonic deadline (independent stalled actual local
request 3010ms), exact fixed three-provider status enum schema,
expiry, malformed/duplicate/redirect/proxy/oversize refusal.
No operational action or real stream data/metrics inferred. Local
capability status display is not authenticated proof of a real
provider or stream; another hostile local process can spoof it.
Independent actual reviewed standalone overlay source
`2470bb86d50af5df6d9aac0c26e60b5a949c1855` served an
authorized synthetic selected-scope snapshot, actual Godot direct
reader correctly showed the three local statuses and listener then
confirmed closed. No real account or OBS application accessed.

Root independently exported two clean headless Godot4.8 Linux x64
data packs of exact final source: byte-identical 550012 bytes,
SHA-256 `c54b2b1080106930ac1c069311a40afdd5556ca4f726a5cd4942f6c74bfe2402`.
Mounted from unrelated cwd, actual exact v10 registry/runtime-only
assets; Operations/Research, prior Transit actual imported geometry,
all Retail four persistence stages, rollback and hostile records,
then real mounted Broadcast physical/conventional local TCP parser,
cancellation/timeout/profile-no-write all passed. No exported test
smoke source included. Independent source/agent mounted tests passed
separately. This is not actual graphical rendering, native OS install,
live OBS/CEF browser, public ingress, a live chat wall or streamed
infinite city. Those release and feature gates remain open.

### Seeded, bounded Retail expedition (functional streamed source)

Independently approved exact author
`0188cb5a1da02ffd40f65781fa9ae05504d560ea` (tree
`5c526c72941b8dbe7c29f07b2ca51c0c6a448cd4`) adds a separate
bounded 12-chunk procedural walkable warehouse aisle with a fixed
three-chunk resident window, original seeded side shelves/showrooms,
center passage and moving collision frontier caps. Existing v10
registry, all 13 kiosk routes, mapped tools, cosmetic seed saves and
furniture customization remain. Owner explicit physical Retail
catalogue entry or conventional direct entry, checked always-available
return to existing Retail/Central, refusal for blocked entry/return,
unsaved furniture rollback before leaving, no operational file/
storage/permissions or arbitrary world edit. The seed uses the existing
explicit layout save only, no new persistence.

Independent actual 12-chunk full traverse (4100 movement ticks east
to x1215.52, 4100 west to x1024.48, actual side collision
z3.519845) kept three residents and returned physically to existing
Retail, unloaded all expedition nodes. Actual source three-stage
driver saved exact old v2 seed731, reopened actual initial mesh
SHA `731365040040651854f3d9a3bf7264500f54be6e0c99b68eac4f113aa2874b1f`,
72 window transitions/three lifecycle cycles, peak214 descendants/
85 meshes/32 collisions; engine nodes 1820→1820, resources 22→22,
2653ms measured local headless lifecycle (not rendered FPS).
Prior exact routes/imported triangles, legacy furniture rollback,
Node registry/actual 2D refusal passed. Author exact separate mounted
pack and legacy furniture stages passed.

Root independently built two clean headless Godot4.8 Linux x64
data packs of exact final source, byte-identical **557392 bytes**,
SHA-256 `d8a1a6ade7905db374beb9ece05824caab57f05f1c107dbfaf2e389db22e505c`.
Mounted from unrelated cwd, actual v10 immutable registry/runtime-only,
previous Operations/Research/Transit/imported mesh and four Retail
furniture persistence stages/rollback/hostile variants, actual
Broadcast local TCP/no profile, then three actual expedition scenarios
(walk and exact seed save, reopen same mesh hash, 72-window lifecycle)
passed with saved profile unchanged after initial explicit save.
This is bounded real chunk loading, not unbounded infinite geometry,
native graphical profiling, physical hardware or survival gameplay.

### Optional fictional Retail supply scenario

Independently approved exact author
`5e894ed44a335311893cb7d2a2a7c71e13ff08fe` (tree
`84d094721b9103884527b98e5a8f27733517e8bb`) adds a deliberately
small opt-in *fictional* supply/rest activity within the existing
streamed Retail expedition. It defaults off on every visit/restart,
explicit owner enable only, deterministic one supply marker per
seeded chunk, local elapsed 24s day/16s night, energy/supply and
rest alcoves, original stationary noncolliding stocker silhouettes
during fictional night, optional calm visuals and immediate Escape/
disable/reset. No actual employee activity, computing resources,
file/data/agent state, permissions, real operation or productivity
access depends on the scenario. Energy never blocks movement or
tools. Existing directory/checked return and critical controls
remain available. Objects restricted to resident chunks; no live
AI, external assets, network or new persistence.

Independent exact full gameplay/restart source driver passed actual
night/drain/rest, keyboard consent, calm/duplicate/paused timer,
Escape/no profile, deterministic marker signature
`afa6feecd45aca8a22a38f0d8507dfdf26f74619a04fe00299e66ce86156db73`.
Independent full physical walk collected all twelve distinct
markers via actual side bays and explicit Enter, resident3 through
stream, clear and checked return unloaded all. Repeated 100 story
enable/phase/calm/disable cycles left exact baseline190 descendants
and zero story groups; prior 72 windows expedition maintained
same mesh hash, nodes1828→1828/resources23→23 (fixed HUD overhead
versus prior), no lifecycle leak. Existing saved seed731 used
correctly without byte changes; old v10 and imported mesh/collision
and prior legacy routes passed. Not rendered FPS or unrestricted
full survival/base-defense narrative.

Root two clean actual headless Godot4.8 Linux x64 data packs were
byte-identical **565596 bytes**, SHA-256
`8e29c34e8260605fe30bbc53507c416924ad748cf1dab6a9c2b7ba8a81a64ef3`.
Mounted from unrelated directory: exact v10 resources, previous
Operations/Research/Transit/imported asset and all Retail furniture
and Broadcast local TCP/rollback/hostile, three streamed expedition
stages same mesh hash and 72-window lifecycle, then actual mounted
scenario gameplay and separate process restart same marker signature
with no persisted profile. Smoke files excluded. This is source
and mounted-data-runner evidence only; no native graphical build,
live streaming or public release.

### Original Blender Broadcast studio console

Exact independently approved author
`93c47073e9483ef22f3f821e8929d53d48aab522` (tree
`066480637c325e583051e406bb7a7aaae9598cbe`) adds original
[Broadcast CRT asset library](../../assets/broadcast/README.md).
Actual Blender4.3.2 independent clean builds/reimport produced
byte-identical 40,088-byte GLB with 624 triangles,
SHA-256 `0ded405a51a3d7f847d29583511fe6fd722a9d4601dc8be7e3fd4d9af8aa239c`.
No brand, external texture or URI, scripts, light nodes, video/audio,
emission or fake stream state. Editable Blender script and actual
CPU render (asset preview, not a Godot screenshot) included under
existing MIT license. Actual source image visually inspected:
muted olive/off-white beveled CRT, dark faceted inactive glass,
tactile panel/vent cabinet. Existing functional terminal remains.

The strict separate runtime pin preserves all four original Retail
entries/bytes/manifest and v10 logical registry. Independent actual
Godot three placed meshes, each 624 transformed triangles inside
the original collider union, old route and actual physical Broadcast
status/manual reader passed, same-size tamper falls back to original
solid boxes even after a previous cached model (restored exact bytes
revalidate). Strict package integrity 7/7 and old original four
asset tests passed. Author two independently clean copied runtime
PCKs byte-identical SHA
`a210f5e0a715a091941ced34f07b6ce148ad309d3be73789a2c278562357fb44`;
actual mounted imported CRT geometry/collider/fallback/status
and full physical Broadcast TCP source rehearsal passed. Runtime-only
package includes pinned asset/manifest, no source smoke scripts.
No rendered native Godot screenshot, device FPS, actual OBS
capture or streaming account telemetry claim.

### Original Blender Curtain theatre drape modules

Exact independently approved author
`643f9aa43581143e19e907bc92e36485fc1e47ee` (tree
`4405eee1aea6e0ce1e4d76f5231a24a73baf0f9c`) adds an original
[low-poly Curtain asset](../../assets/curtain/README.md). Two independent
clean Blender4.3.2 exports/reimports reproduce a 24,188-byte GLB,
268 triangles, SHA-256
`80c332eb43016960f93ab4436ca40c33b640fb5f23b359b2433ec7319e887d37`.
Binary validator 526 normalized UV pairs, real Blender reimport
268 triangles/804 corner UVs; original maroon pleats with muted
teal trim/brass mounting, no copied set, logo, external texture,
script, collision, emission or licensed show material. Actual CPU
preview visually inspected, not native Godot screenshot.

All 40 original render-only fold positions now share one validated
mesh resource. Independent actual transformed geometry (10,720 tris)
inside former decorative envelope, original wall/bench/kiosk
collision and route, actual F journal/same-profile save/reopen and
prior CRT/old four assets/v10 registry remain unchanged.
Same-process valid cached decode then same-size tamper and missing
file fail closed to all 40 original folds; exact pin revalidation.
Strict package8/8, existing route and Godot2D reference/canonical
registry unaffected. Author independently exported two clean
allowlisted runtime-only PCKs byte-identical SHA-256
`582b4bee9884068c80b51a4ea8bf8bd009b3b3ac4a1653fef847ed90dcf60214`.
Mounted actual 40 shared mesh/UV/terminal and original physical
Curtain journal save, reopen and stale edit refusal all passed;
no smoke source embedded. No new permissions or live/model/graphical
performance claim, no protected art/music redistribution.

### Original waiting-room banquette

Independently reviewed `61d49b80a3c0d38cb41c4714873a1e00ff64401e`
(tree `5b6d973f61f8daf151b4be1c6c5745522a99e778`) introduces one original
[Blender vintage banquette](../../assets/seating/README.md): 568 actual
triangles, 1,032 normalized UV pairs, 42,124-byte GLB SHA-256
`82cf2febf13a7c72482d92e106eb9c5bb1f00a7bb472bf75a5959a3762415dcf`.
Two independent fresh Blender4.3.2 exports matched committed bytes;
Blender reimport 568 triangles and 1,704 corner UV loops. Original five
subdued teal seats, wine end panels and brass trim. CPU preview inspected;
not a native gameplay screenshot.

Independent actual Godot normal/cached same-length tamper/missing asset
checks passed, both placed meshes share one validated resource and every
transformed triangle stays inside existing 5×0.9×1 collider. Previous
physical route, journal terminal, prior assets and registry remain intact.
Package9/9 and registry1/1 independent; root integrated package9/9.
Author two independent allowlisted mounted runtime PCK bytes match SHA-256
`aba066289c7a9ada3734cfb5f7f63dec8fa486b8b186ac35b216e877462e16b7`;
actual mounted seating, F journal, saved reflection, return/reopen and
stale external edit refusal passed. Native graphical/device validation
and complete platform release still open.

### Actual guarded Retail cosmetic layout sharing

Independently approved source `9dae693aa5e41463388466228da90e28aa864645`
(tree `5d80904dbc226a0756273d6713248351091a15e0`) adds owner-selectable
saved-only canonical v3 layout text and strict pasted preview of the
existing versioned seed/decor/furniture fields, not a file manager.
No arbitrary path, network or new profile store; no write on import or
preview. Existing Save requires exact guarded candidate and unchanged
prior bytes, collision and visitor checks; cancel/close restore prior
session seed/decor/furniture. Invalid/oversized/pending/stale edits and
unsafe colliding previews refuse; v1/v2 normalize in review and use
existing writer. Clipboard copying on native hardware not claimed.

Independent actual Godot five-process share suite and ordinary expedition
3/3, scenario2/2; Node registry1/1. Root integrated actual five share
stages `GODOT_3D_RETAIL_SHARE_RESTART_AND_REFUSAL_OK` with Godot4.8.
Author actual allowlisted mounted runtime PCK SHA-256
`490ec061c714580283e2f8ae021b5dba937534a9d75a9bf403a61aa4554554bd`
passed all five stages, including v1/v2/v3, fresh/reopen, stale invalid
existing file refusal and expected disk bytes, prior 13 navigation and
legacy furniture stages. Explicit selectable text tested; no native
clipboard device, unrestricted user-file access or full city customization
claim. The shared physical Retail room layout is a bounded data-only slice.

### Retail owner-pasted document review

Independently approved `63cecdd6ca5ebf75a60473865ef2b90e749757dc`
(tree `ecb162d5b495a066fbebc5d4a604916ea8c86ef8`) reuses the existing
literal Research review component in the physical Retail showroom and
conventional no-travel catalogue. Explicit pasted text only: exact UTF-8
hash/bytes/line matches, bounded 32KiB input and literal search. Path-like
text stays data, never a file lookup. Back/Escape clears text, query,
results and undo; no profile writes, model, network, clipboard read or
persistent document claim. Native selected path reading is deferred because
portable regular-file and no-follow protections were not established.

Independent Godot4.8 actual source six Retail profile processes plus
original Research regression; root combined six share stages passed.
Author two clean allowlisted runtime-only PCKs byte-identical, 679,720
bytes each SHA-256
`7f6e142515d82b2c9e5bad574951c846a5f2561166a1fccda72d50789dbe698f`.
Actual mounted external smoke six Retail stages plus original Research,
exact saved bytes/no document writes; runtime PCK contains no test sources.
No native GUI, installer, clipboard or arbitrary file access validation.

### Godot 2D read-only portable Retail layout review

Exact independent author `f5f1d87779ae98720617c1bc9bd5d47accfdf6e5`
(tree `da3efd5b5e958429c24621a213e8a7d719fe1479`) adds a real City directory
accessible read-only 2D review of the existing bounded pasted 3D canonical
v1/v2/v3 layout record. Six accurate shelf bay footprints/colors and
selected furniture arrangement from actual 3D geometry; courtyard decor
reported, not drawn. Explicit unsigned source diagram, no collision,
travel, file access, live shared authority or active profile writes.
Input/change/F6/back clears text/undo/results; registry tamper refuses.

Independent actual Godot4.8 directory and refusal plus cross-edition
source oracle **79 cases**, 68 valid exact 3D runtime node geometry and
material colors matched to 2D and 11 malformed refused. Actual compact
landscape/portrait and keyboard route, no profile bytes modified.
Root integrated both branch variants ran actual directory/refusal and
79 parity cases successfully. Not graphical output, cross-edition
writable synchronization, Pi hardware or native packaged validation.

Mounted Godot2D follow-up for exact authored `f5f1d87779ae98720617c1bc9bd5d47accfdf6e5`:
Two clean exports under the existing Linux x64 preset and Godot4.8 were
byte-identical **2,957,536 bytes** SHA-256
`2296732be3eeeea9cae7713ad8e0728718c2dd81ed2b337945e3eb06b23d0a8a`.
Both mounted from an empty directory and actual external City smoke
passed; independently altered disposable registry pack of same size SHA
`67bde9a58ce61df913ff8bec3aeed8feb7530deacc8cd8085aeefb412d7d78c7`
refused shortcuts. Mounted probe confirmed actual station/review/registry
resources and the new City directory test excluded in all forms. Existing
2D preset retains 240 pre-existing packaged rehearsal entries; not claiming
all test resources absent and no change to that historical gate. No native
launcher, graphical rendering, platform installer or physical Pi proof.

### Original Retail shelf fascia (decorative only)

Corrected independently approved `a0e8ebc5bd355732446e4bc8889b2e8a21c81e66`
(tree `cf713122242ff689f9b802a003ed5edd959c215b`) preserves runtime/assets
from `742b120c6aa4e1a7376fb9f3a5aab5ab59764e9d`. Original Blender4.3.2
[four-strip decorative module](../../assets/retail_fascia/README.md),
248 real triangles, 480 accessor UV pairs/744 reimport corners, 21,940-byte
GLB SHA `01f20671bc8eadc87ca7e17d55a24457ac5287baba56ce5e360adc6a3d66f225`.
Independent two fresh exports byte-identical to committed source/raw, real
Blender reimport and visually inspected restrained original fascia. Six
inward-facing bays share one pinned mesh within four prior strip envelopes;
no collision, primary seed-colored boxes, furniture/registry or streamed
aisle behavior changed. Cached same-size tamper and missing assets fallback.

Independent package10/10, corrected strict expected export pin list and
smoke exclusion test pass Node1/1; actual Godot2D/3D 79 source parity cases
pass; root integrated package10/10 and registry1/1. Author two clean
allowlisted mounted runtime-only PCKs 703,432 bytes SHA-256
`25c3d7221ca030dfa30df51c8003f330eafe7e42da5d7cd2c91175c273649fb0`,
actual fascia/F/navigation/layout share/save passed; correction touched
only external test/doc, not export inputs. No native graphics, installer,
GPU or performance claim.

### Optional bounded deterministic Curtain dream corridor

Independently approved exact `9ba1327cbb00faed25e2fa4737f08bc47ce949e9`
(tree `7d28ad73a858c390e53c2c57c3326bfd92b41514`) adds a separate opt-in
session-only seeded corridor reached from actual Curtain journal and
conventional menu. Two side waiting rooms in each of three deterministic
arrangements, physical branch traversal and clear finite end, prior
original curtain/bench models, collision/portal checks and fixed checked
return. Escape/return clears, pending cancellation or blocked arrival
refuses; if primary return obstructed checked fallback to known safe
lobby, if all blocked leave current floor and ordinary directory usable.
No saved seed/profile changes, agent/task/permission effects or actual
horror incidents; default off and essential functions remain available.

Independent actual Godot4.8 three layouts/branches/obstructions/lifecycle
passed and independent all 10,000 seeds map to three deterministic
variants (3299,3431,3270); same-turn old cancel/new seed, unsaved journal
and reciprocal dream↔Retail lifecycle tested, registry1/1. Root integrated
actual source `GODOT_3D_CURTAIN_DREAM_OK`, nodes1918→1918/resources24→24,
registry1/1. Author two clean runtime-only PCKs byte-identical 711,700B
SHA-256 `fa76b5b6c1685dfbee403d57f9e013b59b20ce1f1ee7a15290875e0a16a81fa0`,
actual mounted dream/nav and earlier physical journal save/reopen/stale
external edit refusal passed. Broader legacy city-memory driver separate,
not claimed until complete. No native graphics, FPS, physical device,
installer or infinite-generation claim.

### Electron read-only portable Retail layout parity

Exact independent `8edaf8a6eede05262f0c8b79b9e80d68e50a1e31` (tree
`5c47b670ab8ebd9e676be30787c0ac129fbefeaa`) adds actual Station launcher and
Infinite Mall/Storefront/colony map conventional routes to the same bounded
read-only pasted 3D/2D layout record. Strict canonical ASCII v1/v2/v3
128-byte maximum; actual WebCrypto SHA-256 six seed-colored bay footprints
and exact furniture geometry; accessible text/SVG schematic, not actual
live world or collision/persistence. No file, network, clipboard, backend
IPC, save, tool or shared authority. Edit/clear/oversize/route/world/
pagehide scrubs source and old result/undo; late digest generation cannot
repaint a detached prior pane.

Independent **20/20** actual Station/renderer Node WebCrypto/Linkedom;
actual same 79 fixtures across Electron source and Godot2D+actual Godot3D
mesh geometry: 68 valid identical, 11 refused. Root actual integrated
17/17 each branch with semantic/synthesis/Docker UI and actual three-way
oracle `ELECTRON_GODOT_2D_3D_PORTABLE_LAYOUT_PARITY_OK 79 68 valid, 11 refused`.
No native Electron graphical/assistive technology or shared writable
cross-edition state validation.

### Optional original non-musical room ambience

Independent exact `ab861c8fec2f7d6363626db882a8f457ff135695` (tree
`10e58f3ea1d199957ae7f13ecf28319ea9ccc9a9`) adds opt-in, default-off
original deterministic filtered HVAC noise and stationary electrical
60Hz hum only, no music/melody/rhythm/external audio. One shared lazily
created Godot PCM stream/player, 24kHz mono 2s loop, explicit accessible
volume/mute, physical Curtain/Retail sample room context. Opening modal,
leaving room, hiding HUD/window or focus loss/quit stops/disarms;
no autoplay/reentry restoration, no saved audio setting or operational
state/real infrastructure assertion.

Independent actual Godot Dummy playback >2.2s loop, deterministic 48,000
frames/96,000 bytes PCM16 peak661 (<1,400), 47,875 nonzero, seam10 vs303
ordinary largest step, no clipping. Actual keyboard, physical leave,
modal/hidden child window/focus loss/destruction and one resource lifecycle,
no profile writes. Existing City navigation/atmosphere/dream and registry1/1
passed; root integrated actual PCM and lifecycle marker
`GODOT_3D_ROOM_AMBIENCE_OK`, registry1/1. Two author clean runtime PCKs
715,760 bytes SHA-256
`5c179f2b94facec36e204d7c87323020a41363cfaeaac5230625fba4e193caf5`
byte-identical, actual mounted fixture and prior navigation, independent
fresh mounted startup.
No actual audible hardware, physical window-manager or native graphics
claim, no protected music/audio redistribution.
