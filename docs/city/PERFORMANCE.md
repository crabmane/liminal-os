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

M4 source evidence: the civilization-report Node test with the
LIMINAL_CIVILIZATION_GODOT environment variable uses the real existing
world exporter and verifies the Godot 2D and 3D report readers. The 3D
view is modal and reads at most 8 KiB once per explicit confirmation;
no polling, agent execution, background service or rendering benchmark
is implied. M3 integrated baseline: 629 Node tests, 609 passed, 1
skipped, 19 failed with unchanged Discord AF_UNIX socket EPERM.

M4 follow-up regression: the roster uses a bounded scrolling identity
list and compact controls, preserving the existing keyboard order.
A 16-row fixture with maximum-length names and professions verifies
every displayed identity and every control stays inside the 960x600
headless viewport, including the new census action.

## M11 bounded headless source lifecycle measurement

Tested from the M11 working tree based on remote `375ba2ae`
(tree `6c97b529aa4ec4208af6da05b62579484d7522ce`)
with the registry integrity correction described in [SECURITY](SECURITY.md).
Godot 4.8 stable.official.6b1d9928d, Linux x86_64 cloud kernel 6.18.64,
960x600 SceneTree viewport, disposable XDG data/config/cache; hardware/GPU
identity unavailable in the host sandbox. Run:

```sh
python docs/city/measure_city.py "$(command -v godot)"
```

This external-only source probe instantiates and frees the actual Archive
scene four times per process. Each cycle previews all four decor presets
across seeds 0/42/9999, repeats the same seven existing explicit travel
choices three times (21 transfers per cycle through the current map and
collision gate), checks compact map bounds and focus restoration, verifies
no observer or release metadata request starts, and checks the bounded
mesh cache plus unchanged node counts. Only the initial explicit cosmetic
save changes the disposable profile; a separate second process reopens
the same v2 seed9999/minimal record without modifying its bytes. A third
process uses a separate profile and a tampered copy of the bundled
registry and requires actual kiosk registration refusal.

Observed one fresh three-process run:

| Process | Wall seconds | Child user CPU sec | Child system CPU sec | Route-loop wall seconds (21 explicit transfers, range across 4 cycles) |
|---|---:|---:|---:|---:|
| First | 3.807 | 0.813 | 0.420 | 0.6935–0.7177 |
| Reopen | 3.421 | 0.479 | 0.398 | 0.6866–0.7122 |
| Tampered registry refusal | 0.778 | 0.580 | 0.163 | not tested |

The Python Linux resource monitor reports cumulative maximum RSS across
reaped child processes of 113344 KiB (~110.7 MiB). This is neither a
per-phase maximum nor GPU memory. The Godot Performance monitors report
3533 objects, 16 resources, 830 total tree nodes (798 descendants including
the actual scene root) in all eight loaded cycles, and 1621 objects, 16
resources and one tree node after every teardown. Three pinned mesh
scenes remain cached across scene recreations (the fourth allowed asset
is deliberately not placed). Population is bounded in this test, not
proof of arbitrary long-duration leak freedom. The test asserts stable
scene/tree counts and allows a small object-count tolerance rather than
failing on timings or platform-specific RSS.

All wall values include scheduled process/physics frame waits: not
single-frame CPU cost, rendered FPS, native display latency, or GPU
performance. The test does not prove usability with screen readers,
graphics driver behavior, sustained play or physical Raspberry Pi
capacity. Native graphical and cross-platform exact-release gates remain open.

## Technology annex v3 follow-up

The same Linux x86_64 Godot 4.8 headless lifecycle probe, now 27
checked transfers per cycle including both annexes, measured 1013
scene nodes, 4007 objects, 16 resources, and three cached mesh scenes
in all eight loaded cycles; 1621 objects and one tree node after each
teardown. The cumulative reaped-child maximum RSS was 113740 KiB
(about 111 MiB). First/reopen wall durations were 4.771/4.088 seconds
including deliberate process/physics waits; no leak, FPS, GPU, native
desktop or device performance certification is implied. The deliberate
tampered-registry process also refused kiosk registration.

## Agent annex v4 follow-up

The Linux x86_64 Godot 4.8 headless lifecycle probe now makes 30 checked
transfers per cycle across all three annexes and unchanged Central routes.
All eight loaded cycles measured 1118 scene nodes, 4217 objects, 16
resources and three cached mesh scenes; teardown returned to 1621 objects
and one tree node. Cumulative reaped-child maximum RSS was 114848 KiB
(approximately 112 MiB). First/reopen wall durations were 4.938/4.544
seconds including deliberate frame waits. This is not a rendered FPS,
GPU resource, long-duration leak, real desktop or device benchmark.

## Research annex v5 follow-up

Linux x86_64 Godot 4.8 headless lifecycle probe now makes 33 checked
transfers per cycle across the four annexes and existing Central routes.
After removing the duplicate Agent/Research shared partition, eight
loaded cycles measured 1202 scene nodes, 4405 objects, 17 resources
and three cached mesh scenes; all teardowns returned to 1622 objects and one
tree node. Cumulative reaped-child maximum RSS was 116312 KiB (~114 MiB).
First/reopen wall durations were 5.231/5.136 seconds including deliberate
frame waits. This is neither an FPS, GPU, sustained-load nor native device
benchmark.

## Enterprise annex v6 follow-up

The Linux x86_64 Godot 4.8 headless lifecycle probe now makes 36 checked
transfers per cycle across five annexes and existing Central routes.
Eight loaded cycles measured 1292 scene nodes, 4607 objects, 18 resources
and three cached mesh scenes; teardowns returned to 1623 objects and one
tree node. Cumulative reaped-child maximum RSS was 117980 KiB (~115 MiB).
First/reopen wall durations were 5.380/5.586 seconds including deliberate
frame waits. This is neither rendered FPS, sustained-load, GPU, native
device nor actual server-work performance evidence.


### Retail base-node reuse (bounded session)

Streaming still retains exactly three adjacent aisle roots and two solid
caps. Previously the evicted root and every base box, mesh, material,
collision shape, lamp and sign were destroyed and rebuilt on every new
aisle. The current transfer detaches only nonresident roots, rebuilds their
logical ID and complete ordered geometry using owned reusable resources,
and reattaches after resetting transforms, dimensions, materials, collision
and labels. The temporary per-old-root slot collections are limited to ten
solid boxes, twenty-two visual boxes, two lamps and one sign. Variable
surplus trim slots are queued for destruction immediately (Godot frees them
at its normal end-of-frame cleanup); no detached cache survives the
transfer or session. The fictional overlay is always discarded and
regenerated from current per-index state (not pooled); ordinary per-index
collection remains only within the active session. Every base mesh and
collision shape has its own node/resource instance, not a shared mutable
cross-room asset.

Measured by actual fixed-frame headless traversal, seed 42:

| Full forward/reverse | Room roots created / reused | Solid boxes created / reused | Visual boxes created / reused | Lamps created / reused | Signs created / reused |
|---|---:|---:|---:|---:|---:|
| 12 sectors | 3 / 18 | 30 / 180 | 65 / 270 | 6 / 36 | 3 / 18 |
| 24 sectors | 3 / 42 | 30 / 420 | 97 / 620 | 6 / 84 | 3 / 42 |
| 48 sectors | 3 / 90 | 30 / 900 | 151 / 1358 | 6 / 180 | 3 / 90 |

These are actual base-node allocation/reuse counters, excluding the fixed
frontier caps and optional ephemeral fictional props. At the 48-sector
traversal the 90 reused room roots and 900 reused solid bodies also retain
their actual original mesh/material/shape instance IDs; tests inspect them
and verify retired aisle physics disappears. Actual prior deterministic
geometry hashes and full 12/24/48 routes are checked, including the
story-active root transfer and distinct new overlay. Three-room resident
peak was 220 descendants / 88 meshes / 32 collision shapes. On complete
extended traversal and return the Godot monitor counts were 1939→1939
nodes and 25→25 resources. No elapsed-time speedup, native FPS, device
or long-running physical-hardware benchmark is claimed; the extra
instance-ID/physics assertions alter the headless test cost.

## Optional native Atrium draw-cadence check (external source tooling)

This explicit, user-operated tool is separate from the packaged smoke
journeys and headless lifecycle probe above. It is not run at startup,
not included in release packages, not an auto-upgrade decision and not a
GPU stress test or a test of every city district. It makes a bounded
paired measurement at the existing Central Atrium directory arrival,
original lightweight visuals followed by the actual 512 high-detail
material/rounded geometry path, on the same device, same renderer and
fixed 960×600 application viewport. No actual user profile, provider,
credential, network operation, global settings, GPU clocks or hardware
configuration is accessed or changed.

Run from a reviewed clean checkout of this source on your desktop, with
Python 3 and official Godot 4.8 stable installed. Keep the resulting
window visible, focused, windowed, at its initial size and do not enter
controls or move during the roughly two short measurement phases. The
harness will close the temporary window. For a first conservative check:

```sh
python docs/city/measure_native_graphics.py /path/to/godot
```

On Windows replace `/path/to/godot` with the quoted path to the official
Godot console executable. On macOS use the quoted executable inside the
Godot app's `Contents/MacOS` directory. On a supported desktop, separately
run an explicit Forward+ comparison; the harness refuses a fallback
renderer instead of silently relabeling it:

```sh
python docs/city/measure_native_graphics.py /path/to/godot --renderer forward_plus
```

To save the JSON report in a **new** local directory instead of relying
on terminal output, add `--output-dir my-atrium-proof`. Optional explicit
`--screenshots` with that option also saves `original.png` and
`high512.png`, captured directly from the isolated application's own
viewport **after** the timed portion of each phase. These are not desktop
screenshots: no other windows, screen-capture APIs or real account data
are accessed. There are no images by default and no automatic uploads.
The local report includes engine-reported hardware adapter and driver
information and viewport/cadence; review it before sharing. If a launch
or native renderer fails, close it and retry the default GL Compatibility
command (without `--renderer forward_plus`). Do not bypass refusal or
change drivers, clock speeds, power limits or thermal settings to get a
report. The normal LIMINAL OS defaults and remembered preferences are
unchanged.

The wrapper uses a fresh disposable set of all supported platform user
data environment roots and a random fixed marker. The script checks the
engine's actual `user://` root and marker and refuses a foreign record
before loading the scene. If a platform ignores the temporary data root,
no benchmark runs. It rejects headless, known software/dummy driver,
missing adapter identity or renderer mismatch, low power, fixed-fps
and rendering overrides, focus loss or resize, a changed pose, a modal,
unexpected profile mutation and 256 fallback falsely labeled 512. These
checks are a bounded ordinary local QA boundary, not a same-user race or
GPU identity attestation sandbox. A real native display is necessary:
headless and known software paths intentionally emit no numeric results.

Each phase discards 60 real post-draw callback intervals as warmup, then
measures 240 consecutive `RenderingServer.frame_post_draw` notifications
with the monotonic microsecond clock and increasing actual drawn-frame
count. No render time is fabricated from process delta or `--fixed-fps`.
The sample window is bounded to 35 seconds per phase; the complete child
process has a 90-second timeout. A partial/interrupted measurement yields
no completed report. The report retains all intervals, the nearest-rank
P50/P95/P99, min/max and elapsed-time-derived observed draws per second.
These are end-to-end observed draw-callback cadence (including CPU,
scheduler and VSync), **not GPU frame execution time**, display scan-out,
input latency or a general FPS promise. Actual renderer, display backend,
reported adapter, vendor/API version when available, viewport, reported
refresh rate, VSync and max FPS are included; unavailable optional fields
are null. Positive actual last-frame object/primitive/draw-call counters
are included when reported, not fabricated zeroes. The source Git HEAD
and tracked-change state, when locally available, are metadata, not a
cryptographic attestation of every source or asset. A native result must
still be reviewed for hardware identity, exact revision, settings and
visual quality. Repeat on the same idle device before comparison.

**Verified locally, not a native benchmark result.** The external Python
contract test checks malformed/duplicate/oversized receipts, nonfinite and
invalid counts, fixed 240-sample bounds, nearest-rank percentiles with an
outlier retained, unknown vs reported data, known software refusal, new
output directory and all three platform-specific expected paths. With the
opt-in executable below, the actual Godot 4.8 headless launch refuses in
both requested renderer modes (including screenshot request), and the
separate actual source prerequisite mounts the shared native probe's
existing directory arrival, exact 64 material targets, 21 rounded targets
and five mesh types; it verifies original→actual 512→restored original,
rejects movement and falsely substituted 256 status, and checks the actual
fresh marker against wrong nonce/path/foreign profile records. None of
these tests time displayed pixels or produce native screenshots.

```sh
cd docs/city
LIMINAL_NATIVE_GRAPHICS_GODOT=/path/to/godot python -m unittest -v test_measure_native_graphics
```

Actual native adapter identity, frame-post-draw timing, viewport image
capture, cross-platform native profile behavior, AAA art quality and
60/30 FPS goals remain unverified until a real owner-operated desktop run
succeeds. No synthetic fixture is counted as a real renderer report. No
high-detail default, renderer-specific visual effects, release gate or
criterion credit is implied by this tool's implementation.
