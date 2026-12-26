# Curtain Archive | original waiting-room banquette

![Actual Blender render of the exported banquette](preview.jpg)

An original modular five-section waiting-room seat for the two existing
Curtain Archive benches. Faceted dusty-teal upholstery, deep muted wine
end panels, closed plinth and aged-brass piping complement the existing
original theatre palette. All geometry, normalized UVs and flat materials
are authored in the editable Blender script. No external model, brand,
texture, footage, animation, script, music or proprietary assets are used.
The seat is passive decoration, not a functional occupancy, agent or
task indicator.

## Reproduce and validate

Original LIMINAL OS contribution under the existing MIT license.
Blender 4.3.2 meter scale, +Z up and −Y facing front. The GLB uses one
mesh, seven flat materials and normalized `UpholsteryUV`; glTF maps
Blender `(x,y,z)` to `(x,z,-y)`. Every vertex and actual triangle fits
the existing 5×0.9×1m seating collision envelope. No collider is
authored/exported.

Use fresh output directories from the repo root:

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python assets/seating/build_banquette.py -- --output /tmp/seat-a
blender --background --factory-startup --python-exit-code 1 \
  --python assets/seating/build_banquette.py -- --output /tmp/seat-b
python3 assets/seating/validate_asset.py /tmp/seat-a --compare /tmp/seat-b
blender --background --factory-startup --python-exit-code 1 \
  --python assets/seating/validate_blender.py -- /tmp/seat-a
blender -t 4 --background --factory-startup --python-exit-code 1 \
  --python assets/seating/render_preview.py -- \
  /tmp/seat-a/CURTAIN_BANQUETTE.glb /tmp/seat-preview.jpg
```

Checked original binary: 568 triangles, 42,124 bytes, SHA-256
`82cf2febf13a7c72482d92e106eb9c5bb1f00a7bb472bf75a5959a3762415dcf`.
Two clean local Blender exports and manifests were byte-identical.
Binary verification checked actual positions, indices, 1,032 normalized
UV pairs, existing collider envelope, material/resource restrictions and
mesh identity. Actual Blender reimport verified 568 triangles and 1,704
loop UVs. Optional Draco is unavailable and not used; CPU Cycles preview
was rendered from the actual exported mesh without denoising and visually
inspected. It is not a native Godot screenshot.

## Runtime and fallback

The separate fixed `editions/godot-3d/seating_assets` folder preserves
the prior Retail, Broadcast and Curtain drape pins and catalogues
unchanged. The runtime checks exact bytes before reuse of a cached
mesh-only decode. Both reviewed mesh instances share the same geometry
resource and occupy the two original benches at X−31, Z16.5/27.5, facing
inward. Their original 5×0.9×1m StaticBody3D boxes and layers remain
identical. Only the old visual box is hidden when the exact pinned
mesh loads successfully; invalid/missing bytes preserve the original
visible and collidable boxes. The existing reflection terminal and
checked routes remain untouched.

The source package driver checks exact independent assets, original bytes
and manifest and refuses altered, unexpected or symbolic-linked inputs.
Actual source tests check both transformed meshes, UVs, collision boxes,
clear walking lanes, the physical F reflection journal, and original visual
fallback after same-process legitimate cached decode followed by same-size
tamper in a disposable source copy, as well as a missing raw file.
No live operational, native graphical or platform-performance claim follows.
