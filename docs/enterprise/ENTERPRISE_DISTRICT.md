# LIMINAL OS — The Enterprise District

An expansion of the existing app into a local-first AI business operating system. It is not a
second app, a second database or a replacement for anything that works today. The owner's brief of
25 December 2026 sets the goal (phases 0 to 10 and the acceptance list at the end of this page).
[AGENTS.md](../../AGENTS.md), the [Living Hypernet](../multiverse/LIVING_HYPERNET.md) roadmap and
the [threat model](../multiverse/THREAT_MODEL.md) stay binding. Machine-readable state is in
[ENTERPRISE_DISTRICT_STATUS.json](ENTERPRISE_DISTRICT_STATUS.json).

Resume here: read this page, then the first phase below that is not marked done.

## Rules this work keeps

- The Node/SQLite harness in `src/harness` is the one authority for real work. New business state
  is a numbered step in `src/harness/db.js`, never a new store beside it.
- Every state shown comes from a typed, persisted harness event. An idle agent is shown idle.
- Nothing written down grants anything. Experience, rank, reputation, a policy text or a budget
  record never adds a tool, a permission or an autonomy level. Only the owner does that.
- A scripted run is labelled "scripted (not AI)". No integration, cost or telemetry is invented.
  A money figure is unknown unless a provider reported it or it is an estimate from named pricing.
- Sensitive and outward actions stay behind an approval bound to that exact call.
- The renderer stays unprivileged: allowlisted native actions only.
- No merge, release, spend, live credential or public post without the owner's say-so.

## Phase 0 — audit (2026-12-28, main `a246389`)

Baseline on a clean checkout after `npm ci`: `npm run check` passed, 664 tests, 663 passed, 1
skipped by design, rehearsal passed. (Without `npm ci` 42 tests fail on the missing `linkedom`
package; that is the environment, not the code.)

**The main finding: a world is already an organization.** `src/core/multiverse.js` creates,
switches, archives and restores up to 12 worlds, each with its own folder, its own `harness.db`,
workspaces, memory and colony. Existing tests prove worlds do not mix. So multi-organization
isolation is not built a second time inside one database. Each world gets an organization profile,
and the world switcher is the organization switcher.

| Brief | Already in main | Gap | Phase |
| --- | --- | --- | --- |
| Organizations, isolated data | Worlds (`multiverse.js`), world backup and restore (`backup.js`) | Profile, objectives, products, customers, brand, procedures, policies, KPIs, budgets | 1 |
| HR and AI employees | `agents`, `departments`, lead and hire, dismiss and rehire with history (`hr.js`), 16 professional classes (`classes.js`), office desk (`office.js`), avatars, per-agent provider | Custom positions, schedules, spending limits, autonomy level, reviews, promote, suspend, retrain, templates per role | 2 |
| Progression | Recorded steps, tokens and results per task | Ranks and XP from verified work only; never a permission | 2 |
| Training Academy | `academy_enrollments`, `academy_attempts`, `evaluations` (`src/core/ecosystem.js`, `academy.js`), skill registry (`skill-registry.js`) | SOPs and corrections as scoped instructions retrieved in later tasks, prompt versions, evaluation sets, regression runs; adaptation by memory stated apart from fine-tuning | 2 |
| Knowledge Library | Layered memory with FTS5, versions, sources, ingest, export, import, citations (`memory.js`) | Document types, access by organization, department, project and employee, optional local semantic search, retrieval events for the library | 3 |
| Memory Bank | Agent, department, project and colony layers; inspect, edit, delete, export | Retention policies, summarization, user preferences layer, encrypted backup where configured | 3 |
| Operations Center | Tasks with parents, priority, board, budgets, approvals; workflows with runs, steps, retry, schedule, triggers, approval steps, templates (`automation.js`); emergency Stop All | Dependencies, milestones, deadlines, supervisor decomposition, checkpoints, visual builder parity | 4 |
| Planning rooms | Task and usage data | Planning record (objective, breakdown, assignees, estimate against actual) with meeting events | 4 |
| Automation Control Room | Interval and daily schedules, event triggers, missed-run handling | Cron expressions, file-change, repository, webhook, email and calendar triggers, each behind its own grant | 4 |
| Model Research Lab | Providers: Ollama, OpenAI-compatible, Claude Code CLI, scripted, Magnitude; workers (`workers.js`) | Routing by capability, cost, latency, context, privacy; health checks, fallback, context compression, budget enforcement | 5 |
| Communications and MCP | Loopback API (`api.js`), MCP client and receipts (`src/core/mcp-client.js`) | MCP server over the harness with scoped, revocable grants; integration adapters | 5 |
| Marketing, Media, CRM | Studio artifacts (`studio-artifact.js`), release drafts | Campaigns, calendar, drafts; media job queue with adapters; contacts, leads, pipeline, follow-ups; publish and send only on approval | 6 |
| Treasury | Recorded usage, historical department ledger (`economy.js`), budget envelope (`budget-envelope.js`), telemetry | Revenue and expense ledger, price provenance, limits that pause work, alerts | 6 |
| Engineering | Repository, checks, commit, patch, worktrees (`devtools.js`, `src/core/worktree.js`) | Issues, review, scans, release preparation, deploy adapters behind approval | 7 |
| Web Studio | None found | Site plan, templates, local preview, accessibility and SEO checks | 7 |
| Physical world | Colony map, wings, offices, 3D editions | Department buildings bound to real records (with the Infinite City work) | 8 |
| Security and approvals | Risk-rated tools, call-bound approvals, workspace scope, redaction, audit events, Stop All, restore disarm | Autonomy levels 0 to 5, role policies, approval office queue, retention policy | 2, 4, 9 |

"Already in main" names what was seen in the schema, exports and documents during the audit. Each
phase re-reads its modules before changing them.

## Shared contract with the Infinite City

Agreed 2026-12-28 with that thread. The city mints no operational IDs and adds no harness steps;
its tables live in the world's `housing.db` with a `city_` prefix. This work owns harness steps 11
and up, `src/harness/**` and its own panels. Both append small hooks to `src/ui/app.mjs`,
`src/desktop/main.js` and `preload.js`.

- Buildings point at records as `{kind: agent|department|project|task|org, id}`.
- `harness.org.view()` describes the active world's organization. Other worlds come from
  `worlds.list()` by label only, so a building of another organization shows a name and nothing
  else. Lots are keyed by world id: a restored copy keeps its organization id.
- State reaches the city only as typed rows in `events`, each carrying `orgId`.
- Panel ids: `hq`, `academy`, `treasury`, `library`, `planning`, `approvals`, `models`, `crm`, `ledger`, `campaigns`, `web` (the
  Web Studio) and `comms` (the Communications Center) have landed. The city keeps `studio` for its Media Studio building. Existing: `hr`, `command`, `automation`, `lab`, `server`, `relay`,
  `market`, `workflows`, `desktop`.

## Phase 1 — organization and shared data

### 1a · The organization's own record (done at source level, 2026-12-28)

Harness schema 11 adds `org_profile` (one row: UUID, name, mission, identity, revision) and
`org_records` (objective, product, customer, brand, procedure, policy, kpi, budget; each with
title, text, a small typed data object, an optional department and project, a revision, and
active or archived). `src/harness/org.js` is the only writer.

- Founding is an explicit owner action, once per world. The ID is made by the harness.
- Edits name the revision last read; an older click is refused. Unknown fields are refused, not
  ignored. Records are archived, never deleted. A removed department clears the link and keeps the
  record.
- Events: `org.created`, `org.updated`, `org.record.saved`, `org.record.archived`.
- Command line: `org show|found|set|add|list|edit|archive|restore` in `src/harness/cli.js`.
- A world backup carries both tables. On restore, a profile or record this build would not have
  written is dropped, and a link to a department or project the backup lacks is cleared.
- A KPI's current value is the owner's reading with its date. A budget is a plan in tokens, money
  or both. Neither is measured or enforced yet; enforcement belongs to the Treasury in phase 6.

Evidence (Linux source tests, real SQLite, no model): `test/harness-org.test.js`, 7 tests:
found once and kept across a restart; stale and malformed edits refused; all eight kinds;
writing grants nothing (agents, tasks, approvals, tool calls, departments, settings unchanged);
two worlds never see each other's organization, on disk included; backup restore keeps valid rows
and drops changed ones (this test fails when the restore step is set aside); the command line.
`test/harness-upgrade.test.js` opens worlds saved at schemas 1 to 11.
Not yet covered: a screen in the app, native packaged run, other editions.

### 1b · Executive Headquarters screen (done, 2026-12-28)

Panel `hq` in the Electron window (`src/ui/hq-panel.mjs`), opened from the Nexus district's menu
and from Station tools in the Atrium, with no walking. A building can open it too (`opens: 'hq'`).
It founds the organization, edits the profile, and writes, edits, archives and restores records of
all eight kinds. The window calls six named harness actions (`harnessOrg`, `harnessOrgFound`,
`harnessOrgUpdate`, `harnessOrgRecordAdd`, `harnessOrgRecordUpdate`, `harnessOrgRecordArchive`)
through the existing allowlisted bridge; the harness makes every ID and checks every field again.
The screen says in place that KPI values are the owner's own readings and that a budget does not
pause work yet. Every control has its own accessible name.

Evidence:
- `test/hq-ui.test.mjs`: the page's own controls over a real harness: found, add a KPI, a refused
  budget shown with the harness's reason and nothing kept, edit, rename, archive, restore, a stale
  click refused, and no agent, task or approval made.
- `xvfb-run -a npm run accept:ui` on Linux: 80 of 80 checks passed, including "Executive
  Headquarters founds the organization and saves a record in the real window, starting no work".
  Picture from that run: [evidence/executive-headquarters.png](evidence/executive-headquarters.png).
- `npm run check`: see the commit message for the count at this head.

Not yet covered: Windows and macOS windows (hosted checks run on the pull request), the Godot
editions, and the organization shown on the 3D city (phase 8, with the Infinite City).

## Phase 2 — HR, profiles, progression, training

### 2a · Personnel files (done at source level, 2026-12-28)

Harness schema 12 adds `agents.title`, `agents.rank`, `agents.file_revision` and the table
`agent_reviews`. `src/harness/personnel.js` is the only writer.

- **Experience is never stored.** It is counted on request from the record: a finished task 10, a
  finished delegated task 5, a write (a file, a commit or a memory note) the owner approved that
  then ran and succeeded 5, a check run for the agent's task that passed 5 (each check once for a
  task, however often the task ran it), an owner's commendation 15. Tokens, steps, time, failed
  or denied work and anything done by the scripted provider count for nothing, and the file says
  how many scripted tasks it left out.
- **A rank is a name the owner gives**, up only as far as the counted experience supports
  (Intern 0, Junior Associate 50, Associate 150, Specialist 300, Senior Specialist 500, Team Lead
  800, Department Manager 1200, Director 1700, Executive 2300, Chief Operator 3000), down at any
  time. Neither experience nor rank changes a tool, approval, budget, department, model or
  permission. A promoted agent's next write still waits for the owner.
- Reviews are the owner's words: commended, noted or corrected, with a note and optionally one of
  that agent's tasks. A former employee's file stays readable and is not reviewed or promoted.
- Events: `hr.title`, `hr.reviewed`, `hr.rank`. A check run for an agent's task is now
  recorded against that task and agent, so it stays traceable after old runs are pruned.
- Command line: `hr file|ranks|title|review|rank`. Window: a "Personnel file" in each card of the
  HR Department (`src/ui/personnel-file.mjs`), through four named harness actions.
- Backup restore resets an impossible rank or title and drops reviews this build would not have
  written.

Evidence (Linux): `test/harness-personnel.test.js` (6 tests; the model is a stand-in function
handed to the real runner, a fixture and not inference) and `test/personnel-ui.test.mjs`.
Checks before schema 12 carry no task link, so they are not counted; nothing is back-filled.

### 2f · Reviewable hiring role presets (source, 2026-12-29)

HR's hiring application now offers nine business-role presets (developer, researcher, marketing,
designer, sales representative, accountant, project manager, security analyst and executive
assistant). Each fills two editable, visible fields using the existing profession and descriptive
professional-class catalogues. These are hiring recommendations rather than new professional
capabilities; the owner chooses the lead and employee name, can edit the mapped profession or
class, and presses Hire explicitly. Presets do not change the selected lead, model, permission,
budget or autonomy configuration, and launch no task. Roles lacking a supported profession or
class are omitted rather than silently remapped. The role template itself is not a saved new
profession or custom template system.

The existing HR transaction persists a selected class atomically with hiring through its existing
class assignment validator. Legacy calls omitting the optional class remain valid. No new schema,
IPC operation, task execution, provider selection or permission grant was introduced.

Source verification: actual local desktop-action callback test in `test/hr-hiring-presets.test.mjs`
and regression/rollback tests in `test/harness-hr.test.js` (eight focused tests), plus CORE rehearsal.
The mounted HR map test was extended but the locked linkedom dependency is not present in the
offline local checkout; hosted and native window validation remain pending. Role-specific
capabilities, editable saved custom templates and evaluation sets are not implemented.

### 2b · Autonomy levels and suspension (done at source level, 2026-12-28)

Harness schema 13 adds `agents.autonomy` (0 to 5, default 5) and `agents.suspended_at`.
`src/harness/autonomy.js` holds the ladder and is the only writer.

| Level | Name | Adds |
| --- | --- | --- |
| 0 | Read-only | Reads the workspace, repository and the memory it may see |
| 1 | Research and recommendations | Saves notes to memory, each with approval |
| 2 | Drafting and local preparation | Writes workspace files, each with approval |
| 3 | Approved, bounded execution | Commits, runs the owner's checks, uses plugin tools, each under its own rule |
| 4 | Scheduled execution | Takes steps in runs a schedule or a trigger started |
| 5 | Delegation | Hands work to other agents, within the existing limits |

- **Levels only take away.** Level 5 is exactly what every agent could do before levels existed,
  so a world saved earlier behaves as it did, and every existing rule still applies at every
  level: a write still needs an approval bound to that exact call.
- **Only the owner changes a level**, through two named actions. No tool an agent can call
  touches it, and reviews, rank, experience and any text in a task, a memory or a policy leave it
  alone. A tool kind added later is closed below level 3 until it is placed on the ladder.
- **Enforced where the work happens** (`src/harness/runner.js`): a planned call above the level
  is refused before any approval is asked and the agent is told why; a call approved earlier is
  refused too if the level was lowered since, and its approval is made void. The model is not
  offered tools above its level. A run started by a schedule or a trigger fails its step for an
  agent below level 4 (`src/harness/automation.js`), and work inside such a run cannot be
  delegated to one either; the same run started by hand goes on. An approval made void this way
  is recorded as void (`approval.decided`).
- **Suspension**: a suspended agent is given no new task, none of its queued tasks is started,
  and delegating to it fails plainly. Finished work stays on file.
- Events: `hr.autonomy` {name, from, to}, `hr.suspended` {name, suspended}.
- Command line: `hr levels|level|suspend|reinstate`. Window: level and suspension controls in
  the personnel file.

Evidence (Linux): `test/harness-autonomy.test.js`, 7 tests: every tool placed; all six levels
against six kinds of call; a level lowered under a pending approval; only the owner changes a
level; scheduled against hand-started runs; suspension and reinstatement; restart and command
line. Three of them fail when the runner's check is set aside. `test/personnel-ui.test.mjs`
drives the controls in the page.

### 2c · Training Academy (done, 2026-12-28)

Harness schema 14 adds `instructions`, `instruction_versions` and `instruction_uses`.
`src/harness/academy.js` is the only writer.

- **Standing instructions** for everyone, one department, one project or one agent, as an
  instruction, a procedure or a correction. Rewording keeps the earlier wording. Retiring keeps
  the record and gives it to no further task.
- **Later tasks really read them.** When a task is created the harness adds the instructions that
  cover it (the agent's own first, then its department's, the project's, everyone's; at most 12
  and 6,000 characters), records which wording each task was given, and appends
  `academy.applied`. The screen shows how many tasks each instruction was given to.
- **Corrections stick.** A "corrected" review with a note becomes, in one press and only once, a
  standing instruction for that agent; their next task reads it.
- **This is reading, not training.** No model is trained or tuned, and the screen and the command
  line say so. An instruction is words: tool offers, approvals and autonomy levels are checked in
  code whatever it says, and a test tries exactly that. Below level 5 the agent is also told its
  level in its opening words; at level 5 the opening words are what they always were.
- A restored backup brings every instruction back switched off, for the owner to read first.
- Events: `academy.saved`, `academy.retired`, `academy.applied`. Command line:
  `academy list|show|corrections|add|edit|retire|restore|from-review`. Window: panel `academy`
  (`src/ui/academy-panel.mjs`), from the Residential district's menu and the HR Department.

Evidence (Linux): `test/harness-academy.test.js` (6 tests; the stand-in model records exactly
what it was sent) and `test/academy-ui.test.mjs`. `xvfb-run -a npm run accept:ui` passed 82 of
82 with a step that saves and retires an instruction in the real window. Picture:
[evidence/training-academy.png](evidence/training-academy.png).

Not built yet from the brief's academy list: evaluation sets, benchmarks, model comparison and
regression runs. They need real model runs to mean anything and are planned with the model
router in phase 5. Skill libraries stay with the existing skill registry until then.

### 2d · Treasury and spending limits (done, 2026-12-28)

Harness schema 15 adds `spend_limits`. `src/harness/treasury.js` is the only writer.

- **Recorded use**: tokens from `step.model` events, for the organization, each department (as
  it was when each call was sent) and each agent, for today, this month and in total. Estimated
  counts are marked. **No amount of money is shown**: nothing in the app knows a price yet, and
  the screen and command line say so. Days and months are counted in UTC.
- **Limits that pause**: the owner sets a limit in tokens for an agent, a department or the
  organization, per day, per month or in total. The runner asks before it starts a task and
  before every model call. At a limit the task goes back to the queue as it stands and is picked
  up again when the period turns over or the limit is raised; nothing is cancelled and no step
  is repeated. The agent is shown blocked, with the reason, whether it was held before a task
  started or in the middle of one. The pause and the release are each recorded once
  (`treasury.paused`, `treasury.resumed`). A department cannot be removed while it has a limit
  or an active standing instruction: lifting either is its own action.
- A recorded call counts only if the harness could have written it. A hand-edited row is left
  out and the total is marked incomplete, so such a row can neither hide use from a limit nor
  break the count.
- **Honest about what it is**: one call can pass a limit by the size of its own reply, so this is
  a pause at a threshold and not a guarantee about a bill. Scripted (not AI) work uses no tokens
  and is never paused. Budget records written at headquarters stay plans; only a limit holds work.
- Only the owner sets or removes a limit; no tool an agent can call touches one.
- Events: `treasury.limit`, `treasury.paused`, `treasury.resumed`. Command line:
  `treasury report|limits|limit|unlimit`. Window: panel `treasury`, from the Observatory's menu
  and the Executive Headquarters.

Evidence (Linux): `test/harness-treasury.test.js` (6 tests with the harness's own clock set by
the test; three fail when the runner's gate is set aside) and `test/treasury-ui.test.mjs`.
`xvfb-run -a npm run accept:ui` passed 83 of 83, with a step that checks the shown total against
the record and sets and removes a limit. Picture: [evidence/treasury.png](evidence/treasury.png).

Not built yet: prices and money, revenue and expense entries, alerts, hardware use by agent.
Those are phase 6.

### Independent review before the merge (2026-12-28)

Before this work went to main, four reviewers who had not seen how it was written each read the
whole change against this page and AGENTS.md (permissions, restored backups and untrusted input,
data and counting, the window and its tests), and a second reviewer tried to refute every
finding. 26 findings were confirmed: 1 high, 9 medium, 16 low. All 26 are fixed, each with a
test; with the fixes set aside, 15 tests fail.

The ones that mattered most: a hand-edited `step.model` row could hide use from every spending
limit or stop the scheduler; work in a scheduled run could reach an agent below level 4 by
delegation; an approved check earned experience twice, and a repeated check earned it each time;
a legitimately written instruction of a removed department was dropped on restore; a restored
row with an integer JavaScript cannot hold refused the whole restore; clearing a limit's field
set it to zero; and controls shared names when two records shared a title.

A second and last round then read only the fixes. The reviewer of the harness fixes found
nothing. The reviewer of the screens found five things, two medium and three low, and a second
reader confirmed all five. They were about one subject: the name of a control for a record that
shares its title with another. The Treasury numbered the owner alone, so a daily and a monthly
limit of one owner got a "(2)" that came and went; Headquarters and the Academy numbered by
position on each draw, so after an archive the same name pointed at another record; a title
could equal one of the page's own control names; and the acceptance pattern for the
organization's row did not end at the row's end. Now a limit is named by its owner and period,
records are numbered in the order they were made over every record the screen can show, and names
are compared as they are heard. `src/ui/names.mjs` does it for all three screens, and
`test/control-names.test.mjs` draws each screen over a real harness and presses its buttons:
with the screen changes set aside, three of its four tests fail.

After both rounds and a merge of main (`48ba120`, which added the Station Board and the release
button): `npm run check` passed, 752 tests, 751 passed, 1 skipped by design, rehearsal passed;
`xvfb-run -a npm run accept:ui` passed 87 of 87 in the real window on Linux.

### 2e · Review feedback linked to recorded work (source and component-callback tests, 2026-12-29)

The HR personnel file now offers the employee's latest 50 finished tasks as an optional review
target. The chooser uses the actual task id, including when two projects use the same title.
It does not include work from another employee, queued work, goals, messages or results.
A review may still be general; the existing owner-only review action validates that a linked
task belongs to its employee. The file identifies linked feedback by task title, id and
current status, even after that task falls out of the chooser. It shows the last five reviews
as before, with an expandable history for the rest of its bounded 200 reviews. Former
employees have readable history but still no edit controls. No new permission, experience
rule, model call, task dispatch, data store, or schema change is involved.

Evidence: `test/harness-personnel.test.js` verifies bounded employee-specific choices,
cross-employee rejection and restart persistence for a review linked to an older task;
`test/personnel-reviews-ui.test.mjs` exercises the actual component callbacks over real
desktop harness actions, verifies the selected id and history access, and verifies that
the review does not change task state. All 8 focused tests and the CORE rehearsal passed.
The mounted `test/personnel-ui.test.mjs` includes the real HTML chooser path, but the
offline source environment lacks the locked linkedom dependency; that test and native
Windows/macOS acceptance remain outstanding. No model fine-tuning or live inference
is claimed. Broader Phase 2 acceptance remains partial.


## Phase 3 — knowledge, memory, retrieval

### 3a · Knowledge Library (done, 2026-12-28)

Main already had layered memory: an agent's own notes, its department's, a project's and the
organization's, with search, versions, sources and an "ingest" that split a text file into
memories. What was missing was the document itself as a record. Harness schema 16 adds it:
`library_documents` (shelf, name, type, text, hash, size, part count, revision),
`library_revisions` (the last 5 earlier wordings), a `document_id` on each memory that is a
part of a document, and `memory_uses`: which memories each task was really given.

- **A shelf is a memory layer.** The organization's, a department's, a project's or one
  employee's. Nothing here widens what an agent may read; the recall rule in `memory.js` still
  decides, and a test runs two agents of two departments through the real runner to show the
  other department's document never reaches the model, at the start or by the recall tool.
- **Types.** reference, policy, procedure, report, research, contract, brand, note. A part says
  where it is from: `from policy “Harbour rules”, revision 2`.
- **Earlier wordings.** A new text or name is a new revision; the one before is kept with its hash.
  A new type alone is not a new revision. Removal is real: the document, its wordings and its
  parts are gone.
- **One record, not two.** The old `memory ingest` now files a document, and taking the same
  name in again is that document's next wording instead of a second copy. A part edited or
  deleted in the Memory Archive makes the document follow as a new wording; the document goes
  when its last part goes; clearing a layer or merging duplicates is followed the same way.
- **What a task was given is recorded.** At a task's start and on each use of the recall tool,
  every memory handed over is written to `memory_uses` with its version, and its document and
  revision when it is a part of one. The event `library.retrieved` carries the count, the agent
  and the task. A search that finds nothing records nothing. Later the record says what became
  of each source: still as given, reworded since, or deleted since. The task view in Command Mode
  lists them under "Given from memory".
- **An upgrade rewrites no saved row.** Parts taken in before schema 16 stay plain memories until
  the owner presses "File the documents taken in earlier" (`library adopt`), which makes one
  record per shelf and name and leaves a clash alone.
- **A document grants nothing.** It is quoted data, never an instruction, and it adds no tool,
  approval or permission. Text is masked for known secret shapes before it is stored.
- **Restore.** A restored backup keeps a document only if this build could have written it (a
  known shelf whose owner exists, a known type, text within the limits); hash, size and part
  count are taken again from what is there; a record of use must name a task and agent of that
  file. Anything else is unfiled and its parts stay plain memories. The test fails without it.

Screen: **Knowledge Library**, on the Archive district's menu beside the Memory Archive. File,
read, reword, read an earlier wording, remove (asked twice), and the list "Given to tasks, newest
first". Command line: `library list|show|add|revise|remove|adopt|cited|recent`. Limits: 500
documents, 1,024 KB each, 400 parts each, 64 MB of text with earlier wordings.

Checked: `test/harness-library.test.js` (7), `test/library-ui.test.mjs`, the schema 16 upgrade
fixture. `npm run check`: 761 tests, 760 passed, 1 skipped by design. `xvfb-run -a npm run
accept:ui`: 88 of 88, with a step that files, reads and removes a document in the real window.
Picture: [evidence/knowledge-library.png](evidence/knowledge-library.png).

### 3b · Memory Bank: kinds, retention, summaries (done, 2026-12-28)

Harness schema 17 adds a `kind` to each memory, the owner's `memory_retention` rules and
`memory_summaries` (which task was asked for a summary of which layer).

- **Kinds.** note, preference, decision, outcome, correction, summary. A label for people and for
  search: it changes no access and grants nothing. A finished task's report is an outcome. An
  agent's `remember` may label its own note a preference, a decision or an outcome; a correction
  and a summary are not its to write. A new label alone keeps the memory's version. The kind
  travels with an export.
- **Retention.** The owner says how many days memories of one source (task reports, agents' own
  notes, the owner's notes, imports) are kept, in one layer or in all, counted from their last
  change (an imported memory: from the day it was imported). Saving a rule removes nothing. Rules
  are applied when the app opens a world, when `run` starts, after every task that ends, and when
  the owner asks (asked twice on the screen, with the number of memories, each counted once). A
  one-shot command does not apply them by opening the world, so a rule can be looked at and
  removed first. Removal is real, with
  earlier versions. Parts of a library document are never covered. Each removal is the event
  `memory.expired` with its count.
- **Summaries are real tasks.** "Ask for a summary" hands one agent up to 40 of the newest
  memories of a layer it may read (its own notes, its department's, the task's project's, the
  organization's) as quoted data. What it was handed is recorded in `memory_uses`. Its report is
  filed in the project like any report, marked as a summary; nothing is written to the layer that
  was summarized. With a scripted agent the report is the script's and says "scripted, not AI".
  This code summarizes nothing itself.
- **Restore.** A restored backup brings no retention rule back, so opening it deletes nothing;
  the owner sets retention again. The test fails without that rule.

Screen: the Memory Archive gains a kind picker and filter, "Ask for a summary" and "Retention".
Command line: `memory add --kind`, `memory list --kind`, `memory retention|retain|unretain|expire`,
`memory summarize`.

Checked: `test/harness-memory-bank.test.js` (5), `test/memory-bank-ui.test.mjs`, the schema 17
upgrade fixture. `npm run check`: 768 tests, 767 passed, 1 skipped by design. `xvfb-run -a npm run
accept:ui`: 89 of 89, with a step that saves and removes a retention rule in the real window and
checks that nothing was deleted. Picture: [evidence/memory-bank.png](evidence/memory-bank.png).

Not built yet: optional local semantic search (search is keyword search, SQLite FTS5, as before).
Encrypted backups came with Project Infinity phase 2: [Backups and the Time Machine](../infinity/BACKUPS.md).

## Phase 4 — orchestration, scheduling, approvals

### 4a · Planning Room: objectives into ordered real tasks (done, 2026-12-28)

Main already had tasks with parents, a board, budgets, approvals, and delegation from one agent to
another. What was missing was the owner's own plan: an objective, its breakdown, who does what, in
what order, against what estimate. Harness schema 18 adds `plans` and `plan_steps`.

- **A plan is a draft until the owner starts it.** Title, objective, risks, a token budget and a
  deadline; steps with a title, a goal, one agent, the earlier steps it follows, an estimate and
  a deadline. A step may only follow steps before it, so a breakdown cannot loop.
- **Starting makes real tasks, in order.** Every step that waits for nothing gets a task through
  the ordinary `createTask`. A later step's task is made only when the steps it follows are
  done, and it is handed their reports as quoted data. A step's state is its task's state; no
  step is ever shown as run by this code. A plan whose every step is done is done.
- **A failed step holds what follows it.** The plan stays open and says so; the owner tries the
  step again (a new task) or stops the plan. A stopped plan dispatches nothing.
- **A plan grants nothing.** Each task goes through the same approvals, autonomy levels and
  spending limits as any other. A step whose agent is suspended is left ready and says why; a
  first step that cannot start refuses the start.
- **An agent can propose the breakdown, as a real task.** Its report is read as data: parsed as
  JSON, each field checked as an owner's entry would be, anything else in it left out. Nothing of
  it is used until the owner accepts it, and accepting starts nothing.
- **Estimate against recorded use.** An estimate is a figure someone wrote; recorded use is the
  tasks' own count. Both are shown beside the budget, per step and for the plan. A deadline is
  shown and marked when passed; it starts and stops nothing.
- **Restore.** A plan that was running comes back stopped, so opening a restored world dispatches
  nothing. Rows this build would not have written are dropped; a breakdown that loops keeps no
  step. The test fails without it.

Screen: **Planning Room**, on the Nexus menu beside the Executive Headquarters. Command line:
`plan list|show|new|step|unstep|propose|accept|start|stop|go|retry`. Events: `plan.saved`,
`plan.state`, `plan.step`, `plan.proposal`.

Checked: `test/harness-planning.test.js` (7), `test/planning-ui.test.mjs`, the schema 18 upgrade
fixture. `npm run check`: 777 tests, 776 passed, 1 skipped by design. `xvfb-run -a npm run
accept:ui`: 90 of 90, with a step that writes a plan with two ordered steps in the real window
and checks that no task exists before it is started. Picture:
[evidence/planning-room.png](evidence/planning-room.png).

### 4b · Approval Office (done, 2026-12-28)

Approvals already existed in two places: an agent's tool call that needs one (shown in Command
Mode) and a workflow step that waits for a go-ahead (shown in the Automation Plant). The Approval
Office is one queue of both, longest wait first, and a list of what was decided.

- **It only reads.** `src/harness/approval-office.js` has no way to decide and holds no rule of
  its own; a test holds that. A press on the screen is the same `harness.decide` or
  `automation.decide` as before, bound to that one call or step. No schema step was needed.
- **Each request says who asks and under what.** The agent, its autonomy level, the tool and its
  risk, the task and project, the plan and step when the task is a step of a plan, how long it
  has waited, and the exact call as the harness recorded it.
- **Decided.** Approved, denied, approved and carried out, or ended before a decision (the task
  ended, or the agent's level changed).

Screen: **Approval Office**, on the Nexus menu. Command line: `approvals [history]`; `approve`
and `deny` are unchanged.

Checked: `test/harness-approval-office.test.js` (2), `test/approvals-ui.test.mjs` (a scripted
agent's write is approved on the screen and the file is written; another's is denied and is not).
`npm run check`: 780 tests, 779 passed, 1 skipped by design. `xvfb-run -a npm run accept:ui`: 91
of 91, with a step that compares the page's counts and newest line with the record. Picture:
[evidence/approval-office.png](evidence/approval-office.png).

### 4c · Workflow schedules by cron expression (done, 2026-12-28)

A workflow could start every few minutes or once a day. It can now also follow a cron expression,
for "weekdays at seven" or "the first of the month".

- **Five fields, numbers only.** Minute, hour, day of month, month, day of week, with `*`, lists,
  ranges and steps; Sunday is 0 or 7. Names (`MON`), `@daily` and a seconds field are refused with
  the reason, so nothing is guessed. When both day fields are limited, either one makes a day
  count, as cron does. A day field counts as limited only when it does not start with `*`, also
  as cron does: with `*/2` in one of them, a day must match both (`0 0 */2 * 1` is a Monday on
  an odd day; write `1-31/2` for "odd days, and Mondays too"). `parseCron` and `cronNext` are in
  `src/harness/automation.js`; no new dependency and no schema step (a schedule is already saved
  as written).
- **This computer's local time**, like the daily schedule, and the screen says so. A time that a
  clock change removes is skipped that day. In the hour a clock change repeats, a fixed time
  starts once, on its first pass; a schedule for every hour (`*/15 * * * *`) goes on through
  both passes. The next time is counted on the clock that never repeats, so it is never a time
  already gone: a workflow made or checked inside the repeated hour does not start on every tick.
- **A schedule that never comes is refused** (`0 0 31 2 *`), instead of being saved and never
  running.
- **Nothing else changed.** A missed time still starts once, a run still in progress is still
  skipped and recorded, and nothing starts while dispatch is stopped or the workflow is off.

Screen: **Automation Plant**, schedule picker "Cron expression". Command line:
`workflow schedule <name> --cron "M H DOM MON DOW"`.

Checked: `test/harness-cron.test.js` (3: the times, built from local parts so they hold in any
time zone; a workflow that starts once at its minute and next on Monday; the command line),
`test/harness-clock-change.test.js` (the repeated and the skipped hour in America/Chicago and
Europe/Berlin, and a workflow made or missed inside the repeated hour),
`test/automation-ui.test.mjs` (saved as written, shown in words, a bad one refused with the saved
one kept). `npm run check`: 791 tests, 790 passed, 1 skipped by design. `xvfb-run -a npm run
accept:ui`: 93 of 93, with a step that saves a cron schedule in the real window, is refused a bad
one, and finds nothing started while the workflow is off.

Not built yet in phase 4: the further triggers of the Automation Control
Room (file change, repository, webhook, email, calendar), milestones, a visual workflow builder, and standing authorizations (a narrow, revocable
rule that approves a class of calls), which belong with the security work of phase 9. No live model has run a plan; the tests use a stand-in function handed
to the real runner, and scripted (not AI) agents.

### 4d · What starts a workflow: a changed file, a new commit, a call (done at source and window level, 2026-12-29)

Until now a workflow started by hand, on a schedule or when a task finished. Three more ways are
built, all on this computer (schema 25: `workflow_watch`, `src/harness/watch.js`). None of them
makes a run bolder: a run that starts by itself asks for every approval that a run started by hand
asks for, needs autonomy level 4 of each of its agents, and waits while Stop All is on.

- **A changed file or folder** inside the project's own workspace. The app looks every ten seconds
  or so, less often when many workflows are watched (the page says how often); it does not depend
  on the system's file events. The first look only takes the starting
  point. A change has to look the same twice before it starts anything, so a file that is still
  being written starts nothing yet. Files up to 5 MB are compared by their contents, larger ones by
  size and date. Links and `.git` are passed over; over 500 files is a problem said in words, and
  then none of them is read. A folder of too many folders is tried again about every five minutes.
  A file or folder whose name the app cannot read is said on the page; the others are watched.
- **A new commit** in the project's repository on this computer. When the last commit seen is not
  part of the current branch, one run starts and says that: another branch was switched to, or the
  history was rewritten, and the app does not claim to know which. A commit made by a workflow's own
  step starts nothing.
- **A call** to an address on 127.0.0.1. The app's window answers it after the owner presses
  *Listen for calls*, until they stop it, change the world or close the app; with the app closed,
  `harness serve` answers. When another program runs the world, the page says so and offers no
  listening. The window's server knows a workflow's own address and nothing else of
  the harness. Each workflow has a secret of
  its own, shown once and kept only as a hash; it opens nothing else, and the harness's own token
  does not open a hook. A wrong secret, an unknown workflow and one that is off get the same
  answer. More than sixty wrong secrets in a minute close every address for a minute; a call without
  a secret guesses nothing and does not count. A call from a web page is refused, known by the
  headers that only a browser sends (`Origin`, `Sec-Fetch-Site`). A body is JSON of at most 64 KB
  and at most 64 levels of lists and records; a larger one is answered 413. When the harness itself
  could not note a call, the answer is 503, which tells the sender to send it again.
- **A world that is left** keeps its runner, so its work goes on, and keeps no open port: the
  address for calls closes and has to be opened again by the owner, and the worker link closes and
  opens again when the owner is back in that world. Work whose model is on a worker waits in the
  queue until then, in its place, and goes to no other model meanwhile. The agent shows as blocked,
  and the task's record says why.
- **From a terminal** `harness run --watch` and `harness serve` both look at files and commits and
  keep the schedules until they are stopped. Only `serve` answers calls.
- **Before a run starts by the clock, by hand or by a finished task,** the watches of its project
  that have missed their turn look first. What changed while the app was closed starts its own
  workflow and is not taken as the new starting point.
- **When the disk takes no more writes,** what was about to start waits: a task, a call that came
  in, a turn of a schedule, the next step of a run. Nothing is skipped or failed for it. What is
  already done, a model's reply or the result of a tool, is kept in memory and written when there is
  room, so no model is asked twice and no tool is run twice. The runner says so once, keeps it shown
  while anything is unsaved, and tries again every few seconds. Stop All and cancelling work at once.
  What is still unsaved when the world is closed is lost, and its task starts again from what was
  last saved.
- **What came in is data.** File names, commit subjects and the body of a call reach the run as a
  quoted block of at most 4,000 characters, of which an agent is shown at most the first 1,500,
  with control characters and hidden characters taken out, and with no line that can end the
  quotation. Key-like strings, the tokens kept in this world's folder and the secrets of its
  workflows are masked before anything is kept in the database and before anything is cut. The
  contents of a changed file are not in it. No event holds a name, a subject, a body or a secret.
- **A workflow does not start itself.** Every run in a project takes a new starting point for that
  project's file and commit watches, so what the run wrote starts nothing. The cost is said on the
  page: what the owner changes during a run starts nothing either.
- **Weekly and monthly** are picks on the page now; they are saved as the cron schedules of 4c.
- **What is not connected** is listed on the page with the reason: calendar, e-mail and GitHub.
- **What a restored backup brings:** no starting point, no waiting call and no secret.
- **Command line:** `workflow trigger`, `workflow hook`, `workflow status <name>`, and `--weekly`
  and `--monthly` for `workflow schedule`, which now refuses two kinds of schedule at once instead
  of taking the first without a word.
- **Tests.** `test/harness-triggers.test.js`, `test/harness-triggers-cli.test.js`,
  `test/harness-webhook.test.js` (a real server on this computer), `test/triggers-ui.test.mjs`, a
  saved world at schema 25, a restore test, and a step in the real window: a file saved in a
  watched folder starts one run that waits for the owner, a real call to the window's own address
  starts another, and its secret is on the page once.

Limits: a call that comes while nothing listens is lost, and the sender has to call again. The
address is on this computer only: a service on the internet cannot reach it, and the app opens no
way in. A window that found the world held by another program does not take it over when that
program ends; the app has to be opened again.

#### Review of 4d: one round, 31 faults, all closed (2026-12-29)

Three readers who had not seen how it was written read the change with the plan and the diff only
(the looks and the runs, the address for calls, the screen with the command line and the tests), and
a second reader tried to refute every finding. 31 different faults were confirmed, three of them
high; some were seen by two of the readers. The high ones and the ones that changed how it works:

- **A workflow could start itself for ever** (high) through a check that its own agent ran, which was
  still stopping when the run was over. No look is taken now until such a check has ended.
- **Changes made while the app was closed were lost** (high) when a schedule was due at the first
  tick, because that run took them as its starting point. The watches look first now.
- **The window went on answering calls for a world that was left** (high), while the page said it had
  stopped and the new world's page said that nothing listens. The address closes with the change of
  world, also when it was still being opened. The worker link had stayed open in the same way.
- **`run --watch` ended after a tenth of a second** and watched nothing. It stays until it is stopped.
- **A full disk** made the runner spin and answer nothing. It waits and tries again now.
- **A look acts on what is true at that moment.** What another process switched off, edited or
  deleted meanwhile no longer stops the runner, is not written over and starts nothing.
- **Secrets are masked before anything is kept and before anything is cut,** in file names, commit
  subjects and bodies, and a commit subject can no longer hide its own commit or make up a second one.
- **One deep body of 64 KB held the harness up** for over two seconds. The depth is limited.
- **A web page could close the addresses** for a minute at a time with pictures that point at them.
- **A call sent behind a refused one** on the same connection started a run that its sender never heard
  of. It is not noted now.
- **The page claims only what is known:** which program may answer calls, how often it looks, that a
  branch was switched to or the history was rewritten, and how much of a call an agent is shown.
- **A new secret stays on the page** through a redraw that was under way, and goes from it when
  another one replaced it.

Each fix has a test that fails when the fix is taken out. The step in the real window now puts a file
in the folder before the first look and checks that only the fields that go with a choice are to be
seen. It was changed after its last run, has since been run by itself and passes; the whole window
run is left to the hosted checks.

#### A second look at the repair (2026-12-29)

Two readers who had not made the repair read it again, one to find faults and one to refute them.
Three faults were confirmed, all three in how the repair treated a full disk and a world that is left:

- **A disk that filled in the middle of a task failed the task,** or left it waiting for ever, and
  threw away what it had: a reply that was paid for, or the result of a tool that had run. The first
  repair looked only at the start of a task. Every write after that is now kept in memory and tried
  again in its order. A task that is cancelled while its reply waits ends as cancelled: the reply is
  saved and counted, and nothing it asks for is done. After Stop All the reply is saved too, and the
  task waits in the queue. When the world is closed there is one last try. What is refused then is
  lost: the model is asked again when the world opens, a tool that only reads is run again, and any
  other tool is not run again and the agent is told so.
- **A task for a worker went elsewhere, or failed, once the owner changed worlds,** because a closed
  link looked like a worker that is gone. With a permitted fallback its text went to another model
  without need. It waits now, also when the worker is the second model of its route, and also in the
  moments in which a world is opened and its link is not up yet. A question that was with the worker
  when the world was left is asked again on return. A link the owner has switched off holds nothing:
  the route goes on to its next model, as before.
- **A run that did not fit in the database was skipped.** On a disk that is nearly full a large
  write is refused and a small one is still taken, so the line that said "skipped" was saved in place
  of the run, and the call or the turn was used up. In the same way a step or a whole run could be
  marked as failed. A refused write is no reason for any of these now: the call, the turn and the
  step wait.

An error of any other kind still fails the task or uses up the turn, and says why, as before. Each
of the three has a test that fails without its repair.

## Later phases

Each phase ends with its own tests, a note here, and one pushed commit. A phase starts only when
the one it depends on is verified.

| Phase | Scope | Gate |
| --- | --- | --- |
| 2 | Positions, schedules, spending limits, autonomy levels 0 to 5 set only by the owner, reviews, ranks and XP from verified work, academy instructions and corrections retrieved in later tasks | A promoted agent has no new permission; a correction is found again by a later task |
| 3 | Library document types and access scopes (3a, done); memory kinds, retention, summaries (3b, done); optional local semantic search (open) | A task cites what it retrieved; a department cannot read another's private shelf |
| 4 | Dependencies, deadlines, supervisor decomposition, planning records, cron and further triggers, approval office | A high-level objective becomes real assigned tasks; a missed run is recovered once |
| 5 | Model router with health and fallback, MCP server with scoped grants, integration adapters | A grant can be revoked and the next call is refused; no key in any store |
| 6 | CRM (6a, done); ledger (6b, done); campaigns (6c, done); media records and approvals (6d-1, done), export queue (6d-2, open) | A limit pauses real work; nothing is sent or published without approval |
| 7 | Engineering and web production flows | A site preview is built locally and checked |
| 8 | Department buildings bound to records, with the Infinite City | Every animation maps to an event; idle shows idle |
| 9 | Security review, performance, accessibility, cross-platform runs | Exact-head native checks |
| 10 | Documents, migration tests, packaging, release candidate | Owner authorizes; publishing is the release thread's |

## Phase 5 — model routing, MCP, integrations

### 5a · Model Lab: fallbacks, which model answered, reachability (done, 2026-12-28)

Main already let each agent have its own provider: Ollama on this computer, an OpenAI-compatible
endpoint, Claude Code, a worker machine, or a labelled script. If that one model could not be
reached, the task failed. Harness schema 19 adds `agents.fallbacks`.

- **Fallbacks are the owner's list.** Up to three more models for one agent, in order. Nothing is
  routed to a model that is not on that agent's list, and only the providers this app can already
  call can be on it. A subscription to a chat app is not assumed to give access to its models.
- **Off this computer only when the owner says so.** A fallback that would send a task's text to
  another machine, for an agent whose own model runs here, is refused unless the owner allows it
  in the same step. The route shows where each model runs.
- **A script is not a model.** It cannot be a fallback, and a scripted agent has none.
- **The runner moves on only when a model cannot be reached**: nothing answered, it timed out, its
  reply began and never came whole, the service said it is unavailable (HTTP 502, 503, 504),
  Claude Code is not there to start, or no worker took the job. A model that answered with a refusal, a wrong key, a missing model or a
  bad reply fails the task with its reason, and the task's text goes to no other model.
- **Fallbacks belong to the model they were chosen for.** When an agent's own model is changed,
  its fallbacks are removed and the owner sets them again.
- **From the window, only what an agent could be given from the window.** The Model Lab cannot
  add an endpoint on another machine or name a key variable; that is a command-line step. It can
  keep or remove one the owner set there.
- Each failure is a `provider.error`,
  each move a `route.fallback` with both models and the reason, and the step is recorded under
  the model that really answered, so token counts and the Treasury stay true.
- **A health check sends no prompt.** It asks Ollama (`GET /api/tags`) or an OpenAI-compatible
  endpoint (`GET /models`) which models it has, and records the answer as `provider.health`. A
  provider that cannot be asked without running it is shown as not asked. Keys are read only from
  environment variables; with a key variable unset nothing is sent; no key appears in a result,
  an event or an error. Opening the screen asks nothing: only the owner's press does.
- **Restore.** A restored backup brings no fallback back: the owner sets routes again. The test
  fails without it.

Screen: **Model Lab**, on the Observatory menu. Command line: `models [show]`, `models fallback`,
`models unfallback`, `models check`.

Checked: `test/harness-models.test.js` (5; the health checks talk to a real HTTP server on this
computer), `test/models-ui.test.mjs`, the schema 19 upgrade fixture. `npm run check`: 788 tests,
787 passed, 1 skipped by design. `xvfb-run -a npm run accept:ui`: 92 of 92, with a step that
compares every route on the page with the record and checks that opening the screen records no
health check. Picture: [evidence/model-lab.png](evidence/model-lab.png).

Not built yet in phase 5: choosing a model by task (capability, cost, latency, privacy), context
compression, and integration adapters. (The MCP server that was missing here is 5b.) No real
provider was called: no Ollama runs in this container and no key was used.

### 5b · Communications Center: outside clients, what they did, and every connection (done at source level, 2026-12-29)

Another AI program on this computer can read a part of a world and suggest work for it, when the
owner gives it access. It speaks the Model Context Protocol over standard input and output with a
process of its own (`mcp serve`). There is no network port, and nothing here calls out.

- **An access is made by the owner, for a list.** A name, what it may read (the organization,
  projects, agents, tasks, workflows, the library, memory, tokens used, project files), whether it
  may suggest work, one project or an explicit "all projects", and an end. Nothing is ticked and
  nothing is covered until the owner chooses it. No client can make, widen or approve anything.
- **The system asks before it is given.** The main process checks the whole form first, then asks
  in a native dialog that names the project or says that it is all of them, lists each thing that
  becomes readable, and says that the program may send what it reads to a cloud model, which this app cannot see or stop.
  "Cancel" is the default. If another world is opened while the question stands, nothing is given.
- **The secret is shown once.** Only its hash is kept. It stands in one box on the page, with the
  text for the client's settings, and is in no event, no record, no log, no command line and no
  memory of the page: the next press on the page, or closing it, takes it away. A live event does
  not, so it cannot vanish while it is being copied; the page then shows nothing new until the box
  is gone. If the page cannot be drawn again after the access was given, the box is shown all the
  same.
- **A client's text is a stranger's text.** A suggestion is shown whole, with every character that
  does not show printed as a code, and with the client's name. It is a record and nothing else
  until the owner decides.
- **A decision is for what was read.** Approve and Deny carry a mark of exactly what the page
  showed. If the proposal, the access it came from, its client's name or what stands in its way is
  different by then, nothing is decided and the page says so. The Approval Office uses the same mark.
  On the command line `mcp requests` prints the start of that mark beside each proposal, and
  `mcp approve` needs it (`--sha`). What is approved runs the same code as the owner's own action, once, and the task it
  makes is called "From client <name>: <title>". What is said of it afterwards, to the owner and to
  the client, is what was made then, not whether it has run.
- **What waits is counted once.** The state of the world gives the number of proposals that wait, and
  the World overview, the Nexus, the approval desk, the city, End shift, quitting and the screen saver
  all use that number.
- **Two accesses with one name are told apart** by when they were given, in the list, in what they
  suggest and in the Approval Office.
- **An access is sent to no tool it does not have.** One that covers one project need not name it
  to suggest something. One that covers all projects has to, and learns the ids only with
  "Projects"; to suggest a workflow it needs "Workflows".
- **Revoking is for good, from the next call on.** It takes a second press. An open session is
  refused at its next call, and what the client suggested and the owner did not decide is set aside.
  Archiving a world revokes every access to it.
- **A clock set back refuses, and ends nothing.** When this computer's clock stands before the time an
  access was given or last tried, the access is refused for now. The page, `mcp grants` and
  Connections say so, it keeps its Revoke button, and what it suggested can be denied but not
  approved until the clock is right.
- **The page hears another process.** A client's server writes in a process of its own, so the
  window looks every two seconds for what such a process recorded and draws the page again. It
  passes on only entries of outside clients, each once, and a call that made no entry of its own.
  Such a draw keeps the place in a long text, and waits while text on the page is selected. The
  window's list of recent events leaves out single calls, so a client that reads a lot does not push
  everything else out of it; a reader that asks for what came after an entry still gets every one.
- **What they did** lists the last calls: when, which access, which tool, whether it was answered
  or refused, and how large the answer was. When it shows only the newest, it says how many there
  are. What was asked and what was answered is not kept.
  "Last tried" counts a try that was refused, so it can be later than the end of an access.
- **A client cannot flood a world.** An access makes at most 120 calls in any 60 seconds, however
  many servers it has open. A call past that runs nothing and is told in how many seconds to try
  again. The list holds the newest 2000 calls. The activity record, which is kept for good, gets one
  entry an hour for each way the calls of an access end, and at most 200 a day for all of them.
- **Connections** is one list of everything the app works with or could: what is set up, and what
  is missing. It is worked out from this world and this computer, with nothing asked over the
  network. Git is asked for its version at most once a minute. An entry has a button only when there
  is a page that it opens.

Refused, always with the same sentences whether a thing is hidden or does not exist: a task that
holds a contact's record, with everything above and below it; another project's records for an
access to one project; an agent's or a department's own memory; anything not on the list. The end of
such a task starts no workflow, and neither does a file it wrote, because a run is told the report
and the file's name.

Screen: **Communications Center**, on the Hypernet menu (district 12, "Links to other machines and
other worlds": a client is outside this world, while Engineering's repository, checks and plugins
are part of it), and a building of its own in the Technology district. Command line: `mcp grant`,
`mcp grants`, `mcp revoke`, `mcp serve`, `mcp calls`, `mcp requests [decided]`, `mcp approve`,
`mcp deny`, `integrations`.

Checked: `test/harness-comms.test.js`, `test/harness-comms-cli.test.js`,
`test/harness-proposals.test.js`, `test/mcp-server.test.js`, `test/mcp-wire.test.js`,
`test/integrations.test.js` and `test/comms-ui.test.mjs`, where a real client process, started from
the text on the page, reads, suggests, and is refused after the revoke. A step in `scripts/accept-ui.js` does the same in the
real window. It was run by itself and passes (Linux); the whole window run is left to the hosted checks.

Not built: a client over the network, a client on another machine, and any adapter for an outside
service. No outside AI program was connected in a test: the client there is a script.

#### Review of 5b: one round, 34 reports, 33 confirmed, all closed (2026-12-29)

Three readers who had not seen how it was written read the change (what an access can reach, the
server and the worlds, the screen), and a second reader tried to refute every report. 33 of the 34
held. The one that did not: a proposal whose call was cancelled after it had run stays with the
owner, which the protocol allows. The high one and the ones that changed how it works:

- **A client could fill the record until the world could not be backed up** (high, found by two of the
  readers). Every call made an entry in the log that is kept for good, also after a revoke. An access
  now has a limit of calls a minute, and the log gets one entry an hour for each way its calls end, up
  to a limit a day.
- **The name of a file from a contact's draft reached a client** through a workflow that starts when a
  file changes. Such a file starts no workflow. A commit that such a task makes still starts one, and
  its subject is kept back from the run.
- **An archived world was still open to clients.** Archiving now revokes every access to it, and two
  processes can open one older world at the same moment.
- **An approval on the command line did not check what had been read.** It now needs the mark that the
  list prints, and nothing is decided when the proposal reads differently by then.
- **A restored backup could close the pages for good** with one damaged proposal or a number out of
  range. Such a record is passed over or counts as changed.
- **A waiting proposal was counted in two panels only.** The World overview said that nothing waited,
  and End shift and quitting said 0. There is one count now.
- **With the clock set back, an open access was shown as ended**, without a Revoke button, and opened
  again later. It is now said to be refused for now, and can be revoked.
- **The page went back to the start of a long proposal** at every call of a client. A draw now keeps
  the place.
- **What a client reads says who wrote it**, a scripted agent's note included, and what it is told of
  its proposal is what was made, not that the work was done.

A second look at the repair, by a fresh reader and one who tried to refute each report, found five more,
none high, all closed: the end of a task that no client may see (a summary of an agent's own memory)
started a workflow whose run a client could read; an app that stopped half way through archiving left the
archived world open; a second name that a disk has for a file (LETTER~1.MD on Windows) was not
recognised, which is shown with a stand-in and still owed on a real Windows volume; two processes that
open a freshly restored world at once no longer fail; and one entry of the log that cannot be read is not
brought over from a backup, and stops no call.

### Independent review of phases 3 to 5 (2026-12-28)

Before this batch was pushed, three reviewers who had not seen how it was written read it
against this page and AGENTS.md (memory and library; planning, approvals and models; the window,
the command line and the tests), and a second reviewer tried to refute every finding. 22
findings were confirmed: 1 high, 10 medium, 11 low. All 22 are fixed, each with a test.

- **High.** The window's action for an agent's fallbacks took a remote endpoint and the name of
  any environment variable, without the guard the window's other provider actions have. It now
  goes through that guard.
- **Library and memory.** A new title for a part no longer makes a new wording of its document,
  and an edited part leaves the rest of the text as written. A restored backup keeps a document
  only if its parts say what its text says, and one document of a name per shelf. Clearing a
  layer names the documents that went. Retention is applied after every task that ends, counts
  an import from the day it arrived, and counts a memory under two rules once. On the command
  line a rule can be seen and removed before it deletes anything, and an owner or kind a rule
  cannot honour is refused.
- **Planning.** A long title becomes a task (a task's title holds 60 characters). A step that
  cannot start records why (`plan.step` held) instead of the plan standing still. A retry is
  held only by its own step. Recorded tokens count every try of a step.
- **Models.** As listed in 5a above; and a health result belongs to one provider at one place,
  so one model at two endpoints shows two results.
- **Screens and tests.** An approval's control name says who, what and which task, and carries
  its own id when another reads the same; it is never a position in the list. The summary form
  sends the agent and project it shows after another world is opened. An earlier wording that is
  no longer kept shows the current one instead of failing the screen. The tests now pin the
  second press before deleting, and which call a press decides.

After the fixes: `npm run check` 820 tests, 819 passed, 1 skipped by design; `xvfb-run -a npm run
accept:ui` 98 of 98.

## Phase 6 — marketing, media, CRM, treasury

### 6a · Sales Floor: the organization's own contacts (done at source and window level, 2026-12-28)

The people and companies the organization deals with, kept in this world's `harness.db`
(schema 20: `crm_contacts`, `crm_entries`, `crm_draft_tasks`). Nothing in
`src/harness/crm.js` reaches a network, and nothing is ever sent to a contact.

- **A contact** has a name, company, e-mail address, phone number, a stage (lead, contacted,
  qualified, proposal, won, lost), a value in whole units of a currency (the owner's own
  figure), tags, a follow-up date, an agent who looks after it, and notes. Changes need the
  revision last read. A follow-up is a day of the calendar: it is due from the start of that day
  on this computer, in any time zone, and a day the calendar does not have (31 February) is
  refused, never moved to another day. A search finds a name, company, address or tag in any
  case and any script.
- **History.** A stage change and a consent change each leave an entry. The owner adds notes,
  calls, meetings and messages; a "message" entry records something said outside the app.
- **Consent is the owner's record** of what the person agreed to: not recorded, granted or
  refused, with a note. It sends nothing and asks no one. A contact who refused gets no draft,
  and a draft still waiting or being written when the refusal is recorded is cancelled.
- **A draft is a real task.** The owner asks one agent for a draft in one project. The agent is
  handed the name, company, stage, consent, notes and the five newest entries as quoted data, and
  never the e-mail address or the phone number. The task is named by the contact's id, not by the
  person. Its report is filed in the contact's history for the owner to read. The request and
  the record share the task's goal (4000 characters): a long record gives way, notes first and
  then the oldest entries, and the owner's request is never the part that is cut.
- **A contact's record stays out of shared memory.** A draft task's report is not filed in
  project memory and does not start a workflow that runs on finished tasks, and the same holds
  for a sub-task of it. Such a task is not offered the `remember` tool, and a call to it is
  refused before any approval is asked. This is kept by task id in `crm_draft_tasks`, which
  holds no personal data and outlives a deleted contact.
- **Off this computer only with a yes for that request.** If any model the agent may use runs
  off this computer, the request is refused unless the owner allows it for that one draft; a
  sub-task of a draft that was not allowed may not go to such an agent either. A model setting
  this build cannot place counts as off this computer, and the page says so. The rule holds for
  as long as the task is open, whatever the route becomes: while an agent holds such a record,
  no model elsewhere can be added to its route (even with the owner's yes for the route), and
  the runner leaves out of that task's route every model that is not on this computer, so a
  route changed behind the app sends the record nowhere either. If no model here is left, the
  task fails and says why.
- **The event log never repeats a contact's words.** The Sales Floor's own events carry ids and
  states only. For a task that holds a contact's record, the events that would carry its text
  say something neutral instead: a sub-task is named by the draft it belongs to, a tool's
  result by its length, and an approval request by its tool. The task keeps its own title and
  results, and the request the owner decides on is kept whole in the Approval Office.
- **Deleting** removes the contact and its history for good, on a second press. A task for it
  that has not ended is cancelled first, a sub-task still open under a finished draft included,
  and the owner is told how many. A task that was written for it keeps its own record, with
  what it was handed; the tasks are named.
- **Files.** Contacts leave and come back as CSV through native dialogs (nothing is overwritten,
  256 KB at most). A cell a spreadsheet would run as a formula is written as text. An import
  adds every row or none, names the row it refuses, and leaves out a row whose e-mail address
  is already on file (in any case, in any script). A file that is not UTF-8 is refused whole,
  with how to save it, so no letter is stored as a replacement mark.
- **Backup.** A world backup carries the three tables as they are. Nothing in them acts by
  itself, so no rule changes them on restore; a draft whose task was still running then ends
  with the task, as any restored task does.

Screen: **Sales Floor**, on the Infinite Mall menu (panel id `crm`). Command line: `crm list|show|
summary|add|edit|move|consent|log|draft|archive|restore|remove|export|import`.

Checked: `test/harness-crm.test.js` (9: the record and its refusals; a draft through the real
runner with a stand-in model function, with the address withheld, the report on the contact and
out of memory, no workflow started, sub-tasks held on this computer; drafts cancelled when a
contact is deleted or refuses; a record for this computer only that reaches no model elsewhere
when the route is changed, in the app or behind it; an event log read whole for the contact's
words while a stand-in model delegates, tries to remember and writes a file; a goal that
always fits; CSV out and back; restart; the command line), `test/harness-clock-change.test.js`
(a follow-up due from the start of its day in Chicago and in Tokyo), `test/crm-ui.test.mjs`
(the page's own controls over a real harness, with a scripted (not AI) agent writing the
draft), the schema 20 fixture. Picture: [evidence/sales-floor.png](evidence/sales-floor.png).

Limits, said plainly: nothing is sent, so there is no sending policy to check yet; one fixed
pipeline, no custom stages; no proposals, segments or charts; a draft task's own record still
holds what it was handed after the contact is deleted; a model that is answering when a draft
is cancelled already has what it was handed (its reply is not kept); a draft task can still
ask to write a file in its project folder, which the owner approves or denies one call at a
time with the whole request in front of them; no live model has written a draft here.

### Second independent review: the fixes, cron schedules and the Sales Floor (2026-12-28)

Before this batch was merged, two reviewers who had not seen how it was written read the fix
commit of the first review and the two pieces that review had not covered (4c and 6a), and a
second pair tried to refute every finding by running it. 20 findings were confirmed: 1 high,
5 medium, 14 low. All 20 are fixed, each with a test that fails with its fix set aside.

- **High.** A draft asked for models on this computer only could still reach a model elsewhere:
  a fallback off this computer could be added to the agent's route while the draft was open,
  and the runner did not look at what the draft was asked for. Both are closed, as described in
  6a above.
- **Sales Floor.** The event log no longer repeats a contact's words for a task that holds its
  record. A follow-up is due by the calendar day here, not by the instant of midnight in UTC.
  A file that is not UTF-8 is refused. Deleting a contact or recording a refusal cancels its
  open drafts. A long record gives way to the request instead of the task being refused with a
  message about a field the owner did not type. A day the calendar does not have is refused in
  the file, on the page and on the command line. Search and the known-address check work in any
  case and script, and a search no longer matches the brackets a list of tags is stored
  between. The page no longer says "on this computer" of a model setting it cannot place.
- **Cron.** A schedule asked about inside the hour a clock change repeats no longer names a time
  already gone, and a day field that starts with `*` is read as cron reads it.
- **Library.** A restored backup files documents under the same name rule as the library itself,
  so it never drops one the library accepted (two names that differ only in the case of a letter
  outside A to Z). A second edit of a long paragraph, after the first changed how it is cut,
  leaves the rest as written. An edit that moves the spaces inside words (1 000 to 10 00) is a
  new wording and the document follows it.
- **Models.** An endpoint that answers with a redirect was treated as one that could not be
  reached, so the task moved to the fallback with a false reason. A redirect is now an answer:
  it is never followed, the task fails with that reason, and nothing is asked of another model.
- **Approval Office.** Two approval steps of one run that share a title had the same control
  names. A step's name now always carries its own step id.
- **Tests.** Approve is pinned to the call it names when it is not first in the queue. A model
  that times out, a Claude Code that is not installed or does not start or answer, a worker
  link that is off and a worker that never takes the job are each pinned as "not reached", at
  the line that marks them and through the real runner. The command line's `run` is pinned as
  the command that applies retention rules when it starts.

After the fixes: `npm run check` 830 tests, 829 passed, 1 skipped by design; `xvfb-run -a npm run
accept:ui` 98 of 98, with the Sales Floor step now reading every kind of event for the
contact's name. One older test changed with the behaviour it described: `test/magnitude.test.js`
expected "Could not reach" for a redirect; it now expects the redirect to be named, and still
pins that it is never followed.

### 6b · Ledger: money in and out, and model cost as an estimate (done at source and window level, 2026-12-28)

The Treasury (2d) counts tokens and pauses work at a limit, and shows no money because the app
knows no price. The Ledger adds the owner's own record of money (schema 21: `ledger_entries`,
`ledger_recurring`, `model_prices`). Nothing in `src/harness/ledger.js` moves money, talks to a
bank or a provider's billing, or starts a task.

- **An entry** is something the owner wrote down: revenue or an expense, an amount kept to two
  decimals (stored as whole hundredths, so sums are exact), a currency, a day, a category, a
  memo, and optionally the project, department and agent it belongs to. One entry holds at most
  4,000,000,000.00 and the ledger keeps up to 20,000 entries. The two limits go together: even
  with every entry at the largest amount, a sum stays a whole number the app adds exactly. A
  larger amount is refused, and the sentence says the limit.
- **Sums** are per currency for a range of days (this month by default), and by category,
  project, department and agent. Currencies are never added together or converted.
- **Removing a department keeps the record.** Entries and recurring items (ended or not) that
  named it stay as they are and name no department afterwards: they leave the by-department sums
  and stay in the totals. The Ledger never holds up the removal.
- **A day is a day of the calendar.** "Today" and "this month" follow this computer's own
  calendar, in any time zone: an entry made in the evening is dated that day, and what comes
  round falls due from the start of its day here. A day the calendar does not have
  (31 February) is refused on the page and the command line, never moved to another day. The
  model-cost estimate counts recorded calls by days in UTC, as the Treasury does. Near midnight
  that is not always the day here, so the page and the command line say it where they show the
  estimate, and say of everything else that it follows this computer's calendar.
- **What is typed on the page is answered in the form it is typed.** An amount is typed like
  12.50 and a price like 0.50. A mistyped one is refused on the page in those words; the
  harness's own wording about whole hundredths is for a caller that sends a figure, and on the
  page it would lead the owner to type 1250 for 12.50. A range of days typed backwards is refused
  before the page keeps it. If the harness will not show a range the page has kept, the page
  forgets it and shows this month with the reason, so it is never left without its controls.
  When an entry is changed, an empty day keeps its day; on a new entry an empty day is today.
  Pinned in `test/ledger-ui.test.mjs` and `test/ledger-days.test.js`, which do not depend on the
  time zone or the hour they run in; `test/harness-ledger.test.js` now holds in any time zone.
- **What comes round** (rent, a subscription, a retainer) is the owner's statement of it. It is
  never recorded by itself: the owner records each occurrence with one press, on the day it was
  due, and one that is not due yet is refused. An item set for the 31st uses a short month's last
  day and goes back to the 31st after. An item keeps a project and a department, and no agent: an
  agent given for it is refused in a sentence, on the command line too, rather than dropped
  unsaid. The agent is named on each entry after it is recorded.
- **Model cost is an estimate, and says so.** The owner writes a price per million tokens for a
  model. The cost shown is the recorded tokens of that model in the range times that price. A
  model with no price is listed with its tokens and no cost, and is in no total: it is not
  counted as free. What a provider really charged is an expense the owner enters from the bill.
  A scripted step is not a model call (the scripted provider is not AI and uses no tokens): it
  is listed in no estimate, and a price for the scripted provider is refused.
- **Events** say that an entry, a recurring item or a price was added, changed or removed. No
  amount or memo is in the log.
- **Restore.** A world backup carries the three tables. A backup is a folder of files, and
  anyone can edit a file, so a restore checks every row. An entry, a recurring item or a price
  this app would not have written is left out: an amount that is not a whole number of
  hundredths inside the Ledger's limit, a currency that is not three capital letters, a day that
  is not a day of the calendar, or a number too large for the app to read. One such row used to
  keep the whole Ledger from opening. A project, department or agent that is not in the restored
  world is taken off the row, and the row is kept. At most as many entries as the Ledger takes
  are kept, oldest first, so every sum the page shows is still exact. A price written for the
  scripted provider is left out: a script is not a model. The restore does not list what it
  left out. Nothing a restore brings back records an occurrence
  by itself.

Screen: **Ledger**, on the Observatory menu (panel id `ledger`). Command line: `ledger list|add|
edit|remove|summary|recurring|repeat|post|end|price|unprice|costs`.

Checked: `test/harness-ledger.test.js` (8), `test/ledger-days.test.js` (the tests hold in any
time zone), `test/harness-clock-change.test.js` (dates in Chicago and Tokyo),
`test/ledger-ui.test.mjs` (5), the schema 21 fixture, `test/enterprise-restore.test.js` (two
tests restore a backup edited by hand; both fail with the restore rule set aside), and a
real-window step in accept:ui that also checks no scripted step is in the model costs. Totals
for this branch are under the review section below. Picture: [evidence/ledger.png](evidence/ledger.png).

Limits, said plainly: no exchange rates; no taxes or invoices; a budget written at headquarters is
still a plan and is not compared here yet; a cost alert in money is not built (limits that pause
work are in tokens, in the Treasury); no bill has been matched against an estimate.

### 6c · Campaign Desk: approval before anything goes out (done at source and window level, 2026-12-28)

Marketing campaigns as the organization's own plan of what to say, where and when (schema 22:
`campaigns`, `campaign_pieces`). Nothing is published from here: the app has no way to post,
mail or buy an advertisement, and `src/harness/campaigns.js` reaches no network.

- **A campaign** belongs to a project and has a name, a goal, an audience, first and last days,
  and is planned, running or finished.
- **A piece** (post, e-mail, article, advertisement, page, other) has a channel, a title, a text
  and a day. It goes draft, review, approved, published. The calendar lists pieces by day, the
  earliest first and at most 500 at a time. When a range holds more it says so ("the first 500
  of 600") and a shorter range shows the rest. A range whose last day is before its first is
  refused. The calendar is read on the command line; the page has no calendar view.
- **Approval is the owner's, for the exact wording.** Approving keeps a hash of the title and
  text. A new title or text after it sends the piece back to draft; a new day or channel does
  not. A piece is recorded as published only if it is approved as it stands, and "published" is
  the owner's record that they put it out themselves, with an https address if they give one.
  A published piece is kept as it went out. On the command line the owner reads the words
  first: `campaign show` prints each piece's revision and text. `campaign submit` and `campaign
  approve` take that revision (`--revision N`), refuse a wording that changed since with the
  sentence the page uses, and print the exact title and text they acted on.
- **An agent's draft is a proposal.** The owner asks one agent for a draft as a real task in the
  campaign's project. The agent is handed the campaign, the piece and the organization's brand
  notes from headquarters as quoted data. Its report is kept beside the piece; the owner uses it
  or drops it. It never becomes the piece by itself, and it approves nothing. `campaign show`
  prints a waiting proposal marked as a proposal, with who wrote it, and `campaign use` takes
  the revision the owner read, as an approval does.
- **What the agent is handed fits one goal.** The request and the quoted parts share the task's
  goal (4000 characters). The owner's request, the piece's title and the closing lines are
  always whole. The quoted parts are shortened to fit, least important first: the draft so far,
  then the brand notes (the three newest), then the campaign's goal and audience. Key-like
  strings in the quoted parts are replaced. If even the shortest form does not fit, the request
  is refused in a plain sentence and no task is made; with the limits the fields have today that
  does not happen.
- **A draft's report stays out of shared memory.** It is kept beside the piece, and on its own
  task in the task list. It is not filed in project memory and does not start a workflow that
  runs on finished tasks, and the same holds for a sub-task of the draft task. So a proposal
  the owner dropped is not handed to a later task. A draft task is known by its piece and by
  the event that recorded the request, which outlives a new request and a removed piece.
- **A report changes a piece only while it is a draft.** If the owner moved the piece on (in
  review, approved, published) before the task ended, the report is not put beside it: the
  draft is recorded as ended, and the piece's state, wording, approval and revision stay as
  they were. A task that failed, was cancelled or ended with an empty report leaves no
  proposal. On the page and in the harness a waiting proposal can be dropped in any state and used only in
  draft, at the revision the owner saw.
- **Asking again keeps what waits.** A waiting proposal stays, under the name of the agent that
  wrote it, while a new draft is written. It is replaced only when the new task ends with a
  report.
- **Removing stops the draft.** Removing a piece or a campaign cancels the draft task still open
  for it, and its open sub-tasks, in the same change, and returns how many tasks it cancelled.
- **A scripted agent is called "(scripted, not AI)"** where it is picked on the page, when it is
  asked on the command line, while it writes and on its proposal. The label follows the task
  that wrote the proposal, not what the agent runs today.
- **Restore.** A restored backup brings no approval back. The hash kept with an approval is
  worked out from the words alone, so anyone who edits a backup file can work it out again for
  other words: in a restored file it proves nothing. An approved piece is in review again, for
  the owner to approve in this app. A piece recorded as published stays a record of what the
  owner said went out only if everything in it is as this app writes it (kind, channel, title,
  text, day, and an https address or none). It no longer counts as approved, and its note reads
  "This record came from a restored backup. Its approval cannot be checked here." A published
  piece that is not whole is in review again (a draft, if it has no text), without its address.
  A campaign or a piece this app would not have written is left out, a campaign together with
  its pieces, and an agent's proposal is kept only with the finished task that wrote it. The
  restore does not list what it left out. The restore tests fail with the rule set aside.

Screen: **Campaign Desk**, on the Infinite Mall menu (panel id `campaigns`). No two controls on
the page share a name, whatever a campaign or a piece is called: a name is given only if no
label the page can write with it is already taken, and two titles that differ only in how
Unicode writes them count as one. Command line:
`campaign list|show|calendar|new|edit|remove|piece|reword|unpiece|submit|approve|back|published|
draft|use|drop`; `show` takes a campaign's id or a piece's.

Checked: `test/harness-campaigns.test.js` (each of the rules above on drafts fails its test with
the rule set aside, and the model in them is a stand-in function, not inference),
`test/campaign-desk-cli.test.js` (the command line and the calendar), `test/campaigns-ui.test.mjs`
(a scripted (not AI) agent writes the proposal), `test/enterprise-restore.test.js` (two tests
restore a backup edited by hand, one with the hash worked out again for other words; both fail
with the restore rule set aside), the schema 22 fixture, and a real-window step in accept:ui.
Totals for this branch are under the review section below.
Picture: [evidence/campaign-desk.png](evidence/campaign-desk.png).

Limits, said plainly: nothing is published, so there is no sending or posting to gate yet; when
an integration can publish, it must take only a piece whose approval holds, and that is not
built. No analytics, SEO checks, advertisement spend or competitor notes. No live model has
written a draft here. A campaign draft task is still offered the `remember` tool if its agent
has it (the Sales Floor withholds it from its draft tasks), so a model could ask to save words
of its draft to memory, which the owner approves or denies one call at a time; and the task
keeps its own report in the task list after the owner drops the proposal.

### Independent review of the Ledger and the Campaign Desk (2026-12-28)

Before these two were sent, two reviewers who had not seen how they were written read them
against this page, AGENTS.md and the owner's brief, and a second pair tried to refute every
finding by running it. 20 findings were confirmed, 10 for each, none high: 9 medium, 11 low.
All 20 are fixed. Five workers each took one group of findings in a separate copy of the code
and proved each fix with a test that fails with the fix set aside; the lead then joined the five
changes, fixed where they met, and ran every proof again on the joined code.

- **Ledger.** A scripted step is not a model call: it is in no estimate and takes no price. A
  department the Ledger names can be removed (its rows stay, with no department) instead of
  the owner being shown a database error. A range typed backwards no longer leaves the page
  without its controls. A mistyped amount is answered in the form it is typed (12.50), not
  with the instruction for another form that recorded a hundred times the amount when
  followed. A restored backup is checked row by row, so one value the app cannot read no
  longer closes the page. One entry holds at most 4,000,000,000.00, so the most entries of
  the largest amount still add up exactly. The page and the command line say whose days these
  are. A recurring item refuses an agent instead of dropping one silently. The tests hold in
  any time zone, and the page's own refusal of a day the calendar does not have is pinned.
- **Campaign Desk.** A draft's report stays beside its piece: it is not filed in project memory
  and starts no workflow, so a dropped proposal is not handed to a later task. A restored
  backup brings no approval back, also when the stored hash was worked out again for other
  words. The goal handed to an agent always keeps the owner's request and its closing lines.
  On the command line the owner is shown the exact words and approves the revision that was
  read. A scripted agent is called scripted (not AI) where it is picked, while it writes and on
  its proposal, also after another agent was asked. No two controls share a name. A report
  that arrives after the piece moved on changes nothing. Asking again keeps the proposal that
  waits. Removing a piece or a campaign cancels the draft being written for it. The calendar
  says when it lists the first 500 of more.
- **Found while joining.** A key-like string astride the place where a quoted part is shortened
  could leave a piece too short to be known as a key. Both draft requests (Sales Floor and
  Campaign Desk) now take such strings out before they shorten.

Checked on the joined code (Linux, 2026-12-29): `npm run check`: 875 tests, 874 passed, 0 failed, 1 skipped by design.
`xvfb-run -a npm run accept:ui`: 100 of 100. Every fix's
test was run with the fix set aside and failed, whole file by whole file against the code
before the review (`ledger.js`, `index.js`, `backup.js`, `campaigns.js`, `cli.js`, the two
pages with `names.mjs`) and again for the two changes made while joining. Not run: Windows and
macOS, which the hosted checks of the pull request run.

### 6d-1 · Media Studio: texts written here, files made elsewhere, one approval for exactly one of them (done at source and window level, 2026-12-29)

The brief asks for scripts, storyboards, subtitles, carousels, images, video and voice. This app
connects to nothing that makes a picture, a video or a voice, and says so on the page with what
each would need. What it does is real: it keeps the texts, takes in the files, and binds the
owner's approval to exactly what was approved (schema 24: `productions`, `production_assets`,
`campaign_piece_assets`).

- **A production is a text or a file.** Script, storyboard, subtitles, carousel copy and voice
  script are texts written here, by the owner or by an agent as a real task whose report waits as
  a proposal. Image, thumbnail, video and sound are files made with another program. The two are
  never mixed, and no agent can be asked for a file.
- **A file is known by its bytes** (`src/harness/media-files.js`). The type is read from the first
  bytes, not from the name: PNG, JPEG, GIF, WebP, SVG, MP4, WebM, MP3 and WAV are taken; what only
  looks like one (an HTML page called .png, a QuickTime or AVIF file) is named and refused. The
  whole file is hashed with sha256 without blocking the app, up to 2 GB. A link, a pipe, a file
  that changes while it is read and a path out of the workspace are refused in words. Nothing of
  the file is shown, played or decoded: the page says there is no preview, and that it does not
  know a length, a picture size or a sound level.
- **Files come from the project's folder, or are copied into it** through the system's own dialog,
  opened by the main process; the page never names a path. The copy goes to `media/` under a safe
  name, never over another file, and the file that was picked is not touched.
- **Versions.** Other contents make a new version and a draft again. The same contents are never a
  new version, and a file that only moved is found again by its hash.
- **An approval is for one text or one hash.** The owner sends for review and approves what is
  named by its hash; the file is read whole again at both moments. A changed text, or a file that
  holds other bytes, is not approved, whatever the record says. Size and date are only a hint and
  the page calls them that: *Verify* reads the file.
- **A campaign piece can carry approved files.** Attaching or detaching makes the piece a draft
  again, so its approval always covers the files it has. Recording a piece as published reads
  every attached file whole and is refused when one is changed, gone or no longer approved. The
  record is still the owner's word that they published it: nothing here publishes.
- **Subtitles** are read cue by cue when they are sent for review and again when they are
  approved: SRT and WebVTT, with the line of the first mistake named.
- **What a restored backup brings:** the records, with no production approved and no file
  attached. A backup holds no workspace files, so nothing could be checked.
- **Words that stay in place.** Events carry ids and states; a task title names only the kind of
  text. An agent's draft for a production does not go to project memory by itself.
- **Command line:** `media` with `new`, `edit`, `text`, `draft`, `use`, `drop`, `files`,
  `register`, `submit`, `approve`, `back`, `verify`, `attach`, `detach`, `remove`, `tools`.
  Submitting and approving name the hash that was looked at.
- **Tests.** `test/media-files.test.js`, `test/harness-media.test.js`,
  `test/harness-media-cli.test.js`, `test/studio-ui.test.mjs`, a saved world at schema 24, a
  restore test with a backup edited by hand, and a step in the real window: a scripted (not AI)
  agent drafts a script, a real PNG is picked, copied, hashed and approved, one byte of it is
  changed with its size and date put back, and the piece that carries it can no longer be recorded
  as published until the approved bytes are back.

Not built: an export queue through a local tool such as ffmpeg (6d-2; the page says whether it was
found and that it is not run), any generation of images, video or voice (each needs the owner's
account or a local model and an adapter), and a preview of the file.

#### Review of 6d-1: one round, 37 faults, all closed (2026-12-29)

Four reviewers who had not seen how it was written read the change with the plan and the diff only
(files and links, records and approvals, the screen, the command line with the tests), and a second
reader tried to refute every finding. 41 reports were confirmed; four were seen by two of them. The
two high ones and the ones that changed how it works:

- **Words of a brief and a draft reached the event log** (high) through the draft agent's own tool
  calls. What a draft task says, remembers and answers now stays out of the log, for the Media
  Studio and the Campaign Desk as for the Sales Floor.
- **Typed text could overwrite newer text** (high): words left behind on the page came back without
  a warning. The page now says that the record has changed since, shows both, and the first Save is
  refused.
- **A label could change hands.** A waiting text is labelled by the task that wrote it, not by the
  one asked later, so scripted (not AI) work keeps its label.
- **Bringing a file in** claims its name before it copies, cleans up after itself when the app quits,
  and is not copied a second time when the same contents are registered already.
- **Large files no longer hold Git up.** A file over 50 MB is left out of a commit and named where a
  commit, a status or a workflow's result is read.
- **A file put back to earlier contents** is the newest version again, so it can be approved again.
- **Leaving this computer is said.** Where the agent's model runs elsewhere, the page says that the
  brief and the handed notes go there.
- **Characters that show nothing** in names and texts are shown as a mark or a code before anything
  is approved.

Each fix has a test that fails when the fix is taken out. One guard has no test, because no
difference can be seen from outside: the tool lookup runs with the scrubbed environment.

Totals on the tree with main `192e40a` (Linux x64): `npm run check` 1,527 tests, 1,526 passed, none
failed, one skipped. The hosted Windows run then found that stopping Git there stopped only the starter
Git for Windows puts on PATH; the app now runs the real one. The window run passed on this branch before the review's fixes; after them the
whole run is left to the hosted checks.

### 7c · Web Studio: a site is a folder, and an approval is for exactly its files (done at source and window level, 2026-12-29)

The launch run asks for a website preview. A website here is a folder of files in a project's
workspace, with a record that names it (schema 23: `sites`, `site_checks`, `site_previews`).
Nothing is published: the app has no hosting, and `src/harness/web-studio.js` reaches no network.

- **One hash says which files.** What is checked, drawn and approved is the files as they are
  now, known by one sha256 over every file's name and bytes, in the same order on every computer
  (`src/harness/site-files.js`). A check, a picture and an approval each keep the hash they were
  made for. A file that changes afterwards shows the check and the picture as old, and the
  approval no longer holds, whatever the state says. A link, a pipe and a repository folder
  inside the site are not followed and are listed as not part of it. A folder too large to read
  whole (200 files, 20 MB, 5 MB a file, 50 pages, 500 folders, 200 entries left out, a path of 400
  characters) is refused in a sentence that names the limit, never hashed in part, and the walk
  stops at the limit instead of reading a folder of very many links to its end.
- **An agent writes the pages as a real task.** The owner asks one agent; it is handed the brief
  and the three newest brand notes from headquarters as quoted data, with key-like strings taken
  out, and it writes with `write_file`, so every file waits for the owner's approval. The brief
  is the owner's own word on the site, so it is handed whole whenever it fits a task's goal and
  the brand notes give way to it; when it cannot fit even without notes, the agent gets its start
  and the owner is told how many characters of how many. A line of the brief or of a note that
  begins with one of the marks of the quoted block is set off, so quoted text cannot end the
  block. The task changes files, never the record's state. An agent below autonomy level 2 is
  refused with the reason. Only a draft is handed to an agent, and a site is not sent for review
  while its page task is still open.
- **The owner can read all of a write before approving it.** An approval card showed the first
  600 characters of a file; a page is longer. The summary now says when it shows only the start,
  and the Approval Office and `approvals show <id>` show the whole file exactly as the call
  holds it. Reading decides nothing. The 600 are whole characters, counted as a reader counts
  them. On the command line every control character of the file and of its name is printed as a
  visible code (`\u{1b}`), with a count of them: a terminal obeys such characters, and a file
  could otherwise wipe one of its own lines from the screen before the owner reads it. The same
  holds for every other place the command line prints what an agent wrote, and for `site`.
- **Checks are a named list of static rules, version 2** (`src/harness/site-rules.js`, with a
  small tokenizer of its own: the app ships no HTML parser). Accessibility: a language on the
  page, alt text, names for controls, buttons and links, one h1, heading order, duplicate ids,
  aria references, positive tabindex, a viewport that allows zoom, frame titles, table headers,
  one main landmark. Search: a title and its length, a description and its length, canonical,
  noindex, Open Graph title and description, local links, fragment targets, JSON-LD, image sizes.
  Loads and scripts: anything loaded from another address, any script, a form that posts
  elsewhere, a refresh, and a hint that makes the browser look up or connect to another address
  (`dns-prefetch`, `preconnect`). The site's own stylesheets and SVG images are read too, for
  what they would load or run. A finding names the rule and the line. Every finding is counted,
  also past the 200 that are listed, and the number is the same on the page, on the command line
  and in the log. A page too long to read whole says so in its own line, with the rules that
  could not be judged: a rule that could fail in the part not read is not said to have passed.
  The page and the command line say with every result that passing these rules does not make a
  page accessible, and that contrast, keyboard use, screen readers, speed and ranking are not
  measured.
- **A picture is drawn by a hidden window with scripts off and no network**
  (`src/desktop/site-preview.js`). It has its own in-memory session; it loads the site's files
  through a scheme of its own, read-only, by a random name that lasts one drawing; every other
  request is refused twice over, by the page's policy and by the session; navigation, new
  windows, downloads and permissions are refused; the window has no preload and is destroyed
  after every drawing, also on a time limit. The harness never imports Electron: the window hands
  in the function that draws, and without it there is no picture and the caller is told so
  (`site preview` on the command line says a picture needs the app window). Pictures are kept in
  the world's own folder with their hash; a file that is not the one that was kept is not shown,
  and the picture of a page that is no longer in the site is dropped at the next check or
  picture. Three widths: 375, 768 and 1280. The number shown with a picture counts the requests
  and jumps that reached the window's own filter; a load the page's policy stops earlier is not
  counted, and the check names those.
- **No name is looked up.** A request is refused, but a page could still make the browser ask
  the computer's name server for an address of its choosing (one `dns-prefetch` line), and a
  name can carry data out. The app now starts with name lookups mapped to "not found" for
  everything its browser part does (`host-resolver-rules` in `src/desktop/main.js`, set before
  the app is ready). The cost is none today: the window loads only its own files, and the
  harness's own calls (a local model, worker machines) go through Node and are not touched.
- **Approval, then a copy.** Draft, review, approved. Sending for review needs a check of exactly
  these files, and so does approving: files that changed while the site was in review are checked
  again first, and the page offers each step only when the harness would take it. The owner
  approves by the hash that was shown, so an approval is never for files the owner did not look
  at, nor for files no check has read. Only an approved site whose files are still the approved
  ones is copied out, into a new or empty folder the owner picks in the system's own dialog (no
  action the window can call takes a path). The copy is bound to the approved hash before the
  first file is written, what is written is the bytes that were hashed, and the copy is read
  back and compared. Hosting is not built, and the page says so.
- **Starter pages** are a template with placeholder words, copied only on the owner's press and
  never over a file that is there.
- **Events** (`site.saved`, `site.task`, `site.checked`, `site.previewed`, `site.exported`) carry
  ids, states and counts: no page text, file name or address. A page task's own events are
  those of any task: its title names the site, and each write's summary shows the start of
  the file.
- **Restore.** A backup holds no workspace files and no pictures. A restored site is a draft
  again, its checks and pictures are dropped and made again here, its link to a page task is
  dropped (a backup can name any task, and the folder's hash, not a task, says what the files
  are), a record this app would not have written (a folder outside the project, a second record
  of one folder) is left out, and nothing is copied out until it is approved here.

Screen: **Web Studio**, on the Engineering menu (panel id `web`; the city keeps `studio` for its
Media Studio). Command line: `site list|show|rules|new|edit|remove|starter|ask|check|submit|
approve|back|export`, and `approvals show`. A list row says what the record says: an approved
site reads "approved?" on the command line and asks to be opened on the page, because whether
the files are still the approved ones takes a read of them.

Found on the way and closed in the same change: **file tools never reach a repository's own
folder.** An approved `write_file` could reach `.git/config`, where a filter or a text conversion
names a program that Git then runs. `tools.inside()` now refuses the folder in every spelling a
file system reads as the same name, for reading, listing and writing, and a search no longer
walks into it (`test/harness-file-tools-repo.test.js`, which fails with the change set aside).

Checked: `test/site-rules.test.js` (58 tests: every rule with a page that passes and one that
does not, the stylesheet and SVG readers, a page cut at the limit), `test/site-files.test.js`
(25), `test/site-preview.test.js` (10, stand-in session and window objects),
`test/harness-web-studio.test.js` (13; the agent is the scripted provider, and the function that
draws is a stand-in), `test/sites-ui.test.mjs` (5), `test/desktop-offline-names.test.js`,
`test/harness-approval-office.test.js`, `test/enterprise-restore.test.js`,
`test/enterprise-launch-site.test.js` (the second half of the launch run with a stand-in model:
an approved wording, a page written under approval, checked, approved as files, copied out and
priced), and the schema 23 fixture. Each fix of the review was taken out in turn and a test
failed every time: 61 in the records, screen and command line, 46 in the rules, 5 in the files.

In the real window (`accept:ui`, Linux, 2026-12-29, on the tree with the whole Infinite City: 101
checks, all passed; `npm run check` 1,221 tests, none failed, 1 skipped; `accept:city` 72 of 72):
a scripted (not AI) agent writes the page with each write approved first; a second page full of
remote images, scripts, a frame, a form, a refresh and the two hint lines is drawn by the real
hidden window; the picture is read pixel by pixel (the script's red is absent, the no-script
block is there); the run's network sink heard nothing; the preview session's own network log
holds no resolver job and no DNS transaction; and the window's Copy button, with the folder
dialog stood in for, copies nothing when the dialog is closed and then exactly the approved
files. With the name-lookup switch taken out of `src/desktop/main.js`, the same run fails that
step: the log shows a resolver job and a DNS transaction for the page's hint, and the sink hears
a request of Chromium's own that followed it.
Picture: [evidence/web-studio.png](evidence/web-studio.png).

#### Review of 7c: one round, 34 findings, all confirmed, all closed (2026-12-29)

Four reviewers read the change with the brief and the diff only (the preview's isolation, the
records, the rules, the screen and command line), and a second agent tried to refute each
finding. All 34 held. What they found, and what changed:

- **A page could make the app look up a name of its choosing** (high). One `dns-prefetch` line,
  no script: the preview window asked the computer's name server, and a name can carry data. The
  acceptance run could not see it, because a lookup is not a request. Closed by turning name
  lookups off for the app's browser part, and by two rules of version 2 that name the hint.
  Shown with a listener that stands in for the name server (a run without the switch was asked
  for the page's name, a run with it for none), and now checked in the real window from the
  preview session's own network log.
- **Files that changed in review could be approved without a check** (high). The page said "check
  again" and still offered Approve, and the harness took it. An approval now needs a check of
  exactly those files, the page offers Send and Approve only when the harness would take them,
  and a site is not sent for review while its page task is open.
- **A file could hide one of its own lines on the command line** (high). `approvals show` printed
  control characters as they were, so a line could wipe itself before the owner read it. Every
  such character is now printed as a visible code, in the file, in its name, and in the other
  places the command line prints what an agent wrote.
- **The rules missed what they were there to name** (medium and low): remote addresses in
  `poster`, an image input, `background`, `image-set()`, a frame's `srcdoc` and `data:` address;
  everything in the site's stylesheets and SVG images, which were not read at all; a page with a
  large inline image, where the part past the first 512 KB was not read and the rules were still
  said to have passed; `robots` set to `none` or named for one crawler; a link to a missing id on
  the same page, a missing poster, form target or area. And they complained where they should
  not: a title or description counted with its character references unread, a data block that
  no browser runs, a button named by its SVG's label. Findings past the 200 that are listed were
  not counted, so a page said "200 findings" for 641. Marks that turn text round could pass
  through a finding's text.
- **The brief could be cut without a word** (medium), **typed text could move from one site to
  another** when a site was renamed or removed (medium), and **the number with a picture read as
  if it counted everything refused** (medium): fixed as described above.
- Lower: a walk through a folder of very many links read it to the end; a copy could be written
  and then found not to be the approved files; a path longer than the file tools take passed the
  scan and failed the check; a line that begins with a mark of the quoted block could end the
  block; a picture of a deleted page stayed listed for good; the first 600 characters could end
  in half a character; a restored site kept a link to any task the backup named; a list row said
  "approved" for files that had changed; a box the owner folded opened again on the next redraw;
  two pages whose names differ only in letter case had controls of the same name; the scripted
  label on the task line and the row had no test; the help did not say that the approvals list
  shows nothing of the file; and this section had a placeholder where its totals belong.

Not changed, and known: the other places that quote text to an agent between marks (plans,
memory, automation, repository tools, crew chat) do not set off a line that begins with a mark;
the Approval Office page shows a mark that turns text round in a file's name as it is (the
command line makes it visible); the rules still read a page with their own tokenizer.

Limits, said plainly: no hosting and no deployment; pages that need JavaScript or a build step
are not drawn as a visitor would see them; no image generation, and an agent cannot write an
image (file tools write text); the picture is the top of the page at three fixed sizes, not the
whole length; the rules are static and are not a conformance check, and they read a page with a small
tokenizer, not as a browser builds it, so a page written to mislead them can hide an element
(in inline SVG, in a no-script block): they help with an honest page and guard nothing, and
the guard is the preview window and the owner's approval of the files; the scripted site demo
always writes the same two files; no live model has written a page here; the hidden window was
tried on Linux, and Windows and macOS are covered only by the hosted runs of the pull request.

## The product-launch run, rehearsed end to end (2026-12-28)

`test/enterprise-launch.test.js` runs the owner's whole scenario through the real harness, runner,
tools, approvals and files, in one world: an organization is founded with an objective and a
product; three employees get a model, a title, a department and an autonomy level; a brand
document, a standing instruction and a spending limit are set; an objective is planned, broken
down by an agent as a real task and accepted by the owner; the plan runs as real tasks in order;
the writer's file write waits in the Approval Office and is approved; the file is really written;
every step's report is traceable to its task; tokens are counted per step, per agent and for the
organization; experience comes from the verified work and moves no level; a correction becomes
a standing instruction and reaches the writer's next task; outcomes are in memory; a recurring
workflow is ready with its schedule; the world is closed and opened again with nothing lost; and
a backup is restored with what could act by itself switched off.

What it is not: the model in it is a stand-in function handed to the runner (a test fixture, not
inference). It proves the parts work together through one record. It does not prove what a real
model writes, and it does not drive the window. Both are still owed before this check is complete.

It also showed one limit of what is in main: a world backup does not carry workspace files (by
design of `src/core/backup.js`), so after a restore the record says what was written but the
file itself is not there. That is written under Known limits, not changed here.

### Hiring preset mounted selection follow-up (2026-12-29)

PR 283's first exact head `606dd615` failed the HR UI test on all five hosted platforms at the research preset preview, before native acceptance. The mounted select fixture did not retain the chosen option when the loop toggled every option's selected property. The corrected selector clears the older selected attributes first, then selects the one named option last; the mounted test explicitly asserts the selected template before exercising the resulting preview and real hire. The focused real-harness/component tests passed, with the prior City and command-preview regressions (13/13), and CORE rehearsal passed. The locked DOM dependency is unavailable locally; the installed Chromium launcher also has no browser binary here. Hosted mounted and native validation are still required.

### Campaign → website draft handoff (2026-12-29)

Campaign Desk now offers an explicit **Prepare a website draft** form for a currently approved
piece. Enter a new site name and workspace folder, then create the draft and open Web Studio.
The existing site creation action checks the campaign, project, piece revision and approval hash
inside its transaction before touching the folder. It copies the approved title and text into a
plain-text brief, refusing a source that changed, is not approved, belongs to another project or
does not fit the existing brief limit. It starts no work and transfers no attachments, publishing,
or website approval. The brief is a snapshot, not a live link: editing the campaign later does not
edit the site or its approved files. Web Studio still requires a task/file approval, separate file
checks and hash approval, and an explicit local export.

The existing product-launch source rehearsal now uses this actual handoff, rather than retyping
the approved announcement into the brief, and proves changed exported source files cannot be
copied under the old approval. Added a refusal test with real SQLite (stale, draft/review, wrong
project/campaign, conflicting input, overlong wording, no work or folder created) and mounted
Campaign Desk regression. Local focused launch/website/campaign tests: 32/32; CORE rehearsal
passed. The mounted test could not run locally because the locked linkedom dependency is missing.
No native, live model, provider, customer, deployment or public release claim. Existing source
rehearsal uses test stand-ins for model and preview; hosted native validation is pending.

## Acceptance (owner's list)

Seventeen checks, tracked one by one in the status file: create an organization; hire specialized
employees; configure models, skills and permissions; provide shared knowledge; assign a complex
objective; watch agents decompose and execute real tasks; review tokens and costs; approve or
reject sensitive actions; schedule recurring workflows; inspect agent memory; train agents through
feedback; produce real artifacts; explore departments showing real state; restart without loss;
export and restore; cross-platform tests; and the product-launch run end to end.

A check is `complete` only with a user-facing scenario verified in the window and its regressions
recorded. `partial` means part of it is verified. `existing` means main already had something for
it before this work and it has not yet been checked against the brief. Nothing is rounded up.

## Known limits and blockers

- Live model runs need the owner's provider or a local Ollama; none is used in tests.
- Windows and macOS packaged runs happen on hosted CI or the owner's PC, not in this container.
- External services (GitHub, Drive, Gmail, Calendar, Discord, Notion, media generation) each need
  the owner's own account and an explicit grant. Until then their adapters are built against
  documented APIs and tested only up to the boundary, and are reported as not connected.
- An access for an outside client (5b) limits a client that behaves. Any program that runs as the
  same user can open the world's database file itself, with or without an access. The mark and the
  digest on a proposal have no key, so such a program could also change a proposal and make them
  match again. The page says the first of these to the owner.
- The text for a client's settings names where this app and this world are now. When either is
  moved, the owner has to correct it.
- A world backup does not carry the files in a project's workspace, so a restored world has the
  record of every artifact (task, tool call, report) but not the files themselves. This is how
  `src/core/backup.js` in main works; changing it is the owner's call.
- Nothing is signed. Publishing a release needs the owner.
