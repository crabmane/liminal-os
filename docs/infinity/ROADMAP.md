# Project Infinity: roadmap

Made on 2026-12-29 from an audit of main at `a901ecf`: 310 features of the directive, each settled by opening its source file. The numbers are in [PROGRESS.md](PROGRESS.md).

## Where it stands

| Phase | State |
| --- | --- |
| 1. Audit, consolidation and critical fixes | Done, pull request 276 |
| 2. Security, reliability, backups and performance | In review |
| 3. One box for everything, local AI, and a memory that understands | Built, being checked |
| 4 to 8 | Planned below |

## What the audit found

**Strong already:** agents with bound approvals, budgets, memory with sources and versions, workflows with schedules and retries, the seeded city, day and weather light, plugins without host access, five hosted systems.

**Weak or absent:** acting from one command box, backups that hold project files, seeing and repairing the app's own health, home lab connections, reading the web, creative tools, private sync between devices.

**Defects.** Each was confirmed in the source. Phase 1 fixes all but the last three:

| Defect | Where |
| --- | --- |
| The Station Finder knew 21 of 37 panels, so Treasury, Planning, Approvals and others could not be found | `src/ui/station-finder.mjs` |
| A world that cannot be opened left a running process with no window and no message | `src/desktop/main.js` |
| The advice for a damaged database never reached the window | `src/desktop/main.js` |
| The worker link tried a busy port once and stayed closed | `src/harness/workers.js` |
| "Contains PASS" also matched "did not pass", so a failed test opened the approval gate | `src/harness/automation.js` |
| "Merge exact duplicates" could delete a whole library document | `src/harness/memory.js` |
| Local models got no context size, so long tasks could be cut without a word | `src/harness/providers.js` |
| An approved write replaced a file that had changed since the owner was asked | `src/harness/tools.js` |
| Workflow templates from plugins could not be picked | `src/ui/automation-panel.mjs` |
| The city's GPU room and inference facility showed processor load | `src/core/city/live.mjs` |
| The approval text hid the rest of a long file | fixed in pull request 273, not this one |
| "Delete for good" leaves the title in the event log and bytes in the file | open, phase 3 |
| A world larger than 64 MB can never be backed up | fixed in phase 2 |
| Opening the Workflow Graph or the Stockroom saved a recipe again and again, and their buttons did nothing (found in phase 2) | `src/ui/graph-panel.mjs`, `src/ui/workflow-panel.mjs`, fixed in phase 2 |

**Two of one thing.** These stay, because each holds people's data, but nothing new is added to the older one: three workflow engines (the Automation Plant is the one that grows), two worker links (Relay Tower), two schedulers (automation), two agent lists (harness agents), two colour theme systems, and three stores for furniture.

## Order of work

Priority is value to a person, then safety, then effort. A phase is one pull request, or two when it grows past what can be reviewed. Each milestone is one verified commit.

### Phase 2. Safe, whole and honest about itself

| Milestone | Done when |
| --- | --- |
| **Health.** One page that checks the databases, the runner, the worker link, schedules, free disk space and the last backup, and says what is wrong in plain words | Each check fails in a test when its part is broken; a check that did not run says "not checked" |
| **Safe start.** Start without plugins, schedules, agents and links; offered after two starts that did not finish; a window that crashed comes back once | The real window starts in safe mode and dispatches nothing |
| **Diagnostic report.** A file the owner saves, with versions, health and errors | A planted key, name and path do not appear in it |
| **Backups that hold the work.** Project files, a passphrase if wanted, a schedule with rotation, and no 64 MB wall | A restored world has the same files byte for byte; a wrong passphrase or one changed byte is refused |
| **Time Machine.** Every backup on one page: check it, look inside, bring back a whole world or one part | Restoring one project leaves the rest of the world as it was |
| **Security Center.** What each agent, plugin and part may do; every connection that left the computer; secrets found in a workspace; refused calls and handshakes | A blocked call and a planted secret both raise a notice |
| **Bill of materials** and a vulnerability check on request | The file lists the lockfile exactly; offline it says "not checked" |
| **Checks in a sandbox** on Linux where bubblewrap works | A check cannot read the home folder or reach the network; without the sandbox the page says so |
| **Profiles** from ultra low power to headless server, one choice for the whole app | Each profile changes named settings and is measured by `npm run bench:city` |

**Left open by phase 2,** each small and none of them hiding a danger: a list of versions for one file, a backup of the app's own comfort choices, an upload to a server of the owner, a sandbox on Windows and macOS, the bill of materials inside each release package, a health warning outside the Maintenance page, and a cap on the city's frame rate.

**Diagnostic preview (2026-12-30).** Maintenance now shows the existing sanitized Markdown as inert, keyboard-focusable text before offering Save this report. It sends a world-bound digest, not user-editable content, to the existing native Save As path; the backend regenerates and compares exact bytes before opening a chooser. If the facts or world change, no chooser opens and a new preview is required. Closing discards the UI preview; no report is written or sent by preview alone. The old direct backend save remains for compatibility, and no native dialog was exercised locally. Actual backend tests cover same-byte saving, changed data, changed world, malformed digest and switch during collection; the production panel tests cover preview/close/save and inert content.

### Phase 3. One box for everything, and a memory that understands

Commands with a preview before anything changes; calculator and units; clipboard history (off until chosen); file search in chosen folders; own commands and keys; installed programs from a list the app builds; one search over tasks, reports, events and documents. For models: what this computer can do, which model fits, saved speed results, one queue per model server, routing by rules the owner sets. For memory: search by meaning with a local embedding model, a graph of what is linked to what, near duplicates, and deletion that leaves nothing behind.

**Phase 3 calculator slice (2026-12-29).** In the existing Station Finder use `= 2+3*4` or `= 2.5 km to mi`. The bounded arithmetic parser is reused from the reviewed staging calculator (5ba5931), with compatible unit conversion added. Results are inert local preview text, not destinations, instructions, task requests or saved history. Search and navigation still work outside the explicit prefix. Editing, closing or changing worlds clears the result. Supported units are case-sensitive: mm, cm, m, km, in, ft, yd, mi; mg, g, kg, oz, lb; C, F, K; B, kB, MB, GB, TB, KiB, MiB, GiB, TiB. Ordinary binary floating-point arithmetic is not exact financial math; converted display uses 15 significant digits. The parser accepts at most 256 code units and 32 nested unary signs/parentheses; the Finder retains its existing shorter 100-character field limit. Six focused source tests pass (including the production Finder mounted with a local test DOM adapter), as does CORE rehearsal. Native window, screen-reader and package validation remain outstanding; no other Phase 3 criterion is claimed.

**Phase 3 fixed command-preview slice (2026-12-29).** Type `open treasury`, `open planning room`, `open approval office` or `open memory archive` in Station Finder. The exact, local allowlist displays a preview; only the explicit Confirm open panel button navigates to the existing catalogued panel. Enter in the query field does not confirm. Changed queries and stale worlds refuse the prior confirmation; closing or a world switch clears it. Unsupported commands do not run. No state-changing actions, arbitrary targets, model, shell or network; ordinary search and calculator remain independent. This is a partial command milestone, not general natural-language understanding or pause-dispatch functionality. Source tests cover the actual Finder controller through a local DOM adapter; the full mounted app test remains to be validated in hosted CI.

### Phase 4. Work that shows, and the machines behind it

Escalation, working hours and skills for agents; dry run, resume from the failed step and web requests with a fixed address for workflows. A Home Lab page with switches for Docker and Podman, Prometheus, Home Assistant, GitHub Actions, Tailscale and Proxmox, reading first. The city's buildings follow the real processor, memory, graphics, disk, network, models and containers.

### Phase 5. Between devices, the web, and making things

Encrypted sync through a folder the owner already shares (Syncthing, a drive, WebDAV), with pairing, choice, conflicts and revoking. Reading: feeds, saved pages, archives and change alerts, under a rule for robots, rate and private addresses. Creative programs found on the computer, opened and driven by fixed commands; ComfyUI on this computer.

### Phase 6. Places, looks and comfort

Poolrooms, hotels, a ballroom, plants and a mall without an end; spaces that do not add up; schedules shown in the city. Saved layouts and widgets, presets to share, radio stations and sounds of one's own. A simple mode, a quiet mode, a focus timer, high contrast and colour-safe states, progress bars.

### Phase 7. For builders, and experiments

Signed plugins, plugins that need other plugins, district packages. Model Context Protocol both ways with grants. Speech in and out through local servers. A written verdict on each other experiment.

**Optional VR (`21-vr-ar`) is deferred beyond the first published stable Rust desktop release.** See [The Night Desk post-release brief](../rust/POST-RELEASE-VR.md). The existing evaluation criterion remains unchanged and uncredited pending a reviewed native OpenXR comparison; VR is not a first-release requirement.

### Phase 8. Everywhere, and written down

The full matrix on one commit, runs on real machines where the owner can lend them, documents, and a release candidate. Publishing stays the owner's step.

## What only the owner can do

- Real hardware: a graphics card on Windows, a Raspberry Pi 5, a screen reader, sound that is heard.
- Accounts and keys: paid model providers, signing certificates, a Home Assistant or Proxmox server.
- Decisions: whether agents may read the internet, whether the app may talk to addresses on the home network, and publishing a release.

Work that does not need these goes on without waiting.

## Rules for every phase

Find what exists and extend it. Write the acceptance criteria first. Tests that fail without the change. `npm run check` and `xvfb-run -a npm run accept:ui` green. A review by someone who did not write it. Update the manifest. Merge on green checks. Never publish.
