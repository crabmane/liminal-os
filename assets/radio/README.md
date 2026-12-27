# Original mid-century lounge radio

An original late-1950s/early-1960s style tabletop receiver: muted warm wood cabinet, rounded-octagonal bevels, cream enamel face, olive speaker bars and brass knobs. Dark dial with small geometric tick marks is **blank and inert**. There are no frequency numbers, logos, text fonts, audio, stream URLs, playback indicators, network access, textures, scripts, physics or authoritative data in this asset. The design and code use the repository MIT license.

![Actual standalone Blender rendering of the exported radio](preview.jpg)

The image is a CPU Blender render of the actual exported GLB, on a preview-only backdrop, not an in-game screenshot. The physical prop is now mounted on the Atrium bench. This remains an inert mesh: the application-owned Dream Radio panel owns playback, and opening a physical or conventional route never starts it.

## Proposed placement

The compact tabletop envelope is **0.52 m wide × 0.23 m deep × 0.30 m high**. Blender local coordinates +Z up, −Y front (Godot +Y up, +Z front), base at local origin, no embedded transform. Godot local bounds: X ±.26 m, Z ±.115 m, Y 0–.30 m. Mount without scaling, yaw zero where the face should look +Z.

The mount is the wallward end of the west bench: `Vector3(-7.55,.555,20)`. Its existing top center is `Vector3(-6.8,.52,20)`, dimensions `(2.2,.07,.64)`, upper face y=.555. The proposed entire radio footprint fits within that existing top (x −7.9…−5.7; z 19.68…20.32) and leaves most of the bench clear; no aisle width or collider would be changed. The standalone probe checks this envelope against actual Atrium geometry, and the production scene mounts the same model in exactly that location. No other bench, sign or collision is edited.

The production loader uses the exact fixed raw path `res://radio_assets/LOUNGE_RADIO.glb.raw` and rechecks length/hash on each load before cached mesh-only decode. Distribution copies both original-pinned raw resource and manifest. Missing/altered art leaves the old bench untouched and the conventional directory route usable; the physical route will not activate an absent prop. Decorative knobs/scale do not imply active frequency, volume or playback. The physical F route requires close front-side position and facing (unmodified F, same Atrium, existing modal gates), opens the very same panel/player and returns to Atrium controls; conventional route still returns to its directory entry. No proximity or opening action changes playback.

## Reproduction and evidence

Fixed original: **682 triangles**, 8 flat PBR materials, 41,792 bytes. Caps 700 triangles and 65,536 bytes. SHA-256 `27864e624ba0007fb900a500c17029bda104a73b69e994cad9ec8ea17e0cd0af`. Manifest SHA-256 `fd34343cd54a44514d50bfc257a07d0e79eefbf97e447788f691bb121757f1cf`.

From repository root, with Blender 4.3.2, Python 3 and Godot 4.8:

```sh
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/radio/build_radio.py -- --output /tmp/radio-one
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/radio/build_radio.py -- --output /tmp/radio-two
python assets/radio/validate_asset.py /tmp/radio-one --compare /tmp/radio-two
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/radio/validate_blender.py -- /tmp/radio-one/LOUNGE_RADIO.glb
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/radio/render_preview.py -- /tmp/radio-one/LOUNGE_RADIO.glb /tmp/radio-preview.jpg
python assets/radio/smoke_godot_asset.py --godot /usr/local/bin/godot
python editions/godot-3d/smoke-lounge-radio.py --godot /usr/local/bin/godot
```

Two actual Blender exports matched exactly. An independent binary validator reads actual positions, indices and normals, checks material colors and envelope, and excludes external images, animation, textures, cameras, extensions, transforms and other unsupported resources. Actual clean Blender re-import checks one mesh, count, materials and bounds. Four disposable Godot fixtures load the exact proposed resource, verify the mesh-only scene/material count and temporary placement, and refuse altered, missing or changed-after-cache bytes. The original standalone test and candidate loader remain outside exports; source-only production smoke is explicitly excluded. Five actual scene fixtures check valid/missing/altered/cached-altered art plus missing audio, exact bench mesh and collider, real walker approach, facing and modal refusal, physical and conventional keyboard routes, one shared local player, explicit play/pause/resume/stop, no autoplay or profile write. No claim of actual audible output, native graphical/FPS, physical display testing, launcher distribution or release readiness.
