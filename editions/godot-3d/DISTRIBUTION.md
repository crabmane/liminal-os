# Reproducible 3D preview distribution candidate

The standalone 3D edition has its own versioned **preview** artifact contract, separate from the 2D ZIPs.

```sh
# In a clean source checkout, on Linux with Python 3.11+, the official Godot
# 4.8 stable editor and the pinned official export-templates .tpz.
python3 editions/godot-3d/package_distribution.py \
  --editor /path/to/godot --templates /path/to/Godot_v4.8-stable_export_templates.tpz \
  --platform linux-x64 --output /path/to/new-output-directory
```

Repeat with `windows-x64` and `macos-universal`, each with a separate new output directory. No downloads, publishing, installing, or overwriting are done by the builder. Obtain the official archive using the pinned workflow instructions; SHA-512 is validated before extraction. The builder requires the local official editor version, copies the source into two independent clean project folders and imports/exports each, then uses the existing 2D deterministic archive packers. A mismatch stops before producing a distribution. The generated report contains both matching hashes, byte count and `nativeValidated: false` by design. Archive CRC, member paths/types, executable modes, versioned Mac plist and target architecture are checked. The native Windows and macOS launches, macOS codesign and trust, interactive tests and independent-machine rebuild are separate gates. Every archive carries the original LIMINAL OS MIT license and the Godot upstream license and copyright notices pinned to the official editor commit. These are checked byte-for-byte; for macOS they are outside the sealed app. See [notice provenance](notices/README.md). No final licensing review, release readiness or signing/notarization is inferred.

## Actual local build evidence (2026-12-24)

On Linux x64 with the existing official Godot 4.8 editor, the exact workflow-pinned SHA-512 template archive was downloaded and verified. All three preview platforms initially failed independent export comparison; inspection of actual fresh project packs found the difference in the compiled archive scene. Pinning the scene UID/node unique ID and generated runtime script UID files fixed the divergence. Two fresh imports/exports produced identical normalized ZIPs per target:

| Archive (v0.48.1) | Bytes | SHA-256 |
|---|---:|---|
| LIMINAL-OS-Godot-3D-0.48.1-linux-x64.zip | 30412191 | `59efae8eb270382f976e265e5fcec7f46b7b07206aefefdce046cfa1bba8d623` |
| LIMINAL-OS-Godot-3D-0.48.1-windows-x64.zip | 37560532 | `a79acb65e597c7ebcf85947e1961c6337c28164003bddd0a939c5e4b21d3dbfe` |
| LIMINAL-OS-Godot-3D-0.48.1-macos-universal.zip | 58655198 | `0d6141a94310bd9f20230fc33c261b750bdc8343b53fc90e03388ffd805d0c3c` |

All three actual archive CRC/architecture checks passed. Linux ZIP checked against SHA256SUMS, extracted, executable mode confirmed, and actual packaged executable launched twice headlessly in a fresh isolated profile without script errors or notebook writes. Windows PE x64 and Mac universal (x86_64 and ARM64) archive headers checked, **not launched on their native OS**. The Mac archive's version matches the project; no Developer ID/notarization or macOS-native codesign validation in this Linux run. Graphical and hands-on installation evidence remain open. No public release or release asset upload. The Update Center does not offer 3D assets until native validation and publication rules are reviewed.

`python3 -m unittest discover -s editions/godot-3d -p test_package_distribution.py -v` runs format/hostile metadata fixtures; fixtures are not genuine executables.

## Notice-bearing rebuild (2026-12-24 20:28 UTC)

The previous hashes describe the historical archives before license notice
packaging. The builder now requires and verifies the full upstream Godot
license and copyright text plus the LIMINAL OS MIT license in every archive.
The official 4.8 template SHA-512 was independently rechecked. The same
two-clean-import/export procedure produced the following new byte-identical
archives (one Linux build machine; not a published release):

| Archive (v0.48.1) | Bytes | SHA-256 |
|---|---:|---|
| LIMINAL-OS-Godot-3D-0.48.1-linux-x64.zip | 30443383 | `312567d7b370a92c119752413b46bdafa91868042e1cbd532c776a971c92988f` |
| LIMINAL-OS-Godot-3D-0.48.1-windows-x64.zip | 37591724 | `21c6632a29787d7e681b2fb362882cb70a864ee3286883f7827113deaa300f07` |
| LIMINAL-OS-Godot-3D-0.48.1-macos-universal.zip | 58686390 | `52edc6b413b9e9b5f5b38527dd0638731543a16e8da1e44eaf77143ca1cefa6b` |

All three passed CRC, architecture, notice content and permission checks.
The Linux archive's checksum passed and its extracted executable launched
twice headlessly without script errors in a fresh isolated profile. Four
format/hostile-fixture tests passed, including rejection of missing or
modified notices and checking that the Mac app member is unchanged by the
notice append. Windows and macOS native launch, native signing/trust,
graphical tests and a second-machine rebuild remain separate gates.

## Native verification of the exact candidate archive (2026-12-24)

The new `verify_distribution_native.py` takes the independently pinned SHA-256,
copies the archive into a private temporary directory before any execution,
checks bounded regular ZIP members and cross-platform path collisions, checks
CRC, architecture and notice contents, then extracts and starts that exact
archive twice. The starts require a real engine startup log and no script
errors or notebook writes. On Mac it additionally checks the normalized app
seal with `codesign --verify --deep --strict`. It refuses the wrong OS or
architecture and Windows/Mac emulation, and requires a disposable desktop
account on Windows and Mac. No signing identity or publisher trust is inferred.

```sh
# Linux example, using the independently recorded 20:28 UTC digest:
python3 editions/godot-3d/verify_distribution_native.py \
  /path/to/LIMINAL-OS-Godot-3D-0.48.1-linux-x64.zip \
  --platform linux-x64 \
  --sha256 312567d7b370a92c119752413b46bdafa91868042e1cbd532c776a971c92988f
```

For other targets, provide their matching independently recorded archive digest.
Set LIMINAL_DISPOSABLE_DESKTOP=1 only on an actual disposable OS account or a
hosted test runner, never on a normal personal profile. Temporary environment
variables are isolation aids, not an OS sandbox. This command executes code
from the archive; use only the trusted project builder's digest.

A fresh Linux cloud workspace independently rebuilt the 30,443,383-byte
notice-bearing archive from the pinned official templates, reproducing
`312567d7b370a92c119752413b46bdafa91868042e1cbd532c776a971c92988f`.
The new verifier checked the actual ZIP and successfully launched its
extracted executable twice with engine logs, no script errors and no
notebook. This is Linux x64 headless evidence, not graphical or hands-on
installation evidence. All seven Python format, platform, and hostile
archive tests passed.

The candidate-only GitHub workflow `godot-3d-distribution.yml` builds all
three twice on one Linux runner, rebuilds and compares the digests on another,
and launches the exact downloaded, digest-pinned artifacts on native Linux
x64, Windows x64, Mac Intel and Apple Silicon. It retains the unreleased
artifacts for two days and has content-read permissions only. The workflow
structure and Bash syntax parsed locally; hosted execution and Windows/Mac
native checks have **not** occurred for this workflow. These six jobs are
additional gates, not a replacement for the existing Godot/Electron checks.

## Infinite City M12 local package rehearsal (2026-12-25)

Built exact staged source `db301f117ef58b1b9ef5c32ac5a006b0c2d3b04c`
(tree `2aa9f4371a1a271eba0fd4d94ef2d29861074951`) in an isolated Linux
x86-64 checkout. The official Godot 4.8 editor ZIP SHA-512 was
`3b56f9fe8f0ea24c9af9ed820d6f7897664aef4aa0fba5fa8cfc2ed6022782bba1a7a1ca69b940e680b0e942b3e154c651db1609c9eb9c96f31f2fad8352193b`;
its executable reported `4.8.stable.official.6b1d9928d`. The official export
template archive SHA-512 matched the checked-in pin
`1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307`.
For each platform, `package_distribution.py --editor <verified-editor>
--templates <verified-template-archive> --platform <target> --output
<isolated-output-directory>` completed two fresh imports and exports, checked
the city GLB smoke and archive CRC, architecture and notice members, and
required byte-identical repeat ZIPs. Each subsequent `sha256sum -c
SHA256SUMS.txt` passed.

| Archive (v0.48.1; local, unreleased) | Bytes | SHA-256 |
|---|---:|---|
| LIMINAL-OS-Godot-3D-0.48.1-linux-x64.zip | 30541335 | `f79fa5a77cdaa3e97ea702ca91077e486b518b49439bc26758315fbd46ba48bd` |
| LIMINAL-OS-Godot-3D-0.48.1-windows-x64.zip | 37688871 | `6bf42a815d60c9ea56a62411c23dd48da62e77b8c8302616f72e597d15d03c91` |
| LIMINAL-OS-Godot-3D-0.48.1-macos-universal.zip | 58783680 | `ab3dcfc38596b6d78f2cd4b1b92b03e85d4984d856648e50e8fc6d4ff05a54a6` |

Nine Python package format, platform and hostile archive tests passed.
The exact Linux x64 ZIP passed `verify_distribution_native.py` with its
independently recorded digest, including two real headless packaged ELF
startup logs and no notebook. Independent extraction into another temporary
directory and two starts from an unrelated working directory in an isolated
home also succeeded; the only files created were fontconfig cache entries
(no notebook, traveler, layout or rehearsal records). Two additional
explicit `-- --archive-rehearsal` starts from an isolated profile produced
the intended `archive-rehearsal.state` marker (`city_registry true true`)
with successful real startup logs reporting 12 districts and four kiosks,
and no notebook, traveler or layout writes. These are real native Linux
headless executable checks, not merely PCK export tests.

Limits: repeat builds were on one Linux machine. Windows x64 PE and Mac
universal archive architecture/contents were validated, but native Windows
or macOS execution, signing/notarization, graphical interaction, physical
installs and cross-machine reproduction were not tested here. The Linux
checks do not establish those claims. No release, uploaded asset, hosted CI
or publisher trust was created. This evidence describes the exact tested
source tree, not a later commit containing additional executable changes.

## 26 December 2026 clean staged development preview

Exact staged source `def7b9c0db54d1a4c4a0e727adb183076c9b6b55`, tree
`5580ad9e8b59f33dca1ed4f4d9a3ba1c51d5d90f` (not main, not signed stable).
The checked-in official editor/template SHA-512 pins were verified. The existing
Linux build driver ran from a fresh tracked archive; each platform independently
built two clean source copies and exported byte-identical ZIP archives:

| Platform | Bytes | SHA-256 | Runtime evidence |
| --- | ---: | --- | --- |
| Linux x64 | 31,413,935 | `31152f9d0c6449c8472429ad657b65449af9e49212946c063f308af2dabf2f80` | Actual native headless extracted launcher started twice, no script errors; package-boundary ignored five adjacent planted fixtures. |
| Windows x64 | 38,562,226 | `97b786875a40cb55dfcea96d4a719d7c95cb33f6f2f6e3bd1fbd638f9c38a7a7` | Architecture, contents and ZIP checksum verified; not natively launched. |
| macOS Universal | 59,656,700 | `32b4de18bf2b49bc59f384e2a88d7b08165e7873b2b2404eca6cfe8668ea5f84` | Universal architecture, contents and ZIP checksum verified; not launched, Developer ID signed or notarized. |

Independent resource-only exports from two clean copies and all three presets
produced six byte-identical 1,634,704-byte PCKs (SHA-256
`38f37e24a6f2b1312de664854a03d0c9d7c0d12cdb0b2ec60fa6c60615db1b46`),
and six identical resource ZIPs. All 21 data pins, 40 compiled production
scripts, 107 members and exclusions independently checked. Actual external
mounted PCK checked the physical Atrium radio route; headless playback-state
verification is not a physical audio-output test.

These were private development preview artifacts, shared with the owner
without publishing a release. No native graphical FPS, Windows/macOS install,
signing, notarization or final release claim is made. Main has a separate
in-progress native acceptance matrix; this local preview evidence does not
replace those required checks.

## Open gate: PCK physical order varies across staging filesystems

Exact corrected destination-guide source `74e91bc21c986b1b2d143b8728eed304bb7e6a07`,
tree `f783f0469481327d1b238aee63f17d8e30e97c4e`, has independently observed
same-host repeat PCK equality but **not** cross-filesystem byte reproducibility.
A controlled investigation reproduced each of the two independently reported
resource-pack hashes exactly, using official Godot 4.8.stable.official.6b1d9928d
and the same Linux x64 Preview preset with unchanged source/runtime files:

| Staging filesystem | PCK bytes | SHA-256 |
| --- | ---: | --- |
| Linux ext-family workspace | 1,662,628 | `1418a9790f0430270ba68e9612f8b652607323c96fc3cf2f43cc7019a60653ce` |
| Linux tmpfs | 1,662,628 | `5d41cfe957bbcb92052709f01c875633ddbfad16bfd3497f57b3922a8f7fcc89` |

Read-only verification of both Godot format-4 PCK directories found exactly
109 matching unique member paths. Every member's size, MD5 (also recomputed
from its actual payload), flags and raw payload bytes matched; all were
uncompressed/unencrypted entries with flags zero in these two packs. The
member directory ended at EOF and every payload was within the data region.
63 members had different physical offsets. For example, relative to the
PCK data base, `CITY_StreetModule.glb.raw` was at offset 16 on ext-family
and 1,626,736 on tmpfs; `CITY_OfficeTower.glb.raw` was at 24,096 and 16
respectively. The bytes are not interchangeable as signed/checksummed
artifacts even though their compared resource payloads match.

Reproduction recipe (disposable source copies only; no repository writes):

1. Check out the exact source above and run `copy_project` from
   `package_distribution.py` to make a runtime-only seed. Recreate that
   seed recursively in two independent input trees, one creating entries
   in ascending filename order and one descending. Use separate ext-family
   and tmpfs parents; verify actual `os.listdir` output differs (filesystem
   type and physical enumeration, not simply a requested sort direction).
   Supply ordinary sibling 2D `addons` and `data` copies so the normal
   reviewed sealed plugin/audio parity checks still run. The fixed original
   Blender-pin paths continue to use the exact checkout.
2. For each input, set `package_distribution.PROJECT` to the corresponding
   input `godot-3d` folder in an isolated Python test. Temporarily wrap
   `Path.iterdir` to return `iter(sorted(original_iterdir(path),
   key=lambda item: item.name))` during `copy_project` only. This orders
   source traversal without changing any production exporter. Use a new
   destination on the associated filesystem. Compare actual directory
   enumeration: both staging calls created fixed assets in identical
   pin order, yet ext-family enumerated manifest/Subway/Hotel/Street/Office;
   tmpfs enumerated manifest/Subway/Street/Office/Hotel. Sorting Python
   staging alone does not control the underlying directory iterator.
3. With separate empty `HOME`, `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, and
   `XDG_CACHE_HOME` per procedure, run the pinned editor:
   `godot --headless --path <staged> --editor --import --quit`, followed by
   `godot --headless --path <staged> --export-pack 'Linux x64 Preview' <pack.pck>`.
   Compare whole PCK SHA-256 and verify actual member paths, data bounds,
   flags, payload digests/bytes and offsets. The hashes above were reproduced;
   a sorted staging copy alone did not solve the problem.

The relevant upstream implementation is the official 4.8-stable
[editor export platform](https://github.com/godotengine/godot/blob/4.8-stable/editor/export/editor_export_platform.cpp):
`_edit_files_with_filter` walks the underlying directory iterator and
inserts matching included files into a `HashSet`; `export_project_files`
iterates that set when streaming member data. `save_pack` sorts the member
directory records after payload writing, not the payload placement itself.
This explains the observed order sensitivity of the fixed non-resource
assets, without alleging corrupted content or changing the official engine.

Both actual differing PCKs were independently mounted by the official Linux
editor runtime with the external full `smoke_city_navigation.gd -- search`
journey, using separate fresh profile fixtures; both passed the corrected
keyboard focus/guide/navigation rehearsal. The existing defensive package
boundary rehearsal passed for each PCK and ignored all five adjacent
fixture files/directories. These are mounted-resource runtime tests, not
native exported launcher or installer evidence.

No PCK bytes were rewritten, no exporter/preset/template was modified, and
no cross-filesystem normalized native ZIP comparison was run in this
investigation. The existing two-export archive digest refusal remains intact;
its matching hashes validate that one build procedure, not independent
filesystem or machine reproduction. A future correction must establish
stable physical ordering from the official exporter or a strictly reviewed
canonical staging contract (with no new executable payload or broad asset
include), prove equal complete PCKs and normalized ZIPs on distinct clean
source creation histories and Linux staging filesystems, rerun real mounted
runtime and package-boundary tests, and preserve all native/signing gates.
Until then, independent reproducibility and the stable release gate remain
open even if functional source or same-filesystem repeat tests pass.
