# NON-SHIPPING Linux x64 standalone sidecar experiment

This is a separate, local build experiment on the exact staged
`54d206403b91f974a5ad0831bf363d09d920b5ac` tree
`190f6804566b4c7fc6b4599576522184bfb60c65`. Its City runtime
payloads are identical to the existing [109-member
experiment](README.md)'s pinned source. No shipping package builder,
preset, workflow, native executable bytes, runtime code, signing
procedure, update path, or release gate is changed here. Do not
distribute these outputs or switch a production preset on the strength
of this experiment.

## Procedure

Obtain the **official** Godot 4.8 stable editor and full official
export template archive from the same upstream release already pinned
by the repository's Godot workflows. The Linux script rechecks the
official template archive SHA-512 against the repository pin before
extracting only its `templates/linux_release.x86_64` member. It
checks the editor version exactly. Use ordinary private staging
directories on different filesystem devices (tested ext-family
workspace and tmpfs), with sufficient temporary space. From the
repository root:

```sh
python experiments/godot3d-pck-order/linux_sidecar.py \
  --editor /path/to/Godot_v4.8-stable_linux.x86_64 \
  --templates /path/to/Godot_v4.8-stable_export_templates.tpz \
  --first-stage /path/to/private-ext-scratch \
  --second-stage /path/to/private-tmpfs-scratch \
  --out /path/to/unused-evidence-directory
```

The script stages source twice using the existing pinned asset and
sealed-export staging helper, with opposite directory creation
orders and separate clean HOME/XDG settings. It changes exactly one
supported Godot Linux preset option,
`binary_format/embed_pck=false`, **only in each disposable copy**.
Godot's official `--export-release` then produces the launcher
`Archive01.x86_64` and standalone `Archive01.pck`. The launcher must
be byte-identical to the extracted official release template. The
standalone PCK must pass the existing strict bounded format-4 parser
and the full exact 109-member SHA-256 manifest, not merely its MD5
directory checks. The official `PCKPacker` writer re-emits the validated
member buffers in canonical order before archive creation. No ELF or
PCK header is patched by our code. Both expected output files and only
the three existing pinned license notices go into the same deterministic
ZIP normalizer used by the project. The experiment checks the exact
member names, modes, timestamps and archived payload digests, and both
archives must compare equal byte-for-byte as well as by SHA-256.

The raw and canonical executable archives exist only in the temporary
experiment directories. The resulting output folder holds
`evidence.json` with hashes and test observations, not downloadable
installers. This is not a general-purpose PCK canonicalizer; any
actual change to the known source payload set must fail the exact
manifest gate until independently reviewed. The script rejects a
wrong template archive pin before extracting a template; a symlink
template also refuses before extraction.

## Observed local results

Official Linux template archive SHA-512:
`1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307`.

| Artifact (exact known source) | Bytes | SHA-256 |
| --- | ---: | --- |
| Raw ext-family sidecar | 1,662,628 | `1418a9790f0430270ba68e9612f8b652607323c96fc3cf2f43cc7019a60653ce` |
| Raw tmpfs sidecar | 1,662,628 | `5d41cfe957bbcb92052709f01c875633ddbfad16bfd3497f57b3922a8f7fcc89` |
| Canonical sidecar, both | 1,662,628 | `7c1ec1dac12bc4d64c944bd83c6bde4b576280ba2ae9ca56e7edc67f9a12075c` |
| Official Linux x64 ELF, both | 75,827,976 | `b82e14a8372e07ac58abf333459175bbe2c156e2c66258390dcc7adb4900a535` |
| Five-member normalized ZIP, both | 31,447,838 | `3d52a7807bec2f2ab96a730e6054af84239be89c967183f019b9cd5e3aba02a6` |

Exact ZIP entries were `Archive01.pck`, `Archive01.x86_64` and
`GODOT-COPYRIGHT.txt`, `GODOT-LICENSE.txt`, `LIMINAL-LICENSE.txt`.
This proves same-host ext-family/tmpfs repeat archive determinism with
the tested Python/ZIP implementation and the exact known source;
it does not establish cross-machine or arbitrary source determinism.

For each archive, the test extracted into a new folder, moved the
entire extraction to a differently named folder with spaces, then
launched the actual native official Linux x64 release executable
headlessly from an unrelated working directory containing a malformed
decoy with the same PCK basename. There was no `--main-pack` or
`--path` argument. Native launch and a second fresh launch both exited
0, produced the expected LIMINAL project profile log, and created no
notebook. This verifies the default sibling lookup rather than CWD
lookup in this arrangement. The existing native
`smoke-package-boundary.py` passed unchanged with all five planted
adjacent engine override/default-bus/extension/script fixtures ignored;
it copied the sibling alongside the release executable. Renaming the
sibling PCK without renaming the launcher and substituting a malformed
PCK each exited 1 without the intended project profile. After restoring
the exact sibling bytes a new native launch succeeded.

## Integrity boundary: ordinary launcher accepts a replacement

There is an important **negative security finding**: the ordinary
official release launcher does not authenticate the separately
replaceable sibling against our expected SHA-256. The experiment
intentionally substituted a tiny, entirely inert, locally created
data-only Godot project (one plain Node scene, no scripts, plugins,
network, or business operations) into the disposable extraction. The
unmodified release ELF accepted the valid replacement and produced the
inert project's own profile log rather than the LIMINAL project log.
The exact-known member verifier rejected that pack. This test does not
execute a malicious script, read credentials, change a user's data or
use an untrusted external PCK.

This is an additional integrity surface compared with keeping resource
bytes inside the distributed executable: a separately writable sibling
may be changed without changing the release ELF hash. Exact archive
verification before extraction and exact ELF/PCK verification before
execution are necessary for a sidecar distribution, but the plain
launcher does not enforce that check itself. The existing benign
adjacent-file boundary passing does **not** establish protection from a
valid replaced sibling, a compromised same-user process or an
untrusted writable install directory. A future proposal must address
trusted install permissions, complete package verification and
post-extraction integrity, direct-launch bypass of any wrapper, and
remaining same-user filesystem races. Do not assert a checksum wrapper
solves all these issues. Keep the production embedded format until
these tradeoffs and native archive/restart/device checks are separately
reviewed. No changes are proposed to Windows or macOS signed-app
resources, and no signing or notarization is claimed.

The existing exact-known parser negative suite passed 7/7 and the
3D packaging unit suite passed 19/19 on this tree; the native headless
experiment does not replace graphical interaction, same-profile
restart/recovery, other-platform/device acceptance, or release
authorization. `releaseReady` remains false.
