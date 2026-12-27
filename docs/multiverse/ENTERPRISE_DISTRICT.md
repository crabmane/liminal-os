# Enterprise District

Original local-first enterprise expansion of LIMINAL OS. Dedicated development
workstream; it is not part of an already published stable release.

## Phase 0: audit and design decisions

Baseline inspected: `3580d8b396142a5c318951fdab48b2c87c5d3902`. The existing
Electron and Godot editions, current [multiverse architecture](ARCHITECTURE.md),
[Living Hypernet](LIVING_HYPERNET.md), its acceptance record and concurrent
pull requests remain authoritative. Do not replace working systems or copy a
third-party implementation.

Public concept research: [CentraMind overview](https://eternium.ai/centramind),
[team](https://eternium.ai/centramind/build-your-team),
[automation](https://eternium.ai/centramind/run-automate),
[connected context](https://eternium.ai/centramind/connect), and
[trust and control](https://eternium.ai/centramind/trust-control). These pages
describe specialist employees, feedback, guarded routines, shared business
context, content/CRM and resource tracking. The standalone app at
[centramind.app](https://centramind.app/) did not yield readable page text
in research; no login, product account, proprietary assets, interface,
source code or claims about internal implementation were used. Public
descriptions are inspiration, not evidence that our equivalent features work.

| Domain | Existing seam | Enterprise decision |
| --- | --- | --- |
| Organization isolation | `src/core/multiverse.js`, `src/desktop/main.js` | Existing worlds share a profile. Introduce a local organization catalogue; each organization owns its own profile root and all its worlds. No global task, memory or credential database. |
| Workforce | `src/harness/hr.js`, `crew.js`, `classes.js`, `office.js` | Reuse stable identities, employment lifecycle, 16 classes, actual office assignments, scoped projects and existing permissions. |
| Training | `src/core/academy.js`, `ecosystem.js`, `src/harness/memory.js` | Existing deterministic documentation holdouts are not model training. Add approved, versioned scoped feedback and evaluate real task outcomes; never claim fine-tuning. |
| Knowledge | `src/harness/memory.js` | Existing SQLite FTS, source citations and versions; add org-scoped document and retrieval policies, no automatic private drive crawl. |
| Operations | `src/harness/automation.js`, `runner.js`, `worker.js`, `src/core/workflow-graph.js` | Existing task queues, approvals, local workers and workflow graph; add enterprise composition and durable scheduling rather than a new dispatcher. |
| Budget | `src/harness/economy.js`, `src/core/telemetry.js` | Use recorded dispatch and usage evidence; distinguish estimated money from observed provider billing, no virtual currency or auto transactions. |
| Provider and tools | `src/harness/providers.js`, `tools.js`, `api.js`, `src/core/mcp-client.js` | Maintain explicit offline default and typed allowlists, no mandatory hosted provider or new unrestricted network/shell surface. |
| Physical interface | `src/ui/app.mjs`, `desktop-panel.mjs`, `layout.js`, Godot 2D/3D | Add Executive HQ beside existing physical locations and accessible launcher. World animations may reflect real events; never infer execution from scenery. |
| Backup | `src/core/backup.js`, `src/harness/db.js` | Current backups cover individual worlds. Design organization manifest and atomic multi-world recovery after isolation is proven; do not silently copy live SQLite or credentials. |

The staged enterprise source now integrates the Update Center, license-bearing
2D/3D distribution, Living Hypernet agenda/recovery, verified HR progression,
read-only cross-edition report, staged release verifier, Godot world SDK safe
removal and the 3D Crew Quarters/observer workstreams. They remain subject to
review, exact-head CI and authorized merge into main; integration is not
release validation. Keep one runtime and reuse the existing authoritative
data contracts rather than reimplementing these functions.

## Phase 1: organization boundary

Use the existing native profile and database architecture, with a
main-process-owned organization directory. Retain the pre-existing default
profile in place; a new organization gets an opaque generated UUID and a
separate profile root. Never copy the original profile when creating one.

```
One application instance (one active organization at launch)
  ├── local owner catalogue: organization IDs and bounded business metadata
  ├── legacy profile (existing files unchanged)
  │   └── Multiverse → world-specific real Harness + Mall
  └── organization UUID/profile
      └── Multiverse → world-specific real Harness + Mall

Renderer → existing scoped IPC → one active organization → selected world
```

A requested organization switch is saved for the **next normal app launch**.
No automatic process restart, cross-organization task or memory import, or
background work dispatch follows from selecting a different organization.
An existing running task retains the process's initial profile until normal
shutdown. Opening a brand new organization starts its primary world paused.
The owner can select a different organization's profile without mixing its
operational data. The active renderer receives only identity labels for other
organizations, never their business notes. A bounded startup preflight rejects
linked known databases and harness/world roots, but does not recursively scan
arbitrary user files or guarantee defense against same-user file-swapping races. Organization directory metadata is local owner data, not
an agent capability or identity service. Existing world transfers stay
inside the current organization's Multiverse. This is application-level
isolation for one local owner, not OS-level tenant/process isolation, shared
colony RBAC, or sandboxing of privileged programs. An OS user with filesystem
access can access profiles; external provider environment credentials are
not per-organization vaults. No new credential or remote service is enabled.

## Dependency-ordered roadmap

| Phase | Working gate (must demonstrate, not merely display) |
| --- | --- |
| 0 Audit | Inspect current repo, map existing modules and competing work, publish this original architecture and acceptance list. |
| 1 Organization | Actual durable create/edit and restart-select, preserve legacy profile, test distinct projects/agents/tasks/memory/approval; no implicit transfer and initial pause; independent native UI verification. |
| 2 HR and academy | Reuse HR and checked-task acceptance; approved corrections scoped to employee/project with original/edited/version history and real retrieval in future task. Derive rank from validated accomplishments only, never tool grants; show actual evaluation benchmarks. |
| 3 Knowledge | Scoped versioned ingestion, source attribution, access-bound search/retrieval and deletion/retention; test adversarial scope and data restore. |
| 4 Operations | One actual goal → several dependency-aware tasks assigned to authorized employees; planned, blocked, active and accepted states from durable events. Scheduling, missed-run recovery and cancellation tested. |
| 5 Models and MCP | Local offline-first routing based on actual capabilities and opt-in limits; permission-scoped MCP, one approved integration test, no secrets. |
| 6 Business departments | Local CRM/campaign/asset/treasury records using existing task artifacts; actual saved drafts and recorded usage; no publishing/messages/payment without authorization. |
| 7 Engineering and Studio | Real bounded repository task, checks, artifact, and responsive website preview; approval-bound external action and rollback. |
| 8 Physical world | HQ, Academy, Library, Vault, Marketing, Production, Sales, Treasury, Engineering, Communications, Security; each usable via menu and real event-driven scene projections in each supported edition. |
| 9 Security and quality | Scope negatives, isolation, recovery, accessibility, performance and native cross-platform tests; resource limits and emergency stop tested. |
| 10 Release | Complete launch-workflow demonstration, org backup/restore, exact final assets, integrity and all release gates; publish only after verified approval. |

Rank names (cosmetic/read-only until verified evidence exists): Intern,
Junior Associate, Associate, Specialist, Senior Specialist, Team Lead,
Department Manager, Director, Executive, Chief Operator. A rank must never
grant permissions. Paid inference, external publication, sending
communications, production deployments, destructive actions, and financial
commitments require separate scoped authorization.

## Acceptance accounting

[ENTERPRISE_STATUS.json](ENTERPRISE_STATUS.json) is the 16-item owner
acceptance list. Count only criteria with all required evidence as complete;
partial implementations are recorded separately. Source/fixture checks,
hosted native checks, physical-device tests, real external inference and
signed release evidence are different. The current branch is not stable.
A product launch demonstration must use actual authorized tasks, real
saved market research and campaign/website artifacts, recorded usage,
approval gates and restart recovery. A scripted local task is not AI
inference, and an illustrative result is not a deliverable.

### Phase 1 source checkpoint (2026-12-24)

Implemented the durable organization registry and the actual Executive HQ
panel reachable via Nexus, Atrium and Station Desktop. Created profiles use
distinct roots; the main process opens only the selected-at-start profile.
Selection uses a Cancel-default native confirmation and only changes the next
normal startup. Real tests cover legacy compatibility, invalid/corrupt or
redirected storage, stale catalogue writes, no automatic startup dispatch,
and check that the existing real SQLite stores do not leak identifiers,
task results, approvals or memory between otherwise identically named
organizations. A real approval-gated local scripted file task in one
organization writes its artifact and source-attributed memory; another
organization cannot read those records or approve that task. Scripted
provider evidence is not live model inference.

Validation on the local Linux source checkout:

* 48/48 focused registry, actual isolation, HR/memory, office UI, launcher,
  multiverse and backup tests passed.
* 53/53 additional colony-map, historical profile-upgrade and HQ DOM tests
  passed after integrating the HQ as a declared district route and
  exercising the real startup selector on old captured profiles.
* Full Node suite: 528 total, 508 pass, one designed skip, 19 failures in
  unchanged Discord presence tests caused by sandbox-denied Unix socket
  binding (EPERM). This is not a fully green suite. The deterministic
  offline rehearsal passed.
* An actual Electron packaged/source acceptance rehearsal has been added to
  the existing UI script: creates and selects an organization, confirms
  cancellation and approval, reopens in a new process, verifies paused
  isolated workspace and returns to the original. The source parses, but
  native Electron and OS dialog execution were not available here. No
  screenshot of a running native product is claimed.

The user can create organizations and inspect their own business metadata
in the Electron source UI. Phase 1 is a working **source slice**, not a
completed cross-edition/native gate. Of the 16 strict enterprise acceptance
criteria, 0 are fully verified across the requested runtime evidence,
13 are partial and 3 are planned; the product-launch demonstration is
still planned. The next implementation work is native validation of this
foundation, then integrate the Living Hypernet checked-task evidence and
build scoped owner-approved employee feedback/retrieval and rank
recommendations. Preserve separate profiles, consent and no automatic
permission escalation.

### Phase 2 first coaching and progression slices (2026-12-24)

The independent coaching slice extends the existing employee Memory, not
its own database. Training Academy in HR allows the owner to select an
active employee, explicitly choose general coaching or a specific existing
project, enter a bounded correction, review the local storage consent and
save. Changing employee, scope or content invalidates the UI consent.
Notes are stored as user-written, versioned agent memories with a reserved
project marker. The actual existing FTS recall query excludes another
employee's note, excludes a project-specific note from a different project,
and refuses automatic recall of imported or malformed reserved markers.
The existing prompt context quotes eligible notes as attributed data, never
new elevated instructions. Existing Archive history/edit/delete controls
apply. Deleting a memory removes its live data and history; past task
messages that already quoted it retain their historical evidence. Known
secret shapes are redacted by Memory, and the organization registry rejects
recognized credential shapes before storage. Neither mechanism can detect
every possible credential; enter no keys or passwords.

The actual HR UI + Harness DOM tests passed; actual task creation shows
the scoped coaching text enters only the matching task's context, and no
provider request, automatic task, XP, promotion or permission change
results from approval. Integration run: 67/67 focused tests, full Node
suite 534 total, 514 pass, one designed skip and 19 unchanged Discord
socket-EPERM failures; offline rehearsal passed. The native acceptance
source exercises the actual HR app, local consent, two future tasks and
matching/nonmatching context, but native execution is pending. No model
fine-tuning, model-quality claim or paid inference took place.

The separately staged [verified progression source](https://github.com/crabmane/liminal-os/tree/mai/enterprise-verified-progression)
builds on the pending Living Hypernet owner's checked-task acceptance
implementation (not a duplicate store). It derives 100 checked-work
points per distinct validated accepted task; thresholds in accepted tasks
are 0, 2, 5, 10, 20, 35, 55, 80, 120, and 180 for the ten requested rank
names. This is a **read-only recommendation**; separate scripted and other
checked-work counts do not certify model capability, automatically promote
employees, grant authority or constrain access to essential software.
Actual source tests used 13 genuine Runner-executed, independently checked,
explicitly approved and owner-accepted local tasks, rejected forged or
duplicate evidence, detected a tampered approval, preserved state on
reopen, and verified no authority side effects; 4/4 progression and
existing review/backup tests passed. This source is not yet wired into
the Enterprise UI, because the checked-task prerequisite is still on an
unmerged branch. Integrate only after the prerequisite and Phase 1 source
have been safely synchronized and validated. On the strict owner
acceptance tally, 0/16 fully verified, 14 partial, 2 planned; the full
product-launch demonstration remains planned. No stable release claim.

### Selected-world organization recovery (2026-12-25)

Executive HQ now has explicit export and recover controls. Export uses
the actual active-at-start organization's business metadata plus exactly
the selected world's existing version 2 snapshot mechanism, not a new
operational store. The scoped version 1 organization envelope contains
canonical business fields, the selected world's display name, and the
SHA-256 of the existing bounded world manifest. This is a **selected
world**, not a complete organization, all-world, or cross-edition backup.
Use the normal Maintenance world backup for older snapshots.

Both transfers use native folder selection and a Cancel-default, main-owned
confirmation. No renderer-supplied path or boolean can authorize them;
the current world is rechecked after each await. Backup paths inside any
installation profile (including the legacy profile) are refused. The
new path uses the original snapshot file inventory and size limits, strict
UTF-8 and exact envelope/entry keys, fixed local paths, symlink/hardlink
refusal, pinned manifest and each listed byte. It additionally compares
non-harness side-store SQLite schemas to this version's freshly constructed
built-in schemas, refusing modified triggers or schema. Existing old world
backup acceptance rules are not narrowed. Historical migrated side stores
whose SQL differs from this version's canonical shape may need the existing
world-only recovery process.

Recovery rechecks the reviewed envelope digest and nested snapshot hashes
after confirmation and before publication, and uses the existing verified
restore and disarm process. It restores the selected world as the first
world in a **new** UUID organization with the supplied new unique name;
the original world label is review metadata. The new profile is paused:
queued jobs and tasks are cancelled, pending grants voided, remote
authorization disabled, schedules turned off, checks/plugins removed,
workers revoked. Existing project/agent identities and history remain in
the isolated new profile. Workspace files, credential files, arbitrary
files, other worlds, and world sharing records are not included. It does
not select the new organization, change next-launch selection, start any
agent, or affect current work. A failed restore must not publish a new
identity; an interruption may leave an unreferenced recovery folder for
local diagnosis. There is no automatic deletion of an existing profile.
The ordinary world snapshot remains usable if its final organization
envelope cannot be written.

The snapshot is **unencrypted** private local data. Do not share it; free
text may include credentials a redaction rule cannot recognize. Checksums
verify bytes and format, not authorship; restore only trusted backups.
Filesystem checks are not a sandbox or guarantee against a hostile
same-user process replacing storage. No live inference, native dialog
click, cross-edition writable recovery, or physical device test is claimed.

Source verification: 39/39 focused tests passed, including actual
selected-world export and isolated recovery through the main-owned
dialog adapter and HQ DOM, reopened project/employee/memory records,
queued-work cancellation, disabled workflows, revoked workers, old
backup compatibility, manipulated schema with recomputed hashes,
nested snapshot replacement during confirmation, rejected aliases,
and catalogue-publication interruption. Full Node suite: 540 tests,
520 passed, one designed skip, 19 failures in unchanged Discord
presence tests due to sandbox-denied Unix socket operations (EPERM).
Offline rehearsal passed. The Electron acceptance script now also
stages export/recovery cancellation/approval and recovered-profile
process restart; this source parses but native execution is pending.
The strict enterprise tally is now 0/16 fully verified, 15 partial,
one planned; the full enterprise launch demonstration remains planned.

### Unified source candidate with Living Hypernet (2026-12-25 UTC)

The Enterprise HQ, Training Academy and selected-world recovery branch is now
integrated with the pre-existing Hypernet Calendar, private DreamNotes,
conference plans, recorded dispatch budgets, treasury what-if estimator,
checked-work performance and ten-rank recommendation terminal, counts-only
Godot civilization import and manual System Update Center. The owner can use
HR's coaching and real checked-work rank card together; the launcher, Atrium
and Nexus keep all existing routes. The backup keeps validated Calendar and
conference records alongside the new isolated organization recovery; restored
execution stays disarmed. Existing separate profiles and explicit human
approval are preserved. Five source merge conflicts were reconciled, keeping
both feature sets and scoped draft protections. Actual integrated source tests:
90/90 targeted including HR/feedback, registry/recovery, profile upgrade,
Calendar/conference, update consent and graph; offline rehearsal passed.
Full Node suite: 585 total, 565 passed, one designed skip and 19 unchanged
Discord socket EPERM failures, with no new regression observed. Native
packaged evidence and the final product-launch workflow are still pending;
this checkpoint is not a release or a full acceptance claim.

### Project-bound Business Knowledge Desk (2026-12-25)

The Executive HQ now has a real Business Knowledge Desk reachable via the
existing HQ routes. An owner chooses the **current world’s** existing project,
record type (brief, brand guidance, operating procedure, decision), and an
explicit audience: all agents working on the project, one department working
on it, or one active employee working on it. The form resets local consent
whenever an input changes. The process-bound organization profile and current
world are resolved by the main-side HarnessHub closure, not a path supplied by
the renderer. IDs are validated in that world. This is not an all-world
organization library, nor a new knowledge database.

Records use the existing versioned Memory / FTS5 store and an exact reserved
`enterprise-knowledge/1/project/<UUID>/<type>` marker, source `user`, and
explicit audience owner; a broad colony scope or generic Archive creation
cannot mint an approved marker. Imported, malformed or spoofed reserved
markers are quarantined from recall and cannot impersonate owner approval.
Generic memory update cannot widen a record’s scope. Existing owner-visible
Archive history, search, versioned SHA-256 citation, deletion and backup
controls apply. Known secret shapes are redacted; arbitrary free text can
still contain private information. Citations identify the stored version,
not an external author's signature or factual verification.

Ordinary tasks can receive up to three matching **project-wide** records as
quoted, attributed data (bounded excerpts) freshly selected at each provider
step from title and goal. These records may be sent to configured and already
authorized remote providers or enrolled workers; filing the record explicitly
consents to matching task use but does not start a task or change permissions.
The prepared context is not persisted as user messages; an actual preparation
event names only record UUID, version and citation SHA-256, linked to the
actual task/agent. This is preparation evidence, not a claim a model read or
responded. Normal Memory recall and coaching behavior are unchanged.

Narrow department and employee records are **not** injected into ordinary,
delegated, or workflow tasks or returned by the persisted recall tool. A
separate explicit private-reference review action in HQ asks for a project,
active employee and bounded question. Its main-owned Cancel-default dialog
names the configured local provider, employee, project and question. On
approval it creates an existing bounded top-level task with a durable
metadata-only event binding the exact provider fingerprint, department and
employment revision. A stale world, changed provider, or changed audience is
refused again before dispatch. The retrieval occurs freshly against current
owner-approved data; if no matching permitted reference remains it fails
without a request. An interrupted review with a prior preparation event is
not automatically sent again; the owner can approve a new task. Private review is limited to configured local Ollama,
Magnitude, loopback OpenAI-compatible servers, or labelled scripted mode;
remote providers, Claude Code, and workers are refused for this narrower
slice. Local model servers may themselves relay data outside the application.
Normal task/provider policies and Stop All still apply.

Private reference review sends **no tool definitions**, cannot execute any
returned tool request, cannot delegate and cannot publish a project memory
report or trigger a task.done workflow. A returned tool request or protocol failure is recorded as failed without
execution; only a refusal count is logged, not provider-supplied tool
arguments, and raw provider error text and model labels are not copied into
private-review events. The response, if any,
remains in the owner's local task history; previously disclosed text cannot
be retroactively revoked. Trusted selected-world recovery preserves record
IDs, scopes, revision history and the existing disarmed/paused state; generic
memory import is not trusted recovery. This does not make the underlying OS
account or explicitly approved exports a sandbox. Other applications, local
model servers, historical outputs and owner-directed export are outside this
limited data boundary. No cross-edition writable authority, autonomous library
animation, live model quality claim, vector search, PDF/spreadsheet parser,
or end-to-end enterprise launch is claimed.

Source validation includes actual HQ DOM and HarnessHub actions, exact scope
and reassignments, reserved-marker rejection/import quarantine, Archive
version history, new organization selected-world recovery, a real Runner
using an injected offline fixture to inspect request boundaries (not model
inference), main-owned confirmation cancellation and stale scope, refusal of
remote providers for private reviews, tool/delegation refusal, no automatic
report/trigger propagation, and metadata-only retrieval events. Native dialog
execution and native packaged builds are not verified. Strict enterprise
acceptance remains 0 of 16 fully verified, 15 partial, one planned.

Verification at this source revision: 52/52 targeted regression and new
knowledge tests passed, including seven new tests. Full Node suite: 547 total,
527 passed, one designed skip, 19 failures in the unchanged Discord presence
suite (sandbox-denied Unix socket operations, EPERM). The offline rehearsal
passed. No native GUI, live provider, or release gate is claimed.

### Knowledge Desk integrated with durable dispatch accounting

The scoped knowledge implementation and the earlier unified candidate were
combined without restoring the older in-memory-only step budget. Every real
adapter dispatch still reserves a durable `step.dispatch` attempt and settles
its exact attempt ID with the recorded model step. A private review refuses
any later execution if either a previous private-context preparation or a
previous dispatch reservation exists (including interruption before recording
a context event or reply). Its refusal cannot initiate another review. The
sanitized private reply settles that same reservation, without creating tool
rows or copying provider-returned model/error metadata into the audit log.
Actual merge-focused tests: 51/51 passed including the reservation-only crash
boundary, private review disclosure regression, ordinary task budget, backup
and coaching. Full Node suite: 592 tests, 572 passed, one designed skip and 19
unchanged Discord AF_UNIX permission failures; offline rehearsal and source
syntax checks passed. Provider calls were captured by offline test adapters,
not a live model. Cross-platform GUI, full organization/human multi-tenant
isolation, and the actual product-launch acceptance remain open.

Independent merged-source QA passed 56/56 focused tests from a separate copy.
An additional real Runner rehearsal interrupted an in-flight private request
with Stop All and Resume, then verified one unreturned reservation and no
second request. This is local injected-adapter evidence, not a live provider
or native desktop test.

### Phase 4: owner-reviewed product launch starter (source slice)

Executive HQ now opens the Operations Center Product Launch Planner. The owner
chooses an existing project, objective, workflow name and active employee for
each of research, campaign, website and review. The deterministic starter is
not AI decomposition. Its normalized existing Automation graph previews
intake approval → research brief (`research.md`) → campaign draft
(`campaign.md`) → local website preview (`index.html`) → deliverable review
(`review.md`) → final owner review. These filenames are requested deliverables,
not proof that an agent performed them. The manual run must use actual task
history, inspect files and retain normal write approvals. No publishing,
spending or contact step is present; instructions are not an OS sandbox.

Preview has no persistence or dispatch. A native Cancel-default confirmation
must approve the recomputed fingerprint; changed objective, current world,
project, employee identity/department/employment/provider settings or
malformed fields fail closed. Only exact normalized graph data is created in
the existing workflows table, disabled, with neither schedule nor event
trigger. Saving does not start any task. Later manual runs are a separate
operator decision and use the normal workflow engine and intake gate. Agent
settings can change after save; inspect actual staff/provider/permissions before
running; this slice adds no new capability or resource authority. Owner-entered
objective is stored in the workflow, so do not include private secrets.
Recognized secret patterns and template placeholders are refused.

Source tests drove the real HQ DOM through preview, edits, cancellation and
confirmed disabled save. A separate actual offline scripted test ran the saved
workflow, observed the initial and final human gates, approved each exact
file-write tool request and verified the four file bytes and task links. These
are labelled scripted fixtures, not AI output or a live product launch. Native
GUI/provider operation, model-based decomposition, independent artifact QA,
marketing, CRM, website deployment and end-to-end public release remain open.

Validation: 14/14 focused tests passed (including existing Automation and
Knowledge Desk regression). Full source Node suite: 595 tests, 575 passed,
one designed skip and 19 unchanged Discord AF_UNIX EPERM failures. Offline
rehearsal passed. Native-window execution and live-provider validation are
not claimed. Strict enterprise acceptance remains 0/16 complete, 15 partial,
1 planned.

## Integrated candidate checkpoint (2026-12-25 UTC)

The source tree combining the existing enterprise launch planner with
the staged release tools, safe world-package removal and 3D Crew Quarters
was tested as one candidate. The focused enterprise, organization, observer,
CLI and Update Center suite passed all 53 tests. The full Node suite ran
598 tests (578 passed, one designed skip, 19 unchanged Discord AF_UNIX
bind EPERM failures); the offline rehearsal passed. The actual Godot 2D
SDK and updater source rehearsals passed (84 updater checks), as did the
3D updater (30 checks), actual imported roster from both editions and
scoped observer of a real local scripted task. All 15 staged integrity
and release-check fixture tests passed using a clean committed tree.
These are Linux source and fixture checks only, not native install or
live inference validation. The seven previous candidate archive hashes
are from an earlier runtime tree; regenerate all required artifacts and
verify exact native checks before a stable release. The enterprise
acceptance manifest remains conservative; integration does not count as
a new completed acceptance criterion.

### Phase 5: Model Research Laboratory (read-only source slice)

Executive HQ now provides a Model Research Laboratory for the selected
world. It reads up to 100 active employees from the existing Harness,
validates each current provider configuration internally, and presents
only an owner-visible employee name, provider kind, sanitized model label
and execution route classification. No endpoint URL, worker identity,
key environment name, script contents or raw provider label is returned.
An opaque configuration digest detects stale choices. The existing
bounded returned-model usage projection supplies matching provider/model
history; that is world-wide history, not per-employee or per-endpoint
accounting. Reported and estimated counts remain distinct.

Compare up to eight employees for explicit requested input/output token
counts (0–10,000,000 each; nonzero total) and optional manual USD input/output
rates per million tokens (0–100,000, at most six decimal places). The exact
integer decimal calculator is shared with Treasury; no rate lookup,
persistence or provider invoice inference. A hidden/unspecified model label
or scripted provider cannot receive a price quote, and blank rates mean
unknown. Loopback candidates are presented first for local-first review;
within each route group known manual estimates go low-to-high. Other groups'
fixed display order does not imply a privacy or capability ranking. This
review order is not automatic dispatch or provider selection.

Loopback can relay externally; worker machines run elsewhere; Claude Code
uses the owner's service sign-in; remote HTTP-compatible API traffic leaves
the device. Scripted fixtures, including scripted work on worker machines, are not AI. No capability, availability,
context-window, latency, quality, billing, or endpoint privacy was measured.
No cached-token discount, failed-call fee, subscription or hardware cost is
included. The comparison never runs a model, probes an endpoint, modifies
provider/agent configuration, creates a task or event, grants permissions,
or spends funds. Independent review identified that calling the ordinary
HarnessHub accessor on an unopened world could create a database, start a
runner and resume a worker. The laboratory now reads only an existing open
harness whose root exactly matches the selected world. Unopened or mismatched
worlds report unavailable and create no database, runner or worker connection.
Forged fields, over-limit inputs, stale configuration,
inactive or foreign employee IDs, and stale world scope are refused.

Actual HQ DOM comparison and recalculation, real Harness read-only
projection, exact decimal math, unknown costs, route classifications,
secret-safe metadata, invalid/foreign/stale input refusal and unchanged
task/agent/event records were tested. Treasury regression reuses the same
math and preserves recorded usage semantics. Native desktop, live model
health, capability and policy-constrained routing, integration adapters
and actual monetary accounting remain outstanding.

Validation: 8/8 focused checks passed (Model Lab, Treasury, HQ Launch and
Knowledge Desk); separate same-world-ID/different-organization-root scope
and unopened-world no-runtime/no-database checks passed, including an
existing unopened database whose queued task and event count stayed unchanged. Full source Node suite: 602 total, 582 passed, one designed
skip and 19 unchanged Discord AF_UNIX EPERM failures; offline rehearsal
passed. No native GUI or live model evidence claimed. Strict enterprise
acceptance remains unchanged.

### Phase 6: Sales Department — first local CRM source slice

Executive HQ now opens the selected world's private owner-controlled sales
pipeline. A lead has a stable UUID, company label, one of the five stages
(lead, qualified, proposal, won, lost), optional private contact note,
optional date-only follow-up and an owner note. Counts derive from actual
stored active records by stage; archived records are counted separately.
Create, edit, archive and reopen are explicit owner actions. Archival is
reversible and retains saved fields, including stage; no permanent deletion
or automated outreach exists. Follow-up is a date note only, not a reminder.
The UI exposes conventional labeled controls and a separate saved-company
directory without requiring traversal of a new physical sales office.

The existing world Harness SQLite settings table stores one versioned
data-only record, limited to 100 leads including archived entries, company
120 characters, contact 240, notes 1000, and a canonical Gregorian date
within 2000–2100. Known credential-shaped values and control characters
are refused; this is not a general sensitive-data detector. Do not enter
credentials or unnecessary contact details. Notes are not encrypted and
are included in a selected-world backup. Owner-selected recovery into a
new organization preserves only a strictly validated canonical CRM record
with a fresh revision, dropping invalid records and unrelated setting
keys in the existing disarm transaction. Restored work remains unarmed.

A revision compare-and-swap rejects stale edits. The desktop adapter checks
the actual main-selected world/root and a short-lived opaque open-Harness
scope even for an initially empty pipeline; no path or profile is
renderer-supplied. Neither operation opens an unopened Harness, initializes
a database, starts runners or resumes workers. Sales records are not
included in the generic Harness state, memories, agent retrieval, events,
logs, prompts or task input. They remain plain local owner data, not
protected against a person with access to the underlying profile or backup.
No network access, sending, scraping, inference, task dispatch, financial
activity, credentials, provider changes, or permission grants occur.

Validation: real HQ DOM create, edit, archive and reopen exercised against
an actual Harness. Focused and related regression tests (20/20) exercised
counts, storage restart, no generic state or memory leakage, malformed and
oversized inputs, stale revisions, foreign organization roots, reopened
runtime scope, no opening of a queued-world database, exact canonical
backup/restore with revision rotation and malicious setting omission.
Scripted model fixtures are not AI. Native desktop, Godot parity, physical
office, automated scheduling, CRM import/export beyond reviewed backup,
sales pipeline analytics beyond counts, marketing/media work, live
integration and end-to-end launch execution remain unverified or absent.
No strict enterprise criterion is newly complete.

Full source Node suite: 607 total, 587 passed, one designed skip and 19
unchanged Discord AF_UNIX EPERM failures in this restricted environment.
Offline rehearsal passed. Independent source review also passed its
11/11 CRM tests, including a real offline Runner request/event/memory
isolation fixture. Native platform and provider checks were not run.

### Phase 6: Marketing Department — first Campaign Draft Review source slice

Executive HQ offers an owner-only campaign draft review desk over the
existing product-launch project workspace. Choose one of up to 100 current
projects and exactly `research.md`, `campaign.md`, or `review.md`. The
application reads a nonempty regular UTF-8 file up to 64 KiB, calculates its
SHA-256 from the actual bytes, and shows those bytes decoded as literal
plain text. It never interprets Markdown, runs HTML, follows links, loads
remote content, or executes the file. Missing files and unknown authorship
are not evidence of completed work; file contents and research accuracy
are not verified by this desk.

The workspace and file are confined to the existing Harness project root
and fixed allowlist. Symbolic links, junctions resolved outside the exact
directory, hard links, nonregular files, invalid UTF-8, unsafe control
characters and recognizable credentials are rejected. The reader checks
directory identities, file descriptor identity, size, modification/change
times, and file identity again after reading. Linux with procfs holds
directory descriptors to anchor traversal; other platforms use portable
pre/open/post stat and canonical-path checks. This detects observed file
replacement or mutation, but is not OS sandboxing against a hostile
same-account process deliberately racing filesystem operations. Use trusted
local project workspaces. No private host path or file body is logged.

An owner may explicitly mark the exact previewed bytes
`accepted-for-draft` or `revisions-requested`. The main-side adapter
requires the same selected world/root, opaque open-Harness scope and
one-use preview ticket; saving compares the current register revision and
re-reads the exact file, rejecting changed bytes. The existing SQLite
settings table stores at most 300 latest decision records (project ID,
fixed filename, SHA-256, byte count, decision), never file bodies or
prompts. The next inspection reports a previous decision as stale if the
bytes differ. Neither accepting nor requesting revisions changes task
status, workflow approval, progression, model configuration, permissions,
memory, events or automation. It never contacts a customer, deploys or
publishes anything. It does not open or resume an unopened world. Receipt
metadata are local and unencrypted; restore drops this settings record by
design because selected-world backups omit workspace files. A restored
project must be inspected anew.

Tests exercise actual local bytes and DOM literal rendering, owner
decision/reopen persistence, stale file/revision/replay and foreign-root
rejection, unopened queued work, malformed file types/encoding/size,
descriptor substitution and mutation during reading, and actual backup
receipt removal. Native platform testing, campaign generation/management,
media workflow, verified source research, physical Marketing offices,
Godot parity and external publishing remain open; no strict acceptance
criterion is newly complete.

Validation: 6/6 focused campaign checks and 25/25 related campaign, CRM,
launch and backup tests passed. Full source Node suite: 613 total, 593
passed, one designed skip, 19 unchanged Discord AF_UNIX EPERM failures.
Offline rehearsal and diff check passed. No hosted, native or live inference
evidence is claimed.

The native Electron acceptance journey is staged as well: it opens the
actual scratch project draft, checks literal text and SHA-256, records a
draft-only decision, changes the file and verifies stale review refusal. It
has not been run in a native graphical Electron window on this host.

### Phase 6: Media Production Studio — owner-authored caption export source slice

Executive HQ offers a first functional media preparation desk: choose an
existing project in the selected organization/world, manually enter
1–100 ordered, non-overlapping start/end millisecond ranges within 24
hours, and enter plain single-line caption text (1–400 characters per
cue). The local deterministic formatter produces a valid SRT structure
with sequential indices, `HH:MM:SS,mmm` timestamps, UTF-8 text and fixed
LF line separators. Invalid, overlapping, empty, out-of-range, malformed,
control/format-character, Unicode line/paragraph separator, markup or recognizable credential inputs are
refused; the complete output is bounded to 128 KiB. This is owner-authored
subtitle preparation, not transcription, automatic synchronization, AI
generation, rendering or verified media compatibility.

The exact bytes, byte count, cue count and SHA-256 are previewed as literal
text. Selecting or editing cues invalidates the renderer's preview; the
main-side one-use ticket holds exact canonical bytes and project identity
rather than accepting a renderer-provided output path or body on save.
A Cancel-default native confirmation names the project, fixed
`captions.srt` filename, cue/byte counts and exact digest. A cancelled or
stale confirmation creates no file. Confirmation does not grant future
write permissions or workflow approval. The selected world/root and
opaque open-Harness scope, project metadata and exact directory identities
are revalidated before and after the native confirmation. The desk cannot
initialize or resume an unopened Harness.

The only destination is a new `captions.srt` in the selected existing
project workspace. It must not exist, even as a dangling link or
directory. The writer uses the existing workspace relative path guard,
exclusive descriptor creation (0600 where supported), non-following
flags and directory identity checks. Linux with procfs anchors traversal
through held directory descriptors; other platforms use portable
canonical-path and identity checks. It verifies size, file identity and
exact readback bytes after fsync before returning a receipt. On write or
verification error it reports failure, does not delete a possibly
replaced path, and may leave an incomplete new artifact for manual
inspection. It cannot guarantee OS-level protection against a hostile
same-account process racing filesystem operations; only trusted local
workspaces are supported. Native installation and permission behavior on
other platforms is unverified.

The receipt reports the verified local relative filename, SHA-256, bytes,
cue count and existing project ID. No additional DB, saved prompts, task
dispatch, events, inference, credentials, external sending, audio or video
generation, or publication is involved. The generated subtitle file is
unencrypted and is excluded from selected-world organization backups
alongside other workspace artifacts; keep a separately reviewed copy if
needed. It may be opened in an appropriate user-controlled editor. No
media player timing test or export to a publishing platform has been run.

Source tests drive real HQ DOM preview, edit invalidation, cancellation and
confirmed export, actual exclusive file creation/readback, invalid
timestamps/text and malicious paths, one-use ticket, concurrent
confirmation refusal, stale world/root/project/directory, no unopened
queued-work dispatch, hardlink/symlink/existing-file refusal, and an
injected incomplete-write failure. Native dialog code is present, but
source tests use a callback fixture, not physical desktop clicks.
Broader media production, actual image/video/voice adapters, audio
synchronization, asset queues, physical media studio, Godot parity and
product-launch acceptance remain open; no strict acceptance criterion is
newly complete.

Validation: 6/6 caption source tests, 20/20 related caption/marketing/CRM/
launch tests, full Node suite 619 total, 599 passed, one designed skip and
19 unchanged Discord AF_UNIX EPERM failures. Offline rehearsal and diff
check passed. No hosted, native or live inference tests claimed.

The staged native acceptance journey now enters an owner caption, checks
exact SRT preview/hash, tests Cancel-default confirmation and no write,
creates the actual scratch project file on explicit approval, and refuses
overwriting those bytes. Native dialog clicks are still represented by
the existing test stand-in; this journey has not been run in the native
Electron window here.

### Phase 7: Engineering Department — recorded project handoff board

Executive HQ now offers an owner-only Engineering Evidence board for an
existing opened world and selected project. It reads bounded current named
checks and their latest stored outcomes, project task-state counts and
pending tool-approval counts directly from the existing Harness database.
Project choices and rows are capped, world/root tickets are checked, and
unopened or closed worlds never start a runner. The board does not call
Git, resolve programs, run checks, dispatch employees, grant permissions,
or mutate the database; existing Engineering Lab controls remain available
separately for explicit user actions. Check commands, arguments, raw
output, task prompts, private results and credential fields are not
included in this overview.

A recorded pass is historical. The board flags changed check names,
commands or later definition timestamps and reports an ambiguous
same-millisecond edit as unknown. Even matching command/name and older
definition time do not verify the current source revision or the exact
full check policy: the stored run does not have that evidence. No release
sign-off or production readiness is inferred. Inconsistent stored pass
rows (including a nonzero exit code) are labeled invalid, not success.

Source tests exercised actual successful and failing local check processes,
a scripted pending file-write approval without approval or write, definition
changes and inconsistent stored rows, read-only selected-world/org scope,
unopened queued-task refusal, and the actual HQ DOM displaying historical
evidence and an unverified source revision. Native UI and later engineering
deployment/repository integration remain open.

Local focused checks passed (3/3), including refusal of a corrupted
oversized SQLite timestamp and omission of secret-pattern check names
caught in independent review. Full source run on the initial evidence
slice: 623 total, 603 passed, one designed skip and 19 unchanged local
Discord AF_UNIX EPERM failures; offline rehearsal passed. Final combined
candidate is rechecked separately.
### Phase 7: Web Development Studio — first owner-authored static website source slice

Executive HQ now opens a local Website Studio for the selected existing
Harness project. The owner supplies a business name (100 characters),
headline (140), description (500), one to five service labels (120 each),
and informational next-steps text (160). Two fixed palettes are available:
sea glass and warm concrete. All content is explicit owner copy; no
business claims, contact information, testimonials, prices or facts are
invented. This is a single-page English-language draft, not an AI website
generation service or deployment. The next-steps section has no clickable
action, since the owner has not supplied an authorized destination.

The original deterministic template emits complete UTF-8 static HTML
with viewport metadata, a title, semantic page landmarks and headings,
responsive inline CSS, and a restrictive Content Security Policy
(`default-src 'none'`, inline styles only, no forms or external resources).
Owner fields are escaped as text, never inserted into URLs, CSS,
attributes or executable markup. Bounded valid text is required; control,
format, surrogate and Unicode line/paragraph separators and
recognizable credentials are refused. The entire output is limited to
32 KiB. The HQ visual approximation uses safe DOM text nodes with the
same fixed palettes; it never executes the HTML, uses an iframe or
retrieves external content. An expandable literal source preview shows
the exact exported bytes and SHA-256. This is not a live browser layout,
SEO or accessibility conformance audit.

The main side retains one exact draft preview ticket. Native confirmation
defaults to Cancel and displays project, fixed filename, byte length and
SHA-256. The same open Harness/world/root, project metadata and directory
identities are verified before/after confirmation. The backend does not
accept an arbitrary output path, HTML, theme stylesheet, or export body on
save. The only destination is a new `website-draft.html` inside the
selected project's existing workspace. It cannot replace an existing
name. The audited caption export's path guard, allowlisted filename,
exclusive descriptor creation, Linux parent-descriptor anchoring,
portable canonical path/identity checks, fsync and exact readback now
live in a shared local writer module. Both captions and websites use
that writer with their own fixed filenames; it is not exposed as a
generic file action. Partial-write or verification errors cannot produce
a success receipt and can leave a partial new artifact for manual review.
This remains local trusted-workspace handling, not an OS sandbox
against deliberately racing same-account processes.

The exact verified local file receipt reports project ID, relative
filename, bytes and SHA-256. There is no additional DB, new task,
agent dispatch, provider request, permission grant, event, launch approval,
network connection or external deployment. The exported HTML is local
plaintext and is excluded from selected-world organization backups with
other workspace files. The owner must retain and review a separate copy
before any future publication. No live website, hosting, form, SEO,
accessibility checker, customer website subscription, or autonomous
website workflow is claimed.

Source tests exercise parsed actual HTML structure and exact escaped
owner data, hostile markup displayed literally in HQ (no inserted
elements), deterministic theme differences, input bounds and secret
checks, real exclusive file creation and exact verified bytes, cancelled
and stale confirmations, project/directory replacement, ticket replay,
foreign root and unopened queued runtime refusal, filesystem links and
partial-write failure. Existing caption tests continue through the
same shared writer. Native dialog code exists, but the tests use callback
fixtures and linkedom rather than native browser or desktop interaction.
Physical studio, Godot parity, real website accessibility/SEO audit,
deployment and full automated launch workflow remain open. No strict
enterprise acceptance criterion is newly complete.

Validation: 12/12 website and refactored caption focused checks; 26/26
related website/caption/marketing/CRM/launch tests. Full Node source suite:
626 total, 606 passed, one designed skip and 19 unchanged Discord AF_UNIX
EPERM failures; offline rehearsal and diff check passed. No hosted,
native browser, device or live model verification is claimed.

### Phase 8: Engineering District — direct operational desk routes

The existing Electron Dream Colony Engineering District on the spatial map
now opens two actual tools directly: Engineering Evidence and Website
Studio. The district's existing Engineering Lab, Employee Office and
Arcade QA entry remain available. Selecting the district by map or
conventional district controls and opening either desk keeps the colony
map underneath; Back returns to the map's selected district. No world
traversal or unlock is required: the same direct buttons also appear in
the Atrium's Station tools and Station desktop launcher. The original
Executive Headquarters routes still work.

These are the existing operational panels, not another implementation or
simulated department: Engineering Evidence reads real recorded project
check/task state without running a check or asserting release readiness;
Website Studio prepares an actual owner-authored static local HTML draft
through its existing native approval and exact-byte file export.
Merely selecting the district or opening an overlay adds no execution,
network, provider, permissions or task transitions. No new database,
map asset, route geometry, Godot feature, virtual economy, agent animation
or fictional status is introduced. The new direct overlays keep their
existing interactive sections during passive map/world refreshes; unsaved
website copy and displayed evidence are preserved in that same open
world. A change to a different world closes the desk, discards unsaved
drafts and rejects calls from the old mounted world. The main-side
existing owner/Harness scope and native exact-preview checks still apply.

Source tests select the real Engineering District map SVG and check its
accessible directory selection, read a real persisted offline check
(without exposing captured output or dispatching another check), return
to the district, prepare and write a real exact HTML draft through the
existing native confirmation callback fixture, preserve the open DOM
draft and preview across passive updates, and access the same desk
without traversal via the Atrium and Station desktop. A real world
switch closes the old unsaved panel without writing. Existing map
navigation, all-district panel reachability, launcher and original HQ
workflow tests remain intact. This is a small spatial integration in the
existing Electron map, not a fully built physical enterprise office or
real-time avatar animation system. Native graphical navigation,
screen-reader operation, Godot/city parity, other department offices and
expanded visualization of verified execution events remain outstanding.
No strict enterprise acceptance criterion is newly complete.

Validation: 30/30 focused and related real map/launcher/HQ/UI source
tests passed, including the new end-to-end local spatial desk interaction.
Full Node source suite: 630 total, 610 passed, one designed skip and 19
unchanged Discord AF_UNIX EPERM failures. Offline rehearsal and diff check
passed. No hosted or native graphical validation is claimed.

### Phase 9 / 10 integration gate checkpoint

The existing HQ now retains its actual unsaved CRM/website drafts on passive
refresh and closes on a world change; explicit organization operations still
refresh authoritative selection. Keyboard focus is restored after CRM actions.
The real 100-record source DOM exercise and independent source review passed;
this is not a native latency/FPS measurement. Compact-window and reduced-motion
Electron acceptance was added but cannot run on this host. See
[accessibility evidence](../enterprise-accessibility-gate.md).

The [security integration gate](../enterprise-security-gate.md) exercises
actual local recovery across matching historical IDs, stale source export
and campaign tickets, changed CRM scope/revision, voided approvals and
disarmed tasks. No inference or unauthorized file writes occurred. A new
explicitly confirmed local export works. The
[migration evidence](../enterprise-migration-gate.md) records real prior-source
SQLite reopen and restore, and 74/74 historical/recovery source tests.
Combined focus suite: 77/77 passed. Full source: 631 tests, 611 pass, one
intended skip and 19 unchanged host Discord AF_UNIX EPERM failures. Native
Enterprise compact-window, cross-edition parity, released binary migrations,
live providers and exact release gates remain unverified. No stable release or
full milestone acceptance is claimed.

### Phase 10 integrated launch and packaged Linux core checkpoint

The [actual offline launch rehearsal](../enterprise-launch-rehearsal.md)
now exercises owner approval, project-scoped knowledge, existing scripted task
runner, four exact approved writes, campaign draft review, manual confirmed
HTML export, actual five-file SHA-256 check, recorded zero model token usage
and restart without dispatch. This is synthetic fixture data, not live market
research or autonomous AI output. Independent related source checks 22/22.
The [exact packaged Linux evidence](../enterprise-packaged-gate.md) records
three identical 218-file archives (126203792 bytes), verified extracted core
tests 72/72 using actual Electron Run-As-Node. It is not GUI acceptance.
Full npm audit now reports high-severity dev dependency-chain entries; the
zero-vulnerability release gate remains blocked even though the production-only
audit reports zero. No waiver or stable release is claimed.

The subsequent scoped parser override removed the development audit finding
with ordinary full npm audit reporting zero, clean installation, independent
47/47 UI and launch tests, integrated full suite 632/612 passes, one skip and
19 unchanged host AF_UNIX EPERM failures. Exact remote candidate
`697db26` independently repeated three Linux archives and 72/72 extracted
core tests. [Dependency rationale](../enterprise-dependency-gate.md) and
[packaged digest](../enterprise-packaged-gate.md) record the proof. Upgrade
upstream when compatible; native checks and other acceptance remain open.

### Phase 5 follow-up: opt-in local MCP organization census

The existing counts-only civilization report (see
[Civilization Report](CIVILIZATION_REPORT.md)) can now be read over the
bundled MCP stdio transport without exporting a report file. This is an
optional mode of the existing receipt server, not a new service or
additional database. The local operator must explicitly configure a
trusted client with the installation's absolute **base profile** path and
the selected organization ID:

```text
node scripts/mcp-receipts.js --organization-census ABSOLUTE_BASE_PROFILE SELECTED_ORGANIZATION_ID
```

Use the saved `selectedId` from the installation's local
`.enterprise/catalogue.json` (it selects the next normal application
launch); use the literal `legacy` for an existing installation which
has never created an organization. Do not copy the catalogue into the
client or send it to another machine. This mode reads only the explicitly
selected organization's existing **original/default world**, not the
current graphical client's active child world. The client cannot select
another organization or world through tool parameters. Do not use a
client that forwards the counts, path or configuration to an external
provider without separate review and authorization.

After the existing MCP initialization, `tools/list` exposes only
`organization_census` and it accepts only an empty object. The return
value is the existing versioned counts-only contract: active/former
employees, departments, assigned/unassigned active employees and office
occupancy state. It is a snapshot of stored data, not live execution
telemetry. Names, agent IDs, organization IDs, tasks, memory, credentials,
source contents, receipts, and operational actions are not exposed in
this mode. The existing receipt mode and desktop receipt client remain
available separately.

The process verifies the exact saved selection, existing canonical
original-world profile, Harness directory and database identity before
serving requests, and verifies again around each read. The scope expires
permanently on observed catalogue/profile/database replacement or changed
selection; a reselected ID still requires a new explicit launch. Missing
or corrupt records fail closed. The existing registry validates known
database sidecars and profile boundaries; the implementation does not open
Harness or start queued tasks. Each census uses the existing read-only,
query-only SQLite snapshot, not a copy operation. SQLite may maintain
read-side WAL bookkeeping. This is an application-level restriction for
a trusted local process, not OS tenant isolation; same-user filesystem
races, in-place malicious database edits, and forwarding by a client are
not completely prevented. No credentials, listener, HTTP transport,
shell tools, paid inference or external connector has been enabled.

Actual stdio child-process tests exercise protocol initialization, exact
selected scope, rejection of foreign organization/world/tool arguments,
separate real profile counts, denial after reselection, stale database
replacement, and missing/hard-linked/corrupt DB failure. The existing
queued tasks and database bytes remain unchanged in the successful fixture.
Broader MCP context/tools, external clients and provider integrations
remain open; no new strict Enterprise acceptance criterion is complete.

Source validation: 5/5 new real subprocess tests and 21/21 focused
MCP/organization/backup/civilization regressions. Full source suite before
the final additional malformed-path assertions: 640 total, 620 passed,
one intended skip, 19 unchanged host Discord AF_UNIX EPERM failures.
Offline rehearsal and diff whitespace check passed. No native package,
external MCP client, external model or public release tested.

### Reviewed recurring operations (Automation Plant)

Executive HQ links directly to the existing Automation Plant in the
currently open organization/world. This is the same persisted Harness
workflow engine, not another scheduler. A manual workflow remains
explicitly runnable even when its automatic starts are switched off.
A newly created scheduled or task-completion workflow is saved off.
Saving a changed schedule, trigger, project or executable graph on an
automatic workflow disarms its future starts; re-saving an identical
configuration preserves the existing enabled state and due clock. Existing
already-armed workflows are not silently rewritten on upgrade.

Review the saved workflow, then use **Turn on** separately. The desktop
submits the exact reviewed policy fingerprint, checked against the
current database row inside the existing writer transaction. The
fingerprint is not a credential: it binds the profile, workflow,
project, name, complete definition, timing/trigger, revision and state
without revealing the profile path. Missing, stale or foreign fingerprints
cannot arm an automatic workflow. Changes to automatic policy, name,
arm or disarm advance its existing persisted version; even changes
reverted in the same millisecond cannot resurrect a prior review.
Manual-only workflows keep their existing graph-version behavior.
Disarming is available even for a historical workflow referencing a
former employee and does not cancel an already-started run; **Cancel
this run** and **Stop All** keep their existing semantics.

The existing local CLI `workflow on NAME` remains an explicit operator
action and compares the exact freshly read named workflow. For a previously
reviewed CLI view, `workflow show NAME` exposes its `reviewToken` and
`workflow on NAME --review TOKEN` compares it instead. Local API clients
must read the reviewed workflow, save any changes separately, and submit
`{ "enabled": true, "reviewToken": "..." }` to the existing workflow
update operation. A fingerprint is not permission to skip any task,
tool, budget or provider review. It covers the workflow policy, not a
snapshot of independently mutable model/agent/tool settings; those
settings retain their existing checks. Do not use automated enablement
to bypass review.

A due-row candidate is rechecked under the SQLite writer lock before its
clock is advanced and a run is begun; a concurrent disarm/change cannot
authorize the stale scan. Clock and database run/step writes commit
together. If a start fails, its partial database work is rolled back
and only that unchanged due occurrence is consumed as a skip. This is
database atomicity, not rollback of arbitrary external effects. Existing
single-active-run, approval, missed-time coalescing and pause behavior
remain; manual start/delete active-run checks now also execute under the
same writer lock.

The in-process source rehearsal used two real isolated organization
profiles, next-launch selection without switching open work, an
explicitly armed scheduled approval gate, first-run denial, closing and
reopening the selected original profile three days later, one missed
occurrence, denial of foreign workflow IDs, separate actual scripted
file-write approval, final workflow review, and revocation. The local
fixture wrote real bytes with zero model tokens and no API billing
evidence; scripted output is not AI. Source tests also exercised a
second real SQLite controller disarming between the scan and claim,
rollback after an injected start failure, a former employee on a
historical graph, exact policy review/ABA refusal, CLI/API and actual
HQ/Automation Plant DOM controls. Native desktop tests, physical
department parity, live providers and broader external event triggers
remain outstanding; this criterion stays partial.

Runtime focused independent checks: 40/40, full Node source: 645 total,
625 pass, one intended skip, 19 unchanged host Discord socket permission
failures. Offline rehearsal exit 0. Final recovery fingerprint assertion
passed the six existing recovery tests. A source-only application test
is not native or device validation.
