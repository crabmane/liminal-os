# Project Photoreality

The visual target pairs subdued, weathered architecture with the beveled controls and small, overlapping windows of a late-1990s desktop. The first environment is Motor Court, a two-story roadside motel with a dark letter in the sign. The image below comes from the running Linux x64 export of the Godot 3D preview, in Tour mode with offline rain. It shows the first milestone. It does not establish visual quality across the rest of the app.

![Motor Court in the running Godot preview with wet pavement, weathered truck, motel rooms, utility wires and street lamps](evidence/motor-court.jpg)

## Try the two builds

| Edition | Path | Scope |
| --- | --- | --- |
| [Godot 3D, PR 251](https://github.com/crabmane/liminal-os/pull/251) | Mall directory → Motor Court · weather walk | Use WASD and Q/E. Tour moves the camera. Press a key or click to restore your view. Still hides precipitation. Escape closes weather controls or returns to the previous room. |
| [Electron, PR 252](https://github.com/crabmane/liminal-os/pull/252) | Desktop → Open classic desktop | Start and pins route to the existing software. Drag or resize Palm Court, station counts and weather windows. Minimize the camera to suspend it. CRT is optional. Escape returns to the map. |
| Electron | Comfort and display → Live weather | A native confirmation shows the rounded point before saving it across worlds on this device. Disconnect and forget removes it. |
| Godot 3D | Motor Court → Weather | Use live weather for this visit. Disconnect or leave the scene to forget the point. The Archive and Atrium retain their independent lighting. |

### What follows the weather

Enter a nearby city center in decimal degrees. West and south are negative. Both clients start offline, round coordinates to 0.1° and use a fixed HTTPS endpoint. [Open-Meteo](https://open-meteo.com/en/docs) sees the point and IP address. The free endpoint is for [non-commercial use](https://open-meteo.com/en/terms). Conditions are model estimates interpreted as visual effects under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Each client refreshes about every 15 minutes, retries failures after three minutes and expires readings after 30 minutes. It labels the last good reading if an update fails. Unavailable data restores device-clock lighting on the Electron map and simulated weather at Motor Court. The station clock stays on device time. Sunrise, sunset and day/night describe the selected location. Electron’s explicit lighting choices take precedence.

| Signal | Visible response |
| --- | --- |
| Wind and precipitation | Wind moves streaks and snow. The mall keeps precipitation outside the skylight. |
| Cloud and fog | Haze over the map, changes in sunlight and visibility on the street |
| Rain and snow | Wet specular patches, roughness variation and snow with tire tracks on the road |
| Daylight | Local lighting phases on the map, stronger street lamps after dark |

### Palm Court lighting

The classic desktop camera and idle scene share the same skylight, reflected floor color and distance haze. With weather disconnected they follow the device clock or your fixed lighting choice. Live weather adds wind-driven clouds, slanted rain or drifting snow behind the roof. Low effects skips the cloud texture. Pausing or reducing motion freezes the camera position while allowing a single redraw when lighting or weather changes. Minimizing the camera suspends those redraws too.

For a quick check, switch between fixed day and night, then reopen Palm Court with weather off. The lamps should stay warm while the floor and distant arcade change. With local lighting and weather enabled, pause the camera through a weather change. The view should update without advancing the walk.

## Verification record

- **Godot 4.8** at [66a9b78](https://github.com/crabmane/liminal-os/commit/66a9b78451903613699635ba722e8e0711a36d25). Ran the Archive and Atrium headless rehearsals including return, draft continuity, offline default, invalid coordinates, expiry, Eco, camera restore, snow and clearing. Exported Linux x64, Windows x64 and macOS Universal from Linux. Opened the Linux build, used keyboard navigation to enter the street, started Tour and returned to Archive. The frame above is from that run at 1152 × 720 using Mesa software rendering. A separate live check used public test coordinates and the test environment’s HTTPS proxy. The application carries no test proxy or private location.
- **Electron** at [0f7641b](https://github.com/crabmane/liminal-os/commit/0f7641b93b1750d10f919a5b115167b3cd47a5ce). The five weather and classic desktop tests, offline rehearsal and Linux x64 package verification passed locally. The local environment disallowed the Unix sockets needed by Electron and 19 Discord tests on both baseline and changed code. Check the linked PR for hosted native results. Default offline acceptance also exercises the real classic desktop canvas and taskbar.
- These checks do not measure native GPU performance. Use the workflow results for each exact revision to distinguish cross-exporting from running a native build. New art and shaders are procedural. No source video, reference desktop image, audio recording or third-party game asset is bundled.

## Remaining graphics work

Use the rainy and dry street views as comparison shots before applying new materials to other rooms. Keep every control usable through the ordinary map. Preserve the local profiles, command approvals and agent evidence.

1. **Benchmark the first scene.** Record OS, GPU, driver, resolution, scene, graphics mode, median and 95th percentile frame times, peak RAM/VRAM, cold start and hidden-window usage. Compare 1440p desktop and a low-power 2D device separately. The four street presets control resolution, lights, shadows, glow and MSAA. Seven automatic hardware tiers and a measured Raspberry Pi target remain open.
2. **Build the architectural kit.** Use modular Blender scenes, glTF, material maps, collision proxies, LODs, deterministic seeds and source and license records. Add facade variation, fine vehicle geometry, decals, realistic glazing and a layered sky. Check texture streaming and memory before adopting optional 2K or 4K packs.
3. **Expand the lighting tests.** Compare baked and dynamic bounce, reflection probes, volumetrics, water, occlusion, HDR and anti-aliasing on suitable hardware. Retain the compatibility renderer. The current wet road uses specular lighting. It does not reflect an entire mirrored 3D scene.
4. **Adapt the district materials.** Start with the Archive, Central Atrium and Poolrooms, then the hotel, transport, mall, data center, Fleet Command, Enterprise, Hypernet, Dreamworld, city and residential districts as their functional environments become available. Preserve each district’s actual data and tools. Keep pixel art and retro graphics selectable.
5. **Extend the workspace.** Add bounded, shared live cameras and retain keyboard access, display scaling, lower effects, minimization and approval interruption. Expand supported real windows before adding saved layouts, virtual desktops or extra CRT treatments. Distinguish fictional messages from system warnings.
6. **Finish presentation and parity.** Test opening, tutorial, closing and idle transitions, optional first/third-person views, photo controls and original spatial environmental audio. Keep media controls separate. Verify native input, offline recovery, installation and rollback for each edition before declaring parity or a stable release.
