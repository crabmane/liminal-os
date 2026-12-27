# Infinite City | original modular architecture starter kit

Four reusable **real Blender meshes** for the existing LIMINAL OS 3D world.
These are source assets, not yet loaded by the runtime, and bring no application
authority, executable scripts, live status, employees, or plugin permissions.

## Assets

![Actual Blender render of the kit](preview.jpg)

| Stable asset ID | Nominal footprint (m) | Triangles | Purpose / limitation |
|---|---:|---:|---|
| CITY_OfficeTower | 12 × 12 | 3,552 | Stepped concrete tower, punched window rhythm, lobby glazing; solid shell |
| CITY_HotelFacade | 12 × 12 | 1,848 | Low-rise liminal hotel, ballroom-like entrance canopy, warm lamps; solid shell |
| CITY_SubwayEntrance | 6 × 8 | 516 | Covered open entrance, balustrades and twelve descending stair treads; requires a receiving scene foundation opening |
| CITY_StreetModule | 4 × 8 | 324 | Repeatable sidewalk, road edge, paving joints, drain, bollards and streetlight |

The asset language combines Japanese brutalism, subdued PS1/PS2-era concrete and
glazing, and softly lit liminal commercial interiors. All geometry and material
palettes are authored in `build_kit.py` from simple low-poly forms. No downloaded
models, fonts, textures, audio, or other external assets are used. The lamps use
a small material emission treatment, not a simulated operational status.

## Files and import conventions

- `generated/city-kit.blend`: editable compressed Blender 4.3.2 scene; one named
  collection and mesh per asset, materials named `CITY_*`. The meshes are spaced
  apart on the X axis for editing; moving them back to the origin does not alter
  any local vertices.
- `generated/*.glb`: glTF 2.0 geometry and materials, one asset per file at local
  origin, no external textures, cameras, animation, or remote references.
- `generated/manifest.json`: versioned asset metadata, exact per-file byte count
  and SHA-256, palette, geometric bounds, triangle counts and suggested local
  simple collision boxes.
- Meter scale; 1 m grid; Blender +Z up, −Y front. Default glTF export maps
  Blender coordinates `(x,y,z)` to glTF `(x,z,-y)`; +Y up, +Z front.
- GLB meshes contain no physics nodes. The manifest supplies conservative
  Blender-space local AABBs. Convert both center and size to the engine's
  coordinate basis. The building shells are collision-blocked and not modeled
  interiors. The subway model descends below its origin; reserve a compatible
  cutout, validate collision and connect it to a real destination before
  enabling any traversal.
- No asset or manifest declares a functional tool or app permission. Use only
  validated world registration and original application interfaces; assigning
  real services, interiors and roles remains a separate implementation task.

## Reproduce and validate

Use Blender 4.3.2 and Python 3.10+ from a clean checkout. Example from repo root
(using fresh, separate output directories):

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python assets/city/build_kit.py -- --output /tmp/city-kit-a
blender --background --factory-startup --python-exit-code 1 \
  --python assets/city/build_kit.py -- --output /tmp/city-kit-b
python3 assets/city/validate_kit.py /tmp/city-kit-a --compare /tmp/city-kit-b
blender --background --factory-startup --python-exit-code 1 \
  --python assets/city/validate_blender.py -- /tmp/city-kit-a
# Optional real geometry render; no rendering claims about the game.
blender -t 4 --background --factory-startup --python-exit-code 1 \
  --python assets/city/render_preview.py -- \
  /tmp/city-kit-a/city-kit.blend /tmp/city-kit-preview.jpg
```

The standalone validator checks GLB header/buffer ranges, actual binary
positions and indices, triangle counts, bounds, origin, IDs, footprint,
collision metadata, material names, digest and file size. Run `python3 -m unittest discover -s assets/city -p test_validate_kit.py` for integrity regressions. The Blender validator
checks the editable collection geometry and imports each GLB into a fresh
scene to verify actual imported mesh counts, bounds, IDs and materials.

### Verified source evidence

Blender 4.3.2 headless on Linux x64 generated both kits. All four GLBs and their
manifest matched byte-for-byte across those two independent output directories.
All four passed standalone binary validation and Blender reimport; five integrity regression tests passed (including corrupt bytes, invalid path, invalid footprint and symlink). The
editable .blend was opened and its geometry checked; the .blend bytes are
not claimed reproducible across runs. The optional preview is a real render
of these meshes arranged for documentation. This establishes local authoring
and file integrity only. No live game import, native package compatibility,
collision engine behavior, measured FPS, scene streaming, or remote asset
loading is inferred from it. Repository source regression on the parent source
commit 1ab4972 with these asset-only files: 593/613 pass, one designed skip,
19 unchanged host Discord AF_UNIX EPERM failures; offline rehearsal passed.

The kit and its source are original LIMINAL OS contributions under the
repository's existing MIT license. Preserve attribution/license when
redistributing.

### Optional Blender-to-Retail consistency receipt

For the trusted original kit, Blender 4.3.2 can emit a compact,
versioned, unsigned data receipt after the existing full byte validator,
actual editable-library checks and clean GLB reimports succeed:

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python assets/city/validate_blender.py -- assets/city/generated --receipt
```

Copy only the compact JSON following `CITY_KIT_BLENDER_RECEIPT ` from
stdout. No output file is written by this optional mode. The original
command without `--receipt` still performs its previous checks. Only
run this developer command in the reviewed source checkout with the
trusted original kit; opening arbitrary .blend files is not a supported
workbench operation.

In Godot 3D, open Retail → Bundled City Kit (physical counter or
conventional directory) and choose **Paste Blender receipt**. The desk
compares all four asset IDs, actual byte sizes and SHA-256 pins, triangle
counts, sorted material names, and asset-local metre bounds against a
fresh passive decode of the four existing bundled original GLBs. Both
editable-library and imported values must agree; meter-space bounds
are encoded as canonical signed micrometre strings in glTF/Godot
X,Y,Z axes (Blender X,Z,-Y), with at most 100 µm (0.1 mm) tolerance
for engine floating-point differences. Matching bytes are exact.
Missing/corrupt pinned bytes or failed decode make the asset Unavailable.
A different supplied value produces Mismatch.

The initial accepted receipt format is exactly
`liminal-city-blender-receipt/1` with reported Blender version 4.3.2,
fixed order/IDs, compact sorted-key ASCII JSON, canonical integer
strings, no extra or duplicate fields, and a maximum 8192 UTF-8 bytes
(including an optional single LF or CRLF). No general Blender import,
path, command, application launch, external source or receipt file is
provided. The OS clipboard is read only by the explicit Paste action;
the supplied content is neither displayed nor retained. Only fixed
asset names and categorical results are shown, cleared on selection, replacement Verify/Inspect/Paste,
Share/document subview changes and exit.

The receipt is **unsigned supplied data**. Matching the fixed geometry
does not authenticate that somebody ran Blender, certify their .blend
file, attest original authorship or grant authority. No new geometry is
inserted into the world; the existing independently available Inspect
geometry and Verify selected bundled asset actions are unchanged.
No saved layout, data, user files, network or credentials are touched.

Source validation uses:

```sh
python3 editions/godot-3d/smoke-blender-receipt.py /path/to/godot --blender /path/to/blender
```

The checked-in test fixture was generated from actual Blender 4.3.2
using the original kit. With `--blender`, the wrapper reruns actual
Blender and requires exact receipt equality, separately verifies the
old validator path and missing receipt on corrupt GLB or invalid
editable library, then exercises real mounted Godot Retail, compact
layouts, stale/hostile inputs, restart, cache tampering and missing
assets. Without `--blender`, CI exercises the captured fixture only;
it is not a fresh Blender run. The headless Godot display in this
environment cannot provide a clipboard; the explicit button safely
refuses it and the tests pass the exact generated receipt into the
same scoped mounted review boundary. Native clipboard, native graphics,
Blender launch from the application, other Blender versions, Electron,
Godot 2D and platform packaging are not validated by this bridge.
