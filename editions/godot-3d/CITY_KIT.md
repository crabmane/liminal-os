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
