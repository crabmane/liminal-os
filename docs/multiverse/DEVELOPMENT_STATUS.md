# Multiverse development status

## Audited starting point

- `main` at `006c843f67eb56b28b92c35badea1c1bc2435ba5` already contains the live local clock and lighting via PR #19.
- [PR #20](https://github.com/crabmane/liminal-os/pull/20), baseline head `1cd4305847963b3518539ad0d7c0a55db5fe2b79`, was open at audit. It adds the Godot edition, local Archive, offline command board, approval-gated Ollama/Claude/GPT review tasks, navigation and separate profile. Claude/OpenAI authentication and live inference are not established by the provider fixtures.
- On that exact baseline head, [Godot preview builds](https://github.com/crabmane/liminal-os/actions/runs/49907169242), [Linux acceptance](https://github.com/crabmane/liminal-os/actions/runs/49907169182), and [Windows acceptance](https://github.com/crabmane/liminal-os/actions/runs/49907169231) passed. Electron macOS ARM64 passed; [Intel Mac window acceptance](https://github.com/crabmane/liminal-os/actions/runs/49907169196/job/153810062052) failed the median step-to-frame threshold (67 ms vs. under 50 ms). This is not verification of later heads, hands-on hardware, or notarization.
- Existing references: [Godot parity checklist](../GODOT-PORT.md), [Dream Colony](../DREAM_COLONY.md), [build status](../BUILD_STATUS.md).

## Implemented first slice (Godot source preview)

Use the header’s World Directory or the Hypernet district button to board from the original mall to ETERNAL TRANSIT and then onward to SOMNIA. Select yourself or a crew member; each rider has an independent timed journey and saved location. Travel uses device wall-clock time and reconciles an overdue arrival after reopening. Journal entries are scoped to three SOMNIA research sites; Archive and Command Mode are still shared and accessible at every stop. This does not install external worlds, run a model, modify a permission, or change the existing task queue.

Godot 4.8 headless main-scene smoke verified route rejection, independent traveler arrivals, no duplicate arrival after reconciliation, a full return trip, saved location and field note after reload, and unchanged task records. The same source also retains the earlier synthetic loopback provider smoke. Exact-head hosted packaging for this new slice is separate from the audited baseline above.

## Implemented application-lifetime LIMINAL CORE (Godot)

Godot now uses a root-level core for approval validation, dispatch, provider response persistence and per-agent provider/model defaults. The current window is no longer the owner of the HTTP client or task ledger. A source smoke runs an exact-approved model task against a local protocol fixture, frees the station during a delayed reply, lets the headless runtime accept and save it without a station, then recreates the station and checks the saved result. It also checks stale approval rejection, persisted model defaults, and paused dispatch. No provider credentials or live model inference were used.

The travel-only [PR #21 preview checks](https://github.com/crabmane/liminal-os/actions/runs/49909749756) passed before the runtime change. Treat platform jobs for the runtime head as separate evidence.

## Single writer and redacted headless status (Godot)

The isolated two-process test verifies simultaneous ownership contention, no second-writer note changes or dispatch, clean release, stale-lock retention after a simulated abrupt exit, and a redacted version-1 status while a writer is present. This is a foundation for a future separate worker, not a process that keeps running after desktop exit.

## One-shot approved worker

A desktop preview can stage an exact model task, expire it after ten minutes, or revoke it. The source worker claims the profile with the app closed, consumes the approval first, runs one allowed request, writes the result, and exits. A local loopback test stages in one process, executes in a second, and verifies the saved result and the unchanged source. It also rejects expiry, an edited note, and replay with no requests. The fixture is synthetic; live model inference isn't claimed.

## Bounded start windows

The preview can stage one request for an earliest start of now, 1, 2, or 5 minutes. The original ten-minute expiry remains. Early invocations send nothing and do not consume approval. The manually started worker may optionally wait for the window through a bounded monotonic timer. Tests confirm early refusal, ticket retention, explicit revoke, unchanged expiry/replay behavior, and the existing separate-process completion. This is not a recurring scheduler or background service.

## Stop from a separate process

A worker-only stop signal is scoped to the current local writer lease. A second process can request cancellation without acquiring the profile writer lock. The worker revokes a waiting approval, or cancels its local HTTP request if already dispatched. A separate-process fixture verifies cancellation while waiting, no network request, no saved approval, clean lease release, and refusal when no worker exists. It does not prove the provider stops billing or acting once it received a request.

## Native model metering and attempt limits

The shared Godot core persists per-provider UTC daily attempt caps, reservations before outbound dispatch, and only token counts reported by the supported model APIs. Unknown token counts stay unknown, and there is no dollar estimate. A network fixture demonstrated that a third attempt is refused before another HTTP request and that the two successful responses contributed exact provider counts.

## Per-agent provider and Archive policies

The roster can restrict provider and attachment eligibility independently for June, Kit, and Moss across the desktop and worker. Exact review/approval is still required, and denial happens before a request can reserve quota or reach a provider. The local redacted change log stores only agent, switch, state, and UTC time. Tests include direct chat denial, user isolation, and a staged worker approval denied after revocation with no HTTP request.

## Local crew memory references

The Archive and Crew Quarters expose private, categorized references owned by one crew member. A reference pins a specific reviewed note revision, goes stale when the note changes, and can be removed without changing the note. References live in the shared local profile independently of travel and are never sent automatically. Smoke tests verify separation between agents, rejection of stale review, persistence after cross-world travel and reopen, and removal with the underlying note intact.

## Explicit memory-to-task handoff

A current Crew Memory reference can create a separate review task for its owning agent. The task and any headless handoff bind the reviewed source revision; edits or removing that reference block the request before provider use. A synthetic worker test verifies the revoked reference results in no network request. Agent memory is not silently retrieved or automatically attached.

## AFTERHOURS first operations floor

The fourth native world is reachable through ETERNAL TRANSIT. Its four local departments save briefs, team assignments, and links to existing Workbench records, showing their actual task status. The first slice does not start work, grant tools, send information, or change the underlying job when a crew member changes departments. The full phase still needs publication-free handoff exports and actual cost reporting; no dollar estimates or fictional throughput are shown.

## DEAD SIGNAL first local review terminal

The fifth native world has a retro review terminal. A founder can approve one selected Archive note revision for a deterministic text count. The receipt persists aggregate counts and UTC time, never a name, excerpt, assignment value, or secret. Tests check travel, rejecting a stale selection, report reopen, and omission of source identifiers. This is not a general repository audit, GitHub integration, autonomous scanner, or security finding.

## Next independently testable expansion

Add bounded task scheduling and a Stop control for a separate process before introducing a long-lived worker. Preserve per-request approvals, one writer, interrupted-run recovery, cost limits, and separate private/public reports.


Full shared-runtime parity, Electron save import, live provider tests, multi-agent orchestration, executable extensions, external worlds, and production distribution remain open. Record subsequent verified outcomes here or in the linked implementation evidence, rather than marking untested phases green.

## CROSSROADS first story depot

Travel to the frontier from ETERNAL TRANSIT. Separate universes contain fictional characters, private drafts, approved canon and recent revision history. Revising a draft does not alter canon; promoting it requires exact content and audience approval. Character views show only current canon approved for them. Copy current canon as versioned JSON without publishing or altering the real crew. Standalone tests cover scoped knowledge, stale approval, restart, read-only operation, and corrupted-version preservation. Multiplayer, agent writing and world-builder tooling remain outside this slice.

## ABYSSAL first evidence archive

Travel to the deep-sea evidence terminal to pin an existing local Archive note revision to a user-authored claim. The terminal distinguishes current, changed and missing revisions; it does not judge the truth of a claim. Revisions are checked again on save and reopen. Export a local report via clipboard or remove only the citation. No source bodies are copied and no sources are fetched. Research collaboration, outside documents and verified claim workflows remain open.

## POOLNET first focus sanctuary

Travel to a quiet poolroom, start a one-to-180-minute focus countdown, and explicitly record an early stop or completed session. A timer remains due after restart without claiming that you were actively working. The panel reads the local clock and does not run a background audio or render loop. Tests cover reopen, duplicate starts, backwards clock, late confirmation, persistence, and write failure. Ambient settings and project workspaces remain open.

## Community Catalog first data-only SDK slice

Schema 1 catalog recognizes local package metadata with namespaced IDs, versions and minimum dependencies. Tests cover unsafe fields, registry conflicts, exact approval, update and dependent removal, rollback and reopen. Metadata is not attached to the runtime world registry and cannot create scenes or run tools. The remaining SDK work includes safe scene/content loading and compatibility for world-based mechanics.
