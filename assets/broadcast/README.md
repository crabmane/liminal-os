# Late Night Broadcast CRT console

![Actual Blender render of the original exported CRT mesh](preview.jpg)

One original 624-triangle passive CRT monitor and cabinet for the existing
Godot 3D Broadcast studio. The design uses chamfered gray/olive plastic,
faceted dark inactive glass, simple tactile controls, and service plate
vents. All geometry and materials are authored in `build_crt.py`. No brands,
fonts, downloaded models, images, video/audio, textures, animation, scripts,
lights or external references are included in the GLB. The screen is not
emissive and does not display or imply real stream activity. The existing
manual status terminal remains the operational interface.

## Reproduction and provenance

Original LIMINAL OS contribution under the repository's MIT license.
Blender 4.3.2, meter scale, +Z up, −Y facing front. The authored script is
the editable source; it produces an ordinary compact binary glTF and a
versioned manifest. In Godot, glTF +Z faces the original westward monitor
orientation after rotation −π/2. Each actual mesh triangle is inside one of
the already existing cabinet or monitor collision boxes. No new collider
is authored or imported. Three placements stay at X34.4, Z65.5/69/74.

From repo root, with fresh output directories:

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python assets/broadcast/build_crt.py -- --output /tmp/crt-a
blender --background --factory-startup --python-exit-code 1 \
  --python assets/broadcast/build_crt.py -- --output /tmp/crt-b
python3 assets/broadcast/validate_asset.py /tmp/crt-a --compare /tmp/crt-b
blender --background --factory-startup --python-exit-code 1 \
  --python assets/broadcast/validate_blender.py -- /tmp/crt-a
blender -t 4 --background --factory-startup --python-exit-code 1 \
  --python assets/broadcast/render_preview.py -- \
  /tmp/crt-a/BROADCAST_CRT.glb /tmp/crt-preview.jpg
```

Checked original binary: 40,088 bytes, SHA-256
`0ded405a51a3d7f847d29583511fe6fd722a9d4601dc8be7e3fd4d9af8aa239c`.
The two clean local Blender exports and manifests matched byte-for-byte.
The independent binary validator checks actual triangle vertices/indices,
material types, no external resource references, no emission, single
local-origin mesh, and both fixed collision envelopes. Blender reimport
checks actual mesh count, materials, bounds and every imported triangle.
Local Blender reported unavailable optional Draco compression; no compression
was requested or used. CPU Cycles preview rendered from the exported GLB
without an unavailable optional denoiser, and was visually inspected.

## Runtime and fallback

The reviewed bytes are copied unchanged to a separate fixed
`editions/godot-3d/broadcast_assets` directory. The existing four Retail
catalogue entries and their manifest are unchanged; this is a separate
Broadcast-only allowlist. Runtime loader checks exact size and digest
before using the existing mesh-only GLTFDocument decoder. Invalid/missing
bytes keep the original three box cabinets visible and collidable.
The source package driver also refuses unexpected files, mismatched
original bytes, digests and symbolic links before export. No arbitrary
user file path or plugin mesh can enter this loader.

The actual Godot headless rehearsal checks three imported transformed meshes,
all 624 triangles per instance inside the corresponding existing collider
union, unchanged original collision shapes, unobstructed old studio routes,
inactive materials, status terminal access and same-size tamper fallback.
It does not establish a rendered native Godot screenshot, performance,
actual OBS capture or stream telemetry.
