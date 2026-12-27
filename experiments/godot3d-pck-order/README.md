# NON-SHIPPING experiment: official sorted PCK writer

This is a standalone build-research experiment for the exact runtime payloads
from LIMINAL OS source `d576d2ac2995f8d0eefce4ab5c09a777a7abbc80` (tree
`e7d25a3d2d4a5af4151b96cec1caf6632016c113`). It is not called by any
production build, runtime, update or CI workflow. Do not distribute its outputs
or use this code on user-selected packages. It is not a general PCK tool.
A later runtime change must fail the pinned member manifest; do not regenerate
that manifest automatically. A new independent review is required.

## Why and what changed (only in the experiment)

The existing documented cross-filesystem Godot export-order divergence was
reproduced again. The official 4.8-stable exporter collects the explicit
non-resource include paths in filesystem iteration order, writes file data
in `HashSet` iteration order, and sorts the directory entries afterwards.
See the [official exporter implementation](https://github.com/godotengine/godot/blob/4.8-stable/editor/export/editor_export_platform.cpp).
Sorting Python copying alone cannot control another filesystem's enumeration.

Instead of editing a PCK's physical offsets or patching the pinned engine,
this experiment verifies the exact standalone input members without executing
or mounting them, then uses the official Godot 4.8 [`PCKPacker`](https://docs.godotengine.org/en/stable/classes/class_pckpacker.html)
writer's `pck_start`, `add_file_from_buffer` and `flush` in strictly sorted
ASCII path order. See [official 4.8 writer source](https://github.com/godotengine/godot/blob/4.8-stable/core/io/pck_packer.cpp).
The native writer constructs a fresh format-4 pack; no binary headers or
index bytes are rewritten by our code. It receives exact original validated
member bytes and the resulting payload set is verified again.

The Python verifier accepts only bounded 4.8.0 standalone format-4 packs
with the observed flags, alignment and header layout; 109 exact member paths,
strict ASCII safe relative names, case-fold uniqueness, sorted canonical
path records/zero padding, unencrypted/uncompressed/no-removal flags, exact
nonoverlapping gap-free padded data region, per-member MD5 recalculation and
complete directory at EOF. Full payload SHA-256s/sizes/path set are separately
pinned for the above source in `known_members.json` (manifest SHA-256
`156b3748aca221d90018421e8e5edece9a82610c2714b68ec3343b70d4796324`),
and the two input member dictionaries must match byte-for-byte. MD5 alone
is not authentication. Special files/symlinks/oversized inputs refuse before
reading or invoking Godot. No arbitrary member is extracted to a host path;
the writer receives validated base64 buffers through a fixed scratch manifest
and writes only `canonical.pck` in a new private temporary directory. This
is not a security sandbox against another process acting as the same OS user.
It is deliberately limited to the exact known source. No embedded pack,
encrypted pack, sparse/delta/removal pack, overlay/trailing footer or alternate
format is accepted. Existing release gates remain intact.

## Reproduce on Linux

Use the exact official Godot editor version `4.8.stable.official.6b1d9928d`.
Prepare two ordinary scratch parents on different filesystem types (tested
on ext-family workspace and tmpfs `/tmp`) and a new output directory path.
Do not run this on an existing release artifact. From the repo root:

```sh
mkdir -p /path/to/ext-scratch
python experiments/godot3d-pck-order/export_pair.py \
  --editor /usr/local/bin/godot \
  --out /path/to/ext-scratch/evidence \
  --first-stage /path/to/ext-scratch --second-stage /tmp
python experiments/godot3d-pck-order/repack_experiment.py \
  --editor /usr/local/bin/godot \
  --first /path/to/ext-scratch/evidence/raw0.pck \
  --second /path/to/ext-scratch/evidence/raw1.pck \
  --out /path/to/ext-scratch/evidence/result \
  --first-stage /path/to/ext-scratch --second-stage /tmp
python experiments/godot3d-pck-order/test_experiment.py \
  /path/to/ext-scratch/evidence
```

`export_pair.py` copies the existing reviewed runtime staging seed into two
actual source directory creation histories, uses existing `copy_project`
with its fixed pinned assets/sealed plugin/2D radio parity validation, and
exports with separate fresh HOME/XDG variables; it requires divergent actual
source and staged enumeration and distinct original PCK whole bytes with
the same known members. It never patches the editor. `repack_experiment.py`
requires the same exact pinned payloads from both originals, uses independent
clean writer stages/homes on the supplied filesystem parents and runs a
third writer idempotence pass. Only after all three match does it write two
non-release copies to a new output directory. The test suite uses actual
pack bytes and includes malformed header/version/flags, embedded/trailing
or truncated data, path padding/order/duplicates, bad offsets/overlap/gaps,
nonzero bytes in padding, corrupted MD5, altered payload with recomputed
MD5 (rejects exact SHA-256 set), changed manifest, symlink, FIFO, directory
and oversized input refusal. The experimental outputs are not update assets.

## Verified local result

| Official standalone input/output | Bytes | SHA-256 |
| --- | ---: | --- |
| Original ext-family export | 1,662,628 | `1418a9790f0430270ba68e9612f8b652607323c96fc3cf2f43cc7019a60653ce` |
| Original tmpfs export | 1,662,628 | `5d41cfe957bbcb92052709f01c875633ddbfad16bfd3497f57b3922a8f7fcc89` |
| Official sorted writer ext/tmpfs output and repeat | 1,662,628 | `7c1ec1dac12bc4d64c944bd83c6bde4b576280ba2ae9ca56e7edc67f9a12075c` |

All 109 payload paths, flags, sizes, recalculated MD5s and bytes match,
with 7 Python test methods covering the negative cases above. Both actual
canonical output PCKs passed the external full `smoke_city_navigation.gd --
search` mounted runtime journey and `smoke-package-boundary.py` with the pinned
Linux editor, including the five existing adjacent hostile fixture refusals.
The official writer outputs are byte-identical across both clean staging
filesystems and idempotent, and no experimental script/manifest is inside
the known runtime member set. This is **resource-only** evidence, not native
launcher, installer or code-signing validation.

## Integration is a separate future release gate

Current 3D Linux x64 and Windows x64 presets set `binary_format/embed_pck=true`;
their official export places PCK bytes inside ELF/PE launchers, so this
standalone-only validator deliberately cannot be applied to those launchers.
A reviewed possible future seam is the official non-embedded PCK export
option and exact paired launcher/PCK archive allowlisting, preserving version,
architecture, notices, all sealed-override tests, checksums and native starts.
That would change the distributed layout and requires independent review,
actual official templates, repeat normalized archives across independent
filesystem procedures, native packaged journeys, migration/install and release
verifier updates before it is accepted. Do not append bytes to or edit an
embedded executable or reuse its signature.

The macOS exporter writes the PCK under `Contents/Resources` of the app and
then signs the app ([official 4.8 macOS export source](https://github.com/godotengine/godot/blob/4.8-stable/platform/macos/export/export_plugin.cpp),
`save_pack` and `_code_sign`). The current ZIP normalizer preserves resource
bytes and only handles the existing narrow ad hoc signed-list ordering seam.
Do not swap a resource PCK into an already signed app or reuse its seal;
a future supported build design would need the canonical standalone resource
before a fresh official signing/packaging pass, with actual native signature
verification and notarization when required. This experiment has neither
changed an exporter/preset/template nor produced, modified or signed any
native archive. Stable release and normalized archive reproduction remain open.
