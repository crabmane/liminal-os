# Multiverse architecture and boundaries

## Current baseline

Electron is the established feature baseline and Godot is a separate preview. Electron already has a Node/SQLite harness and explicit tool approvals. Godot uses its own profile and supports scoped local recipes, advisory model jobs and fixed Ollama/Anthropic/OpenAI endpoints. It does not yet consume the same headless runtime or database. Neither edition should silently open or migrate the other's live profile.

## Implemented world/travel seam

Godot now loads an allowlisted bundled graph by world ID. The local profile stores a versioned travel ledger keyed by traveler, while the task board and provider permissions remain in their existing separate records. Journey records are reconciled against current system time on reopen. This is a local navigation simulation, not synchronization between devices or a background runtime service.

## Implemented application-lifetime core

The Godot root owns `LiminalCore` as an autoload. It holds the profile, workbench, and model transport, and keeps pending jobs alive while an individual scene is unloaded or replaced. The station subscribes to a typed completion signal; the core, not a renderer, saves the result. The v1 status snapshot exposes only dispatch state, the active crew label, and counts (no prompt, key, path, or note content). Each crew member can store a model/provider default, and a job can override it; neither default nor override authorizes a request. Dispatch checks both the selected input fingerprint and the exact provider request fingerprint.

The core runs in the same Godot process, needs no graphical scene, and has no inbound listener. It is not a daemon, remote worker, or shared SQLite runtime with Electron. Exiting the whole process can interrupt active work. Persisted interrupted jobs are marked failed on reopen and not retried automatically.

## Local read-only protocol and ownership

The Godot profile has a single writer via atomic directory creation on that device. A second process can inspect a read-only snapshot but cannot save tasks or notes or dispatch model requests. A clean exit releases the owner's lock. After an abrupt exit the lock intentionally remains; remove it only once all local LIMINAL OS processes are closed and the profile has been backed up. This first gate is for the same native profile on one machine, not an OS security boundary, network-share lock, or a multi-device runtime.

The source CLI, `godot --headless --path editions/godot --script res://src/runtime_status.gd -- --runtime-status`, prints a versioned JSON status line without creating a station, claiming the writer lease, or invoking a model. It reports last persisted task counts and whether a lease directory exists, not live telemetry from the other process. The text contains no prompts, secrets, note contents, or project paths.

The same source CLI accepts `-- --worker-preflight` in place of `-- --runtime-status`. Its v1 JSON reports only a readiness category and, when waiting, a retry interval. It checks the saved approval, task, scope and permission against a read-only snapshot. A ready result is advisory: the worker still has to take the lease and revalidate, and the command does not test provider credentials, connectivity or model availability. It cannot consume the ticket or change the profile.

## One approved headless task

A model task preview can save one ten-minute handoff for the same-device CLI worker. The ticket stores the selected provider/model, instruction text, and exact approval fingerprints locally; it does not duplicate the selected note or store a key. No inference happens at approval time. The desktop must release its writer lease before `worker_once.gd` can acquire it. The worker consumes the ticket before any outbound request, then reconstructs and revalidates the task and approved payload. Stale, expired, revoked, paused, or replayed approvals never dispatch. A crash after consumption requires a new approval; it is not retried. This is a one-shot process without a graphical scene or inbound listener, not a daemon or automatic scheduler.

## Proposed seams

- **Persistent LIMINAL CORE:** one authoritative agent/project identity, task lifecycle, memory scope, provider choice, permission ledger, receipt and event stream. Adapt the existing headless harness before considering a replacement. Design a versioned typed transport; default to same-device IPC, not a listener. An exact request fingerprint binds a decision to provider, destination, scope and input; no transport allows raw shell or arbitrary IO.
- **World/scenes:** load from a versioned registry by non-path world ID. One active world renderer should suffice; background execution belongs to the runtime. A package's declared capabilities describe a request, not a grant. Start with built-in/data-only worlds; externally supplied scripts, paths, plugins and integrations remain untrusted.
- **Travel:** the first slice is mall hub → ETERNAL TRANSIT → SOMNIA, with persisted traveler/world identity and a route back. Display a journey as navigation/a simulation, not proof of model work. Changing worlds does not start, approve, cancel or rewrite model tasks, change file access, or copy credentials or memories. The same local records remain the source of truth.
- **Time:** system time is the wall-clock source for timestamps; environmental time or weather is a separate projection. Measure short intervals using a monotonic timer when available. Persist only necessary journey data, clamp predictions on resume, and show fictional time as fictional. No dedicated background service is assumed.
- **Safety:** local default; fixed/selectively approved providers; no implicit egress, public exposure, Git publication, payments, or executable extensions. Keep credentials out of saves, event logs, artifacts and commits. Preserve capability gates on any adapter migration. File import/export, model approval, and installation remain separate decisions.
- **Verification:** add isolated test fixtures and a restart check. Compare task and credential scope before and after travel, assert zero provider dispatch, and report which tests rely on simulated providers instead of real inference. Keep build acceptance separate from interactive reliability and physical-device verification.

## Shared read-only task-count contract (v1)

Two existing entry points now expose the same `core_summary` response shape:

- Electron: authenticated `GET /v1/core-summary` on the existing opt-in loopback harness API. Do not expose that API on a network or share its token.
- Godot: `godot --headless --path editions/godot --script res://src/runtime_status.gd -- --core-summary`. This command does not acquire a writer lease.

The response contains `version`, `operation`, `edition`, `available`, `dispatch_paused` and `tasks`. The task keys are `queued`, `running`, `waiting`, `done`, `failed`, `cancelled` and `other`; values are counts of recorded states. Electron maps approval and dependency waits into `waiting`. Godot leaves a task awaiting explicit action as queued and reports `available: false` with null counts and pause state for an unreadable profile or invalid Workbench section. This is deliberately not a job-execution protocol, shared backend, or live model connectivity check. No identity, credentials, plans, paths, approval content, or request bodies cross this boundary.

### Deterministic worker job

The Godot Workbench's existing one-use handoff slot also accepts a version 3 ticket for the bundled Arcade QA recipe and a built-in crew member. The desktop shows the existing fixture input, saves its exact Workbench fingerprint on explicit approval, and cannot run that task directly while the ticket is staged. The source worker consumes the ticket, rechecks the same paused state, task, dependency and fingerprint, and stores the result through Workbench before returning `done`. No model, sensitive input, network, or external program is part of this recipe. Old preview versions do not understand v3 tickets; revoke a pending ticket before switching to an older version.

The optional Node source client `npm run arcade:worker` uses the bundled Godot `offline_worker.gd` entry point for execution through a trusted `godot` on PATH. Execution takes no input arguments. The optional read-only preflight below has a separate entry point. Both pass only ordinary profile/OS environment variables. There is no listener or Electron database access. The Godot worker remains the single writer and checks offline-only eligibility before consuming any approval. Its exit confirms the local receipt, not a copied Electron result. A no-success status can mean no valid approval, an active desktop, or a failed write; check the Workbench on reopen before staging another run.

### Bounded task lifecycle trace (v1)

Read one task's persisted state and up to 16 retained state transitions, oldest
first. This is not a complete audit trail, an authorization receipt, telemetry,
or a bridge between profiles. Unknown or unreadable records return
`available: false`, `state: null` and an empty `recent` array. Responses
never include the task ID, creation times, title, result, event reasons,
agent identity, file paths or provider data.

- Electron: authenticated loopback `GET /v1/task-trace/<task-uuid>`; approval
  waits are shown as `waiting`. Resuming an approved task records a new queue step.
- Godot: `godot --headless --path editions/godot --script res://src/runtime_status.gd -- --task-trace 1`
  (choose the local numeric task ID). This does not hold or modify a writer
  lease. A bundled deterministic job can go directly from queued to done.

### Offline-only worker readiness

In a source checkout with trusted Godot on PATH, `npm run arcade:worker -- --preflight` asks the authoritative Godot profile whether the offline Arcade handoff is eligible. It emits a versioned `arcade_preflight` state only. A model ticket is reported as `not_arcade_ticket`, not ready. A held lease, changed task, invalid profile and missing ticket are distinct results. `ok: true` means the inspection returned a valid answer, not that the task is ready. A ready result is advisory: the actual worker still takes the writer lease and rechecks the exact approval. The observer takes no lease, leaves the ticket intact and cannot run a recipe.

### Inspecting the persisted Arcade result from Node

After the existing offline worker returns its task number, run `npm run arcade:worker -- --trace-task 1` (replace 1 with that number). This invokes the existing read-only Godot observer, not the execution path. The Node client validates and returns just the redacted version-1 task state and bounded state history. It leaves task inputs and results, identity, time, filesystem paths, permissions and worker tickets out of the response. A successful inspection of a missing or unavailable task returns `available: false`; it does not indicate a successful task run.

### Infinite City spatial layer

The [city design](../city/CITY_DESIGN.md) and
[versioned registry contract](../city/BUILDING_API.md) supplement this
architecture. Godot 3D owns only its local spatial seed and primitive
scene. The paired bundled registry is a data-only versioned contract,
not a duplicate task database or shared writable operational state.
Future physical services must use existing scoped tools and owner
approval boundaries.
