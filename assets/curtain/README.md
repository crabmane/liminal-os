# Curtain Archive | original folded textile module

![Original exported drape modules arranged for the CPU Blender preview](preview.jpg)

A narrow original wall textile with faceted wine/maroon pleats, muted teal
hem and a small aged-brass mounting strip. The module fits each of the
forty existing Curtain Archive fold footprints instead of changing the
room design or copying a recognizable film/television set. All geometry,
flat colors and normalized UVs are authored in `build_drape.py`. It
contains no textures, downloaded assets, brands, logos, scripts, lights,
animation, video/audio or external resources.

## Reproduce and verify

Original LIMINAL OS contribution under the existing MIT license.
Blender 4.3.2 meter scale, +Z up, −Y front. The editable source is the
procedural Blender script. It exports a single mesh at the origin with
six flat materials and normalized `ClothUV`. glTF maps Blender
`(x,y,z)` to `(x,z,-y)`. Each local triangle is inside the previous
decorative fold width 0.52m, depth 0.16m, height 4m envelope. There is
no authored collider.

Use fresh output directories from repo root:

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python assets/curtain/build_drape.py -- --output /tmp/drape-a
blender --background --factory-startup --python-exit-code 1 \
  --python assets/curtain/build_drape.py -- --output /tmp/drape-b
python3 assets/curtain/validate_asset.py /tmp/drape-a --compare /tmp/drape-b
blender --background --factory-startup --python-exit-code 1 \
  --python assets/curtain/validate_blender.py -- /tmp/drape-a
blender -t 4 --background --factory-startup --python-exit-code 1 \
  --python assets/curtain/render_preview.py -- \
  /tmp/drape-a/CURTAIN_DRAPE.glb /tmp/drape-preview.jpg
```

Checked binary: 268 triangles, 24,188 bytes, SHA-256
`80c332eb43016960f93ab4436ca40c33b640fb5f23b359b2433ec7319e887d37`.
Two clean local Blender exports and manifests matched byte-for-byte.
The binary validator examined actual position/index buffers and 526
normalized exported UV pairs, bounds, material and resource restrictions.
Actual Blender reimport verified 268 triangles and 804 loop UVs.
Optional local Draco compression is unavailable; none was requested or
used. The CPU Cycles preview renders three copies of the actual exported
mesh in a separate plain display, visually inspected; not a game screenshot.

## Godot integration and fallback

The reviewed bytes are copied unchanged into the separately allowlisted
`editions/godot-3d/curtain_assets` folder. The four-item Retail catalogue,
the separately pinned Broadcast CRT and both previous manifests remain
unchanged. A fixed Curtain path is checked for exact byte count and
SHA-256 **before** using a cached decoded mesh; there is no arbitrary
path or plugin asset import. The package driver validates exact source
files and original bytes and rejects altered, unexpected or linked inputs.

Twenty existing placements on either wall retain their original X
positions and Z wall alignment. Each mesh is shifted to the existing
box bottom Y0.05 and oriented inward (north yaw 0, south π). The actual
forty placed modules share one decoded mesh resource: 10,720 visible
triangles total in the Curtain room (not an FPS measurement). They add
no collision, state, activity or tool capabilities. Invalid/missing
pinned bytes retain all forty original render-only fold boxes and their
original colors. The room's existing wall/bench collisions, path and
functional reflection journal remain unchanged. Actual same-process
cached legitimate decode followed by same-size byte tamper in a disposable
source copy confirmed the pin still refuses and fallback remains available.

Source Godot rehearsal verifies transformed triangle bounds, imported
UVs/materials, one shared mesh resource, unchanged route collision,
original journal access through F, and fallback for stale-cache tamper
and missing assets. No native graphical, platform-performance or
operational status claim follows.
