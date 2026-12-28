# The Infinite City: performance

What the city does to stay fast, what was measured, on which machine, and what was not measured.
Every number here came from `scripts/bench-city.js` on the machine named beside it. Nothing on
this page is a promise about another machine.

## What the renderer does

- **Four meshes, drawn in batches.** Every solid in the city is one of four unit meshes (box,
  wedge, cylinder, cone) with fourteen numbers per instance. A whole view is one instanced draw
  per mesh and layer, plus one per imported model: at most a few dozen draw calls.
- **Two levels of detail.** The block under the camera and its eight neighbours are built in full.
  Blocks further out keep their buildings, roofs, signs and streetlights and drop street
  furniture, door frames and roof clutter.
- **Only what is near is loaded.** Each preset has a view distance in blocks (1, 2, 3 or 4). Blocks
  are generated as the camera crosses into a new one, kept in a cache of 160, and uploaded to the
  graphics card only then, not every frame. Fog closes the view at that distance.
- **Faces turned away are not drawn.** Every solid is closed and wound outwards.
- **The picture is drawn small.** Ultra-lightweight draws 180 lines, Retro PS1 240, Enhanced PS2
  448, Modern the window's own size (up to 1.5 device pixels per pixel). Since M11 the picture is
  drawn straight into a canvas of that size and the page scales it up. Before, a second pass
  scaled it up at the window's size, which cost most of a frame wherever the processor does the
  drawing (see the two tables below).
- **Three things move every frame:** people, traffic and rain or snow. Each is a small batch of its
  own. The lightest preset draws the agents and leaves out passers-by, traffic and weather.
- **A 2D map** needs no WebGL at all and can be chosen on any device. `ACCEPT_CITY_2D=1 npm run
  accept:city` rehearses it in the real window with 3D switched off.
- **A session set to low effects** in Comfort and display starts in the lightest 3D preset.
- **A slow device is told once.** Under 20 frames a second for five seconds in a row, the city says
  where the lighter presets are. It switches nothing for you.

There is no test of each block against the camera's view (frustum culling). The measurements
below are why: the busiest preset draws under 3,000 solids, and what limits a frame is the number
of pixels, not the number of solids.

## Targets

The brief asks for 60 frames a second on a desktop with a graphics card and 30 on a low-power
device. These are targets. **Neither has been measured on such a machine**: this work was done in
a cloud container without a graphics card. `npm run bench:city` is how to measure them.

## Measured

28 December 2026. Linux x64 cloud container, Intel Xeon at 2.30 GHz, 4 cores, 16 GB, **no graphics
card**: Chromium's software renderer (SwiftShader through ANGLE). App 0.49.10 from source,
Electron 45.6.1, window 1180 by 793, a clear summer noon, 6 seconds per measurement, standing on
the Central plaza and then walking north. The screen refreshes 60 times a second, so no figure can
be above 60 and frame times fall on multiples of 16.7 ms.

| Preset | Picture | Solids | Standing: frames a second | median | 95 of 100 under | Walking: frames a second | median | worst frame |
|---|---|---|---|---|---|---|---|---|
| Ultra-lightweight | 301×180 | 229 | 60 | 16.7 ms | 16.8 ms | 60 | 16.7 ms | 16.8 ms |
| Retro PS1 | 402×240 | 1,240 | 60 | 16.7 ms | 16.7 ms | 60 | 16.7 ms | 16.8 ms |
| Enhanced PS2 | 750×448 | 1,891 | 41.6 | 16.7 ms | 33.4 ms | 35.2 | 33.3 ms | 50.1 ms |
| Modern atmospheric | 1180×705 | 2,865 | 18.5 | 50 ms | 66.7 ms | 16 | 66.6 ms | 83.4 ms |
| 2D map | no WebGL | | 60 | 16.7 ms | 16.7 ms | 60 | 16.7 ms | 16.8 ms |

Also in that run: the city opened 309 ms after the press on "City"; the page held 10 MB of script
memory in every preset; the whole app (four processes, with the software renderer) held 767 MB.
The full report is [reports/bench-2026-12-28-linux-x64-software.json](reports/bench-2026-12-28-linux-x64-software.json).

The same machine before the picture was drawn straight into a small canvas (app 0.49.9, 4 seconds
per measurement, [report](reports/bench-2026-12-28-linux-x64-software-before.json)):

| Preset | Standing: frames a second | 95 of 100 under |
|---|---|---|
| Ultra-lightweight | 51 | 33.4 ms |
| Retro PS1 | 46.6 | 33.4 ms |
| Enhanced PS2 | 32.5 | 33.4 ms |
| Modern atmospheric | 19.6 | 66.6 ms |

What these say, and no more: where the processor draws the picture, the two lightest presets and
the 2D map hold the screen's 60 frames a second, Enhanced PS2 holds 35 to 42, and Modern is too
heavy (it is the one preset that draws at the window's full size, so the change did not help it).
A machine with a graphics card draws pixels far faster than this one; how fast is not known until
somebody runs the benchmark there.

## Measure your own machine

```
npm run bench:city                     # Windows, macOS
xvfb-run -a npm run bench:city         # Linux without a display
npm run bench:city -- --gpu --seconds 10 --out my-machine.json
npm run bench:city -- --package <folder of a packaged build>
```

`--gpu` leaves out the switch that lets Chromium fall back to its software renderer, so the run
uses the graphics card or fails to get WebGL2 at all. The report names the processor, the memory
and the renderer string, and says "SOFTWARE RENDERING" when that is what was measured. It fails on
no number. A report worth keeping goes in `docs/city/reports/`.

## Not measured

- Any machine with a graphics card, Windows, macOS, and a Raspberry Pi 5.
- The Godot 3D edition's frame rate (it runs without a window in this container).
- Load on a city with hundreds of the owner's own buildings and models; the run above is the
  generated city with no edits.
- Battery use, and the time to load a world with many imported models.
