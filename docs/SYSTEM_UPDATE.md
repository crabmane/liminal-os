# Electron System Update Center (manual)

For other editions see [Godot 2D](../editions/godot/UPDATE_CENTER.md) and [Godot 3D](../editions/godot-3d/README.md).

Open **Desktop → System Update Center**, the Midnight District, Maintenance, or the Technology District’s Network Operations Center in the Infinite City. System Diagnostics still opens Maintenance. The checker also links to Time Machine, Relay Tower and Staff Tower. The current installed edition/version/platform/architecture are shown. There is no background check, auto-download, installer, auto-restart or auto-publish workflow. Existing offline use remains the default.

1. **Check official GitHub release**, followed by approval in the native Cancel-default confirmation dialog, explicitly requests public metadata from `https://api.github.com/repos/crabmane/liminal-os/releases/latest` with no authentication, cookies, profile data, project files or prompts. Ordinary GitHub/network service metadata such as your IP address may be visible. TLS certificate verification is explicitly required even if the ambient Node.js setting defaults to insecure verification. The request has an eight-second overall deadline and 1 MiB response cap, and does not follow redirects or retry automatically. A missing public stable release (HTTP 404) offers nothing; drafts, prereleases, unknown tag shapes, invalid responses and unavailable network states never offer an update. The source may be ahead of published stable versions without needing a downgrade.

   After confirmation the Security Center logs the destination `api.github.com:443`, purpose, outcome, elapsed time and bytes received. It omits the release notes, address path and archive name. Cancelling the confirmation leaves no network entry.

2. The checker only offers a newer stable (`vMAJOR.MINOR.PATCH`) release with the exact existing Electron package name, size and official browser download URL for your platform:

   | Platform | Package |
   | --- | --- |
   | Windows x64 | `LIMINAL-OS-Closing-Shift-<version>-win-x64.zip` |
   | Linux x64 | `LIMINAL-OS-Closing-Shift-<version>-linux-x64.tar.gz` |
   | Linux ARM64 | `LIMINAL-OS-Closing-Shift-<version>-linux-arm64.tar.gz` |
   | macOS Intel | `LIMINAL-OS-<version>-macos-x64.zip` |
   | macOS Apple Silicon | `LIMINAL-OS-<version>-macos-arm64.zip` |

   The checker does not substitute a Godot package, source snapshot, another architecture, or outer Actions ZIP. Release notes are third-party text displayed literally, truncated if needed, not HTML, commands, or trusted instructions. Copy the official release/asset URL into your own browser to obtain an archive manually. This app follows no external link itself.

3. If GitHub returns an asset `digest` in the documented form `sha256:<64 hex>` ([GitHub REST release metadata](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)), the Update Center presents the expected hash and offers **Choose downloaded archive and verify SHA-256**. Choose the exact archive filename via the native dialog, not an extracted folder. The app reads that one selected file locally, without uploading or extracting it. It compares the byte count and a streamed SHA-256 hash with the checked release asset; symbolic-link file entries (when selected as such), changed files, mismatched names/sizes/hashes, expired release checks, malformed or missing digests and unsupported files do not produce a match. A hard-linked regular file may match, and this does not prove that parent directories contain no aliases. The two-minute read deadline is checked between bounded reads; an individual stalled filesystem operation (for example on a network drive) can take longer. A check ID expires after one hour; check again if necessary. The expected digest comes from the checked release, not from the renderer or your input. No arbitrary filesystem path can be submitted to the operation.

   A match establishes that the selected bytes matched the public release metadata **at verification time**. It is not independent publisher authentication, a signature, notarization, or proof of safety. If GitHub has no digest, the built-in verifier is unavailable; use a separately verified release checksum manually and don't assume a local hash alone proves integrity. No package is installed by this tool.

4. Choose **Open Time Machine** and back up each world. Verify the backup and save any skipped files separately. Close the app and workers before copying the original profile to a private folder.

## Verification scope

On 24 December 2026 a separate public latest-release endpoint request returned HTTP 404; the actual Node direct HTTPS check in the development sandbox returned offline. No public stable update or live in-app network success was established. Source unit tests exercise bounded fixed-origin HTTP handling with transport fixtures, exact edition and platform/package matching, stable/current/ahead/no-release status, malformed metadata, release notes, missing digest, and real local-file hash verification/refusal. Renderer tests open the physical district and desktop shortcuts and invoke the actual main-owned service with release-response fixtures and local bytes. These tests do not publish releases or download real packages. Hosted native/package validation, real public release availability, native dialogs on physical devices, signature/notarization and hands-on upgrade/rollback are independent release gates. A source implementation is not evidence of a currently published update.

The packaged Electron UI acceptance script also opens the actual Desktop and Maintenance Update Center routes without contacting GitHub. It verifies the packaged version, platform and architecture shown through real IPC, the fixed release URL, no offered archive until a check, refusal of an unapproved check or a forged verification ID, and cancellation of the native confirmation via a dialog stand-in. A renderer boolean alone cannot authorize a network request; the main-owned confirmation defaults to refusal and holds the single-flight lock until resolved. This rehearsal is pending native CI; a syntax check is not a native pass. It deliberately does not test a live release lookup or native archive picker.
