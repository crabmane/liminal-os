# Native performance: measure before optimizing

Current scope: preserve the selected Modern/Cinematic city appearance, rain, lighting, draw distance, runtime permissions and existing data. No legacy feature additions or hidden quality downgrade. Performance goals (60 FPS at 1440p on the target desktop, 30 FPS on suitable lightweight hardware) are goals, not verified results.

## Fixed city lighting invalidation (2027-01-01)

Baseline source `d5e104d8cc7cea93231ca131598ea9c83006ac09`; diagnostic-only commit `08c275f68b86c8e7f30aa68cf3bab8c89e7d4ac3`, all six platform/reference checks passed. [Linux x64 CI log](https://github.com/crabmane/liminal-os/actions/runs/53183012681/job/164690824795) recorded the deterministic counts from the actual Modern and Cinematic block builders, 49 blocks centred on the real Approval Office, fixed seed, 23:00, 9 near/full blocks and 40 far blocks. The synthetic record is a test fixture, not real AI execution. The old global pulse key requests invalidation of every cached block when the terminal task counter changes or an approval arrives, despite far less actual geometry changing.

| Headless deterministic workload | Prior global policy | Actual changed block geometry |
| --- | ---: | ---: |
| Identical record | 0 | 0 |
| Cancelled to done terminal count only | 49 | 0 Modern / 0 Cinematic |
| Approval arrives | 49 | 1 Modern / 1 Cinematic |

Full static instance payload for this fixture: Modern 100,240 bytes; Cinematic 400,344 bytes. These are sizes of CPU-generated float lists, not measured GPU traffic, memory usage, FPS or power. The candidate retains blocks only if each building's exact effective light share is unchanged, with the fallback used by the builders; the same record supplies dynamic labels and people. It also addresses the prior coarse pulse key missing changes inside a rounding bucket. Candidate `99c644f81c1015cd354b85d9b82546968e4ca27d` passed all six native/reference checks in [run 53188061670](https://github.com/crabmane/liminal-os/actions/runs/53188061670). Both named city tests passed on all five native platforms. [Linux x64 log](https://github.com/crabmane/liminal-os/actions/runs/53188061670/job/164706821651) recorded the same full instance payload sizes, 0 discarded for identical and terminal-count-only records, one discarded for approval arrival and clearing. The approval rebuild produced 2,744 bytes of Modern and 10,136 bytes of Cinematic static instance data. Against the previous full rebuild these are 97.26% and 97.47% reductions in the fixture's generated instance payload, respectively; 48 of 49 block rebuilds were avoided (97.96%). Retained geometry, bounds and lamps matched full rebuilds; the small within-bucket telemetry and missing-reading tests passed. These are deterministic fixture work reductions, not measured GPU upload, frame-time or device power improvements.

Run the same named diagnostic on baseline and candidate:

```sh
cd editions/rust
cargo fetch --locked
cargo test --offline --locked -p liminal-os city_activity_rebuild_baseline_counts -- --nocapture
cargo test --offline --locked --workspace --all-targets --no-fail-fast
cargo build --offline --locked --release
```

The deterministic regression also compares retained lists, bounds and lamps against a full rebuild and covers approvals clearing, new/revisited blocks and a same-key fine-grained telemetry change. Full invalidation for world edits, look changes and seasons remains in place. No saved schema or dependencies changed. Rollback: revert this focused PR; no data migration.

## Remaining measurements

A read-only cloud VM (AMD EPYC 9V74, 9.7 GiB visible RAM) lacked Rust tooling and graphics hardware. On the preserved legacy source dc036cbf with Node 24.24.0, `npm run bench:city` was attempted but the Electron executable was absent (ENOENT). No legacy benchmark number or hardware native timing follows from this. CI provides deterministic tests and software-rendered smoke only. Before reporting hardware FPS, measure three paired alternating release-build runs on a named adapter/driver with same quality, resolution, VSync and power mode; warm up 15 seconds and record 60 seconds. Record p50/p95/p99 frame intervals and counts above 33.3/50 ms, startup, CPU/wakeups, RAM/VRAM, actual GPU timing if reported, and visual captures. Compare 20 transitions for retained resources. Keep inference off except explicit fixed local workload. Hardware/visual performance, startup, idle, energy and workload metrics remain unverified. Do not use a headless build as Raspberry Pi performance evidence.

## Interactive setup/streaming baseline (hypothesis C)

The previous city view gave independent 12 ms and 6 ms soft budgets to Cinematic preparation and block streaming, respectively, and always allowed at least one loaded block. A single program or surface or block operation can exceed the budget. This source finding does not establish how often both stages overlap or what the user experiences.

Opt-in `LIMINAL_CITY_TIMINGS=1` with an explicitly named **disposable** `LIMINAL_NATIVE_PROFILE` records one bounded summary of the first 240 interactive city frames or 45 seconds, whichever is reached first. It prints actual adapter/driver, requested and shown presets, viewport points, preparing/overlap/finished-fine frame counts, block counts, CPU stage microseconds and count of overlapping stages whose measured sum exceeds 16.667 ms. It does not force repaint, change budgets, resolution, quality, data or permissions, or sample the deliberately separate `--shot` path. It does not measure GPU completion, total frame latency, power or VRAM. Timings are not recorded unless explicitly enabled.

The Linux x64 CI diagnostic initializes a fresh profile using a separate 2D capture, sets only its saved Cinematic/night/rain/first-person and onboarding preferences, then runs the real interactive city under a virtual display for up to 90 seconds. The timeout is deliberate for this disposable process; one actual timing line is required. Hosted CPU/software graphics results are a starting point, not the target Radeon benchmark or a claim of frame rate. A stationary startup is not a walking-route benchmark. The first measured run below does not justify changing the shared scheduler yet.

### Measured software-rendered startup

The diagnostic-only head `a9ac3a7b732079beb0f29db422b99ac3ba0a95da` passed all six native/reference checks in [run 53209664586](https://github.com/crabmane/liminal-os/actions/runs/53209664586), including the counter test on all five native platforms. The [actual interactive Linux x64 log](https://github.com/crabmane/liminal-os/actions/runs/53209664586/job/164775353042) reported Vulkan llvmpipe (LLVM 20.1.2, 256 bits), CPU device, Mesa 25.2.8-0ubuntu0.24.04.5, Cinematic requested and shown, viewport 880 × 687 UI points:

| Actual first 240 city frames | Measurement |
| --- | ---: |
| Preparing frames | 33 |
| Frames with both preparation and block building | 2 |
| Overlapping stages totaling more than 16.667 ms | 2 |
| Fine-ready frames | 208 |
| Blocks built / remaining | 203 / 0 |
| Maximum preparation CPU stage | 230.936 ms |
| Maximum block-build CPU stage | 2.659 ms |
| Maximum combined overlapping CPU stage | 80.823 ms |
| Total preparation CPU stage | 2,445.681 ms |
| Total block-build CPU stage | 4.090 ms |

This is one stationary software-driver startup observation, not a before/after frame-rate benchmark. Only two frames had overlapping stages (0.83% of the sample), while independent preparation dominated the measured time. Combining the two soft budgets alone is unlikely to address the measured bottleneck; it could also delay initial geometry. No scheduling change is proposed on this evidence. Profile shader/module creation, individual pipeline creation and texture preparation separately before deciding whether a safe optimization is warranted. Retain the 6 ms and 12 ms budgets and all quality settings. Target GPU and reproducible moving-route captures remain necessary, as do actual RAM/VRAM, idle and energy measurements.

A second software startup on unchanged code, documented at `8e9b0918450d230f1582f2b0d09c17e1324962f3` ([run 53216420444, Linux x64 log](https://github.com/crabmane/liminal-os/actions/runs/53216420444/job/164796803669)), passed all six checks and yielded 240 frames, 37 preparing, 2 overlaps (both above 16.667 ms), 204 fine, 203 blocks and 0 waiting. Maximum preparation 416.692 ms, block-building 3.857 ms, overlap 114.584 ms; totals 3,694.073 ms and 5.714 ms respectively. Driver/load variance is substantial, so this is **not** an optimization comparison. It confirms preparation, rather than overlap, merits investigation.

The diagnostic now starts its 45-second window immediately before the first measured render stage, not when a view is constructed. A second bounded line, `CINE_PREP_TIMINGS`, separates initial shader modules and resources, main render pipelines, bakery pipelines and material layer/mip preparation. Counts and maximum/total CPU-side operation times include the existing error-scope handling; they do not measure background driver/GPU completion. They do not alter the setup budget, quality, shader code, validation scopes or render dispatch sequence. The screenshot path remains excluded. The stage breakdown is now verified on the diagnostic commit below.

### Measured preparation operations

Exact diagnostic head `36ed63461f2ba8c69b2d6d6409f1b936ab6d9fb8` passed all six native/reference checks ([run 53223071538](https://github.com/crabmane/liminal-os/actions/runs/53223071538)). The three timing regression tests passed on all five native platforms, including the delayed-start window check; native application tests were 197 passed, two ignored on Unix and 195 passed, two ignored on Windows, zero failures. Optimized builds completed. Actual [Linux x64 interactive log](https://github.com/crabmane/liminal-os/actions/runs/53223071538/job/164818146239), same llvmpipe Vulkan adapter and viewport, first 240 frames: 34 preparing, two overlaps (both above 16.667 ms), 207 fine-ready frames, 203 blocks, zero waiting. Maximum prep 345.654 ms and block building 2.870 ms; maximum overlap 84.863 ms. Total prep 2,769.416 ms, total block building 4.288 ms.

| CPU-side setup operation | Actual count | Total | Maximum |
| --- | ---: | ---: | ---: |
| Initial resources and shader modules | 1 | 38.093 ms | 38.093 ms |
| Main pipelines | 18 | 224.575 ms | 54.914 ms |
| Bakery pipelines | 20 | 199.451 ms | 22.299 ms |
| Material layers including mip preparation | 17 | 2,306.823 ms | 338.697 ms |

The 17 material preparation operations account for about 83.3% of the measured preparation CPU-side time on this software renderer. There is no demonstrated shader-compilation or geometry-scheduling bottleneck of comparable size in this run. Surface preparation performs height-map and slope resource creation, base/relief rendering, mip encoding and submission. The next investigation should distinguish allocation/encoding/submission and validate any scratch-resource reuse with identical material outputs and paired timings; no skipping mip levels, smaller textures, reduced precision or lower quality. Driver behavior and running time can differ on actual hardware. The reported CPU elapsed time includes submission, not proof that GPU work completed, and no GPU FPS, VRAM or energy improvement is claimed. No timing comparison between differently instrumented builds is a valid speedup result.

## Candidate: reuse the temporary material height target

The prior measured material step (17 operations) creates a new same-sized Rgba16Float height map each layer, clears it before drawing and samples it for relief within that layer's command buffer. The narrowly scoped candidate reuses one temporary height view across those sequential submissions on the same queue, drops it after the final layer, and retains the existing color/normal arrays, slope buffers, shader code, mip levels, precision, lighting, budgets and error scopes. Leaving the Cinematic renderer, a failed setup or destruction releases the scratch view; a later resumed setup may recreate it. The one-creation expectation applies to an uninterrupted preparation. Expected allocation churn is 17 to one height texture creation; this is **not** a claim of actual VRAM savings or faster frames.

A device-backed, explicitly invoked test uses the actual existing shader and material preparation path. Both variants use identical test-only copyable output textures at both existing production tile sizes (256 for software and 1024 for hardware), same adapter and pipeline sequence; the original policy drops scratch after each layer. Texture creation counts occur at actual creation, not a formula. The test waits for submitted work with a bound, excludes startup/pipeline setup and readback from the material interval, reads every active texel of every mip and layer in the two RGBA8 material arrays (excludes padding), requires byte equality across both variants and all trials, and measures one warm-up each, a leave/resume equality case, and three alternating paired runs. The elapsed interval includes CPU encoding and waiting for queue completion, not isolated GPU time or interactive FPS. The extra dev-only pollster is already locked by the UI toolkit; no new runtime dependency or user profile access. The existing graphical smoke remains intact.

The initial candidate passed all six checks at the software-renderer tile size. The repeat test below covers both production dimensions on the same software adapter. Retain this candidate only as an allocation-churn reduction, not as a demonstrated latency improvement; physical GPU measurements remain outstanding.

### First device-backed material results

Exact candidate `c9294d1529f0c9bcc99725de16be219eaec268ab` passed all six checks ([run 53242031607](https://github.com/crabmane/liminal-os/actions/runs/53242031607)); the explicit [Linux x64 Vulkan material test](https://github.com/crabmane/liminal-os/actions/runs/53242031607/job/164879341477) passed using llvmpipe (Mesa 25.2.8-0ubuntu0.24.04.5, LLVM 20.1.2). All original/candidate material bytes matched across warm-up, leave/resume and all three paired runs, 11,883,816 active bytes across 306 subresources, SHA256 `47419cd13d676810dc445c929b3bf7c56124981ef534413085f5b3c90dd5e31b`. The actual scratch texture creation count was 17 versus 1, a 94.1% reduction in creation operations for uninterrupted preparation.

| Pair | Order | Original wall time | Reused texture wall time |
| --- | --- | ---: | ---: |
| 1 | AB | 100.662 ms | 98.914 ms |
| 2 | BA | 99.552 ms | 103.872 ms |
| 3 | AB | 98.699 ms | 100.153 ms |

The median was 99.552 versus 100.153 ms; total over three pairs was 298.913 versus 302.939 ms (1.35% longer). These small mixed differences do **not** show a speedup. They also do not establish a reproducible slowdown. A repeat at both production tile dimensions, including exact 1024 material texels, is recorded below. Both test dimensions use the same software adapter; 1024 is the existing hardware-path material dimension, not a hardware performance measurement. The candidate does not change shader quality, material sizes or selection. No physical VRAM claim is made (texture creation count is not physical allocated memory). 

### Repeat: both production material dimensions

The explicit [Linux x64 Vulkan test](https://github.com/crabmane/liminal-os/actions/runs/53248287523/job/164899407592) passed on exact head `2b6f289b2b67d6f6bccb7d5ca7b6e90bd32e6f8c`, using the same llvmpipe CPU adapter (Mesa 25.2.8, LLVM 20.1.2). Every tested active byte matched across the warm-up, leave/resume and paired runs. The 256 tile produced the same 11,883,816-byte SHA256 as the first run. The 1024 tile matched 190,141,736 active bytes, SHA256 `169919c4d401e52eff528a192c8ff3f21b5f96c377723f704f40300afd8c693c`. Both dimensions recorded 17 versus 1 actual scratch creations on every uninterrupted pair.

| Tile | Pair / order | Original wall time | Reused texture wall time |
| --- | --- | ---: | ---: |
| 256 | 1 / AB | 75.072 ms | 73.254 ms |
| 256 | 2 / BA | 73.645 ms | 77.714 ms |
| 256 | 3 / AB | 74.209 ms | 74.703 ms |
| 1024 | 1 / AB | 757.807 ms | 758.470 ms |
| 1024 | 2 / BA | 761.739 ms | 754.868 ms |
| 1024 | 3 / AB | 755.937 ms | 783.143 ms |

The 256 median was 74.209 versus 74.703 ms (+0.67%); the 1024 median was 757.807 versus 758.470 ms (+0.09%). Aggregate wall times were 222.926 versus 225.671 ms (+1.23%) and 2,275.483 versus 2,296.481 ms (+0.92%), respectively. Mixed trial differences and tiny median changes do not establish improved latency or a reproducible material slowdown; no statistical equivalence is claimed. The verified benefit is **94.1% fewer temporary height texture creation operations**, with identical tested color and normal material bytes. This is an allocation-churn optimization only. No FPS, energy, physical VRAM, or hardware startup improvement is established. The larger dimension is tested for quality parity, not target-adapter performance. Keep existing texture resolution, mip levels, shader precision, queue order, budgets and lighting. Rollback is a revert of the focused change (no data migration). Measure on physical GPUs before any stronger performance claim.
