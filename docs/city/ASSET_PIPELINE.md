# Original city asset pipeline

M1 introduced Godot primitives, with meter-scale boxes, simple collision
shapes, shared material palette names and a small fixed block inventory.
No downloaded models, textures, external asset licenses or audio are
required. Visual strips and facade details have no collision bodies;
solid perimeter, towers, plinths, lamp posts and kiosks do.

The [original Blender starter kit](../../assets/city/README.md) now
provides four real authored GLBs, editable Blender source, collision metadata
and validation tools. All four GLBs reproduced byte-for-byte and reimported
successfully; the documentation render is an actual asset render, not game
footage. M3 loads the four exact original GLB resources through Godot at runtime; two street modules and the office/hotel skyline are visible scene nodes. The subway mesh is validated but not placed. Collider integration for imported geometry, interiors, light baking and streaming remain later work.
Existing primitive geometry and collision remain independent of the decorative mesh kit. Native package validation of these exact inputs remains open. Reuse an original
repository-owned library rather than pulling copyrighted assets.
Imported assets must be treated as untrusted data, validated for limits
and scripts/URI references before they can enter a future renderer.

See [runtime city kit](../../editions/godot-3d/CITY_KIT.md) for the fixed-byte
loader, explicit packaging allowlist and failure behavior. Actual integrated
source geometry and four kiosk routes passed. Two clean Linux-preview PCKs
(457852 bytes each) repeated SHA-256
`9a3af5d17ab764394c0c723dac3d08a7d0750fad9a62e6bcd939db8a4d5e7a1f`.
Mounting the pack from an unrelated directory passed the actual navigation
rehearsal including four decorative asset instances. This is a resource pack,
not a verified executable installer or graphical measurement.

With v9 Transit station, the pinned HotelBackdrop placement moves from (12,0,97) to (38,0,97) to avoid visible crossing of the new walkway. Asset digests and all four decorative variants are unchanged. Actual imported triangle segment checks cover fixed visitor centerlines with three heights/offsets and verify the old crossing as a negative control; hotel world AABBs are outside all reviewed walkable footprints. No visual-frame or performance claim follows.


## Broadcast CRT console

The separate original [Broadcast CRT](../../assets/broadcast/README.md)
uses 624 triangles and a pinned 40,088-byte untextured GLB. It is authored
in meter-scale Blender with a reproducible script, and the documentation
preview is rendered from the exported bytes (not a game screenshot).
The three existing west-facing studio monitor positions use the mesh-only
asset, while keeping both original solid box colliders unchanged. Every
actual imported triangle fits inside their union. Invalid or missing
asset bytes leave the original visual boxes and functional terminal intact.
The existing four Retail catalogue assets and manifest remain unchanged;
Broadcast has its own exact path and package digest allowlist.


## Curtain Archive decorative drape

The separate original [Curtain drape module](../../assets/curtain/README.md)
contains 268 triangles and normalized authored UVs without an image,
texture, animation, script or emission. Its exact 24,188-byte GLB
replaces each former render-only fold box at the same forty positions.
Opposite wall placement faces inward and stays inside each previous
decorative envelope; all forty instances share one decoded mesh.
Existing room wall/bench collision, route, journal and other asset
catalogues remain unchanged. Invalid/missing raw bytes (including after
a valid cached decode) restore original render-only boxes.
The separately allowlisted source/package folder has independent pins.
The CPU Blender preview renders the actual exported modules; not a native
Godot screenshot or performance benchmark.


## Curtain original seating

The separate [original waiting-room banquette](../../assets/seating/README.md)
uses 568 low-poly triangles and normalized authored UVs. Two placements
share one decoded mesh resource and fit the existing Curtain seating
collision envelope. The original solid collision bodies and routes remain
unchanged; the prior primitive visual is hidden only for valid exact
pinned mesh bytes, and missing/tampered bytes retain the original visual.
The separate source/package pins leave the Retail, Broadcast and drape
asset folders unchanged. The preview is a CPU render of the exported
mesh, not native Godot graphics or a performance benchmark.


### Retail shelf fascia (original fixed visual trim)

Six existing sample aisle bays retain their exact seed-colored box meshes,
collision shapes, identities and dimensions. The MIT-licensed original
`RETAIL_FASCIA` GLB replaces only the three narrow horizontal trim strips
and header on each bay, mirrored toward the central aisle. Every transformed
triangle remains in one of the four prior, separate render-only boxes.
The 248-triangle mesh is shared across all six instances. Missing or
mismatched bytes (even after a valid in-process decode) restore the prior
four primitive trims, with no change to collision, catalogue entries,
room preset, streaming, layout schema or permissions. The package pins the
separate raw GLB/manifest and compares them to the original Blender output;
no arbitrary asset path or external texture is accepted.

`assets/retail_fascia` contains the reproducible source, original GLB,
manifest, binary validation, Blender reimport validation, and a CPU preview
showing the fascia with the previous primitive bay as preview-only context.
The preview is not a native Godot desktop capture. No performance or
graphical hardware claim is made from source/headless validation.

The Node city-layout contract asserts the complete exact raw export list, including only the fascia manifest and GLB added here, and excludes the new smoke driver script/UID.


### Optional original room ambience

Godot 3D Curtain Archive and Retail sample aisle have an explicit optional
**Room hum** control. The original MIT-licensed procedural implementation
in `room_ambience.gd` uses no recorded samples, music, melody, arrangement
or external asset. A local deterministic integer noise generator, cyclic
33-sample moving-average filter, quiet hiss and stationary 60 Hz triangular
electrical hum produce a two-second 24 kHz mono PCM16 loop (96,000 audio
bytes), bounded below 1,400 PCM units. Source validation measured peak 661
and a 10-unit seam transition versus a largest ordinary 303-unit sample
step. The loop has no rhythmic or melodic progression. One lazy
AudioStreamWAV and AudioStreamPlayer are reused per scene; default off,
25% session-local volume, explicit zero mute. Leaving either room, opening
a tool, hiding the HUD/window, application focus loss or shutdown disarms
playback; no automatic restart or persistent file/setting. No ambient sound
implies actual equipment status, agent work or telemetry. Generated dream
and expedition spaces, 2D and Electron are not part of this first slice.

Headless tests inspect exact PCM data, loop metadata, keyboard focus and
Godot AudioStreamPlayer play/stop state, including a timer beyond one
buffer. The hide signal was exercised with a real child Window because Godot does
not permit programmatic hiding of its main window. Native minimization is
guarded in the host and focus-loss notifications disarm audio, but native
window-manager events, audible volume balance and hardware output remain
unverified.

### Bounded Retail asset geometry inspection

The existing signed Retail catalogue now offers a separate explicit
geometry inspection alongside hash-only verification. It measures actual
triangles, meshes, surfaces and asset-local metre AABB from the same four
fixed pinned original City Kit assets using a temporary passive decode.
See [runtime loading and geometry inspection](../../editions/godot-3d/CITY_KIT.md).
No arbitrary import, cache changes, scene insertion, new storage or
network. This is static source geometry inventory, not native rendered
performance evidence.
