# City performance and validation

The first Central District adds a small bounded primitive plaza to the
existing GL Compatibility Godot scene. Its flat materials and static
lighting require no new rendering backend, continuously running worker,
per-frame model calls or network services. Collisions are simple boxes.
Seed preview updates existing facade material colors only.

Headless walkthrough tests verify the actual character collision path,
city perimeter and physical/conventional tool routes. They do not measure
rendered performance, GPU load, native installation, or accessibility
beyond tested keyboard focus and viewport bounds. Record platform/hardware,
driver, exact commit, resolution and frame-time distribution next; do
not infer 60/30 FPS, Raspberry Pi 3D support, four graphics presets,
or chunk streaming from these tests.

Local engineering evidence (Godot 4.8, Linux x64 cloud host, not a user's
desktop): existing Atrium, Crew portraits, Update Center and the Central
District walkthrough passed in headless source runs. The Node registry
test (including byte equality) and offline core rehearsal passed. Full
Electron Node suite: 614 tests, 594 passed, 1 skipped, 19 failed with
Unix socket EPERM in the pre-existing Discord tests. The local Godot
3D Linux x64 archive repeated byte-for-byte across two exports; native
package startup and graphical checks remain distinct gates. No rendering
benchmark or hands-on install is asserted here.

M2 local source rehearsal: the map reads the actual character pose
once when opened (movement is suspended in the modal), renders a
bounded four-marker schematic, and issues a real collision query only
when selecting a destination. Headless Godot 4.8 Linux rehearsal
verified the existing directory order and 960x600 panel bounds, actual
position/facing, all four physical F routes, refusal of an inserted
collision obstacle at every approach, no arbitrary/planned teleport,
and no layout/notebook/traveler writes. M1 city rehearsal also passed.
These are source/control/physics checks, not measured rendering or
native graphical accessibility evidence.

M3 actual Godot geometry totals 6048 rendered triangles across four
decorative instances (3552 + 1848 + 324 + 324); the 516-triangle subway
model is validated but intentionally not placed. Original geometry is
parsed once per process and cached; startup CPU cost, graphical FPS,
GPU memory, device-specific resource limits and scaling remain unmeasured.
