# System Update Center — Godot 2D source preview

Open **Nexus → Comfort and display → System Update Center** (the local Atrium opens Comfort and display too). Merely opening the page sends nothing. **Check official release** makes one unauthenticated HTTPS GET to the fixed official [GitHub latest public release endpoint](https://docs.github.com/en/rest/releases/releases#get-the-latest-release) for `crabmane/liminal-os`. The response is bounded to 128 KiB, the request times out after eight seconds, redirects and compressed responses are not accepted, and TLS uses the normal trusted client certificates. GitHub receives your usual network metadata and a generic app user-agent, not your profile, project, notes, files, model keys or agent data. Closing the page cancels a pending request; no automatic polling takes place. Results are held in memory. Network, rate-limit, invalid response and no-release states are not represented as "up to date."

The build version comes from `application/config/version` in this edition's `project.godot`. This source preview starts with explicit version `0.48.1`, matching the existing project version at its introduction, not a claim that a Godot release was published. **When preparing a new official version**, update that setting before exporting and testing the package; verify it in the actual running export and use the corresponding stable GitHub release tag, explicitly prefixed with `v` (e.g. `v0.48.2`). The local project setting is unprefixed. Do not infer a stable version from an Actions run ID, branch, timestamp, platform OS version or Electron's installed version. Versions compare by their three numeric components; prereleases, suffixes and arbitrary tags are refused. The endpoint reports GitHub's designated latest stable release, not a search of all past tags.

Archive compatibility requires the exact documented 2D archive name attached to a published stable Release as an uploaded asset, positive bounded size and exact official asset URL. Names are:

- `LIMINAL-OS-Godot-windows-x64.zip`
- `LIMINAL-OS-Godot-linux-x64.zip`
- `LIMINAL-OS-Godot-linux-arm64.zip`
- `LIMINAL-OS-Godot-macos.zip` (the documented Universal 2 export)

Other platforms and architectures, Electron, 3D, CI artifacts, drafts, prereleases, wrong or duplicated assets, and invalid digest metadata do not offer a compatible update. The existing Actions preview artifacts are **not** public Release assets. No new release workflow is created. Release notes are untrusted publisher text; the page renders them as a bounded quoted label, without interpreting commands or opening embedded links.

An available result only means the metadata names a newer matching archive. **No file has been downloaded or verified; no installer, extraction, execution, restart, overwrite, or profile change is implemented.** A digest, if one is reported by GitHub, is displayed as metadata, not a verification receipt. The separate explicit browser button opens only the repository's official releases page or a validated stable tag page, never a response-supplied arbitrary URL or a direct download.

## Manual upgrade and rollback

1. Review the current [Godot port and recovery guide](../../docs/GODOT-PORT.md).
2. From **Comfort and display → Make a local recovery copy**, save a private backup. Keep an untouched copy of both your old build and profile. Check it with the existing recovery-copy inspector.
3. If a matching official package is actually published and you choose to obtain it, verify its official checksum and provenance independently. For the existing **CI preview** format only, the repository guide documents `python3 editions/godot/tests/verify_godot_release.py FOLDER --manifest-sha256 DIGEST`, using the independently shown checksum-list digest. This is a transport integrity check; it is not signing, notarization, an independent reproducible build, or protection from a compromised publisher.
4. Extract into a different empty folder, never over the running program. Follow operating-system trust prompts; do not disable Gatekeeper, code signing checks or other protections.
5. Test with a disposable profile first. To roll back, close all instances and workers, use the retained old build and a compatible backup from before the update. A newer profile may not downgrade safely. Do not remove a live writer lock or overwrite your only good profile.

## Shared service and 3D

`src/update_checker.gd` is a self-contained Godot Node with a pure parser, no Station or Profile imports, and one fixed transport endpoint. The 3D edition's `../godot-3d/update_checker.gd` is a byte-identical source copy because Godot exports each separate project root. Change the canonical 2D file, copy it into the 3D root, and run `cmp editions/godot/src/update_checker.gd editions/godot-3d/update_checker.gd`; the existing 3D Linux smoke also enforces equality. The 3D edition opens its actual Mall Directory's System Update Center and checks release metadata only. It has no documented published stable archive-name contract, so the shared checker never offers a 3D archive. Define and verify exact 3D platform/architecture asset names and test source and packaged behavior before ever enabling a compatible offer. Do not use the 2D ZIP as a 3D update or auto-download code through the CORE observer.

## Verification

`godot --headless --path editions/godot --script res://tests/update_center_smoke.gd` checks actual request configuration without sending a network request; validates stable version ordering, exact release/asset metadata, mismatches and malformed responses, and exercises the real Comfort page with an injected deterministic metadata fixture. The fixture clicks check, cancel, return/reopen, and renders no-release and matching-archive metadata; the profile is unchanged. There is no live API, browser, install, native graphical or real-device validation in this source test.
