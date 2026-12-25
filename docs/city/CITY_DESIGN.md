# LIMINAL OS — Infinite City

The city is an additive spatial expansion of the existing operating
environment, not another task runtime. Existing Electron and Godot 2D
interfaces remain the authoritative baseline; the Godot 3D Archive,
Atrium, Crew Quarters, CORE observer and Update Center are preserved.
See [roadmap](IMPLEMENTATION_ROADMAP.md), [district registry](DISTRICTS.md),
[building contract](BUILDING_API.md), [asset pipeline](ASSET_PIPELINE.md),
[performance evidence](PERFORMANCE.md) and [security boundaries](SECURITY.md).

## First playable source slice

City Central is a walled outdoor brutalist plaza beyond the rear Crew
Quarters doorway. Original angular towers, repetitive facades, stone
plinths, fluorescent-style street lamps and a quiet road use a restrained
PSX/PS2-compatible palette. The city has an actual traversable floor and
collision boundary. Empty decorative structures are scenery: no office
occupancy, system telemetry, employee animation, building purchase or
simulated completed work is shown.

| Route | What works now |
|---|---|
| Archive access | The existing private, local 3D notebook; same saved bytes/draft |
| CORE observation | The existing read-only file report or explicitly requested local observer; no automatic network |
| Crew identity gallery | The existing manually imported identity portraits, not live presence |
| System Update Center | Existing manual release metadata panel; opening it performs no check |

Walk from Archive through Atrium and Crew Quarters to the new doorway, or
open **Mall directory → Visit City Central**. Move with WASD, turn with
Q/E, interact with a nearby signed kiosk with F, use Tab/Enter for every
existing conventional menu route. Return through the doorway or choose
an existing fast-travel destination. Escape closes panels.

Open **City district directory and layout** to inspect the twelve
registered districts. Only Central is playable in this slice. Other names
are plainly marked planned/not built. Enter a seed (0–9999), select
**Preview layout seed** to change facade palette, then **Save current
preview locally** to persist that cosmetic choice. Five palettes cycle
deterministically; seed does not yet generate street geometry. A preview
is session-only until an explicit save. No city data is required for
old tools to work.

### Central navigation slice (M2)

The mall directory now includes **City navigation map** after the prior
shortcuts. The schematic is a modal, read-only map of the current
character pose and the four registered kiosk centers. Outside Central,
the text identifies the actual mall room and coordinates; no visitor dot
is plotted in the plaza. Inside Central, the dot and directional arrow
come from the same character position and basis used by first-person
movement. The orientation is world X/Z (not a geographic compass), with
positive Z downward. Each destination button names its fixed approach
coordinate. Selecting one places the character directly in front of the
existing signed kiosk; press F to open that tool, or walk away. An actual
collision check refuses obstructed arrivals. Escape goes back to the
same directory shortcut. No state is saved by map navigation.

This is a schematic of the first bounded plaza, not full-city
wayfinding, live monitoring, or agent tracking. The map does not include
unbuilt districts or invent their positions. Other camera modes, native
screen-reader and controller tests, and graphical confirmation remain
open.

### M4 · Civilization census at the Crew gallery

The known signed Crew kiosk (and conventional **Inspect Crew roster**
shortcut) now opens an additional **Review civilization census** tool.
Use the existing Electron CLI counts-only export documented in
[the report guide](../multiverse/CIVILIZATION_REPORT.md), choose its
local JSON file and separately confirm reading it. The existing
world-scoped exporter reads the authorized profile, and both Godot
clients use the identical pure schema validator. The resulting
aggregate displays employee and department counts, assigned/unassigned
active employees and office occupancy at capture. It is an unsigned
snapshot, not live activity or authenticated evidence. It adds no
identities to the gallery, updates no database and initiates no
requests. Closing the view clears the report and pending path. The
physical and conventional routes open the same tool; no new district
or route authority is claimed.

### M5 · Scoped crew status at Central

The Crew kiosk has a neutral physical sign by default. Open its existing
roster, select an imported identity, and explicitly read counts with
that identity's distinct local observer credentials. Only an available,
schema-checked response for the selected identity displays the three
actual queued/running/waiting task counts on the physical sign. Its
wording says manual snapshot / not live presence; the accessible
conventional panel shows all seven real counts with retrieval time.
No names, IDs or credentials enter the physical sign. A new read
clears the old observation first; unavailable, invalid or mismatched
responses leave it neutral. Close/back clears all observation state.
An observation expires at 60 seconds on monotonic local time; no
polling or automatic requests occur. Outside Central only the existing
conventional panel shows the result. The historical census and imported
portraits do not update the sign. Revocation cannot be known between
manual requests, hence the snapshot label and bounded lifetime.

The actual Electron CLI observer and Godot source smoke include the
physical route, valid manual report, mismatch, refusal, unavailable
fixture, invalid input, maximum accepted counts at 960×600 and expiry.
The existing actual backend employment-scope tests remain separate
evidence. Native graphical validation, agent positions, schedules,
office occupancy and event subscription are still open; no fabricated
avatar activity or completed work is shown.
