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

### Verified Stop during an active headless request

An active worker reports `stopped` with its task ID only after the Cancelled state is saved. If saving fails, it reports an error. A separate Godot process requested Stop while the worker awaited a synthetic loopback response. The fixture verified the saved state, no reply in chat history, no replay, and lease release. A blocked temporary save slot in a disposable profile also verified the error path. Local cancellation does not prove remote provider work or charges stopped.

## Native model metering and attempt limits

The shared Godot core persists per-provider UTC daily attempt caps, reservations before outbound dispatch, and only token counts reported by the supported model APIs. Unknown token counts stay unknown, and there is no dollar estimate. A network fixture demonstrated that a third attempt is refused before another HTTP request and that the two successful responses contributed exact provider counts.

## Per-agent provider and Archive policies

The roster can restrict provider and attachment eligibility independently for June, Kit, and Moss across the desktop and worker. Exact review/approval is still required, and denial happens before a request can reserve quota or reach a provider. The local redacted change log stores only agent, switch, state, and UTC time. Tests include direct chat denial, user isolation, and a staged worker approval denied after revocation with no HTTP request.

## Local crew memory references

The Archive and Crew Quarters expose private, categorized references owned by one crew member. A reference pins a specific reviewed note revision, goes stale when the note changes, and can be removed without changing the note. References live in the shared local profile independently of travel and are never sent automatically. Smoke tests verify separation between agents, rejection of stale review, persistence after cross-world travel and reopen, and removal with the underlying note intact.

### Crew continuity across travel and isolated recovery

The existing multiprocess transit rehearsal also makes a recovery copy after arrival and reopens it from a separate Linux profile directory. It checks the same immutable ID after a rename, one arrival, a completed receipt and queued dependency, one retained grant and one revoked grant, and a reviewed memory reference that a same-name crew member cannot access. The copy differs only by the normal recovery rules (paused dispatch and no saved handoff); neither the source profile nor the copy is rewritten by the inspection. This is Godot same-version recovery evidence, not cross-edition identity sync or native installer rollback.

## Explicit memory-to-task handoff

A current Crew Memory reference can create a separate review task for its owning agent. The task and any headless handoff bind the reviewed source revision; edits or removing that reference block the request before provider use. A synthetic worker test verifies the revoked reference results in no network request. Agent memory is not silently retrieved or automatically attached.

## AFTERHOURS first operations floor

The fourth native world is reachable through ETERNAL TRANSIT. Its four local departments save briefs, team assignments, and links to existing Workbench records, showing their actual task status. The first slice does not start work, grant tools, send information, or change the underlying job when a crew member changes departments. The full phase still needs publication-free handoff exports and actual cost reporting; no dollar estimates or fictional throughput are shown.

## DEAD SIGNAL first local review terminal

The fifth native world has a retro review terminal. A founder can approve one selected Archive note revision for a deterministic text count. The receipt persists aggregate counts and UTC time, never a name, excerpt, assignment value, or secret. Tests check travel, rejecting a stale selection, report reopen, and omission of source identifiers. This is not a general repository audit, GitHub integration, autonomous scanner, or security finding.

## Next independently testable expansion

After the initial worlds and catalog, prioritize upgrade and release evidence, then stable user-created crew identities and independent scoped workflows. Keep existing per-request approvals and single-writer recovery. Do not enable live paid requests, public releases, or unrestricted tools without separate authorization.


Full shared-runtime parity, Electron save import, live provider tests, multi-agent orchestration, executable extensions, external worlds, and production distribution remain open. Record subsequent verified outcomes here or in the linked implementation evidence, rather than marking untested phases green.

## CROSSROADS first story depot

Travel to the frontier from ETERNAL TRANSIT. Separate universes contain fictional characters, private drafts, approved canon and recent revision history. Revising a draft does not alter canon; promoting it requires exact content and audience approval. Character views show only current canon approved for them. Copy current canon as versioned JSON without publishing or altering the real crew. Standalone tests cover scoped knowledge, stale approval, restart, read-only operation, and corrupted-version preservation. Multiplayer, agent writing and world-builder tooling remain outside this slice.

## ABYSSAL first evidence archive

Travel to the deep-sea evidence terminal to pin an existing local Archive note revision to a user-authored claim. The terminal distinguishes current, changed and missing revisions; it does not judge the truth of a claim. Revisions are checked again on save and reopen. Export a local report via clipboard or remove only the citation. No source bodies are copied and no sources are fetched. Research collaboration, outside documents and verified claim workflows remain open.

## POOLNET first focus sanctuary

Travel to a quiet poolroom, start a one-to-180-minute focus countdown, and explicitly record an early stop or completed session. A timer remains due after restart without claiming that you were actively working. The panel reads the local clock and does not run a background audio or render loop. Tests cover reopen, duplicate starts, backwards clock, late confirmation, persistence, and write failure. Ambient settings and project workspaces remain open.

## Community Catalog first data-only SDK slice

Schema 1 catalog recognizes local package metadata with namespaced IDs, versions and minimum dependencies. Tests cover unsafe fields, registry conflicts, exact approval, update and dependent removal, rollback and reopen. Metadata is not attached to the runtime world registry and cannot create scenes or run tools. The remaining SDK work includes safe scene/content loading and compatibility for world-based mechanics.

## Release verification increment

The Godot export workflow checks the four expected archive files against the checksum manifest before upload and tests rejection of missing, altered or unexpected archive files, malformed manifests and symlinks. Local deterministic ZIP fixtures cover the verifier; they are not a reproducible engine build or signature. To verify a downloaded preview locally, run `python3 editions/godot/tests/verify_godot_release.py PATH_TO_UNZIPPED_CI_ARTIFACT` from the source checkout. Independently verify the source and successful Actions run before trusting checksums.

## Lore wiki (documentation only)

`docs/lore/` holds a lore wiki of four pages: the colony's twelve districts, the starter crew and seed factions, the Platform 13 case, and the eight worlds. Each page cites the files it was read from at `278cb11` (the Platform 13 page was re-checked at `ee7cf9e` after the Service Concourse merged, and keeps that place in its own section: on main, lore still proposed, not canon) and marks each section Shipped, Design or Proposed. No product code, test or threshold changed. Check it with `python3 .claude/scripts/docs-lint.py --root . --docs-dir docs/lore`. The wiki does not decide what is settled story.

## Remaining before a full Multiverse release

Working slices are not whole phases. The active gates are in ROADMAP.md. In particular: finish Godot/Electron parity and upgrade/rollback; test live providers with explicit consent; extend identity and organization beyond the seeded crew; add real collaborative SOMNIA workflows and measured AFTERHOURS reporting; keep DEAD SIGNAL limited to authorized defensive work; deepen CROSSROADS and ABYSSAL workflows; add POOLNET workspace settings; enable safe data-only world scene loading. Final readiness still requires reproducibility evidence and actual platform install/upgrade/rollback checks, with signing status stated independently.

### Local profile compatibility safeguard

A malformed, oversized, or unsupported profile opens read-only instead of looking like a brand-new writable profile. Compatible version 1 saves initialize missing optional sections and preserve unknown fields. The smoke uses separate profile fixtures and confirms invalid bytes remain untouched. This is not Electron-to-Godot migration or a native, installer-driven rollback test. If this safeguard triggers, preserve the original profile and restore a known-good copy with the app closed; the app does not overwrite it or silently attempt repairs.

### Roadmap evidence ledger

Each row is a working slice where described, not a verified phase exit. Final percentages should be read as scope estimates, not schedules.

| Phase | Evidence in the preview | Main remaining exit condition |
| --- | --- | --- |
| 1 | Electron acceptance and five Godot hosted targets verified on earlier heads | Full parity, install and data migration evidence |
| 2 | Renderer-independent core, approved worker and provider fixtures; one offline sample saved identically by desktop, worker and Node client; one fixture review task sent and saved identically by desktop and worker; killed-owner rehearsals for an offline handoff and an in-flight model request; a saved task board this build cannot validate is left as saved; a usage record in another layout starts no request and is left as saved | Long-running work, broader providers, live tests with consent |
| 3 | Stable custom IDs, travel, reviewed memory, opt-in local text chat and scoped Workbench recipes; a recovery copy saved, checked, restored by hand and reopened through the desktop with ID, history, switches and change log intact; crew permissions saved in another layout stay closed and as saved; memory references in another layout or beyond the listed number are left as saved | Cross-edition identity, richer organizations, restore on a real install |
| 4 | Versioned built-in registry, selected world rendering; a community manifest, layout and room driven through the desktop across restarts, with manifests, a bundle and layouts that are not plain supported data refused and a saved catalog that cannot be validated neither listed nor loaded | Safe modular content loading |
| 5 | World Directory and central station in the mall; from a profile that never travelled, the floor reached and all nine rooms walked to and opened by keyboard, with Residences opening Crew Quarters, and the shared Command Mode, Crew Quarters and Archive opened by keyboard at the mall, aboard the train and at the station; each world's own room and the carriage desk offered wherever the traveler is and opened by keyboard at the mall; the floor, all nine rooms' signs, the colony map, the shared tools and one world's room also reached by pointer only, in a page that fits the window; the Greenhouse opening the SOMNIA outpost planner and the Passage Gate the Community Catalog, by keyboard and by pointer; the Botanical District's button opening a small colony simulation, started, tended and caught up by keyboard across restarts; the Backrooms Sandbox's button opening generated wings, drawn tile for tile as the Electron edition draws them, walked and furnished by keyboard across restarts; the contrast of every text on 66 first screens of a new profile measured in the frames drawn on Linux X11, each at 4.5 to 1 or better; the same on 70 screens of a profile filled with saved work, after read-only previews were found at 4.28 to 1 and brightened | Screen-reader checks, contrast outside source Linux X11, and interactive packaged-app evidence |
| 6 | Saved timed journeys, per-rider travel, cancellation, clock corrections, carriage desks and saved destinations; boarding, a missed arrival and cancellation driven through the desktop across restarts; a saved travel record in another format is left as saved; a carriage desk row in another layout or over its limits is left as saved; in the packaged apps on the five native runners, a saved overdue ride settled once at the next start, and a ride still under way kept as saved until it is due and then saved once while the app is open | Clock changes exercised on a real device; boarding and cancelling by a person in a packaged app |
| 7 | SOMNIA locations and field records, a seeded outpost with planned rooms and a board of real task dependencies; one observation, one applied seed, two room plans and offline follow-ups for built-in and explicitly permitted custom crew across restarts; one approved local-model follow-up over a loopback protocol fixture; a made-up daily routine with three supplies, in its own section of the profile, passed day by day across restarts without moving any project record; in the packaged Linux apps, three of those days passed with real keys across a restart | Live local-model validation with consent; observations, seeds, room plans and follow-ups in a packaged app; any of it in the packaged Windows and macOS apps |
| 8 | AFTERHOURS departments, briefs and real shared Workbench links; one finished task linked, handed off, blocked while its source moved, withdrawn, sent again, acknowledged and followed up through the desktop across restarts; a department ledger with a field or row this build cannot read is left as saved; one report of linked work, handoffs, reported tokens and provider requests, equal to what a loopback provider fixture sent, read and saved through the desktop across restarts after a handoff of model work; in the packaged Linux apps, one finished sample linked, handed off, acknowledged after a restart and counted in a saved report, with real keys | A report of live model work, with consent; actual expenses, which the app cannot see; a handoff of model work, a report with token and provider-request figures, a handoff blocked by a moved source, withdrawal and a follow-up in a packaged app; the handoff and report in the packaged Windows and macOS apps |
| 9 | DEAD SIGNAL exact-approved Archive text counts; one note, one pasted snapshot and one selected file reviewed through the desktop across restarts, with a report that holds a label, a hash and counts but no reviewed text; up to eight chosen files gathered, each shown first, and counted on one approval, with the line numbers of everything counted, a report saved as a file, and a file checked against it later; four fixed defensive text checks on one snapshot or one file, reported as line numbers a person can open | Review of a chosen folder or repository, the four checks on a set of several files, a review that says more than counts and places, and the same in a packaged app |
| 10 | CROSSROADS draft, canon approval, fictional knowledge and export; one universe started, approved, revised, exported and branched through the desktop across restarts, with nothing outside the notebook changed; a branch compared with its original and its entries brought home one at a time, each reviewed and approved, across restarts; the reviewed canon export copied by a pointer click and read back, byte for byte, from an X11 clipboard; its Copy button reached with the keyboard alone on the source scene, after Tab was made to leave a text box; in the packaged apps on the five native runners, the same button reached and pressed with real keys and the export read back from the system clipboard | A workflow used for a real writing project; a paste into another application, and a copy on Wayland; desktop accessibility evidence |
| 11 | ABYSSAL source revision, uncertainty and export; one selected document ingested, searched, cited as a quote, an inference and an open question, and reported through the desktop across restarts; the reviewed report copied by a pointer click and read back, byte for byte, from an X11 clipboard; its Copy button reached with the keyboard alone on the source scene, after Tab was made to leave a text box; the import, three citations and the saved report repeated on a whole published file that nobody on this project wrote; in the packaged apps on the five native runners, the Copy button reached and pressed with real keys and the report read back from the system clipboard | Ingest, search and citation in a packaged app; a document longer than the 8 KiB limit; a paste into another application, and a copy on Wayland |
| 12 | POOLNET focus timer, local history and restart; a ventilation volume, two focus sessions and a writing room draft with its preferences kept through the desktop across restarts, with no timer or sound running unless on screen or asked for; processor time and memory measured while drawn on Linux X11, beside the mall, with a room at rest drawing only when something changed; in the packaged apps on the five native runners, a saved focus session past its end, an earlier finished one, a quiet-room draft and a volume given back as saved by an app that was open and saving a ride | The same measurement on a graphics card, on a Raspberry Pi and in a packaged app; sound that is actually heard; POOLNET opened and used by a person or by real keys in a packaged app |
| 13 | Community metadata install, update, dependency checks and removal, driven through the desktop across restarts in a disposable profile | Safe world content installation and compatibility |
| 14 | Archived package checks, checksum verifier, profile fixture safeguards; the packaged apps started, stopped and restarted in their own data folder on the five native runners; the packaged Linux x64 app driven with real X11 key presses to the Atrium's comfort settings, with two saved choices kept across a restart; the packaged Windows x64 app driven through the same journey with real key presses on the runner's desktop, the packaged Linux ARM64 app with real X11 key presses, and the packaged macOS app on Apple silicon and on Intel with real key presses sent by System Events; two fresh copies of a commit export the same files, and all four archives, the macOS one included, repack to the published checksums; on both Mac runners the extracted app holds what the archive holds and its ad hoc seal verifies; a second hosted machine with an older system release, Python and compression library exports the commit again and gets the same four checksums, after the packer was changed to put the macOS app's signed list in name order | The same result on a machine that is not a hosted Linux runner; a real Raspberry Pi; actual platform install, upgrade and rollback; signing and notarization; threat review |

### ETERNAL TRANSIT cancellation and live clock corrections

When running, trains count elapsed time from the process monotonic clock, independently of wall-clock adjustments. Reopening a saved ticket estimates offline elapsed time once from the device clock: a backward change while the app was closed can extend the ride up to a full ride, but cannot rewind live progress. Riders can explicitly cancel an in-progress ticket without changing ongoing work. Tests confirm stale and due cancellation refusal, write rollback, persisted cancellation and exactly-once arrival. Persistent moving train facilities remain open.

### SOMNIA seeded outpost planner

The native Field Station now previews and saves a deterministic outpost with six numbered room bays. The same existing crew can be assigned to rooms explicitly; this is a local plan and neither changes real task state nor teleports agents. Replacing a seed with existing assignments needs a separate explicit confirmation, and changing the seed preserves earlier field journal entries. The outpost map shows the saved layout. Colony construction economies and a complete collaboration workflow remain open.

### User-created local crew identities

World Directory → Manage local crew identities creates local travelers with randomly generated stable IDs. Renames never change their identity, trip, or destination. The profile validates identities on load and restores supported travel records by ID; it does not assign providers, tools, memory, or tasks to new identities. Tests cover persistence, stale names, isolated travel, unknown-ID refusal, rollback, and denied provider permission. Custom identities joining permission-gated runtime workflows remain open.

### Reviewed Archive memory for custom crew

The Crew Memory panel can save a reviewed local Archive note reference for a custom traveler. Ownership and approval are keyed to the immutable identity, not a display name. Matching names cannot share approvals, and renames and restarts preserve ownership. No copied note body is stored, and changing the source invalidates the previous review. Custom travelers still cannot queue model reviews or run tasks.


### Opt-in local chat for custom crew

Desktop Crew Quarters → Crew Permissions can enable Ollama text chat for each custom traveler. The setting defaults off, follows the immutable ID through a rename or restart, and records local changes. Each message requires a fresh exact preview and approval in the UI. Only the role instructions and message go to the fixed loopback endpoint: no identity ID, Archive text, chat history, cloud provider, or Workbench job. Turning permission off blocks new sends; use Cancel to stop waiting on a request already sent. Ollama cloud features must be disabled on the device. The HTTP test uses a synthetic local fixture, not live inference.

### First custom crew Workbench recipe

Crew Permissions can separately allow a custom traveler to run the bundled Arcade QA sample. The permission is off by default and is checked at queue, preview and execution. Command Mode lists eligible custom crew only for that sample; it never reads a real repository or Archive note, contacts a model, uses tools, or dispatches automatically. The owner and completed receipt persist by stable ID after rename/restart. Revocation leaves the queue and history intact but blocks a new run. Retain a profile backup before rolling back to older previews, which cannot read custom Workbench assignees. Shared custom model work and headless dispatch are still open.

### Explicit local recovery snapshots

A user can create a separate, non-overwriting profile copy from Comfort and display. The copy preserves local records and compatible unknown fields, pauses dispatch, and excludes pending headless approvals so recovery cannot reuse them. Malformed and read-only profiles cannot create snapshots. Local tests reopen independent snapshot files and confirm the live bytes stay unchanged. This is same-format recovery, not automatic rollback or testing of platform installer upgrades.

### Custom crew text-only model tasks

Enable **Ollama Workbench tasks (text only)** for the traveler, then choose its distinct recipe in Command Mode. This is independent of the custom chat and offline Arcade permissions. Queueing does not send anything. The desktop approval shows the traveler, task, endpoint, role and exact message, and is valid only for that task and approved body. No Archive, chat history, files, external provider, tools, or headless worker ticket can be used. Task state and result survive a reopen; interrupted work is not retried automatically. Requests in the test suite go to a local fixture, not a live model.

### One-shot custom crew worker

A custom Ollama text task can be handed to the existing same-device command-line worker only with **Allow one-shot local worker handoffs** and the separate Workbench model permission enabled for that traveler. Review and save one exact request in the desktop, close it to release its writer lease, then invoke the worker manually. The ticket expires after ten minutes and is consumed before dispatch. Changing either permission invalidates saved approval even if it is enabled again; rename does not invalidate an unchanged task. These tasks cannot attach Archive notes, use external providers, or invoke tools. Loopback tests cover a real desktop-to-worker handoff across two processes, permission revocation and re-enable, no replay, and persisted fixture output. This is not a scheduler or remote worker.

### AFTERHOURS handoff inbox and reports

Departments show counts from real linked Workbench task states. To hand off completed work, select its linked row, choose a receiving department, and confirm the exact local reference. The receiving department can open the original result and explicitly record receipt. No work is dispatched or reassigned; no text or results are copied into the ledger or sent outside the profile. Changes to the source result or department link block acknowledgement, and pending handoffs can be withdrawn by their sender. The native smoke checks the Research-to-Engineering flow, revision refusal, persistence, duplicate refusal, and unchanged task data. These are local owner-operated workflows, not independent department accounts or autonomous reports.

### Community tile-room loader

The Godot catalog now accepts exact-reviewed bounded tile maps for an installed community package version and uses a bundled renderer with accessible directional buttons. Validation rejects unsupported fields, blocked exits and non-tile content; updating or removing a package clears its layout in the same profile write. Tests cover exact approval, reopen, collision, the native Enter/move/exit sequence, and safe invalidation. Rooms do not grant tools or travel connections and contain no code, external assets, or executable content.

### ETERNAL TRANSIT carriage desks

The World Directory opens a traveler's carriage desk wherever the traveler is. Until 19 December 2026 it was offered only at ETERNAL TRANSIT or on a train serving it. Pick a writing, research or quiet layout, save a local notebook and optionally pin one Workbench status link. The quiet layout hides task controls without deleting the pin; research puts task status first. Crew can pin only their own tasks; the owner’s desk can reference any local task they can already open. Notes stay with the stable rider across trips and restarts, and a save already open is allowed to finish after arrival. The app does not send notes to a model, start tasks, or move job ownership. Native tests check separate riders, actual task status, stale saves and persisted notes before and after travel.

### POOLNET quiet writing room

From the Focus Sanctuary, open the quiet writing room to edit an on-device draft while a silent countdown remains visible. Save the draft with a default duration for the next session and an option to hide recent session history. Returning through **Back to Focus Sanctuary** saves unsaved edits there; there is no background autosave or model work. Draft and preferences survive a restart and do not change any active or historical timer record. Tests cover native save, stale edits, UTF-8 size limits, persistence and timer independence. Audio and device resource benchmarks remain open.

### ABYSSAL reviewed source intake and passage search

Paste a plain-text excerpt into ABYSSAL, review the full text, then explicitly save it as a new local Archive note. Existing notes are never overwritten. Case-insensitive literal passage search returns up to ten excerpts with original line numbers. Existing citation exports still omit source bodies, and revision status is not truth verification. This does not read files, resolve URLs, send content to models, or infer that a claim is confirmed.

### ETERNAL TRANSIT process restart rehearsal

Three independent Linux Godot processes share one disposable profile. A custom traveler boards, renames and saves a carriage desk pinned to a queued Workbench task. After simulated time away, the next process confirms exactly one arrival; a third process reopens it without rewriting the profile. The test compares persisted sections and verifies that the same identity, completed receipt, queued task, desk and denied permission survive the trip. Only the travel ledger changes at arrival. No model provider or unattended dispatch is used. Run with `python3 editions/godot/tests/transit_restart_smoke.py "$(command -v godot)"`.

### SOMNIA crew collaboration board

The Field Station shows actual Workbench dependencies between different crew members who have planned outpost rooms. It links directly to each existing task for review or approval and reports completion only when both task records are done. Room names reflect the current plan, not where tasks ran. The tested local workflow runs an approved Archive count followed by an approved bundled Arcade check, with no data transfer or new permissions. This is ordered work, not autonomous delegation, result sharing, or a simulation metric.

### Stable Linux and Windows Godot preview ZIPs

For Linux x64, Linux ARM64 and Windows x64, the CI packager orders members and normalizes entry timestamps and permissions. It packages the same engine outputs twice and compares SHA-256 before publishing the CI artifact. The existing checksum and extracted-app launch checks still run. This tests repeatable archiving of the same inputs in one runner, not independent binary exports, identical output across zlib versions, signing, or reproducible macOS bundles.

### Historical Godot profile upgrade and rollback rehearsal

The Linux Godot build gate takes a pinned historical source tree (`5c2476960c12f51093e421d766f523bf90f7ac65`), creates a synthetic profile, and opens and changes it with the current source. Separate processes verify the Archive note, completed receipt and queued dependency survived. A second isolated directory restores the exact pre-upgrade bytes and reopens them with the historical source; neither the backup nor the upgraded profile is changed. Run locally on Linux with the pinned commit already present: `python3 editions/godot/tests/profile_rollforward_smoke.py "$(command -v godot)"`. This is source-level rehearsal with the current engine, not a live profile migration, native installer downgrade, or signing verification.

### ABYSSAL traceable claim reports

Review a claim with its source line and choose Unknown, Inferred, or Confirmed in Source. The last status checks exact wording on the reviewed line, not real-world truth. Inferred claims require a supporting line but remain user interpretations. Preview the JSON before copying it; the report groups effective assessments and includes note title, source line, revision fingerprint, and UTC time. Changed or missing sources are grouped as Unknown while preserving the historical assessment. Legacy citations open as Unknown. Reports include user-entered claims (which may contain quotes) but never append unselected surrounding source text. No external publication, source retrieval, or automated fact-checking.

### AFTERHOURS measured provider usage

The Operations Floor shows daily and combined attempt and reported-token totals from the existing bounded UTC ledger. Unreported attempts stay visible; no missing token data is estimated. The ledger covers the whole local profile, not individual departments, and never represents actual charges or a zero expense. The Godot smoke opens the report after recording two dates, reopens the same local profile, and checks token totals, missing counts and ignored malformed rows without contacting a model.

### POOLNET optional ventilation ambience

The Focus Sanctuary can play an original quiet ventilation loop made from a single 128 KB local PCM buffer. Playback starts only after pressing Play; the saved volume does not enable autoplay. Moving the slider to zero, leaving the panel, or switching away from the app stops and releases playback. The writing room remains silent and the focus timer does not depend on audio. Native smoke verifies volume persistence, playback state and release on focus loss or navigation using the headless audio driver; physical speakers, hands-on keyboard behavior and device profiling are not verified.

### CROSSROADS character continuity and scoped exports

The character knowledge view separates current approved canon from retained superseded revisions once shared with that character. The earlier audience, not the newest draft, controls historical visibility. A character export previews only their current canon and excludes other audience names, drafts, and superseded material; owner export remains available and now also previews exact JSON before copying. No changes to real agents or their permissions and no external publication.

### POOLNET keyboard focus and idle countdown

Entering the sanctuary focuses the writing-room button; entering the writing room focuses the named draft editor. Escape moves from the editor to Save without changing the draft. The sidebar scroll follows keyboard focus. The countdown updates once per second only when its panel is visible and a session is active, stops on focus loss or exit, and refreshes from the clock on return. Idle sanctuary has neither an allocated countdown timer nor an audio player. Automated Godot viewport key events verified Tab and Escape navigation, and the native smoke checks timer lifecycle and persistence. This is idle work-count evidence, not a CPU benchmark, screen-reader test, or physical-device acceptance.

### DEAD SIGNAL source snapshot receipts

Paste one authorized source excerpt or file (up to 32 KiB) with a relative label such as `src/app.gd`. The app previews the exact pasted text and requires approval of the label and snapshot together. The latest report survives reopening and can be copied after previewing the exact JSON. It contains the label, hash of the pasted UTF-8 text, UTC, and text counts, not source text or a verified file checksum. Labels are user-provided metadata, not a verified Git commit or file selection. Remove credentials before pasting. No file reads, automatic repository scan, Git changes, shell, model or network access. The packaged smoke exercises the actual approval and report panels with synthetic text; this is a bounded review workflow, not an automated security audit.

### Read-only worker approval preflight

Use `godot --headless --path editions/godot --script res://src/runtime_status.gd -- --worker-preflight` before starting a one-shot worker. It reports a versioned status without prompts, credentials, or paths. It checks the saved task approval and current permissions but cannot acquire ownership, modify the profile, dispatch, or reserve the job. Readiness is a point-in-time advisory, not a provider reachability check. The Linux regression uses independent processes and checks that the profile is byte-for-byte unchanged after inspecting valid, waiting, stale, expired and revoked approvals.

### HYPERNET atomic community bundles

A single approval installs or updates a matching, data-only schema 1 manifest and tile map. The UI shows the manifest, dependencies and exact grid before committing both sections together. The SDK smoke verifies refused dependencies and stale approvals, old state retained on write failure, room available after reopen, and dependency-protected removal. The main-scene smoke uses the actual bundle import and approval controls. No executable extension, third-party integration, or new authorization is added.

### Cross-edition read-only core summary

Electron's existing authenticated loopback API and the Godot status CLI now expose a common versioned task-count shape. The Electron test exercises a real persisted approval and completion through the existing API. Independent Godot processes verify queued counts, no write side effects and unavailable instead of empty when the profile is invalid. Neither edition loads or mutates the other edition's profile. This is one compatible read surface, not a shared scheduler or authority to run tasks.

### Headless offline recipe handoff

The Godot Workbench can stage the exact bundled Arcade sample for one of the three built-in crew members. A separate source worker runs it after the desktop releases the profile, with no model, personal input, network, or shell. The save contains just the task ID, sample/task fingerprint, approval timestamp and expiry. Tests exercise the actual approval and revoke controls and independent-process preflight, completion, persistence, edited-input refusal, expiry, and replay. This verifies a deterministic job independently of rendering; Electron still has a separate runtime.

### Retained scenery during a streamed walk

The Electron map still depth-sorts scenery, furnishings and crew together, but places only SVG groups that are missing or out of order. The map test instruments the real wing-streaming renderer and verifies new scenery is inserted without detaching retained groups or changing their relative order. This removes a recurring redraw cost. The Intel Mac packaged walk still has to pass the existing 50 ms median gate; the DOM test does not measure native frame times.

### AFTERHOURS department follow-up

After acknowledging a current handoff, the receiving department can preview and queue one bundled Arcade QA follow-up for a built-in crew member assigned there. The task depends on the completed source but never copies its result, notes, or model configuration. The Workbench row and department link save together, and a saved follow-up cannot be queued again. Current assignment and handoff revision are checked again on confirmation. Nothing dispatches automatically; running the follow-up still needs its own Workbench approval. The source UI smoke checks the actual confirmation button, stale assignment, failed save rollback, replay refusal and the saved dependency after reopening.


### Node client for the Godot Arcade worker

From a source checkout with a trusted Godot 4.8 executable named `godot` on PATH, run `npm run arcade:worker` after approving the sample in Godot and closing the desktop. The Node command uses a fixed Godot operation and prints a redacted JSON receipt. Separate-process tests exercise the same authoritative Godot approval and result: no handoff arguments, no replay and no consumption of a model ticket. This is one explicit source-only operation, not a shared agent database, general execution bridge, or packaged Electron UI integration.

### In-place cursor and stable camera window

The renderer moves an existing SVG cursor rather than recreating both painted paths at every key step. Steps that leave the projected camera rectangle unchanged reuse its near/far visibility lists. World changes and refreshed scenery still reconcile against these lists; expanding or moving the camera recomputes them. The DOM regression checks cursor identity, path identity, exact translation, existing depth order and distant wing streaming. The packaged frame thresholds are unchanged.

The minimap also batches adjoining same-colour paint commands without changing their draw order and skips projecting wing themes for clipped-out tiles. It redraws when the world seed changes at the same camera position. Renderer tests verify that paths are shared and explicitly check the cursor transform rather than requiring SVG path recreation. The real-window frame gates and input checks remain unchanged.

### SOMNIA founder-approved Arcade follow-up

From Field Station → Review crew collaboration, choose a completed task owned by one assigned crew member and prepare a bundled Arcade QA check with another assigned crew member. The preview shows the two fixture links. Approval queues one real task linked to the completed predecessor; it does not run the check or copy the predecessor's output. Changing either reviewed room or the seed invalidates the preview. Command Mode still needs separate exact run approval. The collaboration board reads actual task states; room plans do not claim where work took place. This is a local, deterministic two-crew sequence, not autonomous collaboration or live inference.

### Optional LM Studio provider (Godot desktop chat)

Fixed loopback Chat Completions for built-in crew, with a separate off-by-default permission, exact per-send review, per-provider attempt limits and observed tokens. Standalone synthetic HTTP tests verify one approved authenticated text request, local persistence, refusal without consent/permission or after the cap, and non-persistence of credentials. This is not a remote endpoint, workbench or worker provider, or live inference verification.

### AFTERHOURS linked task token totals

A department can view or copy a redacted report for its currently linked completed model tasks. It sums only valid provider-reported input/output tokens recorded with the task, and separately counts completed tasks missing usage. It excludes unlinked work, chats, samples and failed jobs. Links follow current crew assignments, so these totals are not historical department attribution, request attempts or actual expenses. The synthetic loopback test checks the real saved result, exclusion of unrelated chat, reopen, reassignment, and invalid counts. The main-scene smoke opens the report through the department UI. No billing service is contacted.

### ABYSSAL selected local document intake

ABYSSAL now accepts one explicitly selected UTF-8 text file, up to 8 KiB, through the existing bounded reader. Selection alone reads nothing; reading creates an in-memory preview, and saving requires a separate exact review under a new, non-overwriting title. Only the captured text is saved; the original file is never changed or reread on save. The scene smoke exercises the selected-path handler and confirmation buttons, changes the file between review and save, then searches and cites the captured line. The JSON preview keeps confirmed-in-source, inferred and unknown claims separate, without the file path or surrounding excerpt. The actual OS file picker still needs hands-on verification; nothing is fetched or sent to models.

### CROSSROADS private canon branches

Preview a new named timeline with the current approved text, fictional cast and each entry's audience. Separate approval creates an independent local universe without copying pending drafts, old revisions, real crew identities or permissions. The exact preview is checked again before saving; duplicate titles, changed canon and failed writes leave the source intact. The branch can approve a different ending without affecting the original. No content is installed, published or sent to a model.

### ETERNAL TRANSIT saved destinations

The World Directory can preview and save one destination for the selected traveler. It shows routes through the built-in station graph, recomputing after arrival; every leg still requires manual boarding. A route is a plan, not a booking or ETA. An in-flight plan starts from the next stop, and boarding or changing the saved destination invalidates an earlier preview. The destination persists independently of carriage notes across restart, rename and recovery copy and is not shared with same-name travelers.

### POOLNET draft continuity while navigating

Opening the World Directory or another panel preserves unsaved writing-room text and preferences in memory until the app closes. Returning resumes editing without a disk write or restarting ambience. Explicit Save and Back retain their existing checked-save behavior. Discard requires separate confirmation and leaves the last saved draft and preferences unchanged. The native viewport smoke exercises F6 from an edited draft, unchanged profile bytes, timer/audio cleanup, restored focus and the keep/discard flow. This is not crash recovery for unsaved text.

### DEAD SIGNAL selected source-file review

Pick one UTF-8 text or source file (.gd, .js, .ts, .py, .md, .txt) of at most 8 KiB. Reading requires separate consent. Exact approval counts only the captured snapshot, even if its file later changes. The receipt keeps a user-reviewed relative label, hash, UTC time and counts, not the filesystem path or source body. The fixture drives the selected-file handler and consent controls, replaces the standalone source after capture, and reopens the receipt. No directory traversal, Git actions, model requests, execution or vulnerability scanning. The OS file picker itself is not tested headlessly.

### Arcade sample parity across entry points

Three disposable profiles queue the same bundled Arcade QA sample through the desktop scene's own Queue form. One is approved and run with the desktop button, one is handed to the Godot one-shot worker (`worker_once.gd`), and one to the Node client (`npm run arcade:worker`). Every step is a separate Linux process. The rehearsal compares the saved task row, the Workbench event actions, the read-only task trace and the core summary across all three; only the completion time may differ, and both saved handoffs carry the same task proof. Before any approval, neither worker entry point starts the queued task. After completion, each worker entry point refuses to run it again without changing the profile, and the desktop reopens the finished task with no approve, handoff, revoke or cancel control and without rewriting the profile. Run it on Linux with Node on PATH: `python3 editions/godot/tests/arcade_parity_smoke.py "$(command -v godot)"`.

This covers one deterministic recipe inside the Godot profile, at source level on a hosted Linux x64 runner. It is not a shared database with Electron, a model or provider test, a packaged-app test of the worker commands, or a hands-on install. The comparison found no difference between the entry points, so no runtime code changed.

### Arcade handoff restart rehearsal

Two disposable profiles lose the process that owns them, by a real SIGKILL, at different points of an offline Arcade handoff. In the first, the desktop is killed right after its approve button saves the worker approval. In the second, a test stand-in makes the worker's first call, which removes the saved approval, and is killed before anything runs; the real worker finishes too quickly to be killed at that point. Both leave a stale writer lease. While it exists, the one-shot worker and the Node client refuse, both preflights report the writer (or no approval), a second desktop's revoke or run button saves nothing, and neither the profile bytes nor the lease change. The app never removes a stale lease by itself. After the test removes it by hand, the unused approval runs exactly once through the Node client. The consumed approval is never retried: the task stays queued until the desktop saves a fresh approval, which carries the same task proof and then runs once through the worker. Both profiles end with one queue event, one completion and the same saved record. Run it on Linux with Node on PATH: `python3 editions/godot/tests/arcade_restart_smoke.py "$(command -v godot)"`.

This is source-level evidence on a hosted Linux x64 runner for the deterministic sample. It does not kill the real worker between its two saves, cover a model task interrupted mid-request (already marked failed on reopen and not retried), or test power loss during a file write. No runtime code changed.

### Model request interrupted mid-flight

A loopback fixture on the fixed Ollama address accepts one approved request and never answers. In one disposable profile the desktop queues a review task through its own form, previews the exact request and sends it with its approve button; in another it saves one approval and the one-shot worker sends it. Each sender is killed by a real SIGKILL while the request is in flight. Both leave the task saved as running, the approval already removed, one counted Ollama attempt and a stale writer lease.

While the lease exists, and again after the test removes it by hand, nothing sends a second request. The worker and the Node client refuse, a second desktop's cancel button saves nothing, and the read-only trace keeps reporting the task as running. Observers and the offline Arcade client never settle a model task. The next desktop or worker that owns the profile settles it once as failed with the fixed reason "Interrupted by app close. No automatic retry." Each case recovers through the other entry point, and both save the same record. The cut-off attempt stays counted against the daily request limit, with no tokens reported, and the task then offers no send, retry or cancel button. Run it on Linux with Node on PATH and nothing listening on 127.0.0.1:11434: `python3 editions/godot/tests/model_interrupt_smoke.py "$(command -v godot)"`.

This is source-level evidence on a hosted Linux x64 runner with a synthetic local endpoint: no model, no inference and no provider account. It does not show what a real provider does with a request whose client vanished; a remote provider may still finish or bill it. It does not cover Claude or OpenAI endpoints, power loss during a file write, or a packaged app. No runtime code changed.

### Review task parity between desktop and worker

A loopback fixture on the fixed Ollama address answers with a fixed reply and fixed token counts. In one disposable profile the desktop queues a review task through its own form, previews the exact request, sends it with its approve button and stays open until the reply is saved. In another the desktop saves one approval and the one-shot worker sends it. The test compares the two requests byte for byte, then the saved task record, the usage counts (one attempt, one reported reply, the fixture's input and output tokens), the reviewed note and the crew permissions. A task reply is not added to chat history. Saving the approval sends and counts nothing, and the offline Arcade client refuses a model approval without consuming it. After the task is done, the worker, the Node client and a reopened desktop send nothing and write nothing. Run it on Linux with Node on PATH and nothing listening on 127.0.0.1:11434: `python3 editions/godot/tests/model_parity_smoke.py "$(command -v godot)"`.

This is source-level evidence on a hosted Linux x64 runner with a synthetic local endpoint and one built-in crew member: no model, no inference and no provider account. It does not cover Claude or OpenAI request shapes, a custom traveler's local task, a delayed approval, or a packaged app. The comparison found no difference, so no runtime code changed.

Next actionable step: Phase 2's fixture evidence now covers approve, start, stop, resume after a kill, exact request binding, usage counting and cancellation for Ollama-shaped requests. What remains there needs the owner: live provider tests with consent. The next unblocked work is in the later gates.

### Recovery copy restored through the desktop

The earlier recovery rehearsal called the profile classes directly. This one uses the desktop scene throughout. In a disposable source profile the desktop creates a local traveler, turns on its offline Arcade switch, turns its Ollama chat switch on and off again, turns Moss's Claude switch off, runs one Arcade sample as the traveler, renames the traveler, queues a second sample for June and saves a worker approval for it. **Make a local recovery copy** then **Save recovery copy** writes the copy while the live file's bytes stay the same.

The copy equals the live profile except for the two documented rules: dispatch is paused and the saved worker approval is left out. The desktop's check screen accepts the copy and refuses the live profile; neither file is written. The copy is then placed by hand at the profile location of an empty second profile directory, as the install guide describes. Before anything is pressed there, the worker and the Node client refuse, the preflight reports paused and the traces match the source. The reopened desktop shows the finished task under the traveler's new name and the same fixed ID, the queued task with "Dispatch is paused." and no approve button, and every switch as saved, without writing the file. After **Resume dispatch** the queued task takes a fresh approval and finishes. Every saved section except the task board is still identical to the copy, including the traveler roster, the permission rules and the permission change log. The source profile is never rewritten, and its own approval still runs there exactly once. Run it on Linux with Node on PATH: `python3 editions/godot/tests/recovery_restore_smoke.py "$(command -v godot)"`.

The native file chooser cannot be driven headless, so the test opens the check's confirmation screen for a given path. This is same-version source evidence on a hosted Linux x64 runner. It is not a restore on an installed app, a restore into an older or newer build, cross-edition identity sync, or a check of travel, memory or world records, which the earlier rehearsal covers through direct calls. No runtime code changed.

### ETERNAL TRANSIT through the desktop across restarts

The earlier transit tests call the travel classes directly with injected clock values. This rehearsal uses the desktop scene and real time: every step is a separate desktop process that opens the World Directory and presses its own buttons, and a ride takes its real twelve seconds.

In one disposable profile the desktop queues a task, pauses dispatch and presses **Board to ETERNAL TRANSIT**, then closes. Reopened during the ride, the World Directory shows the ticket with **Review cancellation**, its countdown moves down while the window is open, and nothing is saved. With the app closed, a worker run and a read-only summary leave the train where it is, before and after the arrival time. Reopened after the missed arrival time, the desktop settles the arrival once: only the travel record changes, the queued task and the pause are untouched, and a further reopen writes nothing. In a second profile the desktop boards, is reopened, opens the cancellation screen, keeps the journey, then cancels it. The traveler stays at the mall, only the travel record changes, and nothing arrives after the old arrival time. Run it on Linux: `python3 editions/godot/tests/transit_desktop_smoke.py "$(command -v godot)"` (about forty seconds).

A stage that has to run during the ride reports when a slow runner reached it too late, and that case starts over on a fresh profile, at most twice. Nothing else is retried. This is source-level evidence on a hosted Linux x64 runner for the built-in traveler on the first leg only. Wall-clock corrections during a ride stay covered by the direct-call clock test; no test changes the system clock of a real device. No runtime code changed.

### AFTERHOURS handoff through the desktop across restarts

The built-in smoke exercises department handoffs through direct calls in one process. This rehearsal uses the desktop scene: every step is a separate desktop process that presses its own buttons, and the profile on disk is compared between steps.

In one disposable profile the desktop runs an offline Arcade sample for June, then rides the two real twelve-second trains to AFTERHOURS. **AFTERHOURS operations floor** is offered in the World Directory at the mall, at the station and on arrival; the rehearsal uses it on arrival. On the floor the desktop links the finished sample to Research; Engineering is not offered that task. After a restart it reviews a handoff to Engineering, backs out once, then presses **Confirm local handoff**; a second handoff of the same task is refused. With June moved to Creative on the assignment screen and the app reopened, Engineering still lists the handoff, marked as changed at its source, with no button to acknowledge it. With June moved back, Research withdraws the handoff and sends it again; the saved record is identical to the first one. Engineering reads the linked result and presses **Acknowledge receipt**. After another restart it reviews an offline follow-up for Kit, backs out once and queues it. A last reopen shows the follow-up linked and still queued, and writes nothing.

Each department step changes the department ledger and nothing else. The follow-up adds exactly one queued task and its link. After every step, with the app closed, a read-only summary reports the same task counts and a worker run finds no approved job, so no handoff, receipt or follow-up starts work.

This is source-level evidence on a hosted Linux x64 runner for one offline sample and the built-in crew. It does not cover a handoff of model work, a custom traveler, the linked usage report, a paused board or a packaged app. No runtime code changed.

### SOMNIA journal, outpost and collaboration through the desktop across restarts

The built-in smoke exercises the SOMNIA outpost through direct calls in one process. This rehearsal uses the desktop scene: every step is a separate desktop process that presses its own buttons, and the profile on disk is compared between steps.

In one disposable profile the desktop runs an offline Arcade sample for June, then rides the two real twelve-second trains to SOMNIA. **SOMNIA field journal** is offered in the World Directory at the mall, at the station and on arrival; the rehearsal uses it on arrival. The desktop saves one observation for East Gardens. After a restart the observation is shown as saved; an empty seed is refused, a new seed is reviewed, backed out of once and applied. After another restart the planner shows that outpost, and rooms are saved for June and Kit. The collaboration board then lists no pair, because rooms alone are not a dependency, and offers June's finished task as a source. After a restart the desktop reviews an offline follow-up, is offered only Kit, backs out once and queues it. Reopened, the board lists the real dependency as not completed; the follow-up is approved and run from there and the board reports both tasks completed. Finally a second seed is reviewed with its warning and applied, which clears the rooms. A last reopen writes nothing.

Each step changes one section of the profile: the travel record for the observation, the outpost record for a seed or a room, the task board for the follow-up and its run. The outpost reported for a seed is identical in every process that reads it, and the default outpost and the applied one share no room. With the app closed after each step, a read-only summary reports the expected task counts and a worker run finds no approved job, so no observation, seed, room or queued follow-up starts work.

This is source-level evidence on a hosted Linux x64 runner for offline samples and the built-in crew. It does not cover collaboration on model work, a custom traveler, the outpost drawn in the world window, a paused board or a packaged app. No runtime code changed.

### A travel record this build cannot read is left as saved

The profile refuses to write when the whole file is an unsupported version. The travel record inside it carries its own format number, and that was not protected: a non-empty record with any other number was treated as a new record. The World Directory showed every traveler at the mall, and the first boarding saved over the record, discarding its positions, journey log and SOMNIA observations.

A rehearsal reproduced this on a hosted runner before the fix. It makes a real record through the desktop with one twelve-second ride, then, with the app closed, changes only the format number, as a build with a different travel format would have saved it. Against the previous code the run failed with the profile bytes changed after one press of **Board to ETERNAL TRANSIT**.

The travel ledger now remembers that the saved record is unreadable and refuses every write. The World Directory says that the record cannot be read, that travelers are shown at the mall and that nothing will be saved over it; a boarding is refused with a message and the profile's bytes and modification time stay the same. The rehearsal covers a record with another format number plus an unknown field, and a record with no format number. With the number put back, the same record is read as saved and a boarding is saved. An empty record is still a new profile.

This is the first runtime change in this series: ten added lines and one changed line in two source files. It is source-level evidence on a hosted Linux x64 runner. The guard does not migrate another format, and it has not been exercised against a real older or newer build. Cancelling, arriving and saving an observation use the same write path but are not pressed in the rehearsal, because none of them is offered while travelers are shown at the mall.

### A task board this build cannot read is left as saved

The desktop keeps a saved task board only if every row passes its checks. When one row failed, for example a recipe this build does not list, the whole board was shown as empty. Read-only observers already reported such a board as unavailable, but the desktop could still write: queueing one task saved a new board over the old one, and every saved task and result was gone.

A rehearsal reproduced this on a hosted runner before the fix. It makes a real board through the desktop, one finished sample and one queued, then, with the app closed, changes the saved board the way another build could have written it. Against the previous code the run failed with the profile bytes changed after one task was queued.

The Workbench now remembers that the saved board is unreadable and refuses every write, since all of them share one save path. Command Mode says that the board cannot be read, that it is shown empty and that nothing will be saved over it. The rehearsal covers a row with an unlisted recipe, where queueing a task is refused, and rows kept in another layout, where pausing dispatch is refused; in both the profile's bytes and modification time stay the same, the read-only summary reports the board as unavailable, and a worker run changes nothing. With the original board put back, it is read as saved and a new task is saved after the two old ones. An empty section is still a new profile.

This is a runtime change of nine added lines in two source files. It is source-level evidence on a hosted Linux x64 runner. The guard does not migrate another format, and it has not been exercised against a real older or newer build. Approving, running and cancelling a task use the same save path but are not pressed in the rehearsal, because an unreadable board lists no task to press.

### Crew permissions this build cannot read stay closed and as saved

Crew Permissions are deny switches: a provider is allowed for a built-in crew member unless its switch is off. The switches were read from one field of the saved record. When that field was missing or held another layout, the record read as empty, which for deny switches means everything allowed.

A rehearsal reproduced this on a hosted runner before the fix. Through the desktop it turns Claude off for Moss and OpenAI off for June, then, with the app closed, saves the same permissions the way a build with another layout could have written them. Against the previous code the reopened desktop showed both switches on, the gate that every model request passes allowed both providers, and flipping an unrelated switch saved a new record over the old one.

An unreadable record now reads as every switch off, so no provider it might deny is treated as allowed. Changes are refused with a message and the switch moves back, and Crew Permissions says that the record cannot be read, that every switch is shown off, that model requests are blocked and that nothing will be saved over it. The rehearsal covers the switches under another field name with a format number, and the switches kept as a list of rows; in both the profile's bytes and modification time stay the same. With the original record put back, the two switches read as saved and a third change is saved with them. An empty section is still a new profile, with the same defaults as before.

This is a runtime change of thirteen added lines in two source files. It is source-level evidence on a hosted Linux x64 runner for the built-in crew. It does not migrate another layout, it has not been exercised against a real older or newer build, and no request was sent: the rehearsal asks the request gate directly and reads the switches on screen. A local traveler's switches were already off unless explicitly on, and are not part of the rehearsal.

### A usage record this build cannot read starts no request and is left as saved

Usage and request limits count request attempts for each provider and UTC day. The limits and the attempts were each read from one field of the saved record. When a field was missing or held another layout, the limits read as the defaults and the attempts as none.

A rehearsal reproduced this on a hosted runner before the fix. Through the desktop it sets Claude to no requests and OpenAI to three a day, records three OpenAI attempts for the day in the layout the app saves, then, with the app closed, saves the same record the way a build with another layout could have written it. Against the previous code the reopened desktop showed a limit of 10 for Claude, the reservation that every model request makes first succeeded for Claude and for OpenAI, and the saved record was replaced.

An unreadable record now reads as a limit of zero for every provider. The reservation is refused with a message before anything is sent, a limit change is refused, Usage and request limits says that the record cannot be read, and AFTERHOURS recorded provider usage says the same instead of showing totals from a record it cannot fully read. The rehearsal covers the limits under another field name with a format number, the limits kept as a list of rows, and the attempts kept as a list of rows; in all three the profile's bytes and modification time stay the same. With the original record put back, both limits and the three attempts read as saved, both providers are refused at their limits, and a third limit is saved with them. An empty section is still a new profile, with the same defaults as before.

This is a runtime change of 16 insertions and 2 deletions in two source files. It is source-level evidence on a hosted Linux x64 runner. It does not migrate another layout, it has not been exercised against a real older or newer build, and no request was sent: the rehearsal asks the reservation directly and reads the limits on screen. A single day or provider row in another shape inside an otherwise readable record still reads as no attempts; that is a separate, smaller case.

### Smaller saved records this build cannot read are left as saved

Three records are read row by row, and whatever a row-by-row read left out was also left out of the next save: the AFTERHOURS department ledger, each traveler's carriage desk and each crew member's memory references.

A rehearsal reproduced this on a hosted runner before the fix. Through the desktop it moves June to Creative, saves a Research brief, saves a carriage desk notebook and saves one reviewed memory reference for June. With the app closed it then saves each record the way another build could have written it, nine cases in all: the ledger with briefs kept as rows, under other field names, and with a brief longer than this build allows; the desk with notes longer than this build allows, under other field names, and kept as a list, the last one also with a destination saved for the same traveler; the references kept under their titles, and one more reference than this build lists. Against the previous code every case was shown without a notice, with the brief and the notebook empty, and the next save replaced the record with only what this build had read.

Each record now tells whether it holds something this build would leave out. If so its screen says that the record cannot be read, shows what could be read and refuses the save with a message; the profile's bytes and modification time stay the same in all nine cases. With the original records put back, all three are read as saved and one more change to each is saved. An empty or missing record is still a new one.

This is a runtime change of 51 insertions in four source files. It is source-level evidence on a hosted Linux x64 runner. It does not migrate another layout and has not been exercised against a real older or newer build. Not covered: a single day or provider row in another shape inside the usage record, and saved crew chat history, which is still trimmed and filtered on its next save.

### Community Catalog through the desktop across restarts

A rehearsal opens the Community Catalog from the World Directory in a fresh engine process for every stage, in a disposable profile, and uses the catalog's own paste fields and buttons.

It installs one data-only manifest and approves one tile layout for it. After a restart the entry and its room are still there, and the catalog refuses, on its own screen and without writing anything: a manifest with an extra script field, a web address in its title, a built-in world's ID, an ID in another case, another schema, a colour that is not a hex value, the installed version again, a dependency that is too old, a dependency that is not installed, text that is not a manifest and a manifest over 4 KiB; a bundle with a field besides its manifest and layout; and layouts for another version, with a path character in a row, and with an exit that cannot be reached. A second package that requires the first then installs, and the first cannot be removed while it is required. A higher version updates the first package; the layout approved for the old version goes with it and cannot be saved again, and a layout for the new version can. Only the package with an approved layout has a room, and walking that room to its exit saves nothing. Last, the dependent package, the first package and its layout are removed.

One gap was found and fixed. A saved catalog this build cannot validate was already not listed, not loaded and not replaced, and installs were refused, but the screen showed it as an empty catalog. The rehearsal failed on that point alone on a hosted runner before the fix, for an entry carrying a script field, the same ID saved under two keys, and more entries than this build allows. The catalog now says that the saved catalog cannot be read. This is a runtime change of 7 insertions in two source files.

This is source-level evidence on a hosted Linux x64 runner. The package is a fixture written for the test, not one made by a third party. Bundle install and bundle export are not pressed, the native file chooser is not involved, and the same flow has not been run in a packaged app. A catalog whose dependencies no longer resolve is refused by the same check but is not one of the rehearsed cases.

### DEAD SIGNAL reviews through the desktop across restarts

A rehearsal runs each step in its own engine process against one disposable profile. It writes one Archive note at the mall, where the review terminal is offered too, rides the two real trains to DEAD SIGNAL and opens the terminal from the World Directory.

It reviews the note after approving the exact revision, and the terminal shows the counts. After a restart the report is still shown, and the terminal refuses, without saving anything, a label with a parent folder, an absolute path, a hidden name, a space, an empty part and no label at all, an empty paste, and a paste cancelled on the approval screen. It then reviews one pasted snapshot under a relative label: the approval screen shows the exact text and its hash, and the saved report and the report offered for copying name the label and the hash. Last it is pointed at one file: a file over 8 KiB, a hidden file, a file of another kind and a missing file are refused on the read confirmation, and the selected file is read only after the confirmation button is pressed. After a final restart the file report is the one shown and the note is as written.

Between steps the saved profile is compared. A review changes the report and nothing else. The report holds six counts, a time, and for a snapshot or file a label and a SHA-256, and a marker placed in the pasted text and in the file appears nowhere in the profile. The four files beside the profile keep their bytes and modification times, and no file is added next to them.

This is source-level evidence on a hosted Linux x64 runner, with no runtime change. The native file chooser cannot be driven headless, so the path is handed to the read confirmation screen. Copying the report to the clipboard is not pressed. The review counts lines and markers in one text at a time; it is not a review of a repository, it does not look for vulnerabilities, and nothing here shows the absence of network access beyond the fact that these screens make no request. Not rehearsed: from reading the code, a report saved in another layout is shown as no report and the next review replaces it, as every review replaces the single latest report.


### A CROSSROADS universe through the desktop across restarts

A rehearsal runs each step in its own engine process against one disposable profile. It sees the Story Depot offered at each stop, rides the two real trains to CROSSROADS and opens it there from the World Directory.

It starts a universe and adds two fictional characters, one named June like a real crew member. A blank universe title, a character name already used in another case and a draft with no body are refused on their own screens. It saves one draft meant for June. After a restart it previews the approval and backs out, and opens the draft for revision and backs out; nothing is saved. It approves the exact draft, and only June's knowledge view lists it. After a restart it writes a replacement meant for the other character; canon, both knowledge views and the export are as before. After a restart it approves the replacement: the entry shows the prior revision, June's view lists nothing current and keeps the older revision under previously shared revisions, and the other character's view lists the current one. After a restart it leaves one loose draft in the universe and branches the current canon: an empty branch name and the original's name in another case are refused, the review screen shows the new name, the cast, and the current revision with its audience and nothing else, and the branch is created only from that screen. After a last restart both universes read back as left.

Between steps the saved profile is compared. A saved draft changes the draft only. The whole-universe export and each character's export hold current approved canon only: no draft text, and no revision that character was not given. The branch holds the current revision and its audience; the loose draft appears once in the profile and the older revision once. Every section outside the notebook is equal to what it was on arrival, the real crew's permissions, memory, chat, defaults and custom crew among them.

One gap was found and fixed. A saved notebook this build cannot restore was already not listed and not replaced, and a new universe was refused, but the depot showed it as an empty depot. The rehearsal failed on that point alone on a hosted runner before the fix, for a notebook in a later format, universes saved as something other than a list, canon revisions out of order, canon shared with a character who is not in the universe, and more universes than this build allows. The depot now says that the saved notebook cannot be read. This is a runtime change of 6 insertions in two source files.

This is source-level evidence on a hosted Linux x64 runner. The headless desktop has no clipboard, so copying an export is not pressed in this rehearsal; the reviewed export text is what is checked. The copy button is pressed in a separate X11 rehearsal, described under "CROSSROADS and ABYSSAL copy buttons on an X11 clipboard". Keyboard use of these screens is not exercised. Not rehearsed: from reading the code, a field this build does not know inside an otherwise valid version 1 notebook is dropped at the next save.

### A hosted Electron check that failed once

On pull request 96's head b12ef38, which changed no Electron file, the Intel Mac acceptance job failed on its first run at one check: the Plugin Store's sandboxed tool reported "The plugin did not finish within 2000 ms and was stopped." The same job, run again on the same commit, passed. Of the 40 most recent macOS acceptance runs at that time, this was the only failure; four were cancelled and the rest passed. From reading `src/harness/plugins.js`, the time limit starts when the plugin's host process is started, so it also covers starting that process. Whether a slow start explains this failure is not shown. No threshold was changed.


### ABYSSAL evidence and citations through the desktop across restarts

A rehearsal runs each step in its own engine process against one disposable profile. It sees the evidence archive offered at each stop, rides the two real trains to ABYSSAL and opens it there from the World Directory.

With no source yet the archive offers no citation. Pointed at files beside the document, the read confirmation refuses a file over 8 KiB, a hidden file, a file of another kind, a missing file, a blank file and a file with a zero byte. The selected document is read only after the confirmation button is pressed, is shown whole on the import screen and again on the confirmation screen, and is saved as a source only from that last screen; backing out there saves nothing. After a restart the archive refuses, without saving anything: an import with no title, with the title of an existing note, and with a blank body; a search with no text; a claim with no text; an inference with no line; a quote that is not on the given line or has no line; and a blank or missing source line. A search in another case finds the two matching lines. A valid import and a valid citation, previewed and backed out, save nothing.

It then saves three claims against the source, each from its own confirmation screen: an exact quote of one line, an inference from another line, and an open question with no line. The report lists them under confirmed in source, inferred and unknown. After a restart one line of the source is changed in the shared Archive: all three citations are marked changed and are shown and reported as unknown, and the report keeps the assessment that was reviewed beside each. After a restart the text is put back exactly and they are current again. After a restart one citation is reviewed for removal and kept, then removed; a citation added afterwards gets a new number. After a last restart the citations and the report read back as left. With the source note taken out of the profile, the citations are marked missing and reported as unknown, and no citation can be started.

Between steps the saved profile is compared. Besides the arrival in ABYSSAL, ingesting adds the one note and nothing else, and the profile does not hold the document's path. A citation holds a number, the note's title, the claim, the assessment, a line number, a time and a hash, and the hash equals one computed outside the app from the note's title and text. The citations hold none of the source text beyond the quoted claim, and a marker on an uncited line appears nowhere in them or in the report. Editing the source does not touch the citations, and putting it back leaves the profile equal to what it was. The six files on disk keep their bytes and modification times.

Two gaps were found and fixed. A citation record carrying a top-level field this build does not keep was listed as usual, and the next saved citation rewrote the record without that field. Citation records this build cannot read (no next number, citations not a list, an unknown assessment, numbers out of order, a quote with no line, a hash that is not a hash) were already not listed and not replaced, and a new citation was refused, but the archive showed them as no citations. The rehearsal failed on those points on a hosted runner before the fix. A record with a field besides the next number and the citations is now treated as unreadable, and the archive says that the saved citations cannot be read. This is a runtime change of 8 insertions in two source files.

This is source-level evidence on a hosted Linux x64 runner. The document is a six-line fixture written for the test. The native file chooser cannot be driven headless, so the path is handed to the read confirmation screen. Copying the report is not pressed. Confirmed in source means the exact words are on the reviewed line; nothing here checks that a claim is true. A field this build does not know inside a single citation is kept as saved, from reading the code; that case is not rehearsed.

### POOLNET focus, sound and writing through the desktop across restarts

A rehearsal runs each step in its own engine process against one disposable profile. It sees the focus sanctuary offered at each stop, rides the two real trains to POOLNET and enters it there with F6 and the World Directory's own button.

On arrival there is no timer and no sound player. Focus starts on the writing room button and Tab moves to the volume slider. With the volume at zero the sound is refused. A volume is saved, the sound is played and stopped, and leaving with the sound playing stops it. A one-minute focus session is started. After a restart the session is still counting and the saved volume is back with no sound; the one-second timer stops while the window is not focused and resumes when it is. In the writing room Escape moves from the editor to Save. Unsaved edits survive leaving with F6, are kept or discarded on review, and none of it saves anything. The app then stays closed until the minute has passed. Reopened, the session is ready to record, no timer runs, ending early is no longer offered, and recording saves it as completed at its deadline. After a restart the writing room refuses a draft over its limit, then saves a draft, a default of two minutes and recent sessions hidden, and the sanctuary follows both preferences. After a restart a two-minute session is started at the saved default and ended early, and recent sessions are turned back on: both are listed, newest first. After a last restart everything reads back as left.

Between steps the saved profile is compared. Besides the arrival in POOLNET, the first step adds the volume and the running session and nothing else. Recording changes only the sessions, the writing room changes only its own record, and the draft's marker appears once in the profile. The restart while counting and the last restart leave the profile's bytes and modification time as they were.

Three gaps were found and fixed. Saved sessions carrying a field this build does not keep, beside the sessions or inside one recorded session, were shown as usual, and the next session rewrote the record without that field. A quiet room carrying such a field opened as usual, and the next save rewrote it without the field. A saved ventilation volume this build cannot read (a word, a level above the highest, or a field it does not keep) was shown as muted or at its level with nothing said, and the next saved volume replaced it. Sessions this build cannot read for other reasons (a later format, sessions not a list, an outcome that contradicts its times, a length that is not whole minutes, more sessions than it keeps) were already not shown and not replaced, and a new session was refused, but the sanctuary showed them as no sessions. The rehearsal failed on those points, and on nothing else, on a hosted runner before the fix. Such sessions, such a room and such a volume are now treated as unreadable. The sanctuary says that the saved sessions and the saved volume cannot be read, the writing room says so as it did for a room it already refused, and a new volume is not saved over one that cannot be read. This is a runtime change of 23 insertions and 3 deletions in two source files.

This is source-level evidence on a hosted Linux x64 runner. The sound is played on the headless desktop's dummy output: nothing is heard or measured. Idle here means that no timer and no sound player exists or runs; processor and memory use are not measured. Keyboard movement covers F6, Tab and Escape where the sanctuary supports them, not every control. The focus session is one real minute; longer sessions rest on the direct-call tests, which set the clock. From reading the code, sessions that cannot be read leave the writing room usable and a room that cannot be read leaves the timer usable; neither combination is rehearsed.

### The mall floor and shared tools by keyboard, never having travelled

A rehearsal starts from a new profile and sends key events to the desktop window, each step in its own engine process: F6, Tab, Shift+Tab, Enter and the arrow keys.

From the World Directory, Shift+Tab reaches the top bar's floor button and Enter opens the floor with the walker in the Atrium. Enter there opens the comfort settings, where a fixed light is chosen. After a restart an arrow key into a wall moves nothing, Enter away from a room opens nothing, and the arrow keys take the walker to each of the nine rooms. Enter opens the comfort settings in the Atrium, the latest receipt in Customer Service, the Arcade sample in Arcade QA and in the Storefront, the Archive in the Archive, and the World Directory in Transit, with the focus on its traveler picker; from there Tab and Enter open the three shared tools. Residences opens Crew Quarters. The Greenhouse opens the colony simulation described in a later section. The Passage Gate opens the generated wings described in a later section. Each of these three rooms once opened a line saying that its full tool is still in the Electron edition: Residences until 19 December 2026, and the Greenhouse and the Passage Gate until their small ports later that month. After a restart, still never having travelled, F6 opens the World Directory, which offers every world's own room at the mall. Tab and Enter open the shared Command Mode, Crew Quarters and Archive, each with the focus on its first button, and a note is saved in the Archive. After a restart Tab reaches the train and Enter boards it. Aboard, and after the ride at the station, the floor cannot be opened, and the same three tools open by keyboard with the note listed.

Between steps the saved profile is compared. Walking the floor and opening all nine rooms and the tools leaves the profile's bytes and modification time as they were. The chosen light changes only that setting, the note changes only the notes, boarding and arriving change only the travel record, and reopening at the station changes nothing.

One gap was found and fixed. Walking to Transit opened the same line as the three rooms without a tool, so the floor had no way to the World Directory, which is the way to the station. The rehearsal failed on that point, and on nothing else, on a hosted runner before the fix. Transit now opens the World Directory. This is a runtime change of one line. Opening the World Directory there, and not the rail between districts, is this change's choice and is one line to alter.

This is source-level evidence on a hosted Linux x64 runner. The pointer is not used here; a later section covers it. The note's text is set on the Archive's own fields, not typed key by key. Nothing here checks what a screen reader announces, colour contrast or whether the focus can be seen. When this was recorded one room, the Passage Gate, had no tool in this edition; a later section covers its port.

### The packaged apps started, stopped and restarted in their own data folder

`tests/packaged_start_smoke.py` runs in each of the five `packaged-smoke` jobs, after the checksum check and the existing smoke, against the archive that job extracted: Windows x64, Linux x64, Linux ARM64, macOS on Apple Silicon and macOS on Intel. The data folder is made for the run: the app is pointed at it through the XDG variables on Linux, `APPDATA` on Windows and the home folder on macOS, and the check stops before any writing start if the app is not using it. Every step is the packaged app started as shipped, in its own process.

- With no profile, `--runtime-status` and `--core-summary` report an empty state and write no profile and no writer lease.
- The app started as itself for 300 frames quits with status 0 and leaves no profile and no writer lease.
- A started app that is killed leaves its lease, as designed. A report shows the lease, and a later start neither takes it over nor removes it.
- With a profile in the folder, the reports, a start and the built-in `--smoke` leave it byte for byte as it was, including a field this build does not know. The built-in smoke saves only to a profile of its own and removes it.
- With a profile that cannot be read, the summary says it is not available and a start does not write it.

Each job prints `GODOT_PACKAGED_START_OK`, and a `PACKAGED_START_SEEN` line with the data folder it used and whether the reports were read from the app's output or from its log file.

The first version of this check gave the packaged app the mall rehearsal's stage script with `--script`. On all five runners the app did not finish in 120 seconds. The Godot manual lists `--script`, `--path`, `--scene` and `--main-loop` as working only in editor builds and in export templates built with `disable_path_overrides=false`, and says an argument a build does not know is ignored without a warning. Three things follow for this project.

- The test scripts are inside the package, because the export takes all resources, but the packaged app does not run them from the command line.
- The headless worker and the Node client start scripts under `res://src` with `--script`. They need the Godot editor and the source tree. The packaged app alone offers the reports and `--smoke`, not the worker.
- By the Godot manual, an exported app still reads an `override.cfg` placed beside it unless the project sets `application/config/disable_project_settings_override`, and this project does not set it. That file can change project settings. This was read, not tried here. Whether to turn it off belongs to the threat review.

This is hosted evidence. No installer ran, and there was no signature, notarization, Gatekeeper or SmartScreen check, no screen and no person. The packaged app is not shown saving a change to the person's own profile: nothing drives its screens from outside without adding a test entry to the app, and its built-in smoke saves to its own profile. No older package was upgraded and no profile was taken back to an older package. Whether two exports of one commit are byte for byte the same is not checked.

### Two fresh copies of one commit export the same files

`tests/export_twice_compare.py` runs at the end of the export job. Twice, it copies the committed project files to an empty place, imports them from nothing as a second checkout would, and exports every preset. Every exported file is compared byte for byte, between the two copies and with the job's own export. It then packs the Linux and Windows exports of one copy and requires the checksums the job publishes. The job prints `GODOT_EXPORT_TWICE_OK`.

One gap was found and fixed. Before the fix, the Linux x64, Linux ARM64 and Windows x64 executables and three files inside the macOS app differed between any two fresh copies. A second export from the same folder matched only because the export reuses what it wrote the first time. Four hosted runs narrowed it down. Moving the folder changed nothing. Giving a fresh copy the ids the editor writes beside the scripts changed nothing. Of the project's 151 exported files exactly one differed: the main scene as the export rewrites it. `Main.tscn` was written by hand, without the ids the editor gives a scene and its nodes when it saves one, and each import gave the node a new one. With a scene id alone the difference stayed. With a scene id and a node id, two fresh copies export the same files. `Main.tscn` now carries both. The two values were chosen here, not written by the editor, and whether the node id alone would be enough was not tried. This is a change of two attributes in one runtime file.

What holds now, in one job on one runner:

- Linux x64, Linux ARM64 and Windows x64: the exported files repeat, and the archives packed from a fresh copy have the published checksums.
- macOS: every file inside the archive repeats. The archive itself did not, because the editor writes it with the time of the export. A later section, on the macOS archive, changes that.

Not shown here: another machine, another day, another version of the compression library the packer uses, signing or notarization. A later check covers one second machine; see "A second hosted machine exports the same archives" below. A scene or resource added later without ids of its own fails this check, and the message names the project files that differ.

### Each world's own room opens from the mall

The owner chose this on 19 December 2026: the tools should be reachable without travel. The World Directory now offers the SOMNIA field journal, the AFTERHOURS operations floor, the DEAD SIGNAL review terminal, the CROSSROADS story depot, the ABYSSAL evidence archive and the POOLNET focus sanctuary wherever the traveler is: at the mall, on a train, at the station and in any world. Before, each was offered only in its own world, two train rides from the mall. A SOMNIA observation can now be saved from anywhere; before, it was refused unless the traveler stood in SOMNIA. Trains, journeys and the journey log are as they were.

The tests were changed first and failed on a hosted runner at the first rehearsal that looks for a room at the mall. With the change they pass:

- The mall hub rehearsal, from a profile that never travelled, finds all six rooms in the World Directory at the mall, aboard the train and at the station. After a restart it reaches each room with Tab, opens it with Enter and returns with the room's own button; the saved profile's bytes and modification time are as they were. After a restart it saves one observation in the SOMNIA field journal at the mall, and after another the observation is shown as saved. The traveler is still at the mall and the journey log is still empty.
- The six world rehearsals find their room at the mall and at the station, then ride and use it in its own world as before.
- The built-in check saves an observation with the traveler back at the mall, reads it from a second copy of the profile and still refuses an unlisted site.

This is source-level evidence on a hosted Linux x64 runner. Each room's own work is exercised in its own world, as before; at the mall the rehearsal opens every room and saves in the journal only. This change left the carriage desk as it was; the next section opens it from the mall. The room a world shows behind the directory is still drawn only when the traveler is in that world.

### The carriage desk opens from the mall

The owner chose this on 19 December 2026. The World Directory now offers **Open ETERNAL TRANSIT carriage desk** for the chosen traveler wherever that traveler is. Before, it was offered only at ETERNAL TRANSIT or on a train serving it, one ride from the mall. The desk screen had no location check of its own, so only the directory's condition was removed. Notes, cabins, pinned tasks, saved destinations, trains and the journey log are as they were.

The mall hub rehearsal was changed first and failed on a hosted runner at its first step, where it looks for the desk at the mall. With the change it passes. From a profile that never travelled it finds the desk in the World Directory at the mall, aboard the train and at the station. After a restart it reaches the desk with Tab, opens it with Enter and saves one notebook line; only the desk record changes. After another restart the line is shown as saved, the desk's own button leads back to the directory, and nothing is written. The traveler is still at the mall and the journey log is still empty.

This is source-level evidence on a hosted Linux x64 runner for the built-in traveler. The notebook line is set on the desk's own field, not typed key by key. A crew member's desk, a pinned task and a saved destination are exercised by the earlier tests, not from the mall.

### Residences opens Crew Quarters

On the mall floor, walking to Residences and pressing Enter now opens Crew Quarters, the crew roster that the World Directory opens as a shared tool. Before, it opened a line saying that the room's tool is still in the Electron edition. Residences is the district for crew homes and profiles, so the roster is the nearest real tool. The choice is this change's own and is one line to alter.

The mall hub rehearsal's expectation was changed first and the rehearsal failed on a hosted runner on that point and on nothing else. With the change it passes. The walk still leaves the profile's bytes and modification time as they were, and the walker can go on to the next room.

This is source-level evidence on a hosted Linux x64 runner. When this was recorded the Passage Gate had no tool in this edition. The Greenhouse's colony simulation and the Passage Gate's generated wings were each ported in a small form later in December 2026, and on 21 December 2026 the two rooms were pointed at the SOMNIA outpost planner and the Community Catalog instead; later sections cover all three.

### The mall hub by pointer, and a top bar that pushed the page off the window

`tests/mall_pointer_desktop_smoke.py` uses the desktop window with the pointer only: mouse motion, the left button and the wheel, sent to the window at the middle of the button, sign or tile a person would aim at. The keyboard is not used. The engine finds the control under the pointer itself. A click is made only at a spot the window shows, and only once the window reports the control meant under the pointer. Each step is its own engine process against one profile that never travels further than the train.

A new profile opens the floor from the top bar, clicks the Atrium's sign and chooses a fixed light. After a restart a click beside the tiles moves nothing, a click on a tile walks the walker there, and a click on each of the nine rooms' signs walks to the room and opens what the keyboard opens there. The floor button leads back to the colony map, where a click selects a district. After a restart the top bar's World Directory button opens the directory; the three shared tools and one world's own room are each brought into the side panel with the wheel where needed and clicked, and the room's own button leads back. After a restart a click boards the train; aboard, the floor button is switched off and a click on it opens nothing. Between steps the saved profile is compared: clicking around saves nothing, the light changes only that setting, and boarding changes only the travel record.

One gap was found and fixed. The first version of the rehearsal passed, but the window confirmed only 25 of its 30 clicks. The other five were on buttons reached with the wheel, and they landed between 766 and 848 down a window that shows 760. Printing the layout on a hosted runner gave the cause: the clock in the top bar was a wrapping label in a row, so it was given a width of one, wrapped after every character and stood 403 tall with the light at Dusk. The top bar and its two buttons were as tall as the clock, and the page was laid out 912 tall. The lower part of the side panel and the whole status line were below the window's edge. The keyboard rehearsals could not see this, because a focused button takes Enter wherever it is laid out.

The rehearsal was then made stricter and failed on a hosted runner before the fix, at its first step and on this point only: each step checks first and last that the top bar, the side panel and the status line are laid out inside what the window shows and that the clock is drawn along one line, and no click is made outside the window. The fix is one runtime line: the clock no longer wraps. With it the top bar is one line tall and the page fits.

This is source-level evidence on a hosted Linux x64 runner with no display, at the project's own window size of 1184 by 760; other window sizes are not rehearsed. Nothing is drawn, so what the page looks like is not checked, only where it is laid out. Text is not typed. Dragging, right clicks, double clicks and hover hints are not used. Nothing here checks what a screen reader announces or colour contrast. The packaged apps are not driven by pointer.

### The macOS archive is the same file from two exports

The editor writes the macOS archive itself and stamps every member with the time of the export, so two exports of one commit gave two archives with two checksums. `tests/pack_godot_macos.py` now writes that archive again before it is published. The members keep their order, names, permissions, compression and bytes; their times become one fixed time, the same one the Linux and Windows archives use; extra data and comments, which can carry times, are left out. It writes the result twice and compares, then reads it back against the editor's archive. It refuses a name or a link that would land outside the one app, and an archive that holds anything beside one app. The archive the editor wrote is kept beside the others on the runner and is not published.

`tests/export_twice_compare.py` was changed first so that it no longer excuses the macOS archive, and failed on a hosted runner on that point only: the archive and its members' times differed between two fresh copies and with the job's own export, and nothing else did. Its listing showed what the archive holds: seven files in one app, one of them marked as a program, no directory entries, no links and no extra data. With the change, each fresh copy's archive is written again the same way and has to match the published one byte for byte, so its checksum repeats.

Both Mac jobs, Apple Silicon and Intel, then check the published archive after extracting it with `ditto`. `tests/verify_macos_extract.py` compares the extracted app with the archive: every member is there with the same bytes, a file can be run exactly when the archive marks it so, and nothing else is there. `codesign --verify --deep --strict` then checks the app's ad hoc seal, and the existing checks start the app.

This is evidence from one hosted Linux runner writing the archive and two hosted Mac runners extracting it. The same Python and compression library write every copy, so another machine or another library version may compress differently and give another checksum. One other machine and library version has since been tried: the compression gave the same bytes, and the macOS archive differed for another reason, now fixed; see "A second hosted machine exports the same archives" below. The app has no links today; keeping links is covered by the script's own tests on a made-up archive, not by the real app. The seal is ad hoc: this is not Developer ID signing or notarization, and Gatekeeper is not exercised.

Next actionable step: what is left of the release baseline (14) is the owner's: hands-on installs on each system, signing and notarization, and the threat review, which should cover the test scripts shipped in the package and the override file. Separately, decide whether a plugin's time limit should start once its host process is ready.


### Reopen an overdue ride in a packaged Godot app

The existing five-target packaged-start rehearsal also seeds an isolated profile with an overdue Mall → ETERNAL TRANSIT journey, a paused queued offline task and synthetic notes. The read-only summary must leave the file bytes and timestamp unchanged. A normal start must save one arrival for the correct traveler and keep the task, pause, notes and compatible fields intact; the second start must not rewrite the profile. This exercises the shipped startup path without adding a test flag or a script entry point. It does not click Board, change a device clock, touch a user profile or run an installer.

Local evidence: the updated rehearsal passed against a fresh Linux x64 release export, packed and then extracted, using the workflow's SHA-512-pinned Godot 4.8 export template. The offline Electron core rehearsal passed; the full local Electron suite hit the runner's network-interface restriction. The five hosted package jobs and the full Electron matrix remain separate gates.

### An offline worker completion unblocks a separate crew task

The Linux source rehearsal queues June's offline Arcade sample and Kit's dependent follow-up through Command Mode. While June's task is queued, Kit's details explain the wait and offer neither approval control. This stays true after June's handoff is saved. The Node client uses that exact handoff to finish June's task. On reopening, Kit's saved row is unchanged and still queued; the worker refuses to run again with no ticket. A separate desktop approval runs Kit's task, and the next desktop and Node trace show the same finished task. The board records one completion per task, and the completed records reopen without rewriting the profile.

This reuses the existing `arcade_parity_smoke.py` CI gate. It covers two bundled offline fixture tasks in separate processes, not automatic dispatch, live model work, a shared Electron/Godot profile, or native desktop input.

### A custom traveler can do real offline work from SOMNIA

The Outpost Planner accepts custom crew alongside the built-in roster. A room is only a plan and grants no permissions. Crew Collaboration can offer a custom coworker for a bundled Arcade follow-up only when the existing offline Arcade permission is enabled. Queueing rechecks room assignments, the completed prerequisite and current permission; it does not run the task or create a worker ticket. Command Mode still requires its own exact-input run approval. No input or output from the predecessor is copied.

The assignment is saved under the permanent crew ID. Built-in-only saves from version 1 still load; assigning the first custom crew member writes version 2 of the outpost section. Older builds cannot read that outpost section and leave it unchanged. The headless desktop rehearsal uses a custom traveler initially named Kit, separately grants offline permission, queues and approves the real bundled task, then reopens after renaming the traveler. The name changes in the collaboration view, but the room and task retain the original crew ID and the task history stays intact. The focused assertions also verify that revoking permission after preview blocks queueing, and revoking after queueing blocks execution, both without rewriting the profile. This is offline source-level evidence; no paid model, native GUI interaction, packaged flow or live migration was tested.

### A text-only local model follow-up in SOMNIA

The collaboration board can queue one local Ollama follow-up per completed predecessor, alongside the existing offline Arcade option. The recipient must have a current room assignment and an explicit local model grant. The preview binds both crew identities, the room assignments, the predecessor and the recipe; an Arcade approval can't be substituted for this one. Queueing creates a normal Workbench dependency with no prompt, note, chat history or predecessor result attached. The user enters a fresh instruction and separately approves the exact text-only request through the existing local-model console. The board shows completion only after Workbench saves the reply. It adds no provider, credentials, worker permissions, or automatic dispatch.

The source rehearsal drives the actual collaboration and model controls, including the separate send approval. A loopback HTTP fixture, not Ollama, captures the request and verifies that the user message contains only the fresh instruction, without the predecessor note or private crew ID. It checks that queueing consumes no attempt and that replay and a mismatched recipe approval fail. This is protocol and UI-path evidence, not real inference or a hands-on packaged rehearsal.

### Independent preview rebuild found an archive-order difference

A separate Debian runner rebuilt the Linux x64, Linux ARM64 and Windows x64 previews byte for byte from `e432761`, compared against that commit's Ubuntu Actions artifacts. The Linux x64 extraction also passed its packaged startup and restart rehearsal. The macOS build's executable, ad hoc seal, resources and file modes were identical, but its seven ZIP members were in a different order. The packer now sorts names as well as fixing timestamps. A regression test feeds it differently ordered inputs; the published and independently exported archives for `e432761` also normalize to identical bytes with the patch. See the [release checklist](../RELEASE_CHECKLIST.md#independent-build-evidence-historical) for recorded hashes and limits. No trust policy was bypassed, no credentials were used, and native install, upgrade, rollback and release signing remain separate gates.


### Reduced-motion parity for the mall and ETERNAL TRANSIT

The Godot Atrium and Comfort and display offer an explicit, persistent Reduce motion toggle. Older profiles start with it off. On removes the intermediate walk animation after the same collision/path check and holds the carriage scenery still while the real countdown continues. It changes neither routes nor jobs. Electron is unchanged; Godot does not inherit its preference or auto-detect the system setting.

The extended desktop pointer rehearsal sets, undoes and re-enables the toggle, reopens an isolated profile, moves to a reachable tile without intermediate steps, and boards a timed train. It checks that the countdown advances while the scenery stays still. The existing default-motion scene still advances its scenery. Profile coverage includes missing and malformed settings and recovery-copy preservation. This is a source-scene test, not a real display, screen reader, or hands-on package check. Next display parity targets are system-motion following where supported, broader visual effects levels, and text scale.


### Reading size for Godot world tools

Comfort and display offers 100%, 125% and 150% reading-size presets. Headings and read-only text scale, including newly opened world tools and results; the profile and recovery copy keep the choice. Older profiles stay at 100%. The map, controls, editable text and one-line top-bar clock retain normal scale. No Electron profile is modified or imported.

The pointer source rehearsal changes the size through the visible Atrium controls, reverts to 100% and returns to 150% without cumulative scaling, verifies the frame fits and opens SOMNIA through the World Directory after reopening. That navigation does not write the profile or travel. The compatibility rehearsal checks the default, rejects a malformed preset without rewriting and verifies backup preservation. This does not prove screen-reader behavior, real-device graphics, small-window usability or full Electron zoom parity.


### AFTERHOURS custom traveler handoffs

Custom crew appear in department assignment and are identified by a stable ID, not their display name. They begin without a department, and assignments never grant tools or model access. A linked completed task can be handed across departments without moving the task or copying its output into the ledger. A custom recipient must belong to the receiving department and already hold Arcade permission to queue a separately reviewed offline follow-up. Revocation before confirmation refuses the queue; a queued follow-up still needs its own run approval.

The desktop source rehearsal uses a custom traveler initially named June and a distinct custom recipient named Kit, keeps the built-in crew independent, reopens after renaming the sender, and acknowledges the handoff. It checks the displayed and stored-linked usage from a synthetic result that enters through the Workbench completion boundary: 19 input and 6 output fixture tokens, no inferred spend, no result text or crew ID in the usage report. The result and event log are unchanged by the handoff. Model handoffs bind the persisted JSON representation: Godot reloads integer token counts as floats, which previously made a freshly sent result look stale on restart. The rehearsal also proves the recipient is unavailable without a grant, revocation blocks the pending queue, and a fresh preview queues one offline task without running it. Older builds cannot interpret a ledger with a custom assignment and should not write over it. No live model, billing or physical packaged-app run was tested. Next: an independent ABYSSAL source and export rehearsal.


### Independent ABYSSAL source and local report export

ABYSSAL can now save the exact reviewed report as a local JSON file in a new, app-chosen folder beside the current profile. A stale preview is refused. The app does not overwrite an earlier export, modify the source or profile, or include the surrounding source text. Export still discloses the claims entered by the user, including any deliberate quote, and the source title; it is not external fact verification.

The source-desktop rehearsal uses an attributed excerpt from [NOAA National Ocean Service's What is a tsunami?](https://oceanservice.noaa.gov/facts/tsunami.html), authored independently of the test. It imports that local text, finds a passage, saves a quote, an inference and an open question, then reopens and verifies all three groups in the real preview. Two explicit saves produce byte-identical copies in distinct folders without any source/profile edits. A mismatched report produces no file. The test does not fetch NOAA at runtime or exercise the OS file chooser, native clipboard, or physical packaged app.


### POOLNET headless idle resource baseline

The Godot preview workflow now samples the ordinary mall, the open Quiet Writing Room without a session, and the World Directory after leaving POOLNET with a running session. For each fresh Linux source-scene process it reads processor time and resident memory from `/proc` for about four seconds after startup, at a 60 FPS cap. In the third case the test first sees the timer running, then confirms it was freed on navigation, no sound player exists and the session remains saved without a profile rewrite. In the first two cases no session is created.

One Debian 13 x64 run (Godot 4.8 headless): the mall averaged 4.2% of one core and 121.1 MiB sampled peak RSS; idle writing 3.7% and 121.7 MiB; away with a session 5.5% and 121.5 MiB. This is a process-level baseline, not a difference attributable to POOLNET, a limit, a private-heap measure or evidence of graphical/audio performance. The hosted job reports current measurements in its log and gates timer/audio behavior and profile isolation, not a hardware-dependent CPU or RSS target. Hearing the ventilation, interactive packaged-app measurements and physical-device performance are still open.

### Godot low-effects preset

Atrium → Comfort and display → Effects toggles Full (default) and Low. Low hides decorative sky specks on the colony map and cloud bands in SOMNIA; it does not change signs, paths, motion, time or task execution. The source pointer rehearsal toggles both ways, verifies both renderers receive the setting, then reopens a disposable profile without rewriting it. Local headless Linux passed (53 verified clicks). It does not measure the visual or performance improvement on hardware, and Electron's Balanced preset and broader effects coverage remain open.

### Copy one Electron colony memory into Godot Archive

Godot can explicitly read a small `liminal-memory/1` JSON export and show its colony entries. The selected current title and text become a separate local note only after review and save. A duplicate title is refused. Scoped records, source references and historical versions are not copied, and no Electron database, model, permission or job is involved.

The source rehearsal creates a disposable world with the real Electron CLI, including a revised colony entry and a project-scoped entry, then generates its export and drives the Godot read, choice, preview, cancel, save and repeat buttons. It checks non-note fields, unchanged source bytes, malformed/oversize/unsupported export rejection, copying the reviewed snapshot even if the selected file changes, and duplicate refusal after an isolated profile reopen. It does not operate the OS file chooser, exercise a native installer, or establish full profile migration.

### Strong keyboard focus in the Godot tools

Comfort and display offers Standard (the previous default) and Strong keyboard focus. Strong adds a white outline with a dark edge to focused buttons, selectors and text fields while retaining their normal colors. The preference is stored only in the Godot profile and does not change tab order, map navigation, or lighting.

The mall keyboard rehearsal switches both ways from the Atrium, verifies the configured outline on a focused button, and checks after restart that F6 focuses the outlined traveler picker and Tab/Enter can still open the Archive. Reopening and visiting the Archive do not rewrite the profile. This tests focus routing and style resolution in a source scene, not pixels on a display, contrast ratios across the application, or a screen reader. A later section measures text contrast.

### Export one Godot Archive note for Electron

In Godot Archive, select a saved note and choose **Export selected saved note for Electron…**. Review the displayed JSON and explicitly save a private local copy. The export includes only the saved title and body, the colony scope and a new export identity; Godot does not open or change any Electron database. Import explicitly in Electron with `memory import --file FILE`. Electron can normalize or redact the imported text. Replaying the same file skips its existing ID, but an independently exported file has a new ID and is not deduplicated by title.

The existing Godot source rehearsal now drives selection, preview, cancel and save, then imports the output via the real Electron CLI in a disposable world. It checks the exported shape, untouched Godot profile, exact neutral fixture text after import, and skipped replay. No native file chooser, packaged interaction or full migration was tested.

### Standalone Godot 3D Archive source preview

Archive 01 is a small original walkable room in `editions/godot-3d`. Open its notebook by keyboard without walking to the desk. Explicit saves use only a separate 3D profile; no 2D/Electron profile, agent runtime, network, or shared permissions are opened. The Linux smoke uses disposable storage to save, replace, reject oversize text and reopen through the source scene. It builds a separate Linux x64 binary with the pinned 4.8 export template and starts it twice headlessly without publishing it. This does not cover graphical rendering, packaged notebook interaction, macOS, Windows, or Raspberry Pi.

The notebook review regression drives Enter to open, then verifies that invoking Open Archive on the active editor preserves the unsaved draft. Tab moves focus from the editor to Save, and Enter writes the draft. The isolated source test also reopens the saved note; this is not graphical or packaged input evidence.

The isolated Windows x64 3D preset can be cross-exported with the SHA-512-verified official Godot 4.8 template. A separate Windows runner step checks native headless build and two launches using its own temporary AppData and the pinned Windows editor and templates. No changes to 2D artifacts or packaging; no 3D artifact upload. Native runtime evidence requires that exact step to pass. Graphical rendering, packaged keyboard/notebook behavior, macOS and Raspberry Pi remain unverified by this test.

The standalone 3D macOS Universal preset is separate from 2D. The macOS hosted jobs are configured to check both executable slices and launch the preview twice headlessly on each native architecture, with no 3D artifact upload. These gates do not verify graphics, interactive notebook use or public distribution readiness.

### Linux packaged graphical Archive rehearsal

The Godot export workflow attempts a separate X11 launch of the Linux x64 3D portable preview on Xvfb with software OpenGL, after the existing headless checks. It requires a rendered 960×600 room frame, a visible notebook-region transition after an operating-system Enter key event, and exact note bytes saved using keyboard input in an isolated disposable profile. Screenshots are test inputs only and are not published. This checks hosted software rendering and the Archive keyboard save path; it is not a physical install, GPU performance test, screenshot review, or graphical validation on Windows/macOS. Hosted evidence must be recorded before claiming the gate passed.

### Linux packaged 3D Archive restart rehearsal

The graphical X11 rehearsal now checks that a fresh process using the same disposable profile loads the earlier note into the Archive editor. It opens the notebook in each process using a real Enter key event and repeats the room and notebook frame assertions. After reopening, it appends only a suffix through the keyboard and checks the combined file bytes; it never retypes the first note. This covers hosted Linux x64 software rendering and reopening after process termination, not physical hardware, installer upgrades, audio, or graphical behavior on Windows or macOS. Check the exact-head hosted log for the runtime result.

### The room-frame check used to accept the boot splash

Until draft PR 129, the rehearsal treated the first frame with eight or more colors below the HUD as the rendered room. The ambient-lit room has six flat colors there, so only the engine boot splash could meet that count: on hosted run 50852511441 the first launch recorded "216 world colors" from the splash, and the relaunch, where the splash clears sooner, failed with `colors=6`. Main's passing run 50762744541 recorded the same 216. Earlier passes of this gate therefore showed that a window drew the splash and that keyboard input and saved bytes were exact; they did not show that the room rendered.

The check now counts flat areas of at least 1000 pixels in the same crop and requires five (floor, shelves, shelf levels and two wall shades). The splash has two and a blank frame one. The eight-color threshold was removed, not lowered to pass: the room never met it. A source run of the PR 129 scene under Xvfb with software OpenGL reproduced the hosted failure with the old check and passed three times with the new one, with the closed frame identical to the room frame. That run used the editor binary, not the exported package; the exact-head hosted log is the packaged evidence.

### 3D Archive session drafts

The standalone 3D preview keeps unsaved notebook text while the process runs. Esc closes the notebook from the editor and returns focus to Open Archive without writing a note file; opening again in the same process shows the same draft, and only Save writes. Drafts are not kept across a restart. The Linux graphical rehearsal covers this with real X11 keys: type, Esc, confirm no file exists and the notebook boundary is gone, reopen, append, save with Tab and Enter, compare exact bytes, then relaunch and append again. The opt-in `--archive-rehearsal` flag writes only open and closed checkpoints with visibility and focus flags, never note text. Tab-to-Close is not covered. macOS and Raspberry Pi graphical behavior remain unverified; Windows is covered by the next section once its hosted step passes.

### Windows packaged graphical Archive rehearsal

The `windows-x64` job of the Godot workflow now runs `editions/godot-3d/smoke-windows.py --graphical`. After the existing headless checks it starts the exported Windows x64 3D preview as a real window on the runner's desktop and repeats the Linux rehearsal: wait for the rendered room, Enter to open the notebook, type, Esc, confirm no note file and no notebook boundary, reopen the same draft, append, save with Tab and Enter, compare exact bytes, then start a fresh process on the same disposable profile, append again and compare. Keys are real Windows input events, sent only while the preview is the foreground window; the script stops if another window has the keyboard. Frames are read from the screen at the preview's 960×600 client area and never saved.

The pixel rules are the Linux ones, unchanged: five flat areas of at least 1000 pixels below the HUD, at least 1000 pixels changed in the notebook region at a 7% gray threshold, no mint boundary pixel when closed and at least 100 when open. The mint match is the stricter reading of ImageMagick's 3% fuzz. The three measures were run here on five frames captured from the Linux preview and gave the same numbers as ImageMagick on every frame. Two waits differ from Linux: the room may take up to 15 seconds to appear, and the window up to 40 seconds.

The script refuses to run unless `LIMINAL_DISPOSABLE_DESKTOP=1` is set, which only the hosted step does. It is not for a desktop in use. This covers the hosted Windows runner's renderer, which may be software or ANGLE, not a physical GPU, an installer, audio, or Tab-to-Close. macOS and Raspberry Pi graphical behavior remain unverified. Check the exact-head hosted log of the `windows-x64` job for the runtime result.

### The Greenhouse opens a small colony simulation

The owner chose on 19 December 2026 to port small versions of the Electron tools behind the Greenhouse and the Passage Gate. This is the first. The Greenhouse on the mall floor and a new button in the Botanical District open the same screen: a colony simulation for June, Kit and Moss, with needs (energy, mood, social), a duty (at a job, resting, socializing, wandering, or on a real task), a job (the role's default, Hydroponics, Generator, Workshop or Archive), stock (rations, power, parts) and a short list of events. Every view calls it a game. It reads the task board only to see who has a task running, and it changes no task, permission or journey.

Opening it saves nothing. The colony's clock starts on its own button; from then one tick is owed for every 30 seconds since the last save, at most 120 after an absence with the rest dropped, and the owed ticks run on their own button. A job is saved on its own button, after the ticks already owed are run with the old job. With the device clock set behind the last tick nothing is owed, and one button starts the count again from now. The colony is kept in a new `colony_sim` section of the profile. A saved colony in a format this build cannot read is shown as unreadable and is never saved over. Events are drawn from a hash of the tick number, so the same colony replays the same way on every system.

Not ported from the Electron edition: factions and their relations, crew chat inside the colony, moods nudged by finished or blocked tasks, and custom travelers. The numbers are this edition's own; an Electron colony is not read or converted.

Two tests cover it, and both compare the app with a second model of the same rules written separately in Python. `colony_smoke.gd` drives the store with a test clock and a stand-in task board: a new colony, a start that fails on a profile that cannot be written, twelve owed ticks shown and then run, an absence of 500 ticks capped at 120, a clock set back, 120 ticks with their seven events, a job change after owed ticks, a crew member with a task running, and seventeen unreadable saved colonies that are refused and kept. `colony_desktop_smoke.py` restarts the desktop scene five times against one disposable profile and moves by keyboard: the Greenhouse is walked to and the clock started, June is given Hydroponics, the district's button shows twelve ticks owed and saves nothing, the owed ticks are run from the floor, and the colony is shown as left. After each step the saved profile is compared with the second model, and only the colony's own section may change. The mall hub rehearsals by keyboard and by pointer now expect the colony's heading in the Greenhouse, and still find that walking the rooms saves nothing.

This is source-level evidence on a hosted Linux x64 runner, recorded for the exact head in the pull request. In the desktop rehearsal the clock is set by the test, and the job and the district are chosen on their own controls. No packaged app, screen reader or pointer run opens the colony's own buttons. The Passage Gate's port is the next section.

### The Passage Gate opens generated wings

This is the second of the two small ports the owner chose on 19 December 2026. The Passage Gate on the mall floor and a new button in the Backrooms Sandbox open the same screen: the open station past the gate, one wing at a time. A wing is a 7 by 7 deck with a gate on each side, a central crossing that always joins the four gates, a district, and a nook. The screen draws the deck, names the place (the passage hub, or how many wings east or west and south or north of it), the district and how many of the 49 tiles are open, and offers a button for each way on, a way back to the hub, and the nook.

The decks are the Electron edition's own. `src/wings.gd` repeats the arithmetic of `src/ui/expedition.mjs` for the default seed, so the same place shows the same open tiles and the same district in both editions. One fixture, `editions/godot/tests/fixtures/wings-parity.json`, holds 60 wings across five seeds, including three Hidden Zones; `test/expedition.test.mjs` holds the Electron generator to it and `wings_smoke.gd` holds the Godot port to it. Wings stand east and south of the atrium and never on the dome side, as in the Electron edition, out to 4096 wings each way.

Looking and walking save nothing, and where the walker stands is not kept across a restart. Only **Save wing nook** writes: Empty, Settee, Fern, CRT terminal or Reading lamp, kept in a new `wing_nooks` section of the profile under the seed, at most 256 furnished nooks in the world. Saving what a nook already holds writes nothing. The passage hub keeps no nook. Saved nooks in a format this build cannot read are shown as unreadable and are never saved over.

Not ported from the Electron edition: the walkable map with its camera and click-to-walk, furnishing many nooks at once and its undo, buildings, seeds other than the default, and the hand-built Crew Neighborhood, whose four slots are named and not drawn. An Electron world's furnishings are not read or converted.

Three tests cover it. `wings_smoke.gd` checks the fixture, the crossing, gates and nook of every deck, where wings stand, a new profile that is only looked at, refused furnishings, a save that fails on a profile that cannot be written, a nook placed, read back from disk, replaced and cleared, the 256 limit counted across seeds, and 27 unreadable saved forms that are refused and kept. `wings_desktop_smoke.py` restarts the desktop scene five times against one disposable profile and moves by keyboard: the gate is walked to, the hub's picture is drawn, one wing east is walked and a fern saved; a longer walk east twice, south, back to the hub, north and into the Crew Neighborhood's slot saves nothing; the district's button opens the same wings and the fern becomes a reading lamp; the lamp is cleared from the floor; and the nook is shown as left. Each wing on screen is compared with a second model of the generator written separately in Python, and only the wings' own section of the profile may change. The mall hub rehearsals by keyboard and by pointer now expect the wings' heading at the Passage Gate, and still find that walking the rooms saves nothing. Every room on the mall floor now opens a tool.

This is source-level evidence on a hosted Linux x64 runner, recorded for the exact head in the pull request. The furnishing and the district are chosen on their own controls, not by key. The picture is checked for being drawn without a script error, not for what it looks like. No packaged app, screen reader or pointer run opens the wings' own buttons.

### The Greenhouse and the Passage Gate open existing tools

On 21 December 2026, after both small ports above had merged, the owner chose to swap the two rooms to tools this edition already had. On the mall floor the Greenhouse now opens the SOMNIA outpost planner and the Passage Gate opens the Community Catalog. Both are the same screens their own buttons already opened, with nothing new in them. Opening either saves nothing.

The owner did not say what should happen to the two ports, so nothing was removed. The colony simulation opens from **Colony simulation** in the Botanical District and the generated wings from **Generated wings** in the Backrooms Sandbox, the second entrance each already had. Where the two sections above say the Greenhouse or the Passage Gate opens them, read the district button.

The change is two lines in `_open_room` in `src/station.gd`. `mall_hub_desktop_smoke.py` and `mall_pointer_desktop_smoke.py` now record each room's title as well as its first line and expect the planner at the Greenhouse, with a new profile's default seed, and the catalog at the Passage Gate, by keyboard and by pointer; walking and opening rooms must still leave no profile. `colony_desktop_smoke.py` and `wings_desktop_smoke.py` open their screens from the district buttons on every step, and what they check about the colony and the wings is unchanged. The tests were pushed first and failed in the mall rehearsal on the old rooms.

This is source-level evidence on a hosted Linux x64 runner, recorded for the exact head in the pull request. The district is chosen on its own picker, not by key. Neither the planner nor the catalog is exercised here beyond being opened from the room; their own rehearsals cover them from their own buttons. No packaged app or screen reader run opens either room.

### Electron acceptance: the pairing row after a relaunch

On 21 December 2026 the hosted Electron `linux-x64` acceptance run failed once at "The saved pairing and the placed home decoration survive a relaunch", on a head that changed no Electron code, and passed when the job was run again. The saved pairing was in the harness record; the Crew Quarters row was missing from the page at the moment it was read. The step took under two seconds, so its ten-second wait for the row had already found it.

The cause is read from the code and that timing, not reproduced on demand: an update from the main process redraws the open panel (`window.mall.onUpdate` in `src/ui/app.mjs`), and a redrawn panel has no rows until its data arrives. The step waited for the row, then asked the main process two questions, and only then read the row. `scripts/accept-ui.js` now reads the row in the same step that finds it, with the same ten-second limit and the same things required of it. The app is unchanged; an open panel still redraws on an update.

### Electron acceptance: Enter on a roster row that was just redrawn

Later on 21 December 2026 the hosted Electron `windows-x64` acceptance run failed once at "Crew Quarters shows the real job record, then saves a pairing from a completed review and plays the home scene as a labelled simulation", again on a head that changed no Electron code. Everything after the first read passed: both approvals, the review, the saved pairing and the home scene. Only June's inspect card was missing when it was read: no job line at all, neither open nor idle.

The cause is read from the code, not reproduced on demand. Every update from the main process rebuilds the crew roster (`roster.replaceChildren()` in `src/ui/app.mjs`), so a row is a new element after each update. The step pressed Enter on June's row just after her task was created, while updates were arriving; Enter sent to a row that has just been replaced opens nothing. `scripts/accept-ui.js` now presses Enter on the row as it stands, presses again if the card has not opened within three seconds, at most five times, and reads the card in the step that finds it. What is required of the card is unchanged, and the number of presses is printed with the step, so a run that needed more than one says so.

The app is unchanged. If this reading is right, a person using the keyboard on the roster can lose their place when an update redraws it; that has not been shown, and no check covers it yet. A check that holds the focus on a roster row across an update would settle it, and is a candidate for a later change.

### CROSSROADS and ABYSSAL copy buttons on an X11 clipboard

The headless desktop has no clipboard, so the copy buttons on the CROSSROADS canon export and the ABYSSAL citation report had been reviewed but never pressed. `editions/godot/tests/clipboard_x11_smoke.py` presses them. It starts its own X server (Xvfb) behind a one-time access cookie and first checks that a client without the cookie is turned away, so it does not reach the display, pointer or clipboard of whoever runs it. One disposable profile is seeded through the real screens at the mall, with no display: a universe with one character and one approved canon entry, and one pasted source with one exact quote cited from it. Both hold text outside ASCII.

Each later step is a new engine process on the real X11 display driver. It opens the reviewed export from the World Directory at the mall and reports where its copy button is on the screen. The test driver is a second X client. It confirms that nothing owns the clipboard, moves the X pointer onto the button, and presses and releases the left button through the XTEST extension. The status line must then confirm the copy. While the app is still open, the driver asks the clipboard owner for UTF-8 text over its own connection and requires exactly the bytes shown for review. It also rebuilds each export from the saved profile, without the app's export code, and requires the same content. The profile file is the same bytes with the same timestamp after each copy. Once the app closes, nothing owns the clipboard.

Two more steps change the saved record while its review is on screen, through one direct store call in the stage script (a character added to the universe, the citation removed), and click the same way. The app says the canon or the citations changed, and the clipboard still has no owner.

Before the push the rehearsal was run against four deliberately broken copies and failed each time at the expected point: the app copying one extra character, the app confirming a copy it did not make, the ABYSSAL check for a changed record removed, and the click withheld. No app code changes in this slice.

Limits. This is the source scene on Linux X11 with software rendering: not a packaged app, and not Wayland, Windows or macOS. The private display has no window manager, so the driver gives the app's window keyboard focus before each click, as a window manager does when a window opens. Without that, the app takes focus on the press and drops the half-finished click; that was seen only on this bare display and is not shown to happen on a desktop. There is no clipboard manager either, so the copy lasts only while the app runs, and pasting into another application is not shown. The app's five other copy buttons (a redacted report, linked usage totals, two saved-file paths and a checked community manifest) are not pressed here. Pressing a copy button from the keyboard, screen readers and contrast are not covered.

### The packaged Linux x64 app driven with real X11 keys

Until now every keyboard rehearsal handed key events to the scene from a test script. `tests/packaged_keys_linux.py` runs in the Linux x64 `packaged-smoke` job against the archive that job extracted. It starts the packaged app as shipped, in a window on a disposable X11 server, with a data folder made for the run, and `xdotool` presses real keys: F6, Shift+Tab six times, Enter twice, Tab nine times and Enter to choose Dusk, Tab four times and Enter to turn the strong keyboard focus on. The window is then asked to close, and a second start on the same folder presses its way to Night.

- Up to the first choice the app writes no profile. After each choice the profile on disk holds exactly that choice.
- Asked to close, the app exits with status 0 and releases its writer lease.
- The second start leaves the profile byte for byte until a key changes it, and ends with Night and the strong focus saved.

The keyboard focus cannot be read from outside the app. `tests/packaged_keys_source_smoke.py` runs the same list, `tests/fixtures/packaged-keys.json`, on the source scene in the `export` job, where the focus is read after every step, so the two runs cannot drift apart unnoticed.

The first hosted runs failed, and the app was not at fault. Pictures of the screen showed the app following every key except the first, F6. The rehearsal then listened on the app's window as a second X client: given the name F6, the runner's `xdotool` held Alt while it pressed F6, and the app rightly did not take Alt+F6 for its F6 shortcut. Keys are now given to `xdotool` by keycode, and a step fails as "not delivered as named" unless every press reaches the window with exactly the modifiers the list names. On a failure the job log holds the keys delivered in each step and small pictures of the screen.

This is one journey on one hosted Linux x64 runner under a virtual screen and software drawing. It does not cover Windows, macOS or Linux ARM64, a pointer, a screen reader, an installer or a signature, and no person has pressed these keys on an installed copy.

The same journey now runs on the packaged Windows app and on the packaged Linux ARM64 app; see "The packaged Windows x64 app driven with real keys" and "The packaged Linux ARM64 app driven with real X11 keys" below.

### A second hosted machine exports the same archives

Until now every check of the archives ran on one hosted runner, in one job: two fresh copies exported the same files there, and the archives repacked there to the published checksums. Whether another machine would produce the same archives was listed as not shown.

`.github/workflows/godot.yml` now has a `second-machine` job. It runs after the export job on `ubuntu-24.04`, where the export job runs on `ubuntu-latest`. It downloads the same pinned editor and export templates and checks their hashes, takes the committed project files with `git archive`, imports them from nothing, exports the four presets, packs them with the same two packers, and compares each archive's SHA-256 with the archive the export job published. `tests/second_machine_compare.py` does this. The job refuses to pass when both machines report the same system release, because that would show nothing about a second machine. `tests/test_second_machine_compare.py` covers its messages and refusals on made-up archives.

The two machines, as they described themselves in these runs:

| | Export job | Second machine |
| --- | --- | --- |
| System | Ubuntu 26.04.1 LTS | Ubuntu 24.04.5 LTS |
| Python | 3.14.4 | 3.12.3 |
| Compression library | 1.3.1 | 1.3 |
| Processor | x86_64 | x86_64 |
| Temporary folder | /tmp on ext4 | /tmp on ext4 |

The three flat archives, Linux x64, Linux ARM64 and Windows x64, had the same checksum on both machines in every run.

The macOS archive did not. It matched in the first run, on `a93aa9a`, and differed in the next two, on `110e6b1` and `e493fc3`, with the same project files each time. The run on `e493fc3` printed both versions of the app's signed list of files, `Contents/_CodeSignature/CodeResources`: the same three files with the same hashes, in another order. The export job had them as the `.pck`, `PrivacyInfo.xcprivacy`, `icon.icns`; the second machine as `icon.icns`, the `.pck`, `PrivacyInfo.xcprivacy`, which is also the order in which the editor there listed the files into its own archive. The editor's own sealing writes that list in the order the machine lists the app's folder (`add_folder_recursive` and `save_to_file` in the engine's `editor/export/codesign.cpp`, read at the `4.8-stable` tag), and the executable records the hash of the list, so the executable differed too. Nothing else in the archive differed. The first run matched by chance: with three files there are few orders. Two fresh copies on one runner always agreed, because one machine lists a folder one way.

The fix is in the packer, not the app. `tests/pack_godot_macos.py` now uses `tests/macos_signed_list.py` to put the entries of the list's `files` and `files2` sections in name order, without changing a character of any entry, and to write the new list's SHA-1 and SHA-256 into the third special slot of each code directory in the executable, for each processor. Before it writes a slot it requires the slot to hold the hash of the list as it came, so it cannot patch the wrong place quietly. A list already in name order changes nothing. An app sealed with an identity is left as it came, because a changed code directory would no longer match that signature. Signed lists of code nested inside the app are left as they came; this app has none. `tests/test_macos_signed_list.py` and `tests/test_pack_godot_macos.py` cover this on made-up apps, including two machines that list the files in different orders and give one archive.

The run on `3908d29` shows it on the real app. The export job's editor wrote the list in name order, and its packer said `"signed list": "already in name order"`. The second machine's editor wrote `icon.icns` first, and its packer said `"signed list": "put in name order"`. Both archives had the checksum `dffcf2bd10ed6b61acaa8a01a1142c4ab11d3030476b6961a4a707e5bee6e706`. So the list and the executable the packer rewrote on the second machine are, byte for byte, the ones the editor sealed itself on the first, and both Mac runners verified that seal with `codesign --verify --deep --strict` in the same run.

What this does not show. Both machines are hosted Linux x64 runners of the same provider, a few minutes apart, running the same pinned editor build. A machine outside the hosted runners, another processor family doing the export, a later runner image, or a compression library further from these two versions has not been tried. In these runs the published archive was the one whose list needed no change; a published archive whose list was rewritten would be checked by the Mac runners' `codesign` step, and that has not happened yet. Name order here is by character code, so capital letters come before small ones. Signing with an identity and notarization are untouched.

Next actionable step for the release baseline: unchanged. What is left is the owner's: hands-on installs on each system, signing and notarization, and the threat review, which should now also cover `tests/macos_signed_list.py`, because it changes bytes of the shipped Mac executable.

### Electron: an open panel emptied itself on every live event

On 21 December 2026 the hosted Electron `acceptance (macos-15-intel, x64)` run failed once at "Command Mode runs a labelled scripted agent through a write approval", on a head that changed no Electron code, and passed on a second run. The step took under five seconds, so its 15 second wait had been met: the task's line had read "done". The next step found the task done as well.

The cause, read from the code and then shown on the hosted app. With Command Mode, the Automation Plant, the Engineering Lab or a crew card open, every live event from the harness redraws the panel a quarter of a second later (`onHarness` in `src/ui/app.mjs`). A redraw put a new, empty section on the page first and filled it only after the main process had answered several questions (`render` and `mountSection`). So the panel was empty for a moment on each event. The step waited for the task's line and then read the panel in a second look; that look fell into the empty moment.

To show it, `scripts/accept-ui.js` gained a check, "Command Mode keeps its section on screen while live events redraw it", which watches every change to the panel from the approval until the task is done. On the commit that added only the check (`4936853`), the hosted `linux-arm64` run failed it with `{"redraws":2,"empty":2}`: two redraws, and the section was off the screen after both.

The fix is in the app. `src/ui/mount.mjs` fills a part of the page with a section that takes a moment to make: what is on screen stays until the new section is ready, the old section takes no clicks or focus meanwhile (as when it was simply gone), and when two fills overlap only the one started last is shown. `render` reuses the open panel's section for a redraw of the same panel. The World Directory and Maintenance, which build themselves in place, still start empty. `test/mount-section.test.mjs` holds six unit tests of the fill; they fail against a copy that empties first and against a copy that lets a slower earlier fill win. The acceptance step now waits for the task's line and the activity list and reads them in one look, with the same 15 second limit, and prints the panel if it fails.

On the commit with the fix (`22bdb8c`) all five hosted Electron jobs passed, and the check read `{"redraws":2,"empty":0}` on the Intel Mac job and on the Linux x64 job, from source and from the packaged app: the same two redraws, with the section on screen throughout.

What this does not show. That the one Intel Mac failure had this cause and no other: the empty moment is shown, and the step's timing fits it, but that run's panel was not recorded. A person using the keyboard inside an open panel still loses their place when a live event replaces the section; nothing here changes that, and no check covers it. The other panels that redraw on live events share the same code path, but only Command Mode is watched by a check.

### Platform 13 service concourse (proposed environment, Godot isometric)

Environment Brief 001 is built as an optional place in `editions/godot` only, reached from 12 Hypernet Transit Hub. It is proposed lore, not shipped canon, and is documented apart from the canon in `docs/multiverse/briefs/001-platform-13-service-concourse.md`. Three zones (corridor 4 by 12 m, bend 3 by 6 m, overlook 6 by 16 m; 162 walkable square metres) come from `data/concourse.json`; the railway void is closed to the walker and to the pointer, and the maintenance shutter stays closed with nothing behind it. The directory lists districts 01 to 12 and the maintenance sign names Platform 13 in plain text. `tests/concourse_smoke.gd` checks the blockout, the kit and the clue; `tests/concourse_desktop_smoke.py` walks there and back by keyboard alone on a never-saved profile (no profile file is created) and by pointer alone on a saved one (no byte changes), and checks the World Directory, a shared tool and the district picker while the concourse is open.

Not done, and not claimed: the fourteen `dw_*` pieces are drawn by code from their ids, as the rest of this edition is, not imported Blender or PSX sprites; the Godot edition has no Casebook, so the ticket trigger is unchanged only because nothing here touches it; performance is one software-drawn reading on a hosted Linux container and is unmeasured on a Raspberry Pi; no person has walked it, and no screen reader was tried. Electron and `editions/godot-3d` are untouched.

### Electron: a live redraw froze the open panel and dropped what was typed

On 22 December 2026 the hosted Electron `acceptance (macos-15-intel, x64)` run failed once at "The Engineering Lab starts a repository, adds a confirmed check, runs it and commits what it wrote", on a head that changed no Electron code. The confirmation box read `Command: npm -e …`. The script had typed `node` into Program and the arguments it typed next were in the box, but Program still held its default, `npm`, and the run failed as `npm -e` must.

The cause. Starting a repository is an action, and the live event it sets off redraws the panel again a quarter of a second later. Since the fix for the panel that emptied itself (above), a redraw keeps the old section on screen and inert while the new one is made. `onHarness` asks "is someone typing in the panel?" when the live redraw starts; the section is replaced later, once the main process has answered. A field that is clicked or given the keyboard between those two moments is inert: it takes no focus, the typing that follows goes nowhere, and nothing reports it. Playwright's `fill` gives the field the keyboard and then inserts the text wherever the keyboard is, so its text was dropped the same way a person's would be.

Why it is rare. The main process answers the Lab's questions by running git and waiting for it, and while it waits it passes on none of the test's messages either. On this machine the typing therefore arrived a few milliseconds after the new section, every time it was measured (frozen from 437 ms to 607 ms after the click, the field took the keyboard at 616 ms). The typing is lost only when it reaches the page in the part of the frozen moment in which the main process is not yet busy.

Shown three ways. In a one-field page on the repository's Electron and Playwright, `fill('node')` on a field inside an inert section returned in 8 ms with no error and the field still read `npm`. In the app, with a 400 ms pause put before the Lab's second question to the main process for live redraws only (a stand-in for a slow answer, not committed), the unchanged acceptance step failed the hosted way: the section was frozen from 358 ms, `fill` ran from 382 ms to 398 ms, no field took the keyboard and no input was recorded, and the check ended with `"runs":["failed"]` and a box reading `Command: npm test` (the pause was long enough to swallow the arguments as well). With the fix and the same pause the field took the keyboard at 327 ms, held `node` at 329 ms, and all checks of that run passed.

The fix is in the app. `fill` in `src/ui/mount.mjs` takes a fourth argument that says whether the section is in use. `mountSection` in `src/ui/app.mjs` gives it for every redraw that does not follow the person's own action. The redraw after an action still freezes the old section, which belongs to the state before the action. Any other redraw leaves the old section usable while the new one is made, and if the keyboard is in one of its fields when the new one arrives, the new one is set aside. `test/mount-section.test.mjs` gained five tests (eleven in all); the two that pin this fail against `fill` as it was. `scripts/accept-ui.js` gained a check, "Command Mode stays usable while live events redraw it", which counts how often the section turns inert between the approval and the end of the task: only the approval's own redraw may do that. Against `fill` as it was the check failed with `{"redraws":2,"empty":0,"frozen":2}`; with the fix it reads `{"redraws":2,"empty":0,"frozen":1}`, and the whole script passed here (60 checks), with `npm test` at 363 passed, 1 skipped, and the rehearsal clean.

What this does not show. The hosted run recorded no timeline, so that its failure had this cause and no other is a fit of its symptom to a failure that was reproduced, not a recording. No person has tried it. A live redraw that is set aside is not made up for when the typing ends; the panel catches up on the next live event or action, as it already did when a live event arrived during typing. Keeping the keyboard's place across a redraw that does replace the section is not changed here. The new check watches Command Mode only; the Automation Plant, the Engineering Lab and the crew card share the code path. No time limit was changed.

### Electron: the keyboard lost its place on every live event

Two earlier sections name this as not shown: a live event rebuilds the roster and the open panel, and whatever held the keyboard is a new element afterwards. It is shown now, and two of the three places are fixed.

Shown. `scripts/accept-ui.js` gained two checks. On the commit that added only the checks (`e7c65ba`), the hosted `linux-arm64` run failed both, with the keyboard on the page's body each time: "The panel’s heading keeps the keyboard when a live event redraws the panel" read `{"first":"H2","redrawn":true,"on":"BODY","heading":false}`, and "A roster row keeps the keyboard when live events redraw the roster" read `{"on":"BODY","redrawn":true,"state":null}`. Every action leaves the keyboard on the panel's heading, so the first of these is what a person using the keyboard met after pressing almost anything in Command Mode while an agent was at work.

Fixed in `src/ui/app.mjs`. The roster (`renderShell`) remembers what it last drew and leaves its rows alone when an update changes none of it; when it does rebuild, the same colonist's row, or that row's Talk or Command button, gets the keyboard back (rows carry the colonist's id for this). A redraw that comes from a live event (`render(true)` from `onHarness`) keeps the panel's heading and its Back button when the panel, its caption and the way back are unchanged, so the keyboard stays on the heading. A redraw after an action draws both again, as before.

On the commit with the fix (`38a8860`) all five hosted Electron jobs passed. The checks read `{"first":"H2","redrawn":true,"on":"H2","heading":true}` and `{"on":"Inspect June","redrawn":true,"state":"review"}` on Linux x64 (from source and from the packaged app), the Intel Mac and Windows: the section and June's row had been redrawn, and the keyboard was still on the heading and on her row.

Not fixed, on purpose. A control inside an open panel's section (a button on the task board, "Approve this write") still loses the keyboard when a live event replaces the section. Putting it back means finding the same control in the new section, and controls there are told apart only by their words: two approvals both say "Approve this write", and the one that was focused may be gone while another has arrived. Giving the keyboard to a look-alike is worse than dropping it. It needs each control to say which task or approval it belongs to, or live redraws to wait while the keyboard is inside the section; that choice changes what a keyboard user sees and is left to the owner.

### Text contrast measured in the frames the Godot desktop draws

Until now nothing measured contrast in the isometric Godot edition. `editions/godot/tests/contrast_x11_smoke.py` does, in the frames the application really draws. The headless desktop draws nothing, so the check starts its own X server (Xvfb) behind a one-time access cookie and runs one desktop process on the real X11 display driver, with a disposable profile. The stage script (`contrast_x11_stage.gd`) opens 64 screens through the application's own functions and buttons: Comfort and display, the colony map in its four lights, the other eleven districts, the open district picker, the mall floor and its nine rooms, the World Directory and each of its fourteen buttons, the five district tools, the proposed service concourse as opened and with each of its two signs read, and the seven painted world scenes with full and low effects.

Each screen is drawn twice: once as it is, and once with every text colour made transparent and nothing else changed. The pixels that differ are the text. A third frame must equal the first, and the stage waits until the picture has stopped changing for a quarter of a second, because the mall walker is still walking when a room opens. For each text the stage writes down the colour the application asked for, the size it is drawn at, and every colour found under its pixels. It judges nothing. The driver does the arithmetic of WCAG 2.2 success criterion 1.4.3 itself: 4.5 to 1, or 3 to 1 for text drawn 24 pixels or larger, with the default font treated as not bold. A text is judged against every colour behind any pixel of it, not the commonest one. Placeholder text is held to 4.5 to 1. The open district picker is read line by line, and its highlighted line is judged with the highlight's own colours.

The number is only worth something if it is about what is on screen and nothing was skipped, so the check also fails when the frame does not agree with the colour the application asked for, when a text on screen changed no pixel, when pixels changed that belong to no text the stage reads, when a control is on screen that the stage cannot read, and when a screen, a painted sign or a district name it expects is missing. The application painted text in four places (the colony map, the mall floor, the service concourse and the painted world scenes). They now paint through one function, `src/painted_text.gd`, which is how the stage finds that text, and the check fails if any other script in `src` paints text itself.

It found four shortfalls, and each is fixed in the application, with no threshold changed:

- The SOMNIA sign was drawn straight on the sky: 2.67 to 1 against the sky and 1.90 to 1 where a cloud passes behind it, where large text needs 3. It now sits on a plate like the other worlds' signs: 7.81 to 1.
- The SOMNIA outpost's room names sat on tiles at 4.22 to 1. The tile is a little darker: 5.02 to 1.
- The highlighted line of the open district picker, in the engine's default colours, was 4.31 to 1. A one-line project theme (`project_theme.tres`) makes the highlighted line of every menu white: 5.74 to 1.
- The POOLNET sign ran one unit past its plate, so three pixels of its last letter lay on the pale scene behind it, at 1.07 to 1. The plate is wider.

With those in, all 2,004 texts on the 64 screens pass. The lowest are the outpost's room names at 5.02 to 1, then placeholder text at 5.61 to 1. The twelve readings of the large signs are all 5.85 to 1 or better, so no text needed the large-text allowance.

Before the push the check was run against seven deliberately broken copies and failed each at the expected point: the SOMNIA plate removed, the tile colour put back, the project theme line removed, the POOLNET plate shortened again, a second place in `src` painting text, the stage ignoring a control's tint (the frame then disagrees with the colour asked for), and label text dimmed in the theme (2.93 to 1). It passed locally in about 45 seconds on Godot 4.8 with software rendering.

The service concourse reached main while this slice was open. Its four painted labels now go through the same function and are measured on three screens: 5.64 to 1 for the shutter caption and 11.18 to 1 for the others, so nothing in it needed changing. Two more broken copies were tried on the merged tree and both failed as expected: the concourse painting its labels itself, as it did on main, and its shutter caption dimmed (2.62 to 1).

Limits. This is the source scene on Linux X11 with software rendering: not a packaged app, and not Wayland, Windows or macOS. One window size is measured, the default 1,060 by 680, where text is drawn at about nine tenths of its nominal size; the smallest text there is drawn at a font size under 10 pixels, and size is not judged. Reading size is at its default. The profile is new, so screens that fill with saved work (journals, tasks, notes, reports) are measured as a new profile shows them. Pointer-over and held-down states, tooltips, the native file dialogs, selected text, the caret, focus outlines, icons and other non-text contrast are not measured. No disabled control was on these screens, so the exemption for them was not exercised. Texts under the open district picker are not measured on that screen; they are on the others. The painted world scenes are shown by setting the view, not by riding there, and the one-second clock is held so the two frames of a screen differ only in their text. Nothing here is about a screen reader, colour vision, the 3D edition or the Electron application.

### The packaged Windows x64 app driven with real keys

The Linux section above named this as the next step. `tests/packaged_keys_windows.py` runs in the Windows x64 `packaged-smoke` job against the archive that job extracted. It starts the packaged app as shipped, in a window on the runner's own desktop, with a data folder made for the run, and presses the keys of the same list the Linux run uses, `tests/fixtures/packaged-keys.json`, through the Windows call for synthetic input (`SendInput`): F6, Shift+Tab six times, Enter twice, Tab nine times and Enter to choose Dusk, Tab four times and Enter to turn the strong keyboard focus on. The window is then asked to close (`WM_CLOSE`, the message its close button leads to), and a second start on the same folder presses its way to Night.

- Up to the first choice the app writes no profile. After each choice the profile on disk holds exactly that choice.
- Asked to close, the app exits with status 0 and releases its writer lease.
- The second start leaves the profile byte for byte until a key changes it, and ends with Night and the strong focus saved.

The first hosted run passed (`dd8efc8`): `GODOT_PACKAGED_KEYS_WINDOWS_OK {"keys": 44, "saves": 3, "starts": 2, "lighting": "Night", "strong_focus": true}`, in 25 seconds, with 16 screen pictures kept as the artifact `packaged-keys-shots-windows`. The app writes a profile only when a choice is made, so the three saves, each found after its own Enter and not before, are what shows the keys arrived.

Two things differ from the Linux run. Nothing listens on the app's window. Instead, before every press the app's window must have the keyboard and Shift, Control, Alt and the Windows keys must all be up, and after a step's presses the window must still have the keyboard; a step that cannot meet that fails as "not sent as named". And the profile is read through a handle that shares reading, writing and deleting: the app saves by writing a second file and renaming it over the first, and on Windows an ordinary open handle on the first file can make that rename fail, which would have been the rehearsal breaking the app's save.

The parts that need no desktop have 12 unit tests in `tests/test_packaged_keys_windows.py`, run in the `export` job: each key name of the list becomes the right Windows key with Shift held around it where named, a key the run does not know stops it before the app starts, the picture encoder writes a valid file, and the run refuses to start anywhere but a Windows desktop named disposable. Each of six deliberately broken copies failed them. Before the push, the run's own control flow was dry-run off Windows against a stand-in app and stopped with its own message at each of eight planted faults (an app that ignores the keys, a window that loses the keyboard, a held Alt, a refused key, a wrong exit status, a lease left behind, an error in the log, an app that will not close). That dry run is not in the repository and shows nothing about the app.

This is one journey on one hosted Windows x64 runner. That a key arrived is shown only by what the app then saved; the keyboard focus is read on the source scene by `tests/packaged_keys_source_smoke.py`, as before. It does not cover macOS or Linux ARM64, a pointer, a screen reader, an installer or a signature, and no person has pressed these keys on an installed copy.

### Electron: the first clock wait ran out once on Windows, and now says what it saw

On `ffc393d` (pull request 150, which changes no Electron file) the hosted `windows-x64` job failed at the first wait for the station clock in `scripts/accept-ui.js`: "page.waitForFunction: Timeout 10000ms exceeded", and nothing else. The same files had passed on main, and the job passed on its one re-run.

What that log can say: the failure came 11.6 seconds after the script started, where a passing Windows run prints the clock's line after 2.5. So the app's window opened promptly, and for 10 seconds the page did not show a clock that matched the device with the local lighting. Whether the page had not started, the clock was wrong, or it had stopped, the log cannot say. The cause is not known.

Changed, in the acceptance script only. When either clock wait runs out, the run now looks at the page three times a second apart and prints one `CLOCK_WAIT_SEEN` line: the clock's text, the device's time and hour, the lighting, whether the map is up, the document's state and any page errors. A page that gives no answer in 3 seconds is reported as that. The run then fails with the same error as before. The passing line also carries `firstClockMs`, the time from just before the app was started to the first right clock, so a person reading runs can see how near the 10 second limit a start comes. No time limit changed, and nothing is retried.

Shown. With a fault planted for one commit (`6840e0c`: the wait was made to ask for a lighting that never comes), all five hosted Electron jobs (Linux x64 and ARM64, Windows x64, macOS on Apple Silicon and Intel) failed at that wait and printed the line, for example `{"clock":"02:19:25 AM","device":"02:19:25 AM","hour":2,"lighting":"night","map":"colony","ready":"complete","visible":"visible","focused":true,"page":"index.html"}`, with the clock a second further on at each look. The next commit removed the planted fault. The three ways the line can read (the page answers, gives no answer, or the look fails) were also run against a stand-in page outside the repository.

Not shown: why the Windows run failed. The next time it happens, the line says which of the three it was.

### POOLNET measured while it is drawn, and a room at rest that rests

The earlier resource baseline samples the headless desktop, which draws nothing. `editions/godot/tests/poolnet_load_sample.py` measures the desktop as drawn: a private virtual X server, the real X11 display driver, and the engine capped at 60 frames a second. One process holds seven states in turn, the POOLNET ones opened with the screens' own buttons and the others directly: the mall, the World Directory, the sanctuary at rest, its ventilation sound playing, the writing room at rest, a focus session counting on screen, and the World Directory again with that session still running. Processor time and resident memory are read from `/proc` for two seconds in each. Three processes run, each with a new profile and the resting states in another order; the middle reading is reported with the lowest and highest. A fourth process, with its own profile, makes the forty visits described below.

It found that POOLNET at rest cost nearly as much as the busy mall. The engine draws the whole window every frame, changed or not, so an open, untouched writing room was drawn 60 times a second. While a POOLNET screen is open the application now draws only when something on it changed (`OS.low_processor_usage_mode`, switched on by the panel and off again when it is left). Every other screen draws as before. Percent of one core, the middle readings of the application and of the software drawing threads added up, on one Linux x64 container (Intel Xeon at 2.30 GHz, 4 cores, Mesa llvmpipe, Godot 4.8 debug):

| State | Before | After | Frames a second, before and after |
| --- | --- | --- | --- |
| Mall | 132 | 126 | 60, 60 |
| World Directory | 148 | 142 | 60, 60 |
| Sanctuary at rest | 113 | 7 | 60, 1 |
| Ventilation sound playing | 136 | 8 | 60, 1 |
| Writing room at rest | 119 | 8 | 60, 1 |
| Session counting on screen | 119 | 9 | 60, 2 |
| Directory, session running | 137 | 146 | 60, 60 |

The mall, the directory and the last row were not changed; their differences show that readings move between runs, and a repeat of the same state before the change moved by as much as 24. Most of the cost is software drawing, which a computer with a graphics card does not have, so the size of the saving there is unknown. The application's own share, without the drawing threads, fell from between 21 and 25 percent to between 5 and 6. After the change, playing the sound costs less than the readings can tell apart. Memory is the same in every state, 334 to 337 MiB resident, of which about 180 belongs to the process alone.

The hosted Linux runner, measured on commit `ab623d6`, shows the same: the mall 124 percent and the directory 146, every POOLNET state between 5 and 8, and between 332 and 337 MiB resident.

The numbers are printed and never judged, because they belong to the machine. What fails the check does not depend on how fast it is: a POOLNET state that draws more than six frames a second at rest; a letter typed in the writing room after which nothing is drawn (how soon is not measured); the mall or the directory skipping a turn of the engine's main loop without drawing; more objects or nodes held after forty visits, each playing and stopping the sound and opening the writing room, than after ten; an orphaned node; the engine's memory growing by a sound buffer or more over those thirty visits (it grew by about 1 KB); or a profile written by anything but starting the session. It is stopped after 90 seconds if the engine hangs. It failed as expected on seven deliberately broken copies: the change taken out, the change left on after leaving, a driver that never answers, sound buffers kept, players left without a parent, a clock that redraws twenty times a second, and typing that never arrives.

The review of this slice also found why the contrast check once failed here with "X11 Display is not available". The X server writes its display number and the line end separately and dies if the pipe closes between the two; the check read once and closed it. The contrast and clipboard checks now read to the line end. Under load 83 of 113 servers died before, and none of 112 when read that way.

The contrast check waits for a drawn frame with the scene's clock held still. In POOLNET no such frame comes any more, so its stage now asks for one. It still measures 2,004 texts on 64 screens, the lowest at 5.02 to 1.

Limits. Source scene, debug engine, Linux X11 with software drawing, two seconds at a time. The cap of 60 frames a second belongs to the measurement; the application sets none. Started without it here, a room at rest still draws about one frame a second, but the engine's loop turns about 145 times a second and the application's own share was 7 to 11 percent, not 5 to 6; the mall also costs more. No graphics card, battery, Raspberry Pi, packaged app, Windows or macOS is measured, and nobody has heard the sound: it is mixed into the engine's dummy output. The rest of the application still draws every frame, also when nothing changes.

### The packaged Linux ARM64 app driven with real X11 keys

The Linux real-key step of the `packaged-smoke` job ran only for the x64 package. It now runs for both Linux packages: the same script (`tests/packaged_keys_linux.py`), the same list (`tests/fixtures/packaged-keys.json`), against the archive each job extracted, on a virtual screen with software drawing. Only `.github/workflows/godot.yml` changed; it picks the launcher and the library folder by package.

The first hosted ARM64 run passed (`9d4351a`, runner `ubuntu-24.04-arm`): `GODOT_PACKAGED_KEYS_OK {"keys": 44, "saves": 3, "starts": 2, "lighting": "Night", "strong_focus": true}`, in 32 seconds. As on x64, the run listens on the app's window and fails a step unless every press arrives with exactly the modifiers the list names; no profile is written before the first choice, each choice is on disk after its own Enter, the app exits with status 0 and releases its writer lease when its window is asked to close, and the second start leaves the profile as it was until a key changes it.

One difference from x64: the ARM64 run keeps no screen pictures. That runner has an older system release, which packages ImageMagick under other names, and the pictures are only for a person reading the run. A failure there still prints the keys delivered in each step.

Real keys now reach the packaged app on Linux x64, Linux ARM64 and Windows x64, each on one hosted runner. macOS is not covered and has not been looked into. No pointer, screen reader, installer or signature is exercised, and no person has pressed these keys on an installed copy.

### AFTERHOURS measured operations report

The operations floor now opens **Measured operations report**: one page with each department's linked work by state, its handoffs sent, received and waiting, with those whose source has since changed counted apart, and the tokens providers reported for its completed model tasks; the completed model tasks not linked to a department; and all provider requests the profile still keeps, chats and failures included. The last part of the page is the exact text a saved file would hold. **Save this report locally as JSON** writes it to a new folder beside the profile; an earlier report is never overwritten. The report holds counts, provider ids and UTC dates, and no task title, name, prompt, note, answer or model. Expenses read "unavailable", not zero: the app sees token counts, not prices or bills.

The task figures and the request figures are shown side by side and not subtracted. The request ledger keeps seven UTC dates and counts chats and failed requests; tasks carry no date and stay on the board. The page and the file say so. A window that cannot write says that its figures are as old as itself.

`tests/afterhours_report_smoke.py` checks the figures against what was really sent. A fixture on the fixed Ollama address answers seven requests, each approved on the desktop's own screens: six Workbench model tasks and one crew chat. It gives each its own token counts, leaves them out once, fails once with HTTP 500, and once sends counts with an answer the app cannot use. The driver adds up its own record: 7 attempts, 2 without a token report, 1,860 input and 282 output tokens. After a restart the tasks are linked to three departments, one is left out, and June's finished model task is handed from Research to Engineering and acknowledged after another restart. Every line on screen, in order, and the whole file must equal what the driver works out from its own record. The fixture listens to the end of the run, and the requests it received must be those seven and no more. Reopened, it is the same text and is saved to a second folder. Opening and saving leave the profile byte for byte as it was. A report whose records changed while it was open is refused, and so is one from a profile that did not load, or from a usage record, task board or department ledger this build cannot read whole. For the usage record that includes one date, provider or count it would have to leave out or read as zero. It failed as expected on sixteen deliberately broken copies, among them input and output exchanged, a title in the report, a task counted twice, a missing count shown as none missing, a failed task counted as completed, a department heading or handoff figure wrong on screen only, and a request sent a second time without approval.

The contrast check now also measures this page: 2,055 texts on 65 screens, the lowest still 5.02 to 1. It found that read-only text boxes, which ten other places in the application use, drew their text at 4.28 to 1 in the engine's default colour. The project theme makes that colour less transparent, and the preview now passes.

ABYSSAL and this report save through one function, `src/local_report.gd`, taken from ABYSSAL. ABYSSAL's message when a write fails now says "report" instead of "citation report".

Limits. The provider is a fixture: no model ran, and nothing shows that a real provider's counts are right. Source scene on Linux x64, built-in crew, one provider. No packaged app, screen reader or billing service is involved.

### Electron: the runtime download is tried up to three times

Seen once. On commit `4f1f134` the hosted job `acceptance (macos-15-intel, x64)` stopped at `node node_modules/electron/install.js` with `TypeError: fetch failed`: the download of the pinned Electron runtime, before any acceptance step had started. That commit changed a document only, and the same step passed when the job was run again. Each of the three Electron workflows made that download once.

Changed. `scripts/install-electron.js` runs the same installer and, when it fails, runs it again after 10 seconds and once more after 20. It prints one `ELECTRON_INSTALL_FAILED` line for each failed try, with the try and the installer's status. A download that fails three times still fails the step, with the installer's own status. `linux.yml`, `macos.yml` and `windows.yml` call the script in place of the installer. Nothing else in the workflows changed: no check, no time limit, and no step is skipped or allowed to fail.

Shown. `test/install-electron.test.js` (seven tests) stands in for the installer: one try when it works; three tries with waits of 10 and 20 seconds when it fails twice; the last status and no wait after the third failure; an installer that could not start counted as a failure; and the script started as a program against a stand-in installer in a copy of the file layout, leaving with 0 or with the installer's status. `test/ci-workflows.test.js` fails if a workflow calls the installer directly again. The tests failed as expected on nine deliberately broken copies of the script (one try only, a wait after the last try, 0 after three failures, no status counted as success, the same wait each time, nothing printed, the status not passed on, another file run in place of the installer, and never run as a program) and on a workflow put back to the direct call.

Not shown: a real failed download followed by one that works on a hosted runner. A network failure cannot be made to order there, so the hosted runs of this change show only the usual case, where the first try works.

### A ride still under way when the packaged app is started

The packaged-start rehearsal already seeds an overdue ride and shows that the next start settles it once. It now also seeds a ride that has just begun: June boarded for ETERNAL TRANSIT this second, as if the app had been closed right after. The packaged app is started as shipped and left open. The rehearsal fails unless the profile stays as saved until the ride is due (a write more than a second early fails it), one arrival for June is then saved with the app still open, the other travelers, the journal note, the paused queued task and the fields of a newer build are as they were, nothing more is written in the two seconds after, and a later report and start leave the file byte for byte as it was. The profile is watched by its size and time stamp and opened only after it has changed, so the rehearsal's own reading cannot get in the way of the app's save.

A ride lasts 12 seconds, so the app has to be up at least 3 seconds before the ride is due for this to show anything; the rehearsal checks that from the app's writer lease, and where a start was slower it tries again with a new ride, three times at most, and fails if none was in time. The app has no way to be asked to close without a screen, so it is stopped the hard way and its lease cleared by hand, as the killed start in the same rehearsal already does.

Before any export saw it, the new part was run against a stand-in for the app outside the repository: it passed on a correct one and stopped with its own message on thirteen planted faults (an early arrival, no arrival, the wrong traveler, the ride left in place, an old time on the arrival, two arrivals logged, another field changed, the queued task run, the app closing by itself before or at the arrival, a second write, a start too slow three times, and no lease).

Limits. No person boards, cancels or closes the app here, and no screen is drawn; the ride is a saved one. The device clock is not changed. Hosted runners only, not an installed copy.

Hosted result for the ride (pull request 158, commit `d2024a7`, all 12 checks passed): each of the five packaged apps was up on its first start and kept the ride until due. Seconds the app was up before the ride was due, and seconds after due that the arrival was on disk: Linux x64 11.0 and 0.8, Linux ARM64 10.7 and 1.1, Windows x64 10.5 and 0.4, macOS on Apple Silicon 11.0 and 0.9, macOS on Intel 10.6 and 0.4. The rehearsal looks five times a second.

### SOMNIA made-up outpost life

The Field Station now opens **Made-up outpost life**: a story about the outpost the planner shows. Each of its six rooms has one daily routine that uses or makes one of three supplies, moon tea, lamp oil and fog thread. The person gathers one supply and lets one day pass; the rooms act in an order set by the seed and the day, and a room whose supply has run out has a quiet day and loses nothing. No day passes on its own and looking saves nothing.

It is kept apart from project work in three ways. `src/somnia_life.gd` asks the planner only for the rooms, reads and writes one profile section of its own, `somnia_life`, and uses no task board, permission or model. That is what the code does, not a barrier: like the other stores, it is given the whole profile. It names no crew member, so nothing on the page can be read as somebody's activity. The page says that it is made up and counts toward no project. A routine belongs to the outpost it was started for: after the outpost is replaced, the page names the old one and starts a new routine only when asked.

`tests/somnia_life_smoke.py` checks this beside real project work: a finished offline sample linked to a department, a second one queued behind it, and two planned rooms. Each step is a separate desktop process. The driver works out every day itself and compares the whole page, buttons included, and the saved record. Each day changes the section `somnia_life` of the profile, adds no other file, and the task board, the collaboration board and the AFTERHOURS report say the same as before. One step reaches the page and a day button by Tab and Enter and another by a click, as events sent to the window, and watches the page for a second after each: no further day passes, no task appears, and the new day, the supplies and the button just used are in view. Then the queued sample is run, and the made-up day stays as it was. A listener on the Ollama address hears nothing during the run. Thirteen records this build cannot read whole are refused and left byte for byte as saved, even when a day is asked for directly; a profile that did not load shows its error instead of a first day, and a window that cannot write says so and offers no day. The two outposts used have all eight kinds of room between them. The rehearsal failed as expected on 26 deliberately broken copies, among them a day that queues a task, clears a room plan, names a crew member or opens a connection to the model address, and a real task that moves the made-up day.

The contrast check now also measures this page: 2,088 texts on 66 screens, the lowest still 5.02 to 1.

Limits. Source scene on Linux x64. The page is in the isometric Godot edition only and changes nothing drawn in the world window. The listener covers one address, not all network use. No packaged app, screen reader or real model is involved.

### POOLNET's saved state in the packaged app while a ride arrives

The profile seeded for the ride above now also holds what POOLNET saves: a 25 minute focus session that ended more than an hour ago and was never closed, one session finished before it, a quiet-room draft with its minutes and history switch, and a ventilation volume. Only the person ends a focus session, and no timer runs unless POOLNET is on screen. So after the packaged app has been open for about fourteen seconds and has saved June's arrival, the rehearsal fails unless all four records read back as they were saved: the old session still the active one, not finished by the app, and the history, draft and volume unchanged. Before the ride is due the file must still be byte for byte as seeded, so the app has not touched them at its start either.

Tried first against a stand-in for the app outside the repository: it passed on a correct one and stopped on four planted faults (the old session finished by the app, the draft lost, the volume reset, the history dropped). This adds no time to the run and changes no application code. It is the saved state only: nobody opens POOLNET in the packaged app here, no sound plays, and the measurement of POOLNET while drawn is still from source.

### Saved AFTERHOURS and SOMNIA work in the packaged Linux app

`tests/packaged_work_linux.py` carries saved work through the packaged app, started as shipped in a window on a disposable X11 server, with a data folder made for the run. xdotool sends 209 key presses, named in `tests/fixtures/packaged-work.json`. In the first run an offline sample is queued under a typed title, approved and run, linked to Research, handed to Engineering, and two made-up days pass at the SOMNIA outpost. The window is asked to close and the app ends by itself. A second run acknowledges the handoff, saves the operations report and lets a third day pass, all from what the first run saved. A third run is opened and closed with no key. The hosted job runs it on Linux x64 and ARM64.

After each of the 58 steps the whole profile must be what `tests/packaged_work_expect.py` works out: eight steps save, each its own part and nothing else, and the others leave the file byte for byte. The approval, the handoff's revision and the outpost's days are computed again there; times must fall within the step. The report must be one file with exactly the expected text, and no other file may appear beside the profile. Starting and closing the app leave the profile as it was.

The keyboard focus and the screen cannot be read from outside the packaged app. `tests/packaged_work_source_smoke.py` runs the same keys on the source scene and checks the focus, the screen's title and the status line after each step; with `--count` it prints the key counts a changed screen needs.

It found a fault. Opening a department with no task left to link made a picker that was never put on the screen and never freed, one more each time, and the packaged app reported leaked objects when it closed. The picker is now made only when there is something to pick.

Before any hosted run, the package was exported here twelve times from a deliberately broken copy, and the packaged rehearsal failed on all twelve: a profile written at the start, on looking or on closing; a saved outpost dropped on loading, or a day counted from the start again; a link that also pauses the task board; a wrong time or revision on the handoff; two reports, or a changed one; one more button in the way; and the picker put back. The source check failed on ten of them: it has no window to close, and does not look at what the engine reports on the way out.

Limits. Hosted runners and a virtual display, not a person or a desktop session. The packaged app's screen is not read; pictures are kept for a person to look at. One offline sample and built-in crew: no model, custom crew, withdrawal, follow-up or room plan. Nothing here covers the packaged Windows and macOS apps, a screen reader, an installer or a signature.

### CROSSROADS: bring a branch's entry home

A branch could be started but nothing could come back from it. A branch now remembers the universe it came from, and its screen opens **Compare with the original…**. Each entry's current approved canon is shown as the same in both, changed here, changed only in the original, changed in both, new here, or only in the original. Choosing one the branch has changed or added opens a review: what the original says now, what it would say, and who would know it. Nothing is saved until that exact change is approved. It then becomes the original's next canon revision, and the branch keeps its own copy.

Nothing is merged. When both universes changed an entry since they last said the same, the review says so and the branch's version takes the original's place; the original's own is kept as an older revision, of which the notebook holds the last three in all. The audience is matched by the characters' names, and one the original lacks joins its cast, named in the review. Drafts on either side are neither compared nor copied. A draft waiting in the original keeps its words, and its number moves up only when canon has taken it. A branch of a branch goes home one step, to the universe it was made from. If anything the review showed has changed since, on either side, the approval is refused and the entry has to be reviewed again; a later draft or another entry does not matter to it.

`tests/crossroads_desktop_smoke.py` takes the route through the desktop in eight more processes and compares the whole notebook after each: a shared entry, an entry the original never had, one the original alone has changed, one both have, and a review refused because it no longer held or could not be saved. `tests/crossroads_smoke.gd` checks the store: stale reviews, a failed save, replay, a full cast, a full original, the revision limit, and two sides that came to the same words on their own. A branch origin this build cannot read whole leaves the notebook closed and as saved, in ten ways tried. At least one of the two failed on each of 33 deliberately broken copies.

Limits. A branch made before this change has no recorded original, and none is guessed. An older build opens such a notebook, but forgets where its branches came from when it next saves it. Source scene on Linux x64; the two new screens are not yet in the contrast check, which covers a new profile, and no screen reader or packaged app is involved.

### DEAD SIGNAL: several files, and where each thing is

A DEAD SIGNAL report said how many headings, TODOs, FIXMEs, long lines and assignment-like lines a text had, but not where. It now keeps their line numbers too, at most 40 of each kind for one text, and the terminal lists them.

A text that has been shown for approval can be counted alone as before, or added to a review set. A set holds up to eight texts, each with its own label. Each one can be looked at again or left out, and one approval counts them all: the report has a part for every file, and totals that are the sums of the parts. The gathered text is held in memory only. It is gone once it is counted, discarded, or the app is closed, and a set that was not approved saves nothing.

The report can be traced. **Check a file against this report** reads one chosen file, after its own confirmation, and says whether it is the text that was reviewed, by its SHA-256. **Save this report locally as JSON** writes exactly the displayed report to a new folder beside the profile. Neither changes the profile. As before, a report holds labels, hashes, counts, line numbers and a time, never a file's text or its path on the device.

`tests/dead_signal_desktop_smoke.py` takes the route in separate desktop processes and counts every text itself, line numbers included: Windows line ends, two TODOs on one line, lines of exactly 100 and 101 characters, and more than 40 of a kind. A report from before line numbers still shows its counts. Fourteen reports this build cannot read whole are not shown in part. The rehearsal failed as expected on 22 deliberately broken copies.

Limits. These are counts and places, not findings: nothing here looks for vulnerabilities or verifies a secret. No folder is read and no file is opened that the person did not choose. The native file chooser cannot be driven headless, so the paths are handed to the screens it leads to. An older build shows only the totals of a new report. Source scene on Linux x64, one latest report at a time; the new screens are not yet in the contrast check, and no packaged app or screen reader is involved.

### Text contrast on the screens that show saved work

The contrast check measured a profile with nothing in it, and the ledger still named contrast on screens that hold saved work. `tests/contrast_x11_smoke.py` now makes a second pass on a profile that has work in it, on the same private X server, with the same arithmetic and the same thresholds.

`tests/contrast_x11_fill.gd` puts the work there. It runs the real desktop scene on its own disposable profile, types into each screen's own fields and presses its own buttons, and stops unless the screen answers each save with its usual line. It sends June off on a train, saves an Archive note, hires a sub-agent and creates a traveler, queues three Command Mode tasks (two run, the third waits on the first), runs the offline sample check for a receipt, changes one request limit, moves June to Creative with a brief, a linked task and a handoff to Research, saves a carriage desk note pinned to a task, adds a memory reference, saves a SOMNIA observation, a seeded outpost, two room assignments and one made-up day at that outpost, saves an itinerary, makes two DEAD SIGNAL reports, a CROSSROADS universe with a character, four canon entries and one draft, a branch of that universe in which two entries are rewritten and one is added that a second character knows, and then in the original one of those two entries rewritten as well with a further rewrite left as a draft, an entry the branch left alone rewritten and a fifth entry added, an ABYSSAL citation, a POOLNET draft and an ended focus session, changes a colony job, furnishes a wing nook and installs a community room bundle. It refuses a profile that already holds work.

The stage, run with `--saved`, first waits for June's train to arrive and then measures 70 screens of that profile, each reached from the World Directory or a district by the buttons a person would press: the Archive with the note listed and opened, the World Directory with the journey and the planned route, the journey log, the carriage desk, the SOMNIA observation, outpost planner, crew collaboration and the made-up outpost life after one saved day, the AFTERHOURS floor, two departments, crew assignment, HR and the measured operations report, the DEAD SIGNAL terminal and its report preview, the CROSSROADS depot, universe, canon entry, draft, character knowledge and canon export, then the revisions shared earlier, naming and reviewing a branch, the branch and its rewritten entry, the comparison with the original and the three reviews that bring an entry home, the ABYSSAL archive and citation report, the POOLNET sanctuary and writing room, Command Mode with its three tasks, each task, the activity log, the new task form and the usage limits, Crew Quarters, Crew Memory down to the saved reference, the crew identities, the community catalog with its room, tile layout and bundle export, the latest receipt, the colony simulation, the furnished nook, all twelve districts, and the painted SOMNIA scene with the saved outpost. The driver requires exactly these screens in this order. On each of the 57 tool screens it requires a text the fill saved, or on the three that show none (planning a destination, the new task form and naming a branch) the heading that tells the screen apart, and on the branch review the name the stage typed there, so a screen that opened empty fails the check. On the painted scene it requires the sign and six room names. The twelve district pages only have to be there.

It found one shortfall. Read-only text areas, which is how the app shows a report, canon, citation or bundle before copying it, used the engine's default colour for read-only text: the normal text colour at half strength, 4.28 to 1 on the dark field where 4.5 is needed. It was on four screens. One line in `project_theme.tres` sets that colour to 75 percent strength for text areas: 8.29 to 1, still dimmer than text that can be edited. No threshold changed. The measured operations report, which landed on main while this was open, met the same shortfall on its own page and carries the same line with the same value, so the two changes agree. Its page joined this pass as its 60th screen, required to show the saved task under Creative and the handoff waiting at Research.

Two changes to the stage were needed to measure these screens at all, and neither loosens a check. A wrapped read-only text long enough to gain a scroll bar wraps once more on the first change of theme after it opens, so the third frame did not equal the first; the stage now measures once more from the settled picture, records that it did, and the driver allows it on the bundle export screen only. And the box of pixels that belong to a text was cut down to whole pixels on both corners, which left the last pixel column of a title exactly as wide as its label outside the box; the box is now rounded outward. The first pass still measures the same 2,004 texts on the same 64 screens.

Results here, on Godot 4.8 with software rendering: 2,088 texts on 66 screens and 2,288 texts on the 70 saved-work screens pass, the lowest at 5.02 to 1 (the outpost's room names). Three more texts are on disabled buttons, which WCAG exempts; they are measured and counted, not judged, and the lowest is 4.28 to 1. The whole check took about 105 seconds. With the theme line set aside, before the report page joined, it failed with the four read-only texts at 4.28 to 1. The DEAD SIGNAL, CROSSROADS, ABYSSAL, clipboard and community catalog desktop checks pass with the new colour.

Limits. Everything in the limits of the first pass still holds: source scene, Linux X11, software rendering, one window size, default reading size, no pointer-over or held-down states, no non-text contrast. The saved work is one small set made for this check, so long lists, long names, many crew, failed or blocked tasks and other saved states are not covered, and a screen can still exist that neither pass opens. Text that the app cuts short is measured as drawn; whether it should be cut is not judged. Disabled controls are not judged. No screen reader was used and no person has looked at these screens for this check.

### The packaged macOS app driven with real keys

The real-key journey ran on the Linux x64, Linux ARM64 and Windows x64 packages, and macOS was named as not covered. `tests/packaged_keys_macos.py` now presses the same list (`tests/fixtures/packaged-keys.json`) on the packaged macOS app, in the `packaged-smoke` job, on both Mac runners.

The app is started as shipped, from inside its `.app` folder, in a window, with a home folder made for the run; nothing names a script. Each key in the list is one macOS key code pressed by System Events through `osascript`. The same script that presses a key first checks that the app is the frontmost process, so a key is never pressed into another app. Before every press Shift, Control, Option and Command must all be up, and after a step's presses the app must still be in front. What the run requires is what the other three require: no profile on disk before the first choice, each choice on disk after its own Enter, exit status 0 and the writer lease released when the app is asked to quit, and a second start that leaves the profile byte for byte until a key changes it. The app is asked to quit with Command+Q, the key a person presses.

Hosted results on `82219c3` (run 50973319327). Apple silicon, runner `macos-15`: `GODOT_PACKAGED_KEYS_MACOS_OK {"keys": 44, "saves": 3, "starts": 2, "processor": "arm64", "lighting": "Night", "strong_focus": true}`. Intel, runner `macos-15-intel`: the same line with `"processor": "x86_64"`. The Intel job had already passed on two earlier heads (`2dc78f3`, `9000c3f`). The Apple silicon job on the first of those waited for a runner and ended without one, so this is its first result. The run asks macOS for nothing and changes no setting: System Events may press keys only where the Mac's owner allows it, and the hosted runners already do.

Nothing ran on macOS before the first hosted job. `tests/test_packaged_keys_macos.py` (12 tests, in the `export` job) covers the parts that need no Mac: the key codes, the lines that guard a press, and the refusal to start anywhere but a macOS desktop named disposable with `LIMINAL_DISPOSABLE_DESKTOP=1`. The keys are real, so the script must never run on a desktop someone is using.

Two differences from Linux. Nothing listens on the app's window, so that a key arrived is shown only by what the app then saved; the Linux run counts every press as delivered. And the pictures kept for a person reading the run (in `packaged-keys-shots-macos-arm64` and `packaged-keys-shots-macos-x86_64`) are of the whole screen. The test does not look at them.

Limits. One hosted runner per processor, on one macOS release, with nobody at the keyboard. The app is the one the job extracted from the archive, with its ad hoc seal: no installer, no notarization and no Gatekeeper prompt is exercised. The keyboard focus cannot be read from outside the app; `tests/packaged_keys_source_smoke.py` checks the same list on the source scene, where it can. The wait before the first key is a fixed pause. No pointer and no screen reader is used.

Real keys now reach the packaged app on all five packages: Linux x64, Linux ARM64, Windows x64, macOS on Apple silicon and macOS on Intel, each on one hosted runner. No person has pressed these keys on an installed copy, and a real Raspberry Pi is still untried.

### Tab leaves a text box

Planning a keyboard route to the Copy button of a reviewed export showed that there was none. Every multi-line text box kept Tab and Shift+Tab for itself. In a box that can be edited, Tab typed a tab. In a read-only one, which is how the app shows a canon export or a citation report before it is copied, Tab did nothing, and neither did Escape. So someone using only the keyboard could read the reviewed text and not reach Copy below it, and could enter the claim box on the ABYSSAL archive screen and not leave it. The clipboard check on main clicks Copy with the pointer, so it never met this.

The change is two lines in `src/station.gd`: every text box that joins the scene has the engine's own switch for this turned off (`tab_input_mode`), so Tab and Shift+Tab move the focus there as they do on any other control. One box is left as it was. A POOLNET draft is writing, and keeps a typed tab; its screen already says "Escape moves to Save", and Escape does. The cost is that a tab can no longer be typed into the other boxes. Single-line fields were never affected.

`tests/packaged_clipboard_source_smoke.py` pins it, in the `export` job. `tests/fixtures/packaged-clipboard.json` lists three keyboard routes on one saved profile (`tests/fixtures/packaged-clipboard-profile.json`, the file the app wrote after the clipboard rehearsal's seed stage built it through the real screens). The CROSSROADS route is 43 presses and the ABYSSAL route 38, of F6, Tab and Enter alone, each ending on its Copy button one Tab after the read-only box that shows the export; the ABYSSAL route also passes into and out of the claim box. The POOLNET route types a tab into the draft and leaves with Escape. Each route runs in its own engine process on its own copy of the profile. After every step the focus and the screen must be where the list says, the reviewed text the focus passes through must equal the export rebuilt from the profile by `tests/packaged_clipboard_expect.py`, which does not use the app's export code, and the profile must be byte for byte what it was.

With the two lines set aside the check fails at the CROSSROADS step "out of the text to Copy", the focus still in the text box; restored, it passes. On the hosted `export` job for `82219c3` (run 50973319327) it printed `GODOT_PACKAGED_CLIPBOARD_SOURCE_OK`, and the contrast check and the packaged key list's source check passed beside it. Here, with the change, the pointer clipboard check and the mall, colony, wings, concourse, transit, AFTERHOURS, SOMNIA, DEAD SIGNAL, CROSSROADS, ABYSSAL, POOLNET and community catalog desktop checks pass.

Limits. Source scene, headless, one window size. The headless desktop has no clipboard, so Copy is reached and not pressed. The rule covers every text box in the scene, but only the boxes on these three routes are walked. No screen reader was used and no person has tried these routes.

### DEAD SIGNAL defensive checks by line number

A source review, of a pasted snapshot or of one selected file, now also runs four fixed text checks, one line at a time:

- a secret-like name (password, passwd, secret, token, api key, private key) given a quoted value of four or more characters;
- a call that runs a command or evaluates text as code (`eval(`, `exec(`, `system(`, `os.system(`, `subprocess.`, `child_process`, `new Function(`, `shell=True`, the engine's `OS.execute(` and their relatives);
- an address that starts with `http://` and is not this computer or the W3C namespace host;
- a setting that turns off certificate checking (`verify=False`, `rejectUnauthorized: false`, `InsecureSkipVerify`, `CERT_NONE`, `--insecure` and their relatives).

The set has a name, `dead-signal-defensive-v1`, and the report carries it. For each check the report keeps a count and the numbers of the first 64 matching lines, in order. It keeps no matched text, so a secret the first check finds is not copied into the profile or the report. The terminal shows one row per check with at most twelve line numbers and says how many more there are, under a sentence that says what the numbers are: a place for a person to read, not a confirmed problem, and no match is not proof that the source is safe. The approval screen names the line numbers among what is saved. Archive note reviews are unchanged and carry no checks.

The report preview can be saved with **Save this report locally as JSON**, the button the several-file review above brought. It writes the previewed text and nothing else to `source-review.json` in a new folder beside the profile, through the writer the ABYSSAL and AFTERHOURS reports use, and refuses if the stored report is no longer the one previewed. This change first carried a button of its own for the same thing; joined with the several-file review, one button is kept.

A saved report is read back strictly. If its check results are not ones this version could have written, the terminal shows no report at all rather than part of one.

`tests/dead_signal_desktop_smoke.py`, already in the `export` job, grew four passes:

1. A pasted snapshot of 70 matching lines reports a count of 70 and lines 1 to 64, and the terminal says "and 58 more (the report lists the first 64)".
2. One selected 14-line file holds each kind of line beside lines that only look alike: a secret name given a function call, addresses on localhost, the W3C namespace host and `https://`, and a method called `exec` on a pattern object. The report names lines 2 and 4, lines 9, 11 and 13, line 5 and line 8, and nothing for the look-alikes. The file saved from the preview is byte for byte the previewed text, the only file in the only new folder, equal to the profile's report, and the marker placed in the file is in neither. The reviewed files keep their bytes and modification times.
3. After a restart the same rows are shown and the report can still be previewed.
4. The saved report is rewritten on disk in twelve ways this version could not have written: a line past the end of the file, lines out of order, a repeated line, a count that disagrees with its lines, reviewed text in an extra field, text where a line number belongs, a line number that is not whole, an unknown check, a missing check, another check set, checks without the name of their set, and checks on a report with no source. Each time a fresh start shows no report, no line numbers and no preview button, and writes nothing. The original bytes then show the report again.

The earlier passes now also expect the check results: line 2 for the pasted snapshot, which holds a quoted token, and none for the clean file.

Set aside one at a time in a scratch copy, six safeguards each make the rehearsal fail, and restored it passes: allowing an extra field in a check, dropping the end-of-file bound, counting localhost as plain http, saving a file that differs from the preview, raising the 64-line cap, and counting a method call as running a command. Here, on Godot 4.8 headless, the rehearsal passes in about 35 seconds. The built-in check, which reviews a marked source and compares what a reload returns, passes. The contrast check passes with the terminal's new rows and the preview measured. Its figures now, with the several-file review and the CROSSROADS branch screens in it, are in the last section of this document.

Limits. These are four fixed text patterns, not a scanner. They do not parse any language or follow a value from one line to another, and they miss a secret named differently, a command run another way and anything split across lines. A match can be harmless, such as a test fixture. One text at a time, a pasted snapshot of at most 32 KiB or one file of at most 8 KiB, not a folder or a repository. Headless source scene on Linux; the native file chooser is not driven, so the path is handed to the read confirmation screen; no packaged app; no person has tried it. A source report saved by an earlier version, without checks, is still shown, without the rows. Not rehearsed: the save button on a read-only or unreadable profile, where from reading the code the shared writer refuses.

### Copy from the packaged apps, read back from the system clipboard

`tests/packaged_clipboard.py` reaches the two Copy buttons of the packaged app with real keys, CROSSROADS' reviewed canon export and ABYSSAL's reviewed report, and reads what another program would paste. It runs in the `packaged-smoke` job for all five packages.

A packaged app takes no script, so nothing can build saved work inside it. The run starts the app once with nothing saved to learn where it keeps its data, closes it, and places `tests/fixtures/packaged-clipboard-profile.json` there as the saved profile: one universe with one approved entry, and one citation of a saved note. `tests/packaged_clipboard_source_smoke.py`, in the `export` job, builds the same work through the real screens of the source scene and requires the app to have saved that file byte for byte, so the fixture cannot drift from what the app writes.

Then, once per world and each time from a fresh start, the keys named in `tests/fixtures/packaged-clipboard.json` are sent: F6, Tab and Enter alone, through the text box that shows the export, to the Copy button, and Enter on it. The clipboard must hold no text before the first key and after every step short of the last. After the last it must hold that world's export: the text is parsed and compared with the export rebuilt from the profile file by `tests/packaged_clipboard_expect.py`, which shares no code with the app, and its letters outside ASCII must have arrived as themselves. The profile must stay byte for byte what was placed, and the app must close by itself and release its lease.

The clipboard is read natively: on Linux by a second X client that asks the owner of the CLIPBOARD selection for UTF-8 text, on Windows as `CF_UNICODETEXT` through user32, on macOS with `pbpaste`.

Hosted run 50987291753, on the head before this section was written, passed on all five:

| Package | Keys | Starts | CROSSROADS | ABYSSAL | Still there after the app closed |
| --- | --- | --- | --- | --- | --- |
| Linux x64 | 81 | 3 | 382 characters | 763 characters | no |
| Linux ARM64 | 81 | 3 | 382 | 763 | no |
| Windows x64 | 81 | 3 | 406 | 783 | yes |
| macOS, Apple silicon | 81 | 3 | 382 | 763 | yes |
| macOS, Intel | 81 | 3 | 382 | 763 | yes |

Windows hands the text over with its own line endings, which is the difference in length; the parsed export is the same. On a bare X server the clipboard lives in the app that owns it and goes when the app does, so the run reports that and requires it neither way.

Twelve unit tests of the comparison and the three clipboard readers run in the `export` job. Before any hosted run, the Windows and macOS paths were tried here with an X11 clipboard standing in, and the whole rehearsal failed on a packaged build made without the Tab change above, because the keyboard could not leave the text box.

One hosted attempt on an earlier head failed on the Intel Mac before this rehearsal began: the keys step ahead of it was refused permission to send keys ("osascript is not allowed assistive access"). The same step had passed there twice before with the same files, it passed on the next push, and nothing was re-run by hand. It is recorded here because a hosted Mac can do that.

Limits. The saved profile is placed on disk, not typed. The keyboard focus and the screen cannot be read from outside a packaged app, so only the end is checked, by what the clipboard holds; the step by step check is the source scene's. On Linux the presses delivered to the app's window are counted; on Windows and macOS a press is only known to have been sent while the app was in front. Hosted runners only: no person, no Wayland, no screen reader, no paste into another application. The fixture must follow the profile's format: when a section is added to the profile, the source check fails until the fixture has it.

### ABYSSAL on a published document

Every document the ABYSSAL rehearsal had read was written for it, or was an excerpt chosen for it. `tests/abyssal_desktop_smoke.py` now also takes a whole published file that nobody on this project wrote: NOAA's readme for the GHCN-Daily by-year files, 1,106 bytes, retrieved on 2026-12-22 and kept byte for byte in `tests/fixtures/published/` with its source, date and SHA-256 beside it. It is a work of the United States government. The test stops if the file's hash is not the one recorded.

Nothing asked of the archive is typed into the test as an expected line. From the file's bytes the test works out which lines a search must list and how each is cut, which line holds the quoted sentence, a line that supports an inference, the blank line and the line after the last. It writes them as a plan, and a fresh profile then imports the file through the read confirmation, runs the two searches, is refused six times and saves three citations: an exact quote, an inference from a line and an open question. The refusals are a quote placed on the wrong line, a sentence that runs across a line break offered as a quote of either line, an inference with no supporting line, and a citation of the blank line and of a line past the end. A second process, after a restart, previews the report and saves it twice, each time to its own folder; each saved file is the previewed text, the profile is unchanged by saving, and the published file keeps its bytes.

Two changes each make it fail, and restored it passes: letting a quote match across a line break fails at the citing step, and one changed byte in the fixture fails the hash check before anything is opened. It passed in the `export` job of hosted run 50987291753.

Limits. One small document: the selected-file reader refuses anything over 8 KiB, so a long paper or a scanned one is not covered. A dated copy; the published file can change and nothing fetches it. The claims are still chosen by this test's author, only their line numbers and text come from the file. Headless source scene on Linux; the native file chooser is not driven; no packaged app; no person has tried it.

### DEAD SIGNAL: the four checks beside the several-file review

The four defensive checks and the several-file review were built in two places at the same time, and both changed the same screens, the same report and the same rehearsal. They are now one:

- A review of one pasted snapshot or one selected file runs the four checks, as before, and its report also keeps the line numbers of what was counted. Such a report has twelve fields.
- A review of several files counts each file and keeps its line numbers. It runs no checks. A stored set whose files carry check results is one this build could not have written, so the terminal shows no report at all.
- The approval screen has one sentence for both: "Approving saves only the source label, snapshot hash, UTC time, counts and their line numbers, and the line numbers that four fixed text patterns match. No source text is saved."
- One button saves a report, **Save this report locally as JSON**. The second button and its copy of the save code are gone.

`tests/dead_signal_desktop_smoke.py` runs both rehearsals in one pass: the 70-line snapshot, the file with each kind of line, the restart and the twelve rewritten reports, then the gathered set, its restart, the file checked against it and fifteen sets that are not shown, the fifteenth being a set with check results inside it. The screen prints the SHA-256 of the report it showed before it saves, and the test holds the saved file's bytes against it.

Three changes each make it fail, and restored it passes: saving the preview with one more character fails on that hash, letting check results stand inside a set shows the fifteenth set, and allowing an extra field in a check shows the rewritten report that carries reviewed text. Here, on Godot 4.8 headless, the built-in check and the rehearsal pass, with the 71 unit tests, the 372 baseline tests (one skipped by design) and the copy rehearsal on the source scene.

Limits. Four fixed text patterns on one text at a time; several files are counted, not checked. Headless source scene on Linux; the native file chooser is not driven; no packaged app; no person has tried it.

### Text contrast on the CROSSROADS branch, compare and return screens

The saved-work contrast pass stopped at a universe's canon export. It did not open the revisions shared earlier, the branch form and its review, a branch, the comparison with the original or the review that brings an entry home. The section above on bringing a branch's entry home says its two new screens are not yet in the contrast check. They now are, with the others: nine more screens, 70 in the pass.

`tests/contrast_x11_fill.gd` builds what those screens need through the screens themselves. The universe gets four canon entries, then a branch. In the branch two entries are rewritten and one is added that a second character knows. Back in the original, one of those two is rewritten as well and a further rewrite of it is left as a draft, an entry the branch left alone is rewritten, and a fifth entry is added. So the comparison holds one entry of each kind it can show: the same in both, changed here, changed only in the original, changed in both, new here, and only in the original.

The stage opens the revisions shared earlier, the branch form, its review with a name typed in, the branch, its rewritten entry with the prior revision under it, the comparison, and the return review three times: for the entry changed here, for the one changed in both, and for the new one. It creates and approves nothing. The driver requires all six kinds on the comparison with their revision numbers; on the review of the entry changed in both, the warning that both universes changed it and the note that the original's pending draft keeps its words; on the review of the new entry, the character who would join the original's cast. The branch review is a sixth read-only preview.

One change to the stage was needed, and it loosens nothing. A page longer than the window is measured a screenful at a time, and a text counts only on a screenful where what clips it holds it whole. The stage moved down by a fixed screenful less 60 pixels, so a text taller than 60 pixels could be cut at the foot on one screenful and at the head on the next, never be whole, and stop the check. That happened once the several-file review and the four checks were both on the DEAD SIGNAL terminal: the paragraph that explains the four checks fell across the edge. The stage now moves down no further than the top of the first text whose foot was cut off, so that text opens the next screenful, and the message that stops the check names the first text it never saw whole. From reading the code a text taller than a screenful still stops the check; that case was not rehearsed.

Results here, on Godot 4.8 with software rendering, with the several-file review merged in: 2,088 texts on 66 screens and 2,288 texts on the 70 saved-work screens pass, the lowest at 5.02 to 1 (the outpost's room names, as before). Three texts on disabled buttons are counted and not judged, the lowest at 4.28 to 1. The check took about 105 seconds.

With the fixed step put back in a scratch copy, the check stops on the DEAD SIGNAL terminal and names the four-checks paragraph. Three more were tried before the several-file review was merged in, when the pass held 2,286 texts: without the original's own rewrite of the entry the branch also rewrote, the check stops at the comparison, where no entry is changed in both; a text on the comparison dimmed through its `modulate` fails at 3.38 to 1 where 4.5 is needed; and a text given a colour of its own fails because none of its pixels is found, which is how the stage reports a colour its blank theme cannot clear, not a contrast figure. Each was restored and the check passed again.

Limits. Source scene, Linux X11, software rendering, one window size, default reading size, as for the rest of the pass. One small branch with one entry of each kind. The approval itself, the line a screen shows after it, a refused or stale review, a branch of a branch, a full cast and long entries are not opened. No screen reader, no packaged app, and no person has looked at these screens for this check.
