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
