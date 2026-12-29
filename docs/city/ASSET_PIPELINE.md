# The Infinite City: asset pipeline

Every solid thing in the city that is not a building's shell is a **kit part**: a streetlight, a
desk, a train carriage, a person. This page says how parts are made, exported and checked. The
list of parts is [KIT.md](KIT.md); the plan and status are in
[IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).

## Where a part comes from

All 3D work in this project is original and MIT-licensed like the rest of the repository. No
model, texture or sound from outside is used, and none is needed: a part is a short list of the
four unit solids (box, wedge, eight-sided cylinder, six-sided cone) in flat colours. That is the
PlayStation-era look the brief asks for, and it is why the whole kit is about 3,000 triangles.

The Cinematic look (M20) draws the same parts finer, in the window only: its shapes are written in
`src/ui/city/cine/meshes.mjs` and its surfaces are computed on the device by
`src/ui/city/cine/bake.mjs`. Neither is a file from outside, and neither changes the kit, what is
exported, or what a part's footprint blocks.

```
src/core/city/meshes.mjs   the four unit solids, closed and wound outwards
src/core/city/kit.mjs      the kit: one table of parts (name, size, solids, colours, collision)
        |
        +-- the window            src/ui/city/scene.mjs draws parts as instances of the four solids
        +-- the Godot 3D edition  editions/godot-3d/city.gd draws the same table (city_data.json)
        +-- the exporter          scripts/city-assets.js writes assets/city/kit/<id>.glb and manifest.json
        +-- Blender               tools/blender/build_kit.py rebuilds the kit as a .blend library
                                  tools/blender/validate_kit.py opens every exported file and checks it
```

Because every reader takes the same table, an exported file is exactly what the city draws.

## The rules a part follows

| | Rule |
| --- | --- |
| Units and axes | Metres. +Y is up, the front faces +Z. (Blender shows the same part +Z up, front on -Y; the glTF importer does the turn.) |
| Origin | The centre of the base: a part stands on y = 0 and is centred on its origin to within 5 cm. |
| Size | A part declares width × height × depth and fits that box. People are 1.82 m, a storey is 4 m, a door is 2.2 × 2.7 m, a road lane is 4 m, a block is 64 m. |
| Name | `lower_snake_case`, at most 32 characters, never renamed once shipped: saved cities refer to parts by name. |
| Colour | A palette name from `src/core/city/looks.mjs` (`pole`, `leaf`, `glass`…) or a slot (`$wall`, `$accent`, `$screen`, `$skin`…) that is filled in where the part is placed. No texture, so there is no atlas to keep. |
| Light | A solid marked `glow` is a lit surface (a lamp, a screen); it brightens at night. |
| Collision | Either a radius about the origin (`round`) or a list of boxes; an empty list stops nobody (a crossing, a wall monitor). In a file the boxes are a child node named `<part>-colonly`, the suffix the Godot importer turns into a static body. |
| Detail | A block near the camera is drawn in full; a block further off drops street furniture, door frames and roof clutter (`buildBlock(..., { lod: 1 })`). The Ultra-lightweight preset draws every block that way. |

## Commands

```
node scripts/city-assets.js            write assets/city/kit/*.glb, assets/city/manifest.json, docs/city/KIT.md
node scripts/city-assets.js --check    fail if any of them is out of date (npm test does the same)
node scripts/city-assets.js --read DIR open every .glb in DIR with the app's own reader and compare it with the kit

blender --background --python tools/blender/build_kit.py -- --out DIR [--report FILE]
blender --background --python tools/blender/validate_kit.py -- [--kit DIR] [--report FILE]
```

The two Blender scripts also run without the Blender application, on the `bpy` Python module
(`pip install bpy`, then `python tools/blender/validate_kit.py`). Blender is not needed to build or
run the app; it is the second opinion on the files.

`validate_kit.py` checks, for every part in the manifest: the file is the one the manifest names
(SHA-256); Blender imports it; it holds one object named after the part, and a `-colonly` child
exactly when the part stops a walker; its measured size is the declared size; it stands on its
base and is centred; its triangle count is the manifest's; its materials are named `city_…`; and
it brings no texture, armature or animation. It exits with status 1 on any failure.

`build_kit.py` goes the other way: from the table it makes one named object per part with one
material per colour and its collision child, exports each with Blender's own glTF exporter, stands
them on a shelf and saves `city_kit.blend`. That library is not committed; it is rebuilt in a few
seconds.

## Adding or changing a part

1. Edit `src/core/city/kit.mjs` (and `looks.mjs` if it needs a new palette colour).
2. `node scripts/city-contract.js` and `node scripts/city-assets.js`.
3. `npm test` (`test/city-kit.test.mjs` checks names, colours, sizes, centring, collision and that the files are current).
4. With Blender or `bpy`: `validate_kit.py`. Commit the table, the generated files and the report.

## Reading a file somebody else made

`readGlb` in `src/core/city/glb.mjs` is the only way a 3D file gets into the city, for the kit's
own files and for a file a person imports. It treats the file as untrusted: at most
8 MB, 100,000 triangles, 2,000 nodes and 32 levels; static triangle meshes with positions and
optional vertex colours only; no reference to anything outside the file (a buffer or image with a
URI is refused), no required extension, no sparse or out-of-range accessor, no point further than
10 km from the origin. It returns plain triangles and colours, never anything executable, and says
in words why it refused a file. `test/city-kit.test.mjs` feeds it sixteen broken files.

## Importing your own model

City Hall → Build and arrange the city → **Your own 3D models** takes a `.glb` file you made or
have the right to use. The app ships no third-party model and downloads none.

1. The main process opens the system's file dialog; the window never sees a path. A link, a
   folder or a file over 2 MB is refused before it is read.
2. `modelFromGlb` runs the reader above with tighter limits: 2 MB, 20,000 triangles, 500 nodes,
   and at most 60 m across (and not smaller than 5 cm). A refusal is shown in words and nothing
   is kept.
3. The checked file's own bytes are stored in the world's `city_assets` table (as base64 text),
   at most 24 per world, under an id made from the file's SHA-256, so the same file is kept once
   and a backup of the world holds it.
4. To draw it, the stored file is read by the same checker again and only plain triangles and a
   colour per corner cross to the window. glTF keeps colours in linear light; they are turned to
   display values here, so a model looks as it did in the program that made it.
5. A placed model is scenery: it runs nothing, opens nothing, and has no script, animation,
   texture or material beyond vertex colours and a base colour. Its footprint is solid, so you
   walk around it.

`test/city-build.test.mjs` covers the checks, the limits, the same-file rule, the colours and
that a model still standing in the street cannot be deleted.

## Rooms

A building's inside is not a separate asset. `interior(building)` in `src/core/city/interior.mjs`
lays out one room of kit parts from the building's own id, type and size: a lobby, an office
floor, a server hall, a reading room, a shop floor, a laboratory, a station hall, a home, a vault,
an arcade, a studio, a hall, or an empty unit for a building that opens nothing. The same building
gives the same room on every machine, so nothing is saved. A room has a way out and, when the
building opens something, one terminal that opens exactly what the door opens.

## What was run, and what was not

Run here on 28 December 2026 (Linux x64 cloud container):

- `node scripts/city-assets.js --check`: current. 52 parts (the road piece and the sidewalk piece came with M16), about 3,000 triangles, 0.5 MB in all.
- Blender 5.3.1 as the `bpy` module, `validate_kit.py` on `assets/city/kit`: 52 checked, 0 failed
  ([report](reports/blender-validate-kit.json)). Its first run failed 12 parts for sitting off
  their origin; three parts were recentred and the rule was set at 5 cm.
- Blender 5.3.1, `build_kit.py`: 52 parts, 96 objects, one `.blend` ([report](reports/blender-build-kit.json)).
  Blender's own exports then passed `validate_kit.py --kit` (52 of 52) and were read back by the
  app's reader with every part matching the kit (`city-assets.js --read`).

Not done: the scripts were not run inside the Blender application with its window, only headless
on the module. There are no rigged or animated models (people are six boxes that the window
animates itself), no textures, and no per-part levels of detail, only the per-block one. Vehicles
and trains are in the kit but do not move until M8.
