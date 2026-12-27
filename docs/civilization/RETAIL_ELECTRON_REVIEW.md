# Portable Retail layout review (Electron)

Open **Review portable Retail layout** at Station desktop (supplementary local
shortcut), the Infinite Mall district on the colony map, the physical Storefront
or Atrium tools. This screen reviews the same canonical text format accepted by
Godot 3D and diagrammed by Godot 2D. It is not an editor, importer or a live view.

Paste one exact ASCII record (maximum 128 bytes) and choose **Review layout**:

```json
{"decor":"quiet-plaza","retail":"display-counters","seed":42,"version":3}
```

Versions 1 (seed), 2 (seed and decor) and 3 (seed, decor and Retail furniture)
are supported. Exact order, spelling and integer representation matter: no
surrounding whitespace, duplicate keys, unknown properties, paths, URLs or
arbitrary colors. No record is inferred or applied after a refusal.

The diagram covers a fixed illustrative 34 × 16 m footprint. Six deterministic
shelf colors are actually computed via renderer WebCrypto SHA-256 using the
3D room's `retail-v1:seed:index` key and palette, rather than read from a live
scene. Footprint centers/dimensions, exact color codes, furniture coordinates,
and the registry v10 catalogue marker (36,22) are also shown in text. The
decor selection is shown as a label, not a claim to render its 3D ambience.
No collision, visitor, pathfinding, live activity or other edition mutation is
represented. The catalogue marker is not interactive. If local WebCrypto
cannot calculate the data, the preview reports unavailable rather than guessing.

Input and results are held only in the mounted renderer. Editing immediately
clears the diagram; Clear replaces the input field and discards its prior undo
history. Switching world, changing district/map mode, leaving the route,
or hiding the document for navigation (pagehide) discards the review. Stale
async calculation cannot repaint a cleared, detached or moved panel. There
is no profile write, file picker/read, clipboard API, network request, IPC,
external model or world application.

## Validation

- `node --test test/retail-layout-panel.test.mjs test/desktop-launcher.test.mjs test/colony-map.test.mjs`
  exercises 79 contract cases plus malformed forms, exact data and geometry,
  actual app DOM/Station/mall/physical routes, no IPC for a review, input
  refusal, clear, passive refresh, stale async calculation, world and detach
  cleanup. Linkedom tests are not native graphical or assistive technology
  validation.
- `python scripts/check-retail-layout-parity.py /path/to/godot` runs the existing
  Godot city directory and exact 2D/3D source runtime oracle and then checks
  the actual Electron renderer module with those same 79 inputs (68 accepted,
  11 refused). It requires installed Godot 4 and Node 24+; no new dependencies,
  credentials or actual user profile. No native Electron GUI packaging,
  signing, physical device or shared writable world state is asserted by
  those tests.
