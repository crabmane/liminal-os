# Native performance: measure before optimizing

Current scope: preserve the selected Modern/Cinematic city appearance, rain, lighting, draw distance, runtime permissions and existing data. No legacy feature additions or hidden quality downgrade. Performance goals (60 FPS at 1440p on the target desktop, 30 FPS on suitable lightweight hardware) are goals, not verified results.

## Fixed city lighting invalidation (2027-01-01)

Baseline source `d5e104d8cc7cea93231ca131598ea9c83006ac09`; diagnostic-only commit `08c275f68b86c8e7f30aa68cf3bab8c89e7d4ac3`, all six platform/reference checks passed. [Linux x64 CI log](https://github.com/crabmane/liminal-os/actions/runs/53183012681/job/164690824795) recorded the deterministic counts from the actual Modern and Cinematic block builders, 49 blocks centred on the real Approval Office, fixed seed, 23:00, 9 near/full blocks and 40 far blocks. The synthetic record is a test fixture, not real AI execution. The old global pulse key requests invalidation of every cached block when the terminal task counter changes or an approval arrives, despite far less actual geometry changing.

| Headless deterministic workload | Prior global policy | Actual changed block geometry |
| --- | ---: | ---: |
| Identical record | 0 | 0 |
| Cancelled to done terminal count only | 49 | 0 Modern / 0 Cinematic |
| Approval arrives | 49 | 1 Modern / 1 Cinematic |

Full static instance payload for this fixture: Modern 100,240 bytes; Cinematic 400,344 bytes. These are sizes of CPU-generated float lists, not measured GPU traffic, memory usage, FPS or power. The candidate retains blocks only if each building's exact effective light share is unchanged, with the fallback used by the builders; the same record supplies dynamic labels and people. It also addresses the prior coarse pulse key missing changes inside a rounding bucket. Candidate test results are pending; no speedup is credited before those results.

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
