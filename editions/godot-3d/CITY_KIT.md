# Original city-kit runtime loading

The four original low-poly models in [the Blender asset library](../../assets/city/README.md)
are distributed in the 3D edition as fixed, byte-identical `.glb.raw` files.
The original MIT license and manifest apply. The extra filename suffix is
intentional: two independently clean Godot 4.8 GLB editor imports produced
different compiled scenes even with fixed import settings and scene UIDs.
Raw bytes with a stable allowlist avoid this source of nonreproducibility.

`city_assets.gd` accepts four built-in asset IDs only. It checks each exact
length and SHA-256 before passing those bytes to Godot's GLTFDocument parser.
The source validator checks the original models contain only embedded buffer
geometry and no images, external URI, rigs, animation or glTF extensions.
The distribution driver accepts only the five fixed copies (four raw assets
and the original manifest) and refuses unexpected, changed or linked files.
There is no runtime network, user-supplied path, model download or plugin
import facility. The generated scene is checked for mesh-only nodes and
cached in memory for reuse. Missing or changed decoration cannot remove the
original plaza routes, collisions, kiosks or services.

The integration call in the Central District scene builder is:
`preload("res://city_assets.gd").decorate(self)`. It adds two sidewalk modules
with original streetlights at x = ±5.5 m, z = 81 m and office and hotel shells
behind the existing far collision wall. These are render-only props; they
do not introduce functional workplaces or transit, nor change existing
collisions. The subway entrance mesh is available but deliberately not placed:
its stairs need a safe terrain opening and a real navigation path. The
metadata's collision boxes are modeling guidance, not active colliders.

## Explicit local geometry inspection

At the existing **Retail · Bundled City Kit** catalogue (Mall directory or
physical F at the signed Retail kiosk), select one of the four original
kit entries and press **Inspect geometry**. **Verify selected bundled
asset** remains a separate SHA-256/length-only operation. Inspect performs
another exact raw-byte pin check, then uses the same Godot GLTFDocument
loader to decode a transient passive, unattached scene, not the cached
renderer model. It reports counted actual mesh instances, triangle
surfaces and triangles, plus root/asset-local referenced triangle AABB
minimum and X/Y/Z size in metres, displayed to three decimals. It does
not measure screen coverage, collision, draw calls, GPU, FPS or runtime
performance. The original MIT source license is documented above; this
is not a generic asset provenance or import system.

Inspection caps 128 mesh-only nodes, depth 16, 64 triangle surfaces,
30,000 vertices and 10,000 triangles. Nonfinite or out-of-bound coordinate
and transform components, nontriangle surfaces, inconsistent vertex/index
arrays or out-of-range indices refuse the complete result. The temporary
decoded scene is freed on both success and refusal without scene insertion
or render-cache mutation. A missing/tampered raw asset is refused even
if its original renderer scene is already cached. No new asset IDs,
external textures, scripts, user file access, network, authority or
persistent record. Selection change, subview, close and restart clear
results; hidden controls cannot inspect. Native rendering and broader
cross-edition/user asset management remain unverified.

## Verification

From an existing checkout (Godot 4.8 official):

```sh
python3 -m unittest discover -s editions/godot-3d -p 'test_*.py'
godot --headless --path editions/godot-3d --editor --import
godot --headless --path editions/godot-3d --script res://smoke_city_assets.gd
```

The source smoke interrogates actual engine-created mesh arrays, material
types, transformed AABBs and exact triangle counts (3552 / 1848 / 516 / 324),
not only source metadata. It checks idempotent placement and rejection of
unexpected collision nodes and arbitrary asset IDs. A same-length tampered
street GLB in a disposable source copy was refused, while the valid office
and hotel backdrops loaded. The packaging tests check byte identity to
originals, embedded-only GLB structure, exact export allowlists and rejection
of modified inputs, unexpected files and symlinks.

Two independently copied, clean imported Linux-preview PCK exports using
Godot 4.8 were byte-identical on one Linux x64 host. The editor mounted that
actual pack from an unrelated temporary directory and the same actual mesh
smoke passed. This is engine resource-pack evidence, not a native packaged
executable launch or graphical test. Native distribution verification, actual
rendering, collision interactions in the final integrated build, startup CPU
cost and performance measurements remain separate gates. No FPS or release
readiness is inferred. The existing distribution builder also validates the
runtime GLB decode in each of its two clean source copies before export.

## Central facade inlays (original modular geometry)

The existing six Central side blocks now carry inset dark muted glazing
and brass-like horizontal sill accents across their three original facade
bands. These are original primitive-derived shapes in
`city_facade_detail.gd`, not imported models or a replacement of the seeded
building materials. Four inlays per band plus one sill give 72 glazing
modules and 18 sill modules. They are baked into two single-surface
`ArrayMesh` nodes with 1,080 total triangles, no cast shadows, extra lights,
textures, animation or physics bodies. This is a bounded geometry budget,
not a measured draw-call or FPS claim.

Placement never projects beyond the existing mullion face (|x| = 9.94 m);
the actual mesh triangles remain in the existing building-band envelope.
The existing Original, Quiet plaza and Open skyline previews retain the
detail; Minimal hides it together with the existing modular props. The
same existing decor field controls visibility, with no additional saved
preference or geometry generation after startup. Existing seed previews
keep the detail nodes and continue to recolor the original bands.

The City asset smoke now checks actual engine-generated mesh surfaces,
triangle counts and per-module bounds, idempotence, render-only structure,
minimal/restore and seed preview behavior. It includes the new meshes in
the actual triangle/route checks for every existing decor mode, with a
deliberately displaced triangle negative control. The mounted Archive
overview smoke verifies the real Central arrival and Minimal/Original
visibility alongside the existing FOV and MSAA controls. No operational
scope, kiosk, navigation path, native renderer, collision or profile
format changes. Native graphical composition, device-specific rendering
and performance are unverified; these small original details are not a
claim of AAA graphics.

The tested Linux x64 Preview resource pack was exported with Godot 4.8
and mounted from an unrelated directory using external copies of both
existing smoke scripts. The actual facade asset and mounted City overview
assertions passed from that pack; the source navigation, search/persistence,
and atmosphere regressions also passed. This is resource-pack engine
evidence, not a signed installer, native GUI or physical device test.
