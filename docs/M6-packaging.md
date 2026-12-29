# Windows portable package and release checks

This build is an **unsigned, portable Windows folder**. Keep all files together; do not copy individual DLLs or just the EXE. Packaging only uses the pinned, installed Electron distribution. It does not create an installer, code-sign, auto-update, download dependencies, publish, or touch an existing user profile.

## Use a packaged copy

1. Extract the entire release folder to a location you control.
2. In PowerShell, run `powershell -NoProfile -ExecutionPolicy Bypass -File .\smoke-windows.ps1 -VerifyOnly` from the extracted folder. This verifies the shipped files against the SHA-256 manifest without launching anything. A stock Windows 11 refuses to run any script file, this one included, so the command carries `-ExecutionPolicy Bypass`: it applies to that one command and changes no setting on the PC. Compare the ZIP hash against a value obtained independently from the trusted maintainer when available. The included manifest detects file changes but is not publisher authentication.
3. Double-click **Launch LIMINAL OS.cmd**. You don't need Node.js to run a packaged copy. Windows may warn that this release is unsigned; only run code from a source you trust. Do not disable Windows security to run it.

To use this PC as a worker for a colony on another computer, run `liminal-worker.cmd join LW1.…` once and `liminal-worker.cmd run` from the folder (make the code in that colony's Relay Tower; see `WORKERS.md` in a source checkout). Windows Firewall may ask before the colony's own link listens on a network address.

The folder can move independently of profiles. By default the app uses its normal Windows local Electron user-data directory; it does not carry your profile on a removable drive. Git and Ollama are optional external programs for the corresponding features, not included in the package. The offline rehearsal needs neither.

## Build from the source kit

1. On native Windows, install Node.js 24 for the architecture that should be packaged. Open a terminal at the source folder. Run `npm ci` there to install the pinned npm dependencies if they are not present; this normal npm setup may need internet. Run `npx --no-install electron --version` once to ensure the pinned Windows binary has been downloaded, then run `npm test`.
2. Run `node scripts/package-win.js`. It checks the source manifest and lockfile, installed Windows Electron version, and PE machine architecture. It copies only the Electron runtime and allowlisted application runtime files into a fresh `release\LIMINAL-OS-Closing-Shift-<version>-win-<architecture>` directory. It drops the stock Electron default app, app tests, development dependencies, source-control data and saved profiles. The builder refuses to overwrite an existing same-version output.
3. Run `node scripts/package-win.js --verify .\release\LIMINAL-OS-Closing-Shift-<version>-win-<architecture>` to check the exact file set and SHA-256 digests again.
4. After the native smoke below, run `node scripts/release-check.js archive .\release\LIMINAL-OS-Closing-Shift-<version>-win-<architecture>`. It checks every file once more, writes the ZIP next to the folder and prints its SHA-256 digest; the same commit gives the same bytes with the same Node.js release on the same kind of processor. It fails and names the files when the checkout rewrote line ends; package from a fresh clone then. `Get-FileHash -Algorithm SHA256 -LiteralPath <zip-path>` gives the digest again. Before sharing, extract a second copy elsewhere and recheck the file manifest. Keep the hash in release notes or another independently trusted place.

## Native launch, persistence and upgrade smoke

Close any other running LIMINAL OS windows. In the tested portable folder run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\smoke-windows.ps1
```

As above, `-ExecutionPolicy Bypass` covers this one command only. The script verifies checksums, generates a clean temporary profile, opens the tested package, and waits for a LIMINAL OS window and its database. In the window claim a sample and run the offline rehearsal; open its receipt. On the second launch, verify **that same sample and receipt** return. Verify the map, workshop panels, and interactions before confirming the prompts. No normal user profile is seeded by this test. A successful run cleans the temporary test profile; failures preserve it for diagnosis.

For an actual version-to-version test with an earlier verified portable version of the same architecture:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\smoke-windows.ps1 -PreviousPackage 'C:\path\to\old-portable'
```

Seed and inspect the sample in the older version. The second launch is the current version on the same isolated profile. Compare data and receipts; test new functionality separately. Keep an exported backup and preserve the previous package for rollback. If running on the real profile afterward, do not assume future schema downgrades are supported; restore an approved backup into a new profile instead.

## Release gate and scope

- Linux tests verify packaging/copy rules with a synthetic PE fixture and verify tamper detection. They do not create or authenticate the actual Electron distribution.
- The cross-assembled Windows x64 build was checked against the pinned official Electron distribution and its file manifest. A Windows release remains pending until native launch, reopen, and upgrade are observed. Launch and reopen of v0.26.1 and v0.26.2 were observed on a Windows 11 Home PC on 2026-12-13 with the window-only check, and on v0.26.2 the self-check command above ran there as written; an upgrade from an earlier version has not been observed. Nothing is signed or published by this kit.
- For each native run record Windows edition/build, architecture, app/Electron versions, archive SHA-256, first launch/reopen result, previous release tested, any warnings, and remaining blockers. Do not mark upgrade passed when only the same version was reopened.

## Recover a selected world's backup

Since Project Infinity phase 2 the app makes backups on the **Time Machine** page, as one file that can be sealed: [Backups and the Time Machine](infinity/BACKUPS.md). What follows describes the folders earlier versions made under **Maintenance**; they still restore. Such a backup is a `liminal-world-backup-…` folder. Keep the entire folder together and private: notes, receipts, local sample content and Studio evidence are not encrypted by the backup.

The new format includes the selected world's workflow/receipt database, its allowlisted sample files and any initialized Staff Tower, housing and ecosystem databases. It captures SQLite state through standalone snapshots (including committed data still in the WAL), not by copying live database files and sidecars. It does not copy the multiverse catalogue, other worlds, imported cross-world summaries (bound to the original world identity), raw session transcripts, arbitrary external files, or in-memory model/worker capabilities. Export refuses oversized or redirected inputs. It is a selected-world snapshot, not a whole-computer backup.

To recover a backup you created, close the app. With Node.js 24 installed, open PowerShell in the source checkout and run:

```powershell
node scripts/restore-backup.js 'C:\Backups\liminal-world-backup-EXAMPLE' 'C:\Backups\Liminal-Recovery'
$env:LIMINAL_2D_PROFILE = 'C:\Backups\Liminal-Recovery'
npm start
```

Replace both paths with your own. The parent of the destination must already exist; the destination itself must not. Launch with that variable only from the recovery terminal. A trusted portable copy can also use this recovered profile by launching its bundled Windows script from that same terminal. Close that terminal or run `Remove-Item Env:LIMINAL_2D_PROFILE` to return to the normal profile on the next launch.

Restore verifies the listed file checksums, their project scope, and database integrity. It opens the recovered world separately as a default world with dispatch paused and queued Night Shift jobs cancelled. There is no automatic replay, merge, or change to the original world. A later action needs fresh approval. Since v0.41.0 a backup also carries the AI harness (`harness/harness.db`). Its layout must match the one this version would make and every project folder must be a plain name, or nothing is written; a restored colony starts disarmed (unfinished tasks cancelled, approvals void, remote models, plugins, checks and workers off) and its project workspaces start empty. Older version-1 workflow-only backups are supported and cannot restore side stores they never captured. Only restore backups you recognize and control; SHA-256 here detects accidental changes, not a maliciously rewritten manifest or an untrusted publisher.

## Windows CI vs. acceptance

The Windows-hosted workflow (`.github/workflows/windows.yml`) runs on every push and pull request to main: the locked dependency install, the tests, the rehearsal, `npm run accept:ui` (walking, the check, export with a stubbed Save As, receipt reopen and the other window checks, in the real Electron window), `npm run accept:native` (Export patch through the real Windows Save As dialog, in the development Electron on the same sources), portable assembly and manifest verification, then `npm run accept:native` once more against the packaged build, which first checks that the app it started is the copy inside the package. Its window-only probe checks that the portable binary opens and reopens on the same disposable profile if a desktop session is available. Its last step takes the self-check command from this file as shipped in the package and runs it in Windows PowerShell under a process execution policy of Restricted, which stands in for a stock PC; the same step first shows that the command is refused there without `-ExecutionPolicy Bypass`. CI does not exercise the manual prompts of the full smoke, hand feel, or an upgrade from an earlier version. Treat CI as unverified until GitHub records a run on the exact commit.
