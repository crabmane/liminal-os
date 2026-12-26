# Original Memory Annex catalogue cabinet

An unbranded early-1990s reading-room catalogue: muted wood-tone casing, sea-green closed drawers, blank cream label tabs, understated brass handles, shallow writing ledge and blank directory guide. All geometry and materials are original procedural work under the repository's MIT license. These forms are passive, not storage inventory, AI memory, records or evidence. No textures, logos, label data, animation, networking, collision or scripts are embedded in the GLB.

![Actual Blender render of the exported cabinet, standalone](preview.jpg)

This is a CPU Blender render of the actual exported geometry with a preview-only backdrop, **not** an in-game screenshot.

## Mounting contract

The existing notebook kiosk `memory.notebook` is at `Vector3(34,0,118)`, taken from the validated registry in `city.gd`. It remains the real local traveler notebook, not an autonomous agent-memory store. The fixed `archive_catalogue_asset.gd` loader mounts a single passive child at the kiosk's local origin with no yaw. Only the old visual body is hidden and the shallow display omitted on successful decoding; the exact original solid, signs, registry, F interaction, accessible notebook controls and legacy visuals on refusal remain. No additional kiosk or service is registered.

Every actual triangle fits wholly inside one of the two original Godot boxes:
- body center offset `(0,.65,0)`, size `(1.4,1.30,.52)`;
- shallow display center offset `(0,1.3,.28)`, size `(1.20,.48,.06)`.

Blender coordinates are metres, +Z up, −Y front (Godot +Y up, +Z front). The header lies in the old display envelope; there is no new collision mesh. Existing signs at y1.92 and y1.63 stay unchanged.

## Evidence and reproduction

Original fixed asset: **502 triangles**, 7 flat materials, 32,624 bytes (budgets ≤600 triangles and ≤65,536 bytes). SHA-256 `eb344594a98e89ea879d053fe9da209b2e4c2d7e40ab51ec8396592deaf9bbce`. Manifest SHA-256 `cca282a14069bd4867f95321f04ebbd37872a36ea7fd86870f9eeb7726981912`. Two clean rebuilds also reproduce the previously recorded exact asset checksum. Runtime reads exact bundled bytes before every load, even after a cached decode. No caller path, player GLB or old inventory catalogue is accepted.

From repository root, with Blender 4.3.2, Python 3 and Godot 4.8:

```sh
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/archive_catalogue/build_catalogue.py -- --output /tmp/catalogue-one
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/archive_catalogue/build_catalogue.py -- --output /tmp/catalogue-two
python assets/archive_catalogue/validate_asset.py /tmp/catalogue-one --compare /tmp/catalogue-two
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/archive_catalogue/validate_blender.py -- /tmp/catalogue-one/MEMORY_CATALOGUE.glb
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/archive_catalogue/render_preview.py -- /tmp/catalogue-one/MEMORY_CATALOGUE.glb /tmp/catalogue-preview.jpg
python editions/godot-3d/smoke-archive-catalogue-assets.py --godot /usr/local/bin/godot
python -m unittest discover -s editions/godot-3d -p 'test_package_distribution.py'
```

Two clean Blender exports matched byte-for-byte; Blender re-import and Godot headless actual geometry validate triangle envelopes and materials. Four disposable tests exercise valid/missing/altered/cached-altered bytes in the real City scene, actual physics ray against original collider, old signs/legacy fallback, every unrelated kiosk, existing directory arrival and physical F notebook route, and no implicit note write. Distribution checks require exact pinned originals and reject changed, extra or symlinked resources. Source smoke scripts and editor plugin are excluded from runtime resource packs. This does not establish native rendering quality, accessibility, device performance, signed release or visual acceptance on a physical display.
