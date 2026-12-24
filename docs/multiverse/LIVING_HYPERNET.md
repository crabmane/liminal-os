# LIMINAL OS — The Living Hypernet
> An operating environment that lives, remembers, works and evolves.

This is an expansion of the existing MIT-licensed LIMINAL OS, not a new app, operating-system kernel or replacement renderer. The December 24, 2026 owner specification defines the goal. The [Multiverse roadmap](ROADMAP.md) and [development evidence](DEVELOPMENT_STATUS.md) remain binding; this document adds continuation gates, not a different completion claim.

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

Limits: normal close/reopen preserves this office assignment. A fresh backup restore deliberately disarms the Harness by deleting settings, so the restored office is vacant even though the employee/history remains. Do not weaken security disarm; preserve only validated data-only office records via a future dedicated threat-reviewed restoration path or migration, with a real restore test. Existing financial reporting and all other roadmap gates remain unchanged.

Next: a scoped versioned read projection to Godot over the existing shared authority (after current 3D observer work merges), explicit validated budget reservations and durable department collaboration. Continue the existing 3D roadmap rather than treating the office as all of Phase 1.

Validation of this candidate: the two new office tests and 16 colony-map tests passed. The full local suite ran 473 tests: 453 passed, 1 skipped by design, 19 failed. All 19 were the unchanged Discord stand-in tests failing UNIX-socket listen with EPERM, exactly matching the unmodified 26066b3 baseline (471 tests, 451 pass, 1 skip, 19 same failures). No test was skipped or changed to work around the restriction. The independent npm run rehearse succeeded; the chained rehearsal in npm run check was blocked by the preceding failures. xvfb-run/Xvfb are absent, so native window acceptance and the candidate's exact-head hosted checks remain pending.
