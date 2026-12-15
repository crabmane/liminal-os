# Release checklist

For the owner, before a version of LIMINAL OS is tagged or handed to anyone. Nothing here publishes anything: tagging, a GitHub release, uploading a package or sending one to another person is the owner's step alone. Claude never publishes or deploys.

Tick each line for the exact commit being released. A line run on an earlier commit does not count.

## 1. The version

- [ ] `package.json`, both versions in `package-lock.json` and the top `## v…` heading of [BUILD_STATUS.md](BUILD_STATUS.md) say the same version: `node scripts/release-check.js versions`.
- [ ] BUILD_STATUS.md says, for this version, what changed and what was and was not verified.
- [ ] [DREAM_COLONY.md](DREAM_COLONY.md) names this version's milestones and their known issues.

## 2. Checks on the release commit

- [ ] GitHub Actions green on all three: windows-x64, linux-x64, linux-arm64 (the PR's checks, not an older run). A cancelled or timed-out run is not green.
- [ ] `npm test` passes (only the skip by design), `npm run rehearse` says ok.
- [ ] `npm run accept:ui` passes from source and against the packaged folder (`-- --package <folder>`).
- [ ] `npm audit` reports 0 vulnerabilities.
- [ ] `npm run release:check` passes: versions agree, the licence audit is clean, [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) is current, and the Linux package built twice gives the same archive byte for byte.
- [ ] `npm run drill` passes (recovery after kills) and `npm run bench` was run on this commit; [BENCHMARKS.md](BENCHMARKS.md) updated if the numbers moved.

## 3. On real machines

- [ ] Windows: the ZIP from the windows-x64 run, on the owner's PC: `smoke-windows.ps1 -VerifyOnly` from a clean shell, first launch, relaunch, Save As, no Firewall, UAC or SmartScreen surprise. Record the edition, build and archive hash ([M6-packaging.md](M6-packaging.md)).
- [ ] An upgrade from the previous released version on a copy of a real profile, with a backup taken first. Reopening the same version is not an upgrade test.
- [ ] One real-model task from the window: Command Mode, provider Claude Code (or a local Ollama model with its cloud off), a task that reads, asks to write, is approved, and finishes. This is the last open part of the MVP gate ([E2E_RESULTS.md](E2E_RESULTS.md)).
- [ ] Raspberry Pi 5 (only if the release claims it): the linux-arm64 archive, first launch with effects Low, a worker joined to a colony on another machine ([RASPBERRY-PI.md](RASPBERRY-PI.md), [WORKERS.md](WORKERS.md)).

## 4. Review

- [ ] An independent review of the release diff against [THREAT_MODEL.md](dream-colony/THREAT_MODEL.md), by someone or something that did not write it. [SECURITY_REVIEW.md](dream-colony/SECURITY_REVIEW.md) is a self-review and does not count.
- [ ] Every finding marked open in SECURITY_REVIEW.md is either fixed or accepted in writing by the owner.
- [ ] No secret in the diff or the packages: no keys, tokens, `.env` files or personal paths (`git grep` for the usual shapes, and the packages' file lists in `SHA256SUMS.json`).

## 5. Release (the owner only)

- [ ] Merge the pull request.
- [ ] Tag the merge commit `v<version>` and, if wanted, make a GitHub release with the archives from that commit's CI run and their SHA-256 hashes.
- [ ] Keep the previous release's packages for rollback.

Anything unticked goes in the release notes as not verified, in plain words.
