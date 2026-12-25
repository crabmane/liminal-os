# Environment Brief 001: Platform 13 · Service Concourse

**Status: proposed environment, not shipped canon.** This page keeps the proposal apart from the canon. Nothing here changes the story "The missing Platform 13", which starts only at the ticket booth in 12 Hypernet, in the Electron edition's Casebook.

![The concourse in the running Godot edition, at the maintenance sign](001-platform-13-service-concourse.png)

The picture is a frame of the real window of `editions/godot`, taken on 22 December 2026, after the concourse was painted again, under a virtual X11 screen with software drawing. Nothing in it is a mock-up.

## What it is

A service approach behind the Hypernet hub, built only in the 2D isometric Godot edition (`editions/godot`). The Electron app and `editions/godot-3d` are untouched. It is a companion to the booth and is none of these: a second origin, a second ticket, a chosen ending, a replacement for the story, a train requirement or an unlock gate. It reads no fictional date from the device clock. Platform −1 and Platform Zero from other projects are not imported.

Open it with **12 Hypernet Transit Hub**, then **Service concourse · Platform 13 approach (optional)**.

## Blockout

Data: `editions/godot/data/concourse.json`. One walk cell is 1 m; the structural grid is 2 m.

| Zone | Size | Area | Ceiling |
| --- | --- | --- | --- |
| A · Access corridor | 4 × 12 m | 48 m² | 2.8 m |
| B · Service bend | 3 × 6 m | 18 m² | 2.8 m |
| C · Platform overlook | 6 × 16 m | 96 m² | 3.6 m |

162 m² can be walked. The railway void lies beyond the overlook's tactile strip and railing and cannot be entered by keys or pointer. The maintenance shutter at the far end stays closed, and nothing is behind it. Two benches stand against the overlook's wall, and every zone is at least 3 m wide, so the clear way is never under 1.5 m.

The view is a cutaway: only the two back walls of each zone are drawn, and heights are drawn low so that the overlook's wall does not hide the corridor. The corridor and bend are drawn a little brighter than the overlook. There is no new lighting pipeline, no neon, no sound and no flicker.

## Kit

Every piece is placed by its id in the data file and drawn by code, as the rest of this edition is. **No Blender or PSX sprite is imported**; the brief's "reusable modular assets imported" is met only as reusable ids and placements.

`dw_floor_2m`, `dw_wall_concrete_2m`, `dw_wall_tile_2m`, `dw_ceiling_2m` (cut away), `dw_column_01`, `dw_fluorescent_01`, `dw_directory_01`, `dw_sign_service_01`, `dw_shutter_01`, `dw_railing_2m`, `dw_bench_01`, `dw_tactile_2m`, `dw_rail_segment_2m`, `dw_utility_box_01`, and one piece the brief did not name, `dw_doorway_01`, the way back to the mall.

Palette: aged ceramic `#B8B3A4`, concrete `#777B78`, painted steel `#586D65`, fluorescent white `#D2CBB1`, tactile yellow `#A79859`, tunnel shadow `#202628`.

## The clue

- The directory lists districts 01 to 12, by the names in `data/atlas.json`, and ends at 12.
- The maintenance sign reads `SERVICE ACCESS — PLATFORM 13 →`.

Both are shown as plain text in the side panel and on signs above the walls, so neither needs sound, colour or motion. Walk with the arrow keys or the pointer; read with Enter beside a sign, with the pointer on a sign, or with the side panel's buttons; leave with Escape, the doorway, **Back to Hypernet Hub**, the top bar's **Colony map**, or by choosing another district.

Reading opens no case, issues no ticket, unlocks nothing and saves nothing.

## Acceptance

| Brief item | State | Evidence |
| --- | --- | --- |
| Existing Godot architecture preserved | Met | One new control (`src/concourse.gd`), its art (`src/concourse_art.gd`, painted through the shared `src/brush.gd`) and one data file; `station.gd` gains a button and three functions. The edition's own smoke and the mall keyboard and pointer rehearsals still pass. |
| All three zones | Met | `tests/concourse_smoke.gd`: sizes, areas, ceilings, 162 cells, no overlap. |
| Reusable modular assets imported | **Partly** | Ids and placements only; drawn by code. No sprite was imported. |
| Directory shows 1 to 12 | Met | Source and desktop tests compare all twelve rows with the atlas and refuse a 13. |
| Maintenance sign names Platform 13 | Met | Exact text checked in both tests. |
| Keyboard route to the clue and back | Met | `keyboard` stage: district picker, Tab, Enter, arrows, Escape and the doorway; no pointer event. |
| Pointer route to the clue and back | Met | `pointer` stage: map, signs, tile, doorway, side panel and top bar; no key event. |
| Railway void cannot be entered | Met | Every void cell is closed; a key and a click towards it move nothing. |
| Existing ticket remains the case trigger | Met by absence | This edition had no Casebook then; the one it has since is opened from the colony simulation. Nothing here writes a case, ticket or platform record; the profile is checked for those words. |
| Essential OS tools stay reachable | Met | `tools` stage: F6 World Directory, the shared Archive, the district picker and the top bar with the concourse open. |
| Existing and new tests pass | See the pull request | Commands and results are listed there. |
| Real runtime screenshot | Met | Above. |
| Performance measured or marked unverified | Measured once; Pi **unverified** | Below. |
| Proposed lore documented separately | Met | This page. |

### Performance

One reading, 21 December 2026, before the concourse was painted again: real window 1060 × 680 on X11 under Xvfb, software drawing (llvmpipe), 4 CPU cores, vsync off, four seconds each. Colony map 127 frames a second (7.9 ms a frame); concourse 109 frames a second (9.2 ms a frame). This is not a hardware reading. **A Raspberry Pi, Windows, macOS and any real graphics card are unmeasured.**

### Not done

- No imported art; see Kit.
- No person has walked it. No screen reader was tried; the signs are drawn text with the same words in ordinary labels in the side panel.
- The concourse does not follow the edition's own light setting.
- Deferred by the brief: moving trains, generated tunnels, more hidden districts, supernatural figures and wider Casebook mechanics.
