# Windows portable package and release checks

This build is an **unsigned, portable Windows folder**. Keep all files together; do not copy individual DLLs or just the EXE. Packaging only uses the pinned, installed Electron distribution. It does not create an installer, code-sign, auto-update, download dependencies, publish, or touch an existing user profile.

## Use a packaged copy

1. Extract the entire release folder to a location you control.
2. In PowerShell, run `powershell -NoProfile -File .\smoke-windows.ps1 -VerifyOnly` from the extracted folder. This verifies the shipped files against the SHA-256 manifest without launching anything. Compare the ZIP hash against a value obtained independently from the trusted maintainer when available. The included manifest detects file changes but is not publisher authentication.
3. Double-click **Launch LIMINAL OS.cmd**. You don't need Node.js to run a packaged copy. Windows may warn that this release is unsigned; only run code from a source you trust. Do not disable Windows security to run it.

The folder can move independently of profiles. By default the app uses its normal Windows local Electron user-data directory; it does not carry your profile on a removable drive. Git and Ollama are optional external programs for the corresponding features, not included in the package. The offline rehearsal needs neither.

## Build from the source kit

1. On native Windows, install Node.js 24 for the architecture that should be packaged. Open a terminal at the source folder. Run `npm ci` there to install the pinned npm dependencies if they are not present; this normal npm setup may need internet. Run `npx --no-install electron --version` once to ensure the pinned Windows binary has been downloaded, then run `npm test`.
2. Run `node scripts/package-win.js`. It checks the source manifest and lockfile, installed Windows Electron version, and PE machine architecture. It copies only the Electron runtime and allowlisted application runtime files into a fresh `release\LIMINAL-OS-Closing-Shift-<version>-win-<architecture>` directory. It drops the stock Electron default app, app tests, development dependencies, source-control data and saved profiles. The builder refuses to overwrite an existing same-version output.
3. Run `node scripts/package-win.js --verify .\release\LIMINAL-OS-Closing-Shift-<version>-win-<architecture>` to check the exact file set and SHA-256 digests again.
4. After the native smoke below, compress the entire versioned folder into a fresh ZIP with Windows Explorer. Use `Get-FileHash -Algorithm SHA256 -LiteralPath <zip-path>` to calculate the ZIP digest. Before sharing, extract a second copy elsewhere and recheck the file manifest. Keep the hash in release notes or another independently trusted place.

## Native launch, persistence and upgrade smoke

Close any other running LIMINAL OS windows. In the tested portable folder run:

```powershell
powershell -NoProfile -File .\smoke-windows.ps1
```

The script verifies checksums, generates a clean temporary profile, opens the tested package, and waits for a LIMINAL OS window and its database. In the window claim a sample and run the offline rehearsal; open its receipt. On the second launch, verify **that same sample and receipt** return. Verify the map, workshop panels, and interactions before confirming the prompts. No normal user profile is seeded by this test. A successful run cleans the temporary test profile; failures preserve it for diagnosis.

For an actual version-to-version test with an earlier verified portable version of the same architecture:

```powershell
powershell -NoProfile -File .\smoke-windows.ps1 -PreviousPackage 'C:\path\to\old-portable'
```

Seed and inspect the sample in the older version. The second launch is the current version on the same isolated profile. Compare data and receipts; test new functionality separately. Keep an exported backup and preserve the previous package for rollback. If running on the real profile afterward, do not assume future schema downgrades are supported; restore an approved backup into a new profile instead.

## Release gate and scope

- Linux tests verify packaging/copy rules with a synthetic PE fixture and verify tamper detection. They do not create or authenticate the actual Electron distribution.
- The cross-assembled Windows x64 build was checked against the pinned official Electron distribution and its file manifest. A Windows release remains pending until native launch, reopen, and upgrade are observed. Nothing is signed or published by this kit.
- For each native run record Windows edition/build, architecture, app/Electron versions, archive SHA-256, first launch/reopen result, previous release tested, any warnings, and remaining blockers. Do not mark upgrade passed when only the same version was reopened.
