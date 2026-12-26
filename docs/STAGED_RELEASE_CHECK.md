# Offline staged release integrity gate (Electron + Godot 2D/3D)

The current CI packagers produce nine consumer archives: five platform-specific Electron packages and four Godot 2D preview ZIPs. The separate 3D distribution candidate adds three versioned preview archives; this gate requires all twelve, not a subset. This gate checks a flat staging directory before a release handoff. It performs no network access, extraction, installation, publishing, or application execution.

1. From separately verified exact-commit CI evidence, record each inner consumer archive's SHA-256, exact byte count, and independently rebuilt SHA-256. The outer Actions artifact ZIP is not a release asset. Verify its digest from the Actions metadata first. For the four Godot archives, use the existing `editions/godot/tests/verify_godot_release.py --manifest-sha256` verifier with the digest from the export run summary. Electron reproducibility uses `scripts/release-check.js repro` on Linux and Windows; do not manufacture a repeat digest for an unverified Mac build.
2. Construct a JSON file **outside** the flat staging directory with these exact fields:

```json
{"format":"liminal-staged-release/1","commit":"FULL_40_HEX_COMMIT","version":"0.48.1","archives":{"EXACT_ARCHIVE_FILENAME":{"sha256":"FIRST_SHA256","bytes":123,"repeatSha256":"INDEPENDENT_REBUILD_SHA256"}}}
```

The example is deliberately incomplete and fails. Supply all twelve filenames for this version, matching the package scripts: Electron `LIMINAL-OS-Closing-Shift-<version>-linux-{x64,arm64}.tar.gz`, `LIMINAL-OS-Closing-Shift-<version>-win-x64.zip`, `LIMINAL-OS-<version>-macos-{x64,arm64}.zip`; Godot `LIMINAL-OS-Godot-{linux-x64,linux-arm64,windows-x64,macos}.zip`; Godot 3D `LIMINAL-OS-Godot-3D-<version>-{linux-x64,windows-x64,macos-universal}.zip`. Validate the 3D candidate using its separate distribution builder and native evidence before entering its recorded repeat hashes. Obtain the manifest SHA-256 via an independent trusted channel after reviewing evidence; a digest computed from an unverified manifest beside downloaded files is not provenance.
3. From the exact checked-out candidate, run (Python 3, standard library only):

```sh
python3 scripts/staged-release-check.py STAGE --manifest REVIEWED.json --manifest-sha256 TRUSTED_SHA256 --commit FULL_COMMIT --version VERSION
```

The gate refuses wrong checkout commit/version or tracked checkout changes, duplicate JSON keys, unexpected or missing filenames (including path components), non-regular files, changed files, malformed/oversized records, incorrect byte counts (maximum 4 GiB per archive, verified before reading), digest mismatches and absent or unequal independent repeat digests. It only reads the twelve expected filenames. It cannot independently prove that repeat digests represent separate builds, that the supplied manifest digest is genuinely trusted, archive contents are safe to extract, or any signature is genuine. Existing packager/extraction verifiers and independent package review remain required (Electron macOS legitimately includes framework symlinks).

This report intentionally always says `stableReleaseReady: false`: it is **only** a staging byte-integrity gate. The separate 3D distribution branch defines and locally builds three reproducible preview archives; this does not establish that the current hosted set contains them, or that native Windows/macOS testing, signing, licence packaging and independent-machine validation passed. The full [release checklist](RELEASE_CHECKLIST.md), [edition roadmap](multiverse/ROADMAP.md), and actual hands-on/security/provider checks must be completed separately. Do not use this to label 0.48.1 or another version stable.

Local fixture verification: `node --test scripts/tests/staged-release-check.test.js test/release-check.test.js`. The staging test supplies synthetic bytes and exercises the actual CLI, including hostile metadata/files; it does not prove that any current candidate has all twelve real archives.

2026-12-25 UTC integration checkpoint: this verifier is now synchronized with
the license-bearing 2D/3D distribution candidate (`f41d3e1`, whose actual seven
archive rebuilds are recorded in [GODOT-PORT.md](GODOT-PORT.md)). The clean
integrated checkout passed all 15 staged-integrity and release-check fixture
tests. The manufacturing and packaging runtime files have not changed in this
preflight-only merge. Five Electron archives and all twelve archives from one
exact final release commit with independently supported repeat digests are
still required. The existing seven archive evidence does not satisfy that gate.

### Electron macOS repeat gate (staged source)

The two macOS Electron acceptance jobs must each build the pinned Electron
app twice into separate staging directories, verify the local ad hoc seal and
architecture before and after archive extraction, and compare the two actual
ZIPs and digest files. The new packaging helper uses Python 3 to normalize
ZIP member ordering and container timestamps. The pinned upstream macOS distribution has its Electron and Chromium
notices next to Electron.app; those exact notices are now copied inside
Contents/Resources/app/ before signing and checked after extraction.
Signed executable bytes, CodeResources, framework symlink targets, permissions, AppleDouble payloads,
comments and non-time extra attributes are preserved and verified, not
rewritten. A changed signed or extended-attribute member still prevents a
repeat pass. This is not Developer ID trust, notarization or an independent
machine comparison. Native Intel and Apple Silicon jobs must actually pass
this new gate; Linux fixtures cannot prove ditto extraction or codesign.
The local normalizer fixtures include deliberately different ZIP metadata,
changed opaque signed bytes, directory and symlink preservation, AppleDouble,
alias/traversal and chained symlink refusal, corrupt input and no-overwrite.

Independent Linux audit: seven synthetic tests passed. The official Electron
45.6.1 darwin-x64 ZIP was checked against its upstream SHA-256
`038b5d278513e9044f99d6848cb6fbe1fdf86665fc6ac620e4f08e8956130352`.
For a realistic container test, the auditor copied its 581 actual app
members into an app-only ZIP, renaming the root to the package's bundle
name and retaining distinct local and central extra fields. All 14
framework symlink targets, member bytes, modes and both extra views matched
after normalization; two rewrites matched
`62682ec59beab4ba422dafbb84453122aea25f9d414883f9c8ec1c9219d49fc6`.
The upstream archive also confirmed the two notice files are outside the app.
This is **not** a ditto-generated final app or a native Mac repeat. The
native jobs must verify actual extraction, re-signing, package launch and
reproducibility. ZIP64 is refused and the input is bounded to 1 GiB; unknown
local and central extras are retained independently, not silently conflated.

### Actual Electron candidate archives, 2026-12-25 UTC

Pinned source commit
`f23e4405af067ee703e867cdfb21c12759d9f0e0` (tree
`1ae2888ccf90eebe2df4eac810aee25510ebfec5`, commit epoch 1798165770).
Downloaded the official Electron v45.6.1 Linux x64, Linux ARM64 and Windows
x64 runtime ZIPs and verified the upstream checksum list before extracting.
The existing real portable packagers and release archiver each produced
two independently staged directories and archives with matching checksums
and file manifests. App and upstream notices and canonical source line
endings passed. Linux/Windows machine headers were validated. Linux x64
archive SHA-256 was verified before extraction; the extracted app's 205
files passed the real portable verifier and its packaged Electron binary
in documented Node mode ran the actual Harness smoke task, including a
successful scoped read and the scripted (not AI) result, with
`SMOKE PASSED`. This does not establish a graphical app launch.

| Archive | Exact bytes | SHA-256 (same in both builds) |
| --- | ---: | --- |
| LIMINAL-OS-Closing-Shift-0.48.1-linux-x64.tar.gz | 126184075 | `7070f6e00562c1a0db8fb5c4a8f2416406934c51b47f89b4481f3569c228843c` |
| LIMINAL-OS-Closing-Shift-0.48.1-linux-arm64.tar.gz | 128716073 | `4538e5458ef41e425ad84e3eb0deedd1c24c43c54c8e792b098e99cb138f9eba` |
| LIMINAL-OS-Closing-Shift-0.48.1-win-x64.zip | 162155264 | `8da82d7282ec4fe268d6359ed18b291c2f0d49ce8b922ba0ac0c916dd9b55b2b` |

Windows and Linux ARM64 were cross-assembled on Linux; their native
execution, independent runner matches and install/upgrade evidence remain
required. The five Electron archives are not yet complete: actual native
macOS Intel and Apple Silicon artifacts are absent. The seven Godot
archives documented in GODOT-PORT were built from the earlier consolidated
commit e881298 whose Godot and packager inputs match this source; exact-head
final provenance is still pending. Ten actual local archive candidates
do not satisfy the twelve-asset stable release gate.

### Additional staged native journeys

The native Electron acceptance script now drives the actual HQ model
comparison (manual rates and a local provider label, no dispatched model
work), creates/archives/reopens an owner CRM record, verifies a second
organization cannot read the original record or model, and checks CRM
persistence and stale-scope rejection after real process recovery. An
independent reviewer verified the source selectors/IPC and all 36
Enterprise source tests; the native journey is staged, not yet executed.
The Linux X11 packaged 3D rehearsal also drives the Crew Quarters route
and empty roster on screen. Its actual source rehearsal passed including
the explicit test-only marker, with no saved data mutation. The graphical
run is still pending. These changes require new exact candidate artifacts.

### Latest Enterprise runtime extracted-package tests

Actual Linux x64 Electron archive from exact staged commit
`f5d93c14fd259c0be3cbbd8e0d2f7413951f03ee` (tree
`b3a754e727ee8b0299f238dd05d90e6a7d16e699`) was built twice using
the checksum-verified official Electron 45.6.1 runtime. Both archives
contained 211 manifest-verified files, 126193401 bytes and SHA-256
`9205e9d388e05ed10b8aae30ca9395ad819972e25dd9a95006661d94a2d028aa`.
Notices, line endings, per-file repeat and checksum verified before
extracting. The bundled Electron binary in documented Node mode then
ran 17 actual unmodified core regression tests copied into that
disposable extracted app (marketing draft review, captions, CRM and
Model Lab). All passed, including actual SRT file writes, stale draft
refusal, isolated current-world scopes, backup policies, no queued
dispatch and exclusive/no-overwrite behavior. These were real packaged
code tests, not GUI tests or live model calls. Native Electron Windows,
Linux ARM64 and macOS, interactive acceptance and final same-commit
archive verification remain outstanding.

### Current Storyboard/operations Linux resource evidence (2026-12-25 UTC)

Two independent fresh clones of exact remote staged source
`23987ba55594b6da77123f58d1a08a4eae83f76d` (tree
`408a09838239d349fb1c9f82c560ef38e1c77ef3`, source epoch 1798188220)
were packaged using the existing Linux portable builder and release
archiver. The official pinned Electron v45.6.1 Linux x64 runtime was
verified against its upstream [SHA-256 list](https://github.com/electron/electron/releases/download/v45.6.1/SHASUMS256.txt):
`c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`.
Both actual archives matched byte-for-byte, gzip checks passed, and both
independent extractions in unrelated temporary directories passed the
existing portable checksum verifier (223 files plus manifest).

- `LIMINAL-OS-Closing-Shift-0.48.1-linux-x64.tar.gz`: 126,212,546 bytes
  (120.37 MiB), SHA-256
  `8c598f4f651b0db3d66a77b06fa4edb91f293ea2c985dea0c18190f2d0d9a1e5`.
- Sum of extracted regular file bytes including the manifest:
  289,219,951 (275.82 MiB). Manifest: 43,145 bytes, SHA-256
  `79f842e65df1323c93b9aebe9e6f003bac42739393895d2f4f157f72d3a47e70`.
  Disk allocation, user data, model downloads and additional assets differ.
- Both actual extracted Electron 45.6.1 / Node 24.23.0 binaries ran the
  unmodified storyboard-export and organization-operations MCP tests on
  shipped source with `ELECTRON_RUN_AS_NODE=1` (11/11 each, 22/22 total).
  The test files and required fixture helper were copied separately after
  portable verification, not distributed. HOME/TMPDIR and environment were
  isolated, and the MCP child fixture was scripted, not live inference.

This is an actual reproducible earlier staged Linux x64 portable archive
and headless runtime test. It does not establish current final-candidate
bytes, a native graphical window, installer, other platforms, platform
trust, live model validation or a public stable release. No archive was
published.

### Current Broadcast/Curtain Linux package evidence (2026-12-25 UTC)

Exact local staged source `46a186af4b36ec462b4279f80e98f287c3416c63`,
tree `98aa5c9594f76e410bb0ad94a0671b9f5f13b6a7`,
remote staging commit `3f5e1e1ed195d5d3ae98c287a65a81f186f46057`.
Two independent clean Git archive builds with SOURCE_DATE_EPOCH 1798196665
used the pinned upstream Linux x64 Electron 45.6.1 ZIP (124,250,018 bytes,
SHA-256 `c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`)
and verified source-lock `ws` 8.23.4.

Both `LIMINAL-OS-Closing-Shift-0.48.1-linux-x64.tar.gz` archives were
byte-identical: 126,318,962 bytes (120.47 MiB), SHA-256
`0ddc71002537d4120cf3458367af272c9476b0d829d17f23f54e2583f760f9e8`.
Both unrelated moved pristine extractions passed all 271 file hashes.
The manifest SHA-256 was
`70ec18d21bf7709d18bb6d2e886f88afccb63443060cd62555b70b9e8fce4ecb`.
Exactly 19 pinned `ws` runtime files shipped. Separate rehearsal copies,
made after manifest verification, used the intact bundled Electron
Run-As-Node (Node 24.23.0): 128 passed, 3 opt-in skips in 131 selected
tests; explicit local-only loopback run 13/13 passed (8 overlapping).
133 distinct tests passed per package. Test-only files and 14 Linkedom
development fixture dependency directories were not distributed.

No graphical application/installer interaction, actual Twitch/YouTube/Kick
login, real provider traffic, external deployment, other platform runtime,
physical device, trust/notarization, upgrade/rollback or public stable
release has been verified by this rehearsal.

### Current strict Kick key boundary Linux portable evidence

Exact source staging ref
`60950fea483f81183dbe43ddddf529247154bb51`, local commit
`0ba483b4bb70c4ab9c7baf73b53c7e6ee7355d9d` and tree
`14b1e6ad48b73f42bee005ce0e3966169be21788` were independently
built twice via clean Git archives using the already verified official
Linux x64 Electron45.6.1 runtime ZIP and locked `ws` 8.23.4,
SOURCE_DATE_EPOCH 1798197417. Both real 0.48.1 Linux portable archives
were identical: 126,323,966 bytes, SHA-256
`6ffc813b6974e23ef3b67aca546756b15b99b644313bedae56256c6284e17d17`.
Both independently moved pristine extracts verified all 273 manifest
entries; manifest SHA-256
`5c371af37ad50c6aaf99ab19399f914254c39b2148cd8211007f37f63d91bf49`.
Bundled runnable Electron SHA-256
`22c9a270398df8c10980cf5607c41f3f6fccb52d943cd29b3f415c7535681d09`.

Separately copied rehearsal fixtures and the 14 Linkedom dev dependency
directories were not shipped. Each bundled Electron/Node24.23.0
Run-As-Node passed 46/49 Kick/gate preflight tests (three explicit
local-only opt-in skips), 91/91 previous actual Twitch/YouTube Station
bridge and Curtain Council/Archivist/Archive tests, and 13/13 in the
explicit actual local-only TCP Kick HTTP and YouTube callback suite
(eight repeated cases). This is **142 distinct passed tests per package**,
no remaining opt-in local skip, including real signed synthetic Kick
events and the corrected strict malformed RSA checks. Valid pinned WS
Receiver frame and announced oversize refusal passed both. The pristine
moved extracts reverified; bundled executable and application source/`ws`
were byte-compared against their test copies. No live provider, account
credentials, native graphics, hosted CI, other native platforms,
installation, upgrade, public release or paid action involved.

### Current dual Broadcast/Kick desktop manager portable evidence

Exact staged ref `c76bd61484fd5aa61a07c28743bd0beb4091317d`,
local commit `0cd1539888f5e9c7b2ff26935e409a38ad77846d`, tree
`6338c9e1817897978211bef8077db75b3f5af1b8`: independent two clean
Linux x64 Git archive builds with fixed epoch 1798198897, cached
verified upstream Electron45.6.1 ZIP and pinned `ws`8.23.4.
The actual portable archives were byte-identical: 126,333,992 bytes,
SHA-256 `690c8bc29a609077a10c6c651aa383196165b848c68d60ec58578ba0335da5bc`.
Both independently moved pristine extracts passed all 279 manifest
entries, manifest SHA-256
`f18633f7c0830da90418ab00494ec8f0ee566a5fb0dc973d9abeb9d5f5f13a3e`.
Electron binary SHA-256
`22c9a270398df8c10980cf5607c41f3f6fccb52d943cd29b3f415c7535681d09`.

Bundled Electron45.6.1/Node24.23.0 each passed 80/80 Kick/gate
(new configuration/manager/coordinator/private guard and full queue,
five actual local TCP), 103/103 Twitch/YouTube dual and single
Station bridges, closure/scope/consent and Curtain Council/Archive/
Archivist, plus 3/3 actual local YouTube TCP including stop-before-bind.
These groups are disjoint: **186/186 distinct tests per archive**,
eight actual localhost synthetic cases each, zero skips/failures.
Pinned actual WS Receiver valid and announced oversize refusal passed.
Separate test fixture copies/14 Linkedom dev directories were not
distributed; pristine moved originals re-verified and source/WS
and Electron binary compared against rehearsal copies.

No OBS module or native Kick viewer is in this exact staged tree.
The evidence is not an actual graphical installation, live external
provider authorization, account credential, production relay, cross-platform
native package, hosted CI or published stable release.

### Current native Kick/OBS Station and City v10 portable evidence

Exact remote staged ref `5f341873e5323e7140ef0a6da1f7188df054e73c`,
local commit `7ee31b5dd4cdde9e883ec6dc77cd34d3bbec9335`,
tree `aa57a57c4b5df4546a975d2591b473e564279416`, independently
built twice from clean Git archives with verified cached official
Electron45.6.1 and locked ws8.23.4. Both actual compressed Linux
x64 portable archives were identical, **126,351,730 bytes**,
SHA-256 `32ea117455908828afe7e0cf737d48d9b5d17938e60866fb80d46eb23b7ca377`.
Both independently moved pristine extracts verified all 286 manifest
files before and after rehearsal, manifest SHA-256
`1a2e5923071ecef937e3860cbe1b522a1f8f1e75877ddc83d913037f79b3c535`.
Archive checker reported no problem; actual bundled WS Receiver
valid and oversize refusal passed.

Each shipped Electron45.6.1/Node24.23.0/ws8.23.4 Run-As-Node
independently passed 88/88 Kick/native consent/quit/UI/gate (five real
local TCP), 105/105 dual and single Twitch/YouTube and Curtain,
3/3 native local YouTube callbacks, 16/16 OBS source/manager/actual
Station and injected native clipboard (seven actual localhost HTTP),
and 1/1 packaged source City v10 canonical registry comparison.
The five groups are disjoint: **213/213 distinct tests passed
per archive**, including 15 actual localhost cases, no skips/failures.
Canonical v10 SHA `03a1321ffc397fbdc268d8ecfa24139116756efae6355f61041135eb004d6957`
matches packaged Electron and both Godot source fixtures. This test
does not exercise a Godot executable; separate actual mounted Godot
data pack evidence is recorded in the City readiness file.
Two archives, checksum and logs retained; only newly generated
disposable verification copies removed after comparison.
No actual new credential/account, live provider, native GUI,
real clipboard, OBS process, Windows/macOS/ARM native run, release
publication or external deployment occurred.

### Current Broadcaster/Community native source portable evidence

Exact staged `083f4cae74e62d588d1f7c8b1da983a21964cb08`,
local `61d71b1c1d612d2b6407fd7f8028008fc33afd60`,
tree `2c3c81d998e9d95d83e162d55b0768ffb634b9bc`. Independent
two clean Linux x64 archived builds using verified official
Electron45.6.1 and cached locked ws8.23.4 were byte-identical:
126,364,782 bytes, SHA-256
`8dc471f363553e061e2e31e02fd158bcacd6b0cd1a232bb3aa9279969030d574`.
Both moved pristine independent extracts passed all 291 manifest
file hashes before/after, manifest SHA-256
`988df2f1c9efca4015c5ba3f7a51eae8fb3dd6d52bd6516162f2d863b40203b1`;
actual pinned WS Receiver valid and announced oversize refusal passed.

Each actual shipped Electron45.6.1 Node24.23.0 runtime passed
88/88 Kick/native/gate, 28/28 Broadcaster/Community including
actual Station native synthetic consent/selection and dual-clock
privacy/handoff, 105/105 prior dual/single Twitch/YouTube/Curtain,
3/3 actual localhost YouTube, 16/16 OBS source/manager/Station.
The selected groups are disjoint: **240/240 distinct passed tests per
archive, 15 actual localhost-only cases among them, zero fail/skip**.
Copies only test fixtures and dependencies for rehearsal; not shipped.
Actual packaged City inventory specifically includes the canonical
`resources/app/src/core/city-layout.json` 2899-byte v10 registry,
SHA-256 `03a1321ffc397fbdc268d8ecfa24139116756efae6355f61041135eb004d6957`;
this Electron archive does not include a Godot engine/GLB asset.
Separate Blender and mounted Godot evidence is recorded in City docs.
Both compressed archives/manifests/logs retained, only newly created
disposable verification copies removed. No live provider, actual OBS,
real native clipboard/dialog, graphical install, other native platform,
download, public release or external deployment.
