# Technology District · one-shot local device resources

The existing Godot 3D Technology District CORE kiosk and conventional
**Inspect CORE report** tool now offer **Local device resources**. This is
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
Repeat Measure replaces them; Back scrubs and returns to the blank CORE
panel; Escape scrubs and returns to the existing HUD. No polling, network,
filesystem access, external commands, privileges or profile changes are
introduced. The physical district registration and geometry remain
unchanged. Essential conventional access requires no travel.

The Godot 4.8 headless source smoke exercises actual OS counter calls,
invalid/unknown exact integer projection, original CORE keyboard focus,
checked physical Technology kiosk and F, viewport 960×600 and 600×960,
explicit refresh/no spontaneous update, stale detached controls, Back and
Escape, and restart with byte- and mtime-identical existing profile files.
This is source/runtime evidence on the test host, not physical device
support, cross-platform native installer, GPU or graphical validation.
