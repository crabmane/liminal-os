# Outdoor local-time atmosphere (M9 source slice)

The session-only opt-in controller creates a camera-local copy of the existing
world environment. It interpolates fixed midnight, dawn, noon and dusk palettes
in actual local civil time (OS clock, no geolocation, no weather lookup). The
ambient light energy stays within 0.48–0.82. The subdued palette changes sky
background and ambient light only, not geometry, directional lights, collision,
operational events, stored records or indoor lighting. The original global
environment remains untouched, and each camera's prior environment is restored
on disable, leaving the outdoors, changing cameras, or teardown. The controller
never takes over an unrelated camera. No audio, network, weather or persistence.

Host integration attaches the module after the actual first-person and
CentralOverviewCamera cameras are created, calls `bind(walker, camera,
city_overview.get_node("CentralOverviewCamera"), env.environment)`. The HUD exposes a
keyboard-accessible toggle only in the exterior while no tool panel owns focus;
default off on launch, no profile writes. `set_enabled(value)` applies a real
clock reading immediately; while enabled the module reads the OS local clock
once per second and restores when indoors. `refresh_hour(hour)` is deterministic
and directly testable, not a user-facing fictional clock.

Actual headless source rehearsal:
`python editions/godot-3d/smoke-city-atmosphere.py /path/to/godot` uses the real
Archive scene, camera switching, outdoor/courtyard and indoor positions,
explicit hours, local wall clock and prior camera override restore. All native export presets exclude
`smoke_city_atmosphere.gd,smoke_city_atmosphere.gd.uid`; existing Godot source CI
now exercises the rehearsal. Actual HUD keyboard toggling is tested at 960×600
and 600×960, with prior overview routing preserved and courtyard toggle focus retained.

Native graphical presentation/readability and other-platform packaging remain
unverified. Rain, fog, seasons, traffic, pedestrians and ambient audio remain
open. This is an actual atmosphere property change, not a claim of rendered
screenshots or completion of M9.

Exact integrated source `f5977f5e34bbd6257dc6f1e682a3213e42190053`
produced two clean Linux-preview resource packs (473604 bytes), both
SHA-256 `93f50f7c4c4c10792a8d51b19223edeaefd09974988c411ae458023d5dca4afb`.
From an unrelated directory, actual mounted resource-pack atmosphere and
City navigation rehearsals passed. Native rendered lighting and executable
installation remain unverified.

## Optional soft outdoor mist

The existing camera-local Environment controller now exposes **Mist: off /
Mist: soft** in the outdoor HUD. The original clear view is the default.
In Central first person, Tab after Reset turn; in the outdoor courtyard, Tab
after City palette. The forward ring returns to Open Archive; reverse Tab
returns through the original controls. Click or Enter toggles the same
setting. It is a session-only cosmetic effect, not a report of actual weather.

The original Environment is copied, never mutated. Godot's standard
non-volumetric depth fog starts at 8 m, reaches a maximum density of 0.28
at 70 m, and uses a subdued ambient-dependent tint. No height fog, sky
obscuring, sun scatter, volumetric fog, particles, extra lights, simulation,
network access, location lookup or camera movement are added. The near-view
fog range is excluded by the configured depth start; actual rendered
visibility/contrast still needs native visual testing. The existing clock and
Hotel palette can remain independently active. Disabling mist restores every
changed fog property to the baseline copy; disabling the last active mode
restores the exact former camera Environment.

Mist suspends during normal tool panels, fixed overhead view, foreign camera,
indoor areas, generated Dream/Retail sessions and Roofline flight; returning
to an ordinary outdoor first-person view restores the session preference.
Roofline retains its own existing environment, and no later host environment
assignment is overwritten. No save file or registry is changed.

Official engine reference:
[Godot 4.8 Environment](https://docs.godotengine.org/en/4.8/classes/class_environment.html)
and [renderers](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html)
describe standard depth/height fog and the separate Forward+-only volumetric fog.

The source rehearsal extends the existing atmosphere wrapper with a mist
stage: actual Environment fields, independent clock/Hotel composition,
restoration/host ownership, both compact viewport shapes and guide, forward
and reverse focus rings, actual modal/overview/foreign/indoor/Dream/Retail/
flight context transitions, unchanged world resource/geometry/profile and
restart reset. Native graphical appearance, accessibility and performance
remain unverified; this is a configured engine effect, not an AAA or FPS claim.

## Optional Atrium downlights and shadow detail

The ordinary first-person Central Atrium has the independent **Atrium light**
cycle after Mall directory and an explicit **Reset lights**. Original
(the existing scene, no added lights) is the launch default. **Warm** adds
two original static warm downward spot lights beneath the existing ceiling
strips at local coordinates (0, 4.48, 11.8) and (0, 4.48, 20.4). **Detail
shadows** enables real-time shadows for those same two lights. Selecting
Original or Reset releases the optional group. The setting is session-only,
not stored or shared with the outdoor clock, Hotel palette, mist, AA or FOV.

Each SpotLight3D points down at the mall floor with 6.2 m range, 45-degree
angular radius, warm tint and modest fixed energy. Even the conservative
axial cone-radius calculation stays within the original concourse footprint;
the existing strips, shaded materials, walls, basin and collisions remain
unchanged. No external assets, animated lighting, shadow-atlas settings,
renderer switch, hardware tuning, new geometry or operational state are
introduced. No light resource is allocated until explicit opt-in. Only
ordinary Atrium first-person exploration shows the group; opening any
modal, changing to a foreign camera, travelling to another room/overview,
generated Dream/Retail or Roofline flight suspends it and disables
both shadows. Returning resumes the same session mode and two owned
lights. Shadow rendering has an additional actual engine cost; its visual
appearance and performance on devices have not been measured here.
Original is the low-power option.

Official engine reference: [Godot 4.8 SpotLight3D](https://docs.godotengine.org/en/4.8/classes/class_spotlight3d.html)
and [Light3D](https://docs.godotengine.org/en/4.8/classes/class_light3d.html).
The source stage checks the actual fixed light positions, downward basis,
cone bounds against the existing Atrium, actual original ceiling strips,
light colors/range/energy/shadow properties, original object/material and
collision identities, same visitor and owner Environment/FOV/AA, keyboard
cycle/reset and forward/reverse focus with the existing guide and target
ring, both compact viewports, stale/modal/foreign/flight/travel and generated
scene boundaries, release, no profile writes and restart default. The
headless test verifies resource properties, not rendered pixels, native
accessibility, FPS or an AAA graphics result.

Exact reviewed source b610d1d83843f6d9271825c14dfb6e1f4e4a425e tree
a5af5817f2ee75f77f26933dd2c00cc5a5384313. Author/independent actual
Godot4.8 atmosphere3/3, navigation6/6, overview2/2, calculator83,
Dream and Atrium flight/reopen. Independent actual floor rays at the
two registered spot positions hit the Atrium floor (0,0,11.8) and
(0,0,20.4), seven modal suspensions disable shadows, five out-of-bounds
positions refused despite stale room label, 100 updates preserve
owned light identity and count; no profile changes. Author two clean
runtime-only PCKs 1,685,968 bytes identical SHA256
9cd1e9b5270fe48ee4e181c89b6c58c17742406bbf39e4c4e70ffbe14b71894f,
both actual mounted lighting and prior stages; independent same-size
PCK SHA256
377f2bb1a00799f627374f02e75e365b3f7b467c7d1d693313404b7360d85142
mounted from unrelated directory and five hostile adjacent fixtures
ignored. Export procedures differ in checksum, no cross-machine claim.
Headless 100 Original/Warm/Detail/reset cycles on Intel Xeon Platinum
8573C: 2081→2081 nodes, 43→43 resources, peak2084 (owned three),
static allocation +9824 bytes; elapsed 2.076s including 300 headless
frames. This is resource-lifecycle evidence, not rendered performance
or GPU shadow cost. Root exact combined atmosphere3/3, distribution19/19,
manifest2/2, feature-specific source blobs unchanged.

## Optional Transit station enamel and bronze wall detail

In the normal lower Transit hall HUD, the keyboard order remains
Directory → Lift, then the existing station detail control (originally
**Station walls: Original/Detail**, now the first two modes of
**Station visuals**, described below). Original is the default, creates
no optional mesh, and is the lower-power choice.
Detail is session-only and creates a passive original north wall kit
above the existing bench: sixteen pale enamel tiles and four bronze
edge pieces, 20 mesh instances / 240 triangles, three shared BoxMesh
resources and two shared original materials. Enamel #c6c9b5 roughness
0.34 / metallic 0.08; bronze #9b8862 roughness 0.47 / metallic 0.55.
No texture download, new collision, light, camera/AA setting, telemetry
label, path, registry destination, permission or persistent setting.
All geometry is original code-native MIT work.

The exact lower-station first-person view, unchanged registry and no
modal/overview/flight/upper landing are required. Leaving context hides
only the optional kit; returning to the valid hall resumes the explicit
setting. Switching back to Original releases the owned resources.
Keyboard focus, previous lift/transfer routes, original wall and bench,
collisions and profile are preserved. Independent actual wall ray retains
original collider hit z104.3; original wall AABB position (13,0,104.3),
size (18,4.2,0.399994); all optional mesh AABBs end strictly inside the
actual wall's interior face. No new collision object.

Corrected exact source 5ada22fc3a0b584afc9bee65a7bccf1c20beca97,
tree c20cc41a500c49c55f6db67efd5035356bfa5c1a, preserved
952b2a1c7b535d1932f55faad3d4fca810dcb5b5. Initial source/mounted fixture
sometimes restored an emptied registry without waiting for physics;
corrected test waits for actual physics then process, asserts wrong
active room and immediate stale refusal while invalid, exact normal
room on restoration, no weakened geometry/lifetime checks or production
changes. Author and independent full source atmosphere4/4, author prior
navigation6, overview2, calculator83, device read/reopen, history25
review/reopen. Author two clean runtime PCKs identical 1,694,480 bytes
SHA-256 ad1c2975c43b5f894cb0d4b72ec5a3c859a5a167a50fe3195dbe298d56f9e567,
both mounted from unrelated directories and five adjacent hostile
fixtures ignored. Independently exported same-size PCK hash
5017121c25283a56dc66b47b76c02671b6552697d0f0c75ee0982d935d3727bf,
mounted Transit/Atrium/mist 3/3 and actual lift/Broadcast routes, original
settings/focus and collision checks. Actual headless 10 toggle cycles
2,102→2,102 nodes (peak 2,123), 43→43 resources; no retained optional
resources on reset. Separate export procedures have different hashes.
This is structural and actual mounted headless runtime evidence, not a
rendered screenshot, native visual-quality/FPS or AAA graphics claim.

Root exact combined actual source atmosphere4/4, navigation6/6 and
distribution/asset tests19/19 passed; Transit lifetime numbers reproduced.


## High-fidelity Atrium surface pass

The development direction is to replace the forced retro/PS2 visual style
with original high-quality architecture, lighting and materials, while
preserving the optional lightweight presentation. The first concrete
material pass covers the currently playable Central Atrium. It is not a
claim of complete AAA graphics, a rebuilt city, a ray-traced renderer,
or validated native visual quality.

On the actual Atrium HUD, the keyboard-accessible **Surfaces: High detail**
toggle applies real per-pixel StandardMaterial3D finishes to 51 explicitly
registered existing meshes. The original floor, plaster architecture,
shutters and water retain their original geometry, collision, placement
and base tint identity. Four original periodic 256×256 RGB8 texture
families are generated locally: polished terrazzo aggregate with recessed
less-polished grout, subtly mottled plaster, parallel brushed metal,
and quiet static still-water ripples. Each has separate albedo,
roughness and normal maps, full mipmaps and anisotropic sampling;
triplanar world scaling prevents stretching one small tile across a
whole wall. Map generation does not read files, send network data,
use an external asset or alter hardware settings. Metal has an actual
metallic material response; water is static opaque with normal
variation and no claim of real reflected geometry, SSR, waves or current.

The existing **Detail shadows** Atrium selection is independently
composable: it operates the same two owned downlights, without adding
another light or changing the scene/camera environment. Surface detail
is explicitly selected for the session on supported Godot material
renderers and refused while Godot's low-resource processing mode is
enabled. No GPU performance is inferred from the renderer or CPU.
Until actual desktop visual and frame-time tests are available,
Lightweight remains the safe default; high-fidelity is the intended
future desktop quality direction, not a claimed hardware-validated preset.
The separate lightweight mode and 2D editions are preserved.

There are exactly twelve texture map resources shared across the 51
targets, totaling 3,145,716 RGB8 image bytes including CPU mip levels
(approximately 3 MiB; not measured GPU allocation). On this isolated
headless Godot 4.8 host, initial explicit construction measured
1,056 ms and 1,017 ms on two source executions; other runs measured
roughly the same. This is CPU resource construction time, not FPS,
GPU throughput or frame-time evidence. Nothing is generated at startup.
The selected high-quality resources are retained once while temporarily
suspended to avoid regeneration on every tool/camera return. Returning
to Lightweight or low-power processing releases the extra material
references and maps; a later explicit selection can generate them
again. Existing material ownership is checked/restored by identity;
an independent later material assignment is not overwritten. Only
ordinary first-person Atrium context offers the toggle.

Verification uses actual mounted Godot source and the same existing
external atmosphere smoke path. Actual map bytes, mip sizes, roughness
and normal variation, floor grout, deterministic re-generation, exact
geometry/collision/registry/environment invariance, compact keyboard
navigation, independent light composition, synchronous modal restoration,
foreign camera and City travel, independent material assignment, low-power
and explicit reset, and fresh scene default all passed. Existing original
light/fog/transit atmosphere modes, seven City navigation stages, both
overview stages, City route/persistence and package registry checks remain
intact. This environment has no graphics display or physical GPU. A
non-networked dummy Xorg display attempt failed to establish local/Unix
listening sockets; that restriction was not bypassed. A contact sheet
was made from actual Godot map data for inspection, but it is texture
data, not a rendered scene screenshot. Native screenshot quality,
renderer-specific normal/specular behavior, lighting/shadow quality,
photo evaluation, measured frame times and real device benchmarks
are unverified. Additional realistic original architecture, surface art
resolution/detail, coherent lighting/reflections, character/environment
assets and measured device-specific quality defaults remain required.

Resource-pack verification: two independent normal clean shipping
copies on this filesystem used the existing sealed export and exact
new helper UID. Both Linux resource-only PCKs were byte-identical,
1,782,592 bytes, SHA-256
`c510c51cbff50a0c8a0eea7f37081b9a7f5b48acf7240ed317508479fb64a342`.
The shipping copy did not include the smoke script. Both PCKs were
mounted from separate unrelated directories with the external actual
high-detail test and passed; initial mounted CPU resource construction
was 1,053 ms and 1,010 ms respectively. Existing distribution source
tests 16/16 and strict city registry/exclusions 1/1 passed. This does
not establish cross-filesystem reproducibility, native installation,
rendered output or stable release qualification.


## High-detail rounded architectural geometry

The subsequent high-fidelity slice extends the **same** explicit Atrium
surface setting rather than introducing another runtime or overlapping
quality button. Original rectangular shafts and trim are visually
shaped into bounded, smooth-normal rounded architecture. Five fixed
types share five real ArrayMesh resources: six .52×4.9×.52 m shafts
(25 mm bevel), six .69×.4×.69 m plinths and six .72×.35×.72 m capitals
(35 mm bevel), one 4.6×.60×3.4 m basin shell (55 mm bevel) and two
2.2×.07×.64 m bench tops (12 mm bevel). The bevel sections use six
adjoining, smoothly joined face grids with real indexed triangles,
normal vectors, tangent handedness and UVs. There are 300 triangles
per module, 6,300 triangles over the 21 existing instances instead
of 252 flat-box triangles; five shared meshes have 69,840 bytes of
raw returned vertex/normal/tangent/UV/index arrays (not measured
VRAM). The render mesh stays inside and reaches the original exact
AABB; collision remains the original box, so the millimetre-scale
bevels do not create new navigable space or invisible shortcuts.
No node, collision body, light, route, ID or service is added.

The twelve trim pieces and basin shell also use the existing original
terrazzo material family in their own existing base colors, expanding
the material targets from 51 to 64 without adding another texture
family; still exactly 12 map resources / 3,145,716 returned RGB8
mip bytes. Mesh and material plans are created atomically before
assignment and use the same session/camera ownership. On suspension,
independent later mesh and material replacements are preserved;
failed ownership reacquisition refuses the high-detail plan. Both
resource sets are released on Lightweight, low-power mode and scene
exit. No high-detail allocation occurs by default.

Actual Godot 4.8 mounted source checks verify exact counts and bounds,
finite unit normals/tangents and clockwise outward winding, no
degenerate triangles, UV validity, at least 100 curved normals per
mesh and continuity across welded seams, 152 unique welded points,
each edge shared by two faces and Euler characteristic two. Rebuilt
pillar arrays are identical. The original node poses, parent identity,
colliders, view settings, registry and profile remain unchanged.
Walking the original dry aisle around the basin and to the west
bench still opens the actual physical radio with F (no audio started);
the original walked directory route still opens the calculator with
C, and both close without moving the visitor. Modal opening restores
lightweight visuals, Back resumes the same previously allocated mesh
and map resources. Existing environment and Detail shadows remain
independent; no additional lights, reflection simulation or FPS claim.

Actual isolated headless CPU construction of both plans measured
1,061 ms and 1,082 ms on successful source runs. Existing atmosphere
five stages, navigation seven stages, overview two stages, City real
route/persistence, distribution source16/16 and city registry1/1
passed. This is source/mesh resource verification, not native
graphical output or general performance. Native high-fidelity quality,
rendered materials/shadows and real device frame-time tests remain
unverified. The lightweight original remains a safe selectable
fallback; the explicit higher-quality direction is not yet an
automatically measured desktop default.

Two independent normal clean shipping copies on this filesystem
retained the actual new geometry helper UID and used the existing
sealed Linux resource-only export. Both PCKs were byte-identical,
1,786,532 bytes, SHA-256
`7732f5447ed5369ff0de9e6127051314168f78caadd422cf0baab965f36b5f20`.
The external actual rounded-profile test was excluded from both
shipping copies and mounted from separate unrelated directories.
Both passed including the walked radio/calculator paths, exact
geometry budgets, material ownership and low-power reset; mounted
CPU resource construction measured 1,143 ms and 1,074 ms.
These are same-filesystem resource packs, not cross-filesystem
determinism or native installers.

A separate private visual asset study exported the actual mounted
Godot original/high mesh arrays, material scalar values and texture
map bytes for all five approved architectural types. Blender 4.3.2
Cycles CPU rendered original/high closeups of the pillar base and
isolated basin shell using identical independent reference lighting,
cameras, the exported geometry and map images; 48 samples, no
denoiser. The comparison explicitly labels an offline asset preview,
not an application screenshot, actual Godot lighting behavior,
frame performance or a full finished Atrium scene. No image was
added to the shipping package or substituted for actual renderer
validation.


## High-detail lower Transit hall

The next high-fidelity source slice extends the existing one accessible
station detail control; no parallel launcher, renderer preference,
agent service, database, or saved state is introduced. Tab from
Directory to Lift, then **Station visuals**, and Enter cycles Original,
Wall detail, High detail, Original. In low-power processing or an
unsupported material renderer, the cycle retains only Original and
Wall detail; High detail is refused. If low-power mode is activated
during High detail, the expensive high resources are released and the
original inexpensive Wall detail remains. Returning to ordinary mode
does not silently turn High detail on.

Original keeps the exact original station. Wall detail still produces
the 16 existing enamel tiles and four bronze edges, three shared mesh
resources, two fixed original materials and 240 triangles. This exact
kit is checked in both normal and low-power modes; it is retained
unchanged in High detail. High detail additionally maps ten explicitly
registered existing lower-hall floor, ceiling, walls and benches using
the same original deterministic PBR texture helper as Atrium.
Terrazzo and plaster retain original material base tints; the new
fixture frames share the existing brushed metal texture family.
No seeded facade/tint/geometry, registry, sign, road, upper landing
or passage is changed.

Three in-hall existing ceiling diffusers at x17, x23 and x29 metres
receive real original rounded metal frame geometry. The two existing
passage fixtures at x5 and x11 are outside the lower-hall quality
scope. All five original station/passage OmniLight3D nodes, light
properties and diffusers remain unchanged. Each shared frame
surrounds its original 1.3 × .14 × .38 m unlit diffuser with four
closed rounded rails, no center cover and no additional light,
collision, physics or shadow investment. Outer envelope is
1.42 × .14 × .51 m, flush under the existing roof, above the existing
lamp center; each of the three render-only mesh instances uses one
shared 1,200-triangle frame mesh and one shared mapped metal
material. Total 3,600 frame triangles and 55,872 bytes of returned
vertex/normal/tangent/UV/index arrays. The three texture families
reuse the existing albedo, normal and roughness map routine with
mipmaps, world triplanar scale and anisotropic filtering: nine
256-square RGB8 maps, 2,359,287 actual returned CPU mip bytes.
These are resource attribute/image byte counts, not GPU memory
allocations or rendered performance.

Both original lower hall surfaces and fixed diffuser anchors are
validated before applying a new high plan. Leaving the ordinary
lower-hall first-person view restores exact original material
references and hides owned frame nodes; a same-session return
reuses the bounded selected plan. An independent mesh/material,
fixture position or reparent change refuses the high profile,
restoring only owned material references and releasing only the
owned visual resources. An independently attached child is not
deleted; its relinquished group remains hidden and a duplicate is
refused. The existing Wall detail remains available. All ordinary
reset/low-power/restart paths release high resource references.
Atrium and Transit may retain their separately selected bounded
session caches while the other room is visited (at most 21 mapped
textures across these two profiles, no startup allocation); the
low-power transition releases both retained high-detail plans.

Actual mounted Godot 4.8 validation checks the real 20-node Wall
kit and exact three meshes/two materials/240 triangles both with
normal and low-power processing, the normal three-mode keyboard
cycle and compact viewport route, actual nine texture bytes and
closed four-rail shared frame geometry, unit normals/tangents,
clockwise face winding, no degenerate triangles or triangle bridging
the diffuser center, and exact original node identities, bounds,
collider/registry/light/camera values. Actual physical F transfer
between lower and upper lift landings, Broadcast travel, ordinary
modal/foreign-camera and registry invalidation/return, independent
material/frame changes and reparent, foreign child/duplicate-group
refusal, low-power reset, repeat and fresh scene behavior all pass.
Cross-room explicit Atrium/Transit high selections remain independent
and both caches release on low-power transition. No profile files are
written by quality choices. Initial explicit CPU resource creation
measured 777–868 ms on successful isolated headless source runs;
this is a CPU setup measurement, not a frame-time or graphics FPS
benchmark.

The visual direction remains original high-quality architectural
art rather than a forced PS2 appearance. Because a real native
display/GPU remains unavailable, High detail is explicit and
Lightweight stays the dependable default/fallback until visually
evaluated hardware-specific quality, frame budgets, native
installation, screenshots and real graphics tests exist. No
Forward+ switch, actual reflection claim, complete AAA certification
or native graphics validation is asserted.

Exact reviewed Transit source
`c864879b57979fcde37c528fe6a5b4a29f50b0b2`,
tree `ecde5cbc26dfa89d34a8082e3b319bd0ab2dea9d`, passed final
actual atmosphere 6/6 (original atmosphere, mist, Atrium light,
old Wall detail in low-power, rounded Atrium, Transit High detail),
navigation 7/7, overview 2/2, City real route and persistence,
distribution source 16/16 and strict canonical registry/exclusions
1/1. The old Wall kit retained 240 triangles, node count
2174→2174 and resources 59→59 over its repeated headless
lifecycle; normal-mode original Wall kit has the same exact
geometry/material values. Independent source/math review approved
the exact source and original geometry wrappers.

Two independently created normal clean shipping source copies on this
filesystem used unchanged existing sealed export and existing fixed
resource UIDs. Both Linux resource-only PCKs were byte-identical,
1,792,580 bytes, SHA-256
`1ff02bbc4d5aba64fdea9b8f0c8b2212178f4a6716f350adeef84588b217752d`.
Both excluded the smoke script from shipping and mounted the exact
external old low-power Wall detail and new normal High detail tests
from unrelated directories. Both passed including same source
geometry/resource budgets, old Wall lifetime, actual lift/route,
cross-room high-detail cache and low-power cleanup. Mounted initial
CPU resource construction measured 768 ms and 787 ms. Not a
cross-filesystem reproducibility, native installer, GPU image or FPS
result. No release or feature-manifest credit claimed.

### Central exterior material and local street-light profile

Central first-person now has a separate **City surfaces: Lightweight /
High detail** session control in the existing HUD, following Open Archive
and preceding Traveler card without changing the existing FOV/AA/turn/mist
focus chain. It is not an automatic graphics detector or a new global theme.

High detail uses the existing original StandardMaterial3D PBR map and
meter-scale triplanar helpers on exactly 20 original visual instances:
one paving ground surface, one asphalt road, six boundary segments,
six building shells and six parapets. Original seeded façade bands, road
markings and all operational/physical identifiers and colliders remain.
Three original periodic families (outdoor concrete slab joints, dark
mineral aggregate asphalt and existing plaster) share nine 256-square RGB8
mipmapped textures (2,359,287 bytes of returned CPU image data in Godot;
not VRAM usage). Nothing loads from arbitrary files or the network.

Two actual SpotLight3D instances add restrained warm-neutral light below
the middle pair of existing street diffusers, at x ±7.6, y 4.98, z 62.9 m,
pointing down with six-metre range and 37-degree cone and shadows enabled.
No new collision, geometry node, sun/weather behavior or claimed reflections
are introduced. No high resources are allocated at startup. The profile
is explicit until real desktop rendering/performance is qualified, with
Lightweight preserved for limited devices. Context suspension restores only
owned materials and hides its two lights; reset/low-power releases resources.
A later independent owner change fails closed and is not overwritten.

The mounted Godot 4.8 headless Central test verifies the control, compact
keyboard focus, original collision, precise actual maps and spot parameters,
deterministic texture bytes, seeded façade identity, clock/Hotel/mist,
navigation, modal/overview/foreign camera suspension, low-power and
independent ownership release and restart. It does not validate rendered
pixels, native GPU shadow appearance, frame rates or complete AAA quality.

**Exact exterior source evidence.** Detached source
`e4c85089a306863e39f20b0a7c76339c8b0d5fff`, tree
`ca9bdd064dd0c81810df6b77db902706415a0a86` (source-only independent review
approved) was exercised with Godot 4.8 stable on Linux. The new Central
focused source stage passed after reconstruction from the earlier exact
Transit parent; that reconstruction replaced an interrupted unpreserved
attempt, not another completed implementation. The full unchanged
atmosphere/lighting/material progression including the new stage passed
7/7; navigation 7/7 plus search persistence/refusal; overview 2/2;
City real route and persistence passed. Distribution and native artifact
structure tests 19/19, strict shared City registry 1/1. No script errors.
Existing inexpensive Wall detail still returned 240 triangles with nodes
2176→2176, peak 2197 and resources 59→59, including the new hidden HUD row.

Two independently clean source-only sealed Linux Preview resource packs
on the same filesystem were byte-identical, 1,798,388 bytes each, SHA-256
`036fb03463dbf4196e611405ba638368313364287610bd8854915ad168d7bf6a`.
The external actual Central smoke mounted both packs with successful
keyboard selection, resource verification, ownership/low-power teardown
and restart. Source creation times observed 966 and 831 ms; separately
mounted pack CPU resource setup 772 and 799 ms. These are synchronous
CPU measurements, not frame rates, GPU memory, native installer tests,
screenshots, cross-filesystem reproducibility or final AAA verification.
Neither the renderer configuration nor platform support/release gates
changed. No native graphical session was available in this environment.

### Curtain Archive original textile and brass surfaces

The existing Central quality row is reused in the actual fixed Curtain
Archive as **Curtain surfaces: Lightweight / High detail**, separately
selected per context without a second global control. Existing directory,
reflection journal, Dream and room hum interactions and their prior
keyboard chains remain. The optional profile does not create a hotel or
alter the finite procedural Dream rooms.

The exact existing pinned original mesh instances are preserved:
40 pleated drapes × 268 triangles and two banquettes × 568 triangles =
11,856 rendered triangles, two shared mesh resources. High detail only
overrides five named surfaces per model (210 surface overrides; ten shared
material variants), retaining every original wine, teal and brass base
color and explicitly excluding the 44 existing dark-trim and plinth surface
slots. The shared mesh materials and raw assets are never mutated. The
original periodic fabric cross-weave has fine diffuse variation, matte
roughness and subtle micro-normal response, sharing the existing PBR
texture factory with brushed metal. Six 256-square RGB8 mipmapped maps
(1,572,858 returned CPU image bytes, not measured VRAM) are allocated only
for explicit selection. No imported/copyrighted texture, new lighting
node, collision or world geometry is added. The three existing main hall
OmniLight3D lamps at x=-27,-33,-39 enable real shadows only in this mode;
both passage lights and original lamp positions, colors and energy stay.

The two fixed drape and banquette raw pins are checked on explicit enable
and context resume, even with cached decoded geometry. The original
lightweight fallback remains when either raw asset is missing. A mismatch
or independent surface/light ownership change refuses high and visibly
retains Lightweight; only the exact installed overrides and owned shadow
flags are restored, not other owners' state. A modal, foreign camera,
travel or finite Dream suspends the profile; low-power or explicit
Lightweight releases the resource plan. Session end leaves nothing saved.

Actual mounted headless Godot 4.8 checks verify compact keyboard focus,
exact original mesh identities and triangles, 210 mapped slots/44
untouched, all original colors, deterministic map bytes, five unchanged
lamps with exactly three shadow-enabled, collision and pose, reflection
journal F/Esc, actual Dream entry/return, foreign camera, shared Central
control and both selected caches, ownership refusal and restart. A
disposable-only fixture independently tests missing and cache-tampered raw
bytes for each pin; original bytes remain unchanged. Native rendered
pixels, appearance of the actual shadows, frame times and AAA quality
remain unverified. The high-fidelity desktop-default goal still requires
native hardware qualification; low-power is not forced on capable hardware.

**Exact Curtain evidence.** Independent review approved production source
`c3dcfd2566a8c2c5f2542a13a8187c847a641eac`, tree
`284f3f83c43b905a8bbd47125df8173388722544`. The test-only exact child
`2d75a57950d90292103e6d7830dd0bf8b211c495`, tree
`cdfc4e38f48a5ce21995be06c67fbcdfc592de4d`, was independently approved.
Production bytes are unchanged. The additional actual test demonstrates
that a never-selected foreign shadow true survives frames, room entry and
refusal of the high profile; independent false while high releases all
other owned shadow flags; later foreign true survives frames and travel
after release. The original active guard remained byte-identical.

Godot 4.8 Linux source: atmosphere 8/8; original drape and new per-pin
missing/cache-tampered cases 7/7; original seating asset cases 3/3;
room ambience 1/1; finite Dream lifecycle 1/1 (nodes 2176→2176,
resources 59→59); navigation 7/7 plus search persistence/refusal;
overview 2/2; actual City route and persistence passed. Distribution and
native artifact structure tests 19/19, strict shared City registry 1/1.
The parent production source was used for the unchanged adjacent suite;
the test-only child additionally passed its new source ownership cases.

Two independent clean sealed Linux Preview resource packs built from the
byte-identical production parent were identical, 1,803,652 bytes each,
SHA-256
`5827ff3b24255fe9270bbaecbfd88c0bf21bdfed0369abb69e931f08d90b66e9`.
The final test-only child's external smoke (excluded from shipping copy)
was mounted against both packs and passed, including the added independent
shadow lifecycle. Actual CPU setup times were 542 ms in the final source
test and 565/595 ms with the final external smoke; these are not GPU/VRAM
or FPS measurements. No native rendered-scene screenshot, physical
rendering/benchmark, cross-filesystem reproduction, changed platform
claim, release, publisher action or automatic startup graphics mode.

### Shared session high-detail request

The conventional Mall Directory's Graphics entry is in its existing
layout/station row (no extra long directory row). The compact settings
panel uses the same existing review/Back/input ownership lifecycle and
has a keyboard-accessible request, reset and close ring. It reads the
four existing room request flags and actual active resource flags;
there is no additional live global graphics choice. Opening it allocates no
high-detail world assets. Requesting high is explicit, applies only to
mounted candidates, and checks both fixed original Curtain pins before
request; each existing context still performs its own validation before
applying. Missing/tampered original pins keep their original fallback,
including a visible last-refusal state. Other rooms, independent manual
choices, fictional procedural Dream and actual operational state retain
their established semantics.

One high request covers Atrium, lower Transit, Central and fixed Curtain.
Actual first-person room activation remains lazy and at most one of these
four profiles is active. If all four are subsequently visited, their
existing bounded retained caches contain 36 shared RGB8 mipmapped map
resources, 9,437,148 returned CPU image bytes (not VRAM), plus the already
documented bounded rounded meshes and lights. No preallocation on opening
or selecting, background texture loader, or new provider/file access.
Clear releases these caches, returns Station High to Original while
retaining separately selected Wall detail, and leaves independent Atrium
accent-light choices unchanged. Low-power revokes high requests and caches
without re-enabling on return.

The panel reports the actual RenderingServer method and driver, not a
hardware capability inference. Godot 4.8 can report Forward+/Vulkan even
when DisplayServer is headless: the UI explicitly labels that as no
rendered output or GPU validation. GL Compatibility remains the current
project default. Optional documented command-line method selection is
a startup action performed by the user, not an automatic renderer switch
or restart, and the original compatibility mode remains recoverable.
No SSR, SSAO, SSIL, global illumination, TAA or other unmeasured
renderer-specific feature is enabled. The optional device-local remembered preference is described below;
a native hardware/rendering matrix remains necessary before high becomes
the supported default.

Actual mounted source verifies the shared four requests, requested
versus active counts, keyboard compact menu and panel, no early maps,
per-room lazy resource counts and byte total, separate manual overrides,
physical Curtain/Dream entry and return, foreign view refusal, low-power
focus and cache clearing, unavailable registry/asset-pin fallback,
independent Wall/accent settings, stale closed control and restart. The
existing original raw asset fixture additionally checks the group request
refuses both missing or cached-tampered Curtain assets while retaining
the other three valid requests.

**Exact unified graphics source evidence.** Independent source review
approved `3b7648a00c19515d2842d8b6d62174ea21b5604c`, tree
`79ed528131acac0fe85bc9374e0efd90a0ef8f55`. Final actual Godot 4.8 Linux
source passed the complete atmosphere progression 9/9; both fixed Curtain
missing/cache-tamper and original drape cases 7/7; overview 2/2;
navigation 7/7 plus search persistence/refusal; actual City route and
persistence passed. Distribution/native artifact structure tests 19/19,
strict shared City registry 1/1. Existing inexpensive station Wall mode
still had 240 triangles, nodes 2178→2178, peak 2199 and resources
60→60, including the new inactive settings panel. No script errors.

The exact shared profile also passed actual headless tests under the
explicit Forward+ and Mobile method arguments. Actual headless renderer
metadata probes returned GL Compatibility/opengl3, Forward+/vulkan and
Mobile/vulkan; that does not mean an actual native device rendered anything.
The user-visible status correctly says headless/no rendered output. All
actual mounted modes verified 36 retained map resources and 9,437,148
returned CPU image bytes only after visiting all four supported rooms.
All owner, compact keyboard, low-power, independent preferences, pin
failure and stale close/reopen assertions ran with the final source.

Two independent clean sealed Linux Preview resource-only packs on the
same filesystem were byte-identical, 1,811,616 bytes each, SHA-256
`c953a9993451eb5a3a5c7ef73ea10502f75ea679575f48fdc08b9f5b93e1c770`.
The exact external shared-profile smoke was mounted successfully against
both with all four actual room profiles and 36 maps. The smoke source
was not shipped. No native executable, physical rendered screenshot,
GPU/VRAM/FPS, cross-filesystem reproducibility, automatic default
renderer, release or final AAA-quality claim is implied.


### Explicitly remembered device-local high requests

The user can independently select the shared high-detail request or an
individual room preference, then explicitly press **Remember current
requests for next start** in the existing Graphics review. The canonical
local `user://display-v1.json` format `liminal-3d-display/1` is exactly
the four named Boolean requests (Atrium, Transit, Central, Curtain), no
arbitrary settings or values. This does not reuse a world or traveler
record: Electron already owns its separate app-level `display.json`
for its own presentation controls; Godot 2D owns its separate colony
profile; the 3D `city-layout-v1.json` v1–v3 is world layout, not display.
No old schema, identity, notebook, layout, portable appearance or
operational data is migrated or written by this feature.

Only an explicit save from the active Settings owner writes the fixed
record; loading at normal startup, selecting high, opening/closing
settings and changing rooms never save. Sixteen canonical byte strings
are accepted without arbitrary JSON/UTF-8 decoding or raw input logs.
Any other bytes, duplicate/unknown fields, invalid version, non-Boolean,
overlong, malformed, symlink, directory or nonregular destination refuse.
The saved file's exact prior bytes/presence are compared before replacing
it; a fixed sibling temp directory is atomically created (any existing
file, directory, link or FIFO there refuses rather than truncating it).
The canonical bounded payload is written and verified, prior bytes
rechecked, same-profile rename attempted and resulting exact bytes read
back before reporting success. Ambiguous temp data is kept. Godot's
path checks/byte-CAS are not an OS-level sandbox against same-user races
or hardlinks. No arbitrary file path, provider, network or command.

The visible remembered count is separate from effective session requests.
Startup restores only requested flags for mounted candidates with zero
new maps or lights allocated; actual eligible room entry still revalidates
original geometry/pinned data. Low-power/unsupported renderer starts
effective original, prevents Remember, leaves saved bytes untouched and
does not automatically resume high when low power ends within that
session. Independently selected Station Wall and Atrium accent lighting
are not saved. Clear high then explicitly Remember to restore an original
startup. An old 3D build can ignore this new separate presentation file
without failing the existing layout or traveler schemas. The fresh-device
default remains original pending actual GPU rendering and quality proof.

The actual multi-process test harness verifies the isolated user
directory before creating fixtures. It exercises canonical vectors,
explicit normal save/reopen in independent processes, remembered vs
ephemeral overrides, low power, lightweight save, malformed/unknown/
duplicate/overlong bytes, changed/missing target and temp conflicts,
links/directories/FIFOs where supported, plus missing and cached-tampered
both original Curtain pins. It independently compares archived synthetic
notebook/City layout/traveler bytes before and after. Headless tests do
not establish native filesystem race safety, GPU performance or final
AAA visual quality.

**Exact remembered graphics evidence.** Independent review approved
source `1d514a9b520e645b9636a6db48bf6ccb8fe596fc`, tree
`9672731397b5c5cc547218954f1bbe7a4a6d0e30`, and separately ran the
actual focused wrapper: 28/28 isolated application processes, no skips
or script errors. The author also ran all 28/28, including the sixteen
finite canonical vectors in each process, no arbitrary malformed-input
Unicode/JSON diagnostics, normal independent process reopen, low-power
and explicit remembered lightweight. Both runs verified ordinary,
malformed, special path, stale and temp conflicts, each original Curtain
pin missing and cached-tampered, and synthetic legacy bytes unchanged.
Independent review approved export-only child
`07d89926ff7ed41df35864fdfb467369e4b7bcb3`, tree
`b0cb371b4b3f56438019ff3b1486eef907d1abff`: exactly the new
`smoke_graphics_preferences.gd` and its UID are excluded from each
existing strict shipping preset. All application source is unchanged
from the reviewed parent.

The exact production source additionally passed atmosphere 9/9 (including
the updated keyboard ring with Remember and the original no-implicit-write
group profile), original/pin 7/7, overview 2/2, navigation 7/7 plus
search persistence/refusal and actual City route/persistence. Unchanged
distribution/native artifact structure 19/19 and strict shared registry
1/1 passed on the exclusion child. Old Station Wall lifecycle remained
240 triangles, nodes 2178→2178, peak 2199, resources 61→61.

Two independently clean sealed Linux Preview resource-only packs on the
same filesystem were identical, 1,817,800 bytes, SHA-256
`ebd62226898d7e8ebea7c1fcb78386b880b79a05837e8f06830548e061ae2744`.
Both mounted the exact external group test (36 maps only after visiting
the four areas) and the four independent external preference processes
(write, low-power startup, normal read followed by explicit lightweight
remember, then lightweight reopen). Both confirmed the shipped smoke
scripts were absent and exact synthetic legacy bytes unchanged. This
establishes the Linux resource-pack and independent process path, not
native Windows/macOS filesystems, graphics performance, native GPU
appearance, same-user race safety or final AAA quality. No release,
automatic renderer restart or forced high default.

### Original prepared Atrium terrazzo, 512 square high-detail maps

The existing Atrium high-detail choice now uses three original pre-baked
512×512 RGB8 terrazzo maps (albedo, grayscale roughness and tangent-space
normal). No downloaded photographs or extracted assets. The reproducible
Python standard-library bake in `assets/surface_maps/generate_terrazzo.py`
uses periodic irregular mineral polygons, two aggregate scales, four
subpixel coverage samples, correlated pigment/roughness/height and tiny
cement microstructure; normal slopes are derived from height in metres.
The triplanar scale remains 0.85, the tile width remains about 1.18 m, and
four grout texels at 512 preserve the previous two at 256. The source
contains the MIT-licensed raw maps and a versioned fixed manifest, with
no duplicate binary originals or generator included in production packs.
The fixed files together are 831,236 bytes:

| File | Bytes | SHA-256 |
|---|---:|---|
| `atrium_terrazzo_512_albedo.png.raw` | 344,890 | `e337cc38519f798a26780797b6c6aa6e8bace5076194e3dfc588851bd89b6f80` |
| `atrium_terrazzo_512_normal.png.raw` | 313,178 | `071dd3958d18c11a924edb7cba166cd73f7cfac13f69af28d07345d1349b9ae7` |
| `atrium_terrazzo_512_roughness.png.raw` | 172,473 | `7aee2d4473a721e39d5a1a7ab4e1d694bbb179d627d48b5e920ac99430633b8a` |
| `manifest.json` | 695 | `b57c3b43f3b0f0c1fe7fcf6340a544aeab8b2c19da21878803cbe7b9f5bf6226` |

No high maps are allocated on startup, while the Graphics board owns the
visitor, or in original/low-power mode. Fixed path, length and digest
checks precede PNG decoding; all four members are validated together.
Decoder output must be exactly RGB8/512×512 with generated mipmaps.
The shipping copy performs an additional bounded regular-file and exact
pin check on these four inputs. No arbitrary asset or network authority.
A validated cached 512 material is rechecked when resuming the room after
handoff, not polled every frame. Any missing/invalid pin replaces its cache
with the unchanged procedural 256 family. The HUD and accessibility
label report **High detail · 512** or **High · 256 fallback** only when the
actual active material is present. Return to Lightweight then request
High detail to retry an available prepared pack. A retained fallback does
not silently upgrade in the middle of a visit. Low-power continues to
release all high-detail maps, not merely select 256. Other Atrium mapped
families, Transit/Central/Curtain and Dream, all physical material scales,
original meshes, collisions, original accent light, IDs, profile storage
and functional interactions retain their existing paths.

**Verified source and packaging.** The independent source/art review
approved `577b62c118319ed49a236d0f8595ad2acf4cdec2`, tree
`2cadfa9b2443cb3f9f047832f85854cf0d548ba8`, and independently reproduced
both original offline bakes byte-for-byte. The strict expected include
list child `e658b72eec84eb00ca9d0a200cf12fc0ae4e1409`, tree
`ad3f401a30877ce48241e23a941f37d0b7c87299`, adds only four specific
paths and passes the independently reviewed existing exact equality.
The actual Godot 4.8 Linux source tests verified dimensions, mip data,
roughness correlation, normals, unchanged original geometry and exact
interior byte oracle (12,919 dark chip texels, 17,871 ivory, 1,767 unique
RGB colors). Actual fallback compares every mip byte with the unchanged
procedural generator, not a precomputed approximation. Two fresh bakes,
eight mounted missing/tampered cases (each member independently), and
one same-byte symlink refusal passed with disposable profiles and no
source file corruption. Revalidation on room resume and explicit retry,
normal route, old calculator and radio interactions, compact HUD,
low-power teardown, and independent remembered state remained verified.
The 12 Atrium map resources now contain 5,505,012 raw CPU mip bytes;
all four visited area's 36 map resources contain 11,796,444 bytes
(previously 9,437,148). 64 mapped targets and 21 rounded geometry targets
(5 shared meshes, 6,300 triangles, 69,840 vertex-array bytes) are unchanged.
CPU construction timing in the focused headless source run was 836 ms;
this is one measurement of resource construction, not frame rate or VRAM.
Actual adjacent source tests: atmosphere 9/9, navigation 7/7 plus search
persistence/refusal, overview 2/2, City walking/persistence, remembered
graphics 28/28 isolated processes, distribution/native structure 21/21,
strict registry 1/1. Old Station Wall still measured 240 triangles,
nodes 2178→2178, peak 2199, resources 62→62.

Two separately clean sealed Linux Preview resource-only PCKs on the same
filesystem were byte-identical (2,652,496 bytes, SHA-256
`41b0b39a8d9f2fe58115d3912913ce16ce6e520290bcf05aa2f4659913585c90`).
The headless editor emitted ObjectDB snapshot-directory and null-image
diagnostics, but both actual exports returned success. Both PCKs mounted
the independent external actual Atrium/graphics-profile tests with exact
map and geometry results, and exact four packed pin/size/SHA assertions
plus absence of generator and smoke sources. These are not native GPU
image/performance or signed installation tests. An offline technical
comparison was produced from actual prior Godot 256 map pixels and the
new fixed 512 source pixels with equal physical coverage; no claim of a
rendered game screenshot. This is a bounded material-quality step toward
high fidelity on supported measured hardware. No default change, native
GPU quality, FPS, renderer-specific effects, cross-platform bake
reproducibility, AAA completion or stable release is asserted.

### Original open Memory reading-annex cabinetry

The accessible Memory notebook annex had six flat solid-box shelving
visuals and eighteen original front trim bars. It now uses one original
shared passive double-sided open cabinet mesh on ordinary supported
first-person Memory visits. Both faces have real cubbies with a recessed
spine, three shelf boards aligned to the existing trims, a divider,
subtle chamfered framing and three physical StandardMaterial3D finishes:
muted walnut-tone, dark backing and satin bronze edging. These are empty
scenery compartments, never real memory records, files or inventory.

The six original MeshInstance nodes, transforms/orientations, parent
bodies, collision shapes, footprints 3.6×2×.8 m, eighteen original trims,
existing lamps, world IDs and the actual F notebook/V recovery interactions
are unchanged. The new mesh is generated lazily on ordinary Memory entry
with no new texture assets, render nodes, lights, startup mesh allocation,
network, authority, persistent setting or data migration. This is a small
base appearance refinement, independent of the existing four optional
High detail requests. Low-power, unsupported renderer, modal, different
camera, freight/fictional context or room exit releases the detail and
restores exactly owned original mesh/material resources. A foreign
material or mesh is not overwritten, and a changed/invalid target
refuses the grouped plan until the next qualified scope entry. No
collision body or visitor position is modified by this feature.

**Exact source evidence.** Source `346b42e67290ad8d6a442a82a5008a3ac77857a7`,
tree `de744d392c0bd7f8becbf0b49ded21ce81681f00`, independently approved
source/geometry. Actual Godot source first visit and independent fresh
process reopen passed with three material surfaces [224,12,24] totaling
260 shared triangles (1,560 across six instances) and 18,720 returned CPU
vertex/normal-array bytes. All face positions and normals are finite,
inside the prior exact AABB, with clockwise winding and unit outward
normals. Sixteen actual triangle rays from both faces into the eight
empty cubbies hit the recessed spine at .96 m from the test origin, not
an opaque front. Actual original six owner identity/collision and
18 trim snapshots verified, along with no added nodes, one installed
shared resource, low-power, foreign camera, modal suspension, independent
material/mesh/transform changes, refusal latch and qualified re-entry.
Physical F opens and explicitly saves the same notebook bytes, which
reopen in a fresh application process. Existing V opens the real Recovery
panel from the checked facing/approach; merely opening does not restore
or change data. No city layout, traveler or remembered graphics bytes or
unrequested provider observations are created. An offline comparison was
made from the actual old/new Godot arrays plus existing three trim meshes,
using identical external Blender camera and reference lighting, not a
native game screenshot or performance measurement.

Two separate clean sealed Linux Preview resource-only packs on the same
filesystem were byte-identical at 2,657,900 bytes (SHA-256
`fb3fff228e54a287064b97ca72ffe67443ee63daaeeb7f72d1aceb650d042c72`).
The headless editor emitted snapshot-directory/null-image diagnostics,
with both actual exports returning success. Both PCKs mounted independent
external Memory original/functional notebook-save and restart tests
(4/4), exactly the same mesh/ray/ownership results, and member checks
(2/2) of the new production source, unchanged registry pin and absence of
Memory smoke sources. Strict distribution and native artifact structure
21/21 plus registry exact allowlist 1/1 passed. These are source/resource
counts and isolated Linux PCK results, not native GPU appearance, VRAM,
FPS, installer, cross-platform device qualification or AAA certification.

The exact clean tracked source also completed the full Memory wrapper
38/38 mounted processes plus its Research/Operations/Broadcast panel
checks 3/3, original Memory catalogue 4/4 (valid, cached tamper, missing,
invalid), Notebook Recovery 13/13 including real physical restore and
10 repeated cabinet visits (84 original cabinet triangles, nodes
2178→2178, resources 63→63), atmosphere 9/9, navigation 7/7 with search
persistence/refusal, overview 2/2 and actual City routing, layout
migration/reopen/refusal. The intentionally invalid UTF-8 Curtain source
fixture still produced the existing diagnostic and correctly refused its
record. Original Station Wall measured 240 triangles, nodes 2178→2178,
peak 2199, resources 63→63. The shared optional four-area graphics
profile remained exactly 36 map resources and 11,796,444 CPU mip bytes.
No regression in these actual offline tests; native graphical and full
release validation remain separate.

### Original Research and Enterprise console geometry

The actual registered F evidence/operations kiosks now have original
cabinet framing, recessed service panel, passive ventilation grille,
thin bezel and blank smoked-green glass using the previously tested
Memory furniture chamfer routine. The original body and display meshes
are replaced only on ordinary supported first-person Research or
Enterprise visits, without new scene nodes, lights, textures, startup
mesh allocation, visual preference, provider connection or storage
model. This is modest normal appearance refinement, independent of the
four explicit optional High detail controls. No data, indicators, keys,
charts or activity are manufactured on the display. Existing labels and
real F interactions continue to open the exact established review tools.
The separate actual Enterprise radio is not changed.

Each registered terminal keeps the original body visual AABB
1.4×1.3×.52 m and display visual AABB 1.20×.48×.06 m, two original
MeshInstance nodes, poses/orientations, original body collision,
labels, kiosk identifiers and fixed registry position. The housing's
three actual material surfaces have [156,12,60] triangles; the display's
two [48,12]. One eligible installed pair is 288 triangles and 20,736
returned CPU vertex/normal-array bytes, with no separate resource sets
for nonvisited rooms. Finite coordinates/unit outward normals and
clockwise face winding are verified. Four actual mesh-ray tests compare
recessed cabinet panel and outer frame, recessed display glass and bezel
from local origin z=1: intersection distances .77/.74 and 1.002/.97 m.
These are CPU geometry measurements, not rendered frame times or VRAM.

All original source/visual/collision owners must still match the fixed
registered kiosk before the lazy detail is applied. Modal, low-power,
unsupported renderer, unrelated camera, room or fictional context change
restores and releases the owned resources. Foreign replacement material,
mesh, pose or collider is preserved; invalid source refuses until the
next qualified scope. No action or permission changes. Research still
reviews supplied literal text and exact SHA-256, not verified facts.
Operations still reviews the explicitly supplied counts-only historical
snapshot and exact hash, never live or authenticated. Closing clears
source/result/undo; no history is persisted merely by the visual detail.

**Exact evidence.** Independent source/math approval of
`a77b8b08d4273f7d4c40362f754588990ecd454e`, tree
`40e59a84a82109969b9b4190499d050bb2a0138e`. Actual two fresh headless
processes each mounted both original registered controls, verified the
exact two-node material/mesh ownership, original sign and collision
snapshots, mesh surfaces/AABBs/rays, no new node creation and real F
routes. The same original literal search and hash review and real
selected-organization aggregate from the isolated existing SQLite/MCP
fixture were exercised. Stale count text cleared after edit; both panels
scrubbed, no file/model/network activity, fresh process still unpopulated.
Both actual consoles verified low-power, foreign camera, separate
material/mesh/transform/collision changes, refusal latch, modal and
successful qualified re-entry. Existing radio identity and position
remain intact, and prior Memory geometry route remained verified.

Two separately clean sealed Linux Preview resource-only packs on the same
filesystem were byte-identical at 2,663,120 bytes (SHA-256
`319138ef417a389e1d5915585ffb2dc953aa6795aea3bf396aea05d172078f07`).
Headless editor snapshot-directory and null-image diagnostics were
reported; both actual exports returned success. Both PCKs mounted the
actual external fresh/reopened console tests twice (4/4 processes,
8 real F routes) with the actual isolated aggregate and exact geometry,
plus membership checks of the new production source, existing shared
geometry helper, unchanged registry pin and absence of smoke sources
(2/2). Strict distribution/native artifact structure checks 21/21 and
exact registry allowlist 1/1 passed. No native graphical image,
GPU-performance, FPS, native installer, AAA or stable release claim.

The exact clean tracked source completed the full Memory wrapper 40/40
mounted processes, including the new dual-console fresh/reopen tests,
prior Memory shelving and real district walking/review/persistence, plus
related panel checks 3/3. Existing Notebook Recovery 13/13 passed with
physical restore and ten repeated cabinet visits (84 triangles, nodes
2178→2178, resources 64→64). Original Lounge Radio physical/pin/cache/
audio/registry tests 6/6 passed, including actual Enterprise radio F
behavior. Atmosphere 9/9, navigation 7/7 including search persistence and
refusal, overview 2/2 and the real City routing/layout migration/reopen/
refusal suite passed. The old intentionally malformed UTF-8 Curtain
fixture diagnostic remained and the invalid file was refused. Original
Station Wall remained 240 triangles, nodes 2178→2178, peak 2199,
resources 64→64; four-area optional profile still exactly 36 map resources
and 11,796,444 CPU mip bytes. These are actual offline source checks;
full integrated and native release validation are separate.
