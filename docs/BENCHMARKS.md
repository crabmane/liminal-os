# Benchmarks

`npm run bench` (or `node scripts/bench.js [--quick] [--json]`) measures the parts of the Dream Colony's AI harness that do not depend on a model. The agents in it are scripted test fixtures, not AI, so every number is the harness's own overhead. A real model turn adds its own time on top: a Claude Code turn took about 20 to 28 seconds on the owner's PC (a fresh `claude` process each turn), so the harness's share of a real task is small.

Each run prints the machine it ran on. Numbers from one machine say nothing certain about another.

## Linux x64 container, 2026-12-15 (v0.41.0)

Intel Xeon @ 2.30 GHz, 4 cores, 15.7 GB, Node 24.24.0, full run (`node scripts/bench.js`).

| What | Result |
|---|---|
| Open a world with 100 finished tasks (452 KB), including the damage check | 0.82 ms |
| Open a world with 10,000 finished tasks (17.5 MB), including the damage check | 10.9 ms |
| Task loop: 200 scripted tasks, 2 tool calls each (list_files, read_file), 3,202 events | 1.19 s, about 168 tasks a second |
| Event log append | 16,300 a second one by one; 618,000 a second in one transaction |
| Event log, read a page of 200 | 0.24 ms |
| Memory recall over 1,000 memories (median, p95) | 0.91 ms, 0.98 ms |
| Memory recall over 10,000 memories (median, p95) | 7.9 ms, 8.3 ms |
| Workflow tick with 50 scheduled workflows, none due | 0.02 ms |
| Plugin call (text-tally, a fresh isolated process each call; median, p95) | 37.8 ms, 41.2 ms |
| Resident memory of the benchmark process at the end | 133 MB |

What this says: the harness is not the slow part of a task. A plugin call costs most, because each call starts a fresh locked-down Node process; that is the price of the isolation in T14 and is paid once per approved call. Recall grows roughly linearly with the number of memories (FTS5 match plus ranking), still under 10 ms at 10,000.

## Not measured

- **A Raspberry Pi 5.** No Pi was available. The Pi will be slower; run `npm run bench -- --quick` there before relying on these numbers.
- **The owner's Windows PC** (Ryzen 7 9800X3D). Run `npm run bench` in the scratch checkout to add a row.
- **A real model.** Model latency belongs to the provider (Ollama on the machine, Claude Code, or an OpenAI-compatible endpoint) and is not the harness's to measure.
- **The window.** Frame times for the colony map come from `npm run accept:ui` (it prints step-to-frame and frame-time figures); see [BUILD_STATUS.md](BUILD_STATUS.md) for the PC runs.

## Recovery drill

`npm run drill` (or `node scripts/recovery-drill.js --seed N --kills K --tasks T`) runs a colony in a child process, kills it with SIGKILL at seeded random moments while tasks write files, and restarts it each time. After every run it checks the database with `PRAGMA integrity_check`; at the end it checks that every task finished, no approval was left open, and no write ran twice (a write cut off mid-call is marked interrupted and never repeated by itself). Results on the same container: seeds 1, 2 and 3 with 150 tasks each passed, with 12, 13 and 17 kills, 11, 13 and 15 of them with work in flight, and 2, 4 and 2 interrupted writes not repeated. `test/harness-recovery.test.js` runs a smaller drill (seed 7, 90 tasks) on every `npm test`.


## Godot POOLNET idle sample

From the repository root on Linux with Godot 4.8 on PATH, run:

```sh
python3 editions/godot/tests/poolnet_idle_sample.py godot
```

The three disposable profiles represent the mall, the Quiet Writing Room with no focus session, and the World Directory after leaving a running session. Sampling is headless at 60 FPS. CPU is user plus system CPU time divided by elapsed time (100% is one core). RSS includes shared resident pages; the reported peak is the largest 200 ms sample, not a continuous maximum. This is not a graphics, acoustic, battery or physical Raspberry Pi benchmark. Compare only like environments and rerun before drawing conclusions. See the [multiverse status](multiverse/DEVELOPMENT_STATUS.md#poolnet-headless-idle-resource-baseline) for baseline values.

## Godot POOLNET while it is drawn

From the repository root on Linux, with Godot 4.8 and Xvfb installed (about a minute and a half):

```sh
python3 editions/godot/tests/poolnet_load_sample.py godot
```

It prints frames a second, processor time (the application and the software drawing threads apart) and resident memory for the mall, the World Directory and each POOLNET state, as the middle of three runs with the lowest and highest. Drawing is done in software, so the drawing column says nothing about a computer with a graphics card. Values and limits are in the [multiverse status](multiverse/DEVELOPMENT_STATUS.md#poolnet-measured-while-it-is-drawn-and-a-room-at-rest-that-rests).
