# LIMINAL OS — The Living Hypernet
> An operating environment that lives, remembers, works and evolves.

This is an expansion of the existing MIT-licensed LIMINAL OS, not a new app, operating-system kernel or replacement renderer. The December 24, 2026 owner specification defines the goal. The [Multiverse roadmap](ROADMAP.md) and [development evidence](DEVELOPMENT_STATUS.md) remain binding; this document adds continuation gates, not a different completion claim. The [expansion catalog](LIVING_HYPERNET_CATALOG.md) preserves the requested professions, departments, applications, worlds and safety requirements as targets, not shipped features.

## Phase 0 — audit (2026-12-24)
Baseline: `26066b3f7acabbe1453fc4f661025924115ce21b` (merge #214), verified against live main. Electron is the feature baseline; Godot 2D has an independent single-writer profile; Godot 3D is an independent Archive/Traveler preview. The Node/SQLite Harness is the intended authority for real task execution. Existing profiles are not implicitly merged or migrated.

| Existing implementation | Reuse and gap |
| --- | --- |
| `src/harness/db.js`, `index.js`, `runner.js`, `events.js`, `hr.js`, `crew.js` | SQLite migrations, stable agent identities, departments, projects, task states, permissions/approvals, employment archive, quotas and events. Add office/employee society relations as additive records, never duplicate HR or allow fictional stats to grant tools. |
| `src/harness/memory.js`, `src/ui/memory-panel.mjs` | Scoped FTS5, source attribution, versioning, ingestion and task memories. Add library projections, retention/semantic retrieval and citations; no automatic whole-disk ingestion. |
| `src/harness/automation.js`, `worker.js`, `providers.js`, `tools.js`, `api.js` | Workflows, queues, approvals, workers, multi-provider adapters and local authenticated endpoints. More long-running/scheduling/cancellation and scoped transport evidence needed; paid/live inference stays opt-in. |
| `src/harness/desktop.js`, `src/desktop/preload.js`, `src/ui/command-panel.mjs`, `hr-panel.mjs` | Actual desktop command and physical HR access. Keep typed allowlisted bridge. Compose an employee office/terminal from the existing real records, never a new privileged shell. |
| `src/harness/index.js` usage, `src/core/telemetry.js`, `src/ui/server-panel.mjs`, `src/core/session-import.js` | Recorded token/step/time usage and host telemetry; estimated usage is explicit. Need durable scoped budget reservations, provider pricing provenance and actual vs unknown monetary totals. Existing maxTokens checks before a request can overshoot by its response; historical totals are associated with the current department, not an immutable allocation. Do not describe either as a verified hard financial cap. |
| `src/core/{colony,crew-life,colony-expansion,construction,casebook,colony-research}.js`, `src/ui/{colony-map,crew-routines,expansion-panel,neighborhood}.mjs` | Seeded simulated colony, home routines, placement, casebook (Platform 13), transit and verified task projections. Maintain fictional separation; expand office ownership and persistent logical world IDs. |
| `src/harness/plugins.js`, `plugin-host.js`, `src/core/world-share.js`, [WORLD SDK](WORLD_SDK.md) | Existing plugin and data sharing seams, no new unrestricted execution. More compatibility, capabilities, isolated packages and permission tests required. |
| `editions/godot`, `editions/godot-3d`, `docs/GODOT-PORT.md` | Preserve current editions and local profiles. Existing v1 summaries/traces and identity cards are not shared writable state. #213 atrium and #215 scoped observer are pending; #215 and roster/crew observer work are dependencies, not merged. |
| `src/core/presence.js`, [Discord](../DISCORD.md) | Optional Discord presence, default off, actual Discord app registration and device verification pending. Music/Spotify and publication are separate authorized integrations. |

Baseline local checks: 96/96 focused Node tests passed (foundation, HR, management, memory, runner, automation, recovery, backup, upgrade, HR and memory UI, crew life, colony expansion/research, command board, multiverse); `npm run rehearse` passed a deterministic offline receipt. These are source/fixture tests on Linux, not native package, live provider, physical Raspberry Pi or signing results. The full suite and visual desktop acceptance are separate gates. Existing concurrent branches: #213, #215, #216; #208 stacks Godot teams and parity work including #204, #202 and earlier acceptance changes; #142 and superseded #128 are open. Do not duplicate or absorb them without review; check live PR state before integration.

## Architecture and first vertical slice

```
Electron / Godot 2D / Godot 3D / supported lightweight client
          | explicit typed, scoped operations; no renderer credentials
          +-- real application projection (read-only by default)
          |           |
          |   existing authoritative Harness + SQLite + persisted events
          |   identity / HR / tasks / approvals / memory / budget
          |           |
          |   approved worker / bounded tools / explicitly enabled model
          |
          +-- fictional projection (separate store and events)
              district/office IDs, routine, morale, lore, virtual resources
              may display actual receipts; cannot grant or execute a tool
```

Use existing IDs and APIs wherever possible. The first concrete slice should connect one persistent staff member to an assigned physical office and real terminal, run an existing explicitly approved deterministic local task, archive a source-attributed memory, display the task's actual/estimated usage and limits, then close/reopen the profile and verify the same employee/task/memory/office. The scripted provider must say **scripted (not AI)**. No new API expenditure, tool, shell or background dispatch permission follows from opening the office. A monetary value is unknown unless reported or explicitly estimated from named pricing; no fictional currency or token count is real money. No cross-edition writer or remote listener is enabled implicitly.

Use additive, versioned schema migrations with transactional backup/recovery and older-profile upgrade fixtures. Reject unknown versions and malformed data; preserve dormant and fired employee UUID/history. Office assignment references existing UUID; active employment and permission checks remain in HR/runner. Do not store raw provider tokens, secrets or unauthorised private material in receipts or logs. Distinguish actual task states (recorded runtime events) from deterministic social/off-duty/morale states (simulation). All abstract world progress must remain optional and never gate essential software.

## Expansion phases and gates

| Phase | Scope and evidence required |
| --- | --- |
| 0 Audit | Inventory baseline, existing open branches and evidence, no incompatible rewrite; establish dependencies and source tests. |
| 1 Shared civilization core | First employee-office terminal slice, persisted identity/task/memory/budget, versioned real event projection, restart/upgrade, one writer. Then headless lifecycle/department state with explicit permissions. |
| 2 Society and HR | Existing hire/fire/rehire, preserve history; add interviews, specialization, classes, schedules, office assignments, team transfers, reviews and progression from *verified* evidence. Simulated relationships, mentorship, morale and off-duty interactions separately stored; no level grants permissions. |
| 3 Computational economy | Treasury and planning boards use real task/usage/dependency/approval/check data, reservation and hard limits, known versus estimated pricing, budgets by employee/project/department, bounded resource telemetry. Conference agenda, decisions and actions reference actual work; separate simulated stock exchange. No financial transactions. |
| 4 Knowledge civilization | Physical library, vaults, librarian and retrieval terminals over scoped existing memory, search + source attribution, version/retention/export/deletion, optional local semantic retrieval; knowledge graph with evidence and separately marked fictional Hexapedia entries. |
| 5 HYPERNET and desktop | Opt-in bounded web research, actual source records, bookmarks, timestamps, citations, RSS and monitoring; separate fictional retro web. Network discovery only authorized/limited; no download execution; external content untrusted. Reuse existing tool panels as functional apps before resizable windows, taskbar, launcher, workspaces, file, mail, messaging, notes/calendar, hardware, plugin and settings reach parity. Connected services separate authorizations. |
| 6 Infinite world | Stable district/chunk seeds, persistent coordinates and office/furniture modifications, collision/pathfinding, station/elevator/rail, landmarks/minimap. Subdued malls, hotels and ballrooms, brutalist plazas, subterranean archives. One loaded world, measured resource budgets. Clock and optional authorized weather distinct from real task timestamps. |
| 7 Cross-edition integration | Versioned least-privilege protocol and contract fixtures, real same-ID task/memory/budget projections in Electron/2D/3D; no direct profile sharing. Verify packaged Windows x64, Linux x64/ARM64, Mac Intel/Apple Silicon, plus physical Pi for explicit Pi support; browser only if safely supported. |
| 8 Dream Reality | Opt-in Midnight Bureau investigation, missing platform and impossible hotels, persistent story/quest consequences; horror intensity off/adjustable. No real operations triggered by lore. Tests prove narrative cannot change permissions, task lifecycle, credentials, or security status. |
| 9 Multiplayer and plugins | Default offline. Explicit opt-in local authenticated synchronization with roles, conflict handling, audit/revoke and no accidental data sharing. Data-only plugins initially; versioned compatibility, declared capabilities, validation, safe uninstall; executable extensions need reviewed isolation. |
| 10 Optimization and release | Bounded simulation and background jobs independent of view; configurable concurrency, deterministic NPCs not LLMs, chunk loading, low-resource profiles, measured CPU/RAM/latency; security review, exact-head native checks, install/upgrade/rollback, reproducible archives, docs and owner approval before release. |

## Feature completion manifest

Use [LIVING_HYPERNET_STATUS.json](LIVING_HYPERNET_STATUS.json) for machine-readable gates. A gate is complete only after its listed user-facing scenario and regressions are verified with recorded evidence. Partial = related functionality exists or a limited scenario passes but not its whole gate. Planned = not yet implemented/verified. Blocked = evidence depends on owner/hardware/integration. Do not score PRs, screenshots or mocked operations. Report passing gates / 18 together with partial counts and explicitly report which platforms, runtime modes and provider tests remain; do not round partial gates into complete ones.

## Development continuity and approvals

Read AGENTS.md, CLAUDE.md, [Architecture](ARCHITECTURE.md), [Threat Model](THREAT_MODEL.md), [status](DEVELOPMENT_STATUS.md) and this file before future work. One isolated branch/worktree per nonoverlapping workstream, focused commit/PR, exact-head tests before merge, owner authorization, no direct main writes. Use existing tests plus a new real-entry-point rehearsal; never weaken checks to merge. Native hosted CI is not a hands-on install. Design/asset work must be original or appropriately licensed; use low-poly geometry/pixel art, muted fluorescent interiors, analog/CRT, vintage hotel/ballroom horror and optional accessible low-effects settings. No new credentials, spending, live inference, public release, or external publishing without authorization. Document blocked work and use independent slices when possible.

## Phase 1 — employee office terminal (first functional slice, 2026-12-24)

The current Electron source adds one logical office in the Engineering District (the colony map), reachable through the Station tools and through the existing buildable Command Office in generated wings. The latter still opens Command Mode and now links to the office terminal. The terminal is not a separate simulated employee or permission grant: its single world-scoped occupant references a real Harness UUID. Assigning, changing or vacating the desk needs an explicit owner action; a revision token protects against obsolete clicks (including A → B → A and vacancy cycles), and a typed office event records changes. An older schema still reads the same database; the office's additive versioned record uses the existing settings table instead of a new migration or replica. Unknown or malformed records are refused without replacing that row. A fired employee retains the historical desk, report and usage; the terminal disables the task link until rehired, and the existing HR/runner guard still rejects task creation.

The terminal queries the selected employee's entire task ledger in a single read snapshot. Recent task and task-derived memory lists are capped at 12; the employee selector reuses the existing current roster. The report shows actual/estimated input/output tokens, recorded steps/time, per-task limits and remaining **recorded** tokens; it labels monetary cost unknown, except that recorded scripted steps have no model fees. This is not a financial cap or a measurement of provider errors, subscriptions, cached tokens or electricity. Related project memories are selected by confirmed task/employee/project identity and display existing attribution and versions, with a link into the existing Archive.

Linux source integration (test/employee-office.test.mjs) passed two tests: actual DOM path from the Engineering District and persisted generated Command Office; hire/assign an existing employee; queue the explicitly non-AI scripted provider through Command Mode; refuse file write until exact approval; verify the real workspace file and three recorded zero-token scripted steps; read the automatically archived task report; exclude another employee's task/report; close/reopen the Harness database and restore the same desk/UUID/task/usage/report; verify HR dismissal/re-hire and cross-world isolation; check stale writes, invalid persisted records and unknown IDs, with no change to agent configuration. Colony map regression suite also passed. This was a source DOM test with a real running Node Harness, not an Electron native packaged-window test and not LLM inference. No live provider, financial activity, network action, new tool or credential was used.

At the first-slice head, normal close/reopen preserved the desk, while fresh backup restore cleared it along with settings during security disarm. The next section addresses this gap without relaxing disarm. Existing financial reporting and all other roadmap gates remain unchanged.

Next: a scoped versioned read projection to Godot over the existing shared authority (after current 3D observer work merges), explicit validated budget reservations and durable department collaboration. Continue the existing 3D roadmap rather than treating the office as all of Phase 1.

Validation of this candidate: the two new office tests and 16 colony-map tests passed. The full local suite ran 473 tests: 453 passed, 1 skipped by design, 19 failed. All 19 were the unchanged Discord stand-in tests failing UNIX-socket listen with EPERM, exactly matching the unmodified 26066b3 baseline (471 tests, 451 pass, 1 skip, 19 same failures). No test was skipped or changed to work around the restriction. The independent npm run rehearse succeeded; the chained rehearsal in npm run check was blocked by the preceding failures. xvfb-run/Xvfb are absent, so native window acceptance and the candidate's exact-head hosted checks remain pending.

### Phase 1 follow-up — safe fresh backup restoration and native acceptance path

Starting from a86ee6eb84896fc7ae2b024f6d613f75fba75d66, the verified backup restore still deletes every original setting inside its existing security-disarm transaction. It then inserts at most one reconstructed office record: the exact occupied desk key, only on an employment-aware schema (9+), and only text of at most 512 UTF-8 bytes with the four allowed version-1 fields, UUIDs, a nonnegative safe timestamp and an actual retained employee row. The restored revision is fresh. Invalid, unsupported, missing, orphaned, overlong, non-text and vacant records become a vacant desk, with no malformed value copied. Neither the source nor the archived bytes are changed. Former employees stay offline and retain their history; no new tasks, permissions or tool calls are granted. Checks/plugins/theme, all other settings including worker links, workflows and grants are still disarmed, in-flight work/approvals remain cancelled/void, workers are revoked, and remote model permission remains off. Workspaces are still empty in the restored profile.

Three real backup/restore tests in test/harness-backup.test.js verify a fully armed source world's disarm with only the occupied office retained, actual approved scripted task/file/report history restored for active then former employee (including denial of a former employee's new task and explicit rehire restoring the same identity without automatic work), and twelve modified-but-checksummed backup variants safely omitted. The office revision, source records and archive bytes are checked; no native model or paid call is used. The Dream Colony threat/architecture documents now specify the narrow exception. The source regression run (office, map, harness backup/upgrade, profile upgrade, world/workflow backup, M9) passed 78/78. Independent rehearsal passed.

A reviewed native UI acceptance sequence in scripts/accept-ui.js now enters the physical Engineering District office, assigns the existing completed scripted employee Kit, compares rendered task budgets and attributed reports to authoritative records, opens the exact archive entry, then reopens from Command Mode after a complete process relaunch. It also checks no task or approval changed on assignment. Node syntax and related source tests pass, but native display acceptance requires hosted CI because xvfb-run/Xvfb are unavailable locally. This is coverage added, not native runtime evidence. Cross-edition office state, native hosted verification and hands-on recovery remain open.

Full local candidate suite: 476 tests, 456 passed, 1 designed skip, 19 unchanged Discord stand-in socket EPERM failures. The immediate parent had 473 tests, 453 passed, 1 skip and the same 19 failures. All three additional backup tests passed; independent rehearsal passed. The chained check is not green, and no gate was changed or bypassed.

### Phase 4 first library workflow — local version citations

The physical Memory Archive now exposes each stored revision's copyable `liminal-memory-citation/1` reference, with SHA-256 of its exact JSON UTF-8 tuple (memory ID, version, title, body). Earlier saved bodies can be read one at a time without editing or replacing the current record. The owner-visible citation checks an original task report against a matching completed local task and its redacted stored title/result, and distinguishes subsequent edits, mismatched or missing task records, agent-note scope, imported archives, filed documents and user notes. The reference identifies local stored text; it is not a signature or proof of facts or external provenance. No schema, privilege, FTS/retrieval scope, automatic ingestion or live provider changes.

Source evidence: two new real Harness/Archive entry tests execute an approval-gated scripted task, inspect current/past revisions, reopen, import, delete, test malformed links and HTML text, and confirm no state mutation on reading. 14/14 focused tests passed; full isolated candidate: 458 passed, one designed skip, 19 identical baseline Discord socket EPERM failures; separate rehearsal passed. The integrated source rerun of the two citation tests passed. Native UI, semantic search, retention policy, richer knowledge graph and cross-edition validation remain open.

### Phase 3 first Treasury ledger — historical allocation (partial)

Record the current real department UUID/name immediately before each actual model-step dispatch on the existing typed event, without storing prompt text, model keys or new permissions. Transfer, rename, deletion and recreated same-name departments do not move historical usage. The Command Mode usage view, authenticated existing API and CLI expose this additive read-only ledger by recorded allocation, separating provider-reported counts, estimates, scripted steps and unknown legacy allocation. Totals include all groups; displayed groups are bounded to 128. Bad/over-range records are explicitly excluded and marked incomplete, unsafe integer totals fail closed. Monetary cost remains unknown, unreturned/failed-provider calls and pricing not inferred, and existing current-membership totals remain labelled separately. This is neither an invoice ledger nor a hard financial cap.

Validation: 138/138 focused harness/UI tests in isolated source, including actual approved scripted workspace output, injected transport counts (not live inference), transfer during an in-flight response, deletion/recreation, restart, verified backup and overflow refusals. The separate offline rehearsal passed. Reservations, hard budget controls, prices, physical Treasury, large-scale performance and native package validation remain open.

### Phase 6 first fictional property labels (partial)

The existing seeded generated-wing ConstructionStore now allows an owner to assign or release a virtual department label on a built space in Passage Gate, selecting an actual department UUID in the current world. No payment, resource restriction, project, permission, task or tool access changes; existing tools remain available. Saved labels remain visible as historical if a department is removed, never reassigned to a same-name replacement. Stale revisions, cross-world choices, malformed/overlong restored labels and orphaned rows are refused or ignored; a vacant/rebuilt property has a fresh revision. Save/reopen and selected-world checksummed backup restore preserve valid labels.

Validation: 10/10 isolated focused source tests; expanded actual Passage Gate/retired label/refresh and backup tests passed. No native package or shared Godot writer evidence. Expanded real estate, elevators, procedural streaming and physical rendering remain open.

### Phase 8 first optional Midnight Bureau folio (partial)

The Midnight District now offers an opt-in, persistent fictional investigation linked to a genuinely recorded local completed task and matching done event. Only event identity/timestamp and fixed fictional branching are used, not task title, result, credentials, incident records or a new model invocation. If the source no longer validates, the account is unavailable, not an invented completion. Three fixed deterministic scene variants (unlisted ballroom, thirteenth-floor phone, duplicate lobby) and archive/seal endings are explicitly fiction; disabled by default and shelving hides lore without mutating work or Platform 13. No fictional action changes real task history, tools, permissions or security events.

Validation: 27/27 isolated focused tests, actual scripted completion, chosen ending/reopen, exact source identity, old-profile additive migration, checksummed restore and invalid-source refusal. Separate offline rehearsal passed. Native and other edition parity, more narratives and full customization remain open.

### Integrated candidate recovery source checkpoint

A new Electron candidate version 0.48.1 was captured through the existing actual-store capture script (no published release or installers). All historical profile captures remain unchanged. The fresh fixture contains the new vacant building-claim rows and explicitly enabled empty Midnight folio. The integrated profile upgrade, historical ledger, real property, folio and citations focused run passed 51/51, including all old-version reopen/recovery paths and the exact newest schema check. Native package tests remain pending.

Integrated four-feature source regression (citations, treasury, property and folio): 495 tests, 475 passed, one designed skip, 19 unchanged Discord socket EPERM failures. The version-consistency gate initially caught the candidate metadata update; the build status now names the same candidate version and all 13 release-check unit tests pass. No native checks skipped or thresholds lowered. Offline rehearsal succeeded.

### Phase 2 first professional classes and owner-reviewed task drafts (partial)

All 16 requested professional classes are an explicit optional descriptive selection on the existing employee UUID, stored in additive Harness schema 10 with a fresh revision to reject stale/ABA changes. The legacy/custom/plugin profession label, system prompt, model, permissions, task queue, memory and employment remain unchanged. The actual Residential HR interface can select a class for a lead or supervised hire, then preview a class-specific editable work recommendation in existing Command Mode; queueing and any tool approval remain explicit. Class selection never dispatches a task and grants no XP or authority. Former employees retain the class visibly but cannot start new work, and rehire does not revive cancelled tasks. Verified backup restore retains only allowed class ID/valid UUID data with rotated revision, dropping malformed records. Schema 1–9 captures are unchanged; schema 10 is a real captured CLI/API offline fixture.

Validation: 86/86 focused isolated tests including all 16 classes, real HR entry/queue, dismissal/reopen/rehire, migration, backup and hostile IDs. Full isolated final suite: 460 pass, one designed skip, 19 unchanged Discord socket EPERM failures; offline rehearsal passed. Class recommendations are not independent skill trees or proven specialized capabilities. Relationships, social simulation, interviews and verified progression remain incomplete.

### Phase 5 first Station Desktop app launcher (partial)

An accessible retro launcher is reachable from the physical Nexus/Atrium and a conventional persistent Desktop dock. It opens 21 existing actual compiled tool panels, not invented features. Users can pin/filter existing application IDs on this device through the validated display preferences, without storing commands, URLs, arguments, credentials, project IDs or permissions. Failed saves retain the last visible valid list and leave all applications accessible; keyboard focus stays on valid controls. Opening a panel never starts a task or changes approvals, and fictional/synthetic apps stay labelled.

Validation: 65/65 focused isolated tests, actual renderer routing and disk persistence across fresh renderer, no task/approval/assignment mutation, malformed pins refused and keyboard focus restored. Full isolated: 458 passed, one skip, same 19 Discord EPERM failures; offline rehearsal passed. Native window, functional browser/mail, desktop window dragging/snapping, multiple desktops, and complete 22 application scope remain open.

The integrated candidate repeats real 0.48.1 profile and schema 10 captures, preserves all historical fixtures, and passes 78/78 focused source tests covering class, launcher, profile/harness upgrade, economy, property, Midnight folio, library, backup and preferences. Do not infer complete phase gates, live LLM or platform readiness from these tests.

Final integrated six-workstream source candidate: 501 tests, 481 passed, one designed skip and exactly the 19 baseline Discord socket EPERM failures. Rehearsal passed. No gate was relaxed. The earlier #217 exact-head Mac Intel hosted job reported native Employee Office assignment, archive link and real persistence through relaunch passed; this is only evidence for the earlier office/restore candidate, not for the newer six-workstream branch. Full native validation of this branch remains outstanding.

### Next Phase 10 performance measurement — deterministic colony catch-up

The colony's pure faction and archive calculations now build stable membership groups once and cache per-faction foreign mood after socializing, preserving original iteration order and arithmetic rather than skipping simulation. Reproduce with `node scripts/bench-colony.js`. Seven measured samples after warmup on the local Linux x64 Node v24.24.0 environment (Xeon 8573C, 9 visible logical CPUs, 9.734 GiB reported RAM): supported 24-profile 120-tick pure median 9.972 → 3.368 ms; actual SQLite catch-up after 5000 elapsed ticks 12.917 → 4.402 ms. Synthetic unsupported 128 profiles: 188.472 → 14.769 ms, 512 profiles: 2826.06 → 46.805 ms. Identical output SHA-256 at all three sizes, six exact unrounded golden fixtures, event and actual 24-profile/6-faction/120-tick catch-up limits retained. Stress sizes are not supported capacity promises; RSS checkpoints are not peak or whole-host telemetry. No physical Pi/native graphics/model benchmark. 45/45 focused tests passed; full isolated candidate 484 pass/1 skip/19 identical Discord EPERM; rehearsal passed.

### Phase 10 prior candidate actual local Linux portable artifact (not public)

The earlier six-workstream candidate tree e04d669 (remote synchronized head 1fd22b0) was assembled with the official pinned Electron 45.6.1 Linux x64 distribution. Download hash matched the lock-version distribution checksum, all 177 packaged files and executable bits verified, real packaged worker `--help` ran successfully. Two independent portable folders and compressed archives at fixed epoch 1798097442 matched exactly, SHA-256 `86c3e9fdf932b789465d10f973c39857be39be337d2407c778f456bfc1bc9b54`, 126117540 bytes, no version/licence/line-ending/manifest problems. This is same-host reproducibility of the earlier candidate, no uploaded/public release, no physical device or graphical desktop test. New wave requires fresh package evidence.

### Phase 4 next knowledge graph (partial)

The physical Memory Archive now offers an explicit exact-scope bounded FTS graph page (at most 20 records at once), including actual stored memory-to-owner edges and validated task, employee and project links. A completed source-report link must match the recorded scope/project and employee; unrelated, malformed, imported or missing references never become graph edges. Self-agent notes do not traverse unrelated project metadata, no results/bodies/provider credentials are included in the graph, and opening a node reaches the exact existing citation. No semantic embeddings, factual truth or causal assertion is implied. Read-only actual Archive UI, restart and checksummed safe backup restore test passed; 14/14 isolated focused, 483 pass/1 skip/19 unchanged sandbox Discord failures, rehearsal passed.

### Phase 5 next functional DreamNotes notebook (partial)

A 22nd real launcher entry, DreamNotes, is a focused editor over existing authoritative SQLite Archive notes, reachable from the physical Archive and Station Desktop. User-authored colony or exact project notes only; bounded FTS (12/page), explicit save under exact version check in an immediate transaction, no edits to agent/report/import/document records. Stale save preserves in-memory draft, explicit internal navigation offers save/discard; changing world closes the editor and mounted calls remain bound to their original world. Saved notes, canonical redaction, earlier versions and exact citation links survive restart. No new database, network, task or execution permissions. 33/33 isolated focused tests, 483 pass/1 skip/19 unchanged sandbox Discord failures, rehearsal passed. Integrated graph, notes, launcher and performance suite passed 9/9. Native UI remains unverified for this new wave.

### Phase 9 Godot data-only World SDK safety (separate candidate)

Separate branch `mai/living-hypernet-world-sdk` remote ec56e38b0ac57b1b9d6da142070d0ba679c8ddc7 on earlier synchronized Electron candidate 1fd22b0. The existing data-only registry now requires exact reviewed removal proof bound to the validated registry and saved layout map, shows version/map/incoming door consequences, refuses dependent package deletion, stale proofs, layout changes, and missing proofs; manifest-only update binds prior layout state too. No executable plugin capability. World SDK, actual Godot catalog and app smoke, bundle-file and headless bundle review passed. Native X11 clipboard roundtrip not available. This source change is NOT included in the Electron wave tree and must be synced/reviewed/tested independently on applicable Godot platform checks.

Integrated performance/knowledge graph/DreamNotes candidate: 508 tests, 488 passed, one designed skip and the same 19 Discord socket EPERM failures; deterministic offline rehearsal passed. No test gate relaxed.

### Phase 2 next employee performance evidence (partial)

Actual HR review requires a completed task, linked agent run_check event, passed exit zero, exact completed run_check tool call and a consumed matching explicit approval. A distinct owner acceptance button binds the reviewed source report/check result fingerprint; one accepted record per task is appended to the existing event log. Text-only tasks, denied/failed/unrelated checks, ask-off checks and older unlinked check events are ineligible. A check during the task is not an automatic proof of final correctness; backups are validated structural history, not signed authenticity. Scripted work remains labelled; no XP, levels, promotions, task creation, permissions or model changes. Reopen, firing/rehire, 30 actual additional user checks causing cache pruning, and fresh checksummed safe restore preserve history without duplicate acceptance. 72/72 isolated focused tests, full 483 pass/1 skip/19 unchanged Discord socket EPERM, rehearsal passed. Broader verified progression and social governance remain open.

### Phase 3 next durable coordinator attempt controls (partial)

Before each actual adapter dispatch, the runner atomically appends typed version-1 `step.dispatch` with a unique reservation ID; only a matching successful reply settles the reservation. Failed, interrupted, stopped and crash-unreturned requests consume the slot rather than guessing a refund; legacy confirmed steps count without inventing prior failed calls. Invalid/unsafe dispatch history and mismatched/double settlements refuse execution. Existing per-task 1–100 attempt limit now bounds coordinator dispatch reservations, not guaranteed individual provider calls (worker/adapter internal retries may occur). The new budget-stop event retains old event semantics. Command Mode, task, office, API and CLI show limit, recorded replies, unknown reservations and unknown API cost. Timeout request is bounded by remaining recorded time using monotonic observed durations; token/time guards are not guaranteed hard provider or dollar caps. No inference or payment made by these tests. 13/13 dedicated actual scripted approval/denial, stop/resume, real child-process crash/reopen, legacy/malformed/replayed records, safe restore and read views passed; separate rehearsal passed. Remaining hard provider quota, price policy, departmental aggregate budgets and native packaged acceptance are open.

### Wave two integrated source evidence and staged CI

Wave two combined Electron (performance, graph, DreamNotes, HR review, dispatch attempts) full local 523 tests, 503 passed, 1 designed skip, 19 identical baseline Discord socket EPERM failures, independent rehearsal passed. No tests weakened or bypassed. The Godot SDK is a separate unmerged source branch. Main #217 was merged externally after four green PR jobs and a cancellation; on the actual merge commit 70bc90c all five post-merge Electron jobs passed, including Apple Silicon actual assignment/Archive/relaunch. The separately synchronized preceding six-slice tree is [draft #218](https://github.com/crabmane/liminal-os/pull/218), requiring fresh exact-head CI. This wave remains source-only beyond prior package evidence, and all 18 strict overall acceptance criteria still show one complete and seventeen partial; future phases require real evidence, not code volume.


### Wave three source checkpoint — conference, Calendar, scoped export

Electron adds three connected local features atop the earlier wave-two branch.
- [Nexus conference board](CONFERENCE_BOARD.md): read-only authoritative project/optional department snapshot of up to 40 real tasks and their exact completed/total counts, pending approvals, recorded usage/dispatch guards, scoped parent delegation and up to three linked local checks. Scripted counts are labelled, no fake transcripts, no execution or claims about project-wide completion or expense. Persistent agendas, decisions, action items and dependency scheduling remain open.
- [Calendar](LOCAL_CALENDAR.md): Station Desktop and Nexus open the active world's versioned, revision-checked appointment list (100 max), with UTC minutes/local-zone display, stale draft preservation, explicit remove confirmation, world isolation and reopen. No invitation, alarm, recurring event, actual agent scheduling or inferred staffing. Safe backup restore currently disarms this setting; backup recovery remains open.
- Private Archive note export: an explicit native Save As action reads one selected exact user-authored colony/project note revision, including versioned SHA-256 citation and source attribution. Rereads after the dialog, refuses changed world/revision, incompatible scope, legacy body requiring redaction and overwrites; creates one new local JSON file without upload, execution or import. The source test uses an injected native-dialog path and reads actual bytes, not a physical desktop window.

Integrated 23/23 focused actual entry-point and domain tests passed. Full local suite: 531 total, 511 passed, one designed skip and 19 existing Discord socket EPERM failures; offline rehearsal exit zero. Native window/package tests, real devices/other editions, shared calendar recovery and complete meeting workflows remain open. No gate was loosened and no public release occurred. Strict acceptance stays at one fully satisfied and seventeen partial gates.


### Wave four source checkpoint — recovery, owner planning, and Treasury estimation

- [Calendar recovery](LOCAL_CALENDAR.md): exact schema-10-or-newer calendar record only survives verified backup disarm, with canonical bounded data and a fresh revision. 24 hostile variants omitted, stale and empty revisions tested. Existing approvals, schedules, plugins, workers, tasks and unrelated settings still disarmed. Normal and overdue appointments cannot dispatch work.
- [Conference planning](CONFERENCE_BOARD.md): per-project/optional department owner agenda, decision and action-item records in existing SQLite, bounded to 40 records per scope and 100 scopes, exact revision compare-and-swap, explicit removal and current validated task links. A transferred task's out-of-scope ID/title are not returned. Done annotations do not change tasks. No fictional attendance, meeting scheduling or model calls. A subsequent source recovery slice retains only canonical scoped plans with verified links and rotates their revisions; see below.
- [Treasury what-if estimator](TREASURY_ESTIMATE.md): bounded recorded provider/model projection of up to 10,000 returned steps/64 groups; invalid, unsafe, unknown, omitted and scripted records labeled, fractional persisted token counters refused by JSON integer-type check. Explicit local input/output USD rates per million tokens, exact integer math, separate reported and estimated subtotals. No live pricing, paid requests, stored rates, assumed historical invoice, cached-token coverage or hard cap. Actual charges remain unknown.

Final integrated focused run: 27/27 passed. Full local 537 tests: 517 passed, one designed skip and 19 identical pre-existing Discord socket EPERM failures; offline rehearsal exit 0. No gate weakened. All three are source slices; native/package verification, other devices/editions and provider billing validation remain open. The strict acceptance tracker still has one complete and seventeen partial.


### Conference backup safety follow-up

The verified, checksummed fresh restore now retains bounded canonical owner conference plans on schema 10+ after validating existing project, optional department and every linked task against the restored authoritative database. Stale out-of-scope links or malformed records cause the whole plan to be omitted; other valid scopes survive. Over 100 candidate scope records disarms all conference plans. Revisions rotate, including empty plans. All existing execution, approval, permission, plugin, worker and schedule disarming remains intact. Source/backup bytes are unchanged. Focused conference/calendar/harness-backup tests: 16/16 passed, including 31 hostile alternatives and the scope cap. Native packaged and cross-edition recovery remain unverified. Strict acceptance remains one complete and seventeen partial.

### Integrated candidate source checkpoint — 2026-12-25 UTC

The agenda/Calendar, DreamNotes, verified HR acceptance, dispatch guards,
conference planning and treasury work is synchronized on top of the current
Update Center and seven-archive Godot distribution branch (`f41d3e1`). The
three renderer merge conflicts were combined, not resolved by dropping one
feature: Desktop retains both Calendar/DreamNotes and System Update Center;
scoped draft calls remain bound to their mounted world, and passive updates
preserve the editors and update checker. The original 49-file Hypernet scope
remains unchanged. Combined source checks passed 30 focused tests (including
both launcher and update flows) and the offline rehearsal. The entire local
Node suite ran 557 tests: 537 passed, one designed skip, and 19 existing
Discord AF_UNIX permission failures; no new failure was observed. No native
packaged desktop test has been run on this integrated tree. This is a staged
source integration, not a merged PR, verified final package, or release.

### Enterprise progression recommendation in the existing HR terminal

The existing HR performance card now shows ten rank recommendations, derived
from the durable validated owner-accepted checked-task records already used by
HR. Each distinct accepted task contributes 100 checked-work experience points;
scripted and other checked tasks are counted separately. A recommendation is
not a promotion, job title, model quality measure, or permission grant. It
causes neither tasks nor additional events, and updates only from actual saved
acceptance evidence. The exact same performance snapshot supplies the card and
rank so a check acceptance cannot race two different counts. The owner can
inspect a former employee's read-only history. The actual HR entry-point test
clicked accept, checked the recomputed visible 100 points, and verified no new
work or authority; the separate 13-real-check test covers rank thresholds,
reopen, duplicate and forged event rejection, and tampered approval evidence.
7/7 focused tests and the offline rehearsal passed; full 559 tests, 539 passed,
one designed skip and 19 unchanged Discord AF_UNIX permission failures. This
source checkpoint remains pending native UI and integration into the separately
staged Enterprise HQ/Training Academy branch.

### Cross-edition civilization report (partial)

[Counts-only civilization report](CIVILIZATION_REPORT.md) uses a read-only SQLite export, explicit new local JSON file, and Godot 2D World Directory review. Actual CLI-to-source-scene integration checks the aggregate active/former employee counts, departments and office state with no identifiers, task prose or permission transfer. Running task database bytes remain unchanged; malformed and oversized reports refuse. The native chooser was signaled in headless testing, not driven on a physical desktop. The Godot hosted export job is configured to run the real end-to-end source tests; native CI and 3D remain pending. Separate profiles and no shared writable authority remain deliberate.

The cross-edition report was also synchronized with the integrated Update Center,
Godot distribution and verified HR progression candidate on 2026-12-25 UTC.
Both the report-only Node run and a real Node CLI-to-Godot 4.8 source scene
run passed (2/2 each, including malformed report rejection and 20 Godot
assertions). Both routes remain accessible in the combined Godot station.
This transfers counts only, not shared writable state or authorization.
