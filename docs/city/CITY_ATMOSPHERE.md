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
