# Third-party licences

Made by `node scripts/release-check.js licenses --write` from `package-lock.json`; `npm test` fails if this file falls behind it.

## What ships in a release package

| Part | Licence | Notice in the package |
|---|---|---|
| LIMINAL OS (this repository, including its pixel art, icon, sounds made at run time and catalog plugins) | MIT | `resources/app/LICENSE` |
| Electron 45.6.1 | MIT | `LICENSE` |
| Chromium, Node.js and the third-party code built into them, as distributed with Electron | Various (BSD-3-Clause, MIT, Apache-2.0 and others) | `LICENSES.chromium.html` |

No npm package is copied into a release package: every package in the lockfile is a development tool. The app uses system fonts and draws its own art, so no font, image or sound from anyone else ships.

## Development tools (not shipped)

| Package | Version | Licence |
|---|---|---|
| @electron-internal/extract-zip | 1.0.11 | MIT |
| @electron/get | 5.1.0 | MIT |
| @types/node | 24.19.5 | MIT |
| boolbase | 2.0.0 | ISC |
| css-select | 7.0.0 | BSD-2-Clause |
| css-what | 8.1.0 | BSD-2-Clause |
| cssomnom | 0.1.12 | Apache-2.0 |
| debug | 4.4.3 | MIT |
| dom-serializer | 3.2.0 | MIT |
| domelementtype | 3.0.0 | BSD-2-Clause |
| domhandler | 6.0.1 | BSD-2-Clause |
| domutils | 4.1.2 | BSD-2-Clause |
| electron | 45.6.1 | MIT |
| entities | 9.0.0 | BSD-2-Clause |
| env-paths | 3.0.0 | MIT |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 |
| html-escaper | 3.0.3 | MIT |
| htmlparser2 | 10.1.0 | MIT |
| htmlparser2 > dom-serializer | 2.0.0 | MIT |
| htmlparser2 > dom-serializer > entities | 4.5.0 | BSD-2-Clause |
| htmlparser2 > domelementtype | 2.3.0 | BSD-2-Clause |
| htmlparser2 > domhandler | 5.0.3 | BSD-2-Clause |
| htmlparser2 > domutils | 3.2.2 | BSD-2-Clause |
| htmlparser2 > entities | 7.0.1 | BSD-2-Clause |
| linkedom | 0.18.15 | ISC |
| ms | 2.1.3 | MIT |
| nth-check | 3.0.1 | BSD-2-Clause |
| playwright-core | 1.63.0 | Apache-2.0 |
| progress | 2.0.3 | MIT |
| semver | 7.8.6 | ISC |
| sumchecker | 3.0.1 | Apache-2.0 |
| uhyphen | 0.2.0 | ISC |
| undici | 7.30.5 | MIT |
| undici-types | 7.24.6 | MIT |
