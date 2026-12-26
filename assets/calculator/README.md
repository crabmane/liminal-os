# Original Atrium directory console

An unbranded, subdued 1990s arithmetic/directory kiosk: warm cream ABS-like shell, sea-green access panel, brass accent, sloping blank keypad, shallow dark CRT glass. All geometry and materials are original procedural work under the repository's MIT license. The dark screen is inert; it does not imply calculation, messages, or agent activity. No textures, logos, shaders beyond basic PBR, animation, networking, collision or scripts are embedded in the GLB.

![Actual Blender render of the exported console, standalone](preview.jpg)

The above is a CPU Blender render of the exported geometry with a preview-only backdrop; it is **not** an in-game screenshot. The console is now mounted at the actual Atrium directory through the separately pinned loader; the functional tools remain unchanged.

## Mounting contract

The pre-existing Atrium DIRECTORY is at Godot `Vector3(3.7,0,9.4)`. The Atrium places an instance from `calculator_asset.gd`'s fixed `load_console()` at that origin with no yaw. It suppresses the former body visual and omits the shallow screen only when decoding succeeds. The original solid body/collider, directory sign, traversal, accessible tool menu and F interaction including its actual Calculator action remain unchanged. If the asset is missing or fails validation, the original body and screen remain visible and functional. There is no second calculator; the decorative keys do not indicate operation.

Every actual triangle fits wholly inside one of the original Godot visual boxes:
- body center offset `(0,.65,0)`, size `(.78,1.30,.45)`;
- shallow display center offset `(0,1.25,.24)`, size `(.67,.42,.05)`.

Blender coordinates use metres, +Z up and −Y front (Godot +Y up, +Z front). There is no new collision mesh. The real directory sign at 1.76 m remains unchanged.

## Evidence and reproduction

Original fixed asset: **526 triangles**, 9 flat materials, 35,356 bytes (budgets ≤600 triangles and ≤65,536 bytes). SHA-256 `e1aa384cd77d6a89e0dbd762c58f9c80bff04c49f547b4db697981a14527b870`. The bundled raw copy and manifest are byte-identical to `generated/`. The runtime checks the exact size and digest on each load, including a previously decoded cache; catalogue entries are unchanged.

From repository root, with Blender 4.3.2, Python 3 and Godot 4.8:

```sh
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/calculator/build_console.py -- --output /tmp/console-one
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/calculator/build_console.py -- --output /tmp/console-two
python assets/calculator/validate_asset.py /tmp/console-one --compare /tmp/console-two
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/calculator/validate_blender.py -- /tmp/console-one/ATRIUM_CALCULATOR.glb
blender -t 4 --background --factory-startup --python-exit-code 1 --python assets/calculator/render_preview.py -- /tmp/console-one/ATRIUM_CALCULATOR.glb /tmp/console-preview.jpg
python editions/godot-3d/smoke-calculator-assets.py --godot /usr/local/bin/godot
python -m unittest discover -s editions/godot-3d -p 'test_package_distribution.py'
```

Two clean Blender exports on one local installation matched exactly; clean Blender re-import and actual Godot headless import checked the geometry, passive material count and mounting envelope. Disposable Godot fixtures cover valid, missing, altered and altered-after-cache bytes in the actual Atrium scene, original collider (including a real physics ray), exact fallback visuals, directory sign, F route, Calculator result and keyboard focus. The package builder copies only the two reviewed asset files and runs the mesh smoke on clean source; the source-only smoke and editor export plugin are excluded by all three preview presets. These checks are not native launcher/GPU, visual accessibility, signed release or performance evidence.
