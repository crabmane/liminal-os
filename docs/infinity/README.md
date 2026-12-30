# Project Infinity

The owner's directive of 2026-12-29: extend LIMINAL OS in 21 areas and eight phases, without rebuilding it. This folder is where that work is planned, counted and resumed.

| File | What it is |
| --- | --- |
| [ROADMAP.md](ROADMAP.md) | What is built next, in which order, and how each piece is judged. |
| [PROGRESS.md](PROGRESS.md) | Every feature with its state, its share done and what remains. Made by a script. |
| [MANIFEST.json](MANIFEST.json) | The same, for programs: acceptance criteria with weights and proofs, files, needs, pull requests, commits. |
| [BACKUPS.md](BACKUPS.md) | What a backup holds, how to bring something back, and the file format. |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Each outside program or service that was looked at: use it, use it later, or do not, and why. |

## To carry on

1. Read [AGENTS.md](../../AGENTS.md), then the roadmap's "Where it stands".
2. List the open pull requests. Other sessions own the [Enterprise District](../enterprise/ENTERPRISE_DISTRICT.md) (most of `src/harness`), the [Infinite City](../city/IMPLEMENTATION_ROADMAP.md) and the private room. Extend their work; do not build it twice.
3. After a milestone, edit the features it changed in `MANIFEST.json`, then run `node scripts/infinity-manifest.js`. It refuses a claim without a proof.

## How progress is counted

- Each feature has two to four acceptance criteria with a weight from 1 to 5. Its percentage is the weight of the criteria that are met.
- A criterion is met only when it names a proof: a test file, a step that drives the real window, a check of the packaged app, or a dated note about a person's own machine. `test/infinity-manifest.test.js` fails when a proof is missing or a page is out of date.
- The overall number weighs each feature by its value to a person. It never counts pull requests, commits or lines.
- `implemented` means every criterion is met. It does not mean the feature was tried on every machine: the column "Proved in" says how far the proof goes.
- The areas under "Experimental integrations" are optional: the directive asks to evaluate them, and to build only what is worth having.

## Words

**source tests** ran the code without a window. **real window** drove the Electron window on a hosted or container machine. **packaged app** did the same to the built folder. **a person's device** was seen on real hardware by a person. A build that succeeded, or a file that was exported, is none of these and is never counted as one.
