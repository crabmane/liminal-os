# Central plaza overhead camera

This source module is a bounded outdoor view, not a city simulation, new district,
or replacement for the accessible schematic. It uses a real Camera3D positioned
above the existing Central plaza, an orthographic projection, and pinned
world geometry. It does not animate or move the visitor, manipulate collision,
change profile data or grant operational access.

`editions/godot-3d/city_overview.gd` is scene-independent. Add an instance to the
Archive root after the existing visitor and first-person camera enter the tree,
then `bind(walker, camera)`. Leave the original camera current by default.
Expose an accessible view button (only available inside the actual fixed plaza);
`toggle()` switches without a tween. Update the button text from
`mode_changed` (e.g. "City overview" / "Return to first person"). The camera
only activates when the original camera is current and the visitor is inside
the bounded plaza. While `active()` is true, the host should block first-person
walking, turning, and spatial F interaction; existing accessible tools remain
available. Call `set_overview(false)` before entering panels or travel, and
when Escape exits the overview. It also exits automatically on leaving the
plaza, losing camera ownership or unloading the module.

The Archive host integrates the actual first-person camera and a keyboard-accessible “City overview” button, visible only in the plaza when no panel is open. Tab from Mall directory reaches it; Enter toggles; Escape returns with focus retained. Existing directory indices and physical routes remain unchanged. The module UID is pinned; the smoke script and its UID are excluded from all shipping export presets.

Source validation (Godot 4.8, isolated profile):

```sh
d=$(mktemp -d)
XDG_DATA_HOME="$d/data" XDG_CONFIG_HOME="$d/config" XDG_CACHE_HOME="$d/cache" \
  godot --headless --path editions/godot-3d --script res://smoke_city_overview.gd
```

The test instantiates the real Archive scene, uses its existing city arrival,
proves the actual Camera3D is current and frames all four plaza corners and
four registered kiosks at 960×600 and 600×960, and verifies the visitor and
original camera transform and layout are unchanged. Indoor activation is
refused, explicit return restores the original camera, travel indoors restores
it automatically, opening Directory or CORE restores first person without requesting the network, another camera is not seized, and walking and physical F interactions are paused in overview. The actual return button fits both tested viewport sizes. No profile file is written. This is headless
projection and control evidence only; graphical presentation, native input,
and cross-platform package validation remain open.

Exact integrated source `9fdac1e8545995657dc6f1e682a3213e42190053`
produced two clean identical Linux preview resource packs (464296 bytes,
SHA-256 `70be78e49555f13623e39199dfc97ef757f5cb01b5be14014d22ec98c0ca5680`).
Mounting the pack in an unrelated directory and running the actual overview
rehearsal passed. This is not a native executable or rendered screenshot.

### Optional all-sites destination schematic

Open the existing Mall Directory → City destinations. The default remains the
Central plaza map and its original travel-button order. Tab past Search
destinations to **All sites** (or click it) to display the thirteen currently
built, checked registry approaches plus the existing Central arrival and
Courtyard exploration point. The fixed points use the same X/Z coordinates as
the existing travel and search controls, not invented roads or a walking route.
Focus a destination button to ring its point and show the corresponding name
and coordinates in text. Squares represent kiosks; hollow small circles are
the two arrival/exploration points. The visitor arrow and textual X/Z/Y and
facing are a snapshot of the ordinary visitor at map opening/toggling, not
real-time operational or location telemetry. No visitor is plotted from
generated Dream/Retail sessions, foreign cameras, or the mall outside these
fixed locations. The upper Transit landing reports its actual height, without
adding another destination. **Central** restores the original schematic;
closing/reopening resets to Central without saving a setting.

The actual Travel buttons retain their existing collision checks, scope and
focus; merely viewing or focusing the map does not move the visitor, contact a
service, read new files, or write a profile. A corrupt pinned registry disables
the expanded scope. Headless Godot 4.8 source rehearsal verifies both compact
viewport shapes, all fifteen approach coordinates, focus/text equivalence,
search return, foreign camera, ordinary/fictional/generated area and flight
boundaries; native graphics, screen-reader and device validation remain open.

### Keyboard turn comfort

At the existing Central first-person camera settings, Tab after **Reset AA**
to the **Q/E: Normal** button. Activate to cycle **Normal** (original 1.8
radians/second, approximately 103°/s), **Slow** (0.9, approximately 52°/s),
and **Precision** (0.45, approximately 26°/s). **Reset turn** restores Normal
directly. These are fixed, session-only keyboard rates; no preference is
written to a profile. The same visitor retains the selected rate during
ordinary first-person traversal, including the existing local Dream/Retail
scenes. It does not change walking speed, collision bounds, camera offset,
FOV, antialiasing, or flight controls. No hidden control can adjust the mode
while a modal, overhead, unrelated host camera, or Roofline flight owns the
view. Q/E cannot rotate the hidden mall visitor behind a foreign camera.

The source rehearsal delivers actual physical Q/E key press/release events to
Godot's Input singleton, calls the production physics mover at controlled
deltas, and checks exact yaw and unchanged position for each preset. It also
checks explicit reset, invalid values, opposing/released keys, both compact
viewport sizes with the existing guide, first-person return, modal/foreign/
flight boundaries, optional Dream/Retail traversal, no profile writes and
restart reset. Native graphical, screen-reader, and device/controller
validation remain open; this is keyboard comfort, not mouse sensitivity or
hardware performance tuning.
