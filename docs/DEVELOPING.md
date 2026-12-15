# Developing LIMINAL OS

## Requirements

- Node.js 24 (see `.nvmrc`; `package.json` says `>=24`). The app uses Node's built-in `node:sqlite`.
- Git. On Linux, `xvfb-run` for the window test.

## Set up

```sh
npm ci
# Only if node_modules/electron/dist is missing (install scripts turned off):
node node_modules/electron/install.js
```

## Run and check

| Command | What it does |
|---|---|
| `npm start` | Opens the app |
| `npm test` | All `node:test` suites |
| `npm run rehearse` | Headless check of the offline core |
| `npm run check` | `npm test` then `npm run rehearse` (run after every change) |
| `xvfb-run -a npm run accept:ui` | Drives the real window with Playwright (Linux) |
| `npm run accept:native` | Windows only: the real Save As dialog |
| `npm run harness -- help` | The Dream Colony harness without graphics (from M2) |
| `npm run package:win` / `npm run package:linux` | Portable folders with checksums |
| `node scripts/make-icon.js` | Redraws the window icon `src/desktop/icon.png` (`--check` compares) |

## Where things live

- `src/core`: offline core (worlds, receipts, crew, colony, workflows, providers for crew chat).
- `src/harness`: the Dream Colony AI harness (no Electron imports).
- `src/desktop`: Electron main process and preload (the only privileged code).
- `src/ui`: the renderer (sandboxed, no network).
- `docs/DREAM_COLONY.md`: milestone tracker and where to resume.
- `docs/dream-colony/`: the specification, architecture decisions and threat model.

## Rules

Read `AGENTS.md`. In short: the renderer stays unprivileged, nothing claims AI work that did not happen, and nothing is published or deployed without the owner's say-so.
