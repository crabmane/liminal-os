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
