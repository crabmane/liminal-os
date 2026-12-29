# Release checklist

For the owner, before a version of LIMINAL OS is tagged or handed to anyone. Nothing here publishes anything: tagging, a GitHub release, uploading a package or sending one to another person is the owner's step alone. Claude never publishes or deploys.

Tick each line for the exact commit being released. A line run on an earlier commit does not count.

## 1. The version

- [ ] `package.json`, both versions in `package-lock.json` and the top `## v…` heading of [BUILD_STATUS.md](BUILD_STATUS.md) say the same version: `node scripts/release-check.js versions`.
- [ ] The `[application]` section of `editions/godot/project.godot` has the same unprefixed `config/version` before export. The release collector refuses a mismatch.
- [ ] BUILD_STATUS.md says, for this version, what changed and what was and was not verified.
- [ ] [DREAM_COLONY.md](DREAM_COLONY.md) names this version's milestones and their known issues.

## 2. Checks on the release commit

### Electron

- [ ] GitHub Actions acceptance passed on Windows x64, Linux x64 and ARM64, macOS Intel and Apple Silicon, on the exact commit being shipped. A cancelled or timed-out job does not count.
- [ ] `npm test` passes (only the skip by design), `npm run rehearse` says ok.
- [ ] `npm run accept:ui` passes from source and against the packaged folder (`-- --package <folder>`).
- [ ] `npm run release:audit` passes: explicit online full npm audit, including development dependencies, reports 0 vulnerabilities. The Linux x64 exact-head acceptance runs this gate; network errors, timeouts, malformed reports and any findings fail closed. Portable `release:check` stays offline.
- [ ] `npm run release:check` passes: versions agree, the licence audit is clean, [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) is current, and the package built twice gives the same archive byte for byte. The hosted Linux and Windows jobs each run it for their own package.
- [ ] `npm run drill` passes (recovery after kills) and `npm run bench` was run on this commit; [BENCHMARKS.md](BENCHMARKS.md) updated if the numbers moved.

### Godot preview

The current export and five packaged smoke jobs cover the **Godot 2D isometric preview** (`editions/godot`) only. They do not package or validate the planned 3D edition. Before any public 3D readiness claim, verify its own exact-candidate packages on each claimed target: checksum, launch, restart and an actual interaction in an isolated 3D profile. Keep existing Electron and Godot 2D data out of the test. See the [edition tracks](multiverse/ROADMAP.md#edition-tracks).

- [ ] Godot export passed on the exact commit, including the repeat-export checksum comparison.
- [ ] The exact commit's five packaged smoke jobs passed: Windows x64, Linux x64 and ARM64, macOS Intel and Apple Silicon. These verify archive integrity before extraction and start the actual builds. They are not a test of interactive installation.
- [ ] A separate machine, best of all a person's own computer ([steps](REPEAT_A_BUILD.md)), reproduced the archives for the same commit using the pinned editor, templates and repository packaging scripts. Check the GitHub Actions artifact metadata for the exact head, verify the downloaded artifact digest before extraction, then compare the rebuilt ZIPs with the corresponding SHA-256 entries in the CI manifest. Record mismatches as failures even if the app launches. See the historical evidence below; do not substitute it for a new commit's result.
- [ ] The independent review covers what ships inside the Godot package, including whether diagnostic/test scripts and override files are appropriate in distribution. Record the decision and any outstanding findings.

## 3. On real machines

### Electron

- [ ] Windows: the ZIP kept by the windows-x64 run (artifact `windows-x64`), on the owner's PC: `smoke-windows.ps1 -VerifyOnly` from a clean shell, first launch, relaunch, Save As, no Firewall, UAC or SmartScreen surprise. Record the edition, build and archive hash ([M6-packaging.md](M6-packaging.md)).
- [ ] An upgrade from the previous released version on a copy of a real profile, with a backup taken first. Reopening the same version is not an upgrade test.
- [ ] One real-model task from the window: Command Mode, provider Claude Code (or a local Ollama model with its cloud off), a task that reads, asks to write, is approved, and finishes. This is the last open part of the MVP gate ([E2E_RESULTS.md](E2E_RESULTS.md)).
- [ ] Raspberry Pi 5 (only if the release claims it): the linux-arm64 archive, first launch with effects Low, a worker joined to a colony on another machine ([RASPBERRY-PI.md](RASPBERRY-PI.md), [WORKERS.md](WORKERS.md)).

### Godot preview

Test on an otherwise clean OS account or disposable test machine, never on the only copy of a working profile. These previews are portable archives, not installers. [What only a person can check](multiverse/HANDS_ON.md) goes through the preview page by page.

- [ ] Record edition, candidate commit, archive checksum, OS version, hardware architecture, and any OS security prompt. Check Windows x64, Linux x64 and ARM64, macOS Intel and Apple Silicon individually. A physical Raspberry Pi is separate from a generic Linux ARM64 runner.
- [ ] Extract to a fresh directory and launch with normal platform security enabled. Verify the mall, keyboard and pointer navigation, and write a synthetic Archive note. Close and reopen, check the note and one completed offline Workbench task, and check that nothing runs automatically.
- [ ] Make a private backup of a disposable **previous-version** profile while every app and worker is closed. Open a copy with the candidate and check the prior note, task history and settings. Test rollback by restoring the untouched previous-version backup to a test profile and opening it with that version. Do not open the candidate's modified profile in an older build or replace the only backup.
- [ ] Record signing and trust separately. Windows previews are unsigned; macOS preview ad hoc seals are not Developer ID signatures or notarization. Do not disable SmartScreen or Gatekeeper to record a passing result. For a public signed release verify the actual final bytes and normal trust path on target devices.

## 4. Review

- [ ] An independent review of the release diff against [THREAT_MODEL.md](dream-colony/THREAT_MODEL.md), by someone or something that did not write it. [SECURITY_REVIEW.md](dream-colony/SECURITY_REVIEW.md) is a self-review and does not count.
- [ ] Every finding marked open in SECURITY_REVIEW.md is either fixed or accepted in writing by the owner.
- [ ] No secret in the diff or the packages: no keys, tokens, `.env` files or personal paths (`git grep` for the usual shapes, and the packages' file lists in `SHA256SUMS.json`).

## 5. Release (the owner only)

- [ ] Merge the pull request.
- [ ] Once only: in the repository's Settings, under Environments, make `release` and name yourself as its only required reviewer. "Publish a release" refuses without it.
- [ ] `docs/releases/v<version>.md` is in that commit and says what this version is, what changed, and what was not verified.
- [ ] The Linux, Windows, macOS and Godot runs of that commit on main are finished. If the merge changed no Godot file, start "Godot preview builds" by hand on main while that commit is still its newest.
- [ ] On the Actions page run "Publish a release" on main, type the version, and approve it when it asks. It takes the archives those runs made and tested, checks them again, makes the tag `v<version>` and publishes them with `SHA256SUMS.txt`. Do not make the tag by hand: it refuses a tag that is already there.
- [ ] Publish the exact archive names produced by the packagers (not outer CI artifact ZIPs), and check the public release API's asset SHA-256 digest and byte count match the archived bytes. If a digest is absent the Electron Update Center will say it cannot verify that asset. See [SYSTEM_UPDATE.md](SYSTEM_UPDATE.md); no automatic installation is provided.
- [ ] Keep the previous release's packages for rollback.

Anything unticked goes in the release notes as not verified, in plain words. Do not describe a failed or untested gate as passing. Archive checksums establish matching bytes, not a publisher signature.

## Independent-build evidence (historical)

Candidate: [`e43276113ceaa8f7b93396b7491c61782cc46892`](https://github.com/crabmane/liminal-os/commit/e43276113ceaa8f7b93396b7491c61782cc46892). The [exact-main run](https://github.com/crabmane/liminal-os/actions/runs/50574022571) exported on Ubuntu 26.04. A separate Debian 13 build used the same SHA-512-pinned Godot 4.8 editor and templates and the repository packers. The CI upload digest was verified before extracting its checksum manifest. Independently rebuilt archives were compared against that manifest.

| Archive | Rebuilt SHA-256 |
| --- | --- |
| Linux x64 | `3a82b48e0ad8cff0d9caf87f43112d191241e28523f10bf729492a2a6c80683e` |
| Linux ARM64 | `39ac86cf2a9275ab89c573b350ad86e466b17296ae082c0b923a77581da3e9df` |
| Windows x64 | `3a967c35bd6afda0a56a6c11a5fb1313b934afce4a3ab15548ea8e79313de5d1` |

The fresh independent Linux x64 extraction also passed the packaged startup and restart rehearsal. The separately built Linux ARM64 and Windows archives were compared, not launched on Debian. This records one candidate's preview evidence only: it does not verify signing, notarization, hands-on installs, physical Raspberry Pi performance or a later commit.

The original macOS archive did **not** match: CI's SHA-256 was `87d346a7dd6531909893bc4bbaa561e2bb9f3059d5bb5499e232dad11433bbef`, while Debian's was `c7434849b4b01af86d00a1b3a83b5af8b97e2f745dd440d3acacccc6013d75b8`. All seven members had the same file bytes and permissions; the editor emitted them in a different order. The packer now sorts the archive entries by name, without changing any contents of the app. Repackaging those two known exports with that rule produced the same archive. This does not retroactively change the CI ZIP above or substitute for CI on a new commit.
