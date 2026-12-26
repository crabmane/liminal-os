# LIMINAL OS · After Closing

**Implementation prompt for Claude Code or Codex** · Graphics, opening and closing cutscenes, and interactive orientation

Work in the existing `crabmane/liminal-os` checkout as the art director, rendering engineer and tutorial designer. **Implement and test the upgrade in the running Electron, Godot 2D and Godot 3D editions.** Carry it through to working controls, real scenes and evidence. Treat AAA quality as a standard for composition, material response, motion, sound, readability and responsiveness. Keep the isometric pixel art, PS1/PS2 silhouettes and quiet, slightly uncanny mall.

## The shot to get right

The mall closed ten minutes ago. The carpet by the brass elevator has twenty years of wear.

Through the doors, a directory casts a pale rectangle on the terrazzo. Five ceiling lights run toward a row of shutters. In the basin there are six. Hold just long enough to notice. A distant relay clicks. The extra reflection disappears and the directory comes into focus. The first thing the user can do is open it.

Make that last frame the actual workspace. Use the same landmark, light direction and framing on either side of the handoff. A user who skips every scene should still know where to go. Keep the sixth light a fleeting piece of fiction with no effect on the world clock, telemetry or casebook.

## Start with the current build

1. Read `AGENTS.md`, `CLAUDE.md`, the [build status](BUILD_STATUS.md), [arrival notes](ARRIVAL_ORIENTATION.md), [world design](dream-colony/WORLD_DESIGN.md), [Godot port](GODOT-PORT.md) and [3D preview](../editions/godot-3d/README.md). Record the base commit, check open work on arrival, focus and contrast, and reuse landed fixes. Work on an isolated branch and preserve unrelated edits.
2. Capture a fresh launch, a returning launch and the views below in disposable profiles. Record viewport, zoom, lighting, effects, device and camera. Reproduce the first-launch input path before changing it. On the original Electron build the arrival dialog could still cover the map when a test tried to select a district.
3. Build one complete path first. Play or skip Arrival, open a real station, complete one guided action, return to the map and exit safely. Verify it with the keyboard and pointer. Then finish the remaining scenes, chapters and locations across editions. Continue through implementation even when a capture device is unavailable.

## 1. Give each edition a recognizable place

Use cool ivory ceiling strips, desaturated jade tile, tobacco brass and a single warm desk lamp. Give the nearest actionable landmark the clearest local contrast. Let dark gaps between fixtures describe distance. Check the composition in grayscale at normal zoom before adding effects.

| Surface | Build in the existing renderer | Check in motion |
| --- | --- | --- |
| Electron local floor | In `src/ui/map.mjs` and `sprites.mjs`, refine `directoryKiosk()` with a chamfered cap, worn brass foot and reflected lettering broken at tile seams. Use pixel-aligned highlights, distinct side values and contact shadows. | The gold cursor and crew stay legible as they pass the kiosk. Decorative SVG elements never take a click. |
| Godot 2D local floor | In `editions/godot/src/floor.gd`, `floor_art.gd` and `brush.gd`, give the four-tile fountain a stepped rim, dark waterline, reflected strips and a clear directory post. | Walk along all four edges. Preserve depth sorting, blocked tiles, paths and every hotspot. |
| Both colony maps | In `src/ui/colony-map.mjs` and Godot's `map.gd` and `colony_art.gd`, distinguish all twelve districts by silhouette. Start with the Nexus rotunda, mall canopy and Hypernet platform roof. Simplify trim before labels at far zoom. | Trace a train through an interchange. Keep the train, selected route, bridges, labels and focus outline distinct against the clouds at every zoom. |
| Godot 3D | In `editions/godot-3d/archive.gd` and `atrium.gd`, separate detail meshes from collision in `_solid`, `_block` and `_mesh`. Add shelf lips, faded paper tabs, recessed fixtures, shutter tracks and a beveled basin rim. | Walk from the low Archive ceiling into the tall Atrium. Test both dry routes, the doorway, the directory and CORE desk. Keep closed wings closed. |
| Desktop and stations | Refine typography, spacing, icons, hover, pressed and focus states in the existing UI. Use the same brass edge on the physical directory and launcher. Keep status, approvals and warnings in a separate, crisp UI layer. | At 100%, 125% and 150%, read a long receipt and reach every control by keyboard without clipping text or covering the action. |

In 3D, give matte paper, painted steel, worn terrazzo and still water different highlight widths. Place wear along real walking lines. Use shared materials, instancing and baked or vertex shading for fixed spill. Keep reflections aligned as the camera passes the basin. Use an authored reflection on the GL Compatibility path. Check grazing angles for shimmer, floating props and overlapping faces. Avoid full-screen blur, flashing lights, crushed shadows and neon washes.

Upgrade silhouettes, material definition and readability in the default Classic look. Offer the warmer **After Closing** palette as a reversible choice in the existing display controls, independent of rendering cost. Reuse any installed theme system. Respect local time, lighting overrides and sound preferences. Electron Full may animate small details, Balanced holds scenery still and Low drops light pools, dust and animation. Keep `LIMINAL_GPU=off`, Godot low effects and reduced motion usable independently. Cache static layers and stop unnecessary redraws when hidden. Carry the material and lighting rules into other existing interiors without inventing accessible destinations.

## 2. Direct the arrival and departure

Extend `src/ui/cinematic.mjs`, `app.mjs`, `index.html`, `settings-panel.mjs`, `comfort.mjs` and `style.css`. Keep the existing `src/core/cinematic.js` preference boundary. In Godot, use native controls and scene animation under the station and Archive roots. Define stable shot IDs, duration, framing, caption, sound cue, still alternative and exit target in reviewed data. Use one cancellable timeline per active view. Keep scene data free of commands and executable code.

### Arrival · The last elevator · 18 seconds

| Time | Picture and cut | Sound and caption |
| --- | --- | --- |
| 0–3 s | Hold on a cream ticket stamped **13** under a brass grille. The LIMINAL SYSTEMS CORPORATION imprint catches the light. | Paper feed, then silence. Caption the sound. |
| 3–6 s | Match the stamp to an elevator indicator. The brass doors part on an empty underground platform. | A low motor winds down. One soft bell. |
| 6–10 s | A passing train briefly frames **12 Hypernet**. Its lit windows become the twelve entries on the directory. | The announcer says, “All twelve stops are open.” |
| 10–15 s | Cut across the basin to the five fixtures and their six reflections. A strip of bare fascia shows where a shop name used to be. | Water ticks. A relay clicks. Let the room go quiet. |
| 15–18 s | Resolve the extra light. Match the directory frame to the live view. Hold its position as the controls take focus. | “The directory stays on.” Leave room for the user to act. |

Use authored pixel scenes and stepped movement in 2D. Land on the actual Nexus selection and its district directory. In 3D, frame the Atrium through the Archive doorway and settle at the existing Archive start, with **Open Archive** focused and **Mall directory** reachable. Frame the station and elevator as inserts. Never move the visitor, start a ride, spend a ticket or advance the Platform 13 mystery. On replay, return to the prior camera, selection, draft and focus.

Cut on a shared shape or a sound. Ease the camera to rest before text appears. In 3D, test the path against door frames and the near clip plane. In 2D, snap the final frame to the live pixel grid. Preload only the next shot, use elapsed time for cues and test pause, resume and skip at each boundary. A silent run must tell the same story.

Keep **Enter workspace** available from the first frame. Escape and Skip go straight there, mark the opening seen and never force the tutorial. Offer **Begin orientation** separately when enabled. Returning users go straight to work. Short mode takes at most three seconds. Reduced motion offers a still with manual advance, without a pan, zoom or timed reading. Give every spoken line and meaningful sound an adjustable caption, plus a transcript. Keep narration optional, sound off when muted and all assets original or licensed for local distribution. Record attribution. A missing cue must never hold the picture.

### Departure · The directory stays on · 4 seconds

For an explicit **End shift and quit** action with departure enabled, resolve normal quit decisions first. From 0–2 s, pull back from the live view to the empty lobby. From 2–4 s, extinguish the ceiling strips in sequence. The directory remains lit between the closing doors. End on the same brass seam as the opening. Use a single still for reduced motion. A replay from Settings must never quit.

Keep normal window close, native quit shortcuts, OS shutdown and emergency exit immediate. Keep shutdown authority in `src/desktop/main.js` and the native Godot lifecycle. Allow one pending departure, a **Quit now** action and a hard five-second deadline independent of the renderer. Handle reentry, failed assets and an unresponsive window. Preserve existing save decisions, worker cleanup, presence teardown and recovery. Never imply a draft was saved or a job will continue. Show only verified, current aggregate counts if available, apart from fictional captions. Omit unknown counts.

## 3. Teach the first shift through real actions

Replace the blocking tutorial card with a compact guide beside the live station. Give one instruction, one highlighted target and one visible result at a time. Keep the target usable. Offer **Show me**, **Back**, **Resume later** and **Leave tour**. Show me may locate or focus a control. It cannot perform the objective. Start with “Find a tool without crossing the mall.” Finish by letting the user find one without the highlight.

| Chapter | Ask the user to do this | Advance only when |
| --- | --- | --- |
| 1 · Headquarters | Open Command Mode from The Nexus. | The current world's `command` panel has rendered its board or setup view. |
| 2 · Human Resources | Open HR and find the staffing counter. | The real `hr` roster or no-lead guidance is visible. No hiring required. |
| 3 · Your First Office | Check which desk is occupied. | `office` displays the assigned employee and ledger, or the vacant desk explanation. |
| 4 · Memory Library | Run a search for “directory” in Memory Archive. | The submitted search resolves in `memory`. An empty result counts. Keep the query and contents out of tutorial progress. |
| 5 · Technology | Choose **Measure again** in Server Room. | A new `server` measurement resolves. Honor unavailable readings. Never substitute invented values. |
| 6 · Enterprise | Find where workflows wait for approval. | The loaded `automation` view shows its approval area, workflow list or setup guidance. Leave every decision untouched. |
| 7 · Dreamworld | Select **10 The Dreamscape** by map or district directory. | The live colony selection is `dreamscape` and the matching district console is visible. Opening the colony simulation alone cannot pass. |
| 8 · Back at headquarters | Return to **01 The Nexus** and use Station desktop to find Memory Archive without a marker. | A fresh `nexus` selection, loaded `desktop` and successful launcher-to-`memory` transition occur in order. Offer to stay there or return to the map. |

Observe successful user navigation and results. In Electron, trace `openPanel`, `mountSection`, `fill` in `src/ui/mount.mjs` and `chooseDistrict`. Check the current world, active panel, connected content and request generation. A requested panel ID, a populated profile, an old response, an error page or a Next click proves nothing. On errors, offer Retry or Leave. Never require personal data, an account, a model, a new project, a write, an approval or a paid action. Keep Stop All reachable. Completion grants no permission and unlocks no essential tool.

**Godot 2D** · Follow `editions/godot/src/station.gd` and the atlas. Teach eight native actions through the Nexus task board, Residential HR, the local floor, Archive, Comfort and display, Industrial task dependencies, Dreamscape selection and a return to the Nexus by directory. Check the actual page or selection after each action.

**Godot 3D** · Use a shorter guided walk. Open Archive, close the notebook, reach Central Atrium on foot or via Mall directory, inspect the read-only CORE panel and return to Archive 01. Verify visible panels and room changes. Require no file import, save, observer connection or model. Preserve unsaved notebook text across travel. Report the preview's limited scope accurately.

## 4. Make interruption safe

- Keep focus inside a playing modal and prevent underlying shortcuts or clicks from firing. Restore focus once on exit. The guide is nonmodal. Respect text entry, screen readers, strong focus and real approval prompts. Pause guidance when its target disappears. Re-anchor after a resize or redraw. Measure at least 4.5:1 contrast for instructions and captions over the brightest and darkest frames.
- Load actual settings through `cinematicGet` and persist validated changes through `cinematicSet`. Preserve v1 chapter positions, completed tours, shortened mode and disabled choices. Give arrival, departure and orientation separate replay controls. Replay never erases earned progress. Cancel pending timers, audio, input handlers and late saves on skip, replay or world change.
- Keep local profiles separate, handle read-only and corrupt preferences safely and never block work on a failed preference save. Preserve the renderer sandbox, existing services, allowlists, plugins and agent behavior. Never store secrets, personal content or synthetic task activity in presentation data.

## 5. Prove it in the running apps

1. **Visual review.** Capture matched before/after views at Archive spawn, the doorway, basin rim, both local floors, both colony maps and a working panel at maximum reading size. Record Arrival through the first action, one mid-tour resume and Departure. Verify the last cinematic frame against the first interactive frame. Review changed baselines individually.
2. **Interaction.** Add automated tests for every chapter's successful and false-completion paths, new and existing profiles, skip at each shot, rapid replay, keyboard-only completion, unavailable data, lost focus, muted sound, reduced motion, failed saves and interrupted quit. On a clean profile exercise the real dialog before testing every district hit target. Run a returning profile too. Keep the original map checks intact. Never hide the overlay with test-only CSS or force clicks through it.
3. **Performance.** For each edition, warm up for 15 seconds and run the same 60-second traversal three times before and after. Record hardware, resolution, preset, median and p95 frame time, peak memory, idle CPU and time to first usable control. Target p95 at or below 16.7 ms at 1080p on the reference desktop and 33.3 ms in Low on low-power hardware. Include a 1440p pass where available. Investigate repeatable regressions, especially in Low. Report actual measurements separately from targets.
4. **Regression.** Run the current repository checks in a disposable checkout with dependencies and the pinned runtimes installed. Use an isolated OS user or temporary app data directories. The Atrium test writes a notebook, so use the same initially empty 3D profile for both passes. Add native window coverage for the new behavior. Check packaged startup, keyboard quit and visible playback on Windows, macOS and Linux where available.

```sh
npm run check
npm run accept:ui
godot --headless --path editions/godot --editor --import
godot --headless --path editions/godot -- --smoke
godot --headless --path editions/godot-3d --script res://smoke_atrium.gd
godot --headless --path editions/godot-3d --script res://smoke_atrium.gd -- reopen
```

On headless Linux use `xvfb-run -a npm run accept:ui` for Electron. Update the arrival notes and relevant edition documentation with the verified behavior. Deliver changed files, enable and revert steps, image and video paths, performance results, test outcomes and remaining gaps by edition and platform. Separate source tests, exports, packaged runs and physical device evidence. Mark missing evidence unverified. Follow the repository's review and merge process for the implementation and use only the publication authority granted for that work.
