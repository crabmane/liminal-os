# Release checklist

For the owner, before a version of LIMINAL OS is tagged or handed to anyone. Nothing here publishes anything: tagging, a GitHub release, uploading a package or sending one to another person is the owner's step alone. Claude never publishes or deploys.

Tick each line for the exact commit being released. A line run on an earlier commit does not count.

## 1. The version

- [ ] `package.json`, both versions in `package-lock.json` and the top `## v…` heading of [BUILD_STATUS.md](BUILD_STATUS.md) say the same version: `node scripts/release-check.js versions`.
- [ ] BUILD_STATUS.md says, for this version, what changed and what was and was not verified.
- [ ] [DREAM_COLONY.md](DREAM_COLONY.md) names this version's milestones and their known issues.

## 2. Checks on the release commit

### Electron

- [ ] GitHub Actions acceptance passed on Windows x64, Linux x64 and ARM64, macOS Intel and Apple Silicon, on the exact commit being shipped. A cancelled or timed-out job does not count.
- [ ] `npm test` passes (only the skip by design), `npm run rehearse` says ok.
- [ ] `npm run accept:ui` passes from source and against the packaged folder (`-- --package <folder>`).
- [ ] `npm run release:audit` passes: explicit online full npm audit of the exact reviewed public lockfile, including development dependencies, reports 0 vulnerabilities with a matching [versioned local receipt](frontier/RELEASE_AUDIT_RECEIPT.md). The Linux x64 exact-head acceptance runs this gate; network errors, timeouts, malformed reports, incomplete coverage, changed lock or any findings fail closed. Only run on approved public dependency metadata. Portable `release:check` stays offline.
- [ ] `npm run release:check` passes: versions agree, the licence audit is clean, [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) is current, and the package built twice gives the same archive byte for byte. The hosted Linux and Windows jobs each run it for their own package.
- [ ] `npm run drill` passes (recovery after kills) and `npm run bench` was run on this commit; [BENCHMARKS.md](BENCHMARKS.md) updated if the numbers moved.

### Godot preview

The four archived Godot exports and their five packaged smoke gates cover the **Godot 2D isometric preview** (`editions/godot`). The workflow also contains separate 3D preview source/launch steps; these do not prove that all three distributable 3D archives have been built, independently reproduced, launched and interacted with on each claimed target. Before any public 3D readiness claim, verify its own exact-candidate packages: checksum, launch, restart and actual interaction in an isolated 3D profile. Keep existing Electron and Godot 2D data out of the test. See the [edition tracks](multiverse/ROADMAP.md#edition-tracks).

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
- [ ] Tag the merge commit `v<version>` and, if wanted, make a GitHub release with the archives from that commit's CI run and their SHA-256 hashes.
- [ ] Publish the exact archive names produced by the packagers (not outer CI artifact ZIPs), and check the public release API's asset SHA-256 digest and byte count match the archived bytes. If a digest is absent the Electron Update Center will say it cannot verify that asset. See [SYSTEM_UPDATE.md](SYSTEM_UPDATE.md); no automatic installation is provided.
- [ ] Keep the previous release's packages for rollback.

Anything unticked goes in the release notes as not verified, in plain words. Do not describe a failed or untested gate as passing. Archive checksums establish matching bytes, not a publisher signature.

## Living Civilization / Beyond the Curtain candidate upgrade checks

This is the focused supplement for the [unpublished source-note snapshot](BUILD_STATUS.md#unpublished-release-note-candidate-living-digital-civilization--beyond-the-curtain).
Every box is intentionally open until recorded on the final candidate. It
does not replace sections 1–5. No version bump, tag, publication or external
account authorization is granted by this checklist.

**Prepare the safe test environment**

- [ ] Stop All in the old build, explicitly stop any Broadcast/OBS sessions,
  model operations and workers, then exit every app/worker. Confirm cleanup
  status; a failed or pending remote cleanup is not success.
- [ ] Use a separate disposable OS account/profile. On Electron export a new
  checksummed backup for each world via Maintenance, and separately copy
  project workspace files (the backup excludes them). Preserve an untouched
  previous-version profile and package and record their version/commit and
  hashes. See [install/restore](INSTALL.md#5-back-up-and-restore).
- [ ] Back up Godot 2D and 3D separately with their own app closed; follow
  [Godot recovery](GODOT-PORT.md) and the [3D profile notes](../editions/godot-3d/README.md).
  Do not point any edition at another edition's live profile, overwrite the
  only backup, copy a live database or remove an active writer lock.
- [ ] Obtain candidate archives from the trusted exact-head build, verify the
  SHA-256 and byte count before extraction, retain normal OS security, and
  unpack in fresh directories beside the old version. A checksum is not a
  publisher signature. Do not download or install merely because a preview
  or Update Center indicator appears.

**Upgrade on copies and validate actual behavior**

- [ ] Electron: open a copied previous-version profile; verify projects,
  task history, crew identity/permissions, saved memory and citations,
  schedule/calendar/conference plans, and layouts. Verify no model, pending
  approval, worker or plugin permission was unexpectedly armed. Record an
  intentional new paused/offline task and note, relaunch, compare actual
  persisted state. Test update metadata verification only when explicitly
  requested; no automatic installation.
- [ ] Electron: exercise explicit Archive/Journal, literal retrieval,
  Council review/denial, Enterprise/CRM and resource evidence using synthetic
  records and no credentials. Verify selected scope/revision, native Cancel
  default, late approval cancellation and Stop All. For the optional
  Broadcast path test panel/session cleanup, bounded literal text and exact
  owner-approved local cosmetics; they must not change tasks, memories,
  world state or stream output. A model/Discord/Docker/MCP live check is
  a separately authorized test, not part of an offline fixture.
- [ ] Godot 2D: verify genuine native map/keyboard/pointer, saved synthetic
  notebook/task and a reviewed portable Retail layout; restart and verify
  that imported review data does not grant access to an Electron profile.
  Godot 3D: verify native walk/collision, physical and conventional routes,
  actual separate-profile notebook, City/annex navigation, optional Curtain
  and Retail scenes, ambience off/on and reduced motion. Follow the existing
  [hands-on 2D](multiverse/HANDS_ON.md) and [3D](city/RELEASE_READINESS.md)
  checklists; source headless and package start tests do not replace these.
- [ ] Radio audibility and shared controls, on exact packages that actually
  include the requested modes: use only original or user-owned audio fixtures.
  Electron Dream Radio local genre queue: select Mallsoft, add two local
  tracks, hear a track, close settings and confirm continued playback,
  switch station and confirm silence until explicit Play. If the separate
  fictional 88.7 mode is present, switch modes and verify no overlapping
  sound. Godot 3D: explicitly Play at the Atrium receiver, walk to Enterprise
  reception and confirm its existing shared player is still audible; Stop
  from that receiver and verify silence. Test offline; record actual output
  device, edition, package and platform. A -80 dB slider position is
  attenuation, not a guaranteed hard mute. Headless playback states do
  not establish audibility.
- [ ] Verify each platform/architecture independently; for any Pi claim,
  test on a physical Pi with low effects and record performance. Use
  [staged integrity](STAGED_RELEASE_CHECK.md) for all twelve exact-head
  consumer archives (5 Electron, 4 Godot 2D, 3 Godot 3D); independently
  repeat each claimed package and review shipped contents. Verify actual
  final signatures/notarization using normal platform trust mechanisms.
- [ ] Live model/embedding/Claude/OpenAI/Gemini, local daemon, streaming
  providers, OBS and network/MCP integrations require separate explicit
  owner approval and real verification. Keep keys, OAuth/config files,
  private local URLs and backups out of chat, Git, screenshots and public
  artifacts; local model daemon may relay data, paid charges may apply,
  consumer AI subscriptions do not imply API access. Use
  [Broadcast setup](civilization/BROADCAST_SETUP.md) and
  [provider boundaries](civilization/BROADCAST_REVIEW_PROVIDER_BOUNDARIES.md);
  no public relay deployment, derived YouTube/Kick review, posting or
  account approval is authorized here.

**Rollback and sign-off**

- [ ] If an upgrade fails or data differs, stop/close candidate and workers;
  preserve its test profile/logs privately for diagnosis. Start the old
  verified package against a fresh copy of the untouched **pre-upgrade**
  profile or restore that version's compatible backup into a new profile.
  Never open the migrated candidate profile in an older build or overwrite
  the sole backup. Restoration intentionally disarms execution; compare
  prior data and permissions before re-enabling anything.
- [ ] Confirm all original settings and expected notes/tasks are readable
  after rollback, and test old package restart. Keep the previous package
  and independent backup until verified upgrade acceptance. Record actual
  hashes, OS/device, selected edition/profile, result and evidence for every
  box, including failures, cancellations and limitations. Independent final
  review and owner approval remain required before any release.

## Independent-build evidence (historical)

Candidate: [`e43276113ceaa8f7b93396b7491c61782cc46892`](https://github.com/crabmane/liminal-os/commit/e43276113ceaa8f7b93396b7491c61782cc46892). The [exact-main run](https://github.com/crabmane/liminal-os/actions/runs/50574022571) exported on Ubuntu 26.04. A separate Debian 13 build used the same SHA-512-pinned Godot 4.8 editor and templates and the repository packers. The CI upload digest was verified before extracting its checksum manifest. Independently rebuilt archives were compared against that manifest.

| Archive | Rebuilt SHA-256 |
| --- | --- |
| Linux x64 | `3a82b48e0ad8cff0d9caf87f43112d191241e28523f10bf729492a2a6c80683e` |
| Linux ARM64 | `39ac86cf2a9275ab89c573b350ad86e466b17296ae082c0b923a77581da3e9df` |
| Windows x64 | `3a967c35bd6afda0a56a6c11a5fb1313b934afce4a3ab15548ea8e79313de5d1` |

The fresh independent Linux x64 extraction also passed the packaged startup and restart rehearsal. The separately built Linux ARM64 and Windows archives were compared, not launched on Debian. This records one candidate's preview evidence only: it does not verify signing, notarization, hands-on installs, physical Raspberry Pi performance or a later commit.

The original macOS archive did **not** match: CI's SHA-256 was `87d346a7dd6531909893bc4bbaa561e2bb9f3059d5bb5499e232dad11433bbef`, while Debian's was `c7434849b4b01af86d00a1b3a83b5af8b97e2f745dd440d3acacccc6013d75b8`. All seven members had the same file bytes and permissions; the editor emitted them in a different order. The packer now sorts the archive entries by name, without changing any contents of the app. Repackaging those two known exports with that rule produced the same archive. This does not retroactively change the CI ZIP above or substitute for CI on a new commit.
