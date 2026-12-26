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
