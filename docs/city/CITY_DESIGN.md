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
registered districts. The initial slice offered Central alone; the later Memory notebook annex is also source-playable (see below). The remaining planned districts are plainly marked planned/not built.
Type an ASCII digit seed from 0 to 9999 and use **Preview layout seed** (or
Enter) to change facade palette; invalid or changed-but-unpreviewed seed
input refuses Save. Then **Save current preview locally** to persist that cosmetic choice. Five palettes cycle
deterministically; the later courtyard adds seed-derived heights/tints. Choose a
decorative layout and select **Preview props** to show/hide the original
fixed street modules and skyline backdrops. Selecting an option alone
is not a preview. A preview is session-only until an explicit save. No city data is required for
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

### M6 · Owner-selected modular decoration

Four allowlisted presets (Original, Quiet plaza, Open skyline, Minimal)
show/hide only the existing original mesh-only CityKit StreetEast,
StreetWest, OfficeBackdrop and HotelBackdrop nodes. No assets are
moved, imported or reloaded; all transforms, placement IDs, primitive
collision and functional kiosk coordinates/routes remain unchanged.
No spurious employee activity, ownership, construction or zoning is
implied. A seed preview still changes the existing facade palette.

The same fixed private layout file now accepts canonical version 1
(seed-only) or version 2 (seed + allowlisted decoration). Loading a
v1 file uses Original in memory and never writes it; only explicitly
saving a preview migrates the file to canonical v2. The exact prior
bytes, absence, pending file and link checks are retained, including
same-seed changes to decoration. Preserve a copy of the v1 file before
upgrade if rollback is desired: the previous seed-only source refuses
v2 as unknown and leaves it untouched (it will not silently downgrade).

The real prior-source 3D smoke created a seed-231 v1 file. The new
source preserved it until explicit save, produced v2 quiet-plaza, and
reopened it successfully; the prior source then refused the v2 record
without changing its bytes. Focus, compact viewport, fixed collision
approaches, all four real preview variants, no automatic save and
malformed/stale/pending/link refusal are source-tested. Native graphical
validation and free-form construction remain open.

### M7 bounded courtyard slice

A six-meter-wide north pedestrian passage leads from Central's original wall
to a 20 × 20 m courtyard (z108–128). Its four named `courtyard_v1_block_0`
through `3` solid structures have fixed footprints and version-1 deterministic
seed-derived heights/tints. Central's four registered kiosks, original GLB
positions, seed and decoration settings remain unchanged. No buildings in the
courtyard imply services, employees, tasks, or operations. It offers safe walking
and keyboard-accessible checked travel from the Central schematic, with existing
arrival return and an explicit outside-Central map status. The overhead view only
covers Central and cannot activate in the passage/courtyard. Existing v1/v2
layout save stores the seed and decorations only; no automatic write or new
authority. The four structures regenerate in a bounded fixed chunk, not an
infinite streaming world. Native graphical and complete district/chunk
integration remain unverified.

Exact source `702a0798cd582776239673016ddc1ab4fdfcad1b` produced two clean
Linux-preview resource packs, 468152 bytes each, SHA-256
`36ba68e939aaafe652d3dbc9dcd445334f0b6effd0a38b3a93f4005fe27506b6`.
From an unrelated directory the mounted actual City navigation rehearsal
passed, including blocked courtyard arrival refusal and safe return.
This is resource-pack/headless proof, not native graphics or a full city.

### M8 fixed-transfer source slice

Two original solid signposts at Central (x2.5, z83) and the courtyard
(x2.5, z112) offer nearby F interaction. A visitor approaches on the existing
walkable floor and F opens the same accessible Central navigation panel,
without moving the visitor. The visitor then explicitly chooses the checked
Central arrival or courtyard destination; occupied destinations refuse travel.
Conventional directory/map access, four registered operational kiosks and
overhead view restrictions are unchanged. Both signposts are navigation only,
not service registrations or running stations. This is a fixed transfer,
not a simulated train journey or physical subway entrance. The original subway
GLB is not placed: its stairs would require a reviewed terrain opening and
collision route. No new profile data, authority, arbitrary coordinates or
network operations. Native graphics and additional transit modes remain open.

### M10 cross-edition source reference

Godot 2D World Directory (F6) now offers **Infinite City · cross-edition
directory**. The bundled data is byte-identical to the canonical source and
3D registry, with a fixed SHA-256 acceptance pin and bounded read: every
changed or malformed byte sequence refuses shortcuts. It lists the four
Central coordinates and planned district names, identifies courtyard,
overhead, physical transfers and decoration as 3D-only, and opens only the
already existing local 2D Archive, Crew Quarters and System Update Center.
CORE observer is explicitly 3D-only here. The spatial coordinates do not
describe a live position or authorize travel. F6 returns from local tools; the
reference has its own return button. No synchronization, new services, network
requests, shared writable profiles or automatic tool action. The actual
headless keyboard test also loads a disposable project with a tampered
registry and verifies refusal. Native graphical/accessibility, other
platforms and full cross-edition persistence remain separate gates.

Independent exact source `2d80518235b588773a618c459b103c012cbebbb1`
produced a Linux x64 2D resource pack (2943392 bytes, SHA-256
`d30758d38a5c7c71713ee716d41d07a58452049a4507ce1e8b39cfdc5445c901`).
Export included the canonical city registry and excluded test resources.
Mounted from an unrelated temporary directory with disposable profile,
the actual City directory rehearsal passed. This is one resource pack
export, not repeat or native executable validation.


## Memory District annex (source follow-up)

The courtyard's **east** side at Z118 now connects via a four-meter-wide
covered passage to a quiet roofed reading hall at X24–40 / Z110–126.
Subdued concrete surfaces, empty solid shelves and fluorescent practicals
are fixed original primitive geometry. The shelves are not memory records,
activity, or simulated books. The physical desk at (34,118) and its safe
approach (34,119) open the actual local traveler notebook already used by
Archive 01 and Central's Archive kiosk. Explicit normal Save writes the
same existing private 3D note; closing keeps only the usual in-session draft,
and a process restart reopens saved text. No shared or AI memory is offered.

Use the walkable link from Central through courtyard, or the **Visit Memory
notebook annex** action appended after City navigation map in the mall
directory. The Central-only schematic remains bounded to its original four
markers; it offers an appended memory approach, not a falsely plotted
annex. Direct directory and map travel reject an obstructed target.
The earlier five-service registry v2 preserved twelve district IDs and the four
original Central entries/order; invalid bundled bytes leave the east wall
sealed. Godot 2D reads the identical registry as a reference and labels the
annex 3D-only; its separate Archive remains unchanged. The city seed/prop
save v1/v2 and old courtyard route are unaffected. Local-time outdoor light
and Central overhead camera are not active inside the new roofed space.

Source evidence: dedicated three-process rehearsal walks actual collision
geometry, opens the shared local notebook via F, explicitly saves, verifies
in-session draft continuity with Central, returns by walking, tests blocked
direct travel, compact 960×600 and 600×960 focus/fit, restarts and reads
actual saved text, rejects a shape-valid modified v2 registry and proves
the original east wall is solid with no annex shortcut. No unrelated
layout/traveler state or observer/update request is created. This is not
native graphical/device evidence or complete Memory District acceptance.

## Technology District: bounded CORE observation annex (registry v3)

A roofed west courtyard service corridor opens to an original brutalist
observation room with static solid equipment racks, subdued fluorescent
fixtures and a clearly marked manual CORE terminal. The new stable
`technology.core` kiosk (-34,118) and checked approach (-34,119) reuse
the exact existing CORE panel: optional owner-selected historical report
and an explicitly initiated localhost read-only observer request using the
existing port/token entry. Entering the annex, navigating directly,
opening its panel or interacting with racks never initiates a request.
No hardware, network, home servers, model access, secrets, or actual
equipment are discovered or controlled. Racks are decoration, not telemetry.

Existing district IDs, Central/Memory kiosk coordinates and keyboard route
indices stay stable. Append only the Technology route, retaining the
Central-only schematic. Both annexes are bounded indoor spaces excluded
from local-time outdoor lighting and Central overview. The old cosmetic
v1/v2 save remains unchanged. When the exact registry v3 pin fails, both
side walls seal, no annex geometry or kiosk route is registered, and the
2D reference refuses modified data. Its Technology entry explicitly labels
the existing CORE observer as 3D-only with no device telemetry.

Source checks: actual headless walk from courtyard through west passage
and back, tested solid rack/wall/kiosk collision, physical F, compact
960×600/600×960 keyboard route visibility, blocked direct approach,
map/old route focus, no local profile changes or unsolicited request.
The existing CORE live rehearsal now visits this physical kiosk and reads
the real opt-in local Electron CLI observer on a disposable synthetic
scripted task. It checks real count (Done 1), wrong token refusal, redirect
refusal, pending cancellation, token clearing and no saved observer data.
This is not live AI, hardware telemetry, native graphics or home-device
validation. Technology District and all city gates remain partial.

## Agent District: north crew workplace annex (registry v4)

A roofed office corridor opens from a separate north courtyard bay at
X=-4/Z128, leaving the old X=0 end-wall and east/west corridors intact.
Solid empty desks and partitions are explicitly unassigned. No residents,
housing, agents, live activity, schedules, task execution or new HR tools
are simulated. The registered `agent.crew` kiosk (-4,152) and its
collision-checked approach (-4,153) open the existing imported crew
identity roster, including its explicit selected-ID read-only localhost
observer and historical census viewer. Entering or opening any panel
does not initiate a request. Imported portraits (if explicitly supplied)
remain session-local under the same earlier policy.

A successful explicitly initiated, validated task-count read displays its
bounded manual snapshot on the local room's Crew kiosk only; the other
kiosk remains neutral. No source ID/token appears on the physical sign.
Refusal, unavailable data, expiration or close clear the display.
The observer's formerly oversized identity-description header is now a
compact visible selected name and ID while the observation panel is open.
This fixes a reproduced inherited maximum-count back/close control clip
at (20,607)–(460,638) in a 960×600 viewport without weakening the bound. Independent review then
reproduced clipping for a legal 64-byte wide-glyph display name with maximum
counts. The observer header now uses two nonwrapping lines and visual
ellipsis only; full original display name and UUID remain available via
label text, tooltip and accessibility name. The complete wrapped roster
description is restored on Back, Close or reopening. The scoped synthetic
observer fixture tests the legal maximum imported name, actual UUID and
maximum count report at both 960×600 and 600×960 in both rooms.

All earlier district IDs, kiosk coordinates, focus ring indices and v1/v2
cosmetic save formats remain; the new map/direct route is appended and
shares an existing compact row with Technology. The Central schematic
still does not plot annexes. The directory explicitly labels all annexes
as 3D spaces; 2D has its own Crew panel/profile. Exact registry pin failure
seals all three annex corridors and disables their direct routes and
registrations. The new source rehearsal walks the north path and back,
tests solid desk/wall/kiosk collision, physical F, obstruction refusal,
source compact landscape/portrait focus, no automatic requests or writes;
separate valid-shape coordinate changes to all three annexes are rejected,
and the prior saved Memory note reopens. A real disposable Electron CLI
synthetic scripted fixture confirms the manual observer actual identity
count, matched local sign, refused wrong credentials, maximum count
layout, expiry and absence of stale report or token on close. No live AI,
native GUI/physical hardware, complete occupancy or HR integration claimed.

### Final integrated Agent/operations preview evidence

The independently corrected Agent source `708acd3` was integrated alongside
separately scoped operations MCP source `3e1f417`. Combined local source
`81d721b` (tree `d886656d00844b8f28545456808e4bbbc404d1e1`) produced two
clean actual Godot 4.8 Linux preview resource packs of 484516 bytes each,
SHA-256 `64c7e6a13b296c2a68adc1c8ed8fc5d05ed40b6fafb9aa401814040e63884c67`.
The mounted pack exposes the exact pinned v4 registry and excludes the
source annex and crew smoke scripts. An external rehearsal script run from
an unrelated disposable directory using that actual mounted pack passed the
three-annex walk, collision, compact navigation and notebook continuity.
This is reproducible data-pack
verification, not an OS-native executable, graphical or installation gate.

Combined local rehearsal with the latest #227 repair and MCP source passed
the actual five-process annex/tamper/reopen walk, actual scoped CLI observer
with 64-byte wide-name and maximum-count compact controls, 2D directory
and refusal, Update/Comfort 224 headless assertions, and 8 focused
manifest/operations/city tests. Full combined Node suite before the narrow
Godot-only maximum-name correction: 671 total, 651 passed, one intended
skip and 19 unchanged local Discord AF_UNIX EPERM failures. Offline rehearsal
passed. Neither these source checks nor the resource-pack checks close a
native platform or stable-release gate.

## Research District: local evidence review annex (registry v5)

A separate north-east service bay at X=+6/Z128 leads to a roofed laboratory
reading room with solid empty analysis benches. It preserves the old central
X=0 wall, Agent bay X=-4 and both side corridors. Independent source review found
two exactly coincident hall walls (X=4, Z=150); the mandatory Agent east wall
now doubles as the Research west partition with one solid body. Both paths
test actual collision against it, and source tests count exactly one shaped
body. This removes overlapping source geometry without claiming rendered
quality. Fixed desk
`research.evidence` (10,152) and checked approach (10,153) open a real
session-only local review tool. F at the desk, checked map/directory travel,
or **Review pasted source here** in the conventional directory all use the
same component; no travel is required for review itself.

Paste deliberately selected plain text (1 byte to 32 KiB), optionally
enter a single literal search query (up to 240 UTF-8 bytes), and explicitly
Review/Find. The panel computes SHA-256 from the exact supplied text, byte
and line counts and bounded matching line excerpts, case-insensitively.
It rejects prohibited controls, ambiguous line/bidi separators and
oversized input. Independent direction-control review reproduced acceptance
of Arabic Letter Mark (U+061C) and deprecated U+206A–U+206F directional
formatting marks; the focused validator now rejects these in both source
and query, alongside the previously refused marks. This is display/evidence
correctness hardening, not a claim of verified facts or execution security. It never interprets source as commands, reads a file,
fetches a URL, contacts an AI, stores source, or claims a match verifies
a fact. No findings are inferred from no matches. The full-screen view
suspends movement and underlying menu focus while open. Tab reaches
the actual controls; Escape/Close wipe text, query, results and local undo
histories, then restore the prior directory entry or normal movement focus.

All eight kiosk IDs and old seven coordinates/order, keyboard focus indices
and v1/v2 save formats are preserved. Research's new routes append to
the original rings; visual labels are shortened where needed while full
accessible destination names remain. The Central-only schematic does not
plot annexes. Invalid pinned registry v5 bytes seal all four annex passages,
remove their kiosks, disable direct Research and no-travel review routes.
Godot 2D lists this as a 3D-only session tool, separate from its own profile.

Actual source tests exercise the standalone component and physical
walk/F/return, literal line and hash, explicit focus and movement lock,
all compact 960×600/600×960 controls, input undo existed then cleared on
Escape/Close, no-travel access, obstruction refusal, old note bytes and
no observer/update requests. The real existing hosted Godot export source
driver invokes the new component smoke, a separate physical Research
process, earlier annex routes, saved note reopen and four valid-shape
coordinate-tampered project copies. Smoke scripts and UIDs are explicitly
excluded from all three 3D export presets; runtime component and its UID
are included. This is not native graphics, AI inference, real source
verification, external research, document ingestion or device evidence.

### Reviewed integrated Research resource-pack evidence

The final independently reviewed source `4280e3c` was integrated with
Storyboard Studio and scoped operations MCP in local source `4e69072`
(tree `0b5e372cebe47666e935c9f9e2158275748424cf`). Two clean Godot 4.8
Linux preview packs from the existing package builder's strict runtime
copy/import/export process each measured 494704 bytes and matched SHA-256
`12760b12ec265ff994a909aee050e5cf6a4807583514595482c9339ae2da3ca1`.
The mounted pack contained the exact pinned registry and actual Research
panel resource; source-only smoke scripts/UID are excluded. From an
unrelated directory, the externally supplied reviewed standalone panel
smoke and actual physical Research walkthrough both passed, using a
copied synthetic earlier Archive note as a disposable continuity fixture.
These are data-pack/headless tests, not native app/GUI/trust evidence.

For transparency, earlier exact runtime `99843ae` was independently
exported from a full tracked checkout rather than the strict runtime copy.
Both methods produced 494704-byte packs but different whole-file hashes
(`346997d2bc488c0af04127a5b5e776c9032f43dc42e089964b5729f656fc81b1`
and `b2c93918750a35fc3a7c07dfba4f71d949dd5d1cc9da5399abd9a1c2e4907a52`).
The independent reviewer parsed 41 entries, verified identical member
names, sizes, flags and payload SHA-256 for every entry and stored MD5s,
with five payload placements differing. Thus this is same-method byte
reproducibility, not a cross-method or independent-machine raw archive
claim. The later text and shared-wall corrections changed these bytes.

Source integration with the latest #227 repairs also passed 27 focused
Node tests (storyboard/caption/website, operations and inventory/city),
actual standalone Research, eight-process source annex rehearsal, 2D
reference/refusal and Godot Update/Comfort 224 assertions. The final
shared-wall and directional-control changes were independently re-tested
on their exact runtime. Earlier full combined Node suite 678 total /
658 pass / one intended skip / 19 unchanged host Discord AF_UNIX EPERM;
offline rehearsal exit 0. No successful native CI, release, network
research, AI inference or persistent research library is inferred.

## Enterprise District: historical operations report annex (registry v6)

Beyond the Research room's separate east bay at X=16/Z150, a solid roofed
corridor leads to the Enterprise reporting room. Its fixed desk
`enterprise.operations` is at (40,150), with the collision-checked approach
(40,151). The new east passage opens only the corresponding bay in the
Research wall; old city, courtyard, Agent shared partition and kiosk
locations remain. Empty furnishings are decorative, not occupied offices,
staff, real work or virtual operations. The physical F and conventional
**Review ops / workforce** open the same session-only panel; no
travel is required to view a report.

The panel does not contact the separately approved MCP tool. The user may
paste only the inner counts-only `organization_operations` result JSON
(up to 8 KiB). Explicit Review validates the exact version and closed
schema, integer/count and partition relationships; a successful review
displays supplied aggregate project/task/tool-approval/workflow-approval
counts and SHA-256 of entered text, clearly **unverified historical
snapshot, not live or authenticated**. It cannot determine source,
organization identity, completeness, ongoing activity or authority.
No organization switch, credential, filesystem/network request,
approval, task dispatch, storage, or provider call is added. Returning to any editable source/query field now synchronously invalidates
previous results and selection, before deferred text-change delivery. The
explicit Review action leaves editable focus and generates a fresh result.
Actual same-frame viewport keystroke tests typed into source/query, tabbed
to results and attempted Ctrl+A before deferred signals: no old text,
selection or undo remained in either panel. This is local display correctness,
not a provenance or authentication claim. Escape/Close clears
input/results/undo. Research and Enterprise share one modal lifecycle:
while open, motion and underlying HUD focus are disabled; closing from
a physical desk returns normal focus, and from conventional directory
returns the exact directory entry. Both controls remain separate.

Registry v6 appends only the ninth stable kiosk; prior eight IDs,
coordinates, map/focus indices and saved v1/v2 cosmetic layouts remain.
Both editions require exact canonical bundled bytes. Registry tamper
removes all five annexes and their maps/shortcuts/review actions; the
courtyard remains closed. The 2D reference explicitly labels the
Enterprise panel as 3D-only, manually supplied and not live/shared.

The existing hosted Godot export source driver rehearses standalone
operations schema/lexer/actual controls, previous annexes, a separate
Enterprise walk/F/return (including actual solid corridor, kiosk and
wall collision, blocked checked shortcut), conventional access, both
compact orientations, movement and focus restore, stale result clearing,
input/result/undo scrub and five valid-shape coordinate tamper cases.
A disposable genuine two-organization Harness fixture uses the existing
selected-original-world MCP stdio command and obtains its actual inner
counts-only result text; one scope reports two projects, three queued
tasks, one waiting approval-only workflow step; the other reports one
project, one queued task, no waiting step. Foreign selected grants are
refused and DB bytes remain unchanged. No Runner, external inference,
credentials, or real account data; test Node subprocess receives minimal
environment and isolated HOME/temp/XDG. Both real supplied reports are
rendered in the actual UI with correct digest/counts and separate
sessions. A new process starts without a retained review. The actual
existing scoped MCP regression tests remain independently applicable.

This is source-level integration, not a live enterprise console, genuine
authorization or report-provenance evidence, native GUI, hardware, or
full cross-edition synchronization.

### Independent review and mounted runtime pack

Runtime local integration commit `49b1b15469b08da5b61ed69e08d94a6e0bff9ec9`, tree
`79a7310cd060ce4d1bc03a18dcd5b01f13ed6783` includes the independently reviewed correction to
Research and Enterprise result invalidation. Actual batched key input
on the earlier code reproduced stale selectable results; the corrected
source and independent unchanged reproduction clear text, selection and
undo synchronously on editable focus before the deferred change signal.
The reviewer also tested the closed report parser with max valid
counts and 16 malformed/inconsistent variants, and enumerated 86
actual static collision bodies without duplicate geometry.

Using the official Godot 4.8 stable editor, two separate clean
runtime-only copies made with the existing package driver produced
byte-identical Linux PCK data packs: 506208 bytes, SHA-256
`ea98fed73807cc80b2461125c6fdd062103b17314b903eef82e9e3ad61218053`.
Mounted from an unrelated directory, the pack has the exact v6
registry and Operations panel, excludes the source-only test script
and UID, passes both externally supplied actual standalone panel tests,
and passes the actual Enterprise route using two genuine disposable
MCP organization reports and one seeded prior notebook continuity
record. No actual user records were read. This is same-method
headless PCK evidence, not a native runnable archive, physical device,
GUI/printing, live network or provider validation.

## Beyond the Curtain: Infinite Retail bounded sample (registry v7)

A roofed fluorescent passage opens through the east Atrium shutter at X9/Z22 into a subdued original retail hall at X23–43/Z14–30. Six fixed, solid display shelves vary their five-color cosmetic finish deterministically from the existing safe city seed. The signed desk (36,22), approach (36,23), opens through F, directory or coordinate map. The same catalogue is available conventionally without travel. The four supplied GLB assets are verified on explicit selection using actual bundled file length and SHA-256; shelf geometry is fictional display furniture, not a user file inventory. Preview a seed, then explicitly save through the existing guarded v1/v2 cosmetic layout record. No arbitrary browsing, file moves, import, purchase, plugin install, copying external lore, or infinite streaming. Finiteness and lack of actual inventory are explicit. Native visual quality and broader procedural expansion remain unverified.

### Retail exact-source independent review and mounted package evidence
Independent reviewer verified v6→v7 preserves every one of nine existing
kiosk IDs, services, labels and coordinates. Four original bundled GLBs
were decoded and their exact lengths/hashes checked with no external
resource URI. A same-size modified cached Office GLB was explicitly refused.
Earlier full 15-process source driver passed. Actual keyboard input
revealed a SpinBox typed-seed discard; final exact source
`a1dc20bd4a8464fd2827e7f154b5593d1bfdd9b5`, tree
`d57b9c65b8cbfe6230a47434171b87f27d6ffca4` fixes it with bounded,
explicit digit validation. Reviewer repeated actual Ctrl+A, typed 123,
Tab and Preview; exact value used, invalid/oversize entries and
unpreviewed Save refused, explicit Save and reopen retained data,
external layout replacement preserved. Direct insert of nine digits
is retained as a five-character invalid sentinel, not a valid clamped
four-digit seed. This does not claim the old Central SpinBox has the
same typed editing behavior.

On the official Godot 4.8 editor, two separate clean runtime-only
copies of this final exact source produced byte-identical Linux PCK
data packs: 516584 bytes, SHA-256
`6185f69fe182a3b28a8674987524fce2ff1ab2e0a39785c8923d144f2d0a6c41`.
Mounted from an unrelated directory, the exact v7 pinned registry and
Retail runtime resource were present, test file/UID excluded, both
previous panel smokes passed and actual external source Retail physical
route, typed Save/reopen and stale save refusal passed. The layout
persisted seed777 and refused overwriting externally changed seed999.
This is headless, same-method data-pack evidence, not graphical native
launch, authenticated storage, full procedural streaming or performance
proof on a physical device.

## Beyond the Curtain: original Curtain Archive (registry v8)

A second guarded Atrium shutter opens west at X−9/Z22, leading to a roofed plum-fabric theatre (X−43 to −23, Z14–30) with muted brass parallel geometric accents, quiet seating and actual wall and furniture collision. No borrowed set, characters, lore, sound or art. The signed personal reflection desk (-36,22; checked approach -36,23) opens by physical F, map/directory or conventional no-travel shortcut. A separate unencrypted 8 KiB UTF-8 personal journal (not sensitive storage) supports explicit save, in-session unsaved drafts and reopen. The fixed profile filename `curtain-journal-v1.txt` is not the existing Archive notebook, AI memory, task history or a synchronized cross-edition record. It does not execute text, contact providers, or alter privileges. Exact v8 registry mismatch seals both Atrium shutters and disables all annex routes; prior ten IDs/order/coordinates and v1/v2 layout unchanged. The fixed local path refuses symbolic links, but Godot cannot detect hardlink aliases or contain same-user filesystem races; see SECURITY.md.

### Central and Retail actual repeated keyboard edit
Independently reproduced the old Central SpinBox failure with real
same-frame Ctrl+A/231/Tab/Preview: prior preview seed42. The corrected
explicit bounded LineEdit validates digits 0–9999 and refuses Save
unless the entered seed matches the real preview. Both Central and
Retail now keep editing on TextSubmit, so repeated actual Ctrl+A/0/
Enter/Ctrl+A/9999/Enter without refocus or frame yield changes the real
preview each time. Invalid, oversized and unpreviewed values refuse;
existing genuine save, reopen, migration, stale conflict, link and
compact controls still pass. Final tested author source
`ee37f0c6fcc6e6daf83f9ed1341cb998e4405c0b`, tree
`397c5bb427fa05d429dfff9fb4b38251fbf63b9b`. Registry/geometry and
v1/v2 file schema unchanged.

Exact integrated local runtime `9d489508e455ce48d1c588a77eef239984b1e3c2`
(tree `9fedfce9f02800910593b601fdc7d68431ea9068`) exported two clean
runtime-only Godot 4.8 packs matching exactly: 525300 bytes,
SHA-256 `15990d5431040e5fd860f1047ac1ced892e631a92b6fa2639f77efd388a63599`.
Mounted in unrelated directory: exact v8 pin, runtime panel presence
and test exclusion; two earlier panels, actual Retail repeated-key
preview/save/reopen/stale refusal and separate Curtain journal
walk/save/reopen all passed. Native graphics/installer remain unverified.

## ETERNAL TRANSIT · bounded local station (registry v9)

An original subdued station opens east from the Central–Courtyard passage at X3/Z97.5. Its roofed hall (X13–31, Z90.5–104.5) uses solid walls and benches, muted brass floor guidance and fluorescent station light. The fixed desk (24,97), checked approach (24,98), exposes a real session-local route selector. Select Central arrival, Courtyard, Transit station, Retail or Curtain, then explicitly board a fictional three-second transfer. It waits on monotonic ticks and moves the human visitor only to the exact checked destination when clear. Blocked approaches refuse both boarding and arrival, and Cancel/Escape before arrival returns unchanged. The conventional desk opens without travel; old instant route controls remain available. No agent movement, real timetable/trains, operational telemetry, network, or persisted journey. The 2D ETERNAL TRANSIT train system remains separate and untouched.

Transit geometry review: the former render-only HotelBackdrop at (12,0,97) had actual imported triangles crossing the new station passage, despite no physics collision. Its decorative placement is now (38,0,97), beyond station wall and all reviewed walkable footprints. Existing model bytes, texture/material, decoration switches and registry remain unchanged. The source smoke checks actual transformed GLB triangles along every fixed visitor route centerline at three heights/side offsets in every decoration variant, with the old location as a failing negative control. This is geometry evidence, not a screenshot or native renderer validation.

### Independently reviewed timed local Transit station
Canonical v9 appends transit.station only after the existing eleven
kiosks; the actual 3D station, direct checked map approach and physical
walk are optional. Choose a bounded fictional 3-second visitor transfer
to five existing checked arrival locations, or cancel before completion.
No real timetable/vehicle/agent travel or persistence, no profile write
and no productivity gate. Existing instant routes remain available.
Actual source tests exercised all five destinations, blocked boarding
and arrival, cancellation without late jump, keyboard dropdown and
conventional focus. Independent actual monotonic check under Engine time
scale20 measured 3010 ms, no prematurely accelerated journey. Old v1/v2
migration, navigation, 2D reference and unchanged registry pin passed.
The earlier exact candidate passed 27 actual combined Godot processes
before the narrow visual mesh correction.

Independent review identified real hotel render-only backdrop facade
triangles intersecting the new passage despite collision-free walk.
Final exact author source
`f790b99b26032d106cb886510a54563245749e00` (tree
`a4cd108cfff5db3587dc34d895472a2c312c63ee`) repositioned that decorative
asset from x12 to x38, preserving yaw, asset bytes and physics. Actual
imported world triangles tested 19 reviewed path segments × 3 heights ×
3 side offsets across all four decoration modes; the former placement
negative control actually hits, corrected placement no hits. Independent
original eye-segment repro and full asset/path test passed, actual
physical five timed arrivals passed again, existing canonical hashes and
prior saved layouts unaffected.

Two clean runtime-only Godot 4.8 export packs from final exact author
source matched byte-for-byte: 532912 bytes, SHA256
`074dc43fe02e62c26c3b470d8413d83463681a09b0d60f5b555e93a9f6558d22`.
Mounted in unrelated directory, exact v9 registry/runtime panel and
test exclusion verified; operation and research panels passed, actual
all five timed transit routes/no-write checks and imported asset mesh
regressions passed. This is source and mounted headless evidence, not
native graphical screenshots, transit telemetry or device performance.

### Infinite Retail · bounded room customization

The same physical/conventional catalogue now explicitly previews two original, fixed side-bay furniture layouts: **Display counters** or **Quiet seating**, with **Original aisle** restoring the previous room. Each selected preset has actual visible meshes and solid collision, never changes the six original shelf IDs/footprints, and leaves the main aisle, entrance and desk approach clear. Candidate geometry that could intersect the actual visitor capsule refuses before any mutation. No user-supplied transforms, imports, placement commands or filesystem access. Selection alone does nothing; the Preview control changes the actual scene, Cancel or Close restores the previous unsaved room preset, and Save persists the current seed/decor and selected preview through the existing guarded local layout file. Original v1/v2 profiles load original furniture; default saves keep canonical v2. A nondefault room saves canonical v3 with only the additional preset field. Saving Original explicitly returns to v2 without dropping seed/decor. Invalid or externally changed records refuse Save. This is bounded room furnishing, not survival gameplay, real inventory, marketplace, streamed infinity or a new operational database.

Furniture rollback captures the actual visitor and previously active mode at modal opening/save, plus a real collision-clear physics query. Cancel or Escape may reinstate that exact prior mode at the same frozen origin even when the larger new-placement safety margin would reject a new counter. New previews always keep the conservative margin and require a proven recoverable baseline at the frozen origin: either an actual collision-clear query or the unchanged conservative baseline-furniture clearance test (Original simply removes added props). Touching an unrelated fixed catalogue desk does not block an independently safe rollback. If contact with active furniture prevents both proofs while opening the desk, no different room layout can preview; the visible instruction says to move clear of furniture first, close, and reopen. The existing room remains unchanged and can always close or cancel. If the visitor is unexpectedly moved and the prior geometry is no longer safe, Close refuses visibly and retains the modal without saving. A real walked counter-edge regression verifies both the ordinary safe rollback and the abnormal movement refusal.


### Late Night Broadcast studio (registry v10)

A subdued original television studio branches south from the Transit station
at X24/Z90.5, through the bounded four-meter corridor to the hall X20–36,
Z62–78. The inactive CRT cabinets and lights are original primitive geometry,
not status displays. The appended fixed kiosk `entertainment.broadcast`
(28,70; approach 28,71) opens the same modal as the conventional directory
shortcut, with a separate collision-checked City map travel action. The
twelve previous building IDs, coordinates and keyboard focus indices are
preserved, as are all existing profile layouts. No tool requires a timed ride.

An explicitly user-supplied exact IPv4 loopback OBS source capability can be
read once, on demand. The reader implements a bounded direct TCP HTTP/1.1
GET to the exact local path plus /state, never opens a public socket, uses
a proxy, follows a redirect, discovers services, reads accounts or polls.
It recognizes only the producer's compact canonical `liminal-obs-overlay/1`
projection for one to three fixed provider names and three fixed states.
Connected is a reported local reader state, not a channel broadcast or
verified streaming activity. A local process owning the port can spoof the
reply; no operational decisions or privileges derive from the result.
The secret is hidden and its field replaced when read or closed, transient
request/response buffers discarded, observation expires after 15 seconds,
and Escape/Cancel clear and disconnect. There is no durable report or URL.
The OS/clipboard is outside this local UI's memory boundary. Real OBS capture,
provider integrations and native graphical validation remain separate gates.
The 2D edition shows only the accurate 3D reference.


### Bounded Retail aisle expedition (no registry or profile migration)

The fixed original Retail sample room and catalogue remain unchanged; an
additional explicit catalogue action and conventional directory shortcut
enter a separate, deterministic local expedition anchor (X1024–1216,
Z ±4). Twelve stable logical 16-meter chunks are available; exactly three
contiguous chunks and two solid frontier caps are resident during exploration.
On an actual walked boundary, the far obsolete chunk detaches before the
next is constructed. The current chunk and at least one adjacent chunk
remain resident. At the finite ends the caps are solid; F anywhere opens the
ordinary directory with Return to Retail focused, while Central and all
essential tool routes remain available. Entry/return approaches use actual
collision checks; asynchronous preparation can be cancelled without transfer.
No new registered building, room save or profile schema is introduced.

Each chunk uses a stable index and a SHA-256-derived original palette and
three distinct side-display geometries from the currently selected existing
City seed (0–9999), frozen for that visit. Fixture positions remain outside
the broad walkable center. Returning unloads the entire expedition. A
subsequent visit regenerates from the selected seed; saving that seed uses
only the already-guarded shared layout writer. Unsaved furniture preview is
rolled back before departing the catalogue. No real storage, operational
activity, inventory, agents, survival, infinite coordinates or file movement
is simulated or claimed. The 2D version retains its existing fixed catalogue
reference; this generated walk is 3D-only.

Source rehearsal exercises actual physical opening, walking over four chunk
boundaries in both directions, regenerated real mesh signatures, solid
shelves/floors/caps, transformed mesh triangle centerline tests, compact
keyboard actions, blocked and cancelled entry, blocked Retail/Central return,
and explicit existing seed save/restart. Separate headless lifecycle visits
all twelve logical chunks in each direction over three seed cycles, checking
three resident chunks and zero after teardown. This is bounded scene/node
resource evidence, not a native graphical or FPS claim.


### Optional fictional Retail supply mode

Every generated aisle expedition starts with fiction OFF. Explicitly enable
the optional fictional supply activity from its conventional HUD button;
the real directory and all existing productivity tools remain available.
A 24-second day / 16-second night arcade cycle advances only during active
exploration using bounded monotonic time, pausing in tools and the directory.
One deterministic supply prop per stable seeded chunk can be explicitly
collected from its side-gap approach. The local fictional energy meter
decreases at fictional night outside the marked rest zones (every
third aisle), recovers at rest, and can be replenished with an explicitly
used supply. Energy is presentation only: zero does not block any movement,
return or application. Collected IDs persist across chunk eviction only
for that opt-in session. No survival grind, death, real inventory or access
gating is implemented or implied.

During fictional night only, original stationary mannequin silhouettes
may appear in the side bays and the aisle fixtures are dimmed. These
are fictional props, not agents, actual activity, adversaries or collision
obstacles. Calm visuals immediately hides the silhouettes and restores
steady lighting while keeping optional game progression; there is no
animation, flashing or jump scare. Disable (or Escape while exploring)
immediately removes all generated fictional overlays, restores original
lamp energies and clears progression. Leaving the expedition or restarting
also clears the opt-in state. Only existing City seed influences placement;
no new profile files, model calls, network, real storage or task actions.

Source verification covers bounded deterministic state, actual keyboard
toggle/collect/use/Calm/Escape, real elapsed phase change, paused directory
and notebook, physical rest-zone approach and recovery, actual forward and
reverse streaming without respawning collected supplies, non-colliding
mannequins, compact controls, unchanged position at disable, checked
return/re-entry and separate process restart. This is an optional bounded
fictional environmental supply activity, not a full survival game or
verified native graphical/agent simulation.


### Late Night original CRT cabinet asset

The three former primitive CRT visual boxes now use a separate original
Blender-authored low-poly console: faceted dark inactive glass, gray/olive
casing, tactile controls and vented cabinet. Existing collision shapes and
route geometry remain identical; invalid/missing pinned bytes retain the
original visual boxes. The imported mesh has no light, animation, script,
texture or live state. The manual local status reader still opens through
the existing separate kiosk. See the actual [asset preview and source](../../assets/broadcast/README.md).


### Curtain original folded textile

The original narrow repeating wall accents now use a fixed separate
Blender-authored decorative pleated drape with wine/maroon shading, muted
teal hem and small aged-brass mounting rail. Each of forty actual meshes
stays inside the exact former fold box envelope at its existing position;
both wall rows face the room. Original collision geometry, floor bands,
seating and personal reflection journal remain unchanged. A missing or
invalid pinned mesh (even if a valid cache exists) restores the original
visual boxes. [Original asset preview and source](../../assets/curtain/README.md).


### Curtain waiting-room banquette

The two original solid benches now render a shared original low-poly
banquette with five faceted muted-teal upholstered sections, wine end
panels and aged-brass trim. Both face inward within their unchanged
5×0.9×1m collision boxes. Existing checked routes and journal access
remain available; invalid or missing pinned bytes retain the original
primitive visual. [Asset preview and source](../../assets/seating/README.md).
No actual seating occupancy, agent activity or operating state is implied.

### Share a verified saved Retail layout

The existing bundled asset catalogue now has an appended keyboard-accessible
Share layout subview. Its read-only selectable text is a small canonical
v3 JSON snapshot of the actual previously saved cosmetic layout (seed,
decoration ID, furniture preset), rechecked against the existing guarded
loaded-bytes identity. Legacy v1/v2 saves normalize into explicit v3 share
fields without writing or migrating the file. Unsaved defaults, current
ordinary/imported previews, missing/invalid/stale saved bytes are never
exported. The snapshot describes the verified read, not a live file watch;
Refresh rechecks it. The tool does not automatically copy, publish or send
anything, and native clipboard behavior is not claimed verified.

Paste exact canonical v1/v2/v3 text of at most 128 UTF-8 bytes. Overlength
input is replaced by an invalid sentinel rather than truncating to a valid
prefix; newline/control, malformed, noncanonical, duplicate-key, unknown
fields/IDs and out-of-range seed are refused. Existing verified Retail
registry, prior save identity, frozen visitor/rollback and furniture
clearance must all pass before applying the three cosmetic fields. A valid
preview returns to the original catalogue with exact field values and
the existing Save current cosmetic preview button focused; ordinary
seed/furniture edits are locked until Save or Cancel. The saved file remains
unchanged until the existing guarded writer succeeds. Save rejects changed
preview values, visitor identity/position, stale on-disk data, invalid
records or pending-file conflicts. Cancel/Close restores the complete
prior session seed, decoration and previously safe furniture, or refuses
to close if that rollback cannot be performed safely. This preserves
ordinary independent cosmetic previews and the existing canonical v2/v3
writer semantics. No new schema, file path, external credential, real
inventory, operational data, network request or clipboard API was added.

Actual source rehearsal covers old physical F access and compact keyboard
navigation, saved/no-save distinction, read-only text selection, hostile
paste/unsafe actual furniture approach refusal, exact preview/rollback,
explicit existing Save, legacy normalization, restart, stale Refresh and
external-edit conflict rejection. Exported-package/headless evidence remains
distinct from native clipboard, graphics and installer acceptance.

The Enterprise historical counts parser and formatter now also have an identical Godot 2D reader under AFTERHOURS, Crew Quarters and the City reference. The actual 3D location remains 3D-only; no shared profile, live synchronization or tool authority.


### Searchable fixed destinations

The existing City map, reachable from the ordinary Directory and signed
physical transfer stops, now also offers **Search destinations**. All old
map shortcuts and their forward keyboard indices remain. The search
subpage lists only the thirteen currently built pinned-registry kiosks
and the existing Central arrival and courtyard exploration approaches
(fifteen choices total). Up to eighty literal characters/eight words match
case-insensitively against the registered district, building, service,
ID, and displayed approach coordinates. The query is a filter, never an
arbitrary coordinate or command.

Tab or Enter from the query reaches the results, arrow keys change the
selection, and Tab reaches the separate **Travel to selected approach**
button. Activating a list result alone does not travel. The full selected
destination/coordinates and match count remain in an accessible text
label even when a list item is visually abbreviated. Travel is routed
through the existing registry/actual physics collision gate. An edited
but not yet rendered query requires a fresh review instead of moving to
its old selection. Blocked approaches show a visible refusal; unknown
or planned destinations are never offered. Invalid pinned registry
disables the search shortcut. Escape/Back clears the query and its
undo, restoring Search focus on the original map; another Escape
returns to the existing Directory. This does not change layouts,
notebooks, identities, camera modes, or any operational tool data.

Source rehearsal uses actual keyboard navigation and all fifteen existing
approaches, including obstruction and malformed-route refusal, compact
960×600 and 600×960, prior saved layout and note bytes, process restart,
tampered registry, and the original physical transfer/tool routes.
Native graphical/accessibility/controller certification is still separate.

### Bounded station lift / upper observation landing

The existing source-playable Transit station has one local visitor-only lift
shortcut. Its original `transit.station` registry ID and lower approach
(24, 0.9, 98) are unchanged. Use the usual **Visit Transit station** directory
route, then Tab after Mall directory to **Station lift: upper landing**, or
walk to the signed brass-colored dock at (28, 0.9, 101.5) and press plain F (no modifiers). Both
actions use the same collision-checked visitor position transfer to the fixed
upper dock at (28, 5.2, 101.5). Facing is retained and movement velocity is
cleared. This is an explicit instant local lift, not an animated elevator
shaft, actual train ride, or agent travel.

The upper landing is a small open-air observation deck on the original solid
station roof. Four newly authored guard walls bound its walkable space; no
old wall or route is cut. Walk around the deck using the existing controls
and return to the signed dock (F), or use the same HUD button now labelled
**Station lift: lower hall**. The conventional control is available inside
the station hall or upper landing, while F is scoped to the dock. Either
occupied target refuses the move without changing the visitor pose. Modal
tools, an unrelated camera, a missing station, and other rooms cannot activate
the lift. The existing lower station map routes and separately timed local
transfer remain independent and available.

This is a bounded vertical connection within the existing station, not a
general elevator SDK or expanded district registry. No agents, tasks, provider
calls, network, unlocks, travel history or persistence are involved. It adds
only a small original render-only deck/trim/marker/sign arrangement plus four
solid guard walls. FOV, MSAA, local lighting and state ownership are unchanged.

Godot 4.8 headless scene evidence extends the existing Transit rehearsal:
actual lower dock walk, F in both directions, collision refusal on both
destinations, upper guard/floor collision and walking, keyboard HUD action
and 600×960 portrait bounds, facing preservation, hidden/stale modal and
foreign-camera refusal, modified-F rejection at both docks, and return to Archive. The existing timed transfers,
direct/map routes, City navigation/search, overview/FOV/MSAA, atmosphere and
mesh/path checks passed; a disposable corrupted-registry copy also refused
the lift. This is source scene evidence, not native GUI, physics performance,
a moving elevator animation or a physical accessibility certification.


### Atrium console: physical local calculator shortcut

The existing Central Atrium original directory console now exposes its
already implemented local calculator directly. Stand on the signed front
side (positive Z, within 1.6 m and facing the console) and press **C**;
**F** still opens the existing directory, including the conventional
**Calculator here** entry. The fixed original console sign tells visitors
both keys. This applies to the original fallback shell if the optional
pinned decorative model cannot be loaded; no collision, geometry, route,
or model manifest changes are needed. The shortcut refuses modified C,
non-current cameras, open tools/menus, rear/distant/facing-away visitors,
and other locations. The conventional directory route does not require
walking or a model asset and remains keyboard accessible.

Both routes open the same bounded offline arithmetic panel, not new
service/storage. Back/Escape clears the calculation and restores normal
HUD focus for direct physical access or exact directory focus from the
conventional route. Expressions/results are transient; there are no model
calls, files, provider requests, task changes, or new permissions.

Godot 4.8 headless evidence covers actual collision-safe walking to the
console, real keyboard input, arithmetic success/error and fresh reopening,
modifier/facing/distance/modal/camera refusals, portrait/landscape bounds,
legacy F and conventional focus preservation, existing 83-case Electron
oracle and byte-identical Godot 2D/3D parser. Disposable valid, missing,
tampered and cached-tampered asset source fixtures exercise the same fixed
console. This is source-scene behavior, not native GUI/graphics validation
or physical accessibility certification.


### Optional live destination guide (M6 wayfinding)

Use **Mall directory → City navigation map → Search destinations**, select
an existing built approach, then choose **Guide to selected approach**.
Unlike Travel, this returns to ordinary first-person exploration without
changing visitor position, orientation or velocity. The optional HUD shows
straight-line horizontal distance, relative direction (ahead, left, right,
behind or diagonal) and vertical separation from that visitor to the exact
same signed approach used by conventional Travel. These are world-relative
coordinates, not geographic compass directions, walking instructions,
visibility tests, collision-free paths or a request to teleport. Walls,
levels and detours may separate the visitor from the selected approach.

The guide is off by default; one session-only destination at a time, with
an explicit keyboard-accessible **Clear destination guide** control. It
updates at most four times per second during ordinary interaction, hides
with modal tools or overview, and pauses while the viewer uses an unrelated
camera or explores procedural Curtain/Retail scenes. Returning to ordinary
first-person exploration resumes; selecting a new guide replaces the old
one. Selection alone never activates a guide. Hidden controls and changed
queries cannot install a stale guide. Missing/invalid registry data offers
no guide, and unavailable destinations show an explicit unavailable state.
Existing Travel still uses its own collision gate. No arbitrary target
coordinates, pathfinding, tracking data on agents, background tasks, files,
network, model requests or user-profile changes are involved.

Godot 4.8 source scene tests exercise actual search selection and keyboard
activation, guide no-travel pose, live physical walking and known relative
turns, foreign camera pause/resume, compact portrait and desktop bounds,
modal/hidden-control refusal, immediate context pause/resume below the
quarter-second arithmetic interval, actual bidirectional Tab reachability
and old focus restoration in Curtain, Retail, generated expedition/story,
City overview and station lift HUDs, fresh scene restart and
unchanged saved profile fixtures; existing all-destination navigation and
obstructed travel tests remain intact. This is bounded local wayfinding,
not native graphical or physical accessibility certification.

#### Optional visual target ring

The original **Guide to selected approach** remains text only. The separate
**Guide + target ring** action is optional: after the same validated search
selection, Tab after Guide or click that button. The guide shows the same
straight-line distance/direction with a stationary two-tone ground ring at
the exact registered destination (thirteen kiosk approaches plus arrival and
courtyard). The ring is not a path, visibility test or guarantee of clear
travel; ordinary depth testing allows walls to hide it. Color-independent
ring shape and the existing text guide remain the information cues.

**Raised marker** is an additional explicit keyboard/pointer choice after
**Guide + target ring**. It adds a small two-tone upright diamond/stem to
the same ground mesh, making the destination easier to identify when the
ground is hard to see. The fixed height is 1.2 m above the ring, width
0.36 m per crossed plane; 32 added triangles, 176 total in one opaque,
unshaded, normal-depth mesh. The raised geometry is static, no shadows,
lights, colliders, animation, pathfinding, tracking, x-ray or guarantee
of visibility. The existing guide text remains the nonvisual cue. The
original ring and text-only choices remain unchanged; switching style
replaces rather than stacks the mesh, switching destination in one style
reuses it. Modal/camera/fictional-scene/flight pause, Clear, invalid
registry and scene restart use the same guide lifecycle. No saved setting,
profile read/write or operational state is added. Native rendered contrast,
FPS and visual/accessibility claims still require hardware validation.

The original passive geometry is lazily created only on use: one unlit
opaque mesh with 144 triangles, no shadows, collision shapes, physics body,
lights, scripts from assets, triggers or animation. Its radial bands span
0.40–0.62 m; placement is 0.024 m above the same floor beneath each 0.9 m
standing approach. Switching destinations reuses the mesh, selecting the
original text-only Guide removes it, and **Clear destination guide** releases
it. No default scene resource is allocated. It hides immediately when a modal
or overhead view opens and pauses under external camera, generated Dream/
Retail or Roofline flight; ordinary first person resumes the same target.
No automatic travel, new registry coordinates, operational state or profile
writes occur. Invalid/changed search, hidden controls and invalid registry
cannot activate it.

Actual Godot 4.8 source rehearsal covers both compact layouts, the additional
keyboard action, all 15 exact positions, actual mesh vertex/material bounds,
existing collision checks, no movement or new requests, stale/invalid
selection, original text-only mode, map/physical tool, foreign/overview/
Dream/Retail/flight contexts, clear, and restart. Rendered contrast,
screen-reader and native platform validation remain unverified. This is
bounded wayfinding, not a claim of a visible path or AAA graphics.

Verified source 5ddb3a55bd5690822dd569b0ef2517baee290ee6 (tree
84f873b7394a26d727fd97274174be7836147c71): author and independent
actual navigation/search/marker/tamper 6/6, previous atmosphere and
overview 2/2 each, calculator83, Dream and Atrium/reopen2. Additional
independent real downward physics rays at all 15 signed approaches hit
the floor at y≈0, ring clearance 0.024 m; 100 updates reused one node,
mesh and material. Invalid registry hides, restored context resumes,
clear releases, no profile writes. Root navigation6, distribution19/19,
manifest2/2. Author two clean runtime-only resource packs 1,682,416 B,
byte-identical SHA256
239611dc371a85e0c7ada95ed5fd520dda39fd14e23406a99e73f2842ec9f017;
both mounted marker stage, prior routes and reopened profile passed.
Independent same-size PCK SHA256
b5817e8ec0641fd0651c8f9d94cd40a61b0bf76e5161c949a4d364dd07e3c2a2
mounted from unrelated working directory; five hostile adjacent fixture
files ignored. Different export procedures have different hashes;
no cross-machine reproducibility or native graphical/FPS claim.
