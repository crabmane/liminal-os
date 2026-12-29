# The Infinite City: performance

What the city does to stay fast, what was measured, on which machine, and what was not measured.
Every number here came from `scripts/bench-city.js` on the machine named beside it. Nothing on
this page is a promise about another machine.

## What the renderer does

- **Four meshes, drawn in batches.** Every solid in the city is one of four unit meshes (box,
  wedge, cylinder, cone) with fourteen numbers per instance. What moves is one instanced draw per
  mesh and layer, an imported model is one, and the loaded city is one per mesh for each stretch
  of blocks in view that lie next to each other in the buffer: a few dozen draw calls in all.
- **Blocks out of view are not drawn (since M19).** Each loaded block has a box measured from its
  own solids. A frame leaves a block out only when all eight corners of that box are beyond one
  and the same edge of the camera's view, so a block with anything on the screen is always drawn
  and the picture is the same as before. The blocks stay loaded and uploaded; nothing is rebuilt
  when the camera turns. A block hidden behind a building is still drawn: there is no occlusion
  test. `src/ui/city/cull.mjs`, held by `test/city-cull.test.mjs`; `npm run accept:city` draws one
  place both ways in the real window from all five cameras and finds no dot of the picture different.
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
  Since M21 there are about three passers-by to a block instead of one, and they are worked out
  each frame: a tenth of a millisecond for the 25 or so around the plaza (Node 24, this container).
- **A 2D map** needs no WebGL at all and can be chosen on any device. `ACCEPT_CITY_2D=1 npm run
  accept:city` rehearses it in the real window with 3D switched off.
- **A session set to low effects** in Comfort and display starts in the lightest 3D preset.
- **A slow device is told once.** Under 20 frames a second for five seconds in a row, the city says
  where the lighter presets are. It switches nothing you chose for you; *Automatic* is the one
  choice that may go to a lighter look by itself.
- **Cinematic (since M20) is a different size of work, and fits itself to the machine.** It has 23
  shapes in place of four, loads blocks five deep, and draws each frame in 17 to 23 passes
  (shadows, surfaces, light, reflections, haze, film). It draws at the window's own size up to
  1,440 lines and two device pixels per pixel, times 0.5, 0.7, 0.85 or 1 by its level of detail, and
  goes down a level when frames take longer than a fortieth of a second for about a second (or, on
  a screen that shows fewer frames than that, when it misses the screen's own beat). Its
  programs and surfaces are made a little each frame while the lighter look is on the screen, and
  what it draws into is given back to the graphics card when another look is chosen. *Automatic*
  does not try it on a software renderer or on the small graphics chips of boards and phones, and
  leaves it when even its lowest level stays under 22 frames a second for four seconds.


## Targets

The brief asks for 60 frames a second on a desktop with a graphics card and 30 on a low-power
device. These are targets. **Neither has been measured on such a machine**: this work was done in
a cloud container without a graphics card. `npm run bench:city` is how to measure them.

## Measured

### The Cinematic look through Metal, hosted

29 December 2026, GitHub's macos-15 runner (Apple silicon, "Apple Paravirtual device", so a virtual
graphics chip and not a Mac as sold): the look was ready 1.2 seconds after it was chosen and ran at
50 to 52 frames a second at its lowest level of detail, by day, by night and from above, with
nothing said by the driver. The pictures are kept with the run (`look (metal)`).

### With folk who react (M21)

29 December 2026, Linux x64 cloud container, Chromium's software WebGL (no graphics card), App
0.50.0 from source with M21, Enhanced PS2, a clear noon on the plaza, 6 seconds per measurement, a
fresh start of the app for each. "Off" is the switch in City controls.

| Street life | Reactions | Frames a second | 95 of 100 frames within | People drawn |
|---|---|---|---|---|
| Usual | on | 44.1 and 41.1 | 27.8 and 30.0 ms | 25 |
| Usual | off | 46.9 and 41.5 | 26.2 and 30.9 ms | the walkers of before |
| Busy | on | 41.1 | 29.8 ms | 72 |
| Busy | off | 40.7 | 31.4 ms | the walkers of before |

So they cost this machine, whose processor also does the drawing, up to 6 frames in a hundred, about
as much as two runs of the same thing differ. (An earlier run of the same day, before the review's
fixes and with other work on the machine, gave 5 to 11.) Not measured: a graphics card, and a
Raspberry Pi, where the owner read 60 frames a second before M21.

### With the Cinematic look (M20)

29 December 2026, 04:20 UTC. The same container as below, **no graphics card**: every dot of
every pass is worked out by four processor cores, which is the opposite of the machine this look
is for. App 0.49.12 from source with M20, a clear summer noon, 6 seconds per measurement.

| Preset | Picture | Blocks drawn, of loaded | Solids drawn, of loaded | Standing: frames a second | 95 of 100 under | Walking: frames a second | worst frame |
|---|---|---|---|---|---|---|---|
| Ultra-lightweight | 301×180 | 6 of 9 | 214 of 292 | 59.8 | 16.8 ms | 60 | 16.8 ms |
| Retro PS1 | 402×240 | 13 of 25 | 850 of 1,311 | 57.8 | 16.8 ms | 60 | 16.8 ms |
| Enhanced PS2 | 750×448 | 22 of 49 | 1,120 of 1,976 | 42.2 | 33.4 ms | 39.1 | 50 ms |
| Modern atmospheric | 1180×705 | 33 of 81 | 1,379 of 2,968 | 20.9 | 66.7 ms | 21.5 | 66.8 ms |
| Cinematic, lowest detail | 590×353 | 48 of 121 | 3,854 of 8,958 | 3.5 | 366.6 ms | 2.9 | 433.4 ms |
| 2D map | no WebGL | | | 60 | 16.7 ms | 60 | 16.8 ms |

Cinematic was made in 5.5 seconds and went to its lowest detail, as it should here. (On a hosted
Windows machine without a card, where Direct3D's own compiler reads the shaders, it was first made in
95 to 128 seconds. All but two of them went into one program that held every surface; since each
surface is a small program of its own, it is made there in 4 seconds, 29 December 2026.) The four other
looks are drawn by the same code as before M20; they are slower in this run than in the one below
because the shared machine was (nothing they do changed). The report is
[reports/bench-2026-12-29-linux-x64-software-m20.json](reports/bench-2026-12-29-linux-x64-software-m20.json).

What this says: Cinematic is not for a machine without a graphics card, which is why *Automatic*
does not choose it there. **What it does not say is how it runs on one.** Counted from the code's
own draw calls at the Central plaza, a frame at full detail sends 0.6 to 1.15 million triangles,
shadows included, in some 95 to 160 draws besides the passes over the whole picture (the
`triangles` the renderer reports count the main pass alone). We expect the passes over every dot of
the picture to decide the speed, and only the benchmark on such a machine can tell.

### Before it (M19)

29 December 2026. Linux x64 cloud container, Intel Xeon at 2.30 GHz, 4 cores, 16 GB, **no graphics
card**: Chromium's software renderer (SwiftShader through ANGLE). App 0.49.12 from source with
M19, Electron 45.6.1, window 1180 by 793, a clear summer noon, 6 seconds per measurement, standing
on the Central plaza and then walking north. The screen refreshes 60 times a second, so no figure
can be above 60 and frame times fall on multiples of 16.7 ms.

| Preset | Picture | Blocks drawn, of loaded around the camera | Solids drawn, of loaded | Standing: frames a second | 95 of 100 under | Walking: frames a second | worst frame |
|---|---|---|---|---|---|---|---|
| Ultra-lightweight | 301×180 | 6 of 9 | 214 of 292 | 60 | 16.7 ms | 60 | 16.8 ms |
| Retro PS1 | 402×240 | 13 of 25 | 857 of 1,311 | 60 | 16.7 ms | 60 | 16.8 ms |
| Enhanced PS2 | 750×448 | 22 of 49 | 1,113 of 1,983 | 55.5 | 33.3 ms | 49.2 | 33.5 ms |
| Modern atmospheric | 1180×705 | 33 of 81 | 1,379 of 2,954 | 27.6 | 50.1 ms | 24.5 | 50.1 ms |
| 2D map | no WebGL | | | 60 | 16.7 ms | 60 | 16.8 ms |

Also in that run: the city opened 229 ms after the press on "City"; the page held 10 MB of script
memory in every preset; the whole app (four processes, with the software renderer) held 707 MB.
The full report is [reports/bench-2026-12-29-linux-x64-software.json](reports/bench-2026-12-29-linux-x64-software.json).

**What leaving blocks out bought.** The benchmark measures every 3D preset twice over the same
ground in one run: as it ships, and with every loaded block drawn. It was run twice
([second report](reports/bench-2026-12-29-linux-x64-software-second.json)). Frames a second:

| Preset | Run | Standing: as it ships | every block drawn | Walking: as it ships | every block drawn |
|---|---|---|---|---|---|
| Enhanced PS2 | first | 55.5 | 51.4 | 49.2 | 47.4 |
| Enhanced PS2 | second | 58.5 | 54.0 | 52.9 | 48.4 |
| Modern atmospheric | first | 27.6 | 26.6 | 24.5 | 22.8 |
| Modern atmospheric | second | 27.5 | 25.4 | 23.6 | 22.6 |

Ultra-lightweight and Retro PS1 held the screen's 60 both ways in both runs.

What these say, and no more. From where the city opens, the camera sees 22 of the 49 loaded blocks
in Enhanced PS2 and 33 of 81 in Modern, so 27 to 53 percent of the loaded solids are not sent to be
drawn, depending on the preset. On this machine that was worth 2 to 5 frames a second in Enhanced
PS2 and 1 to 2 in Modern (4 to 9 percent), in the same direction in all eight pairs. It is a small
gain because the processor here spends a frame on pixels far more than on solids, and the pixels
on the screen are the same either way. Modern is still too heavy for a machine without a graphics
card. What it is worth on a graphics card is not known.

Only the two columns of one run can be compared. This container is a shared machine, and the whole
of this run was faster than the run of the day before below, with every block drawn as well
(Enhanced PS2 standing: 51 to 54 against 41.6), which no change to the city explains.

To see it yourself in the window's console: `document.getElementById('city-layer').dataset.cull =
'off'` draws every loaded block until the attribute is removed. Nothing saves it. The layer's
`data-blocks` (in view, of loaded) and `data-solids` say what the last frame drew.

### The day before, without it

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

What those two tables said then, and no more: where the processor draws the picture, the two
lightest presets and the 2D map hold the screen's 60 frames a second, Enhanced PS2 held 35 to 42,
and Modern is too heavy (it is the one preset that draws at the window's full size, so the change
did not help it). Under 3,000 solids were drawn in the busiest preset, and what limited a frame
was the number of pixels, not the number of solids.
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
and the renderer string, and says "SOFTWARE RENDERING" when that is what was measured. It measures
each 3D preset as it ships and again with every loaded block drawn, and prints both. It fails on
no number. A report worth keeping goes in `docs/city/reports/`.

## Not measured

- Any PC or Mac with a graphics card. For Cinematic this is the measurement that matters, and it is
  missing. (A hosted job, `.github/workflows/city-look.yml`, draws Cinematic through Direct3D and
  Metal with `scripts/check-look.js`; it shows that the look compiles there and what comes out. Its
  frame rates are those of a virtual chip or of the processor, not of a card.)
- A Raspberry Pi, by a script. The owner ran the city on one on 28 December 2026 and read 60 frames a
  second off its counter. The look was not noted; the one a Pi gets by default is Enhanced PS2.
- The Godot 3D edition's frame rate (it runs without a window in this container).
- Load on a city with hundreds of the owner's own buildings and models; the run above is the
  generated city with no edits.
- Battery use, and the time to load a world with many imported models.
