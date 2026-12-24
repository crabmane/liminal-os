# Offline staged release integrity gate (Electron + Godot 2D)

The existing CI packagers produce nine consumer archives: five platform-specific Electron packages and four Godot 2D preview ZIPs. This gate checks a flat staging directory before a release handoff. It performs no network access, extraction, installation, publishing, or application execution.

1. From separately verified exact-commit CI evidence, record each inner consumer archive's SHA-256, exact byte count, and independently rebuilt SHA-256. The outer Actions artifact ZIP is not a release asset. Verify its digest from the Actions metadata first. For the four Godot archives, use the existing `editions/godot/tests/verify_godot_release.py --manifest-sha256` verifier with the digest from the export run summary. Electron reproducibility uses `scripts/release-check.js repro` on Linux and Windows; do not manufacture a repeat digest for an unverified Mac build.
2. Construct a JSON file **outside** the flat staging directory with these exact fields:

```json
{"format":"liminal-staged-release/1","commit":"FULL_40_HEX_COMMIT","version":"0.48.1","archives":{"EXACT_ARCHIVE_FILENAME":{"sha256":"FIRST_SHA256","bytes":123,"repeatSha256":"INDEPENDENT_REBUILD_SHA256"}}}
```

The example is deliberately incomplete and fails. Supply all nine filenames for this version, matching the package scripts: Electron `LIMINAL-OS-Closing-Shift-<version>-linux-{x64,arm64}.tar.gz`, `LIMINAL-OS-Closing-Shift-<version>-win-x64.zip`, `LIMINAL-OS-<version>-macos-{x64,arm64}.zip`; Godot `LIMINAL-OS-Godot-{linux-x64,linux-arm64,windows-x64,macos}.zip`. Obtain the manifest SHA-256 via an independent trusted channel after reviewing evidence; a digest computed from an unverified manifest beside downloaded files is not provenance.
3. From the exact checked-out candidate, run (Python 3, standard library only):

```sh
python3 scripts/staged-release-check.py STAGE --manifest REVIEWED.json --manifest-sha256 TRUSTED_SHA256 --commit FULL_COMMIT --version VERSION
```

The gate refuses wrong checkout commit/version or tracked checkout changes, duplicate JSON keys, unexpected or missing filenames (including path components), non-regular files, changed files, malformed/oversized records, incorrect byte counts (maximum 4 GiB per archive, verified before reading), digest mismatches and absent or unequal independent repeat digests. It only reads the nine expected filenames. It cannot independently prove that repeat digests represent separate builds, that the supplied manifest digest is genuinely trusted, archive contents are safe to extract, or any signature is genuine. Existing packager/extraction verifiers and independent package review remain required (Electron macOS legitimately includes framework symlinks).

This report intentionally always says `stableReleaseReady: false`: it is **only** a staging byte-integrity gate. The checkout's 3D edition has preview smoke scripts, but no distribution archive contract in the hosted artifact set, and is not silently included as stable. The full [release checklist](RELEASE_CHECKLIST.md), [edition roadmap](multiverse/ROADMAP.md), and actual hands-on/security/provider checks must be completed separately. Do not use this to label 0.48.1 or another version stable.

Local fixture verification: `node --test scripts/tests/staged-release-check.test.js test/release-check.test.js`. The staging test supplies synthetic bytes and exercises the actual CLI, including hostile metadata/files; it does not prove that any current candidate has all nine real archives.
