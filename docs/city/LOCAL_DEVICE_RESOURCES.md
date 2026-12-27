# Technology District · one-shot local device resources

The existing Godot 3D Technology District CORE kiosk and conventional
**Inspect CORE report** tool offer **Local device resources**. The original
wall terminal beside the Technology racks also opens this same session
with plain **R** while close, facing the visible installed console. This is
a separate read-only session; opening it does not sample the device. Only
**Measure local resources** takes one snapshot. The existing historical
CORE file and explicit Electron observer remain unchanged; no Electron
connection, model, agent or external service is required.

The diagnostic uses documented [Godot OS methods](https://docs.godotengine.org/en/stable/classes/class_os.html):
`get_processor_count()` for OS-visible logical CPUs, `get_memory_info()`
for usable physical bytes, immediately free physical bytes, and allocatable
memory including existing swap. These distinct values are displayed as
exact integer counts rather than a guessed usage percentage. The available
value may exceed physical RAM. A missing, negative, malformed or inconsistent
reading is unavailable; free physical memory requires a valid physical total
and cannot exceed it. Zero free or available is a valid reported value.
Logical CPU counts outside 1–1,048,576 are treated as unavailable, not
extrapolated.

`OS.get_static_memory_usage()` is queried only in a debug build and a
positive exact integer is labeled **Godot static allocation (debug only)**.
This is an engine allocation counter, not app RSS, total process memory,
renderer memory or physical RAM. Release builds and unavailable/zero
debug readings are shown as unavailable. No CPU or GPU utilization,
hardware identifiers, process names, network monitoring, daemon,
temperature, storage or other device inventory is inferred. The OS-visible
counters may describe a VM/container rather than the actual physical host.

The one-shot read timestamp and values remain in the open session only.
Repeat Measure replaces them. Back from the physical console scrubs and
returns to the Technology HUD; Back after entering through CORE scrubs and
returns to the blank CORE panel. Escape scrubs and returns to the existing
HUD. No polling, network,
filesystem access, external commands, privileges or profile changes are
introduced. The signed district registration, existing route and colliders
remain unchanged. The three-box console and signs are original render-only
geometry, grouped under one exact mounted visible node at the fixed
transform. Hidden, relocated, rotated, renamed or substituted nodes cannot
open the physical route. Essential conventional access requires no travel.

The Godot 4.8 headless source smoke exercises actual OS counter calls,
invalid/unknown exact integer projection, original CORE keyboard focus,
checked physical Technology kiosk and F, viewport 960×600 and 600×960,
explicit refresh/no spontaneous update, stale detached controls, Back and
Escape, and restart with byte- and mtime-identical existing profile files.
This is source/runtime evidence on the test host, not physical device
support, cross-platform native installer, GPU or graphical validation.

## Physical console source and mounted evidence

Corrected exact source `bbc8f0705e21c9ceb5bf6be971ba6d4f78043481`,
tree `ea9f6f8cc57701290d372389edab8782db5015c8` (preserved as
`ea2256f927df396207c67e9fd7fcff200df75b6a`). The initial reviewer found
visible geometry could become detached from its static interaction point;
this correction binds the route to the exact visible anchored object.
Author passed device read/reopen, City navigation (6), overview (2),
atmosphere (3), calculator (83); two clean runtime PCKs were identical
(1,690,112 bytes, SHA-256
`44b191f2a52e6b52deb9703c3d28be684a0ef27287798480d33c554746bc973f`),
both mounted from unrelated directories, all five adjacent hostile fixtures
ignored. Independently: device/navigation/Atrium source pass, clean mounted
PCK same size but a different build procedure/hash
`f538b8174d309b53c9f947bb9e3419035caaa67973b923d48fc6b859247fe8d1`;
actual walking, shifted/hidden/substituted console refusal and retained
physical controls unable to affect later CORE verified. This is actual
headless source/mounted runtime, not graphical-device, FPS, audible or
platform acceptance.
