# Enterprise source-equivalent packaged Linux x64 gate

2026-12-25 UTC. Tested candidate remote `be9330166f2de0fe1d8e23faa8efe9f4e6cb52d9`,
tree `06cdfc199b469b06b1e19d03ef62f9359d632ec8`; isolated checkout
`7ba22ec8b44305ace80d271c99d4a483ec67adde` has the same tree. No native GUI
session, release publication, credentials, paid model or live external
operations were used.

## Actual package and repeat

The pinned official Electron 45.6.1 Linux x64 ZIP was downloaded using the
installed package's standard installer (with its pinned checksums, no TLS
override). Its actual SHA-256 agreed with the package's checksum manifest:
`c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`.

`SOURCE_DATE_EPOCH` was set to the remote commit's recorded UTC timestamp
2026-12-25 04:52:30. `node scripts/release-check.js` completed without problems:
version 0.48.1, 34 checked development dependency entries and allowed licences,
218 packaged files. It independently assembles and archives two portable
folders and compares the manifests and exact archive digests. The ordinary
`node scripts/package-linux.js` and
`node scripts/release-check.js archive release/LIMINAL-OS-Closing-Shift-0.48.1-linux-x64`
then made a third matching archive.

- File: `LIMINAL-OS-Closing-Shift-0.48.1-linux-x64.tar.gz`
- Size: 126203792 bytes
- SHA-256: `18bcaefb666280dcef066395bbacdbfefcaca0bf978c0a8aa51200850b812abb`
- Extracted into an unrelated temporary directory; `package-linux.js --verify`
  passed before any test files were added. ELF architecture checked; all 218
  manifest entries, executable bits and checksums passed the verifier. The
  generated tarball and previously verified runtime files were not modified
  during later tests.

## Actual extracted application core

For test purposes only, the exact source test directory was copied alongside
the extracted portable application's unchanged `resources/app/src`. No source
runtime files were copied or substituted. Invoked the actual extracted Electron
binary with `ELECTRON_RUN_AS_NODE=1` (Node v24.23.0), on disposable profiles:

```sh
electron --test test/enterprise-security-gate.test.js \
  test/enterprise-isolation.test.js test/enterprise-recovery.test.js \
  test/enterprise-launch.test.js test/enterprise-engineering-evidence.test.js \
  test/harness-upgrade.test.js test/profile-upgrade.test.js test/organizations.test.js
```

71/71 passed. This includes real SQLite scopes, stale approval/ticket
refusal across recovery, scripted local launch approvals and artifacts,
actual older-schema fixtures and organization handling. The new test-only
launch rehearsal from source commit `ffa2ad02` was also copied into the
disposable extraction and run separately against the same unchanged packaged
runtime; 1/1 passed. It does not establish actual AI, market research or live
provider usage. `src/core/rehearse.js` is deliberately excluded from packages
by `SKIP_RUNTIME`; no packaged invocation of that diagnostic is claimed.
13/13 separate release-check source tests passed. A native GUI launch was not
performed; Xvfb was not available. Run-As-Node evidence does not establish
native windows, accessibility, graphics, native chooser, installer, other
platforms, previous released binary upgrade, or signature trust.

## Full npm audit is not green

At this checkpoint, ordinary `npm audit --json` exited 1 with three high
dependency-chain entries: direct dev-only `linkedom`, transitive
`htmlparser2`, and transitive `domutils`. The registry marked
`fixAvailable: false` for all three. Underlying domutils advisories include
[GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf)
and [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr);
the report also listed GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762,
GHSA-5pwf-qwq7-cwxj and GHSA-pvqx-4ghw-x6gp. All are scoped to development
dependency resolution; no npm modules ship in the portable archive.
`npm audit --omit=dev --json` exited 0 with zero findings, but this is not
a replacement for the required unfiltered audit or evidence of a complete
Electron runtime security assessment. No unverified dependency override,
waiver or lockfile edit was performed. The release checklist's zero-audit
gate remains blocked, alongside exact-head full native acceptance and
hands-on platform validation.

No release was uploaded or published.

## Audit remediation and exact remote rebuild

The [scoped parser dependency remediation](enterprise-dependency-gate.md)
cleared the full audit without suppressions. Exact remote candidate
`697db26bcdcb9c099d3e5d2a5d812ab2fc4d64be` (tree
`553f63e6bdf89f74d2449bf4f0a72b99e192ff3f`, epoch 1798175496)
was independently rebuilt three times: 218 files, 126203796 bytes, SHA-256
`c8eeba6eb7fe09faf7aae1b33a5ac0dcc194ae0bae34c7ed6ea5fa3fe9a16203`
all identical. The fresh all-dependency audit reports zero vulnerabilities,
version and 29 dependency license checks pass. An unrelated-directory
extraction verified all files and actual Electron Run-As-Node v24.23.0
passed 72/72 core tests including integrated offline launch with copied
source test file. No native graphical, installer/hardware or public release
validation is claimed.
