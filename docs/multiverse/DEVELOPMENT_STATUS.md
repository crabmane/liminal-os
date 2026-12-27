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
| 1 | Electron acceptance and five Godot hosted targets verified on earlier heads; a colony world saved at each earlier schema of the Electron harness database (1 to 8, written by the source revision that used it) opens in this build with every row as saved, keeps working, and goes back to its earlier schema from a recovery copy made beforehand; what the app saves outside that database, written by eight earlier versions (0.1.1 to 0.48.0), opens in this build unchanged and keeps working, and a recovery copy written by an earlier version is restored | Full parity; install, upgrade and rollback of a real package on each OS; a world saved by a released build (none has been released) |
| 2 | Renderer-independent core, approved worker and provider fixtures; one offline sample saved identically by desktop, worker and Node client; one fixture review task sent and saved identically by desktop and worker; killed-owner rehearsals for an offline handoff and an in-flight model request; in the packaged Linux and Windows x64 apps, with real keys, a task and a message approved with no model server running, each ending with a sentence that says so, and the kept message then asked again and answered by a stand-in; a server on this computer that does not take the connection given up after five seconds, also where the system does not refuse it, while a slow answer is still waited for; a saved task board this build cannot validate is left as saved; a usage record in another layout starts no request and is left as saved; an approved local request answered badly or never (redirected, refused by status, over the size limit, not a finished reply, dropped, silent) fails once with a fixed reason, keeps none of the reply and sends nothing again; a reply time limit of 2, 5, 10 or 30 minutes chosen on the approval screen, with a reply that takes two and a half minutes kept under a longer limit by desktop and worker and lost under the default, and one that takes eleven minutes kept by both under the longest; the same two approvals and the answered one in the packaged macOS app | A wait longer than 30 minutes, work that carries on after the app or worker that sent it has ended, broader providers, live tests with consent |
| 3 | Stable custom IDs, travel, reviewed memory, opt-in local text chat and scoped Workbench recipes; a recovery copy saved, checked, restored by hand and reopened through the desktop with ID, history, switches and change log intact; crew permissions saved in another layout stay closed and as saved; memory references in another layout or beyond the listed number are left as saved; and in the packaged Linux x64 and ARM64 apps, with real X11 keys, a traveler made and named, allowed the offline sample and nothing else, a sample queued for that traveler from the crew list and run, the traveler placed in Research and the task linked there and handed to Engineering, then after a restart the traveler renamed, a second sample queued under the new name, the handoff acknowledged, the permission taken away, and the queued sample cancelled from where its approval would have been; the Windows x64 packaged job requires the same keys to leave the same saved profile at every step; and, in the same three packaged apps, a sub-agent hired under Kit in the HR Department, allowed the offline sample, given one sample that is run and one left queued, boarded on the train and the ride cancelled, then fired, which must take the permission away and cancel the queued sample while the finished one and the travel record stay; after a restart the sub-agent is rehired with no permission returned, so the crew list does not offer them, then allowed again and given a last sample, and boarded once more and ridden to ETERNAL TRANSIT, the arrival saved by the app with no key sent; and, in the same three packaged apps with a stand-in for the local model, a traveler made, given a reviewed memory, allowed chats and tasks, sent two chat messages and one Workbench task whose answers are saved, and a second task approved for the worker and the approval taken back after a restart; and in the packaged Linux and Windows x64 apps, with real keys and a stand-in for the local model, a sub-agent who cannot be fired while their model task runs or a chat reply is awaited, and can be once neither is; and one approved task of a made traveler run by the packaged app itself without a window, required on the five native runners; one identity hired in the Electron edition taken by hand into this edition under the same ID, with its name and nothing else, every permission closed; one traveler made in this edition saved as a reviewed crew file and taken by hand into an Electron world from its command line under the same ID, with its name and nothing else; and the same crew file chosen from the Electron window's Command Mode, reviewed there traveler by traveler, and one of them taken in with a press (in the packaged Electron app too, on Linux x64 and ARM64 and on both Macs, in the hosted runs of `3adc3c1`); and in the packaged Linux and Windows x64 apps, with real keys, one of the two people in an Electron crew file chosen there taken in under the same ID with every permission closed, and still there after a restart; and a sub-agent moved from one lead to another on a page that shows each team with its saved tasks, under another sub-agent too, a queued task handed down from a lead to their team, a report of what each team has on the task board, and finished tasks cleared off the full board after a copy is saved; in the packaged Linux, Windows x64 and Intel Mac apps, with real keys, two sub-agents hired, one moved under the other, a sample handed down twice and run, a lead fired after a restart, and the team report saved; a firing written to the permissions change log switch by switch, and nobody off staff sent on the train; the made traveler, the hired and fired sub-agent, the traveler answered by a stand-in and the refused firing with real keys in the packaged macOS app, and the person taken in from an Electron crew file there; and one traveler from either of the other two editions signed in at the 3D Archive by hand under the same ID, with its name and nothing else | Anything beyond the ID and name carried between editions, the 3D traveler card in a packaged preview, a crew file picked by a person in the system's own chooser for the Electron window or the 3D edition, restore on a real install; a live model answering a made traveler; a traveler made by a person in a packaged app |
| 4 | Versioned built-in registry, selected world rendering; a community manifest, layout and room driven through the desktop across restarts, with manifests, a bundle and layouts that are not plain supported data refused, a saved catalog that cannot be validated neither listed nor loaded, and a saved room that cannot be read not offered and named beside its package; a bundle read from one chosen `.json` file, once, after a second press, with the reviewed text the text that is saved; an approved map furnished from a fixed kit of eight pieces, drawn in the main view and walked by keys, pointer and buttons, with notices in the maker's own words and doors that lead from one approved room to another and back | Content with a picture, a sound or a behaviour of its own, which would need rules this build does not have |
| 5 | World Directory and central station in the mall; from a profile that never travelled, the floor reached and all nine rooms walked to and opened by keyboard, with Residences opening Crew Quarters, and the shared Command Mode, Crew Quarters and Archive opened by keyboard at the mall, aboard the train and at the station; each world's own room and the carriage desk offered wherever the traveler is and opened by keyboard at the mall; the floor, all nine rooms' signs, the colony map, the shared tools and one world's room also reached by pointer only, in a page that fits the window; the Greenhouse opening the SOMNIA outpost planner and the Passage Gate the Community Catalog, by keyboard and by pointer; the Botanical District's button opening a small colony simulation, started, tended and caught up by keyboard across restarts; the Backrooms Sandbox's button opening generated wings, drawn tile for tile as the Electron edition draws them, walked and furnished by keyboard across restarts; the contrast of every text on 70 first screens of a new profile measured in the frames drawn on Linux X11, each at 4.5 to 1 or better; the same on 110 screens of a profile filled with saved work, among them the screens a chosen file or folder leads to and the three notices for saved work this build cannot read, after read-only previews were found at 4.28 to 1 and brightened and source text was found showing through the sideways scroll bar at about 2.6 to 1 and the bar made solid; both, now 72 and 113 screens, measured on Windows, an Intel Mac and a Wayland desktop too, after a sign on the mall floor was found at 4.41 to 1 on Windows and set right; what the source scene tells a screen reader read from outside on 82 screens of a new profile on Linux, with the painted views in words; the same asked of 23 pages that hold saved work, in the source scene and, opened with real keys, in the packaged Linux apps | A real screen reader heard by a person, on Linux, Windows and macOS, contrast in the packaged apps and on Apple Silicon, and interactive packaged-app evidence |
| 6 | Saved timed journeys, per-rider travel, cancellation, clock corrections, carriage desks and saved destinations; boarding, a missed arrival and cancellation driven through the desktop across restarts; a saved travel record in another format is left as saved; a carriage desk row in another layout or over its limits is left as saved; in the packaged apps on the five native runners, a saved overdue ride settled once at the next start, and a ride still under way kept as saved until it is due and then saved once while the app is open; in the packaged Linux x64 and ARM64 apps, a train boarded, cancelled, boarded again and ridden to its stop with real X11 keys, and after a restart a second line boarded and cancelled and the ride home taken; the cancellation review now opens with the keyboard on its first button; the Windows x64 packaged job requires the same keys to leave the same travel record at every step, each arrival saved by the app itself with no key sent; the same rides with the same keys in the packaged macOS app | Clock changes exercised on a real device; boarding and cancelling by a person in a packaged app |
| 7 | SOMNIA locations and field records, a seeded outpost with planned rooms and a board of real task dependencies; one observation, one applied seed, two room plans and offline follow-ups for built-in and explicitly permitted custom crew across restarts; one approved local-model follow-up over a loopback protocol fixture; a made-up daily routine with three supplies, in its own section of the profile, passed day by day across restarts without moving any project record; in the packaged Linux apps, three of those days passed with real keys across a restart; and in the packaged Linux x64 and ARM64 apps, with real X11 keys, a typed seed previewed and applied, a room chosen from June's list and from Kit's and each plan saved, an offline follow-up to June's finished task queued for Kit, that follow-up opened from the collaboration board and run after a restart, and a second seed replacing the outpost and clearing both plans; the Windows x64 packaged job requires the same keys to leave the same saved profile at every step; and in the packaged Linux and Windows x64 apps, with real keys, a field observation written, saved, found again after a restart and given another line; the plan and its two tasks with the same keys in the packaged macOS app | Live local-model validation with consent; seeds, room plans and follow-ups by a person in a packaged app |
| 8 | AFTERHOURS departments, briefs and real shared Workbench links; one finished task linked, handed off, blocked while its source moved, withdrawn, sent again, acknowledged and followed up through the desktop across restarts; a department ledger with a field or row this build cannot read is left as saved; one report of linked work, handoffs, reported tokens and provider requests, equal to what a loopback provider fixture sent, read and saved through the desktop across restarts after a handoff of model work; in the packaged Linux apps, one finished sample linked, handed off, acknowledged after a restart and counted in a saved report, with real keys; and in the packaged Linux x64 and ARM64 apps, with real X11 keys, that handoff blocked when June was moved to another department from the crew's list, still blocked after a restart, withdrawn, sent again from the department the linked task went to with June, acknowledged, and followed up with an offline task for Kit that was then opened, approved and run; the Windows x64 packaged job requires the same keys, and those of the linked, handed-off and reported sample, to leave the same saved profile and report at every step; and in the packaged Linux and Windows x64 apps, with real keys and a stand-in for the local model, one finished model task handed off, acknowledged after a restart and counted in a saved report whose token and request figures are the stand-in's own counts; and, in the same apps, a department's brief written, saved and found again after a restart; both handoffs and the report with the same keys in the packaged macOS app; costs typed in by the person, kept to the last decimal and summed by currency in the same report, with real keys in the packaged Linux, Windows and macOS apps too | A report of live model work, with consent; expenses as a provider bills them, which the app cannot see; a block, a withdrawal and a follow-up by a person in a packaged app |
| 9 | DEAD SIGNAL exact-approved Archive text counts; one note, one pasted snapshot and one selected file reviewed through the desktop across restarts, with a report that holds a label, a hash and counts but no reviewed text; up to eight chosen files gathered, each shown first, and counted on one approval, with the line numbers of everything counted, a report saved as a file, and a file checked against it later; one note counted after its exact approval, and the counts read again after a restart, with real keys in the packaged Linux and Windows apps; one source file chosen, read on a second yes and counted there, in Windows' own chooser and through the Linux file portal, beside a cancelled choice, a file too long and one deleted before it was read; several files gathered there for one review, one left out, their report saved, and each file compared with it after a restart; four fixed defensive text checks on one snapshot, one file or each file of a gathered set, reported as line numbers a person can open; files taken from one chosen folder, whose own source files are listed by name with nothing opened and are then opened, shown and labelled one at a time; the folders below it listed the same way, one press per folder, down to eight folders deep; or the names in the chosen folder and every folder below it listed on one screen by one press, after a screen that says what the press will do, up to 64 folders and 256 file names, with no file opened; or one typed word or short phrase looked for in every file that listing names, by one press after a screen that says what the press will open, with only file names, counts and line numbers shown at first, and the lines that hold it shown by a second press that opens the same files again, at most eight lines of one file and 64 on one screen, on that screen only and never kept or saved; and the same search counting, by choice, only the lines where the typed characters stand as a whole word, with one press from one way of counting to the other; and the same search by a pattern in which a ? stands for exactly one character and a * for any run of characters; and the same search for either of two typed words, a line that holds both counting once; and the same pattern with a ?, a * or a backslash looked for as itself where a backslash is typed just before it; and each of the three ways of looking kept to the start or the end of a line, chosen from a list; and each of them looking through files longer than a review opens, up to 64 KiB of one file and 4 MiB in one search, with such a file marked; and each of them taking every source file of up to 512 folders and 2,048 file names; and every found line of one file at a time, each whole, from a button beside a search whose lines are cut or left out; a chosen folder listed with the folder below it, searched for two words, and one listed file counted, with real keys in the packaged Linux and Windows apps; one source counted with real keys in the packaged macOS app; and in the packaged Linux, Windows and Intel Mac apps a folder of 26 subfolders and 92 files searched with real keys, with a file longer than a review opens and every found line of it shown whole; and in the packaged Linux, Windows and Intel Mac apps, with real keys, a folder one over each limit refused and one at all three limits (512 folders, 2,048 files, 4 MiB) searched, with the last file read counted, and a folder searched for two whole words at a line's end and for a pattern at a line's start | A whole repository listed past 64 folders or 256 file names, or searched past 512 folders or 2,048 file names; a file over 64 KiB or more than 4 MiB in all looked through; a search by regular expression; and a review that says more than counts and places |
| 10 | CROSSROADS draft, canon approval, fictional knowledge and export; one universe started, approved, revised, exported and branched through the desktop across restarts, with nothing outside the notebook changed; a branch compared with its original and its entries brought home one at a time, each reviewed and approved, across restarts; the reviewed canon export copied by a pointer click and read back, byte for byte, from an X11 clipboard; its Copy button reached with the keyboard alone on the source scene, after Tab was made to leave a text box; in the packaged apps on the five native runners, the same button reached and pressed with real keys and the export read back from the system clipboard; and in the packaged Linux, Windows x64 and macOS apps, with real keys, a universe with two characters started, one entry approved, its canon branched after a restart, written again there, compared and brought home, with the first version kept; and in the packaged Linux, Windows and Intel Mac apps the copied export pasted by real keys into another program (l3afpad, Notepad, TextEdit) and saved there, equal to the reviewed one; the same copy and paste in a Wayland session on Linux x64 and ARM64, through Xwayland and with no X server at all | A workflow used for a real writing project; a paste into a word processor or a browser; a copy on GNOME's or KDE's own Wayland desktop; desktop accessibility evidence |
| 11 | ABYSSAL source revision, uncertainty and export; one selected document ingested, searched, cited as a quote, an inference and an open question, and reported through the desktop across restarts; the reviewed report copied by a pointer click and read back, byte for byte, from an X11 clipboard; its Copy button reached with the keyboard alone on the source scene, after Tab was made to leave a text box; the import, three citations and the saved report repeated on a whole published file that nobody on this project wrote; in the packaged apps on the five native runners, the Copy button reached and pressed with real keys and the report read back from the system clipboard; a second published file of 20 KiB, longer than the chosen-file reader used to take, read, searched and cited past its 8 KiB and 16 KiB marks, with the Archive reader's 32 KiB limit held to the byte and a search that says when it lists only the first ten matching lines; a third published file of 38 KiB, longer than one Archive note may be, read once, cut at line ends into two parts and each part reviewed, saved as its own note and cited under that note's line numbers, with the 32 KiB part held to the byte; and a document of up to 2 MiB, or one with a line longer than a part, read the same way and looked through for typed text before any part of it is saved; a pasted source saved, searched, cited as a quote and an inference beside a quote whose note then changed, and the report saved, with real keys in the packaged Linux and Windows apps; a chosen letter kept as a note there, and a line found in it after the file was deleted; a document of 43 KiB read there once, deleted, and kept as two notes; the typed source searched, cited and reported with real keys in the packaged macOS app; and in the packaged Linux, Windows and Intel Mac apps a document of 317 KB read once with real keys, looked through while held, and two of its eleven parts kept, one of them cut inside a long line; and in the packaged Linux, Windows and Intel Mac apps the copied report pasted by real keys into another program (l3afpad, Notepad, TextEdit) and saved there, equal to the reviewed one; the same copy and paste in a Wayland session on Linux x64 and ARM64, through Xwayland and with no X server at all; a text of several lines copied in that other program and pasted into the app with real keys; and a document of 2 MiB read there in 64 parts and its last part kept | Ingest, search and citation by a person; a document longer than 2 MiB; a paste into a word processor or a browser; a copy on GNOME's or KDE's own Wayland desktop |
| 12 | POOLNET focus timer, local history and restart; a ventilation volume, two focus sessions and a writing room draft with its preferences kept through the desktop across restarts, with no timer or sound running unless on screen or asked for; processor time and memory measured while drawn on Linux X11, beside the mall, with a room at rest drawing only when something changed; in the packaged apps on the five native runners, a saved focus session past its end, an earlier finished one, a quiet-room draft and a volume given back as saved by an app that was open and saving a ride; in the packaged Linux x64 and ARM64 apps, POOLNET opened with real X11 keys and a volume, two focus sessions and a typed draft saved and read back across a restart; the Windows x64 packaged job requires the same keys to leave the same saved volume, sessions and draft at every step; in the packaged Linux x64 and ARM64 apps, processor time and memory read from the system in five states reached with real keys, each POOLNET state at rest required to use less than half of what the mall used in the same process, and the Windows x64 packaged job holds the app to the same rule in the same five states, with processor time and memory read from Windows; in the packaged Linux x64 and ARM64 apps, how often the window is drawn in those five states, counted from the display server, each POOLNET state at rest required to be drawn less than half as often as the mall, and the Windows x64 packaged job holds the app to the same rule by the pictures it hands to Windows; the same keys and the same saved profile in the packaged macOS app, which is held to the same rule on processor time in the same five states, and to the pictures it hands to macOS, on an Intel and an Apple silicon Mac | The same measurement on a graphics card and on a Raspberry Pi; frames that reach the screen on Windows and macOS (there the pictures the app hands to the system are counted); sound that is actually heard; POOLNET opened and used by a person |
| 13 | Community metadata install, update, dependency checks and removal, driven through the desktop across restarts in a disposable profile; one room carried as copied text from one disposable profile to another through the system clipboard, refused until what it requires is installed, then installed, updated and removed; a saved catalog whose requirements no longer hold neither listed nor loaded; a room installed and updated from a chosen `.json` file of up to 6 KiB, with thirteen files that are not such a bundle refused; a furnished room installed as one bundle, exported and taken in unchanged by another profile, and refused by a build that does not know furniture; and in the packaged Linux and Windows x64 apps, with real keys, one furnished room installed from its chosen file, whose deletion after the review changed nothing, and entered after a restart; and in those apps and the packaged macOS app, with real keys, two rooms installed of which the second requires the first, the second updated from a chosen file, copied out, removed and pasted back, and both removed in the only order the app allows, with nothing of them left | A room or package made by somebody else; a file picked by a person in the system's own chooser |
| 14 | Archived package checks, checksum verifier, profile fixture safeguards; the packaged apps started, stopped and restarted in their own data folder on the five native runners; the packaged Linux x64 app driven with real X11 key presses to the Atrium's comfort settings, with two saved choices kept across a restart; the packaged Windows x64 app driven through the same journey with real key presses on the runner's desktop, the packaged Linux ARM64 app with real X11 key presses, and the packaged macOS app on Apple silicon and on Intel with real key presses sent by System Events; two fresh copies of a commit export the same files, and all four archives, the macOS one included, repack to the published checksums; on both Mac runners the extracted app holds what the archive holds and its ad hoc seal verifies; a second hosted machine with an older system release, Python and compression library exports the commit again and gets the same four checksums, after the packer was changed to put the macOS app's signed list in name order; a hosted Intel Mac and a hosted Windows machine, each with the official editor for its system and its own Python and compression library, export the commit's bytes and get the same four checksums; both also export from the working folder as their checkout left it and get the same four, now that the Godot project folder keeps line endings as committed on every checkout; a cloud machine that is not one of the hosted runners exports a commit of main and gets the same four checksums, and one command does the same check for a person ([Make the same files on your own computer](../REPEAT_A_BUILD.md)); a [threat review](THREAT_MODEL.md) of the edition and its packages, its findings fixed, as a draft for the project owner to accept; one data folder handed from an earlier packaged app to this one and back on five native runners, with work done by real keys across it on Linux and Windows; and [one list](HANDS_ON.md) of what only a person can still check, in an order that fits one sitting | The list worked through by a person; the same result on a person's own computer (a hosted machine with an ARM processor gave the same four archives on `e59a72f2` and compares them on every run; a working folder whose line endings were rewritten after the checkout gives other archives, and the comparison names the files and how to get the committed ones back); a real Raspberry Pi; an install, upgrade and roll-back by a person on a machine of their own; signing and notarization; the owner's decision on the threat review |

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

ABYSSAL now accepts one explicitly selected UTF-8 text file, up to 8 KiB (32 KiB since "A published document longer than 8 KiB" at the end of this document), through the existing bounded reader. Selection alone reads nothing; reading creates an in-memory preview, and saving requires a separate exact review under a new, non-overwriting title. Only the captured text is saved; the original file is never changed or reread on save. The scene smoke exercises the selected-path handler and confirmation buttons, changes the file between review and save, then searches and cites the captured line. The JSON preview keeps confirmed-in-source, inferred and unknown claims separate, without the file path or surrounding excerpt. The actual OS file picker still needs hands-on verification; nothing is fetched or sent to models.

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

With no source yet the archive offers no citation. Pointed at files beside the document, the read confirmation refuses a file over the size limit (8 KiB then, 32 KiB now), a hidden file, a file of another kind, a missing file, a blank file and a file with a zero byte. The selected document is read only after the confirmation button is pressed, is shown whole on the import screen and again on the confirmation screen, and is saved as a source only from that last screen; backing out there saves nothing. After a restart the archive refuses, without saving anything: an import with no title, with the title of an existing note, and with a blank body; a search with no text; a claim with no text; an inference with no line; a quote that is not on the given line or has no line; and a blank or missing source line. A search in another case finds the two matching lines. A valid import and a valid citation, previewed and backed out, save nothing.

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
- The headless worker and the Node client start scripts under `res://src` with `--script`. They need the Godot editor and the source tree. The packaged app alone offered the reports and `--smoke`, not the worker; it has a worker of its own since the section "One approved task run by a packaged app without a window".
- By the Godot manual, an exported app still reads an `override.cfg` placed beside it unless the project sets `application/config/disable_project_settings_override`, and this project does not set it. That file can change project settings. This was read, not tried here. Whether to turn it off belongs to the threat review. It was tried and turned off in the section "Threat review of the isometric edition".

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

The Godot Atrium and Comfort and display offer an explicit, persistent Reduce motion toggle. Older profiles start with it off, unless the computer is set to reduce motion. On removes the intermediate walk animation after the same collision/path check and holds the carriage scenery still while the real countdown continues. It changes neither routes nor jobs. Electron is unchanged; Godot does not inherit its preference.

The extended desktop pointer rehearsal sets, undoes and re-enables the toggle, reopens an isolated profile, moves to a reachable tile without intermediate steps, and boards a timed train. It checks that the countdown advances while the scenery stays still. The existing default-motion scene still advances its scenery. Profile coverage includes missing and malformed settings and recovery-copy preservation. This is a source-scene test, not a real display, screen reader, or hands-on package check. Next display parity targets are following the system's motion setting on Linux, broader visual effects levels, and text scale.

Windows and macOS tell Godot whether they are set to reduce motion, and the app follows that from its start and again each time it comes to the front. Following saves nothing. Only a person who wants motion in spite of the computer is remembered, as `full_motion`, a part an older app keeps and does not read. `tests/motion_smoke.gd` holds the button, the floor, the concourse, the community rooms and the profile to every order of the two on the source scene, with a stand-in for the computer's setting. `tests/packaged_motion_windows.py` turns Windows' animation effects off and on around the packaged Windows app and presses real keys: what the first press saves tells what the app had heard (`fixtures/packaged-motion.json`, 44 key presses, 4 savings; 11 unit tests; sixteen planted faults, each caught). What moves on the screen is not looked at there. The packaged macOS app is not tried, because another program may not change that setting on a Mac, and a Linux desktop's own setting is not read.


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

Atrium → Comfort and display → Effects toggles Full (default) and Low. Low hides the stars, glows and floor tiles of the colony map, the stars and pools of light of the mall floor and the cloud bands in SOMNIA; it does not change signs, paths, motion, time or task execution. The source pointer rehearsal toggles both ways, verifies both renderers receive the setting, then reopens a disposable profile without rewriting it. Local headless Linux passed (53 verified clicks). It does not measure the visual or performance improvement on hardware, and Electron's Balanced preset and broader effects coverage remain open.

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

A task that ended on the real task board is heard of once, as in Electron: a finished one lifts the mood of whoever did it by 20 and a failed one lowers it by 8, and work handed on between two factions brings those 6 closer. The numbers of the tasks heard of are kept in an optional part of the profile, `colony_heard`; the task board is only read. `colony_smoke.gd` checks it with a stand-in board.

Travelers on staff can be let into the colony as guests, where Electron takes in its whole staff by itself. A guest has needs, a job and, where factions are formed, a place in the one with the fewest. Whoever leaves the staff is gone from the colony. Such a colony is saved as version 2, which an older build tells as unreadable and keeps; without guests it stays version 1. `colony-guests-parity.json` holds both editions to 48 ticks with four or five in the colony, and `factions_smoke.gd` checks joining, leaving, a restart and saved forms that cannot be read.

A saved Crew chat reply lifts whoever gave it by 15 social and 2 mood, once, as in Electron. `colony_heard` keeps the time of the last reply of each and no word of it; `colony_smoke.gd` checks this with written chats, and no model was asked. Not ported from the Electron edition: the model is not told of moods, duties or factions, so nothing of the game is sent with a message, and the chat keeps its own page. The numbers are this edition's own; an Electron colony is not read or converted.

Two tests cover it, and both compare the app with a second model of the same rules written separately in Python. `colony_smoke.gd` drives the store with a test clock and a stand-in task board: a new colony, a start that fails on a profile that cannot be written, twelve owed ticks shown and then run, an absence of 500 ticks capped at 120, a clock set back, 120 ticks with their seven events, a job change after owed ticks, a crew member with a task running, and seventeen unreadable saved colonies that are refused and kept. `colony_desktop_smoke.py` restarts the desktop scene five times against one disposable profile and moves by keyboard: the Greenhouse is walked to and the clock started, June is given Hydroponics, the district's button shows twelve ticks owed and saves nothing, the owed ticks are run from the floor, and the colony is shown as left. After each step the saved profile is compared with the second model, and only the colony's own section may change. The mall hub rehearsals by keyboard and by pointer now expect the colony's heading in the Greenhouse, and still find that walking the rooms saves nothing.

This is source-level evidence on a hosted Linux x64 runner, recorded for the exact head in the pull request. In the desktop rehearsal the clock is set by the test, and the job and the district are chosen on their own controls. No packaged app, screen reader or pointer run opens the colony's own buttons. The Passage Gate's port is the next section.

### The sample guide checks open from Arcade QA

Closing Shift's documentation check in Electron's `src/core/shift.js` is in the Godot edition too: three made-up storefronts whose README has one link that leads nowhere, a patch when exactly one guide fits, and a choice that stays with the person when two do. The three fixed examples of `src/core/academy.js` are run by the same code. The rules and the texts are in `editions/godot/src/guide_check.gd`, the page in `src/guide_check_panel.gd`. What is saved, in an optional part of the profile called `guide_checks`, is which sample was checked and which guide was chosen; the evidence is worked out again each time. A part this build cannot read is told and left alone, and no check runs while dispatch is paused.

`tests/fixtures/guide-parity.json` holds 269 texts, guides and choices with what Electron's own code makes of each. `test/shift.test.js` holds Electron to it and `tests/guide_check_smoke.gd` the port.

`fixtures/packaged-guides.json` is a journey of 46 key presses, 5 savings and one saved patch: check a sample with one fitting guide and one with two, choose, save the patch as a file, run the examples, and after a restart check the last sample and clear them all. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 21 unit tests, one of which has Git apply the patch the packaged app must write, and 39 planted faults, each caught, one after a gap was closed.

Opening Arcade QA by keyboard used to leave the keyboard nowhere. It now lands on the page's first button.

### Night Shift opens from the sample guide checks

Electron's Night Shift (`schedule`, `cancelJob`, `cancelSeries` and `tick` in `src/core/shift.js`) runs one of the same three samples in the Godot edition at an hour the person approves, once or on up to seven nights, only while the app is open. The rules are in `editions/godot/src/guide_night.gd`, the page in `src/guide_night_panel.gd`, and what is saved in an optional part of the profile called `guide_nights`. An approval keeps a fingerprint of the sample; a night whose sample has changed is blocked, one more than 15 minutes late is missed and never made up, and one that finds 12 checks already kept does not run and says so. That last rule and the short start in 15 seconds are this edition's own. Clearing the checks also clears the ended nights that name them.

`tests/fixtures/night-parity.json` holds 80 lists of steps, 781 in all, with what Electron's own code answered and kept after each. `test/m2.test.js` holds Electron to it and `tests/guide_night_smoke.gd` the port, with a clock of the test's own.

`fixtures/packaged-nights.json` is a journey of 70 key presses and 6 savings: approve a check in 15 seconds and leave the app alone until it has run it, approve another on three nights, cancel the second, and after a restart cancel the rest and clear. The starts are held to the clock on the wall when the key was sent. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 20 unit tests and 44 planted faults, each caught, three after gaps were closed. No packaged run waits for a real full hour or for a second night.

Not ported: the scratch Git handoff. No run presses the copy button in a packaged app.

### Workflows open from the sample guide checks

Electron's workflow builder (`src/core/workflow-graph.js` and `src/ui/graph-editor.mjs`) is in the Godot edition too: a recipe of 5 to 12 steps in which every draft waits for the person's own review, run once on one of the three samples. The rules are in `editions/godot/src/guide_flow.gd`, the page in `src/guide_flow_panel.gd`, and what is saved in an optional part of the profile called `guide_flows`. A recipe never changes once it is saved, and is known by the same fingerprint in both editions. A run keeps the recipe, the sample, the check it made and the decision; what each step came to is worked out again from those. Electron's advanced JSON box is not ported: here a recipe is changed with lists and ticks only, and what is being changed is kept until the app closes.

`tests/fixtures/flow-parity.json` holds 240 recipes, 94 of them sound, 94 runs and 108 changes made in the editor, all worked out by Electron's own code. `test/workflow-graph.test.js` holds Electron to it and `tests/guide_flow_smoke.gd` the port.

`fixtures/packaged-flows.json` is a journey of 168 key presses, 9 savings and one file: rename and save a recipe, run it, approve the evidence and save the draft, run it where two guides fit, which stops it, save a revision with one more step, and after a restart run that, decline it and clear everything. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 21 unit tests and 47 planted faults, each caught.

### Crew life opens from the colony simulation

The story around the crew in Electron's `src/core/crew-life.js`, and the off-duty lines of `src/ui/crew-routines.mjs`, are in the Godot edition too: a scene at home for two of the crew, a decoration, a bench in the Botanical District, and what somebody with no open task is told to be doing at this hour. The rules are in `editions/godot/src/crew_life.gd`, the page in `src/crew_life_panel.gd`, and what is saved in an optional part of the profile called `crew_life`; a part this build cannot read is told and left alone. The page reads from a saved task only whether somebody has one open, never its title.

Different here: Electron offers a scene to a pair saved after one of them reviewed the other's work. This edition keeps no such reviews, so any two of June, Kit, Moss and your own staff can be offered one, and nothing is suggested for future reviews. Your own staff have no profession here and share one set of hours. The scenes are words on the page: nobody is drawn at home or on the bench.

`tests/fixtures/crew-life-parity.json` holds the off-duty lines of seven names at each hour, the scenes of 56 ordered pairs, and 364 choices with what each leads to, all worked out by Electron's own code. `test/crew-life.test.js` holds Electron to it and `tests/crew_life_smoke.gd` the port.

`fixtures/packaged-life.json` is a journey of 67 key presses and 12 savings: offer two pairs a scene, watch, place and hold for one, skip and store for the other, and after a restart change the second pair's choices and forget both friendships. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 14 unit tests and 33 planted faults, each caught.

### The generated wings have buildings

A wing of the open station can hold one building, as in the Electron edition, and each building is a way in to a real page. This edition has six of Electron's eleven: Command Office, HR Department, Approval Desk, Server Room, Workflow Hall and Colony Commons. The other five are named on the page as still in the Electron edition, because the pages they open are. `src/wing_buildings.gd` keeps them in an optional part of the profile, at most 64, and refuses a hub, the Crew Neighborhood, a wing that does not stand and a second building in one wing in Electron's own words.

The Server Room, `src/server_room.gd`, is measured when it opens: the system, its processor threads and memory in use, how long the app has been open, the memory the engine holds, crew tasks recorded and the day's reported tokens. A number that the system or the build does not give is told as not reported, never as zero. Two things Electron shows are missing: the load average and a list of processes, which the engine does not offer. The signs on a Command Office, an Approval Desk and an HR Department count saved records.

`tests/fixtures/building-parity.json` holds both editions to the same 288 steps of building and demolishing (`test/construction.test.js` and `tests/building_smoke.gd`). `building_smoke.gd` also opens all six buildings on the real scene and checks that nothing but the buildings was saved.

Many nooks can be furnished at once, cleared and put back, as in Electron's `src/core/layout.js`. `src/wings.gd` keeps what the newest bulk change replaced in an optional part of the profile, `wing_bulk`, and saves it in one step with the nooks. `tests/fixtures/bulk-parity.json` holds both editions to the same steps in three walks (`test/wing-bulk.test.js` and `tests/wings_smoke.gd`), with the full world, nooks edited since, and an undo that no longer fits. This edition works on the default seed only and refuses a block that names a wing that does not stand.

The Crew Neighborhood is drawn on its four pages from `data/neighborhood.json`, which `test/wing-bulk.test.js` holds to Electron's plan letter by letter. Homes go to the crew in the order they joined, as in Electron. Nobody walks the streets here: the crew are named at their homes, and that is all.

`fixtures/packaged-wings.json` is a journey of 171 key presses and 12 savings: furnish a nook, build and read a Server Room, build and open a Command Office, and after a restart demolish both for a Workflow Hall and a Colony Commons, open those, walk through the Crew Neighborhood, and furnish, clear and undo whole blocks of nooks. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 17 unit tests and 48 planted faults, each caught.

### The missing Platform 13 opens from the colony simulation

The optional case in Electron's `src/core/casebook.js` is in the Godot edition too: a ticket, three leads, the last train and two endings. Its words are in `editions/godot/data/platform13.json`, its rules in `src/casebook.gd` and its page in `src/casebook_panel.gd`. Progress is a few numbers in an optional part of the profile, `casebook`; a part this build cannot read is told and left alone. Every step is taken on the one page, where Electron sends the player to a district.

`tests/fixtures/casebook-parity.json` holds all 130 states the case can be in, each with what it shows and what 36 inputs say and lead to, worked out by Electron's own rules. `test/casebook.test.js` holds Electron to it and to the words, and `tests/casebook_smoke.gd` holds the port.

`fixtures/packaged-case.json` is a journey of 63 key presses and 17 savings: solve the case with one wrong pick, choose an ending, put it away, and after a restart reopen it, change the ending and start over. Its rule (`packaged_case_expect.py`) is a second model in Python, held to the same 130 states. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 15 unit tests, and 24 planted faults, each caught.

### Factions in the colony simulation

The colony simulation of the Godot edition can have factions, a port of those in Electron's `src/core/colony.js`: three to begin with, up to six, with a standing between each two. They are formed only when the person asks, so a colony already saved goes on as it was. `src/factions.gd` holds their rules. They are saved in an optional part of the profile, `colony_factions`, together with the colony or not at all, and a part this build cannot read is told and left alone. Electron's faction colors are not ported, because this edition draws no faction.

`tests/fixtures/factions-parity.json` holds 72 single ticks worked out by Electron's own rules, with every kind of event among them. `test/colony.test.js` holds Electron to it, and `tests/factions_smoke.gd` holds the port. The draws behind the events differ between the editions, as they did before, so two colonies do not live the same life.

`fixtures/packaged-factions.json` is a journey of 84 key presses and 6 savings: start the clock, form the factions, move Kit, hold a feast, found a fourth faction, be refused a second of its name, and after a restart with ticks owed let June join it. Its rule (`packaged_factions_expect.py`) is a second model in Python, held to the same 72 ticks. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 22 unit tests, and 31 planted faults, each caught.

### An exported session file can be counted

**Usage and request limits** has a page that counts one exported capture of Claude Code or Codex, a port of Electron's `src/core/session-import.js` in `src/session_capture.gd`. It reads one chosen `.jsonl` file after a confirmation of its own, up to 1 MiB, 5,000 lines and 128 KiB a line, and tells the kinds of records with their number, the ends that went well or not, and the first and last time. Nothing from the file is kept, and an error names a line by its number only.

`tests/fixtures/capture-parity.json` holds 38 made-up captures with what Electron counts in them. `test/session-import.test.js` holds Electron to that file and `tests/session_capture_smoke.gd` holds the port to it, together with the limits, links and the page. Two differences: the engine cannot tell a hard link, which Electron refuses, and its JSON reader accepts some text that strict JSON does not, such as a comma before a closing bracket. The system's own file chooser is not pressed on this page in a packaged app. Attaching the counts to a staff session is not ported.

### The Research Lab opens from the colony simulation

The colony page of the Godot edition has a button to the Research Lab, a port of the four experiments in Electron's `src/core/colony-research.js`. They run on fixed made-up samples inside `src/research.gd`: ten questions to ten lines ranked as Electron's index ranks them, six requests against a scratch list of effects, six trips on two transit layouts, and a review of five issues by one or two checklists. `tests/fixtures/research-parity.json` holds what Electron's programs find. `test/colony-research.test.js` holds Electron to that file and `tests/research_smoke.gd` holds the port to it, so neither can change alone. Timings are left out, because they differ on every computer.

A result is run, shown with its evidence, kept, discarded or rolled back by its own button, and each of these names the exact result: one that is no longer shown is refused. Only the names and the version are saved, in an optional part of the profile, `research_lab`, which an older app keeps and does not read. Saved research this build cannot read is told and left as it is. Nothing here starts a model or a task, gives a permission, or reads the Archive. While the transit layout is kept, two districts offer the garden shortcut to each other, as in Electron, and `research_smoke.gd` checks that it comes and goes with it. For the other three, Electron shows the kept text, as here, and adds buttons to its Memory Archive and Automation Plant; those two buttons are not ported.

`fixtures/packaged-lab.json` is a journey of 65 key presses and 8 savings: open the lab from the Botanical District, run and keep two results, run one again and discard it, restart, and roll both back. Its rule (`packaged_lab_expect.py`) holds the whole saved profile to the lab's own part after every step. It is written for the source scene and for the packaged Linux, Windows and macOS apps; 15 unit tests, and twenty-two planted faults, each caught, one of them after a gap was closed. What the page says is read on the source scene only: from outside a packaged app it cannot be.

### The Passage Gate opens generated wings

This is the second of the two small ports the owner chose on 19 December 2026. The Passage Gate on the mall floor and a new button in the Backrooms Sandbox open the same screen: the open station past the gate, one wing at a time. A wing is a 7 by 7 deck with a gate on each side, a central crossing that always joins the four gates, a district, and a nook. The screen draws the deck, names the place (the passage hub, or how many wings east or west and south or north of it), the district and how many of the 49 tiles are open, and offers a button for each way on, a way back to the hub, and the nook.

The decks are the Electron edition's own. `src/wings.gd` repeats the arithmetic of `src/ui/expedition.mjs` for the default seed, so the same place shows the same open tiles and the same district in both editions. One fixture, `editions/godot/tests/fixtures/wings-parity.json`, holds 60 wings across five seeds, including three Hidden Zones; `test/expedition.test.mjs` holds the Electron generator to it and `wings_smoke.gd` holds the Godot port to it. Wings stand east and south of the atrium and never on the dome side, as in the Electron edition, out to 4096 wings each way.

Looking and walking save nothing, and where the walker stands is not kept across a restart. Only **Save wing nook** writes: Empty, Settee, Fern, CRT terminal or Reading lamp, kept in a new `wing_nooks` section of the profile under the seed, at most 256 furnished nooks in the world. Saving what a nook already holds writes nothing. The passage hub keeps no nook. Saved nooks in a format this build cannot read are shown as unreadable and are never saved over.

Not ported from the Electron edition: the walkable map with its camera and click-to-walk, and seeds other than the default. An Electron world's furnishings are not read or converted.

Three tests cover it. `wings_smoke.gd` checks the fixture, the crossing, gates and nook of every deck, where wings stand, a new profile that is only looked at, refused furnishings, a save that fails on a profile that cannot be written, a nook placed, read back from disk, replaced and cleared, the 256 limit counted across seeds, and 27 unreadable saved forms that are refused and kept. `wings_desktop_smoke.py` restarts the desktop scene five times against one disposable profile and moves by keyboard: the gate is walked to, the hub's picture is drawn, one wing east is walked and a fern saved; a longer walk east twice, south, back to the hub, north and into the Crew Neighborhood, whose picture is drawn, saves nothing; the district's button opens the same wings and the fern becomes a reading lamp; the lamp is cleared from the floor; and the nook is shown as left. Each wing on screen is compared with a second model of the generator written separately in Python, and only the wings' own section of the profile may change. The mall hub rehearsals by keyboard and by pointer now expect the wings' heading at the Passage Gate, and still find that walking the rooms saves nothing. Every room on the mall floor now opens a tool.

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

What this does not show. Both machines are hosted Linux x64 runners of the same provider, a few minutes apart, running the same pinned editor build. A machine outside the hosted runners, another processor family doing the export, a later runner image, or a compression library further from these two versions had not been tried then; the first of these has since (see the last section). In these runs the published archive was the one whose list needed no change; a published archive whose list was rewritten would be checked by the Mac runners' `codesign` step, and that has not happened yet. Name order here is by character code, so capital letters come before small ones. Signing with an identity and notarization are untouched.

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

Not done, and not claimed: the fourteen `dw_*` pieces are drawn by code from their ids, as the rest of this edition is, not imported Blender or PSX sprites; the concourse itself starts no case and touches none; performance is one software-drawn reading on a hosted Linux container and is unmeasured on a Raspberry Pi; no person has walked it, and no screen reader was tried. Electron and `editions/godot-3d` are untouched.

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

Later: on `91d9a6a` the job `acceptance (macos-15, arm64)` was refused three times within half a minute with `Response code 403`. There are now six tries, 10, 20, 40, 80 and 160 seconds apart. The next paragraph describes the check as it was for three.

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

The report can be traced. **Check a file against this report** reads one chosen file, after its own confirmation, and says whether it is the text that was reviewed, by its SHA-256. A text field drops the carriage returns of a pasted text, so a file with Windows line ends is said to be the same apart from its line ends when a paste of it was reviewed. When several reviewed files have the checked file's name and none matches, all of them are named. **Save this report locally as JSON** writes exactly the displayed report to a new folder beside the profile, and says where. Neither changes the profile. As before, a report holds labels, hashes, counts, line numbers and a time, never a file's text or its path on the device.

`tests/dead_signal_desktop_smoke.py` takes the route in separate desktop processes and counts every text itself, line numbers included: Windows line ends, two TODOs on one line, lines of exactly 100 and 101 characters, and more than 40 of a kind. It approves a set of three and a full set of eight. Reports from before line numbers, of a note and of a file, still show their counts. Eighteen reports this build cannot read whole, some with a part it does not know, are not shown at all: the terminal says so, and that the next review replaces such a report. No file under the test's home folder holds a marker from the reviewed texts or the path of their folder. The rehearsal failed as expected on 42 deliberately broken copies.

Limits. These are counts and places, not findings: nothing here looks for vulnerabilities or verifies a secret. No folder is read and no file is opened that the person did not choose. The native file chooser has no window headless, so the rehearsal presses the button that opens it and gives its answer, a path. An older build shows only the totals of a new report. Source scene on Linux x64, one latest report at a time; the new screens are not yet in the contrast check, and no packaged app or screen reader is involved.

### POOLNET opened and used in the packaged Linux app with real X11 keys

`tests/packaged_poolnet_linux.py` starts the packaged Linux app as shipped, on a data folder of its own, and sends it the 80 key presses of `tests/fixtures/packaged-poolnet.json` through X11. First start: F6, Tab to the POOLNET door, Enter; the ventilation volume raised from 30 to 42 with the Right key and saved; a focus session started; the writing room opened, `tide pool` typed, Escape to Save, Enter; back, and the session ended early. The window is asked to close. Second start: the profile must be byte for byte as it was left; then the volume is raised by three and saved, a second session is started, and ` dusk` is typed at the end of the saved draft and saved. A volume of 45 and a draft of `tide pool dusk` can only come from what the first start saved.

After each of the 24 steps that should save nothing the profile file must be unchanged. After each of the seven that save, only that step's part may differ, it must be exactly what the fixture names, every clock reading must have been taken during the run, and an ended session must be the one that was started. The app must close by itself, leave no writer lease, change nothing on closing and report no error. `tests/packaged_poolnet_source_smoke.py` sends the same keys to the source scene, where the keyboard focus can be read, and each step must leave the focus where the fixture says. `tests/test_packaged_poolnet_expect.py` checks the comparison itself.

Outside the repository the packaged run was tried against a stand-in for the app, the X server and xdotool together: the clean run passed and each of 28 planted faults stopped it. That says nothing about the real app. The hosted runs on the real packages are recorded in pull request 161.

Limits. Hosted Linux x64 and ARM64 with a virtual display; no pointer, screen reader, installer or signature. The Play button is never pressed and no sound is listened for. The first Save creates the profile file, so its other parts have nothing to be compared with. The slider shows 30 until a volume is saved, under a label that says the sound starts muted: nothing plays until Play is pressed, and the rehearsal does not judge the wording. Packaged Windows and macOS are not covered, and none of this is a hands-on install.

### The colony map and its panel, redrawn

The colony map drew every district as the same small box. Each of the twelve now has its own building on a thick isometric plate: a tower with pylons for the Nexus, a glass vault for the mall, a crane over the engineering blocks, stacked stories for the Archive, a dome with a telescope, a sawtooth hall with chimneys, four houses, a greenhouse with trees, dark towers with a neon sign, an arch over a pool, an open maze with ceiling lights, and a platform with a train and a clock tower. The districts are larger, the walkways have edges, the sky has a gradient for each light, and the chosen district is ringed. All of it is original and drawn by code in `src/colony_art.gd`; there are no image files. Nothing on the map moves. Its picture is made again only when something on it changes, and `src/brush.gd` hands the hundreds of shapes to the renderer as a few lists of triangles, so a frame at rest takes about 30 drawing calls where the old map took 71. A lit window or a smoking chimney is decoration and says nothing about real work. Effects: Low leaves out the stars, glows and floor tiles.

The tool panel sits on a card. Buttons, fields, menus, check boxes and scroll bars share one set of colours in `project_theme.tres`, empty check boxes and menu circles have an outline that can be seen, and the title of the open page is tinted like the name of the app. Text is no longer drawn with hard pixel sampling, which had bitten pieces out of letters in windows that are not at full size, and the names and signs the app paints start on whole pixels of the window. A district now answers a click on its plate, its building or its name, not only within 27 pixels of its middle.

`tests/colony_map_x11_smoke.py` draws the map on a real X11 display at three sizes. It checks that no name leaves the map, overlaps another or covers a building, a gate or a door, that every building differs from the others and from an empty plate with all colours made equal, that the map gives each district its own, that plates to their tips, buildings and names answer a click and the open sky does not, that low effects leave a plain sky, that the choice, the train, each layer, each light and the effects setting change the picture, that the ring round the choice is closed, that a frame stays within 80 drawing calls, and that the map holds still. `tests/contrast_x11_smoke.py` still finds every text on its 66 screens above the WCAG 1.4.3 minimum with its limits unchanged; it now counts the smoothed edge of letters as part of them.

Limits. Software drawing on Linux X11, looked at in screenshots, not on hardware or by other people. Electron and the 3D preview are unchanged.

### A train boarded, cancelled and ridden in the packaged Linux app with real X11 keys

`tests/packaged_ride_linux.py` starts the packaged Linux app as shipped, on a data folder of its own, and sends it the 17 key presses of `tests/fixtures/packaged-ride.json` through X11. First start: F6, Tab to the train and Enter to board; Tab to the ticket, Enter to review the cancellation, Enter to confirm it; Tab and Enter to board again; then no key, until the app has saved the arrival by itself. The window is asked to close. Second start: the directory offers the station's trains, which it can only do by reading where the first start left the traveler; board for SOMNIA, cancel that, board for home, and wait for the arrival.

After each of the ten steps that should save nothing the profile file must be unchanged. After each of the eight that save, only the travel record may differ, it must be exactly what the fixture names, every clock reading must have been taken during the run, and the change must be one boarding, one cancellation or one arrival of the one rider. An arrival must be saved no sooner than twelve seconds after its boarding, and a cancellation before that. A key that reaches the app while none is sent stops the run. `tests/packaged_ride_source_smoke.py` runs the same keys on the source scene, where the keyboard focus can be read after every step, and `tests/test_packaged_ride_expect.py` holds seven unit tests for the comparison.

**What it found.** On the cancellation review the keyboard rested on nothing: the ticket button that opened the screen was gone, and Tab started again from the top bar, eight presses from **Confirm journey cancellation**, while the train ran its twelve seconds. The source check showed that before any change (pull request 166, first run). The screen now opens with the keyboard on its first button, as the shared panels do; that presses nothing. A second Enter therefore confirms the cancellation, and **Keep journey** is one Tab on. Whether the keyboard should rest on **Keep journey** instead is the owner's to say; it is one line in `_confirm_travel_cancel`.

Outside the repository the packaged run was tried against a stand-in for the app, the X server, xdotool and the clock together: the clean run passed and each of 29 planted faults stopped it. That says nothing about the real app. The hosted runs on the real packages are recorded in pull request 166.

Limits. Hosted Linux x64 and ARM64 with a virtual display; no pointer, screen reader, installer or signature, and no person rides. Only the traveler called You is moved; June, Kit and Moss must stay where they are. The first boarding creates the profile file, so its other parts have nothing to be compared with. The three keys from a boarding to its cancellation have twelve seconds between them; a runner too slow for that would fail the cancellation step, which says how long it took. Packaged Windows and macOS are not covered, and none of this is a hands-on install.

### The mall floor, furnished

The walkable floor behind **Local floor** was a bare board of coloured tiles. It now has back walls with tall windows, low cut-away edges with doorways in front, a tint for each room and something on every tile that cannot be walked on: shop fronts with lit windows, a clothes rail, a till and shelves in the Storefront; cabinets in the Arcade; file drawers in the Archive; ferns in the Greenhouse; an escalator, benches, two blossom trees and a round fountain with a directory post in the Atrium; a ticket gate, a lift and a timetable at Transit; a desk and parcels at Customer Service; four small homes at the Residences; and an arch on a step outside the Passage Gate. The furniture follows the Electron mall, which fills the same tiles. The walker is a small person. `src/floor_art.gd` draws all of it by code.

Only the picture changed. The tiles that can be walked on, the rooms, what each opens and the keys are as they were, and the Greenhouse and the Passage Gate do nothing new. Six free tiles behind the arcade fronts and the ticket gate, and the front corner behind two of the homes, could never be walked to and still cannot. The signs hang on the walls and beside the floor. None covers the middle of a tile one can walk on, where five did before, and none hides the walker; a line leads from the Atrium's and Customer Service's signs to their places. Screens, windows, water and the timetable are decoration and show nothing real. The picture is made again only when the walker moves or something on it changes, and a frame at rest takes about 32 drawing calls.

`tests/mall_floor_x11_smoke.py` draws the floor on a real X11 display at three sizes. It checks that furniture is listed for exactly the closed tiles, that the floor and its signs stay in view without overlapping, that each sign hangs by something of its own room or has an unbroken line to it, covers the middle of no walkable tile and at most a quarter of any, and opens its room, that a click on the middle or near an edge of each tile leads there, except the few places near an edge where a sign hangs, and one beside the floor does nothing, that the pools of light end where the room does, and that a frame stays within 80 drawing calls. On every tile that can be reached the walker must be visible: at least nine tenths of them in the open and where a room is entered, at least four tenths behind something tall. At one size each thing is left out of the picture once, and what changes must be on its tile; the ground of closed tiles must be darker; and no two kinds of thing may look alike. Low effects must leave a plain night, and the floor must hold still for a second and a half with motion allowed.

Limits. As for the map: software drawing on Linux X11 and screenshots, no hardware and no other viewers.

### A SOMNIA outpost planned and its follow-up run in the packaged Linux app with real X11 keys

`tests/packaged_somnia_linux.py` starts the packaged Linux app as shipped, on a data folder of its own, and sends it the 254 key presses of `tests/fixtures/packaged-somnia.json` through X11. First start: the first sixteen steps of the work rehearsal queue an offline sample for June, approve it and run it. Then the SOMNIA outpost planner is opened; the seed `mint` is typed, previewed and applied; June's list of rooms is opened with Enter, Down moves to the first room and Enter chooses it, and **Save room assignment for June** saves the plan; Kit gets the second room the same way; and on the collaboration board **Prepare Arcade QA after #1** is pressed, Kit is chosen, and the follow-up is approved for queueing. The window is asked to close. Second start: the board lists June's task and Kit's follow-up, which it can only do by reading what the first start saved; the follow-up is opened from there, approved and run; then the seed `pale` is typed and previewed, the planner warns that the room plans will be cleared, and **Replace layout and clear assignments** is pressed. A third start and close send no key.

After every one of the 69 steps the whole saved profile must be what `tests/packaged_somnia_expect.py` works out, and no other file may appear beside it. The 61 steps that should save nothing must leave the file byte for byte: opening a list, moving in it and choosing a room save nothing, and a preview saves nothing. Of the eight that save, a seed may change only the outpost record, to that seed with no room plans; a plan may add only that crew member's room, and the room is placed again from the seed by the planner's own rule in Python, not read back from the app; the follow-up must be Kit's, queued after task 1, with no note and no result, so nothing of June's task is in it; running it must finish task 2 and touch no plan; and the second seed must clear both plans and leave both tasks as they were. Every time saved must have been taken during the run. `tests/packaged_somnia_source_smoke.py` runs the same keys on the source scene, where the keyboard focus, the screen's title and the status line can be read after every step, and `tests/test_packaged_somnia_expect.py` holds thirteen unit tests for the arithmetic and the fixture.

**What it found.** Nothing to fix: the source scene and both packaged apps passed on the first hosted run (pull request 168). Two things a keyboard user meets on the way are worth knowing. Every SOMNIA screen opens with the keyboard resting on nothing, eight Tab presses from its first control, as the task screens do; the journey counts those presses and does not change them. And the note box of a field site is not written in here. An open draft from another session reports that Tab types a tab into a text box instead of leaving it, which would keep the Save button under the box out of the keyboard's reach, and changes that for every text box. This rehearsal did not try the box and leaves it to that draft.

Outside the repository the source check was run against a stand-in for the engine: the clean run passed and each of 25 planted faults stopped it, among them a plan saved when a room was only chosen, a follow-up given to June, a follow-up carrying the first task's result, a seed that kept the old plans, and a time from before the run. That says nothing about the real app. The packaged run reuses the work rehearsal's handling of the app, its keys and its closing unchanged, with this journey's expectations. The hosted runs on the real packages are recorded in pull request 168.

Limits. Hosted Linux x64 and ARM64 with a virtual display; no pointer, model, screen reader, installer or signature, and no person plans a room. Only June and Kit get rooms and only the bundled offline sample is run; the local-model follow-up, custom crew and Moss are not part of it. Packaged Windows and macOS are not covered, and none of this is a hands-on install.

### An AFTERHOURS handoff blocked, withdrawn, sent again and followed up in the packaged Linux app with real X11 keys

`tests/packaged_afterhours_linux.py` starts the packaged Linux app as shipped, on a data folder of its own, and sends it the 256 key presses of `tests/fixtures/packaged-afterhours.json` through X11. First start: the first twenty-nine steps of the work rehearsal queue an offline sample for June, approve and run it, link it in Research and hand it to Engineering. Then **Assign crew to departments** is opened; June's list is opened with Enter, Down moves to Creative and Enter chooses it, and **Save June’s department** saves the move. The handoff no longer matches its source. Engineering is opened and the keys go to where **Acknowledge receipt #1** would be, two presses back from the end of the screen; Enter is pressed there. The window is asked to close. Second start: the keys go to the same place in Engineering without pressing; Research presses **Withdraw pending handoff #1**; Creative, which now lists June's linked task, prepares the handoff again, chooses Engineering and confirms it; Engineering presses **Acknowledge receipt #1**, then **Prepare Arcade follow-up for #1…**, chooses Kit and confirms the queueing; and **Open follow-up #2** leads to its approval and run. A third start and close send no key.

After every one of the 83 steps the whole saved profile must be what `tests/packaged_afterhours_expect.py` works out, and no other file may appear beside it. The 73 steps that should save nothing must leave the file byte for byte, and that is how the block is seen from outside the app: the Enter pressed where a receipt would be must leave the handoff pending and the file as it was. Of the ten that save, the move may change June's place and nothing of the handoff or the link; the withdrawal may remove the handoff and nothing else; the second handoff must name Creative as its source, be pending, and carry the same hash of the task and its result as the first; the receipt must carry a time taken during the run; the follow-up must be Kit's, queued after task 1 with no note and no result, and written in one save with the handoff's note of it and its link; and running it must finish task 2 and leave the ledger alone. The same file holds the ledger's rule, that a handoff counts only while its task's crew member is in the department that sent it, so a fixture asking for a receipt or a follow-up against that rule is refused before the app is asked anything. `tests/packaged_afterhours_source_smoke.py` runs the same keys on the source scene, where the keyboard focus, the screen's title and the status line can be read after every step: there the button found where a receipt would be is **Save department brief**, and pressing it reports a brief saved, an empty one, which changes nothing in the file. `tests/test_packaged_afterhours_expect.py` holds nineteen unit tests for the rules and the fixture.

**What it found.** Nothing to fix: the source scene and both packaged apps passed on the first hosted run (pull request 170). Three things a keyboard user meets on the way are worth knowing. A department's screen has the brief's text box near its top, so this journey reaches every button from the end of the screen with Shift+Tab and never enters the box; whether Tab leaves that box is the subject of another session's open draft, and was not tried here. A blocked handoff is told only by the words "source changed or unlinked" on its row and by the missing button: nothing says which crew member moved or where. And the withdrawal stays with the department that sent the handoff even after that department has lost the task, while the second handoff has to be made from the department the task went to; the journey follows that and does not judge it.

Outside the repository the source check was run against a stand-in for the engine: the clean run passed and each of 42 planted faults stopped it at the step that carried it, among them a receipt saved while blocked, a move that dropped the handoff, a withdrawal that dropped the link, a second handoff still naming Research, a follow-up given to June, and a time from before the run. That says nothing about the real app. The SOMNIA stage, source check and packaged steps now take a journey's word, fixture and rule, and this journey gives its own instead of copying them; the SOMNIA journey passed again unchanged on the same hosted run.

Hosted results, on the exact head `7c41531` of pull request 170, all twelve checks: the Godot export with both source checks, the second machine, the five packaged jobs (Windows x64, Linux x64, Linux ARM64, macOS Intel, macOS Apple Silicon) and the five Electron jobs. Both packaged Linux jobs printed `GODOT_PACKAGED_AFTERHOURS_OK {"keys": 256, "saves": 10, "starts": 3, "handoff": "creative to engineering", "tasks": 2, "finished": 2}`. One Electron job on the Apple Silicon Mac was cancelled by GitHub before any step ran, for want of a runner, and passed on its one re-run. Merging that pull request also merged pull request 168, the SOMNIA journey above, whose commits it carried; 168's own head had passed eleven checks and never got an Apple Silicon runner for the twelfth.

Limits. Hosted Linux x64 and ARM64 with a virtual display; no pointer, model, screen reader, installer or signature, and no person moves a crew member. Only June is moved, only to Creative, and only the bundled offline sample is handed over and followed up; model work, custom crew, a brief with words in it and the operations report after a block are not part of it. Packaged Windows and macOS are not covered, and none of this is a hands-on install.

Next actionable step for real keys: the packaged Windows app, which so far is sent only the first rehearsal's keys (`tests/packaged_keys_windows.py`); the work, POOLNET, train, SOMNIA and AFTERHOURS journeys have not been tried there. ABYSSAL, DEAD SIGNAL, the clipboard, the packaged macOS keys and Tab in text boxes are in another session's open draft (pull request 152) and are left to it. What is left of the release baseline is the owner's, unchanged: hands-on installs on each system, signing and notarization, and the threat review.

### The work, SOMNIA and AFTERHOURS journeys in the packaged Windows x64 app with real keys

The section above named this as the next step. `tests/packaged_work_windows.py` runs in the Windows x64 `packaged-smoke` job, after the first Windows rehearsal, against the archive that job extracted. It carries three journeys through the packaged app, each on folders of its own, with the key lists and the rules the Linux runs use and nothing of its own about what the app should save:

- the work journey (`tests/fixtures/packaged-work.json`, 58 steps, 209 presses): an offline sample queued, approved, run, linked in Research and handed to Engineering, two made-up outpost days, and after a restart the receipt, the saved operations report and a third day;
- the SOMNIA journey (`packaged-somnia.json`, 69 steps, 254 presses): a typed seed, a room for June and for Kit, each chosen from a list with Enter, Down and Enter, a follow-up queued for Kit, and after a restart that follow-up run and a second seed;
- the AFTERHOURS journey (`packaged-afterhours.json`, 83 steps, 256 presses): the handoff blocked when June is moved, withdrawn, sent again, acknowledged and followed up, as told in the section above.

Each journey has a first start, a second start that can do its part only from what the first one saved, and a third start that is closed with no key. After every step the whole saved profile must be what the journey's rule works out (`packaged_work_expect.py`, `packaged_somnia_expect.py`, `packaged_afterhours_expect.py`), so a step that saves nothing must leave the file byte for byte and a step that saves may change its own part only. The work journey's report must be one file with exactly the expected text. Each start and each close must leave the profile as it was; asked to close with `WM_CLOSE`, the app must end with status 0 and release its writer lease; and its log must hold no error. The job fails unless the run prints `GODOT_PACKAGED_WORK_WINDOWS_OK` with 209 keys, 8 saves, 3 starts and one report, `GODOT_PACKAGED_SOMNIA_WINDOWS_OK` with 254 keys, 8 saves and 3 starts, and `GODOT_PACKAGED_AFTERHOURS_WINDOWS_OK` with 256 keys, 10 saves and 3 starts.

Four things differ from the Linux runs.

- Nothing listens on the app's window, as in the first Windows rehearsal. Before every press one of the app's windows must have the keyboard and Shift, Control, Alt and the Windows keys must all be up, and after a step's presses one of the app's windows must still have it; a step that cannot meet that fails as "not sent as named", a fault of the rehearsal. That a key arrived is shown only by what the app then saved, which here is every step's whole profile.
- The app is given one folder for its data (`APPDATA`) and another for caches (`LOCALAPPDATA`). The first is held to the Linux rule, that no file may appear beside the profile but the one report; the engine names its own folder there `Godot` where Linux has `godot`, and `check_beside` is now told which. The Linux runs still name `godot` and are not shown a folder called `Godot` as the engine's own. The second folder is the engine's and the graphics driver's: it is not read, its top names are printed on each last line, and neither a profile nor a report may be in it.
- The profile is read through a handle that shares reading, writing and deleting, as before. A profile found missing is also read again, for up to two seconds, before a step is failed for it, in case a read falls between the old file going and the new one arriving while the app renames. That is a precaution; it has not been seen to happen.
- The desktop's clock must be on UTC, and the run refuses to start otherwise. The Workbench writes the time of each queued and finished task as the desktop's local time with no zone (`Time.get_datetime_string_from_system()` in `src/workbench.gd`), and the rules read those times as UTC; the Linux runs set `TZ=UTC` for the same reason. For a person this means the saved event times are local times that do not say so. Nothing was changed about that here.

The parts that need no Windows have 15 unit tests in `tests/test_packaged_work_windows.py`, run in the `export` job. Every key of the three lists can be pressed, and a typed letter is that letter's own key. The run refuses anything but a Windows desktop named disposable, an unknown or repeated journey, and a clock off UTC. And the run's own steps are tried against a made-up app of five steps on a pretend desktop: a clean journey reaches its last line and removes its folders; a profile missing for a moment is read again; fifteen things the app could get wrong each stop the journey at their step with their own message (a save where none belongs, a profile that vanishes, another value saved, one save counted twice, nothing saved, a file left beside the profile, a profile in the cache folder, an app that ends by itself, a start that rewrites the profile, no window, a close request that cannot be sent, an app that will not close, a wrong exit status, a lease left behind, a close that rewrites the profile); four things the desktop could get wrong are told as the rehearsal's fault; and an error in the app's log fails a journey that saved everything. Outside the repository, five faults planted in the run itself (no look beside the profile, no second read, two checks that always pass, no look at who has the keyboard) each failed those tests. All of that shows the run's own logic and nothing about the app or about Windows.

This section was written with the code, before its first hosted run. That run (pull request 172, commit `31adcfe`) printed all three lines with those counts on its first try, with an empty list of cache names each time, and found nothing to change in the app or in the run. The three journeys took 74, 88 and 100 seconds there, and the whole Windows job 6 minutes 44 seconds where it had taken 2 minutes 12.

Limits. One hosted Windows x64 runner, with whatever graphics that runner has. The keyboard focus, the screen's title and the status line are read on the source scene by the three `*_source_smoke.py` files, not here; pictures of the screen are kept for a person in the artifact `packaged-keys-shots-windows`, and the test does not read them. No pointer, model, screen reader, installer or signature is exercised, no person pressed these keys, and none of this is a hands-on install. POOLNET and the train ride are in the next section.

Next actionable step for real keys: POOLNET and the train ride in the packaged Windows app, whose rules have another shape (`packaged_poolnet_expect.py`, `packaged_ride_expect.py`); the next section adds them.

### POOLNET and a train ride in the packaged Windows x64 app with real keys

The section above named this as the next step. `tests/packaged_clock_windows.py` runs in the Windows x64 `packaged-smoke` job after the three journeys above, against the same extracted archive. It carries two more journeys through the packaged app, each on folders of its own, with the key lists and the rules the Linux runs use and nothing of its own about what the app should save:

- POOLNET (`tests/fixtures/packaged-poolnet.json`, 31 steps, 80 presses): the ventilation volume raised and saved, a focus session started, `tide pool` typed in the writing room and saved, the session ended early, and after a restart the volume raised again, a second session started and ` dusk` typed at the end of the saved draft, as told in "POOLNET opened and used in the packaged Linux app with real X11 keys";
- the train (`packaged-ride.json`, 18 steps, 17 presses): boarded, cancelled, boarded again and ridden to its stop, and after a restart a second line boarded and cancelled and the ride home taken, as told in "A train boarded, cancelled and ridden in the packaged Linux app with real X11 keys".

Each journey has a first start and a second start that can do its part only from what the first one saved. Up to its first save the app must have written no profile. A step the fixture gives no save is watched for 0.8 seconds and must leave the profile file byte for byte, and what is on disk must be what the fixture names for that step. A step that saves must change its own part of the profile and no other, to exactly what the fixture names, with every clock reading taken during the run, and by exactly one step: one session started or ended, one boarding, one cancellation or one arrival of the one rider (`packaged_poolnet_expect.py`, `packaged_ride_expect.py`). An arrival is waited for with no key sent, for up to 24 seconds, and the travel record itself must show it saved no sooner than twelve seconds after its boarding and a cancellation before that. Each start and each close must leave the profile as it was; asked to close with `WM_CLOSE`, the app must end with status 0 and release its writer lease; and its log must hold no error. The job fails unless the run prints `GODOT_PACKAGED_POOLNET_WINDOWS_OK` with 80 keys, 7 saves and 2 starts, and `GODOT_PACKAGED_RIDE_WINDOWS_OK` with 17 keys, 8 saves and 2 starts.

The app, its two folders, its starts, its keys and its closing are those of the section above; `packaged_work_windows.py` now takes a table of journeys and a kind of step from the file that calls it, and its own three journeys run as before. Four things differ from the Linux runs of these two journeys.

- Nothing listens on the app's window. On Linux a key that reaches the app while none is sent stops the ride; here a waiting step cannot show that. That a key arrived is shown only by what the app then saved.
- The End key, which puts the caret after the saved draft, is new to the Windows key table (`packaged_keys_windows.py`): it is sent as the key beside the letters and not the number pad's. A typed letter is that letter's own key and a typed space the space bar.
- The cache folder (`LOCALAPPDATA`) is the engine's and the graphics driver's, as above: it is not read, and its top names are printed on each last line. No file beside the profile is looked for, on Linux or here, for these two journeys.
- The desktop's clock may be on any zone. These rules read the device clock's own count of seconds, not a written local time, so the refusal the three journeys above make is not made here.

The Windows entry of `packaged-smoke` may now run for fifteen minutes, where every entry had ten; the other four keep ten. Three journeys took it to 6 minutes 44 seconds, and these two wait out two twelve-second rides and watch thirty-four steps for 0.8 seconds each besides. That is how long the job may take before GitHub stops it. No check waits longer or accepts more than it did.

The parts that need no Windows have 14 unit tests in `tests/test_packaged_clock_windows.py`, run in the `export` job. Every key of both lists can be pressed, End is the key beside the letters, and a waiting step presses nothing. The run takes only its own two journeys. Its steps are tried against a made-up app of seven steps on a pretend desktop, one of which the app takes by itself after a moment: a clean journey reaches its last line; POOLNET is given its readings in whole seconds; a waiting step is given twice the ride and a pressed one the usual patience; nine things the app could get wrong each stop the journey at their step with their own message (a save where none belongs, a profile that vanishes, nothing saved, one save counted twice, a second part changed with the first, an arrival that never comes, an arrival four steps on, an app that ends by itself, a close that rewrites the profile); a step late after a boarding says how long after; and a fixture that disagrees with the disk is told at a step that saves nothing. The 15 tests of the three journeys above still pass on the changed file. Outside the repository, six faults planted in the run itself (four checks that always pass, readings handed over as fractions for POOLNET, a wait cut to a twentieth of a second) each failed those tests; the last of them passed until a test was written for it. All of that shows the run's own logic and nothing about the app or about Windows.

This section was written with the code, before its first hosted run. The pull request that adds it says what that run printed and anything it found.

Limits. One hosted Windows x64 runner, with whatever graphics that runner has. The keyboard focus and the screen are read on the source scene by `packaged_poolnet_source_smoke.py` and `packaged_ride_source_smoke.py`, not here; pictures are kept for a person in the artifact `packaged-keys-shots-windows`, and the test does not read them. The Play button is never pressed and no sound is listened for. Only the traveler called You is moved. The three keys from a boarding to its cancellation have twelve seconds between them; a runner too slow for that would fail the cancellation step, which says how long it took. No pointer, screen reader, installer or signature is exercised, no person pressed these keys, and none of this is a hands-on install.

Next actionable step for real keys: the five journeys the packaged Linux apps are sent now run in the packaged Windows app too. What is left for real keys is in another session's open draft (pull request 152) and is left to it: ABYSSAL, DEAD SIGNAL, the clipboard, the packaged macOS keys and Tab in text boxes. What is left of the release baseline is the owner's, unchanged: hands-on installs on each system, signing and notarization, and the threat review.

### What POOLNET costs at rest in the packaged Linux app

Row 12 still named "the same measurement in a packaged app". `tests/poolnet_load_sample.py` measures the source scene on a debug engine capped at 60 frames a second, where a script holds each state and counts the frames drawn. `tests/packaged_poolnet_rest.py` now reads the app as shipped: the release build from the archive, in a window on the runner's virtual display, with no cap, in the `packaged-smoke` job for Linux x64 and Linux ARM64, after the POOLNET journey and on a data folder of its own.

One process is taken through five states with real X11 keys, the first ten steps and 31 presses of `tests/fixtures/packaged-poolnet.json`, which are the keys the POOLNET journey sends: the mall as it starts, the World Directory, the sanctuary at rest, a focus session counting on screen, and the writing room at rest with that session still running. Each state is left alone for a second and then read from `/proc` three times, two seconds a time: processor time, split into the software drawing threads and everything else, and resident memory. The middle reading is printed with the lowest and the highest.

Every number is printed and none is judged by its size, because the numbers belong to the machine. One thing is judged, because it compares two readings of one process on one machine: each of the three POOLNET states at rest must use less than half the processor time the mall used. The source measurement above found a room at rest costing nearly as much as the busy mall before POOLNET was changed to draw only when something on it changes, and under a tenth of it after; a shipped build in which that change did not hold would fail here. A mall that used no processor time at all fails too, because then nothing was compared. The run also fails if a key is not delivered as named, if the volume or the session is not saved, if any other step or a state held still writes the profile, if the app ends by itself, does not close when its window is asked to, leaves its writer lease, or prints an error.

The parts that need no app have seven unit tests in `tests/test_packaged_poolnet_rest.py`, run in the `export` job: the route is the fixture's own first keys and ends in the writing room with nothing typed; the table gives the middle, the lowest and the highest; rooms well under the mall have nothing against them; a room at half the mall or more is named, each of the three in turn, and one just under half is not; a mall that used nothing is a problem of its own; and anything but Linux with a display and an app is refused. Outside the repository, five faults planted in the judging (a looser comparison, no look at an idle mall, one room left out, the highest reading in place of the middle, one step too many on the route) each failed those tests; the third passed until the test named the three rooms itself. The keys, the starting and the closing are `packaged_work_linux.py`'s and the reading is `poolnet_load_sample.py`'s, both unchanged.

First hosted run (pull request 174, head `1cbda6b`, merged as `2b9b759` after all 12 checks passed). Both packaged Linux jobs passed, each with 31 keys, five states and three readings a state. Processor time is percent of one core, the middle of three readings; resident memory is in MiB.

| Runner | Mall | Directory | Sanctuary | Counting | Writing | Resident memory, lowest to highest state |
| --- | --- | --- | --- | --- | --- | --- |
| Linux x64 | 303.8 | 306.2 | 7.5 | 11.5 | 11.5 | 292.5 to 299.5 |
| Linux ARM64 | 331.7 | 323.8 | 8.0 | 14.5 | 14.0 | 290.9 to 291.7 |

Each POOLNET state at rest used under a twentieth of what the mall used in the same process. Of the mall's time, about 22 percent of one core on x64 and 20 on ARM64 was the application and the rest the software drawing threads; at rest the application used 3 to 4. Nothing had to be changed in the app. The full tables, with the lowest and highest readings, are in pull request 174's description.

Limits. What the system says the process used, and nothing about what was drawn: frames cannot be counted from outside the packaged app, so a room that draws often but cheaply would pass, and the source measurement remains the one that counts frames. The section "How often the packaged Linux apps draw their window at rest", below, has since counted what the app puts on its window. One process a run, six seconds a state. Software drawing on a hosted runner's virtual display with no graphics card, where most of the mall's cost is drawing; on a computer with a graphics card the share saved is unknown. Half is a wide mark, chosen before any packaged reading was seen. The sound is never played. The packaged Windows and macOS apps, a battery and a Raspberry Pi are not measured, and none of this is a hands-on install.

Next actionable step, taken below, in the section on the packaged Windows x64 app: the same reading in the packaged Windows app. Real keys on the Mac, CROSSROADS writing by keys, ABYSSAL, DEAD SIGNAL, the clipboard and Tab in text boxes are in another session's open draft (pull request 152) and are left to it. What is left of the release baseline is the owner's, unchanged: hands-on installs on each system, signing and notarization, and the threat review.

### The seven worlds, painted again

The pictures of the worlds the train goes to were flat drawings of a few boxes, stretched to the shape of the window. Six are now rooms or places in the isometric style of the map: a glazed saloon with seats and a desk for ETERNAL TRANSIT, an office at midnight for AFTERHOURS, a hall of equipment racks with one old terminal for DEAD SIGNAL, a closed depot under a low sun for CROSSROADS, an archive reading room under the sea for ABYSSAL and a tiled pool hall for POOLNET. SOMNIA keeps its three islands, now with a glasshouse, a two-story house and a lookout. All are original and drawn by code in `src/world_art.gd`. They are enlarged evenly, so nothing is stretched, and a frame takes two or three drawing calls.

The old pictures lit four screens in AFTERHOURS and 28 rack lights and six lines of text in DEAD SIGNAL, and lines on three consoles in ABYSSAL. The green screens of AFTERHOURS and DEAD SIGNAL stay, as the project owner decided: four plain screens that are alike, six lines on the terminal and a light on each shelf of the racks. They are decoration. They never change and stand for no agent, task or session. The consoles of ABYSSAL are gone. On a ride only what is outside ETERNAL TRANSIT's window moves, one step a second as before and not at all with Reduce motion. The step comes from how long the program has been running, not from the ride, so it does not show how far the ride has come; the panel's countdown does. The list in SOMNIA is still the real outpost, and shows each room's whole name where it used to stop after 13 letters. None of the new details is lore.

`tests/worlds_x11_smoke.py` draws the pictures on a real X11 display at three sizes. It checks that each world has a picture unlike the others with its exact name whole on a plate, that each room stands whole in the window, that nothing moves except what is outside the train's window on a ride, that low effects take away SOMNIA's clouds and nothing else, that every room of six generated outposts is listed by its whole name in its place, that the four screens of AFTERHOURS are lit, plain and alike, that DEAD SIGNAL's terminal has its six lines and its racks their lights, and that the sun of CROSSROADS is round.

Limits. As for the map: software drawing on Linux X11 and screenshots, no hardware and no other viewers. Electron and the 3D preview are unchanged.

### The Service Concourse, painted again

The proposed Service Concourse is drawn in the style of the map, the mall floor and the worlds. It is still a proposal and not canon: its words, its three zones, its fifteen pieces, where each stands and what can be walked on are unchanged. `src/concourse_art.gd` draws each piece by its id: concrete and tiled walls with their thickness, lamps whose light ends where the wall or the floor does, a directory with twelve rows, slatted benches, raised dots on the tactile strip, and a track bed that runs into the dark. The walker and the mark on the floor are those of the mall. A frame takes five drawing calls.

The four signs used to lie over the walls, and in a small window over the corridor. They now hang above the walls, clear of every floor cell and of each other, with a line from each to what it names. Only the height at which a sign's line ends changed in `data/concourse.json`. In a window smaller than the project's own 1184 by 760 a line one unit wide is thinner than a pixel and could vanish, so `src/brush.gd` now paints no line, and no rim of a sign's plate, thinner than one pixel of the window. The lines of the map, the mall floor and the worlds and the plates of the worlds gain from it too.

`tests/concourse_x11_smoke.py` looks at the picture on a real X11 display at three sizes: every floor cell in view, the exact words on plates that cover no floor and no other sign, an unbroken line from each sign to what it names, and a closed frame round each sign that can be read, also in five windows below the project's size, a floor in every cell, the edge of the cut-away ceiling along every wall, a lit tube in each of the four places, every piece visible where the data puts it, the walker visible on all 162 cells, no movement by itself, and clicks on every sign, every cell and the void.

Limits. As for the map: software drawing on Linux X11 and screenshots, no hardware and no other viewers. No person has walked it.

### What POOLNET costs at rest in the packaged Windows x64 app

The section on the packaged Linux app, above the worlds' pictures, measured the two packaged Linux apps and named the packaged Windows app as next. `tests/packaged_poolnet_rest_windows.py` now takes the same reading there, in the `packaged-smoke` job for Windows x64, after the five real-key journeys and on folders of its own.

The route, the five states, the three readings a state and the one judged rule are `tests/packaged_poolnet_rest.py`'s own and are not written a second time: the mall as it starts, the World Directory, the sanctuary at rest, a focus session counting on screen, and the writing room at rest with that session still running; each POOLNET state at rest must use less than half the processor time the mall used in the same process, and a mall that used none fails. Every number is printed before that is judged.

What differs is where the numbers come from. Linux reads `/proc`. Here Windows is asked, on a handle opened on the app's process for reading only: `GetProcessTimes` for the processor time used so far, in the kernel and outside it, on all threads together, and `K32GetProcessMemoryInfo` for the working set and the private bytes. The threads are not read one by one, so the time is not split into drawing and everything else as it is on Linux.

The app, its folders, its start, its keys and its closing are `tests/packaged_work_windows.py`'s, and every step is held to `tests/packaged_clock_windows.py`'s POOLNET rules, which the Linux measurement does not apply: a step that saves must save exactly what the fixture says, and any other step must leave the profile byte for byte. A state held still must not write the profile, the close must end the app by itself with its writer lease released, and the log must hold no error.

The parts that need no app have 15 unit tests in `tests/test_packaged_poolnet_rest_windows.py`, run in the `export` job: every key on the route is one the Windows driver can press; a Windows time's two halves are one number; processor time is kernel and user time together; memory is the working set and the private bytes, read from a structure of the size Windows uses; the process is opened for reading only; a reading divides by the time that really passed; the mall is read first and each state right after the step that leads to it; a held state that writes the profile, a failed step, a refused reading and a process that cannot be opened each stop the run with the handle shut and the app ended; the table gives the middle, the lowest and the highest, and every state is printed with them; the Linux rule judges the Windows table; and anything but a disposable Windows desktop with one app is refused. Outside the repository, eleven faults planted in the file each failed those tests.

First hosted run (pull request 175, head `f6a0e24`). The step passed on its first run, in 52 seconds, with 31 keys, two saves, five states and three readings a state, so the three Windows calls did what they were written to do and nothing had to be changed. Processor time is percent of one core, the middle of three readings, with the lowest and highest beside it; memory is in MiB.

| State | Processor time | Working set | Private bytes |
| --- | --- | --- | --- |
| Mall | 141.4 (139.1 to 145.3) | 189.2 | 140.1 |
| Directory | 178.1 (177.3 to 195.3) | 192.2 | 143.2 |
| Sanctuary | 6.2 (3.1 to 7.0) | 192.1 | 143.2 |
| Counting | 12.5 (4.7 to 12.5) | 193.6 | 145.1 |
| Writing | 12.5 (8.6 to 13.3) | 193.1 | 143.2 |

Each POOLNET state at rest used under a tenth of what the mall used in the same process, and memory stayed within five MiB across the five states. The whole Windows job took 7 minutes 38 seconds of its fifteen. On that head 11 of the 12 checks passed; GitHub cancelled the twelfth, the packaged Apple Silicon job, before any of its steps ran, for want of a runner, and cancelled its one re-run the same way, so that commit is covered by the full run of the pull request that adds the section below, which is built on top of it.

Limits. What Windows says the process used, and nothing about what was drawn. One process a run, six seconds a state, on a hosted runner's desktop with whatever draws for the app there; no graphics card is known to be present. Windows counts processor time in steps of about a sixtieth of a second, so a state that uses very little reads coarsely. Half is the Linux mark, chosen before any packaged reading was seen. Working set and private bytes are not the same quantities as Linux's resident and anonymous memory, so the memory columns are not to be compared across systems. The sound is never played. The packaged macOS app, a battery and a Raspberry Pi are not measured, and none of this is a hands-on install.

Next actionable step, taken in the section below: the roadmap's next world item, a made crew member's work, in the packaged apps. The packaged macOS app takes no real keys on main; another session's open draft (pull request 152) has them, and this reading could follow there once that lands. What is left of the release baseline is the owner's, unchanged: hands-on installs on each system, signing and notarization, and the threat review.

### A made crew member put to work in the packaged Linux and Windows apps with real keys

The roadmap names AFTERHOURS evidence with a custom traveler as the next world item. On main a made traveler's sample, department and handoff are checked on the source only, and every real-key journey in a packaged app uses June, Kit and Moss. This journey makes a traveler with the keyboard and carries that traveler through the same screens a person would use.

`tests/fixtures/packaged-crew.json` lists it: 97 steps, 302 key presses and 12 saves, in two runs with a restart between them. First run: Crew Quarters · Local Identities is opened from the World Directory, a name is typed and the traveler made; Crew Permissions is opened and the traveler's switch for the offline Arcade sample turned on with Enter, and no other switch; Command Mode queues a sample for the traveler, chosen from the task form's crew list with Enter, Down and Enter, and it is opened, approved and run; AFTERHOURS places the traveler, who starts in no department, in Research from the traveler's own list; Research links the task and hands it to Engineering. Second run: three letters are added at the end of the traveler's name and the name saved; a second sample is queued under the new name; Engineering acknowledges the handoff; the sample switch is turned off; and on the second task's page the keys go to where the approval would be and Enter is pressed there. A third run is opened and closed with no key.

`tests/packaged_crew_expect.py` works out the whole profile after each saving step, and a step that saves nothing must leave the file byte for byte. The traveler's identity is drawn at random by the app. It is read once, where the traveler is made, checked for its shape, and required unchanged from then on, so every later record must name the traveler by that identity and never by name. That is what the new name is held to: it must change one word of the roster and nothing of the task, the link, the handoff or the permission, and the handoff signed before the new name must still be acknowledged after it. A new traveler must be saved as a name and an identity only. Turning the switch on must write every switch for that traveler with the sample's alone on, add one line to the change log, and leave the built-in crew's record unwritten.

The permission is seen from outside the app twice. Allowed, Enter on the first button of a queued task's page runs the task and saves its result. Taken away, the same eight Tab presses and Enter on the second task's page must leave that task cancelled with no result: the page offers no approval then, so its first button is the one that cancels. The source check reads the button's name in both places. The rule refuses a fixture that asks for anything the app would refuse: a queue or a run without the permission, a link outside the traveler's department, a handoff of an unfinished or unlinked task, a second traveler.

Three checks use the one fixture. `tests/packaged_crew_source_smoke.py` runs it on the source scene in the `export` job, where each step must also leave the keyboard focus, the screen's title and the status line as the fixture says; a made traveler's buttons carry the last eight characters of its identity, which the source stage reads as "its own number" so the fixture can name them. `tests/packaged_crew_linux.py` sends the keys with xdotool to the packaged Linux x64 and ARM64 apps. `tests/packaged_work_windows.py` carries it as a fourth journey in the packaged Windows x64 app. The rule and the fixture have 30 unit tests in `tests/test_packaged_crew_expect.py`.

The two Linux packaged jobs now carry seven journeys and one measurement and took about six and a half minutes of ten before this one, so their limit is twelve minutes; Windows keeps fifteen and macOS ten.

First hosted run, on `bd2a4d7` (pull request 176). Nothing in the journey had to change. The source check printed `GODOT_PACKAGED_CREW_SOURCE_OK` with 302 presses, 12 saves, two tasks, one finished and one cancelled, handed from research to engineering. The packaged Linux x64 and ARM64 apps each printed `GODOT_PACKAGED_CREW_OK` with 302 keys, 12 saves and 3 starts; the journey took 76 and 73 seconds, and the two jobs 7 minutes 56 seconds and 7 minutes 34 seconds of their twelve. The packaged Windows x64 app printed `GODOT_PACKAGED_CREW_WINDOWS_OK` with the same counts and no cache folders left, in 108 seconds; its four work journeys took 6 minutes 15 seconds and the job 10 minutes 57 seconds of fifteen. On that head 10 of the 12 checks passed. GitHub cancelled the two Apple Silicon jobs, the Electron one and the packaged one, before any step ran, for want of a runner; the Electron one was cancelled the same way on its one re-run, as it was on main, and neither was started a third time. The pull request after this one is built on top of it, so its run covers this commit too.

That run also took the Windows POOLNET reading a second time, on another runner: the mall used about 326 percent of one core, against 141 on the first run, the World Directory 349, and POOLNET at rest 6 to 13 as before, with memory between 189 and 195 MiB. The mall's figure moves a great deal from one hosted Windows runner to the next; POOLNET at rest did not.

Limits. Hosted runners and a virtual display or a runner's desktop, not a person. One traveler, one name of small letters, the bundled offline sample only. The traveler gets no chat, no model task, no worker run and no memory, is not hired through HR, sent on a train or given a SOMNIA room, and no follow-up is queued for them. Turning the switch off is checked on a queued task; a task form opened after that is not. The packaged macOS app is not covered, and none of this is a hands-on install.

Next actionable step, taken in the section below: what the limits above leave out of a traveler's working life that a packaged app can show by keys alone, hiring through HR, a train ride and a firing.

### A sub-agent hired, sent to the train, fired and rehired in the packaged apps with real keys

The made traveler of the section above is never hired through HR, never boards a train and is never let go. Those are the three places where a crew member's standing changes what the app must allow, and on main none of them is driven by keys in a packaged app. This journey does all three with one sub-agent.

`tests/fixtures/packaged-staff.json` lists it: 111 steps, 301 key presses and 12 saves, in two runs with a restart between them. First run: Crew Quarters · HR Department is opened from the World Directory, a name is typed, the lead list is opened with Enter and moved one line down to Kit, and the sub-agent is hired; Crew Permissions turns on the sub-agent's switch for the offline Arcade sample; Command Mode queues a sample for the sub-agent, chosen from the task form's crew list, and it is opened, approved and run; a second sample is queued and left; in the World Directory the sub-agent is chosen from the riders' list, boarded for ETERNAL TRANSIT, and the ride is cancelled from its review screen before it arrives; HR opens the sub-agent's review and the firing is confirmed. Second run: HR rehires the sub-agent; a third sample is queued with the same three Down presses in the crew list that reached the sub-agent before; the switch is turned on again; and a fourth sample is queued with the same presses.

`tests/packaged_staff_expect.py` works out the whole profile after each saving step, and a step that saves nothing must leave the file byte for byte. What it holds each step to:

- Hiring saves the sub-agent as a name, a lead, an identity drawn by the app, a standing of active and a first revision, and writes no permission.
- Boarding writes the travel record with you, June, Kit and Moss at home and the sub-agent under way for twelve seconds; cancelling puts the sub-agent back at the departure stop inside those twelve seconds and adds one line to the travel log.
- Firing must do five things in one save: mark the sub-agent inactive under a new revision, erase every switch the sub-agent had, cancel the queued sample with an event that says so, and leave the finished sample, its result and the travel record as they were. The fifth is one line in the permissions change log for the switch that was on; until 23 December 2026 the app wrote none.
- Rehiring must bring back the standing and nothing else. No switch returns. The fixture shows that from outside the app: the three Down presses that chose the sub-agent in the crew list before the firing now come round to June, because the list no longer offers the sub-agent, and the third sample is saved as June's. After the switch is turned on again the same presses choose the sub-agent.

The rule refuses a fixture that asks for anything the app would refuse or that would hide a fault: a queue for the sub-agent without the permission, a firing with a task running, a ride cancelled after it arrived, a rehire of someone on staff, a revision carried over a firing, a permission that survives one.

Three checks use the one fixture. `tests/packaged_staff_source_smoke.py` runs it on the source scene in the `export` job, where each step must also leave the keyboard focus, the screen's title and the status line as the fixture says; the source stage reads which line the lead list and the riders' list rest on, so the fixture can name them. `tests/packaged_staff_linux.py` sends the keys with xdotool to the packaged Linux x64 and ARM64 apps. `tests/packaged_work_windows.py` carries it as a fifth journey in the packaged Windows x64 app. The rule and the fixture have 36 unit tests in `tests/test_packaged_staff_expect.py`, and 35 faults planted in the rule one at a time each fail them.

The Windows packaged job took 10 minutes 57 seconds of fifteen with the journey before this one, so its limit is now twenty minutes. The two Linux jobs took just under eight of twelve and keep twelve; macOS keeps ten.

First hosted runs, on `ca0928f` and then on `df0bf50` after main's new pictures of the worlds were merged in (pull request 177). Nothing in the journey had to change: every Tab count and list press read from the screens' code held, a third Down in the three-line crew list does come round to June, and the boarding, review and cancellation fit inside the ride's twelve seconds. On both heads the source check printed `GODOT_PACKAGED_STAFF_SOURCE_OK` with 301 presses, 12 saves, four tasks, one finished, one cancelled and two queued, and one ride cancelled; the packaged Linux x64 and ARM64 apps each printed `GODOT_PACKAGED_STAFF_OK` with 301 keys, 12 saves and 3 starts; and the packaged Windows x64 app printed `GODOT_PACKAGED_STAFF_WINDOWS_OK` with the same counts and no cache folders left. With eight journeys the two Linux jobs took between 8 minutes 49 seconds and 9 minutes 24 seconds of their twelve. With seven journeys and the measurement the Windows job took 13 minutes 53 seconds and 11 minutes 34 seconds of its twenty; under the old limit of fifteen the first of those would have had about a minute to spare.

On each of those heads 10 of the 12 checks passed. GitHub did not start the two Apple Silicon jobs on either: each was cancelled before any step ran, with the note that no hosted runner took the job, and the Electron one was cancelled the same way on its one re-run. The pull request says how the commit that adds this paragraph fared.

Those two runs took the Windows POOLNET reading a third and fourth time. The mall used about 327 and 238 percent of one core and the World Directory 350 and 280; POOLNET's three states at rest used between 1 and 14.1, and memory stayed between 189 and 197 MiB. Four readings on four runners now put the mall anywhere from 141 to 327 and POOLNET at rest never above 14.1.

Seen while reading the screens, and since corrected: firing took a sub-agent's permissions away without a line in the permissions change log, though turning one switch off by hand writes a line; and a fired sub-agent could still be sent on the train. See "What a firing leaves behind".

Limits. Hosted runners and a virtual display or a runner's desktop, not a person. One sub-agent, one name of small letters, one lead, the bundled offline sample only. In those runs the ride was cancelled, not ridden to its stop; the section below adds a ride that arrives. No task is running when the sub-agent is fired. The sub-agent gets no chat, no model task, no worker run and no memory. The packaged macOS app is not covered, and none of this is a hands-on install.

Next actionable step: ABYSSAL's document and export rehearsal is in another session's open draft (pull request 152), with real keys on the Mac, and is left to it. What is left of the release baseline is the owner's, unchanged: hands-on installs on each system, signing and notarization, and the threat review.

### What the desktop tells a screen reader

Until now nothing checked what a screen reader is given. Asked for the first time, the isometric desktop told it the buttons and labels, but the colony map, the mall floor, the Service Concourse, the pictures of the worlds and the deck of a generated wing were missing altogether: they are painted, and the engine passes on only what has text of its own. Everything scrolled out of view in the side panel was missing too, and most lists said their value but not what it was for ("No room").

- The painted views now speak. The map says which district is chosen and which layers are shown. The mall floor and the concourse say where the walker is going, what Enter does there or which way the nearest room or sign lies, and which arrow keys lead on; this is spoken at each step. A sign that is read is spoken in its own words. Each world's picture is described in a sentence, and SOMNIA's also lists the real rooms of the outpost. The deck of a generated wing is told as the open tiles of each row. `src/spoken.gd` holds what they share. The descriptions say what is drawn, call it a drawing and add no lore.
- The heading of the side panel and the line at the bottom that reports what an action did are spoken when they change. That line now also says when a train to a world has arrived and with whom ("You arrived at SOMNIA."), which until now nothing reported: it could only be seen in the picture and in the World Directory. This is the one change that can be seen. On a ride across the colony the stops pass faster than they can be said, so only the arrival is spoken, and news of a world train waits until then.
- The whole side panel is told, not only the part in view (`src/told_scroll.gd`).
- Every list, number and text field has a name, or a placeholder in plain words, that says what it is for.
- The engine (Godot 4.8) gives a screen reader the rows of a wrapped text box in the wrong order. Where a screen reader is running when a panel is opened, its text boxes therefore run on to the side and are not wrapped.

`tests/screen_reader_x11_smoke.py` asks from outside, as a screen reader does. It runs the source scene on a real X11 display beside a private message bus, answers there as an accessibility desktop (`tests/screen_reader_bus.py`, standard library only) and reads the tree the application offers on every screen of the contrast check and on those the rides and walks lead to (row 5 of the ledger has the count). Every caption, every text of the page and what stands in a text box has to be in it, everything that takes the keyboard has to have a name, and everything painted has to be told: the right district, the right room, the right sign, the right world, and the tiles of the wing's deck. A train across the colony, one to a world and both at once are ridden, and twelve real key presses walk the floor and the concourse; what the application asks to have spoken then is compared word for word. It also reads the source for inputs made without a name or a placeholder, because the screens that hold saved work are not opened here; the last section of this page opens them.

Limits. No screen reader ran, so nothing is known about how Orca, Narrator, NVDA or VoiceOver pronounces, orders or interrupts this, and no blind person has used it. Source scene on Linux X11 with a new profile (the packaged Linux apps have been asked since, on saved work), and not Windows or macOS, where the engine passes the same names on by another route. The nearest room or sign is given as a direction, not as a route around the walls. The map is used with the pointer; by keyboard the list of districts beside it does the same. The time is told but not spoken by itself. A result that repeats the one before it word for word is not spoken again. Names in the source are checked for being there, not for being good. A text box that was already open when a screen reader was started stays wrapped. Electron and the 3D preview are unchanged.

### A sub-agent's train ride, ridden to its stop in the packaged apps

The journey of the section above cancelled the sub-agent's only ride. An arrival is the one thing in that journey's part of the app that no key does: the app's own clock saves it when the ride is due. On main that was checked in a packaged app for You alone, never for someone hired. The staff journey now ends with it.

`tests/fixtures/packaged-staff.json` has seven more steps at the end of its second run, after the fourth sample is queued: 118 steps, 310 key presses and 14 saves in all. The World Directory is opened, the sub-agent is chosen from the riders' list with Enter, four Down presses and Enter, and boards for ETERNAL TRANSIT, with the same keys as the first boarding. Then the last step sends no key. The app must save the arrival by itself. The third run, opened and closed with no key, starts with the sub-agent at that stop and must leave the profile as it found it.

What `tests/packaged_staff_expect.py` now holds those two steps to:

- The second boarding is for a sub-agent who has been fired and rehired and has the sample allowed again, standing at the mall with the first ride's two lines in the travel log. It adds one line and a ride due twelve seconds later, and nobody else moves. Its time may not be earlier than the cancellation before it.
- The arrival is saved no sooner than the ride was due and no more than ten seconds after. It puts the sub-agent at the stop the ticket named, leaves You, June, Kit and Moss at the mall, adds one line to the log, and changes nothing else in the profile: the four tasks, the permissions and the staff file are as they were.
- The finished journey must end with the sub-agent at ETERNAL TRANSIT and a log of exactly four lines: departed, cancelled, departed, arrived.

The rule refuses an arrival for anyone not riding, for the first ride, before the train is due, or long after it; and a second boarding before the rehire, without the permission, or while a ride is under way.

How a step that waits is carried. On the source scene the stage waits for the profile file to change, for up to twice the ride, and the focus, title and status line are then read as after any step: the riders' list must still show the sub-agent and the status line must name the arrival, `wren arrived at ETERNAL TRANSIT.` Before the screen reader work of the section above reached main the app left that line as it was, and the step expected it unchanged. `tests/packaged_staff_linux.py` sends nothing, gives the app twice the ride, and fails if any key reached the app's windows meanwhile. `tests/packaged_work_windows.py` gives the staff journey a desk of its own that allows the same time; on Windows a waiting step cannot show that no key arrived. The source stage change is in `tests/packaged_somnia_stage.gd`, which the SOMNIA, AFTERHOURS, crew and staff journeys share; only a step that says wait takes the new path.

The rule and the fixture have 43 unit tests in `tests/test_packaged_staff_expect.py`, and 20 faults planted one at a time in the new lines of the rule each fail them. Two more unit tests in `tests/test_packaged_work_windows.py` cover the Windows desk's waiting step. All 219 Python unit tests in `tests/` pass.

This adds about fifteen seconds to the source check and to each of the three packaged runs, inside the jobs' present limits.

Hosted results, from the first run of the commit that added the steps (0f0dae9, pull request 180), with nothing changed after it:

- Source scene, in the `export` job: `GODOT_PACKAGED_STAFF_SOURCE_OK` with 310 presses, 14 saves, four tasks (one finished, one cancelled, two queued), one ride cancelled and one finished, the sub-agent at eternal-transit. The focus and status line the fixture expects after the arrival, which had been read from the screens' code, held.
- Packaged Linux x64 and ARM64, real X11 keys: `GODOT_PACKAGED_STAFF_OK` with 310 keys, 14 saves and 3 starts, one ride cancelled and one finished, at eternal-transit. No key reached the app's windows during the wait.
- Packaged Windows x64, real keys on the runner's desktop: `GODOT_PACKAGED_STAFF_WINDOWS_OK` with the same figures. The job took 11 minutes 20 seconds of its twenty with every journey in it.
- All five Electron jobs, the second machine and the packaged Intel Mac job passed on that commit. The packaged Apple Silicon Mac job did not run there: GitHub cancelled it twice, the second time on its one re-run, for want of a runner, before any step started. Both Mac jobs test the same macOS archive.

Those runs were made before the screen reader work of the section above reached main. From the merge with it the fixture's arrival step expects the line that names the arrival; nothing else in the journey changed.

Limits. Hosted runners and a virtual display or a runner's desktop, not a person. One ride of one stop; the sub-agent does not ride on from ETERNAL TRANSIT or come home. No task is running when the sub-agent is fired, because a task is only ever running during a model request, and that waits on another session's draft (pull request 152) and on the owner's consent for anything live. A fired sub-agent can still board; whether that should be so is the owner's call and is left as it is. The packaged macOS app is not covered, and none of this is a hands-on install.

Next actionable step: what is left of the release baseline is the owner's, unchanged: hands-on installs on each system, signing and notarization, and the threat review.

### A community room to walk in

An approved community map used to be a block of small coloured squares in the side panel. It is now a room in the main view, drawn in the style of the mall floor, with the walker of the mall in it. It is walked with the arrow keys, the pointer or the four Move buttons that were there before. Enter on the exit, Escape, the Leave room button or any other panel leaves it, and whatever was on screen before is there again: the map, the mall floor, the Service Concourse, or the train and the world the traveler is in. Only a district chosen from a room opened in the concourse shows the map instead, as choosing one there always does. Walking still saves nothing and touches no journey, permission or task.

A map may now place furniture. With `"schema": 2` it knows eight letters besides wall, floor, start and exit: table, bench, lamp, plant, bookcase, crates, still water and rug. The pieces belong to this build. A map picks and places them, and it cannot bring a picture, name a file or change how a piece behaves; any other letter, schema or key is refused, and so is furniture that shuts the exit off. The review counts the pieces before anything is saved. Maps without furniture are read and saved as before. An older build refuses a furnished map: it does not offer the room and leaves the saved text as it is. The manifest's colour is mixed into quieter ones, so no colour glares or hides the floor. Nobody should have to write JSON to see one, so Bundle Import has "Fill in an example bundle", which puts the example of `WORLD_SDK.md` in the field and installs nothing.

- `tests/community_room_x11_smoke.py` draws rooms on a real X11 display: the example at three sizes, the smallest and the largest map, and twelve maps made by dice. The whole room is in view above its name, a click leads to every place a way leads to and to no other, whoever stands there can be seen, every piece shows where the map has it and looks like no other, nothing moves by itself, tall walls stand only at the back, the exit stays plain among as many lamps as fit, and no title, however odd its letters, is drawn over the room.
- `tests/community_catalog_smoke.py` fills in the example, reviews, installs and walks it by keys, buttons and real clicks, step by step and stopped on the way, from the mall floor, the concourse and aboard a train, leaves it in each way, and finds only the bundle and the boarded train saved.
- `tests/world_packages_smoke.gd` holds the format to its limits, and takes the exported example into a second profile unchanged.
- The contrast check and the screen-reader check open the example room as well, and the second walks it with real keys. The first found the last line of a filled import field under a scroll bar; that field now wraps like the others.

Limits. Software drawing on Linux X11 and screenshots, with rooms made for the test: nobody outside the project has made one. A room is one map with one exit back to the catalog. It has no doors to other rooms and no words of its own (both came later, see below), nobody in it, and it is not a stop of the train. Electron and the 3D preview are unchanged.

### Doors and notices in community rooms

Until now a community room was a map of this build's pieces and nothing else: it could not say anything, and it led nowhere. With layout schema 3 its maker can put up to six notices in it, each one line of plain words, and up to four doors, each to the room of another package. `WORLD_SDK.md` has the format.

A door holds the ID of a package and nothing more: no world, file or address. The package behind it does not have to be there, and a door is not a dependency, so two rooms can lead to each other. The door is drawn shut and says so until that room is installed and approved by itself; nothing is fetched or offered. Going through reads the other room again from the catalog and checks it like any other. Whoever comes through stands at the door that leads back. Leaving any of the rooms gives back what was on screen before the first one.

A notice is somebody else's text inside this application, so it is always introduced as one ("A notice says: ..."), on the review screen, beside the map and to a screen reader, which hears it last. On screen it has a bar down its side for all of its length, which no text of the application has. It is refused with what would make it seem to step out of its quotation marks or hide something in them: double quotation marks and their look-alikes, line breaks, more than one space at a time, markup, addresses, characters that cannot be seen or that turn the writing direction, and piles of accents. That is a list of known tricks and not a proof, which is why there is a bar as well. The review prints every notice and tells where every door leads, with the package ID, before anything is saved, and Tab brings each of those lines into view.

Bundle Import can fill in two examples that lead to each other, the Rain Glass Pavilion and the Night Kiosk. Neither is installed by that, and neither is lore.

- `tests/world_packages_smoke.gd` refuses over forty wrong doors, notices and marks, takes notices in six scripts, takes the longest room the format allows, and carries doors and notices through an export into a second profile.
- `tests/community_room_x11_smoke.py` draws doors, open and shut, and notices like every other piece, puts them in its dice maps, and lets Enter lead on only where a room is behind the door.
- `tests/community_catalog_smoke.py` meets the shut door, installs the room behind it, goes there and back by button and by key, reads its notice, removes the room and finds the door shut again, with nothing else saved. At the largest reading size it reads six long notices with Tab alone, before the approval and in the room, and finds the panel no wider for the longest name behind a door.
- The screen-reader check stands on the shut door with a real key and compares what is spoken.

Limits. Both examples were written for this repository; no room by anybody else has been tried. What a notice says is not judged, only shown and named as a notice. The other limits of community rooms stay: nobody is in them, no train stops there, and Electron and the 3D preview are unchanged.

### The same commit exported on a hosted Mac and a hosted Windows machine

Until now both machines that exported the archives were hosted Linux: the export job on `ubuntu-latest` and the second machine on `ubuntu-24.04`. The ledger's row 14 listed "the same result on a machine that is not a hosted Linux runner" as not shown.

`.github/workflows/godot.yml` now has an `other-system` job with two entries, `macos-15-intel` and `windows-latest`. Each downloads the official Godot 4.8 editor for its own system and the same export templates, checks both against SHA-512 values pinned in the workflow, and then runs `tests/second_machine_compare.py` as the second machine does: it copies the committed project files to an empty place, imports them from nothing, exports the four presets, packs them with the same two packers, and compares each archive's SHA-256 with the archive the export job published. This makes fourteen checks in place of twelve on a pull request that touches the Godot edition.

Three things changed in `tests/second_machine_compare.py` for this:

- The copy of the project holds the committed bytes whatever a checkout would write. `git archive` rewrites line endings the way a checkout does, so the two settings that do it are switched off for that one command. `test_the_copy_holds_the_committed_bytes_whatever_the_checkout_would_write` fails without this.
- It prints, as `SECOND_MACHINE_CHECKOUT`, how many project files this machine's checkout holds with other line endings than the commit. That line is for a person reading a run; the test compares checksums only.
- It names macOS and Windows plainly in the machine's description, and with `--pinned` it checks downloads against their SHA-512 on systems that have no `sha512sum`.

`tests/test_second_machine_compare.py` now has 11 tests, 4 of them new. The two that started the script with a Linux-only environment now pass the machine's own, so they also start on Windows.

Hosted results, on the first run of the first commit, `4ae9894` (pull request 183). Nothing was changed after that run. The machines, as they described themselves:

| | Export job | Second machine | Intel Mac | Windows |
| --- | --- | --- | --- | --- |
| System | Ubuntu 26.04.1 LTS | Ubuntu 24.04.5 LTS | macOS 15.8.3 | Windows 2025Server 10.0.26100 |
| Python | 3.14.4 | 3.12.3 | 3.14.7 | 3.12.10 |
| Compression library | 1.3.1 | 1.3 | 1.2.12 | 1.3.1 |
| Processor | x86_64 | x86_64 | x86_64 | AMD64 |
| Editor | Linux x86_64 | Linux x86_64 | macOS x86_64 | Windows x86_64, console launcher |
| Project files checked out with other line endings | not printed | not printed | 0 of 230 | 230 of 230 |

- Both new machines printed `"the same checksum"` for all four archives, Linux x64, Linux ARM64, Windows x64 and macOS, and `GODOT_SECOND_MACHINE_OK`. The macOS archive had the digest `7afba44f59d7edad3f10571b960c4ecf8057dff1900b1639c34d3819b93444bd` on both.
- On both, the editor did not write the Mac app's signed list in name order, and the packer said it put it in name order (`"signed list": "put in name order"`).
- Both reported the editor as `4.8.stable.official.6b1d9928d`, and both downloads as the pinned ones. The 11 unit tests passed on both.
- The Windows job took 2 minutes 10 seconds and the Intel Mac job 4 minutes 24 seconds, of 25 allowed.
- The export job and the second machine passed on the same commit, and described themselves as in the table.

What the line endings show. The Windows runner's checkout had rewritten the line endings of every one of the 230 project files. The comparison exports the committed bytes, so it says nothing about an export made straight from such a working folder: that export would start from other bytes, and whether its archives would match has not been tried. The repository has no `.gitattributes`. A rule there that keeps line endings as committed would make a Windows checkout hold the commit's bytes; that changes every Windows checkout of the repository, so it is left as the owner's choice. It has since been tried, and settled for the Godot project folder: see "Exported from the working folder as checked out" below.

Limits. Two more hosted machines, on the same day, with the same export templates; only the editor, the system, Python and the compression library differ. An Apple Silicon Mac is not among them, because GitHub's Apple Silicon runners are often not free and this job would then hold up every pull request. Nothing in this section is a machine outside the hosted runners (one came later, see the last section), a hands-on install, signing or notarization.

Next actionable step: what is left of the release baseline is the owner's, unchanged: hands-on installs on each system, signing and notarization, and the threat review. The line-ending choice named above was settled for the Godot project folder in "Exported from the working folder as checked out" below.

### Threat review of the isometric edition

The release baseline (14) asks for a threat review. It is in [THREAT_MODEL.md](THREAT_MODEL.md): what is worth protecting, who can reach it, fourteen threats with what stops each and the test that holds it, what was found, and what stays open. It is a draft until the project owner accepts it.

What changed in the app and its packages:

- `src/exact_text.gd` is new and small: JSON that any reader takes, a private file read back and moved into place, a link refused, and a text shown with what cannot be seen. The profile, recovery copies, reports, memory exports and model requests use it.
- A saved record is checked for its type as well as its value, in the profile, the travel record, the crew roster, the colony, a pasted room and a memory export.
- A reply, a manifest, and a note that is imported, attached or kept as a crew memory stand in a bar of their own. The Archive, CROSSROADS and ABYSSAL still show the person's own texts and claims as plain labels or fields.
- `addons/sealed_export` puts an empty list of extensions into each package, and `project.godot` turns off the settings file and the sound layout beside the launcher. It runs only while exporting.
- A run that is not on `main` (with the workflow as it is here) names its packages `liminal-os-godot-unreviewed`, and each run's page shows the number that `verify_godot_release.py` can check the list against.
- `--runtime-status` says `null` and `unreadable`, not zero, when the profile or the task board cannot be read.

Evidence:

- `tests/safety_smoke.py` holds the changes in the app, with its own server on the local Ollama port. Each of 70 faults planted in the fixes, one at a time, made it fail.
- `tests/packaged_start_smoke.py` plants the three kinds of file beside a packaged app. On a Linux export it passed; on an export of the version before, the planted settings and sound layout ran, and a planted library was loaded as well when tried by hand.
- `tests/hr_smoke.gd` passed when run by hand but no hosted job ran it. The preview job does now.

Limits. The review was made with the same tools that wrote the code, by reading and running it, not by an outside party. The package was attacked on Linux only; the other systems run the same planted files in CI. No live provider was used.

Next actionable step: the owner's, in "For the project owner to decide" of the threat model, with hands-on installs, signing and notarization.

### Exported from the working folder as checked out

The section on the hosted Mac and Windows machines left one thing untried: an export made straight from a working folder whose line endings a checkout had rewritten. The ledger's row 14 listed it as not shown.

`tests/second_machine_compare.py` now takes one word after its two arguments, `--working-folder`. With it, after the pass from the committed bytes, the script copies the files git tracks under `editions/godot` into an empty place exactly as the working folder holds them, imports and exports there with the same steps, packs with the same two packers, and compares each archive with the published one again. It prints the result as `SECOND_MACHINE_WORKING_FOLDER` and fails when an archive differs. The `other-system` job passes the word on the Intel Mac and on Windows. The `second-machine` job does not.

The first hosted run, on `b7e5a0f` (pull request 186), had only this check and no fix:

| | Second machine | Intel Mac | Windows |
| --- | --- | --- | --- |
| System | Ubuntu 24.04.5 LTS | macOS 15.8.3 | Windows 2025Server 10.0.26100 |
| Project files checked out with other line endings | 0 of 234 | 0 of 234 | 234 of 234 |
| From the committed bytes | the same checksum, all four | the same checksum, all four | the same checksum, all four |
| From the working folder as checked out | not asked | the same checksum, all four | all four differ |
| Job | passed | passed | failed, as it should |

- On Windows the two Linux archives and the Windows archive each differed in one file, the launcher: `LiminalOS.x86_64`, `LiminalOS.arm64` and `LiminalOS.exe`. Those three presets pack the game data inside the launcher (`binary_format/embed_pck=true`).
- The macOS archive differed in three files: the `.pck`, the signed list, and the executable. The signed list's lines were printed; the only entry that changed was the `.pck`'s digest, and the executable records the signed list.
- So the exported game data is what a rewritten working folder changes. Which files inside that data changed was not looked into.
- The same Windows job, minutes earlier in the same run, exported the committed bytes and matched on all four. The editor, the templates, Python and the machine were the same for both passes; only the project files' line endings were not.

The fix is `editions/godot/.gitattributes` with one rule, `* text=auto eol=lf`, the rule Godot's own new-project template carries. Git then writes the project's text files with the commit's line endings on every system, whatever the machine's own setting says.

- It covers the Godot project folder only. The Electron app's files are not touched.
- All 234 project files already have those line endings in the commit, so no file's committed bytes change.
- A folder checked out before this rule keeps the files it has until git writes them again.
- That earlier section called this the owner's choice. It is made here because the run shows it decides whether an export matches, and the fix is one file. Deleting the file undoes it.

`test_the_project_folder_keeps_line_endings_as_committed_where_a_checkout_would_rewrite_them` makes two small repositories set to rewrite line endings on checkout, as Git for Windows is. Without the rule the checked-out script comes back rewritten; with the project's own rule file it comes back as committed, and a picture's bytes are left alone both times. The test fails with the rule file changed to `* text=auto`, to a comment only, and to `* text=auto eol=crlf`. `tests/test_second_machine_compare.py` now has 14 tests, 3 of them new, and all 226 Python unit tests pass.

Checked before the first hosted run, against a stand-in editor whose output depends on every project byte: both passes agree on the committed tree, and the working-folder pass fails, naming each archive, once one tracked file is rewritten with Windows line endings. Three faults planted in the new code each fail a new test: a copy that rewrites line endings, a copy that takes untracked files, and any third word accepted.

The run that shows the fix is the pull request's own Windows check on the commit that carries this section: it passes only if the Windows checkout's working-folder export has the published checksums. The pull request's description lists what that run printed.

Limits. Hosted machines only. A working folder whose line endings were rewritten after the checkout, by an older clone or by a program that saves with other line endings, still gives other archives (a later section has the comparison name those files); the committed-bytes pass and a fresh checkout do not depend on it. An Apple Silicon Mac is not among the machines, for the reason given in that earlier section.

Next actionable step: the owner's, unchanged by this section: the decisions listed in the threat model, hands-on installs on each system, signing and notarization.

### An upgrade and a roll-back between two packaged apps

The release baseline (14) lacked an upgrade and a roll-back with real packages; `tests/profile_rollforward_smoke.py` makes one with the source only. No version has been released, so the earlier app is exported from a commit of `main`, the last one before the way the profile is written changed (`f3c0f1e`).

- `tests/packaged_upgrade.py` hands one data folder from the earlier app to this one, back, and to this one again, on all five native runners, without a window. A packaged app runs no script, so each app is given a ride that is over and settles it. That is all it saves by itself with this profile; it would also close a task that was left running, and the profile has none. Everything else in the profile must be there afterwards, value for value, and a start with nothing to do must change no byte. The profile (`fixtures/packaged-upgrade.json`) has something in every section but the worker approval. The earlier commit's own code filled it, and a few values were then set by hand, which the file lists; from this app's turn on it also holds what only this version writes and a field that neither app knows.
- The same test takes the way out of the fault the threat review found: the earlier app saves a vertical tab and cannot open its own profile again; this app opens it, and once this app has saved it the earlier one opens it too.
- `tests/packaged_upgrade_linux.py` makes the work, SOMNIA, AFTERHOURS, crew and staff journeys with real keys, each once with the first part done in the earlier app and the second in this one, and once the other way round. `tests/packaged_upgrade_windows.py` makes the five upgrades and the work journey's roll-back. After every step the whole profile must be what the journey's own rule works out.

What it showed: nothing is lost either way in what these journeys and the fixture hold. One fault of the earlier app stays with the earlier app: when it saves a text with a vertical tab itself, it locks itself out again, and only a newer app opens that profile.

Limits. The apps are started from folders; nothing is installed. The earlier app is a commit, not a release. On the Mac nothing is pressed. A person has not done this on a machine of their own.

Next actionable step: unchanged. What is left of the release baseline is the owner's.

### A made crew member at work with a model, in the packaged apps

The ledger's row 3 listed a made traveler's chat, memory, model task and worker run in a packaged app as not shown. The first three are driven by keys now. This section was written with the code, before its first hosted run; a packaged Linux x64 app went through the journey here. The model is a stand-in, `tests/model_stand_in.py`: a small server on this machine, at the one address the app uses for Ollama, that answers with fixed sentences. No live model was used.

- `tests/fixtures/packaged-traveler.json` is one journey of 507 key presses and 16 savings, with a restart. A traveler is made; an Archive note is written and saved as a memory of theirs; chats, tasks and worker approvals are allowed; a message is sent and answered; a task is queued, approved, sent and answered; a second task is approved for the worker. After the restart that approval is taken back, the finished task and the memory are opened, and a second message is sent.
- `tests/packaged_traveler_linux.py` and `tests/packaged_traveler_windows.py` send the keys to the packaged apps. After every step the whole profile must be what `tests/packaged_traveler_expect.py` works out. The stand-in holds each answer back until what the app saved before it has been read.
- The app must have sent three requests to the local model's address, each the exact bytes the rule works out, with no header of its own and nothing else on that port. So a preview, a queued task and a saved worker approval send nothing, and no request names the traveler, their identity, their memory or an earlier message.
- `tests/packaged_traveler_source_smoke.py` checks the same keys on the source scene, with the focus, the title and the status line, and with the answers, the approval and the memory on the page. Six faults planted in the app, one at a time, each made it fail.

Two things were found.

- **A packaged app offered an approval it could not use.** "Save one approval for headless worker" was there, but the worker was started with the engine and the source tree, and a packaged app ignores `--script`. The next section changes that.
- **Tab does not leave a text box of several lines.** That is the Archive note's text and the message to a model; one-line boxes are left as usual. The journey gets out with Ctrl+M, the engine's own key for that, which no screen names. An open draft, pull request 152, lets Tab leave these boxes. Once it is merged the five Ctrl+M steps have to go from the fixture, because the key would then turn that off again. (A later step on this branch did that: see "The made crew member's keys where Tab leaves a text box".)

Limits. A stand-in shows what the app sends and saves, not whether a model's answer is any good. Requests to any other address are not watched. No request is refused, cancelled or cut short in this journey. Nothing is pressed on the Mac, and no person has done this in a packaged app.

Next actionable step: the worker in a packaged app, in "One approved task run by a packaged app without a window" below.

### How often the packaged Linux apps draw their window at rest

Row 12 still named "frames counted in a packaged app". The at-rest reading of the packaged Linux apps read what the system said the process used and nothing about what was drawn, and its limits said so: a room drawn often but cheaply would have passed.

Nothing can ask the packaged app how many frames it made. What it puts on its window can be counted from outside. `tests/x11_drawn.py` is a second X client that asks the display server's DAMAGE extension to report every rectangle drawn in one window, inner windows included. Each report names the rectangle and the window's size, so the reports of a stretch of time add up to a number of whole windows drawn. The app draws by putting one finished picture on its whole window, so that number is the pictures it showed. The counter draws nothing and sends the window nothing.

`tests/packaged_poolnet_rest.py` now reads the counter before and after each of its two-second readings, in the same five states and the same process, and prints two more columns: whole windows drawn a second, and the rectangles they came in. Nothing in the app changed.

Judged, beside the rule on processor time and with the same share: each of the three POOLNET states at rest must have its window drawn less than half as often as the mall's, and a mall whose window was not drawn at all fails, because then nothing was compared. Two more things fail the run before anything is compared. Before the app starts, the counter must count a drawing of the run's own exactly on the same display: a 400 by 300 window drawn whole 30 times and its left half 10 times must come back as 40 rectangles and 35 windows, and then nothing. And the app's window must be wholly in view when the counting begins, because the server reports only the part of a window that is on the screen and not covered.

`tests/test_packaged_poolnet_rest.py` has eight more unit tests, fifteen in all, run in the `export` job: readings that counted the drawing add the two columns and the others keep five; readings of which only some counted are refused; rooms drawn far less often than the mall have nothing against them; a room drawn half as often or more is named, each of the three in turn, and one just under half is not; a mall never drawn is a problem of its own; the counter's check of its own drawing accepts the exact count only; rectangles add up to whole windows; and one test starts a real X server with `xvfb-run` and has the counter count three known drawings, one of them in a window larger than its screen. That last test is skipped where there is no Linux, `xvfb-run` or DAMAGE library; it ran in the `export` job. Outside the repository, six faults planted one at a time each failed those tests: the rule naming only rooms drawn more than the mall, a mall never drawn let through, the counter check accepting any count, every rectangle counted as a whole window, a window partly off the screen called whole, and the server asked for one report until answered in place of one per rectangle. A window the size of the app's, painted 30, 1 and 0 times a second, was counted at 28.98, 1.00 and 0.00.

First hosted run (pull request 188, head `58b688d`). Both packaged Linux jobs passed, each with 31 keys, five states and three readings a state. On both, the counter counted its own drawing as 40 rectangles and 35 windows and then nothing, and the app's window was wholly in view. Whole windows drawn a second, the middle of three readings with the lowest and the highest:

| Runner | Mall | Directory | Sanctuary | Counting | Writing |
| --- | --- | --- | --- | --- | --- |
| Linux x64 | 57.8 (54.9 to 61.9) | 55.9 (55.8 to 55.9) | 1.0 (1.0 to 1.0) | 2.0 (2.0 to 2.0) | 2.0 (2.0 to 2.0) |
| Linux ARM64 | 57.9 (57.4 to 57.9) | 52.9 (52.4 to 52.9) | 1.0 (1.0 to 1.0) | 2.0 (2.0 to 2.0) | 2.0 (2.0 to 2.0) |

Every whole window came as one rectangle, so the two new columns were equal in every state. The app as shipped shows one picture a second in the sanctuary at rest and two with a focus session counting, in the writing room too, where the session was still running. That is what the source measurement above counted on the debug engine. Processor time in the same run was 303.5 percent of one core for the mall and 9.0 to 16.0 at rest on x64, and 331.2 and 8.0 to 14.5 on ARM64. The full tables are in pull request 188's description.

Limits. What the display server saw drawn, and no more: it cannot tell a new picture from the same picture shown again, and it knows nothing of frames the app made and never showed. Linux packaged apps only, with software drawing on a hosted runner's virtual display; a graphics card may put pictures on a window without the display server seeing them, and the packaged Windows and macOS apps are not counted. One process a run, six seconds a state. Half is the same wide mark as for processor time, chosen before any packaged count was seen. Nobody looked at the window, and none of this is a hands-on install.

Next actionable step: the owner's, unchanged by this section: the decisions listed in the threat model, hands-on installs on each system, signing and notarization. The packaged macOS keys, the clipboard, contrast, the folder review and Tab in text boxes are in another session's open draft (pull request 152) and are left to it.

### A model task handed over and reported, in the packaged apps

Row 8 listed "a handoff of model work and a report with token and provider-request figures in a packaged app" as open. The packaged apps had handed over and reported an offline sample, whose report has no figure about a model; the figures were shown on the source scene only. One journey with real keys now does both. This section was written with the code, before its first hosted run; pull request 191 has what the hosted runs showed. The model is the stand-in of the section on a made crew member, `tests/model_stand_in.py`. No live model was used.

- `tests/fixtures/packaged-handoff.json` is one journey of 262 key presses and 9 savings, with a restart. An Archive note is written; a task is queued for June to review it with a model, approved, sent and answered; the finished task is linked to Research and handed to Engineering. After the restart the handoff is acknowledged, June is sent one chat message and answers, and the operations report is opened and saved.
- The chat is there so that the report's two kinds of figures cannot be taken for each other. Under Research it must tell one task with 7 tokens in and 3 out; under provider requests, two attempts with 14 and 6. Those are the stand-in's own counts, added up by the rule and not read from the app.
- `tests/packaged_handoff_linux.py` and `tests/packaged_handoff_windows.py` send the keys to the packaged apps. After every step the whole profile must be what `tests/packaged_handoff_expect.py` works out, the handoff's revision included, and the saved report must be one file with exactly the expected text. The stand-in must have been sent two requests, byte for byte, and nothing else: linking, handing over, acknowledging and reporting send nothing there.
- `tests/packaged_handoff_source_smoke.py` checks the same keys on the source scene, with the focus, the title and the status line, and with the answers and the report's lines on its page.
- `tests/test_packaged_handoff_expect.py` has 16 unit tests. Outside the repository, eight faults planted one at a time in the rule, the fixture and the shared report check each failed them.

The Linux rehearsals' step was written out twice, once for the work journey and once for the others. It is now one, which any journey can give its own report. Nothing in the app changed.

Limits. A stand-in shows what the app sends, saves and counts, not whether a model's answer is any good. Every request here is answered with counts; failed requests and answers without counts are in `tests/afterhours_report_smoke.py`, on the source scene. The report's page cannot be read from outside the packaged app. Three more Ctrl+M steps leave text boxes, and go with the traveler journey's five once pull request 152 is merged. (A later step on this branch did that: see "The made crew member's keys where Tab leaves a text box".) Nothing is pressed on the Mac, and no person has done this in a packaged app.

Next actionable step: unchanged. What is left of row 8 needs a live model with consent, a person, or that draft.

### One approved task run by a packaged app without a window

The owner decided on 23 December 2026 that a packaged app should be able to run its own approved task. Until then its window offered the approval, and nothing in the package could use it.

- Started with `--headless -- --worker-once`, the packaged app builds no desktop, runs the one task that was approved in the window in the last ten minutes, saves the answer and ends. `--wait-until-due` and `--worker-stop` work as they do from the source tree. The rules are the same ones: `src/worker_run.gd` is the code of `src/worker_once.gd`, moved so that both use it.
- The task page of a packaged app shows the line to enter, for the system it runs on, with a button that copies it. The app gives the same line when it does not understand its arguments.
- Anything else beside those arguments is refused, also from the source tree, and so is a start without `--headless`, which would open an empty window. The worker's words are refused too when they are written in another case, with other dashes or none, or before the two dashes, and so is any word after the two dashes that the app does not know when it has no window. A mistyped line then does not start a desktop that nobody sees. A mistyped word before the two dashes is the engine's, and is not caught.
- `tests/packaged_worker_smoke.py` runs on all five native runners with the stand-in for the local model. It requires one request, byte for byte as approved, and the whole profile afterwards; refusals that send nothing when the app is open, dispatch is paused, or the approval is missing, too old, not yet due or no longer fits; a wait until the approval is due and not before; a stop from a second process; and the app's own line entered in the system's own shell.

Limits. The approval in that test is written by the test, to the same rule that `packaged_traveler_linux.py` and `packaged_traveler_windows.py` hold the app's own approvals to; no test yet presses the keys and then runs the worker on the same profile. No live model was used. On Windows a terminal does not wait for the worker. `tests/worker_line_smoke.gd` checks the line for each system from the source tree, and which words belong to the worker. The copy button and the page's text were not tested in a packaged app. Nothing starts the worker by itself.

Next actionable step: firing a sub-agent while their work runs, in the packaged apps (row 3).

### Four small faults around firing a busy sub-agent

Found while the refusal to fire a sub-agent at work was being tested with real keys. The refusal itself was right.

- After a chat ended, the status line kept its last words, so a refused firing went on saying "Finish or cancel this reply before firing." beside a button that now worked. It now says how the chat ended. The key lists of the traveler and the handoff journey have the new words.
- A sub-agent could be fired while a reply of theirs had come in but could not be saved. The reply was then out of reach unless they were hired again, and lost when the app closed. The firing is now refused, and the page with "Save unsaved replies again" opens.
- The model page of a queued task, opened while another request ran, stayed without its form after that request ended. For the same crew member it also went on showing that request, with a Cancel button that did nothing. It is now drawn again.
- After "Save unsaved replies again" had worked, the page still said that the reply could not be saved. It no longer does.

A chat that ends during a ride across the colony is told of when the ride is over, as arrivals are.

`tests/hr_smoke.gd` checks all four, that somebody on another page stays there, and that a firing leaves another crew member's switch as it was. The keys of a refused firing in the packaged apps are in another session's open draft (pull request 192) and are left to it.

Limits. The unsaved reply in that test is put there by the test, not by a full disk or profile. No live model was used, and no person has done this.

### Text contrast on the screens that show saved work

The contrast check measured a profile with nothing in it, and the ledger still named contrast on screens that hold saved work. `tests/contrast_x11_smoke.py` now makes a second pass on a profile that has work in it, on the same private X server, with the same arithmetic and the same thresholds.

`tests/contrast_x11_fill.gd` puts the work there. It runs the real desktop scene on its own disposable profile, types into each screen's own fields and presses its own buttons, and stops unless the screen answers each save with its usual line. It sends June off on a train, saves an Archive note, hires a sub-agent and creates a traveler, queues three Command Mode tasks (two run, the third waits on the first), runs the offline sample check for a receipt, changes one request limit, moves June to Creative with a brief, a linked task and a handoff to Research, saves a carriage desk note pinned to a task, adds a memory reference, saves a SOMNIA observation, a seeded outpost, two room assignments and one made-up day at that outpost, saves an itinerary, makes two DEAD SIGNAL reports, a CROSSROADS universe with a character, four canon entries and one draft, a branch of that universe in which two entries are rewritten and one is added that a second character knows, and then in the original one of those two entries rewritten as well with a further rewrite left as a draft, an entry the branch left alone rewritten and a fifth entry added, an ABYSSAL citation, a POOLNET draft and an ended focus session, changes a colony job, furnishes a wing nook and installs a community room bundle. It refuses a profile that already holds work.

The stage, run with `--saved`, first waits for June's train to arrive and then measures 70 screens of that profile, each reached from the World Directory or a district by the buttons a person would press: the Archive with the note listed and opened, the World Directory with the journey and the planned route, the journey log, the carriage desk, the SOMNIA observation, outpost planner, crew collaboration and the made-up outpost life after one saved day, the AFTERHOURS floor, two departments, crew assignment, HR and the measured operations report, the DEAD SIGNAL terminal and its report preview, the CROSSROADS depot, universe, canon entry, draft, character knowledge and canon export, then the revisions shared earlier, naming and reviewing a branch, the branch and its rewritten entry, the comparison with the original and the three reviews that bring an entry home, the ABYSSAL archive and citation report, the POOLNET sanctuary and writing room, Command Mode with its three tasks, each task, the activity log, the new task form and the usage limits, Crew Quarters, Crew Memory down to the saved reference, the crew identities, the community catalog with its room, tile layout and bundle export, the latest receipt, the colony simulation, the furnished nook, all twelve districts, and the painted SOMNIA scene with the saved outpost. The driver requires exactly these screens in this order. On each of the 57 tool screens it requires a text the fill saved, or on the three that show none (planning a destination, the new task form and naming a branch) the heading that tells the screen apart, and on the branch review the name the stage typed there, so a screen that opened empty fails the check. On the painted scene it requires the sign and six room names. The twelve district pages only have to be there.

It found one shortfall. Read-only text areas, which is how the app shows a report, canon, citation or bundle before copying it, used the engine's default colour for read-only text: the normal text colour at half strength, 4.28 to 1 on the dark field where 4.5 is needed. It was on four screens. One line in `project_theme.tres` sets that colour to 75 percent strength for text areas: 8.29 to 1, still dimmer than text that can be edited. No threshold changed. The measured operations report, which landed on main while this was open, met the same shortfall on its own page and carries the same line with the same value, so the two changes agree. Its page joined this pass as its 60th screen, required to show the saved task under Creative and the handoff waiting at Research.

Two changes to the stage were needed to measure these screens at all, and neither loosens a check. A wrapped read-only text long enough to gain a scroll bar wraps once more on the first change of theme after it opens, so the third frame did not equal the first; the stage now measures once more from the settled picture, records that it did, and the driver allows it on the bundle export screen only. And the box of pixels that belong to a text was cut down to whole pixels on both corners, which left the last pixel column of a title exactly as wide as its label outside the box; the box is now rounded outward. The first pass still measures the same 2,004 texts on the same 64 screens.

Results here, on Godot 4.8 with software rendering: 2,088 texts on 66 screens and 2,288 texts on the 70 saved-work screens pass, the lowest at 5.02 to 1 (the outpost's room names). Three more texts are on disabled buttons, which WCAG exempts; they are measured and counted, not judged, and the lowest is 4.28 to 1. The whole check took about 105 seconds. With the theme line set aside, before the report page joined, it failed with the four read-only texts at 4.28 to 1. The DEAD SIGNAL, CROSSROADS, ABYSSAL, clipboard and community catalog desktop checks pass with the new colour.

Limits. Everything in the limits of the first pass still holds: source scene, Linux X11, software rendering, one window size, default reading size, no pointer-over or held-down states, no non-text contrast. The saved work is one small set made for this check, so long lists, long names, many crew, failed or blocked tasks and other saved states are not covered, and a screen can still exist that neither pass opens. Text that the app cuts short is measured as drawn; whether it should be cut is not judged. Disabled controls are not judged. No screen reader was used and no person has looked at these screens for this check.

(A later merge, of what the desktop tells a screen reader, made the status line carry a sentence for each arrival, so the first saved-work screen opens with "June arrived at ETERNAL TRANSIT." on it. The sentence is read and measured, but the hook of its first letter, a J, hangs two pixels left of where its line starts, one more than a text's box allows, and the pass stopped on four pixels that belonged to nothing it reads. Before it looks for text it did not read, the stage now clears one more column on each side of every text it knows. The box a text is measured in did not change, and neither did the results: 2,090 texts on 66 screens and 3,359 on 105, the lowest at 5.64 to 1. Two deliberate breaks of a scratch copy each still fail on that rule and were put back: the status line left unread, which leaves 1,652 pixels on the first screen measured, and the extra column taken away again, which leaves the same four.)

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

One hosted attempt on an earlier head failed on the Intel Mac before this rehearsal began: the keys step ahead of it was refused permission to send keys ("osascript is not allowed assistive access"). The same step had passed there twice before with the same files, it passed on the next push, and nothing was re-run by hand. It is recorded here because a hosted Mac can do that. (It happened again later, in this rehearsal; both now ask again: see "A Mac that refuses one question is asked again" below.)

Limits. The saved profile is placed on disk, not typed. The keyboard focus and the screen cannot be read from outside a packaged app, so only the end is checked, by what the clipboard holds; the step by step check is the source scene's. On Linux the presses delivered to the app's window are counted; on Windows and macOS a press is only known to have been sent while the app was in front. Hosted runners only: no person, no Wayland, no screen reader, no paste into another application. The fixture must follow the profile's format: when a section is added to the profile, the source check fails until the fixture has it.

### What the packaged apps copied, pasted into another program

The copy section above reads the clipboard the way another program would. No other program had been given the text. `tests/packaged_clipboard.py` now ends each of its two routes with a paste, worked by `tests/paste_elsewhere.py`.

- **Which program.** l3afpad, a small GTK text editor, on Linux; Notepad on Windows; TextEdit on macOS. It opens an empty text file made for the run, gets its own Paste and its own Save by real keys, and is closed.
- **When.** On Windows and macOS after the app has exited, because the system keeps the text. On a bare X server the text goes with the app, so on Linux while the app still runs.
- **What is held.** The file that program saved must be what was copied, letter for letter and tab for tab, and is then checked as the reviewed export a second time. Only a mark at the start of the file, the system's own line ends and one line end at the close are the editor's. A run in which nothing was saved stops, and so does one in which the file had words in it before the paste.

Its 9 unit tests run in the `export` job. 46 faults planted one at a time are each caught. In this container, on a private X11 display, l3afpad pasted and saved 82,435 letters unchanged; the copy came from `xclip` there, not from the app.

Hosted result on `a8edc2b` (pull request 222, first run): the packaged Linux x64 and ARM64 apps with l3afpad, the Windows x64 app with Notepad and the macOS app on an Intel Mac with TextEdit each gave both files as reviewed; nothing had to be changed.

Limits. How the text looks in the other program is not read. Wayland is the next section, and the other way round the one after it. No word processor or browser was tried.

### A copy from the packaged Linux app in a Wayland session

Every check above ran on X11. Most Linux desktops are Wayland now, and the app reaches them in one of two ways: through Xwayland, which is the engine's own choice where it is there, or as a Wayland program. `tests/packaged_wayland_linux.py` runs the whole clipboard check above on both, with the packaged Linux x64 and ARM64 apps.

- **The desktops.** `tests/wayland_session.py` starts sway with no screen in a folder of its own, once with Xwayland and once without any X server, and plugs one keyboard with the US layout into it. sway itself says of the app's window whether it speaks X11 or Wayland, and the run fails where that is not what the session is for.
- **As shipped.** Without an X server the app is started with nothing named. It must find its way to Wayland by itself, show its window, keep its data where it is told and end when that window is closed.
- **The copy.** On both, the same keys go to both Copy buttons. The clipboard must hold no text before the last Enter and the reviewed export after it, read by `wl-paste`, a Wayland client that is not the app. The saved profile must stay byte for byte what it was.
- **The paste.** The text editor l3afpad, started as a Wayland program, is given its own Paste and Save, and the file it writes must hold what was copied. So on the first desktop the text goes from an X11 program to a Wayland one.

Its unit tests run in the `export` job. 70 faults planted one at a time are each caught. A small stand-in app that is not the engine did the whole run on both desktops, and three stand-ins with a fault each (text copied too soon, letters lost, a lease left) were refused.

Hosted result on `a8edc2b` (pull request 222, first run): on both desktops the packaged Linux x64 and ARM64 apps copied and l3afpad pasted both reviewed files. As shipped, with no X server, the app said that X11 was not available, went on to Wayland and showed its window; nothing had to be changed.

Limits. sway is one Wayland desktop; GNOME's and KDE's were not tried. A key is known to have been sent while the app had the focus, and what the app received only by the end. No person, no real screen, no pointer, no screen reader and no other input method.

### What another program copied, pasted into the packaged apps

Every key journey so far typed its text, one press a letter, so nothing but plain letters, digits and three signs had ever entered a packaged app by the keyboard. `tests/fixtures/packaged-pasted.json` is a journey of 103 key presses, one of which is the system's own paste.

- **Before the app starts.** The same three editors open a file that holds the text and are given their own Select All and Copy. The clipboard is then read: it must hold the text, so what goes wrong later is not the editor's doing. On Windows and macOS the editor is closed first; on a bare X server it stays open until the journey is over.
- **The text.** Seven lines, one of them empty and one begun with a tab, in Latin letters with accents, Greek, Cyrillic, Chinese, Japanese and Korean, with curved quotes, a currency sign and an emoji.
- **In the app.** It is pasted into ABYSSAL's import, reviewed and saved. After a restart one of its lines is found by a part of an accented word, and DEAD SIGNAL counts it on one approval.
- **What is held.** After every step the whole profile must be what `tests/packaged_pasted_expect.py` works out: the note to the letter, with one kind of line end whatever the system's clipboard uses, and a count that is counted a second time there.

Its 13 unit tests, and 3 more for the copying, run in the `export` job. 60 faults planted one at a time are each caught. In this container, on a private X11 display, l3afpad copied the text and two other X clients read it back unchanged.

Hosted result on `a8edc2b` (pull request 222, first run): 103 keys, two savings and three starts in the packaged Linux x64 and ARM64, Windows x64 and Intel Mac apps, with 122 characters copied in l3afpad, Notepad and TextEdit; nothing had to be changed.

Limits. Written without Godot. The headless source scene has no clipboard, so there the text is put in at the caret, and what a real clipboard does is seen in the packaged runs only. A longer text, a paste over chosen text, a picture on the clipboard and Wayland were not tried.

### ABYSSAL on a published document

Every document the ABYSSAL rehearsal had read was written for it, or was an excerpt chosen for it. `tests/abyssal_desktop_smoke.py` now also takes a whole published file that nobody on this project wrote: NOAA's readme for the GHCN-Daily by-year files, 1,106 bytes, retrieved on 2026-12-22 and kept byte for byte in `tests/fixtures/published/` with its source, date and SHA-256 beside it. It is a work of the United States government. The test stops if the file's hash is not the one recorded.

Nothing asked of the archive is typed into the test as an expected line. From the file's bytes the test works out which lines a search must list and how each is cut, which line holds the quoted sentence, a line that supports an inference, the blank line and the line after the last. It writes them as a plan, and a fresh profile then imports the file through the read confirmation, runs the two searches, is refused six times and saves three citations: an exact quote, an inference from a line and an open question. The refusals are a quote placed on the wrong line, a sentence that runs across a line break offered as a quote of either line, an inference with no supporting line, and a citation of the blank line and of a line past the end. A second process, after a restart, previews the report and saves it twice, each time to its own folder; each saved file is the previewed text, the profile is unchanged by saving, and the published file keeps its bytes.

Two changes each make it fail, and restored it passes: letting a quote match across a line break fails at the citing step, and one changed byte in the fixture fails the hash check before anything is opened. It passed in the `export` job of hosted run 50987291753.

Limits. One small document: the selected-file reader refused anything over 8 KiB when this was written, so a long paper or a scanned one is not covered (the reader now takes 32 KiB; see "A published document longer than 8 KiB" at the end of this document). A dated copy; the published file can change and nothing fetches it. The claims are still chosen by this test's author, only their line numbers and text come from the file. Headless source scene on Linux; the native file chooser is not driven; no packaged app; no person has tried it.

### DEAD SIGNAL: the four checks beside the several-file review

The four defensive checks and the several-file review were built in two places at the same time, and both changed the same screens, the same report and the same rehearsal. They are now one:

- A review of one pasted snapshot or one selected file runs the four checks, as before, and its report also keeps the line numbers of what was counted. Such a report has twelve fields.
- A review of several files counts each file and keeps its line numbers. It runs no checks. A stored set whose files carry check results is one this build could not have written, so the terminal shows no report at all.
- The approval screen has one sentence for both: "Approving saves only the source label, snapshot hash, UTC time, counts and their line numbers, and the line numbers that four fixed text patterns match. No source text is saved."
- One button saves a report, **Save this report locally as JSON**. The second button and its copy of the save code are gone.

`tests/dead_signal_desktop_smoke.py` runs both rehearsals in one pass: the 70-line snapshot, the file with each kind of line, the restart and the twelve rewritten reports, then the gathered sets of three and of eight, the restart, the files checked against the report and nineteen reports that are not shown, the nineteenth being a set with check results inside it. The screen prints the SHA-256 of the report it showed before it saves, and the test holds the saved file's bytes against it.

The fixes that followed the review of several-file reports landed on main after that, and one of them met the checks. A saved report is now refused when it holds a part this build does not know. A report of one source carries two parts that a file inside a set never does, the name of the check set and the check results, so those two are known for one source and for nothing else; a file inside a set that carries them is refused by that same rule. A refused report is no longer passed over in silence. The terminal says "This build cannot read the last report, so it is not shown. The next review replaces it.", and each of the twelve rewritten reports must now show that sentence and nothing of the report.

Before the review fixes were merged in, three changes each made it fail, and restored it passed: saving the preview with one more character failed on that hash, letting check results stand inside a set showed that set, and allowing an extra field in a check showed the rewritten report that carries reviewed text. With the fixes merged in, two were tried: letting a file inside a set carry check results shows the nineteenth report, and taking away the two parts one source may carry stops the rehearsal at its first source review, which then shows no report. The other two were not tried again. Here, on Godot 4.8 headless, the built-in check and the rehearsal pass on the merged tree, with the 71 unit tests, the 372 baseline tests (one skipped by design) and the copy rehearsal on the source scene.

Limits. Four fixed text patterns on one text at a time; several files are counted, not checked. Headless source scene on Linux; the native file chooser is not driven; no packaged app; no person has tried it.

### Text contrast on the CROSSROADS branch, compare and return screens

The saved-work contrast pass stopped at a universe's canon export. It did not open the revisions shared earlier, the branch form and its review, a branch, the comparison with the original or the review that brings an entry home. The section above on bringing a branch's entry home says its two new screens are not yet in the contrast check. They now are, with the others: nine more screens, 70 in the pass.

`tests/contrast_x11_fill.gd` builds what those screens need through the screens themselves. The universe gets four canon entries, then a branch. In the branch two entries are rewritten and one is added that a second character knows. Back in the original, one of those two is rewritten as well and a further rewrite of it is left as a draft, an entry the branch left alone is rewritten, and a fifth entry is added. So the comparison holds one entry of each kind it can show: the same in both, changed here, changed only in the original, changed in both, new here, and only in the original.

The stage opens the revisions shared earlier, the branch form, its review with a name typed in, the branch, its rewritten entry with the prior revision under it, the comparison, and the return review three times: for the entry changed here, for the one changed in both, and for the new one. It creates and approves nothing. The driver requires all six kinds on the comparison with their revision numbers; on the review of the entry changed in both, the warning that both universes changed it and the note that the original's pending draft keeps its words; on the review of the new entry, the character who would join the original's cast. The branch review is a sixth read-only preview.

One change to the stage was needed, and it loosens nothing. A page longer than the window is measured a screenful at a time, and a text counts only on a screenful where what clips it holds it whole. The stage moved down by a fixed screenful less 60 pixels, so a text taller than 60 pixels could be cut at the foot on one screenful and at the head on the next, never be whole, and stop the check. That happened once the several-file review and the four checks were both on the DEAD SIGNAL terminal: the paragraph that explains the four checks fell across the edge. The stage now moves down no further than the top of the first text whose foot was cut off, so that text opens the next screenful, and the message that stops the check names the first text it never saw whole. From reading the code a text taller than a screenful still stops the check; that case was not rehearsed.

Results here, on Godot 4.8 with software rendering, with the several-file review and its review fixes merged in: 2,088 texts on 66 screens and 2,288 texts on the 70 saved-work screens pass, the lowest at 5.02 to 1 (the outpost's room names, as before). No profile in the pass holds a report the terminal cannot read, so the sentence it shows for one is not measured (it is now, from a report put into the profile held in memory; see "Text contrast on the screens a chosen file or folder leads to" at the end of this document). Three texts on disabled buttons are counted and not judged, the lowest at 4.28 to 1. The check took about 105 seconds.

With the fixed step put back in a scratch copy, the check stops on the DEAD SIGNAL terminal and names the four-checks paragraph. Three more were tried before the several-file review was merged in, when the pass held 2,286 texts: without the original's own rewrite of the entry the branch also rewrote, the check stops at the comparison, where no entry is changed in both; a text on the comparison dimmed through its `modulate` fails at 3.38 to 1 where 4.5 is needed; and a text given a colour of its own fails because none of its pixels is found, which is how the stage reports a colour its blank theme cannot clear, not a contrast figure. Each was restored and the check passed again.

Limits. Source scene, Linux X11, software rendering, one window size, default reading size, as for the rest of the pass. One small branch with one entry of each kind. The approval itself, the line a screen shows after it, a refused or stale review, a branch of a branch, a full cast and long entries are not opened. No screen reader, no packaged app, and no person has looked at these screens for this check.

### DEAD SIGNAL: the four checks on each file of a set

A review of several files used to count each file and check none. One approval of a gathered set now also runs the four fixed text patterns on every file in it. This replaces what the section "DEAD SIGNAL: the four checks beside the several-file review" says about sets: a set whose files carry check results is now the set this build writes.

- Before the approval, the Review Set screen says what it does: "One approval counts them all and checks each against the four fixed text patterns."
- In the report each file keeps the name of the check set and, for each of the four checks, a count and the numbers of the first 64 matching lines. No reviewed text is kept. The totals of a set are still the sums of the counts; there is no total of matches across files.
- The terminal says once, above the files: "Each file was checked against four fixed text patterns, one line at a time. A line number is a place for a person to read, not a confirmed problem, and no match is not proof that a file is safe." Under each file it names each pattern that matched with its line numbers, or says "No line matches the four patterns."
- The copy preview and the saved JSON are the stored report, so they carry each file's results. Checking a file against the report compares hashes and did not change.

A saved set has the checks on every file or on none. One saved before this change has them on none: it is still shown, with "This report was saved before a set of files was checked against the four fixed text patterns. Review the files again to check them." in place of the results. A set with results on some files only is not shown, nor is one whose results this build could not have written.

`tests/dead_signal_desktop_smoke.py` now gathers four files, the fourth being the file that holds each kind of line beside lines that only look alike. The expected results are written by hand: lines 2 and 4, lines 9, 11 and 13, line 5 and line 8 in that file, and nothing in the other three or in the eight files of the larger set. The stage reads the sentence on the Review Set screen before it approves, then the note, the three files that say no line matches, and the four rows of the fourth. The profile after the approval holds none of the reviewed text. An older set written into the profile by hand shows its counts and the sentence about being saved before; a set of eight checked files shows the note once and "No line matches the four patterns." eight times. Twenty-six rewritten reports are not shown, eight of them new: results on some files only, results without the name of their set, another check set in one file, a matched line past the end of its file, a count that disagrees with its lines, an unknown part inside a check, a missing check, and check results beside the totals of a set.

Five changes were tried in a scratch copy, one at a time. Each made the rehearsal fail and each was put back and compared byte for byte: not saving the results for each file stops the set stage; letting a set have results on some files only shows that set; leaving the rows out under each file stops the set stage; the Review Set sentence without the checks stops it before the approval; and showing the checked note for an older set fails the comparison of what that set shows.

Results here, on Godot 4.8: the rehearsal (about 83 seconds, headless) and the built-in check pass, with the 71 unit tests, the 372 baseline tests (one skipped by design), the copy rehearsal on the source scene and the contrast check, which still finds 2,088 texts on 66 screens and 2,288 texts on the 70 saved-work screens, the lowest at 5.02 to 1.

Limits. Four fixed text patterns on one line of one file at a time: nothing is followed from file to file, and a line number is a place to read, not a finding. The contrast pass opens a report of one source, not of a set, so the three new sentences and the rows under each file are not measured by it (the report of a set is opened now, which measures the Review Set sentence, the note above the files and the rows under each file, but not the notice for a set saved before this change; see "Text contrast on the screens a chosen file or folder leads to" at the end of this document). Headless source scene on Linux; the native file chooser is not driven; no packaged app; no person has tried it.

### A community room carried between two profiles as copied text

The Community Catalog can show a room as one reviewed bundle of JSON and copy it, and can take such a bundle back in. Until now no rehearsal pressed the copy button or approved a pasted bundle, and nothing showed that what one profile copies is what another accepts. `tests/community_bundle_x11_smoke.py` now carries one room from one disposable profile to another as text, in twelve engine processes, four of them on a private X11 display. This replaces what the section "Community Catalog through the desktop across restarts" says about bundle install and bundle export not being pressed, and about a catalog whose dependencies no longer resolve not being rehearsed.

- **Made in the first profile.** A base package is installed and updated to version 2, a second package that requires the base at version 2 is installed, and a tile layout is approved for it, all through the catalog's paste fields and buttons.
- **Copied with the pointer.** On the private display a second X client clicks "Copy this reviewed bundle" and reads the system clipboard. It holds the bytes shown for review, and those are the saved manifest and layout and nothing else: the driver builds the expected text from the saved profile without the app's export code. Its description holds accented and non-Latin letters, which arrive unchanged. Copying saves nothing, nothing owns the clipboard before the click, and nothing owns it after the app closes.
- **Refused when stale.** When the saved layout changes while its review is open, the same click says "The room or manifest changed. Preview again." and nothing takes the clipboard.
- **Refused in the second profile until its requirement is met.** A profile that has never saved anything refuses the pasted text because the required package is missing, and saves nothing. With the base installed at version 1 it refuses again, because version 2 is required.
- **Refused when it is not plain supported data.** With the requirement met, the same text is still refused, each time on the import screen with its own sentence and no approval button, when it carries an extra key, a manifest field outside the supported seven, a layout for another version, an exit that cannot be reached, padding past 6 KiB, or a cut-off end.
- **Installed, restarted, updated.** The untouched text shows its title, ID, version, description, colour, minimum dependencies and rows for review and installs with one approval; the manifest and the layout are saved together and the room can be walked to its exit. After a restart the room is still there and walking it saves nothing. A second copy from the first profile, at version 2 with a different room, says "This replaces the existing tile layout." and updates both. The older text, and the same text again, are refused with "Update needs a higher version."
- **The same text both ways.** A copy made from the second profile is byte for byte the text it was given.
- **Removed.** The required package cannot be removed while the other requires it. Removing both leaves no package and no layout, and the rest of the profile as it was.

`tests/community_catalog_smoke.py` gained three saved catalogs whose entries are each valid but whose requirements no longer hold: a required package that is not saved, one saved at too low a version, and two packages that require each other. Each is not listed, not loaded and not replaced, the screen says the saved catalog cannot be read, and a manifest or bundle install is refused with "Installed package dependency graph is invalid."

Six changes were tried in a scratch copy, one at a time. Each made a rehearsal fail and each was put back and compared byte for byte: copying one character more than was shown fails the clipboard comparison; copying without checking that the room is unchanged fails the stale stage; accepting a bundle whose requirement is not met fails in the empty profile; accepting a fourth key fails the refusals; saving the manifest without its layout fails the install; and reading a saved catalog without checking its requirements lists all three of the new saved catalogs.

No source file changed: this is evidence about behaviour that was already there. Results here, on Godot 4.8: the carried-room rehearsal (about 20 seconds), the catalog rehearsal and the 78 unit tests pass.

Limits. Both packages are fixtures written for this test, not made by a third party, so this is not yet the third-party package the roadmap names. The text travels through the system clipboard of one X11 display, between two profiles on one machine; the native file chooser is not involved and no file is read. Source scene on Linux, not a packaged app, and no person has tried it.

### A saved community room this build cannot read

The Community Catalog checks a saved tile room every time it opens, and offers the room only when the check passes. Until now a room that failed the check was left out without a word: the package was listed with no **Enter** and no bundle export, and nothing on the screen said that a room was saved for it. Approving a new layout then replaced the saved one, and the approval screen did not say so either (the bundle review already did).

Two sentences were added, in eight inserted lines across `community_layout.gd` and `world_packages_panel.gd`:

- **Beside the package.** "This build cannot read the tile room saved for <title>, so it is not offered. Approving a new layout replaces it." It is shown only when something is saved for that package and the check fails. A package with no saved room shows nothing new.
- **Before the approval.** "This replaces the existing tile layout." It is shown on the layout approval screen whenever the package already has a saved room, readable or not.

Nothing else changed. The check itself is the one that was there, an unreadable room is still neither offered nor loaded, and opening the catalog still writes nothing.

The catalog rehearsal now also runs these, each in its own engine process on a saved profile written by hand:

- **Seven rooms the build cannot read**, each saved for the first of two installed packages: saved for version 1 while version 2 is installed; thirteen columns wide; a tile character the build does not know; an exit that cannot be reached; an extra `script` key; text cut off before its end; and the layout stored as an object instead of text. For each one the catalog still lists both packages, shows the sentence once, offers no **Enter** and no bundle export for that package, still offers **Review tile layout**, does not show the whole-catalog notice, and leaves the profile's bytes and modification time as they were.
- **Replacing one.** Starting from the cut-off room: a first layout previewed for the other package, which has no saved room, does not show the replace sentence and is left without saving. A layout previewed for the first package shows it; after the approval the room is offered and the notice is gone. A second layout for the same package shows the sentence again. The saved profile then holds the second layout for that package only, and the catalog and every other section are unchanged.
- **A room under an ID no installed package has.** Nothing on the catalog names it, the installed package's own room is still offered, no notice is shown, and opening the catalog leaves the profile unchanged.

Before the change, all seven unreadable rooms failed the new check with "was left out without the catalog saying that it could not be read". Three changes were then tried in a scratch copy, one at a time, each put back and compared byte for byte: removing the replace sentence fails the replace stage; showing the notice for any package without a room fails the first unreadable room, because the second package has none; and showing the replace sentence always fails the replace stage at the package that has no saved room.

Results here, on Godot 4.8: the catalog rehearsal, the carried-room rehearsal, the built-in check and the 78 unit tests pass. The contrast pass is unchanged at 2,088 texts on 66 screens and 2,288 texts on 70 screens with saved work, because it opens the catalog with a readable room and stops before the approval screen; the two new sentences are not measured by it (the notice beside the package is measured now, and "This replaces the existing tile layout." where the bundle review shows it; the layout approval screen is still not opened; see "Text contrast on the screens a chosen file or folder leads to" at the end of this document). `npm test` reports 371 passed and 1 skipped, and the baseline rehearsal exits 0.

Limits. The notice says that the room cannot be read, not why. A room saved under an ID that is not installed is not shown anywhere, and installing a package with that ID later erases it without a notice, as installing always has. Source scene on Linux in headless engine processes, not a packaged app; no person has tried it and no screen reader has read the new sentences.

### Text contrast after the colony map was redrawn

The redrawn colony map also changed how all text is drawn (`project.godot`: light hinting, quarter-pixel glyph positions, a linear texture filter). Thin strokes are now spread over two pixels, so the most solid pixel of a small text can stop short of the colour the application asked for. The contrast check required every text to get nine tenths of the way from its background to that colour and stopped otherwise. On the merged tree it stopped twice, both on screens that hold saved work: the `0` in the number box of the ABYSSAL archive gets 0.836 of the way, and the name `Sable` in a crew identity's text box gets 0.884. The pass over saved work is not in the copy of the check that ran with the redraw, so that run did not meet them.

The check changed, and nothing in the application did. A text that gets nine tenths of the way is judged as before, at the colour asked for. A text that stops short is now judged at the colour it does reach, which has less contrast than the colour asked for and never more, and the result names how many such texts there are and the faintest of them. The check still stops when a text is more than four steps of 1/255 off the straight blend between its background and its colour, when it changes no pixel, when it never gets half way (the stage measures the blend only on pixels past half way), and when a text on a disabled control stops short, because a disabled text is not judged and nothing else would notice it.

Results here, on Godot 4.8 with software rendering: 2,088 texts on 66 screens and 2,288 texts on the 70 screens with saved work pass, the lowest still 5.02 to 1. Two texts stop short and were judged at the colour they reach: the `0` at 10.04 to 1 and `Sable` at 11.14 to 1, where 4.5 is needed. The built-in check, the colony map rehearsal, the catalog and carried-room rehearsals and the package check pass on the merged tree.

`tests/test_contrast_judge.py` holds ten cases for the arithmetic, written before the change (of the nine written then, four failed and two stopped with an error). The rule was also tried on real frames in a scratch copy, on the placeholder of the SOMNIA outpost planner's seed box, which the application asks for at six tenths strength:

- As it is, the text gets 0.985 of the way and is judged at the colour asked for: 5.64 to 1.
- With the stage changed to read every text as full strength, the same pixels get 0.591 of the way. The text is judged at the colour it reaches, 5.5 to 1, passes, and is counted. Before the change this stopped the check.
- With the box also drawn at 0.87 of its strength, the text gets 0.516 of the way and has 4.46 to 1: the check fails, naming it.
- Drawn at 0.35 of its strength it never gets half way, and the check stops.

Limits. One thing was given up: a text that the stage reads at the wrong strength, or that the application draws fainter than it asked for, no longer stops the check as long as the colour on screen still meets the ratio. It is counted in the result line instead, and the check does not fail when that count grows, so the count (two today, both thin text in text boxes) is the thing to read. A text that gets nine tenths of the way or more is still judged as if it got all the way, as before. Measured on Linux X11 with software rendering only; other renderers and displays may smooth text differently.

### A community bundle read from a chosen file

Until now a community bundle could only be pasted. The Bundle Import screen now also has **Choose a bundle file**, which opens the system's file chooser for one `.json` file. The change is 42 lines added and 4 removed in `scoped_text.gd` and `world_packages_panel.gd`, and it reuses what was there: the reader that ABYSSAL and DEAD SIGNAL use for a chosen file, now with the limit passed in, and the bundle check and review that pasted text goes through.

- **Choosing reads nothing.** The chooser hands back a path. The next screen, "HYPERNET · Bundle File", names that path, says that no file has been read, and offers **Read this bundle file** and **Back without reading**.
- **One read, at that press.** The reader takes an absolute path to one non-hidden `.json` file of at most 6,144 bytes, the same limit as pasted text, and refuses bytes that are not UTF-8 text. It does not list a folder, follow a path found inside the file, or write.
- **The reviewed text is the saved text.** What was read goes through the bundle check and onto the existing review screen. Approval installs that text. The file is not opened again.

`tests/community_bundle_file_smoke.py` drives this with `community_bundle_file_stage.gd`, each stage in its own headless engine process on one disposable profile, and prints `GODOT_COMMUNITY_BUNDLE_FILE_OK`. It runs in the `export` job. The stage fires each enabled button, found by its caption, and answers the chooser by handing the application a path where a person would pick a file.

- **Thirteen files that are not such a bundle.** A `.txt` name, a hidden name, a path that is not absolute, a missing file, a folder named `folder.json`, a file one byte over the limit, a file with a zero byte, bytes that are not UTF-8, UTF-8 text behind a byte order mark, blank text, a lone `{`, a bundle with an extra `script` key, and a bundle whose requirement is not installed. Each is named on the screen, asked about, and refused with a sentence the rehearsal checks word for word; the screen stays, no approval is offered, no chosen file is changed, and the catalog stays empty.
- **Read at the press, not at the choice.** A draft is on disk when the file is chosen and is replaced before the press. The review shows the replacement and the draft is never reviewed.
- **Exactly the limit.** A file of exactly 6,144 bytes is read and installed, and its requirement, refused in the first stage, is now met.
- **Approval saves what was reviewed.** Version 2 is reviewed, the file is replaced with a version 3 while the review is on screen, and the saved catalog holds version 2. The file still holds version 3.
- **Nothing saved on the way out.** An older version from a file is refused. The chooser closed without a pick, **Back without reading**, **Cancel without saving** on the review, and a file deleted between the choice and the press each leave the saved profile byte for byte the same, with the same modification time.
- **After a restart** the catalog lists both packages and offers the room that came from the file, and opening it writes nothing.

Written first, the rehearsal failed at its first stage because the button did not exist. Eight changes were then tried in a scratch copy, one at a time, each put back and compared byte for byte, and each fails the rehearsal: reading at the choice (the draft is reviewed); reading the file again at approval (version 3 is saved); giving bundles the 8 KiB review limit, and a limit one byte higher (the oversize file is then stopped by the bundle check with a different sentence, which the rehearsal does not accept); going from the chooser straight to the review; accepting a `.txt` name; accepting a hidden name; and a **Back without reading** that reads and installs.

Results here, on Godot 4.8: the chosen-file rehearsal, the catalog rehearsal, the carried-room rehearsal, the built-in check, the package check and the 88 unit tests pass. The contrast pass exits 0 with its counts unchanged at 2,088 texts on 66 screens and 2,288 texts on 70 screens with saved work, lowest 5.02 to 1, so neither the new button nor the new screen is measured by it. `npm test` reports 371 passed and 1 skipped, and the baseline rehearsal exits 0.

Limits. The chooser is the system's own and no test operates it: the rehearsal hands the application a path where a person would pick one, so the chooser's filter and what it lets a person reach are not covered. A file saved as "UTF-8 with BOM", which some editors write, is refused as not UTF-8 text, as ABYSSAL's reader always has. A link to a file is followed, as that reader does, and no test covers it. The reviewed text can only be changed by reading again. The new screen's text is not in the contrast pass (it is now; see "Text contrast on the screens a chosen file or folder leads to" at the end of this document). There is still no export to a file: a reviewed room leaves as copied text. Source scene on Linux in headless engine processes, not a packaged app; no person has tried it and no screen reader has read the new screen.

### A colony world saved by an earlier build, opened by this one

Ledger row 1 asks for data migration evidence. The Electron harness keeps a world's colony in one `harness.db` and upgrades it on open in numbered steps (`PRAGMA user_version`; nine today). Earlier tests each covered one case: a new file, a newer file refused, a step failing part way on an empty database, a schema 2 world gaining departments, and schema 8 agents gaining the staffing columns. No test opened a populated world from each earlier layout, and none checked that the steps still build what the older code built. This change adds that. It changes no source file: tests and fixtures only.

**The saved worlds.** `test/fixtures/harness-upgrade/schema-1.json` to `schema-9.json` hold one small world per schema. Each was written by the source revision that last used that schema, driven through that revision's own command-line tool (its programming interface at schema 1, which had no tool yet): two scripted agents, a project, one file write approved and one denied, a task left queued, and, from the schema that introduced each, a department, two memories, a finished workflow and one left waiting for a person, a check, an installed plugin, a setting, and one hired and one dismissed agent. Scripted agents are test fixtures, not AI. A fixture records the schema number, the revision, the app version, the database's shape (every table, index and trigger with a hash of its SQL), every row, and the workspace folders and files. `capture.js` beside them is the script that made them; it refuses to write a fixture that holds a machine path.

**What the test does** (`test/harness-upgrade.test.js`, 12 tests, about two seconds):

- A guard: there is exactly one fixture for every schema this build can open, and each holds the kinds of rows its schema introduced. Adding an upgrade step without a fixture fails here, with the command to run.
- A pin: for each N, the first N upgrade steps of this build produce exactly the shape the revision at schema N recorded. Editing an old step, which would leave existing worlds different from new ones, fails here.
- One test per saved world. The world is rebuilt at its own schema in a disposable profile and a recovery copy is made. This build then opens it. Afterwards the file is at the current schema, passes SQLite's integrity and foreign-key checks, and has the same shape as a brand-new world. Every saved row reads back as saved; a column added since holds its declared default; a table added since is empty; the memory search still finds the saved memory. Opening adds nothing to the world's history. Then the world is used through the command-line tool: status, the queued task runs to done, the waiting workflow is approved and finishes, a new task is added whose file write waits for approval and is then written, the saved check passes and the saved plugin answers. A recovery copy of the upgraded world restores and opens.
- The way back, in the same tests. A build that knows only the earlier schema refuses the upgraded file ("newer than this app understands") and leaves its bytes as they were. The recovery copy made before the upgrade restores at its earlier schema, opens under the earlier steps with its projects and its history plus the one restore record, and upgrades again from there.
- A step that stops part way: with step 6 made to fail after doing its work, a schema 2 world stays whole at schema 5 with every row as saved, and the next ordinary open finishes the upgrade.

**Checked against the old code itself, once, by hand.** Each of the eight earlier revisions' own code was pointed at a world this build had upgraded and at a recovery copy made before the upgrade and restored by this build. All eight refused the upgraded world with the sentence above and left the file unchanged; all eight opened the restored copy, listed what it holds (its projects at schema 1, its agents and project from schema 2 on), and left its schema number alone. This run is not part of the suite, since the old revisions are not in the tree.

**Negative checks**, each in a scratch copy and each failing as it should: an old step edited (step 3's default changed); the newest step rewriting saved rows, filling a new column, deleting a history row, and adding one; the newest fixture removed; the refusal of a newer file switched off; steps run outside a transaction; a database handle left open by the test (the temp-folder hook fails the file, as Windows would); and a project's workspace folder dropped from a fixture.

Results here: `npm test` reports 384 tests, 383 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. The packaging scripts copy only `src/core`, `src/desktop`, `src/harness`, `src/plugins` and `src/ui`, so the fixtures are not in a packaged app.

One thing the rehearsal turned up and this change leaves alone: a project whose workspace folder is missing makes every file tool fail, and the tool call records that error, yet a scripted agent's task still ends "done". The first draft of the fixtures did not record empty folders and hit exactly this; the fixtures now record folders, as the old revisions create them with the project.

Limits. A fixture holds the rows the old code wrote, not the old file's bytes: the test rebuilds the file with this build's SQLite, so page layout, free pages and anything an older SQLite wrote differently are not exercised. The memory search index is rebuilt from the rows and its internal tables are not pinned. The worlds are small and hold no worker or worker-job rows. The earlier revisions were never released or tagged, so these are source revisions, not shipped versions. The app makes no copy of a world before upgrading it: going back depends on a recovery copy the person made first, and a restored copy comes back disarmed (plugins, checks and settings removed, workflows switched off, open work cancelled) without workspace files, which a recovery copy does not carry. The recovery check compares schema text that includes tables SQLite writes for the search index, so a future SQLite that words those differently could refuse older recovery copies; that is an inference from reading the code, not something seen. Only the colony database is covered: profile files outside it, and the Godot editions' saved profiles, have no rehearsal across versions here. No package was installed, upgraded or rolled back on a real machine.

### A traveler hired in Electron, taken into this edition under the same ID

The ledger's phase 3 remainder was "Cross-edition identity". This change carries one thing between two editions, one way, by hand: who a crew member is. The Electron edition writes a small file naming who is on staff; a person chooses that file in this edition's Crew Quarters, reads it, reviews one identity and approves it; the traveler then exists here under the ID Electron gave it. Nothing else crosses, and neither edition opens the other's saved data.

**Electron side.** The harness command-line tool gains `agent export --out <file> [--agent <name>]`. The file is JSON with exactly four fields: `format` (`liminal-identity/1`), `edition` (`electron`), `exportedAt` and `identities`, each identity being exactly `id`, `name` and `profession`. It carries no provider, endpoint, key variable name, model, avatar, permission, memory or task history. Agents who were fired are left out. The file is created new with owner-only permissions (0600) and an existing file is never overwritten. There is no control for this in the window; it is a command-line step. `test/identity-card.test.js` (4 tests) pins the card's shape and key order, the missing fired agent, the absence of provider text, and the command's behaviour.

**This edition's side.** Crew Quarters' local-identities screen gains "Read an Electron crew file". It opens the system's file chooser; the chosen path is shown on a second screen and the file is read only at the press of "Read this crew file" (once, through the existing scoped reader: `.json` only, absolute path, not hidden, at most 8 KiB, UTF-8). The reader (`src/crew_card.gd`) refuses anything that is not exactly the shape above, more than 16 identities, an ID that is not a lowercase UUID or appears twice, a name the roster's own rule refuses (one line, up to 64 UTF-8 bytes, no control or direction-changing characters, no leading or trailing space), and a profession over 40 characters or failing the same rule. One bad entry refuses the whole file. A readable file lists its identities; one already on the roster is shown as such with its current name here, and the others each lead to a review screen showing the name, the profession ("shown here, not saved"), the Electron ID and the ID in this edition. "Add <name> as a local traveler" calls the roster's new `adopt`, which saves `{"id","name"}` and nothing else.

**The ID.** An Electron agent ID is a UUID; a crew ID here is `crew-` followed by 32 lowercase hexadecimal digits. The carried traveler's ID is `crew-` plus the UUID's 32 digits with the hyphens removed, so either form can be worked out from the other and the two editions name the same identity.

**What the newcomer may do: nothing yet.** `adopt` refuses an ID if the saved profile holds any text containing it, so switches, journeys or records saved earlier under that ID cannot attach to the arrival, and it refuses when the roster is full or already has the ID. A custom traveler's permissions are closed unless a saved Boolean true opens one, so the arrival has every model and worker gate closed until the person opens one in Crew Quarters, as for a traveler created here.

**Rehearsal.** `tests/crew_card_smoke.py` with `tests/crew_card_stage.gd` (headless, about 15 seconds, in the `export` job after the Electron memory rehearsal; last line `GODOT_CREW_CARD_OK`). The real Electron command line hires two agents in a disposable world and exports them; every stage is a fresh engine process against a disposable profile that goes through the World Directory and Crew Quarters by button text. It checks: 39 files refused with the stated sentence, none listing anything and none causing a profile to be written (another extension, a hidden file, a relative path, a missing file, a file over the limit, a NUL byte, Latin-1 bytes, a blank file, a byte-order mark, text that is not JSON, a bare list, another format or edition, an extra top-level field carrying permissions, a missing or malformed time stamp, identities that are not a list, an empty list, 17 identities, entries with extra, missing or mistyped fields, five kinds of unusable ID, six kinds of unusable name, three kinds of unusable profession); the two-press read and the list; every way back out, with no profile written; Ada added under her Electron ID with the saved profile holding the ID once, her name, and neither the Electron-form ID, the profession nor the other identity; every gate reported closed for her (Ollama, the offline fixture, the local model, the local worker, and two remote providers); the same file read again offering only the other identity; after a restart, Ada still there, renamed (same ID) and aboard a train to another world under that ID with gates still closed; a profile in which switches were already saved under the second identity's ID refusing that identity and staying byte for byte as it was; the same identity added once that record is gone, as reviewed, although the file was rewritten with another name between the read and the approval; a full roster of 16 refusing one more; and the Electron world's files byte for byte unchanged with the same two IDs on staff.

**Negative checks**, each in a scratch copy and each failing as it should: the held-records refusal removed; the name rule skipped in the reader; an extra top-level field allowed; the profession saved into the name; an uppercase ID folded to lowercase; the roster limit skipped in `adopt` (the stored roster then reads as empty, which is why the limit is checked before saving); 17 identities read; a switch opened on arrival; the file read at the choice instead of at the second press; the list not checking the roster; the time stamp unchecked; the profession unchecked. On the Electron side, adding the provider to the card fails 2 of the 4 tests.

Results here: `npm test` reports 388 tests, 387 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. On Godot 4.8: the crew-file rehearsal, the recovery-restore rehearsal, the built-in check and the 95 unit tests pass. The contrast pass exits 0 with 2,089 texts on 66 screens and 2,289 on the 70 screens with saved work, one more each than before; that pass already visits the local-identities screen, so the added text is read as the new button there (an inference from the count, not from a listing). The lowest is still 5.02 to 1.

Limits. One direction only: nothing goes from this edition to Electron (a later section, on a traveler made in this edition, changes that), and the 3D edition has no reader (a later section, on a traveler signed in at the 3D Archive, changes that too). Identity only: the roadmap's phase 3 asks that task history and grants survive a move unchanged, and none of that is carried or attempted here; a traveler's Electron history, provider, avatar and profession stay in Electron. Nothing links the two afterwards: a rename or a firing in one edition does not reach the other, and reading a newer file does not update a traveler already here. The file is not signed and has no checksum, so a file of this shape written by anything else is accepted; what it can produce is a local traveler with a chosen ID, a name and nothing granted. The held-records refusal is a plain text search of the saved profile for the ID, so it is cautious rather than exact. Electron allows a name of 60 characters, which can be more than 64 UTF-8 bytes, and such a name refuses the whole file; so does one unusable entry among many (export fewer with `--agent`). The system's file chooser is not operated by any test: the stage answers its signal with a path, as the bundle-file rehearsal does. The three new screens (the chosen file, the list, the review) are not in the contrast pass; only the button that leads to them is (all three are now; see "Text contrast on the screens a chosen file or folder leads to" at the end of this document). The rehearsal is Linux and source only: not a packaged app, not Windows or macOS, and no person has done it by hand.

### A model endpoint that answers badly, or never

A loopback fixture on the fixed Ollama address picks its reply by the fixture model named in the request, and a second loopback port stands in for somewhere a reply might point. Each case has its own disposable profile: the desktop queues a review task through its own form and saves one approval, and the one-shot worker sends it. In one case the desktop sends it with its approve button and stays open instead.

Twelve replies are checked in about forty seconds:

- A 302 to the second port is not followed; the task fails with "The model request failed, was redirected, or timed out."
- A 307 to the second port is not followed either. Godot 4.8 does not treat it as a redirect, so the task fails with "Provider returned HTTP 307. Check model access and provider settings."
- A 429 with `Retry-After`, and a 503 sent from the desktop, fail with the same status sentence. Nothing waits and nothing retries.
- A reply that declares one byte more than 65,536, and one that gives no length, says only that it ends when the connection does, and runs past the limit without ending, both fail with "The response exceeded the size limit."
- A reply of exactly 65,536 bytes is kept, with the answer cut to its first 5,000 characters.
- A finished reply with no length, no chunks and no word that the connection will close is not taken as a reply, and neither is a sign-in page served with status 200. Both fail with "The response did not contain a finished plain-text reply."
- A reply marked unfinished fails the same way, and the token counts it carried (7 in, 3 out) are still recorded for the day.
- A reply that asks for a tool call fails the same way. Nothing runs.
- A connection dropped before any status line fails with the first sentence above.

In every refused case the fixture received exactly one request and the second port none. The task is saved as failed with that fixed reason and nothing else from the reply: a marker the fixture puts in the body of every refused reply is in no file under the profile and in nothing the worker, the desktop or the engine prints. One attempt is counted against the day, the approval is gone, the reviewed note is unchanged, and a second worker run answers "No approved worker job." and writes nothing. The reopened desktop shows the reason, offers no review, preview, send, stage, cancel or keep button, and writes nothing. The desktop that sent the 503 case shows the reason in its status line when the reply lands.

A second mode leaves two requests unanswered at once: one endpoint never sends a byte, the other sends a chunked reply one byte every half second and never reaches the end. Each worker ends by itself between 118 and 145 seconds with the first sentence above, which is the request's own 120 second deadline (the default; a later section, on a reply time limit chosen at approval, adds longer ones) and not the worker's longer window, and saves the same failed record. That mode takes about two minutes and runs on the second hosted machine, after the archive comparison.

One source change, three lines in `editions/godot/src/crew_chat.gd`. Godot stops reading at the body limit and reports that as its own result, so the existing size sentence could not be reached through the real transport and an over-limit reply was saved with the general failure sentence. The reader now maps that result to the size sentence. Fifteen deliberate breaks of a scratch copy each make the rehearsal fail: redirects followed, the size limit removed, the new mapping set aside, the status check removed, reply text added to the saved reason, the reply printed, the reply written to another file in the profile, an unfinished reply accepted, a tool-call reply accepted, the attempt not counted, the approval not consumed, the answer not cut, the desktop status not set, a send button added to the failed task, and the request deadline raised past the worker's window.

Run it on Linux with nothing listening on 127.0.0.1:11434: `python3 editions/godot/tests/model_reply_guard_smoke.py "$(command -v godot)"`, and again with `--unanswered` for the slow mode.

Limits. This is a synthetic local endpoint on the Ollama address only: no model, no inference and no provider account. The Claude, OpenAI and LM Studio paths are not exercised here; the first two use fixed HTTPS addresses that a loopback fixture cannot stand in for. It is headless Linux source, not a packaged app, and the desktop sends one case only. The 307 result and the refusal of a reply without a length are the engine's behaviour, recorded as seen in Godot 4.8; another engine release may differ and would fail this check rather than pass silently. The app cannot tell a slow honest model from one that drips forever: both end at 120 seconds, so this is the opposite of long-running work, which stays open in the ledger (a later section, on a reply time limit chosen at approval, changes that). A refused reply still spends one of the day's requests, `Retry-After` is neither shown nor honoured, and a real provider may bill for a request that was refused here. A compressed reply and a reply in a wrong character set are not covered.

### A published document longer than 8 KiB

Ledger row 11 left open "a document longer than the 8 KiB limit". The evidence archive could already hold a note of 32 KiB, but the reader behind "Choose a local text source" was the shared 8 KiB one, so a longer document could only be pasted in. The archive now has its own reader for a chosen file, `ScopedText.read_selected_document`, with the same rules as before (one non-hidden .md, .txt, .json or .csv file, valid UTF-8, no zero byte, read only when the confirmation button is pressed) and the Archive's own limit: 32,768 bytes. A larger file is refused with "This file is larger than the 32 KiB Archive limit." and nothing of it is kept. The two older readers, which every other screen uses, still stop at 8 KiB.

Reading the search code for this turned up a second thing. A search listed the first ten matching lines and stopped without saying so, which on a short note rarely mattered and on a long document misleads. The search now reports when more lines match, and the screen adds one sentence under the ten rows: "More lines match. Only the first 10 are listed; add words to narrow the search." A search with ten matches or fewer reads as before.

`editions/godot/tests/abyssal_long_document_smoke.py` checks both on headless Linux, each step a separate desktop process pressing the screens' own buttons, about four seconds in all. It runs in the `export` job and prints `GODOT_ABYSSAL_LONG_DOCUMENT_OK`.

- **The limit, on a fresh profile.** A file of exactly 32,768 bytes is read, shown whole and saved; the saved note equals its text. A file of 32,769 bytes is refused with the Archive sentence, the screen stays on the read confirmation, and going back shows an archive that still has no source. Both files hold two-byte letters, so each is under 32,768 characters: the limit is counted in bytes. A 9,000-byte file is still refused by both older readers with the 8 KiB sentence and is read by the new one. None of the three files is changed.
- **A published document, on another fresh profile.** `tests/fixtures/published/uscrn-daily01-readme.txt` is NOAA NCEI's readme for the USCRN daily01 product as served on 2026-12-22: 20,377 bytes, 439 lines, kept byte for byte with its tabs and trailing spaces and pinned by its SHA-256. The saved note equals the file's text exactly. Everything asked of it is worked out from those bytes by the test: a search that lands on one line past the 16 KiB mark; one that lands on two lines, one before the 8 KiB mark and one past the 16 KiB mark; one with exactly ten matching lines, listed without the new sentence; one with eleven and one with twenty-two, each listing the first ten and then the sentence, the eleventh match absent.
- **Citations refused**, each with its sentence and nothing saved: the quote placed on the line before its own; a sentence that runs over a line break, as a quote of either line; the quote on the last line of the document; an inference with no line; a line of spaces only, past the 8 KiB mark; and the line after the last.
- **Citations saved and reported**: an exact quote from line 394, past the 16 KiB mark; an inference resting on line 228, between the 8 KiB and 16 KiB marks; and an open question with no line. The saved report is written twice to separate folders, points at those lines and at the revision of exactly this title and text, carries no source text beyond the quote and no path, and leaves the fixture and the profile as they were.

The existing desktop rehearsal follows the change: its oversized file is now 36,000 bytes and its expected refusal is the Archive sentence. Fifteen deliberate breaks of a scratch copy each make the new rehearsal fail and each was put back: the screen sent back to the 8 KiB reader; the Archive limit one byte higher, one byte lower, counted in characters, and with its size check removed; either older reader widened; the old sentence kept; eleven or nine rows listed; the sentence dropped, or said at exactly ten matches; the saved text trimmed; the last line treated as missing; and a line of spaces accepted as a source line.

Run it on Linux: `python3 editions/godot/tests/abyssal_long_document_smoke.py "$(command -v godot)"`.

Limits. One document, and 32 KiB is still the ceiling: a longer paper has to be split by hand, and nothing here splits it or links the parts (a later section, on a document read in parts, changes that). A search still lists ten lines; it now says so, but there is no way to page to the rest. The document is plain ASCII text from one publisher; a scanned or formatted document is not covered. The claims are chosen by this test's author; only their line numbers and text come from the file. The system's file chooser is not operated by a test, the new sentence and the changed confirmation text are not in the contrast pass (both are now; see "Text contrast on the screens a chosen file or folder leads to" at the end of this document), and this is headless Linux source, not a packaged app. No person has tried it.

### A review set taken from one chosen folder

Ledger row 9 left open "review of a chosen folder or repository". A review set could already hold eight files, but each had to be found in the system's file chooser on its own. DEAD SIGNAL can now be pointed at one folder. It lists that folder's own source files by name, and each file a person opens from the list goes through the screens that were already there: the read confirmation, the text shown before anything is counted, the label, the approval. Nothing new is counted and nothing new is saved; this is a shorter way to reach the same eight-file set.

"Choose one folder of source files" sits beside the single-file chooser on the terminal, and "Add files from one folder" on the set screen. Choosing a folder shows its path and stops: "List this folder's source files" or "Back without listing". The listing is `ScopedText.list_selected_folder`, and it is names only and one folder deep (a later section, on subfolders listed one press at a time, changes the depth):

- It takes an absolute path whose last name does not start with a dot, and refuses engine paths such as `res://`.
- It lists .gd, .js, .ts, .py, .md and .txt files that are regular files, sorted, at most 64. More than 64 is said in a sentence with the number left over.
- It leaves out and counts subfolders (a folder named like a source file included; a later section, on subfolders listed one press at a time, offers them by name instead), links of every kind (to a file, to a folder, to nothing) and other names (other extensions, a named pipe). Hidden names are not looked at, so they are not counted either.
- A folder holding more than 2,000 names is refused whole.

"Open <name> for review" leads to the existing confirmation, which reads nothing until "Read selected file for local review" is pressed. That read goes through `ScopedText.read_listed_source`, which refuses a name that has become a link or is no longer a regular file since it was listed, and then the shared 8 KiB reader. The folder's path is held in memory only, like gathered text: "List <name> again" reads the names afresh, "Forget this folder" drops it, a folder that can no longer be listed is forgotten with a sentence saying so, and a restart starts without one.

`editions/godot/tests/dead_signal_folder_smoke.py` checks this on headless Linux in about eleven seconds, one desktop process per step, each pressing the screens' own buttons. It runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. What was opened is not taken from the app's word: the test asks the kernel, through inotify watches on the folder, on the two folders inside it, on a hidden folder beside it and on the folder its links point into, which names were opened or read while each step ran.

- **Chosen.** Cancelling the chooser changes nothing. A folder given with a trailing slash is shown without it. The kernel saw nothing opened, the folder included.
- **Listed, and listed again.** A folder with eight source files, two subfolders, three links, five other names and two hidden names shows exactly the eight names in order and "Left out: 2 subfolders, 3 links, 5 other names." (A later section, on subfolders listed one press at a time, changes that sentence.) The kernel saw the folder itself opened and no name in it, and nothing in either subfolder or where the links point.
- **Refused or cut short.** A relative path, an engine path, a hidden folder, a missing folder and a file given as a folder are refused and nothing is held; the hidden folder was not opened. 2,001 names are refused; 2,000 names with two source files among them list those two. 64 source files list with no extra sentence, 65 say one more is there, 67 say three. A folder with nothing to list says so.
- **Opened.** Opening a listed file, going back and opening another reads nothing: the kernel saw no file opened.
- **Read.** A file over 8 KiB, a file with a zero byte and an empty file are each refused with their own sentence; a file with a space in its name is read, shown whole and uneditable, refused as a label until it is given one without a space, and discarded. The four files pressed are the four the kernel saw opened. Nothing was saved.
- **Counted.** Three files are taken from the list, each shown first, one relabelled `docs/notes.md`. The listing names a file already in the set, the same file taken twice is refused by the existing label rule, and forgetting the folder keeps the set. One approval saves a report equal to counts made by the test from the same text. The kernel saw those three files opened and no other. Nothing the app wrote holds the folder's path, its name or a marker placed in every file.
- **After a restart** the report is shown and no folder is held; nothing on any watch was touched, and the folder's names, sizes, times and link targets are as they were before the first step.
- **Vanished and swapped.** A held folder that is deleted is forgotten. A listed file replaced by a link to a file outside the folder is refused at the read and the outside file is never opened; a listed file that is deleted is refused the same way, and both are gone from the next listing.

Twenty-four deliberate breaks of a scratch copy each make the rehearsal fail and each was put back: the listing opening the files it names, or looking inside subfolders; hidden names, links, any extension or a named pipe offered; the names left unsorted; the 64 and the 2,000 each moved by one in both directions; the leftover sentence dropped; a relative path, an engine path or a hidden folder accepted; a link followed at the read; the folder listed as soon as it is chosen; a file read as soon as it is opened from the list; a file taken into the set without being shown; the full path offered as the label; a vanished folder kept; "Forget" not forgetting; the trailing slash kept; and the sentence about names already in the set dropped.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: `npm test` reports 388 tests, 387 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. On Godot 4.8 the built-in check, the existing DEAD SIGNAL desktop rehearsal, the mall hub rehearsal and the 95 Python unit tests pass. The terminal gained one button, so the contrast pass was run again: 2,090 texts on 66 screens and 2,290 on the 70 with saved work, one more each than before, lowest still 5.02 to 1.

Limits. This is one folder, not a repository: nothing walks into subfolders, and each one has to be chosen on its own. (A later section, on subfolders listed one press at a time, changes that: a subfolder is listed from the listing above it.) A set is still eight files of 8 KiB each, and a report still says counts and places. Only the chosen folder's own name is checked for a leading dot, so a folder inside a hidden one is accepted, and a chosen path that is itself a link to a folder is followed. The check for a link and the read that follows are two steps, so a file swapped between them is not caught. A file over 8 KiB is opened to learn its size, and the kernel reports a read on it as the engine opens it; the app keeps and shows none of it. Hidden names are not counted, so the "left out" sentence can understate what a folder holds. The kernel watch is Linux only. The system's folder chooser is not operated by a test: its answer is given for it. The two new screens and the new sentences are not in the contrast pass yet (both screens are now, with the sentences they show for the folder the check makes; see "Text contrast on the screens a chosen file or folder leads to" at the end of this document). This is headless Linux source, not a packaged app, and no person has tried it.

### Text contrast on the screens a chosen file or folder leads to

The contrast check opened 70 screens with saved work and none of the screens this document's later sections put behind a chosen file or folder; seven of those sections say so in their limits. It also held no saved work that this build cannot read, so the three sentences shown for that were never measured.

It now opens 26 more screens, 96 with saved work in all (97 since a later section, on subfolders listed one press at a time, added one, and 101 since another, on a document read in parts, added four):

- **DEAD SIGNAL, twelve.** The chosen folder, its listing, a listed file chosen and then read, the snapshot approval, the Review Set screen, a gathered file, the listing again with a set open, the report of a set and its copy preview, and a file chosen and then compared against the report.
- **ABYSSAL, four.** A chosen document, the document read, the import confirmation, and a search that says more lines match than the ten listed.
- **Crew identities, five.** An Electron crew file chosen, its list, the review of one identity, the roster after it is added, and the list again with that identity already here.
- **Community catalog, two.** A bundle file chosen, and its review.
- **Saved work this build cannot read, three.** A tile room the catalog cannot read, a saved catalog in a format it cannot read, and a last report the DEAD SIGNAL terminal cannot read.

The system's chooser is not operated. The driver (`tests/contrast_x11_smoke.py`) writes seven small files into its own temporary folder: two source files, a document, a crew file, a bundle, and a picture and a file in a subfolder for the listing to leave out. The stage opens each screen with the path the chooser would have handed over, and the reading, listing and reviewing after that are the application's own. No screen can write the three unreadable kinds of saved work, so the stage puts them into the profile it holds in memory, as another build or a hand edit could leave them on disk. For each new screen the driver requires the sentences that screen is for to be among the texts measured, so a screen that shows something else stops the check.

A measured text is stored cut to 70 characters, which hid the sentences inside longer labels from that requirement. The stage now also keeps the first 600 characters (700 since a later step) of a longer text and the driver looks there. The measurement did not change: a long text is one measurement, because its sentences share one colour.

Found and fixed: three of the new screens failed. The source text shown uneditable on DEAD SIGNAL's file read, snapshot approval and gathered file screens measured 2.62, 2.59 and 2.68 to 1 where 4.5 is needed. Those boxes do not wrap lines, so a long line gives them a sideways scroll bar; the engine draws the box's last visible line underneath that bar, and its default sideways bar lets the text show through. The theme already drew the vertical bar solid. `project_theme.tres` now gives the sideways bar the same solid track and handle in the same colours, on every screen. Text under a bar is now hidden, not faint, and is reached by scrolling. No threshold and no expected text was changed to pass. Wrapping the lines would also have removed the bar, but these screens are read by line number.

Results here, on Godot 4.8 with software rendering: 2,090 texts on 66 screens of a new profile and 3,073 texts on 96 screens with saved work pass, the lowest still 5.02 to 1 in both. Four texts with saved work stop short of the colour asked for and were judged at the colour they reach. They are the two thin texts already known, each now seen on one more screen: the `0` in ABYSSAL's number box (10.04 and 10.26 to 1) and the name `Sable` in a crew identity's text box (11.14 to 1 twice). Three texts on disabled controls with saved work are exempt and were not judged, the `Move North`, `Move South` and `Move West` buttons of the catalog's tile room, the lowest at 4.22 to 1. The whole pass takes about two and a half minutes. The built-in check and the 127 Python unit tests pass with the theme change.

Four changes were tried in scratch copies, one at a time, and each made the check fail:

- The folder listing without its "Left out: ..." sentence: the driver stops and names the missing sentence on the Folder Listing screen.
- The four sideways scroll bar lines taken out of the theme: the same three texts fall short, at 2.59 to 2.68 to 1.
- The driver starting the saved-work pass without the folder of files: the stage stops with "Contrast stage: --saved needs --chosen and the folder of files the driver made."
- The crew review's label drawn at 0.42 of its strength: it has 4.07 to 1 and the check fails, naming it. At 0.52 the same label still meets 4.5 to 1, and the check passes it.

Limits. Linux X11 source with software rendering and one window size, as before; nothing here is about a packaged app, Windows, macOS or a screen reader. The chooser is not operated, and the files are small ones written for this check. Only the states visited are measured. Not visited: every refusal sentence (a file over a size limit, a hidden or missing folder, a refused crew file or bundle), the sentence for more than 64 source files, an empty listing, the notice for a set saved before sets were checked, the layout approval screen (its sentence is measured where the bundle review shows it), and a bundle that needs a higher version. Text that a scroll bar covers is not measured. The three unreadable kinds of saved work are set in memory, not read from a file on disk; the rehearsal of each feature covers the reading. One thing seen and left alone: DEAD SIGNAL counts a `#` comment line in a GDScript file as a heading (the check's source file shows "Headings · lines 1, 3, 4"), which is a place to read, not a finding.

### A traveler made in this edition, taken into an Electron world under the same ID

The ledger's phase 3 remainder began "An identity carried the other way". This change carries one traveler the other way, by hand: a person reviews and saves a small file in this edition's Crew Quarters, and the Electron harness command line takes that traveler in under the same ID. As in the first direction, the file says who the traveler is and nothing else.

**This edition's side.** On Crew Quarters' local-identities screen every traveler who is on staff gains "Export <name> for the Electron edition", directly after their Rename button. A dismissed sub-agent keeps Rename and has no export button. The button opens "Crew Quarters · Export One Identity", which shows the whole file before anything is written: `format` (`liminal-identity/1`), `edition` (`godot`), `exportedAt` (UTC, to the millisecond) and one identity with exactly `id` and `name`, indented by two spaces. "Back without saving" writes nothing. "Save crew file for <name>" writes exactly the reviewed text to `crew-identity.json` in a new folder named `crew-identity-` plus 24 random hexadecimal digits, beside the profile. The person does not choose the place; a pending file is written first and renamed; a folder that already exists is never used, so nothing is overwritten, and a second save makes a second folder and leaves the first as it was. The saved screen shows the path and offers "Copy file path". Neither the review nor the save changes the profile file. The save is refused with "The traveler changed. Review a fresh export." when the traveler was renamed or let go between the review and the press, and with "Only the writer of a readable profile can export a traveler." when this window may not write the profile; in both cases nothing is written. The code is `preview_export` and `save_export` in `src/crew_card.gd` and one screen in `src/station.gd`.

**The ID.** The rule of the first direction, read backwards: a crew ID here is `crew-` plus 32 hexadecimal digits, and the file carries those digits written as a UUID (8-4-4-4-12), the form an Electron agent ID has.

**Electron side.** The harness command-line tool gains `agent import --from <file> [--agent <name>] [--profession <P>] --provider <K> …`, with the provider options of `agent add`. The file is opened only when it is a regular file (a link is refused, with `O_NOFOLLOW` where the platform has it), at most 64 KiB and strict UTF-8. It must have exactly the four fields, the format line, `edition` `godot`, a full UTC time, and 1 to 16 identities of exactly `id` and `name` with no ID twice; a file written by the Electron edition is refused with its own sentence. A file naming several travelers needs `--agent`. `Harness.adoptIdentity` then adds one agent under the file's ID with what `agent add` gives and nothing more: the profession (Engineer unless `--profession` says otherwise) and the provider are chosen at that moment, and no permission, memory or history comes along. It refuses a name longer than the 40 characters an agent name can have, an ID already on staff ("This traveler is already on staff here as <name>."), an ID that was let go ("Rehire them in HR instead.") and an ID that appears anywhere else in the world's records, so nothing saved earlier under that ID can attach to the arrival. The `agent.created` event records `origin: "godot"`. Nothing in the window calls any of this, and it reads no key. (A later section, on a window screen for taking a Godot traveler into an Electron world, adds a Command Mode section that calls the same reader and `Harness.adoptIdentity`.) `test/identity-import.test.js` has six tests.

**Rehearsal.** `tests/crew_card_export_smoke.py` with `tests/crew_card_export_stage.gd` (headless, about 13 seconds, in the `export` job after the crew-file rehearsal; last line `GODOT_CREW_CARD_EXPORT_OK`). Every stage is a fresh engine process on one disposable profile. Four travelers are typed into the Crew Quarters field. The driver checks the buttons and the review screen word for word; that leaving the review writes nothing; that the saved file is byte for byte the reviewed text, alone in its new folder; that a second save makes a second folder; that the profile bytes are the same after every export; and the file's fields, order, time (within five minutes of the run) and indentation. It then runs the real Electron command line on the saved files in a disposable world with the scripted provider: the traveler is on staff there under the same 32 digits with the exact success sentence; a second import, from either saved copy, is refused; a traveler named "Zoë Åkesson" arrives with the profession given at import; a 43-character name is refused with the rename sentence; Electron's own export of the arrival is refused by Electron's import, and this edition's existing reader shows it as someone already on the roster; this edition's reader refuses the file this edition wrote. A traveler renamed after the review and a sub-agent let go after the review each stop the save, a fresh export of the renamed traveler is then taken in, and a profile that may no longer be written stops the save.

**Negative checks**, each in a scratch copy and each failing the rehearsal as it should. In this edition: the file saying `electron`; the ID without its hyphens; the review writing at once; a stale review saved; a read-only window writing; a let-go sub-agent exported; an export button for a let-go sub-agent; one fixed folder instead of a new one; the pending file left beside the saved one; the profession added to the file; an export writing to the profile; the time without thousandths; saved text that differs from the reviewed text; the file on one line; the export buttons left off the screen. In a copy of the Electron code: a new ID given instead of the file's; a repeat import accepted; the long name accepted; `--profession` dropped; the sentence for a file written by the Electron edition removed.

Results here: `npm test` reports 394 tests, 393 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. On Godot 4.8: this rehearsal, the crew-file rehearsal of the first direction, the Electron memory rehearsal, the built-in check and the 127 unit tests pass. The contrast pass exits 0 with 2,090 texts on 66 screens, as before, and 3,078 on the 96 screens with saved work, five more than before, each of them one of the new export buttons; the lowest stays 5.02 to 1.

Limits. One traveler per review and per command. The ID and the name only: the roadmap's phase 3 asks that task history and grants survive a move unchanged, and none of that is carried or attempted in either direction. Profession and provider are chosen at import. Nothing links the two copies afterwards: a rename or a dismissal in one edition does not reach the other. The file is not signed; whoever can write a file of this shape can name any ID that the Electron world has not seen. Only a traveler on staff can be exported, and a name over 40 characters must be shortened first. This edition's own reader still refuses a file this edition wrote, so nothing goes from one Godot profile to another this way. The Electron side is the command line only; there is no window screen. (A later section, on a window screen for taking a Godot traveler into an Electron world, adds one.) The system's file chooser is not operated: this edition saves beside the profile and the command takes a path. The review and saved screens are not in the contrast pass. The read-only case is set in memory rather than by a second window, and a headless engine has no clipboard, so "Copy file path" is pressed but what it copied is not checked. The check that an ID is unknown reads every table of the world, so it takes longer in a larger world. Linux source with a headless engine and Node on the same machine; no packaged app, Windows or macOS, and the 3D edition has neither a reader nor a writer.

### Subfolders of a chosen folder, listed one press at a time

Ledger row 9 left open "a repository walked beyond one folder's own files". A chosen folder listed only its own source files, and every folder below it had to be found again in the system's chooser. The Folder Listing screen now also names the folders directly inside the one it shows, and each is listed by its own press, down to eight folders below the chosen one. Nothing walks on its own: one press opens one folder, reads its names and opens no file. (A later section, on every folder below a chosen one listed in one step, adds a second button that does walk, by name only and after saying so.) A file opened from a listing below goes through the screens that were already there, and nothing new is counted or saved.

What the screen shows now:

- Up to 24 subfolders, sorted, each as "List subfolder <name>", under "2 subfolders are offered by name. This listing did not enter them." More than 24 is said with the number left over and the advice to choose one of those as its own folder.
- A listing below the chosen folder says where it is ("This is the subfolder sub/deeper of the selected folder.") and has "Back up to <name>", which lists the folder one above it.
- Eight folders below the chosen one is as far as a listing goes. There the subfolders are counted and not offered: "1 subfolder here is not offered: a listing goes 8 folders below the selected one and no further. Choose one as its own folder to go on."
- "Left out" counts links and other names only. A link to a folder is still a link: counted, never offered, never entered.
- A file opened from a subfolder is offered its path below the chosen folder as its label, such as `sub/deeper/leaf.md`, and the sentence about names already in the review set matches on that path, so `inner.gd` in two folders is two names.
- The terminal's "List <folder> again" names the place that is held, such as `site/sub`. A held place that can no longer be listed gives way to the chosen folder with a sentence saying so, and a chosen folder that can no longer be listed is forgotten as before.

Every listing and every read below the chosen folder walks down from it again (`ScopedText._below`): each step must be a plain name (not empty, not hidden, so not `..`, and without a backslash), no step may be a link, and there may be at most eight. `read_listed_source` makes the same walk before the shared 8 KiB reader, so a folder swapped for a link after it was listed is neither entered nor read from.

One fault in the earlier section's code was found and fixed on the way. Godot's file layer reads a backslash in a path as a slash, and on Linux a file's own name can hold backslashes. A file named `sub\..\..\outside\secret.gd` inside the chosen folder was listed by that name, and reading it asked the engine for `sub/../../outside/secret.gd`: a file outside the chosen folder. A name holding a backslash is now never listed, entered or read. It is counted with the other names.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from nine stages to fourteen. It takes about fifteen seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. The kernel is still the witness: inotify watches on fifteen folders say which names were opened while each stage ran, and a stage must account for every one. The earlier stages run again on a folder that now also holds a file and a folder with backslash names that spell a way out; its listing reads "2 subfolders are offered by name. This listing did not enter them." and "Left out: 3 links, 7 other names." The new stages:

- **Stepped.** One press lists `sub`: the kernel saw `sub` opened and no name in it. `sub/deeper` is opened only by its own press. A folder named `pkg.gd` is offered as a folder and listed. The way back up opens each folder again and nothing else.
- **Cut short.** 24 subfolders are offered with no extra sentence, 25 say one more is there, 27 say three.
- **Guarded.** The two readers are asked directly for a way up, an empty step, a hidden step, a hidden file, a name with a slash, the backslash file and the backslash folder, a link inside a subfolder and a ninth step. Each is refused, and the kernel saw nothing opened for any of them: not the folder outside, not the hidden folder, not the backslash folder. Three plain asks after them open one folder and two files.
- **Deep.** In a chain of nine folders the eighth is listed and a file is read from it. The ninth is told of, not offered, and never opened, also when the readers are asked for it by name.
- **Counted from below.** Three files from three folders below (`sub/inner.gd`, `sub/deeper/leaf.md`, `pkg.gd/inner.gd`) are each shown first and counted on one approval. The saved report equals counts made by the test from the same text under those labels. The kernel saw those three files opened and no other, the folder's names, sizes, times and link targets are unchanged, and nothing the app wrote holds the folder's path.
- **Vanished.** A held subfolder that is deleted gives way to the folder above it, and a held folder that is deleted is forgotten.
- **Turned.** A subfolder replaced by a link to a folder outside is not entered ("in: This folder could not be opened."), and a file below a folder replaced the same way is not read. The folder the link points into was never opened.

Fifty-two deliberate breaks of a scratch copy each make the rehearsal fail and each was put back. The breaks from the earlier section were run again on the rewritten code. The new ones: subfolders left unsorted; a backslash name listed, read or stepped into; a step through a link followed; a `..` step or an empty step taken; a hidden file or a name with a slash read; the depth limit moved to nine or to seven, checked one step short, or taken out; the 24 moved by one in both directions; the bare name offered as the label; subfolders offered at the eighth level; each of the four new sentences dropped; the way back up missing, or leading to the chosen folder instead of one up; "Back to the folder listing" leading to the chosen folder instead of the subfolder; a refused step or a lost place not said; names already in the set matched by bare name; and a step into a folder that cannot be listed taken anyway.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: `npm test` reports 394 tests, 393 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. On Godot 4.8 the built-in check, this rehearsal, the existing DEAD SIGNAL desktop rehearsal and the 156 Python unit tests pass. The contrast pass gained one screen, the listing of a subfolder, and its folder listing is now required to show the new sentences and the "List subfolder" button: 2,090 texts on 66 screens of a new profile, as before, and 3,110 on 97 screens with saved work, lowest still 5.02 to 1 in both.

Limits. This is still not a repository walk: nothing is listed or searched across folders in one step, and nothing says what lies below a folder before it is pressed. (A later section, on every folder below a chosen one listed in one step, changes the listing half of that: the names below are listed by one press. Nothing is searched.) (A later section again, on one word looked for in every listed file of a chosen folder, changes the searching half: one typed word is looked for in every file that listing names, by one press.) A folder shows 64 files and 24 subfolders of at most 2,000 names, eight folders deep; past any of those, a folder has to be chosen on its own. A set is still eight files of 8 KiB each, and a report still says counts and places. Only the steps below the chosen folder are checked: the chosen path may itself be a link or lie inside a hidden folder, and a path picked in the chooser is not checked for a backslash, so a chosen file or folder whose own path holds one is opened as the engine reads it. That holds for every screen that takes a chosen file. A file or folder with a backslash in its name cannot be reached from a listing at all. The check for a link and the listing or read that follows are two steps, so a swap between them is not caught. Hidden names are not counted. A folder name with a space gives a label that has to be changed before the file is taken. The sentences for more than 24 subfolders, for the eighth level and for a place that gave way are not in the contrast pass. The kernel watch is Linux only, the system's chooser is not operated by a test, and this is headless Linux source, not a packaged app; no person has tried it.

### A document longer than one Archive note, read in parts

Ledger row 11 left open "a document longer than 32 KiB". One Archive note holds at most 32 KiB, so a longer file had to be split by hand before any of it could be cited. The read confirmation for a chosen file now has a second button under the first, "Read a longer file in parts", with the sentence "A longer file, up to 256 KiB, can be read once and cut at line ends into parts of at most 32 KiB. Each part is reviewed and saved as its own Archive note." The first button and its 32 KiB limit are as they were, and so are the 8 KiB readers of the other worlds.

What happens after the second button:

- The file is read once, by the same bounded reader with the same refusals (`ScopedText.read_selected_document_parts`). Over 262,144 bytes it is refused: "This file is larger than the 256 KiB limit for a file read in parts." (A later step raised this to 2 MiB.)
- It is cut only at line ends. Each part takes as many whole lines as fit in 32,768 bytes, so a cut can fall inside a paragraph but never inside a line or a letter. A line longer than one part cannot be placed, and the whole file is refused: "A line of this file is longer than 32 KiB, so the file cannot be cut at line ends." (A later step cuts such a line inside instead.)
- A file that fits one note goes straight to the import screen as one piece, as the first button would have taken it.
- Otherwise the screen "ABYSSAL · Parts of a longer file" says "This file was read once and is held in memory only. It will not be read again. Each part becomes its own Archive note when you save it.", gives the file's name, bytes, lines and number of parts, and has one button per part, such as "Review part 1 of 2 (lines 1 to 747)".
- A part goes through the two screens a single file goes through. Its text is shown read-only, the offered title ends ", part 1 of 2", and the screen says where the part sits: "Line 1 of this note is line 748 of the file." Nothing is saved until "Save source locally" is pressed on the confirmation.
- A saved part is shown as "Part 1 of 2, lines 1 to 747, is saved as: <title>" in place of its button. A part counts as saved only while that note still holds the part's text: if the note is changed elsewhere, the part is offered again, and it needs a new title because the old one is taken.
- The Evidence Archive offers "Return to the held file (1 of 2 parts saved)" while a file is held. "Let go of the held file" forgets it and leaves saved notes alone. The held file is in memory only: closing the app lets it go too.

The size limit is on the file, not on the number of parts. A full 256 KiB file of short lines makes eight parts. A file of long lines makes more, because a part is closed as soon as the next line does not fit: fifteen at most, since any two parts in a row together hold more than 32 KiB.

`editions/godot/tests/abyssal_document_parts_smoke.py` is the rehearsal, with its stage in `abyssal_document_parts_stage.gd`. It takes about fifteen seconds on headless Linux, runs in the `export` job after the long-document rehearsal and prints `GODOT_ABYSSAL_DOCUMENT_PARTS_OK`. Every step is its own desktop process pressing the screens' buttons, and the test works out each expected part from the file's bytes on its own, in Python.

- **Published.** `tests/fixtures/published/ghcn-daily-status.txt` is NOAA NCEI's status file for GHCN-Daily as served on 2026-12-22: 38,016 bytes, 880 lines, pinned by its SHA-256 (the README beside it has the source). The first button refuses it with the 32 KiB sentence. Read in parts it becomes lines 1 to 747 (32,756 bytes) and lines 748 to 880 (5,260 bytes). The copy that was read is then replaced on disk, so what is saved can only come from what was read. Part 1 is looked at and left twice before it is saved; part 2 is refused under part 1's title and saved under another. The two notes joined in order equal the published file byte for byte, and the file in the repository is untouched.
- **Cited.** A second process on the same profile finds nothing held. It searches each note under that note's own line numbers, has two citations refused, saves three, and the report names each note, line and source revision.
- **Limits.** On files the test makes: 262,144 bytes is taken as eight parts of exactly 32,768 bytes and one byte more is refused; a line that exactly fills a part is its own part and a line one byte longer is refused; lines of two-byte letters are cut between lines and come back whole; a file with no last line end keeps its last line; fifteen lines of 16,385 bytes make fifteen parts; a 9,000-byte file comes through as one piece; a hidden name, another kind of file, a NUL byte, bytes that are not UTF-8, an empty text and a missing file are each refused with the sentence the single reader uses; and a refusal on the screen leaves nothing held. A part made only of blank lines cannot be saved as a note ("Paste nonempty plain text within 32 KiB."). A second file read in parts takes the place of the one held. After one saved note of eight is changed elsewhere, the Archive's button counts seven of eight, the part is offered again, its old title is refused, and saving it under another title makes it eight of eight.
- **Full.** A profile is filled until one more 32 KiB note does not fit in its 1 MiB. Saving a part then says "Could not save the source.", writes nothing, stays on the confirmation, and the part is still there to review.

Twenty-nine deliberate breaks of a scratch copy each make the rehearsal fail and each was put back: the part limit moved by one in both directions; the size limit set to nine parts' worth and to seven; a long line let through, or refused with another sentence; a cut made one line early; the first or last line number off by one; sizes counted in characters instead of bytes, for a part and for the file; the last line end dropped; the line count off by one; the too-large sentence changed; another kind of file accepted; the file read again from disk on the parts screen; the part's place stated wrongly; the title offered without its part; a save not recorded; "Let go" keeping the file; a changed note still counted as saved; a one-part file shown the parts screen; a refusal swallowed; a full profile reported as saved, or leaving the confirmation; the Archive's count taken from the saves made instead of the notes that still hold; the sentence about longer files removed; the button renamed; and the first button's limit widened. The count on the Archive's button was the one break the rehearsal first let through; the step that counts seven of eight was added for it, and the break now fails there.

Run it on Linux: `python3 editions/godot/tests/abyssal_document_parts_smoke.py "$(command -v godot)"`.

Results here: the rehearsal passes, and so do the built-in check, the ABYSSAL desktop and long-document rehearsals, 163 Python unit tests, the 394 Electron tests (393 pass, one skipped as before) and the baseline rehearsal. The contrast pass now visits four of the new screens (the parts of a file, a part read, a part saved, and the Archive while a file is held): 2,090 texts on 66 screens of a new profile, as before, and 3,240 on 101 screens with saved work, lowest still 5.02 to 1 in both. Fading the summary line of the parts screen to 2.67 to 1 makes that pass fail on both screens that show it.

Limits. 256 KiB is the ceiling, and a file with one line over 32 KiB, such as JSON written on one line, is refused whole. (Both were lifted by a later step: 2 MiB, and a long line is cut inside.) The parts are separate notes that share nothing but their titles: nothing links them, a search looks in one note at a time, and a citation carries its note's line numbers, so the line in the file has to be worked out from the sentence on the import screen. A passage that crosses a cut cannot be cited from one note. Cuts follow line ends only, not headings or paragraphs. The held file lives in memory: it is gone when the app closes, with whatever parts were not saved, and only one file is held at a time. A file with Windows line ends is saved with plain ones, because the text box that shows a part drops carriage returns; the reader itself keeps them. A part does not shrink to fit a nearly full profile. The system's file chooser is not operated by a test. The fixture is plain ASCII from one publisher. The contrast pass visits four of the new screens: the confirmation for a part, the refusal sentences and the line after "Let go" are not measured. This is headless Linux source, not a packaged app, and no person has tried it.

### A reply time limit chosen when a model request is approved

Ledger row 2 left open "Long-running work (a request still ends at 120 seconds)". This app ended an approved model request after two minutes whatever the model was doing, so a slow local model given a long note could not be waited for. The approval screen for a model reply now has one more control under the exact request, a list of three choices: "Wait up to 2 minutes for the reply", "Wait up to 5 minutes for the reply" and "Wait up to 10 minutes for the reply". The first is what every request had before, and it is the one already chosen.

What the choice changes:

- The limit is how long this app waits for the one request. It is not sent. The address, the headers and the body are the same for 2, 5 and 10 minutes, so the request shown for approval, its fingerprint and the consent bound to it are what they were. A key still comes only from the environment, one attempt is counted whatever happens, and nothing is sent twice.
- Sent from the window with a longer limit, the status reads "Approved model reply started. It may take up to 5 minutes." and the crew member's line reads "Waiting for <provider>, for at most 5 minutes." The cancel button is there for the whole wait. With the default both sentences are as before.
- Saved for the one-shot worker with a longer limit, the status reads "Worker approval saved for 10 minutes. No request has been sent. The worker will wait up to 5 minutes for the reply.", and the task repeats the last sentence after the earliest start and the expiry. The 10 minutes in the first sentence is how long the approval may be used, as before. It is not the reply limit.
- A saved approval carries the limit only when it is longer than the default. Two minutes saves the same ten-field version 2 record as before. Five or ten minutes saves a version 4 record, which is version 2 with one more field, `wait`, in seconds. That field is checked with the rest: a version 4 record whose `wait` is missing, is the default, or is not one of the two longer limits is refused whole.
- The worker gives its one request the saved limit and stays ten seconds past it. Without a longer limit that is the 130 seconds it stayed before. (A later step on main moved the worker's code to `src/worker_run.gd`, which a packaged app uses too. The saved limit moved with it, and the packaged app's page about the worker now names the approved limit where it said two minutes. That page was not opened in a packaged app here.)
- A limit that is not one of the three is refused before anything else happens, with "The reply time limit must be 2, 5 or 10 minutes. No request was sent.", in each place a limit is taken: when a request is sent, when a task is started, and when an approval is saved.
- A reply that arrives after its limit is not kept. The task fails with the fixed sentence "The model request failed, was redirected, or timed out.", as an unanswered request already did.

`editions/godot/tests/model_long_wait_smoke.py` is the rehearsal, with its stage in `model_long_wait_stage.gd`. It runs in real time with no clock shortened, takes a little over five minutes, runs in the `second-machine` job after the unanswered-request rehearsal and prints `GODOT_MODEL_LONG_WAIT_OK`. A loopback fixture on the Ollama address answers by the fixture model named in the request: after two and a half minutes, or never. Six cases run at once, each with its own profile and its own sender, so the longest wait is paid once. Each time is measured from the moment the fixture hears the request to the moment the sender's process ends.

- **Five minutes, worker.** The approval is saved from the screen as a version 4 record with `wait` 300. Saving sends nothing and counts nothing. The worker then sends once, gets the reply after about 150 seconds, saves it and exits 0.
- **Two minutes, worker.** The same late reply under the default limit, saved as a version 2 record with no `wait`. The request ends between 118 and 140 seconds with the fixed sentence, the worker exits 1, and the text of the reply is in no file of the profile.
- **Five minutes, no reply.** The endpoint never answers. The request ends by itself between 298 and 320 seconds: not at two minutes, and not by the worker's later guard. The failed record is the same.
- **Five minutes, desktop.** The window sends it. The stage checks the two sentences, that one request exists with a 300 second limit, and that the cancel button is offered. The window stays open for more than 125 seconds and keeps the late reply.
- **Ten minutes, desktop, cancelled.** Ten seconds past the old limit the request is still waiting. The cancel button then ends it with "Cancelled by user." and nothing is kept.
- **Ten minutes, worker.** A version 4 record with `wait` 600, and the worker keeps the late reply.
- **No request.** A seventh profile sends nothing. The list has exactly three choices, the default first and chosen. Fourteen values that are not limits are refused, among them 119, 121, 601, 300.5, a negative number, text and a list. A saved record is refused when its `wait` is any of ten wrong values, when `wait` is missing, and when the record is relabelled version 2. An unlisted limit saves no approval over the one already there, starts no task and sends nothing. Taking the permission away removes a saved approval with a longer limit too. A record changed by hand to an unlisted limit is used up and refused on the worker's own path with "The worker approval expired or was invalid. A fresh approval is needed.", the task still queued and nothing counted.

After each of the six cases the rehearsal reads the profile: the task's state and result, its three events, one counted attempt, no saved approval left, and no lock or temporary file. The read-only status commands leave the profile byte for byte and stamp for stamp. The worker, run again, answers "No approved worker job.", the window offers no button to send, keep or retry, and the fixture heard exactly one request. At the end the six requests are compared: they are the same but for the model name, and neither the number of seconds nor a number of minutes is anywhere in the address, the headers or the body.

Twenty-six deliberate breaks of a scratch copy each make the rehearsal fail and each was put back: the saved record written without the limit; a version 4 record refused; any `wait` accepted in a saved record; a longer limit saved as version 2; an unlisted limit accepted when a request is sent, when a task is started and when an approval is saved; the default set to five minutes; a version 4 approval left in place when its permission is taken away; one choice on the screen instead of three; the save button and the send button each ignoring the choice; each of the four sentences about a longer limit dropped; the request's limit fixed at 120 seconds, and not set at all; the limit not noted for the worker; the worker's own guard left at 130 seconds; the worker ignoring the saved limit; the limit left noted after a cancel, and after a reply; the limit sent in a header; the default limit made a minute longer; and a five minute limit that ends at two.

Run it on Linux: `python3 editions/godot/tests/model_long_wait_smoke.py "$(command -v godot)"`.

Results here: the rehearsal passes in about 306 seconds, and so do the built-in check, the unanswered-request rehearsal (which still ends at 120 seconds), the other four model rehearsals, the seven rehearsals that read a saved approval (the three arcade ones, recovery, the train ride restart, and the AFTERHOURS and SOMNIA desktops), the profile compatibility check, 163 Python unit tests, the 394 Electron tests (393 pass, one skipped as before) and the baseline rehearsal. Main's repainted worlds were then merged in. On that merged tree the built-in check, the worlds rehearsal that came with the repaint, the 163 Python unit tests and the contrast pass were run again and pass: 2,090 texts on 66 screens and 3,240 on 101 with saved work, as before. The lowest ratio is now 5.64 to 1 in both, because the repaint replaced the scene labels that held the earlier 5.02, and five texts with saved work are judged at the colour they reach where earlier sections counted four. No threshold was changed. The model rehearsals, the Electron tests and the baseline rehearsal were not run again after the merge, because the merge brought in only the world art, the window that draws it, its rehearsal, one workflow line and status text.

**Thirty minutes, added on 24 December 2026.** The list has a fourth choice, "Wait up to 30 minutes for the reply", for a slow model given a long note. Everything above holds for it: it is not sent, a saved approval for it is a version 4 record with `wait` 1800, and a limit that is not on the list is refused with "The reply time limit must be 2, 5, 10 or 30 minutes. No request was sent." The rehearsal has two more cases, one sent by the worker and one by the window: the reply takes eleven minutes, longer than any request could wait before, and is kept. So the rehearsal now takes a little over eleven minutes, its list has four choices, seventeen values that are not limits are refused, and eight requests are compared. Written without Godot; the hosted `second-machine` job of pull request 222 (`a8edc2b`) was its first run and passed. A build from before it refuses a saved thirty minute approval as invalid.

Limits. Thirty minutes is the ceiling. The ten and thirty minute limits are not waited out to their end here: they are shown by late replies kept and by a cancel after the old limit, while the five minute limit is waited out by a silent endpoint. This is a longer wait, not work that carries on by itself: a request still ends when the window or the worker that sent it ends, and a request left in flight by a killed sender is settled as the earlier killed-owner rehearsal describes. The limit covers the whole request, so an endpoint that drips a byte at a time is still ended at the limit, only later. A longer wait spends the same one request of the day as a short one. A build from before this change that met a version 4 record would use it up and refuse it as invalid, so the approval would have to be given again; that is read from the code and was not rehearsed. The endpoint is a synthetic loopback one on the Ollama address, with no model, no inference and no provider account. The Claude, OpenAI and LM Studio paths set the limit on the same line and are not exercised here. This is headless Linux source, not a packaged app, and the new list on the approval screen is not in the contrast pass.

(A later merge brought in the check of what the desktop tells a screen reader, which first looks for any input in the source that has no name to give one. It found this list. The list is now named "Reply time limit", that check passes on its 77 screens, and this rehearsal passes with the name in place.)

### Every folder below a chosen one, listed by name in one step

Ledger row 9 left open "a whole repository listed or searched in one step". Subfolders were listed one press per folder, so seeing what a folder holds took as many presses as it has folders. The chosen-folder screen now has a second button, "List every folder below it in one step". It leads to a screen that says what one more press will do and reads nothing. That press then lists, on one screen, the source file names in the chosen folder and in every folder below it that an ordinary listing would offer. No file is opened. A file is still read only later, on its own, from the listing of its own folder, through the screens that were already there. The whole listing searches, counts and saves nothing.

What the two screens show:

- **The question.** "DEAD SIGNAL · List whole folder" reads: "Nothing has been read. List the names of the source files in the selected folder and in every folder below it, in one step: at most 64 folders, 256 file names and 8 folders down. No file is opened, no link is followed and hidden names are not looked at. A file is read only later, on its own, from the listing of its own folder." Below it are the chosen path, "List the names in this folder and below" and "Back to the selected folder".
- **The listing.** "DEAD SIGNAL · Whole Folder Listing" says how much was listed ("11 source files in 4 folders listed by name, in one step. Nothing has been opened. List a folder on its own to open a file from it."), then one line per folder, nearest first: "Selected folder: app.gd, ...", "sub: inner.gd", "sub/deeper: leaf.md". A folder without a source file reads "no source file".
- **What was held back**, each in its own sentence with its number: "Stopped at 64 folders: 1 more folder was found and not entered.", "Stopped at 256 file names: 1 more folder was found and not entered.", "1 subfolder beyond the 24 a listing offers was not entered.", "1 subfolder more than 8 folders down was not entered.", "Left out: 4 links, 8 other names.", and how many more source files there are than the names shown, since a folder lists 64 names and the whole listing 256. When nothing was held back it says "Every subfolder these listings offer was entered.", and a folder with no subfolder to offer says "No subfolder was offered, so only the selected folder is listed."
- **A folder that cannot be listed**, such as one with too many names, stays on the screen with the reason beside its name and gets no button. Everything else is still listed, and "1 folder could not be listed. The reason is beside its name." says so.
- **One button per listed folder**: "List the selected folder on its own", "List sub/deeper on its own". Each leads to that folder's ordinary listing, which is where a file is opened. The folder is held as after any listing, so the terminal offers "List <folder> again", a review set in progress is offered from here, and "Forget this folder" is here too.

`ScopedText.list_selected_tree` asks the one-folder reader (`list_selected_folder`) once per folder, nearest folders first, so every rule of a single listing holds for each folder of the walk: plain names only, no hidden name, no name with a backslash, no link entered, eight folders down at most, 24 subfolders offered per folder. It stops before a 65th folder and once 256 names are listed, cuts the names of the folder that crosses 256, and counts what it cut. A place that is not one plain folder is refused with the sentence an ordinary listing gives.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from fourteen stages to nineteen. It takes about half a minute on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. The kernel is still the witness: inotify watches on seventeen folders say which names were opened while each stage ran, and a stage must account for every one. The new stages:

- **Asked.** The second button opens the question with its sentence, the path and two buttons. Going back, asking again and leaving opened nothing in the chosen folder, and the terminal holds no folder afterwards.
- **Whole.** One press lists the chosen folder and the three folders below it: 11 names in 4 folders, with "Every subfolder these listings offer was entered." and "Left out: 4 links, 8 other names." The kernel saw those four folders opened and no file in them. The hidden folder, the folder with a backslash name and the folder a link points to were never opened. Each of the four buttons leads to that folder's ordinary listing. One file, `app.gd`, is then opened from the listing of its own folder, and the whole listing asked for again offers "Continue the review set (1 gathered)". Forgetting the folder from there keeps what was gathered. The folder's names, sizes, times and link targets are unchanged.
- **Deep.** In the chain of nine folders the same press lists eight folders down, 9 names in 9 folders, and says "1 subfolder more than 8 folders down was not entered." The ninth was never opened.
- **At the edges.** 64 folders are all entered; 65 stop with one found and not entered, and the kernel never saw it opened. 24 subfolders in one folder are all entered, 25 leave one and 27 leave three. 256 names fit; 257 cut one name and say so; four folders of 64 names stop before a fifth, which was never opened. A folder of 67 source files lists 64 and says three more are there. A folder with no source file anywhere says so. A folder whose subfolder has too many names lists the rest and gives the reason beside that one. A link to a folder outside, one folder down, is counted and not entered.
- **Refused.** A relative path, a project path, a profile path, a hidden folder, a missing folder, a file and a folder with too many names are each refused, by the reader and by the screen, with the sentence an ordinary listing gives. The question stays on screen, no folder is held and nothing watched was opened.

Fifty-nine deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: the walk made to enter every directory it finds, to open a file, or to look inside a folder it stopped before, one too deep or the one a link points to; the order turned so the farthest folders come first; each limit moved by one in both directions or taken out; the cut names, the names past a limit, the subfolders beyond 24, the ones too deep, the links and the other names each left uncounted; a folder that cannot be listed ending the walk or dropped from it; the question skipped, or the walk or a listing run while the question is shown; the question saying nine folders down; a folder held after a refusal or not held after a listing; a refusal that leaves the question or says nothing; a button offered for a folder that could not be listed, or its reason hidden; each sentence of the listing dropped, or said when it is not true; a folder's own button walking again or leading to another folder; the folder count including one that could not be listed; the file count off by one; the path missing from either screen; and the new button removed from the chosen-folder screen. Six of them (a file opened, a look inside a folder the walk stopped before, one too deep or one behind a link, and a walk or a listing run while the question is shown) failed on the kernel's account of what had been opened.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: `npm test` reports 394 tests, 393 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. On Godot 4.8 the built-in check, this rehearsal, the existing DEAD SIGNAL desktop rehearsal and the 163 Python unit tests pass. The contrast pass gained two screens, the question and the whole listing, and the chosen-folder screen is now required to show the new button: 2,090 texts on 66 screens of a new profile, as before, and 3,299 on 103 screens with saved work, lowest 5.64 to 1 in both. With the listing's lines faded in a scratch copy they measure 2.67 to 1 and the pass fails.

Limits. This lists names and nothing else: nothing is searched, and nothing says what a file holds before it is opened on its own. (A later section, on one word looked for in every listed file of a chosen folder, adds a search of those files that says which hold a typed word and on which lines.) One press stops at 64 folders and 256 file names, goes eight folders down and enters 24 subfolders per folder. A larger tree is listed in part, with each number left over said, and the rest needs a folder chosen on its own. The order is nearest first, so in a wide tree the deep folders are the ones not entered. Hidden names are not looked at, so a folder such as `.github` is neither listed nor counted. Links are counted and never entered. The names are read once: a folder that changes afterwards is read again only when it is listed on its own. The earlier sections' limits on the chosen path itself still hold, a set is still eight files of 8 KiB each, and a report still says counts and places. The rehearsal runs the source on headless Linux and hands the folder to the chooser's own signal, so no person picked it in the system's chooser. inotify is a Linux witness, so "nothing else was opened" is shown on Linux only. The contrast pass sees the two screens for one small folder, not the stopped, cut or unlisted sentences. The packaged app is not exercised.

### One word looked for in every listed file of a chosen folder

Ledger row 9 left open "A whole repository searched in one step". The whole listing named the files and opened none, so finding which file holds a word still meant opening files one at a time. The chosen-folder screen now has a third button, "Look for a word in every listed file". It leads to a screen that says what one more press will open and reads nothing. One typed word or short phrase and that press then open every source file the whole listing names, in the chosen folder and the folders below it, and look for the typed characters in each line. What comes back is file names, counts and line numbers. No line of a file is shown, kept or saved, nothing joins a review set and no report is written. A file is still reviewed only later, on its own, from the listing of its own folder.

What the two screens show:

- **The question.** "DEAD SIGNAL · Search whole folder" reads: "Nothing has been read. Type one word or short phrase, 2 to 40 characters. One press then opens every source file the whole listing names in the selected folder and the folders below it (a later step gave the search limits of its own, 512 folders and 2,048 file names), at most 256 files of at most 8 KiB each (a later step made it 64 KiB each and 4 MiB in all), and looks for the typed characters anywhere in a line, with upper and lower case taken as the same. Only file names, counts and line numbers are shown. No line of a file is shown, kept or saved." (A later step changed its last two sentences, because the lines are now shown when asked for: see "The lines a whole-folder search found, shown on a second press".) Below it are the chosen path, a box named "Word to look for" that holds 40 characters, "Open the listed files and look for this word" and "Back to the selected folder".
- **The result.** "DEAD SIGNAL · Whole Folder Search" says what was found in one sentence, such as `"folder_marker_15" is on 5 lines, in 5 of the 8 files read in 4 folders. No line of a file is shown or kept. List a folder on its own to open a file from it.` Then one line per file that holds the word, by its path below the chosen folder, with line numbers in brackets: "sub/deeper/leaf.md: 1 line (1)", "long.gd: 12 lines (first 8: 1, 2, 3, 4, 5, 6, 7, 8)". A file shows its first eight line numbers at most and says when there are more. A file without the word is not listed.
- **What was read**, said on the screen: "Read: the gd, js, ts, py, md and txt files the whole listing names in the selected folder and the folders below it, each at most 8 KiB. Upper and lower case count as the same, and the typed characters may be anywhere in a line." (A later step made it "each at most 64 KiB and at most 4 MiB in all".)
- **What was not read.** A listed file that a single read would refuse is named under "Not read:" with that read's own reason, such as "big.py: This file is larger than the 8 KiB review limit." ("the 64 KiB search limit" since a later step) or "zero.txt: Choose a small UTF-8 text file.", and "3 listed files were not read. The reasons are beside their names." counts them. Everything the whole listing holds back is said here in the same sentences as there: folders past 64, names past 256, subfolders beyond 24 or more than 8 down, links and other names. (A later step made it folders past 512 and names past 2,048, and enters every subfolder.)
- **When nothing is found** it says so apart from when nothing could be read: `No line holds "zebra crossing" in the 8 files read in 4 folders.` against "No file was read in 2 folders, so nothing was looked for."
- **Buttons.** "List the selected folder on its own" or "List sub/deeper on its own" for each folder that has a match, and for no other. "Look for another word" returns to the question with an empty box. The folder is held as after any listing, so the terminal offers "List <folder> again", a review set in progress is offered from here, and "Forget this folder" is here too.

`ScopedText.search_selected_tree(path, word)` walks with `list_selected_tree`, so every rule of the whole listing holds for the search, and reads each named file with `read_listed_source`, the reader a listing already uses to open one file, so every rule of a single read holds too: a plain name, no link, 8 KiB at most (64 KiB for a search since a later step), UTF-8 text. The word is trimmed first. A word under 2 or over 40 characters is refused with "Type 2 to 40 characters to look for. Nothing was opened." and one that holds a line break with "Type the word on one line. Nothing was opened.", before any folder is opened. A line counts once however often it holds the word.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from nineteen stages to twenty-four. It takes about half a minute on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. The kernel is still the witness: inotify watches on twenty folders say which names were opened or read while each stage ran, and a stage must account for every one. The new stages:

- **Asked.** The third button opens the question with its sentence, the path, an empty box and two buttons. Forty-one characters put in the box are held to forty. Going back, asking again and leaving opened nothing in the chosen folder, the box is empty again, and the terminal holds no folder afterwards.
- **Searched.** A word typed in lower case with spaces around it is found in upper case on 5 lines of 5 files, in the 8 files read in 4 folders, and each of the four folders gets its button. The kernel saw those four folders and the eleven listed files opened and nothing else: no hidden name, no name with a backslash, no link, nothing outside. The file over the limit is opened to learn its size and is named as not read, beside the empty file and the one that is not text. A phrase no line holds reads or names the same files and offers no folder button. "Look for another word" gives an empty box, and a two-word phrase is then found on one line of one file, whose folder button leads to that folder's ordinary listing. One file is taken from the listing of its own folder, and a search asked for again offers "Continue the review set (1 gathered)". Forgetting the folder from there keeps what was gathered. The folder's names, sizes, times and link targets are unchanged.
- **Deep.** In the chain of nine folders the same press reads eight folders down, 9 lines in 9 files of 9 folders, and says "1 subfolder more than 8 folders down was not entered." The ninth folder and its file were never opened.
- **At the edges.** A word inside a longer one counts ("needle" in "needless"), in any mix of case, and a line that holds it twice counts once: 16 lines in 4 of the 5 files read. A file with twelve matching lines shows its first eight numbers and says so. A file with Windows line ends is matched on the right line. A file over the limit and a file that is not text hold the word on every line and add nothing to the count. A hidden file and a file of another kind that hold the word were never opened. A phrase is found only whole and within one line. The shortest word allowed, two characters, and the longest, forty, are both looked for. A folder with one file that is read and one that is not gets each sentence in the singular: 1 line, in 1 of the 1 file read in 1 folder, and 1 listed file not read. Where no listed file can be read and one folder cannot be listed, the screen says that no file was read and gives each reason.
- **Refused.** An empty box, spaces, one character, one character between spaces and forty-one characters are refused with the length sentence, and a word with a line feed or a carriage return with the one-line sentence. A relative path, a project path, a profile path, a hidden folder, a missing folder, a file and a folder with too many names are each refused, by the reader and by the screen, with the sentence an ordinary listing gives. The question stays on screen, no folder is held and nothing watched was opened.

Seventy-five deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: the word used untrimmed, or with a line break in it; each length limit moved by one in both directions or taken out; the match made to mind case, to take whole words only, to run across lines or to count a line once per occurrence; line numbers started at zero; seven, nine or every line number kept; files without the word listed; each count left out or off by one; a file that cannot be read dropped without a name, or its text looked through all the same; an empty file counted as read; a hidden file, a file of another kind or the ninth folder opened; the folders walked or a file read while the question is shown, or after a word is refused; the question skipped; the box filled in advance, unnamed or without its length limit; the typed word ignored; the path missing from the question; the question saying 41 characters; a folder held after a refusal or not held after a search; a refusal that leaves the question or says nothing; a line of a file shown on the result; each sentence of the result dropped, or said when it is not true; each of four counts always said in the plural; a folder button offered for a folder without a match, or leading to another folder; and "Look for another word" removed or made to search at once. Six of them (a hidden file opened, a file of another kind opened, a ninth folder looked into, the folder walked when the question is asked, a file read when the question is asked, and the folder walked for a word that is refused) failed on the kernel's account of what had been opened.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: `npm test` reports 394 tests, 393 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. On Godot 4.8 the built-in check, this rehearsal, the existing DEAD SIGNAL desktop rehearsal and the 244 Python unit tests pass, the count now including the tests main added. The contrast pass gained two screens, the question and a result with one match, and the chosen-folder screen is now required to show the third button: 2,090 texts on 66 screens of a new profile, as before, and 3,359 on 105 screens with saved work, lowest 5.64 to 1 in both. With the result's lines faded in a scratch copy they measure 2.67 to 1 and the pass fails.

Limits. This looks for typed characters, not for a whole word and not for a pattern: "needle" is found in "needless", case never counts, and a phrase is found only within one line. (A later step added a choice to count whole words only.) It says which files and which lines, never what a line says, and shows eight line numbers a file at most. (A later step shows the lines themselves on a second press.) Only files the whole listing names are read, so every limit of that listing is a limit here: 64 folders, 256 file names, eight folders down, 24 subfolders per folder, six kinds of file, no hidden name and no link. (A later step gave the search 512 folders, 2,048 file names and every subfolder of a folder.) A file over 8 KiB, an empty file and a file that is not UTF-8 text are named and not looked through; the file over the limit is still opened, to learn its size. (A later step looks through files up to 64 KiB, 4 MiB in one search.) Lines are counted, not occurrences. One press reads every file before the screen changes and cannot be stopped part way; it was not timed on a folder near the limits. (A later step timed it.) Nothing is saved: the result is gone once the screen is left, no report holds it, and a file that changes afterwards is read again only by another search. The earlier sections' limits on the chosen path itself still hold, a set is still eight files of 8 KiB each, and a report still says counts and places. The rehearsal runs the source on headless Linux, hands the folder to the chooser's own signal and sets the box's text directly, so no person picked the folder or typed the word. inotify is a Linux witness, so "nothing else was opened" is shown on Linux only. The contrast pass sees the two screens for one small folder and one word, not the lines for files that were not read or the sentences for nothing found. The packaged app is not exercised.

### A window screen for taking a Godot traveler into an Electron world

Ledger row 3 left open "a window screen for the Electron import". A traveler saved as a crew file by the Godot edition could be taken into an Electron world only from the harness command line, by someone who typed a path. Command Mode in the Electron window now has a section for it: a person chooses the crew file in the system's own file dialog, reads who is in it and why each one can or cannot come, and takes one in with a press. As before, the file says who the traveler is and nothing else.

What the section shows:

- **Closed.** Directly under "Add agent", a disclosure named "Take in a traveler from the Godot edition" that starts closed. Opened, it says "Choose a crew file exported by the Godot edition. Only each traveler's ID and name are read. No permissions, memory or history come with them, and the file is not changed." and has one button, "Choose a Godot crew file…".
- **A file held.** "Holding <file name>, exported <time>." with the file's name and never its folder. Then a list named "Travelers in the chosen crew file", one row per traveler: `<name> · ID <id> · Can be taken in.`, or in place of the last part the reason this world would refuse them, shown before anyone presses anything: already on staff under that ID, let go under that ID ("Rehire them in HR instead."), records already held under that ID, an agent with the same name, or a name longer than the 40 characters an agent name can have. Below it "Traveler to take in", which offers only those who can come, "Traveler profession", the provider fields that "Add agent" has, "Take in <name>" and "Put the crew file away". When nobody in the file can come it says "No traveler in this file can be taken in here." and offers only the last button.
- **What it says afterwards.** After a choice: "<file name> holds 3 travelers. All of them can be taken in.", or "2 of them can be taken in.", or for one traveler "They can be taken in.". After a press: "Took in <name> from the Godot edition as <profession>, using <provider>. Same ID: <id>. Identity only: no permissions, memory or history came with them.", and Command Mode opens on the arrival. A cancelled dialog: "No crew file was chosen." Put away: "The crew file was put away. Nothing in it was changed."
- **Left as the person left it.** A live redraw neither closes the section under the person nor opens it again after they closed it, whether or not a file is held.

**What the window may do.** The renderer stays unprivileged. It gains four allowlisted actions and none of them takes a path. `harnessIdentityOpen` takes no arguments: the main process opens the system's dialog for one `.json` file, reads the chosen file once with the reader the command line uses (a regular file only, no link followed, at most 64 KiB, strict UTF-8, the same checks of shape), and keeps the travelers in memory under a random ticket tied to the active world. It tells the window the file's base name, the export time and, for each traveler, the ID, the name and the refusal if there is one. `harnessIdentityHeld` answers the same for a ticket, `harnessIdentityImport` takes the ticket, one ID from that file, a profession and a provider, and `harnessIdentityClose` drops the file. The window never supplies a path, file text, a name, an ID of its own or an origin, and the file is not opened a second time at import. One file is held at a time: a second choice replaces the first, a cancelled dialog leaves the held file as it was, and a file that is refused leaves it as it was too. A ticket is good only for the world it was chosen in ("That crew file is no longer held. Choose it again."), and a world changed while the dialog was open stops the read ("The active world changed. Choose the crew file again."). Every refusal names the file by its base name. The import itself is `Harness.adoptIdentity`, unchanged, so what the command line refuses is refused here and the `agent.created` event still records `origin: "godot"`. The code is `readCrewFile` in `src/harness/index.js`, the four actions in `src/harness/desktop.js`, the dialog in `src/desktop/main.js` and the section in `src/ui/command-panel.mjs`.

**Tests.** `test/identity-window.test.js` has seven tests on a real hub and a disposable world, with a stand-in where the dialog would be: a chosen file reviewed and a traveler taken in under the same ID with the file read once; the window able to name only a traveler in the held file, and only with its ticket; cancelling, replacing and putting away; a file that is not a readable crew file refused by its name alone with nothing held (missing, a folder, a link, over 64 KiB, not UTF-8, the wrong shape, a file the Electron edition wrote); the review giving each reason before a press; a held file belonging to the world it was chosen for; and no action at all where there is no way to choose a file. `test/identity-ui.test.mjs` drives the real panel module against that real hub: the section starts closed, a cancelled choice says so, the review rows and sentences are checked word for word, one press takes in the chosen traveler and sends only the ticket, that traveler's ID, the profession and the provider, a section closed while a file is held stays closed across a redraw and stays open once reopened, and putting the file away ends with the hub holding nothing. `scripts/accept-ui.js` gains three checks in the real Electron window, where only the system's dialog is stood in for, as Save As already is: "Command Mode takes a Godot traveler in from a chosen crew file under the same ID" (which also requires the file's bytes unchanged afterwards), "The crew file dialog is asked once, for one .json file, and the window is shown no folder" and "A cancelled crew file dialog takes no one in".

**Deliberate breaks**, 36 of them, each made in the source, each failing these tests as it should and each undone afterwards. In the hub and reader: a path accepted from the window; a relative path read; a link followed; the size limit dropped or set one byte short; the file read again at import; any ID taken, or a row supplied by the window; the ticket not checked, or compared loosely; a ticket honoured in another world, a file from another world kept in memory once its ticket is asked after, or a world change during the dialog ignored; a cancelled dialog or a refused file dropping the held one; put away keeping the file, or ignoring the ticket; the full path, or the system's error code for a missing file, in a refusal; a let-go ID, a long name or a name already in use not reviewed; the provider sent by the window left unchecked. In the panel: the folder shown; a refusal hidden; a refused traveler offered; the first traveler taken in place of the chosen one; the chosen profession forgotten; a name sent with the request; a sentence claiming more came than did; silence after a cancelled dialog; the ticket kept after the file is put away; and the section always open, forced open by a held file, or forgetting that the person opened it. Two findings came out of these. A break that kept the section closed while a file was held passed at first, which showed that a held file forcing the section open was pinned by nothing and went against leaving it as the person left it, so that clause was removed. The break that puts it back then passed as well, because the test looked at the section before the redraw had replaced it; the test now waits for the new section, and all 36 fail.

Results here: `npm test` reports 402 tests, 401 passed and 1 skipped (the same skip as before), and the baseline rehearsal exits 0. The Electron binary is not installed where this was built, so the three new acceptance checks first run in the hosted acceptance jobs. Before that, the same page and the same presses were rehearsed in Chromium against a real hub, with the dialog stood in for, and passed; that rehearses the page, not the Electron window.

Limits. No check operates the system's file dialog: a stand-in returns the path, in the tests and in the acceptance run, so a file picked by a person in the system's chooser is still owed. One traveler a press, and the ID and name only, as from the command line: profession and provider are chosen at import, nothing links the two copies afterwards, and the file is not signed. The held file lives in memory, one at a time, and is gone when the app closes, the world changes or another file is chosen. A file over 64 KiB or naming more than 16 travelers is refused. The review is as of the last redraw; the import checks again, so a traveler who stopped being welcome in between is refused at the press. The section's contrast and its use with a screen reader are not measured. Source runs only: no packaged app, and nothing here changes the Godot edition or the 3D edition, which has neither a reader nor a writer.

### The lines a whole-folder search found, shown on a second press

Ledger row 9 left open a search "that shows the lines it found". The search named files and line numbers, so reading what a line said still meant listing its folder and opening the file. A second press now shows the lines, in the isometric desktop's DEAD SIGNAL window.

What changed on the screens:

- **The question** ends differently: "Only file names, counts and line numbers are shown, and the lines themselves only if you then ask for them. No line of a file is kept or saved."
- **The result** is as before, with one more button when a line was found: "Open the listed files again and show the lines that hold it". The button says what it does: nothing of a file is kept from the first press, so the second opens the same folders and files again.
- **The lines.** "DEAD SIGNAL · Whole Folder Search Lines" says the same counts and then how much is shown: "It is shown below.", "Both are shown below.", "All 5 are shown below." or "22 of them are shown below: at most 8 from one file and 64 in all.", followed by "The lines are on this screen only, until it closes: none is kept or saved." Each file with a shown line gets one label: its path and count, then one row per line, such as "line 2: # TODO FOLDER_MARKER_15 wire the door". A file with more lines than are shown says "12 lines, the first 8 shown".
- **How a line is shown**, said on the screen: "Shown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over 120 characters is cut to the 120 around the first place it holds the typed characters, and says which those are." A cut line reads "line 1, characters 172 to 291 of 400: ...". When a character was replaced the screen counts them: "1 character is shown as a middle dot." or "17 characters are shown as a middle dot."
- **Past the limit.** Files whose lines did not fit are still named, under "Found and not shown, past the 64 lines one screen shows:", each with its count.
- **Buttons.** The folder buttons as on the result, "Open the listed files again and show line numbers only", which returns to the result by reading again, and "Look for another word".

`ScopedText.search_selected_tree(path, word, show)` is the same walk and the same reader, so every rule of the search holds. With `show` it also returns, for the first eight matching lines of a file and until 64 are held, what `ScopedText.found_line` makes of each line. That function drops the characters with a code of 32 or less from both ends, finds the typed characters with case set aside, starts the cut 30 characters before them and pulls it back so that a line's last 120 characters are shown rather than fewer, and replaces what could redraw the screen: every control character below 32 but the tab, 127 to 159, the Arabic letter mark, the two direction marks, the line and paragraph separators, and the embedding, override and isolate controls. The reason is the label, which draws a line feed as a new row: a file holding "pin", a separator and "notes.md: 3 lines" would otherwise add a row that looks like another file's result. Positions count characters of the line as shown, from 1.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from twenty-four stages to twenty-seven. It takes about 35 seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. inotify watches on twenty-six folders are still the witness for what each stage opened. The new stages:

- **Shown.** The result of the earlier search offers the new button. Pressing it shows all five lines, each under its file, with the same notes, the same files named as not read and the same four folder buttons, and the kernel saw the same four folders and eleven files opened as for the first press and nothing else. Back to the numbers and to the lines again gives the same two screens. A phrase typed partly in upper case shows its one line as the file holds it, in the singular, and its folder button still leads to that folder's ordinary listing. After each of the three stages the profile holds the same file names as before, apart from the logs the engine rotates, and no file in it holds a line that was shown, a marker from the files or the folder's path.
- **At the edges.** One line at a time: a line with spaces, a tab and a carriage return at its ends is shown without them and counted from its first kept character; a word 200 characters into a line of 400 is shown as characters 172 to 291; a word at the start, at the end, and ending exactly at 120 and at 121 characters are each cut where the rule says; of two places in one line the first decides; a 40-character phrase at the end of a long line is shown whole. Each of 25 characters that could redraw a row becomes a middle dot and is counted, each of 15 near them (a space, a no-break space, a zero-width space, a Hebrew letter, an emoji and others) is kept, and a tab becomes one space without being counted. Without asking, the search returns no line text at all. A word typed in upper case is found in a long line at the same place as in lower case. On the screen, a folder of six files shows 22 of 26 found lines with 17 middle dots: the forged row stays inside its own line, Windows line ends leave no mark, and the file with twelve matching lines shows its first eight. A folder with 74 matching lines in 11 files shows 64, names the file that was cut short as "8 lines, the first shown", and names the two files past the limit with their counts. Neither folder was changed.
- **Changed between presses.** A file removed after the first press is not shown by the second, and the counts are those of the second read. A screen with exactly one replaced character says so in the singular. A folder removed while the result is up leaves the result on screen with the sentence an ordinary listing gives. Where the only matching file is gone, the second press says that no line holds the word.

Ninety-six deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: the 64-line limit moved by one in both directions, taken out, or counted per folder; the eight-line limit not applied to shown lines; a shown line numbered by its place among the matches; lines returned without asking, or shown on the first press; the second press reading nothing; the word looked for as typed; the ends left on, or only one end trimmed; the lead of 30 characters set to 0 or 29; the last match used; the cut not pulled back at the end of a line, or always taken from the start; the cut at 121, off by one, or not made; a tab kept, or shown as a dot; the ranges of replaced characters narrowed or widened at their ends; the dot swapped for another mark, the character dropped, or not counted; positions counted from zero, one short, or on the line before trimming; the title unchanged; the lines screen shown when nothing was found; each sentence of the screen dropped, said when it is not true, or always in the plural; "characters x to y of z" said for every line, for none, or in another order; the line number left out; rows joined with a space; the files past the limit unnamed, or named when all fit; the notes, the files not read or the folder buttons missing from the lines screen; either button missing, offered where it should not be, or doing the other's work; the question's old sentence left in place; the shown lines written to a file in the profile; and a shown line put in the status line. Four of them passed at first: the word looked for as typed, the one-dot sentence never in the singular, the lines written to the profile, and a line put in the status line. The rehearsal gained a word typed in upper case over a cut line, a screen with exactly one replaced character, the profile check after each of the three stages instead of once at the end, and a check that the status line holds no shown line. All 96 then failed. The seventy-five breaks of the search itself, from the step before, were run again against the changed code and each still fails.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the screen-reader rehearsal and the Python unit tests pass. Nothing in the Electron app changed. The contrast pass gained one screen, the lines of a search with two matches, one of them a cut line: 2,090 texts on 66 screens of a new profile, as before, and 3,392 on 106 screens with saved work, lowest 5.64 to 1 in both. With that screen's lines faded in a scratch copy they measure 2.67 to 1 and the pass fails.

Limits. It is still a search for typed characters, with case set aside, inside one line. (A later step added a choice to count whole words only.) At most eight lines of one file and 64 lines on one screen are shown; the rest are counted and their files named, and there is no way to see them but to open the file from its folder's listing. (A later step added a button that shows every found line of one file, whole.) A line over 120 characters is shown in part, around the first place only, and a second place in the same line may fall outside the part shown. Positions count characters of the line without its ends, so they are not columns in an editor that counts tabs or bytes. Replaced characters cannot be told apart on the screen: each is a middle dot, the same mark a file may hold itself, and only the count says how many were replaced. Nothing can be copied, saved, opened or added to a review set from a shown line; the folder buttons are the way to a file. The second press reads every file again and cannot be stopped part way, so it shows what the files hold then, which may differ from the numbers screen it came from. It was not timed on a folder near the limits. Every limit of the whole listing and of a single read is a limit here. The rehearsal runs the source on headless Linux, hands the folder to the chooser's own signal and sets the box's text directly, so no person picked the folder, typed the word or read a line. inotify is a Linux witness. The contrast pass sees one small lines screen, not one with dots, cut lines at both ends or the past-the-limit list. This is not in a packaged app.

### A whole-folder search that counts whole words only

Ledger row 9 left open "a search by whole word or pattern". The search counted every line that holds the typed characters anywhere, so "art" was found in "start" and in "partial". The question now has a second button that counts a line only where the typed characters stand as a word of their own, and a result can be turned from one way of counting to the other by one press, in the isometric desktop's DEAD SIGNAL window. A search by pattern is still open. (A later step added a pattern of ? and *.)

What changed on the screens:

- **The question** names both ways: one press "looks for the typed characters anywhere in a line, or only where they are not part of a longer word, as you choose, with upper and lower case taken as the same." Under the box are "Open the listed files and look for this word", as before, and "Open the listed files and look for it as a whole word".
- **The result** of a whole-word search says so in its sentence: `"needle" is a whole word on 15 lines, in 3 of the 5 files read in 2 folders.` where the search anywhere says `"needle" is on 16 lines, in 4 of the 5 files read in 2 folders.` With nothing found it reads `No line holds "NE" as a whole word in the 5 files read in 2 folders.` The note on what was read ends with the rule: "a place counts only where the typed characters are not part of a longer word of letters, digits and underscores." For a search anywhere it ends "the typed characters may be anywhere in a line."
- **The other way, one press away.** A whole-word result has "Open the listed files again and count it anywhere in a line" wherever a file was read, also when no line was found, since the letters may still be there. A result counted anywhere has "Open the listed files again and count whole words only" when a line was found. Either press opens the same folders and files again.
- **The lines.** The second press shows the lines of the count that is up. On the lines screen the two buttons read "Open the listed files again and show lines that hold it anywhere" and "Open the listed files again and show whole-word lines only", so the lines stay up when the way of counting changes, and "Open the listed files again and show line numbers only" keeps the way of counting. The note on how a line is shown says a long line is cut "around the first place it holds the typed characters as a whole word", which can be later in the line than the first place the letters are.
- **A word that may not be used** is refused by either button with the same sentence, and nothing is opened.

`ScopedText.search_selected_tree(path, word, show, as_word)` is the same walk and the same reader with one more choice, which it returns as `as_word`. `ScopedText.whole_word_at(lowered, needle)` gives the first place in a line where the typed characters stand alone, or -1. It tries each place the characters are, in order, and takes one unless the character before it and the first typed character are both word characters, or the last typed character and the one after it are. So a place later in the line still counts when an earlier one does not, and typed characters that begin or end with a mark, such as "f(" or ".md", are held to a word's edge only at their letter end. `ScopedText.word_character(code)` asks the engine whether the character could stand inside a Unicode identifier: a letter or a digit of any script, the underscore, or a mark that joins to one. An apostrophe, a hyphen and an emoji are not word characters, so "art" is a whole word in "art's" and in "art-house". `ScopedText.found_line` takes the same choice, so a long line is cut around the place that counted.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from twenty-seven stages to twenty-nine. (A later step grew it to thirty-two.) It takes about 40 seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. inotify watches, now on twenty-eight folders, are still the witness for what each stage opened. The new stages:

- **By whole word.** In the folder the earlier search stages use, "needle" as a whole word is on 15 lines in 3 files where anywhere finds 16 in 4: the line "needless to say" holds the letters and not the word. Turning to anywhere and back, twice over, gives the same two screens each time. With the lines up, 11 are shown as whole words and 12 anywhere, the turn keeps the lines up both ways, and line numbers only returns to the whole-word numbers. "Look for another word" starts from an empty box with both buttons. " NE " as a whole word finds no line, says so, offers no button for lines, and is one press from the 16 lines that hold the letters. "needle 1" is a whole word on one line and not in "needle 10", "needle 11" and "needle 12", which anywhere counts. "The Needle" finds its line whatever the case. A word that may not be used is refused by the whole-word button with the sentence the other button gives, and the question stays up; the function refuses the same words, a missing folder and a hidden one as a whole-word search, with lines and without. Where no file could be read the result has no button for the other way.
- **At the edges.** Thirty-nine lines, one at a time, each give the place the rule says. "art" stands alone on its own, after "the " and before a full stop, in "art-house" and in "(art)", beside an emoji and before a straight or a curly apostrophe. It does not in "start", "arts", "art_2", "art9", "9art" or "_art", beside an accented letter or a Chinese one, or before a combining accent. In "start art" and "cart art_ art" the later place is the one given. In "ba-a-a" the place that counts for "a-a" overlaps one that does not, and so does the one for "1.1" in "21.1.1". "f(" stands alone in "f(x)" and "y = f(x)", not in "of(x)", and at its second place in "of(f(x))"; ".md" does in "a.md" and not in "a.mdx"; "--" does in "a--b"; a phrase does where both its ends are free. An empty line and an empty word give no place. Thirteen characters are word characters, among them the underscore, an accented letter, a Greek and a Hebrew letter, an Arabic-Indic digit, a Chinese letter and a combining accent, and eighteen are not, among them the tab, the space, the apostrophe, the hyphen, the full stop, the no-break space, the curly apostrophe, the line separator and an emoji. A line of 312 characters that begins "pinned" and holds " PIN " further on is cut to characters 179 to 298 as a whole word and to 1 to 120 anywhere. The search says which way it counted and counts a line once however many places it holds. On the screen, a folder of four files gives 11 lines in 3 files as whole words and 16 anywhere, with every line shown either way, among them one cut to "characters 129 to 248 of 312" as a whole word and to "characters 1 to 120 of 312" anywhere. "f(" is on 1 line as a whole word and on 2 anywhere, and ".MD" is on the line `open('a.md')` and not on `open('a.mdx')`.

Seventy-three deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: the choice ignored, or made for every search; the two choices swapped; only the left edge looked at, or only the right; a place taken when either edge is free; only the first place tried; the look for the next place going on from past the whole place; an edge looked for one character too far or too near; an empty word found; word characters taken as plain ASCII, or with the apostrophe or the hyphen among them, or without digits, the underscore, combining marks or other scripts; a long line cut where the letters first are; the choice left out of the result; the second button missing, plain, first, or showing lines at once; either sentence or note the same for both ways; a button for lines or numbers that drops the choice; either other-way button missing, staying on its own way, losing or forcing the lines, with one label for both screens or the labels swapped, offered with nothing read, hidden when no line was found, or offered beside the other; the question's words as before; found lines written to the profile; the result put in the status line; and the choice kept for the next search. One first passed: with the look for the next place going on from past the whole place, every line of the rehearsal still gave the same answer, because none held a place that counts overlapping one that does not. The rehearsal gained three such lines and all seventy-three were run again. The ninety-six breaks of the shown lines and the seventy-five of the search, their anchors moved to the new code, were run again and each still fails.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the screen-reader rehearsal and the Python unit tests pass. Nothing in the Electron app changed. The contrast pass gained one screen, the lines of a whole-word search with two matches: 2,090 texts on 66 screens of a new profile, as before, and 3,428 on 107 screens with saved work, lowest 5.64 to 1 in both. (With the furnished community rooms merged in from main afterwards, the same pass reads 2,206 texts on 70 screens of a new profile and 3,420 on 107 with saved work, lowest 5.64 to 1 in both, and the screen-reader rehearsal covers 82 screens.) With that screen's lines faded in a scratch copy they measure 2.67 to 1 and the pass fails.

Limits. This is not a search by pattern: there is no wildcard, no "either of two words" and no way to ask for a word's start or end alone. (Later steps added a pattern of ? and * and a search for either of two words.) What a word is comes from the engine's table of characters that can stand inside a Unicode identifier, not from a dictionary or from any language's own rules. Digits and the underscore are word characters, so "v2" is not a whole word in "v20" and "art" is not one in "art_2". An apostrophe and a hyphen are not, so "don" is a whole word in "don't". The table also counts a few joining characters, the middle dot and the zero-width joiner among them, so typed characters beside one of those are not counted as whole. In writing that puts no space between words, such as Chinese or Japanese, a word inside a run of letters is never whole. Typed characters that begin or end with a mark are held to a word's edge only at their letter end, and typed characters made of marks alone count wherever they are. Upper and lower case are set aside one character at a time, as before. The choice is made for one search and is not remembered: "Look for another word" offers both buttons again. Turning from one way of counting to the other reads every file again, so the two screens can disagree when a file changed between the presses. Every limit of the search and of the shown lines is a limit here. The rehearsal runs the source on headless Linux, hands the folder to the chooser's own signal and sets the box's text directly, so no person picked the folder, typed the word or pressed a button. inotify is a Linux witness. The contrast pass sees one small whole-word lines screen. This is not in a packaged app.

### A whole-folder search by a pattern of ? and *

Ledger row 9 left open "a search by pattern". The whole-folder search looked for the typed characters as they are, anywhere in a line or as a whole word, so nothing could be asked for with a part of it left open. The question now has a third button that takes the typed characters as a pattern, in which a ? stands for exactly one character and a * for any run of characters or none, in the isometric desktop's DEAD SIGNAL window. A search for either of two words, for a literal ? or *, for a line's start or end alone, or by regular expression is still open. (Later steps added the search for either of two words, a pattern that can look for a ? or a * as itself, and a search kept to the start or the end of a line.)

What changed on the screens:

- **The question** names the third way: one press "looks for the typed characters anywhere in a line, or only where they are not part of a longer word, or as a pattern in which a ? stands for exactly one character and a * for any run of characters, as you choose, with upper and lower case taken as the same." Under the box, after the two earlier buttons, is "Open the listed files and look for it as a pattern".
- **The result** of a pattern search says so in its sentence: `"c?t" matches as a pattern on 7 lines, in 3 of the 4 files read in 2 folders.` With nothing found it reads `No line matches "q?z*q" as a pattern in the 4 files read in 2 folders.` The note on what was read ends with the rule: "in the typed pattern a ? stands for exactly one character and a * for any run of characters or none, anywhere in a line but for the spaces and control characters at its ends." (A later step added to this note: see "A pattern that can look for a ? or a * as itself".) So "c?t" matches in "concat(a, b)", and a * may run across words: "open*door" matches "# opened the door".
- **The lines.** The second press shows the lines the pattern matches, and "Open the listed files again and show line numbers only" goes back; both keep the pattern. The note on how a line is shown says a line over 120 characters is cut to the 120 "around the first place the pattern starts".
- **No turn to the other ways.** A pattern result has no button that counts the same typed characters anywhere or as a whole word. "Look for another word" starts from an empty box with all three buttons, and there the two earlier buttons look for a typed "c?t" as the three characters it is.
- **A pattern that may not be used** is refused with the question left up and nothing opened. The earlier rules come first, one line and 2 to 40 characters, with their own sentences. Typed characters with no ? and no * then get "Type a ? or a * in a pattern, or look for the word with one of the other buttons. Nothing was opened." A pattern with fewer than two characters besides ? and * gets "Type at least 2 characters besides ? and * in a pattern. Nothing was opened.", since nearly every line would match it.

`ScopedText.search_selected_tree(path, word, show, as_word, as_pattern)` is the same walk and the same reader with one more choice, which it returns as `as_pattern`. Asked for both ways at once it looks for the pattern and returns `as_word` as false. `ScopedText.pattern_fault(sought)` gives the sentence of refusal, or nothing when the pattern may be used. `ScopedText.pattern_at(lowered, pattern)` gives the first place a pattern starts in a line, or -1. It cuts the pattern at its stars into pieces and, with `ScopedText.piece_at(lowered, piece, from)`, looks for each piece from the end of the one before it, at the first place it fits; the first place the first piece fits is where the pattern starts. No piece is tried again further back, so the work is at most the line's length times the pattern's, whatever is typed, and no regular expression is built from typed characters. A star at either end stands for nothing, and so do two together. A line is matched as it is shown, without the spaces and control characters at its ends. `ScopedText.found_line(line, needle, as_word, as_pattern)` cuts a long line around the place the pattern starts.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from twenty-nine stages to thirty-two. It takes about 45 seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. inotify watches, now on thirty folders, are still the witness for what each stage opened. The new stages:

- **By pattern.** In a folder of five listed files in two folders, one of them over the limit for one file and so not read, "c?t" matches on 7 lines in 3 files: "cat", "cut", "The CAT sat.", "concat(a, b)", "c t", a line in a file with Windows line ends and a line where "c?t" was typed as it is. "coat" and "ct" do not match. The lines and the line numbers, asked for twice over, keep the pattern. "C*T" matches on 11 lines, "coat" and "ct" among them. "open*door" matches 2 lines of one file, `func open_door(key):` and `# opened the door`, and not `door_open = true`, where the two pieces stand the other way round. " q?z*q " matches no line and the screen says so. From "Look for another word" the two earlier buttons find a typed "c?t" on the 1 line that holds those three characters. The question refuses nothing typed, "a", "cat", " needle ", "?*", "a*", "*a?", "??" and "? ?", each with its sentence, and stays up. The function refuses the same kinds, a 41-character pattern, a two-line one, a missing folder and a hidden one, with lines asked for and without. In a folder where no file could be read the screen says "No file was read in 2 folders, so nothing was looked for." inotify shows the listed files opened and no more, a hidden file and a JSON file never, and nothing written.
- **At the edges.** Forty-five lines, one at a time, each give the place the rule says. "c?t" starts at the first character of "cat" and at the third of "a cat", and is not in "ct" or "coat". "a?b" starts at the second character of "aaab", and "ab?d" at the fourth of "abcabxd". "c*t" is in "ct" and in "coat", and not in "tac". "ab*ba" is in "abba" and not in "aba", since two pieces may not share a character. "key*1?" is in "key = 12" and not in "key = 1". A ? fits an accented letter, a combining accent, a Chinese character and a question mark, and a * fits a star. In "bxabx" the pattern "a*b?" starts at the "a", the first piece, and it is not in "bxab". A pattern of stars alone is in no line. A line of 8,000 a's does not match nineteen "a*" and a "b", and one of 8,000 a's and a "b" matches nineteen "a?" and a "b" at character 7,963. Twelve typed values each get the refusal the rule says, or none. A 312-character line is cut to characters 129 to 248 around " a1b " for "a?b", also when both ways are asked for at once, and a 213-character one to characters 94 to 213 for "open*door". The search says which way it looked: by pattern it returns `as_pattern` true and `as_word` false, asked both ways it looks for the pattern, and without the pattern asked for a ? is only a question mark, found on 1 line. On the screen "end?" matches the 1 line "the end." and neither the line "at the end" that has spaces after it nor the line end after "x = cat" in the file with Windows line ends; "end*" matches both lines that hold "end"; "ca??" matches 2 lines; "a?b" matches 2 lines of one file, one shown as "characters 129 to 248 of 312" and one where "a?b" was typed as it is; "WHAT*EVER" matches the line "what*ever works"; and "1? to 2?" matches "count 12 to 24".
- **Refused, with nothing opened.** Every refusal is asked for with nothing else pressed: the function with eleven typed values, a two-line pattern among them, with lines and without and with both ways at once; the button with ten typed values; and a hidden folder and a missing one chosen and asked by pattern. The kernel's account of the stage is empty: no folder was listed and no file opened.

Sixty-one deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: the choice ignored, or made for every search; a pattern looked for as a whole word, or as plain characters; the pieces looked for in any order, at the same place, overlapping, or each from the line's start; a missing piece skipped; an empty pattern matching every line; the start given as the last piece's place; only the first place of a piece tried, or the last place left untried; a ? taken as a question mark only; the two wildcards swapped; the line matched with the spaces at its ends; the refusals left out, turned round, made before the length rule, made for every search, one character more or less, or with other words; the wildcards counted among the two characters; a refusal shown somewhere other than the status line, or one that draws the question afresh; the third button doing what one of the other two does, or showing lines at once; the box taken untrimmed; the lines or line-numbers button dropping the pattern; a turn to the other ways offered; and each sentence of the result, the notes and the help worded another way. One first passed: asked for both ways at once, a long line was cut around the whole-word place, not the place the pattern starts. The rehearsal gained that cut and all sixty-one were run again. The seventy-three, ninety-six and seventy-five breaks of the three search steps before this one, their anchors moved to the new code, were run again and each still fails.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here, counted with the threat review of the isometric edition merged in: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the screen-reader rehearsal (82 screens, 2,374 things told) and the Python unit tests pass. Nothing in the Electron app changed. The contrast pass gained one screen, the lines of a pattern search with two matches: 2,207 texts on 70 screens of a new profile and 3,455 on 108 screens with saved work, lowest 5.64 to 1. Before that merge the three counts were 2,373, 2,206 and 3,453.

Merged with the threat review. That review changed two things which four rehearsals of this branch read. A bundle's review screen now names the package, its version and its color first and shows the title and description apart, as their author's words; and a reply longer than the 5,000 characters the app keeps is marked as cut short. The bundle clipboard rehearsal, the bundle file rehearsal, the contrast pass and the model reply rehearsal now expect those, and nothing else in them changed. Every rehearsal of the export job was then run on the merged tree and passes. The deliberate breaks above were run before the merge and not again after it.

Limits. A ? and a * cannot be typed as themselves in a pattern: there is no escape, and the two earlier buttons look for them as typed. (A later step added one: a backslash typed just before.) There is no "either of two words", no way to ask for a line's or a word's start or end alone, no set of characters and no regular expression. (Later steps added a search for either of two words and one kept to the start or the end of a line.) A ? is one character as the engine counts them, so a letter written as a letter and a combining accent takes two. Upper and lower case are set aside one character at a time. A pattern is matched anywhere in a line and a * may run across words, so "c*t" matches most lines of prose; the two-character rule is the only guard against that. The first place a pattern starts is the first place its first piece fits before the rest, which decides only where a long line is cut. The choice is not remembered: each new word starts from the three buttons. The limits of the search before this step still apply: 64 folders, 256 file names (512 and 2,048 since a later step), 8 KiB a file (64 KiB since a later step), 64 lines shown and eight of one file, 120 characters of a line (every line of one file, whole, since a later step). The rehearsal runs the source on headless Linux with no person pressing anything, inotify is a Linux witness, and none of it is in a packaged app.

### A whole-folder search for either of two words

Ledger row 9 left open "a search for either of two words". The whole-folder search took one typed word or one pattern, so two names for the same thing took two searches and two readings of every listed file. The question now has a second box. With something typed in each, one press opens the listed files once and a line counts when it holds either of the two, in the isometric desktop's DEAD SIGNAL window. A search for a literal ? or *, for a line's start or end alone, or by regular expression is still open. (Later steps added a pattern that can look for a ? or a * as itself and a search kept to the start or the end of a line.)

What changed on the screens:

- **The question** has a second box under the first, named "Second word, or leave empty", and its first sentence says what the box is for: "Type one word or short phrase, 2 to 40 characters, and a second one in the second box if a line that holds either of the two should count." The three buttons are the three of before. Each takes both boxes the same way: both anywhere in a line, both as whole words, or both as patterns.
- **The result** names both: `"cat" or "door" is on 7 lines, in 3 of the 4 files read in 2 folders.` As whole words it reads `"cat" or "door" is a whole word on 4 lines`, as patterns `"c?t" or "d??r" matches as a pattern on 10 lines`, and with nothing found `No line holds "qzq" or "zqz" in the 4 files read in 2 folders.` One more note gives the rule: "Either: a line counts when it holds either of the two, each looked for the same way, and once when it holds both." The list of files is headed "Lines that hold either, by file, with line numbers in brackets:".
- **The lines.** "Open the listed files again and show the lines that hold either" shows them. Every later press, back to line numbers, to whole words only or to either anywhere in a line, looks for both again. A line over 120 characters is cut to the 120 "around the first place it holds either of the two", which is the earlier of the two places whichever box the word came from.
- **One word is still one word.** With the second box empty, or holding only spaces, the search and its screens are those of before. Something typed in the second box alone is looked for as the only word, and the buttons of its result carry on with that one word.
- **A second box that may not be used** is refused with the question left up, both boxes as typed and nothing opened. What is wrong with the first box is said first, in the sentences of before. Then come the second box's own: "Type the second word on one line, or leave its box empty. Nothing was opened."; "Type 2 to 40 characters in the second box, or leave it empty. Nothing was opened."; for the pattern button, "The second box has to hold a pattern too, with a ? or a * and at least 2 other characters, or nothing. Nothing was opened."; and, when the two are the same but for capitals and the spaces around them, "The second box holds the same as the first. Type something else in it, or leave it empty. Nothing was opened."

Neither word is kept, saved or put in the status line, and "Look for another word" starts from two empty boxes.

`ScopedText.search_selected_tree(path, word, show, as_word, as_pattern, other)` is the same walk and the same reader with a second word, which it returns as `other`, empty when one word was looked for. Each listed file is still opened once. `ScopedText.other_fault(sought, second, as_pattern)` gives the sentence of refusal for the second word, or nothing when it may be used. `ScopedText.either_at(lowered, needle, also, as_word, as_pattern)` gives the earlier of the two places in a line, or -1, and `ScopedText.found_line` takes the second word so that a long line is cut around that place. No regular expression is built from typed text.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from thirty-two stages to thirty-five. It takes about 45 seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. inotify watches, still on thirty folders, are the witness for what each stage opened. The new stages:

- **Either of two.** In the folder of the pattern stage, five listed files in two folders with one over the limit for one file and so not read, "cat" or "door" is on 7 lines in 3 files. The lines and the line numbers, asked for twice over, keep both words and leave the status line empty. As whole words the count is 4, since "concat", "open_door" and "door_open" drop out, and one press goes back to 7, with the lines up or not. "cat" or "the" is on 7 lines, with "The CAT sat." counted once. " CAT " and " Door " are named without the spaces around them and find the same 7 lines. As patterns "c?t" or "d??r" matches on 10 lines in 4 files. A word that is nowhere takes nothing from the other, and two words that are nowhere say so in each of the three ways. A second box alone, or a second box of spaces, gives the screen of one word, and its buttons, pressed from its first screen and from later ones, stay with that one word. In a folder where no file could be read, nothing is looked for.
- **At the edges.** Sixteen lines, one at a time, each give the place the rule says: the earlier of the two whichever box holds which, the place of the one that is there when the other is not, -1 when neither is, a whole word that stands after a longer word holding the other, and patterns the same way. A line of 312 characters is cut to characters 129 to 248 around the word from the second box, typed in small letters or in capitals, where the first word alone cuts it to 133 to 252. The function's own answer is checked for both words as typed without the spaces around them, for a second word of exactly 2 and of exactly 40 characters, and for one word where the other box is empty or blank.
- **Refused, with nothing opened.** Every refusal is asked for with nothing else pressed: the function with thirty pairs, sixteen of them as patterns, each with lines and without and with the whole-word choice on and off; the buttons with thirteen pairs, each leaving both boxes as typed; and a hidden folder and a missing one chosen and asked with two good words. The kernel's account of the stage is empty: no folder was listed and no file opened.

One hundred deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: the second box dropped by one of the three buttons, sent twice, or swapped with the first; a line counted only when it holds both, or only for the first word; the later of the two places given, or always one box's place; the second word looked for as typed, capitals and all; the second taken as plain characters beside a pattern, or always as a whole word; the second box's limits moved by one; a refusal of the second box said before the first box's; the same-as-first rule dropped, or made to mind capitals; the result naming one word, the two the wrong way round, or joined by "and"; the note on the rule left out, or shown for one word; a button that opens the files again dropping the second word, or taking it from the box instead of from the search; the second box with no name for a screen reader, or with no limit on its length; and a word written to the status line or to the profile. Eight first passed, so the rehearsal was tightened four times: refusals by the pattern button where both boxes are wrong, a second word of exactly 2 and of exactly 40 characters, a second word in capitals on a long line, the two counting buttons pressed on the first screen of a second box alone, and a status line that has to stay empty on every two-word screen. Six of the eight then fail. The other two change nothing that a person or the kernel could see, and were dropped from the count. One moved the same-as-first rule ahead of the length rule: a second word that is the same as an accepted first word has its length and its one line, so the order never shows. The other had the line-numbers button take the second word from the box instead of from the search: that button exists only on a screen whose second word already came from the search. The 305 breaks of the four earlier steps were run again on this tree. One had gone dead: it changed a default of the search that nothing uses any more, because every button now passes each choice itself, so the rehearsal passed with it in. It now changes the first button's own call instead and fails; with it, each of the 305 fails.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the safety rehearsal, the screen-reader rehearsal (82 screens, 2,374 things told) and the 281 Python unit tests pass. Nothing in the Electron app changed. The contrast pass gained one screen, the lines of a search for either of two words with three matches: 2,207 texts on 70 screens of a new profile and 3,490 on 109 screens with saved work, lowest 5.64 to 1.

Limits. Two words and no more, and "either", not "both": there is no way to ask for lines that hold the two together, or one without the other. Both are looked for the same way, so one cannot be a pattern beside a plain word, or a whole word beside a part of one. The result does not say which of the two a line holds, or how many lines hold each. The same word twice, capitals aside, is refused and not looked for once. A ? and a * still cannot be typed as themselves in a pattern, and there is no way to ask for a line's or a word's start or end alone, no set of characters and no regular expression. (Later steps let a ? and a * be typed as themselves in a pattern, and a search be kept to the start or the end of a line.) Nothing typed is remembered: each new search starts from two empty boxes. The limits of the search before this step still apply: 64 folders, 256 file names (512 and 2,048 since a later step), 8 KiB a file (64 KiB since a later step), 64 lines shown and eight of one file, 120 characters of a line (every line of one file, whole, since a later step). The rehearsal runs the source on headless Linux with no person pressing anything, inotify is a Linux witness, and none of it is in a packaged app.

### The made crew member's keys where Tab leaves a text box

Main's keyboard journey for a made crew member (`tests/fixtures/packaged-traveler.json`) was recorded on screens where Tab stays inside a text box of several lines, and its section above says what has to happen once this branch is merged. Merged here, the journey stopped at its first save button: on this branch Tab already leaves such a box, so Ctrl+M turned that off, and ninety presses of Tab later the focus was still in the box. The approval screen also has one more stop on this branch, the reply time limit picker.

The key list now matches these screens, and nothing else in the journey changed. The five Ctrl+M steps are gone. The four stretches of Tab that end on an approval button are one press longer: three of 8 are 9, and the one of 10 is 11. The counts are the ones the rehearsal's own `--count` run printed for the merged screens. The stage and the Windows sender still know Ctrl+M, and no step uses it.

Results here: `packaged_traveler_source_smoke.py` passes on the merged tree (506 presses, the 16 savings it expects), and so do the 17 unit tests of its expectations. The packaged apps of this branch get these keys first on the hosted runners. Main's hand-over of one data folder between an earlier app and this one (`packaged_upgrade.py`) was also run here with the two source trees standing in for the two packaged apps, the earlier one at the commit the workflow names: five turns, thirty sections, passed. That is a stand-in, not the packaged run, and the same hand-over with real keys was not run here.

Main later added a second key list of the same kind, for a model task handed over and reported (`tests/fixtures/packaged-handoff.json`). It was brought to these screens the same way. Its three Ctrl+M steps are gone, and its two stretches of 8 that end on an approval button are 9, so it is 261 presses here and not 262. Nothing it expects changed, and `packaged_handoff_source_smoke.py` passes on the merged tree.

### A pattern that can look for a ? or a * as itself

Ledger row 9 left open "a search for a literal ? or *". In a pattern a ? always stood for one character and a * for any run of them, so a line that holds a question mark or a star could only be found by the two other buttons, which take no pattern. A backslash typed just before a ?, a * or another backslash now looks for that character itself, on the pattern button of the isometric desktop's DEAD SIGNAL window and in both of its boxes. A search for a line's start or end alone, or by regular expression, is still open. (A later step added a search kept to the start or the end of a line.)

What changed on the screens:

- **The question** says so in one more sentence of its help: `In a pattern, a \ typed just before a ?, a * or another \ looks for that character itself.` Nothing else on it moved: two boxes and three buttons. (A later step put a list under the boxes.)
- **The pattern.** `c\?t*` matches the lines that hold "c?t" and not the ones that hold "cat". `what\*e?er` matches "what*ever", its ? still standing for one character. `c:\\w*` matches a line that holds `C:\work`. The pairs are read from the left, so `a\\?b*` is an a, one backslash, any one character and a b, and `\\\?*` is a backslash and then a question mark. Upper and lower case still count as the same.
- **The result** names the pattern as it was typed, backslashes and all: `"c\?t*" matches as a pattern on 3 lines, in 2 of the 4 files read in 2 folders.` The note on what was read now ends: `in the typed pattern a ? stands for exactly one character and a * for any run of characters or none, and a ?, a * or a \ with a \ just before it is that character itself, anywhere in a line but for the spaces and control characters at its ends.` The lines, the line numbers and a second pattern in the second box work as before, and a line over 120 characters is cut around the place the typed character is.
- **The other two buttons** are as they were. A backslash there is only the character it is, so `a\b` anywhere in a line or as a whole word finds the line that holds `a\b`, and `c\?t` finds only a line that holds those four characters.
- **A backslash that may not be used** is refused with the question left up, both boxes as typed and nothing opened, in one of three new sentences. Before any other character, or last in the box: `In a pattern a \ goes just before a ?, a * or another \, to look for that character itself. Nothing was opened.` With every ? and * of the pattern kept as itself, so that none is left to stand for anything: `No ? or * in this pattern stands for other characters. Type one with no \ before it, or look for the characters as they are with one of the other buttons, where a \ is only itself. Nothing was opened.` With too little beside the ones that do: `Type at least 2 characters besides the ? and * that stand for other characters. A ?, a * or a \ with a \ before it counts as one. Nothing was opened.` For the second box the same three follow the words "The second box has to hold a pattern too, or nothing." A pattern with no backslash in it is refused in the sentences of before.

As before, nothing typed is written to the profile, and "Look for another word" starts from two empty boxes.

`ScopedText.pattern_marked(pattern)` puts a mark of two characters, a line break and a digit, in place of each backslash pair. It goes through the pattern once for each of the three pairs, the pair of two backslashes first, which comes to the pairs read from the left. A pattern with a line break in it is refused as before, so a mark cannot be typed. `ScopedText.piece_text(piece)` gives the characters a piece looks for, each mark back as its character, and `ScopedText.piece_shape(piece)` the same places with each mark as one that is no ?. `ScopedText.pattern_at` splits the marked pattern at each * that still stands for a run, and `ScopedText.piece_at` compares a piece with the line a character at a time, taking any character only where the shape holds a ?. `ScopedText.pattern_fault(sought)` gives the sentence of refusal, or nothing when the pattern may be used. A pattern with no backslash takes the path of before. No regular expression is built from typed text.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from thirty-five stages to thirty-eight. It takes about a minute on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. inotify watches, now on thirty-two folders, are the witness for what each stage opened. The new folder has five listed files in two folders, one of them over the limit for one file and so not read, a hidden file and a file of a kind that is not read. Its lines hold question marks, stars and backslashes beside the same words without them. The new stages:

- **As itself.** `c\?t*` matches on 3 lines in 2 of the 4 files read, and the lines and the line numbers, asked for twice over, keep the pattern as typed. The same pattern without its backslash matches on 5, since "cat" counts again. `C\?T*` is named as typed and finds the same 3. `what\*e?er` matches 1 line and `what*e?er` 2. `c:\\w*` matches the line with backslashes and not the one with the slashes the other way, `a\\\\b*` the line with two backslashes together, `a\\?b*` that same line by one backslash and any one character, and `\\\?*` the line that starts with a backslash and a question mark. `\?*\?` wants two question marks in one line and finds the one line that has two. A line of 312 characters is cut to characters 129 to 248 around the typed question mark, and the line with a digit in that place does not count, where `a?b` counts it. `c\?t*` or `what\*e*` matches on 4 lines in 2 files. The other two buttons find `a\b` as the three characters it is, and the first finds no line for `c\?t`. A pattern that nothing matches says so, named as typed. The kernel saw the listed files opened and no others, and nothing was written.
- **At the edges.** Twenty-nine lines, one at a time, each give the place the rule says, or -1: a typed character found after a word that only looks like it, a backslash pair that needs one more character after it, three backslashes and a question mark, two kept stars with one character wanted after them, a kept mark that is one character of the line and never none, and four patterns with no backslash that give what they gave before. Twenty-five typed patterns each give the sentence the rule says, or none: eight may be used, five have a backslash out of place, four leave no ? or * standing for anything, five have too little besides, and three with no backslash get the sentences of before. `a\\\?b?\*` is marked and read back as the six characters `a\?b?*` with only the fifth of its six places open. The long line is cut where the first stage says, and shown from its start when the pattern is nowhere in it. Either of two patterns gives the earlier place, in four lines. The function's own answer is checked for the pattern as typed but for the spaces at its ends, for two patterns with their lines, and for the count without the backslash. On the screen `sure\?\**` finds the line that ends in a question mark and a star, its last * standing for nothing.
- **Refused, with nothing opened.** Every refusal is asked for with nothing else pressed. The function gets sixteen patterns, each with lines and without and with the whole-word choice on and off; among them a lone backslash, a pattern of forty-one characters and two with a line break get the sentences of before. It gets eleven pairs for the two boxes, each with lines and without: the first box's fault is said first, the second box's follows its own opening words, and a second box with no backslash in it gets the sentence of before. The buttons get nine presses, each leaving the question up and both boxes as typed. The kernel's account of the stage is empty: no folder was listed and no file opened.

Forty-one deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. None got through, so the rehearsal was not changed for them. Among them: one of the three pairs not marked, the marking left out, or the pair of two backslashes read last; a mark read back as the wrong character, or left in the text; a kept mark left open in the shape, or the shape taken for the text; a backslash out of place let through; a kept character counted as one that stands for others, or a kept pair counted as two characters; the three new sentences said for a pattern with no backslash, the sentences of before said for one with, or a sentence reworded; the pattern split at a kept star, or the next piece looked for from the wrong place after a kept mark; the second box's opening words dropped, said without its fault, said for a pattern with no backslash, or said for the first box; a backslash taken as half of a pair by the other two buttons; the pattern named without its backslashes; and the help or the note without the new words. Three more were written and dropped as no different to a person: the new path taken for every pattern, since one with no backslash comes out of the marking unchanged; the marks of the ? and the * swapped, since no mark is ever shown; and the slow comparison chosen by the text and not the shape, which gives the same places. The 405 breaks of the five search steps before this one were run again on this tree, twenty of them pointed at the rewritten reader, and each still fails.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the safety rehearsal, the screen-reader rehearsal (82 screens, 2,374 things told), the contrast pass (2,207 texts on 70 screens of a new profile and 3,490 on 109 screens with saved work, lowest 5.64 to 1, no screen added) and the 289 Python unit tests pass. Nothing in the Electron app changed.

Limits. The backslash means this on the pattern button only, and before a ?, a * or another backslash only. There is no other pair, no set of characters, no way to ask for a line's or a word's start or end alone, and no regular expression. (A later step added the start and the end of a line.) A pattern still has to hold a ? or a * that stands for other characters, so one made only of characters kept as themselves is refused and sent to the other buttons. A backslash looked for as itself takes two typed, and each typed backslash is one of the 40 characters a box takes. The limits of the search before this step still apply: 64 folders, 256 file names (512 and 2,048 since a later step), 8 KiB a file (64 KiB since a later step), 64 lines shown and eight of one file, 120 characters of a line (every line of one file, whole, since a later step). The rehearsal runs the source on headless Linux with no person pressing anything, inotify is a Linux witness, and none of it is in a packaged app.

### A search kept to the start or the end of a line

Ledger row 9 left open a search "for a line's start or end alone". A whole-folder search counted what was looked for wherever it stood in a line, so the lines that begin with a word could not be told from the ones that only mention it. The question on the isometric desktop's DEAD SIGNAL window now has a list for where in a line to look, and it holds for all three buttons: the typed characters, a whole word, and a pattern. A search by regular expression is still open.

What changed on the screens:

- **The question** has one list under its two boxes, named "Where in a line to look" for a screen reader, with three choices: "Anywhere in a line", which it starts on, "Only at the start of a line" and "Only at the end of a line". Its help says in one more sentence what the list does. The two boxes and the three buttons are as they were.
- **At the start or at the end** means once the spaces and control characters there are left out, so an indented line begins with its first character that shows, and a line that ends in two spaces ends with its last one. As typed characters, "lamp" is at the start of "lamps in a row" and at the end of "a row of headlamp". As a whole word it is in neither. Only the place at that side is looked at: a line that begins with "lamps" and has "lamp" further on does not count as a line with the whole word at its start.
- **A pattern** has to begin at the line's start, or end at its end. `c?t*dog` at the start matches "cat and dog" and not "a cat and dog", and at the end it matches both. A pattern that has a * at the side that counts fits any line it fits in, because that * stands for whatever is there, and the result says so.
- **The result** names the side: `"lamp" is at the start of 9 lines, in 3 of the 3 files read in 2 folders.` With the other two buttons it reads "is a whole word at the end of 7 lines" and "matches as a pattern at the start of 3 lines", and where nothing counts, `No line holds "door" at its start`. One more line of the notes says: "Where: only what is at the start of a line counts, once the spaces and control characters there are left out." For a pattern with a * there it goes on: "A pattern that begins with a * fits at the start of any line it fits in."
- **The other buttons** keep the side: "Open the listed files again and show the lines that hold it at the start", "…count whole words only", "…count it at the start of a line, inside a longer word too" and the two that show or hide the lines. A line over 120 characters is cut around the place that counts, which may not be the first place the word is in it. "Look for another word" starts from "Anywhere in a line" again.
- **With "Anywhere in a line"** every sentence, note and button is the one of before.

As before, nothing typed or chosen is written to the profile, a word or a pattern that may not be looked for is refused in the same sentences before anything is opened, and either of two words may be looked for, each at the side that was chosen.

`ScopedText.search_selected_tree`, `found_line`, `either_at`, `sought_at` and `pattern_at` take one more value, `place`, one of `ScopedText.SEARCH_PLACES`: nothing, "start" or "end". With a place, a line is compared without the spaces and control characters at its ends, as a pattern's line already was. For the characters and for a whole word the end is tried at the one place where they would end the line, and the start counts only at the first character. In `pattern_at` the first piece has to fit at the first character, or the last piece has to end at the last one, unless the pattern has a * that stands for a run at that side.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from thirty-eight stages to forty. It takes a little over a minute on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. inotify watches, now on thirty-four folders, are the witness for what each stage opened. The new folder has four listed files in two folders, one of them over the limit for one file and so not read, a hidden file and a file of a kind that is not read. Its lines begin and end with "lamp", with it as a word and inside a longer one, and with spaces, a tab and an escape character at their ends. The stage that opens the question now also checks the list: its name, its three choices and that it starts on "Anywhere in a line". The new stages:

- **On the screen.** "lamp" is at the start of 9 lines and a whole word at the start of 7, and all the buttons between the two, with the lines and without them, are pressed in turn and keep the start. At the end it is a whole word on 7 lines, and two long lines are cut to characters 41 to 160 and 74 to 193 around the place that counts. "door" or "lamp" is at the end of 10 lines and a whole word there on 8. `l?mp*o` matches at the start of 3 lines, shown and counted again. The next question starts from "Anywhere in a line". Each of the three ways of looking says that nothing was found, and at which side. The kernel saw the listed files opened and no others, and nothing was written.
- **At the edges.** Fifteen lines with a word and twenty-three with a pattern each give the place the rule says at the start and at the end, or -1: a word that is the whole line, a word twice over with nothing between, a line shorter than the word, an empty line, a word that ends in a full stop, places that overlap, a last piece that would have to use a character the piece before it took, a * at either side and a typed `\*` or `\?` there. Either of two words gives the earlier of the places that count. A line of 160 characters is cut around its end, around its start, or around its first place when any place counts. Asked without the screen, "lamp" is on 16 lines, at the start of 9 and at the end of 9. A word that is too short and a pattern with no ? or * are refused at a side as they are anywhere.

Fifty-five deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: the place dropped on its way through any one of the functions or from any one of the buttons; the start's rule used for the end; the end tried one character early or late; the spaces at a line's ends counted; a pattern held to a side where it has a * that stands for a run, or not held where it has none; a typed `\*` taken for such a *; the first piece, or every piece, tried at the end, or a last piece that overlaps the one before it; the list with no name, with two of its choices swapped, or starting on another one; and each new sentence or button left out, or said when no side was chosen. The 446 breaks of the searches before this step were carried to the lines as they are now and run again: each still fails, and the rehearsal was not changed for any of them.

The contrast pass has one more screen with saved work, the lines found at the end of a line.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the safety rehearsal, the screen-reader rehearsal (82 screens, 2,373 things told), the contrast pass (2,207 texts on 70 screens of a new profile and 3,524 on 110 screens with saved work, lowest 5.64 to 1, one screen added) and the 305 Python unit tests pass. Nothing in the Electron app changed.

Limits. A line is what ends in a line break, so a sentence that runs over two lines has two starts and two ends. There is one choice for both boxes, no way to ask for the start and the end together except a pattern, which a line can still go beyond at the other side, and no way to ask for the start or the end of a word. The limits of the search before this step still apply: 64 folders, 256 file names (512 and 2,048 since a later step), 8 KiB a file (64 KiB since a later step), 64 lines shown and eight of one file, 120 characters of a line (every line of one file, whole, since a later step). The rehearsal runs the source on headless Linux with no person pressing anything, inotify is a Linux witness, and none of it is in a packaged app.

### Teams and leads

A sub-agent was hired under June, Kit or Moss and stayed there for good: the lead was a line on the staff file that nothing could change. The HR Department named it beside each of them, and no page listed a team together. Row 3 listed richer organizations as open; this is one step.

- **The page.** "Teams and leads", at the end of the HR Department, lists each lead with the sub-agents on staff who report to them, and the travelers without a lead. Beside each name are their tasks by state, counted from the saved board. A profile, a roster or a board that cannot be read is said to be so and nothing is counted from it, on the HR Department's own page too, which said "0 of 16" before.
- **The move.** Nothing is saved until "Confirm the move". Only the lead and the staff file's revision change, for somebody without a team of their own. A firing reviewed before the move no longer stands, and the other way round. The page had a button for each other lead at first; the next section replaced them with one list.
- **What a lead is.** Still a line on the file. It gives nobody a permission, passes on no work and starts no job, and the page says so.
- **The saved layout** is the one that was there, so an older build reads a moved sub-agent as it reads any other.

`tests/teams_smoke.gd` uses the page's own buttons on the source scene for the counts, a move looked at and left, one confirmed and read back from the disk with nothing else changed, one refused because the file had changed, and a profile and a roster that cannot be read. Old firing reviews, wrong leads, the read-only refusal, and somebody fired and hired again are asked of the core directly. The button stands where no key journey counts it: the upgrade test presses one list of keys in this app and in an earlier one, and a button at the end of the page had that list miss the staff file in the earlier app.

Limits. Every lead in this section is one of the three original crew members; the next section lets a sub-agent lead. No keys were pressed on this page, and it was not opened in a packaged app. The same extra Tab is needed in the journey of pull request 192, whichever of the two goes in second.

### Teams led by sub-agents

The owner asked for this after the section above: a sub-agent on staff can be somebody's lead, and that one can lead in turn.

- **The page.** "Change lead" opens one page for each sub-agent, with a list of who can lead them: June, Kit, Moss, and every sub-agent on staff except themselves, their present lead and anybody on their own team, however far down. "Teams and leads" shows a team for each sub-agent who has one and whom they report to.
- **A move takes the team along**, and the page names them first.
- **A firing** leaves the team to the lead the fired one reported to, and the review names them and that lead. Hired again, somebody reports to the original lead on their file.
- **What a lead is** has not changed: it gives nobody a permission, passes on no work and starts no job.
- **How it is saved.** The staff file keeps the original crew member at the top of the chain, in the layout that was there. Who stands between is in a section of its own, `crew_teams`, which a profile has only once somebody reports to a sub-agent. The roster of the build before this one, run on such a profile, read everybody under the original lead, renamed one, and left the section as it was. Each line holds the revision of the staff file it was written with, so a file changed by a build that does not know these teams falls back to the lead on it.
- **What cannot be read.** A section in another layout is said to be so, on the HR Department's page and in a firing's review too, and left as saved; everybody is listed under the lead on their file and nobody can be moved. A line that leads to somebody who has left, or round in a circle, does not count.

`tests/teams_smoke.gd` does this on the source scene, partly through the page's buttons and partly by asking the core, and ends with 400 moves, firings and hirings in no order: after each, everybody on staff has a lead, there is no circle, and the staff file names the one at the top. Outside the repository, nine faults planted one at a time each failed it.

Limits. Hiring is still under June, Kit or Moss, with a move afterwards. A traveler made in Crew Quarters cannot lead or be led. In this section a lead cannot hand work to their team; the next one adds that. No keys were pressed on these pages, and they were not opened in a packaged app.

### A task handed down from a lead to their team

The owner asked for this after the section above. A queued task whose owner has a team can go to somebody who reports to them.

- **The person decides each time.** The task's own page has "Hand down to their team" when its owner leads somebody. It opens a page with the task, who can take it, and why the others cannot. Nothing changes until "Confirm the handover", nothing is handed down by itself, and nothing runs because of it.
- **Who can take it.** Only somebody who reports to the owner directly and is already allowed that kind of task in Crew Permissions. Handing down gives nobody a permission. It can be done again from the next lead to their own team.
- **Approvals.** The owner is part of what an approval covers, so one given before does not fit afterwards. A task approved for the worker has to have that approval taken back first.
- **Which tasks.** The offline Arcade sample and the local model task. A sub-agent reads no Archive note, so tasks with one stay where they are.
- **Departments.** A task linked to a department goes only to somebody who works in it, so the link keeps its place.
- **The record.** The task keeps who had it before, sixteen at most, its page says so, and the activity log has "handed down". The field is new on a task and only there once it is used.

The review rests on the task, its department link, who is on the team, and whether each of them can take it. If any of that changes before the confirmation, it is refused. `src/hand_down.gd` holds these rules, and `tests/hand_down_smoke.gd` does it on the source scene: twice through the page, from June to a sub-agent and on to one below, who then runs it; and the refusals, read-only copies, failed saves and records that cannot be read by asking the rules directly. Outside the repository, nine faults planted one at a time each failed it.

Limits. A task is never handed back up or sideways. A pin on the first owner's carriage desk stays behind and shows nothing; the page says so when there is one. A SOMNIA follow-up that is handed down shows the new owner, and leaves the list of shared work if they have no room there or did the earlier task themselves. No keys were pressed on this page, it was not opened in a packaged app, and no live model was used.

### A report by team

The owner asked for this after the section above. "Team report", on the Teams and leads page, shows what each lead's team has on the task board and saves it as a file.

- **What is counted.** For each lead, each person who reports to them, and the whole team with everybody further down: tasks by state, tasks they had and handed to others, and completed model tasks with the token counts their replies came with. A reply without counts is counted as that. Travelers without a lead and former staff are one row at the end.
- **Whose task it is.** A task counts for whoever has it now. A team inside another is counted in both, and the page says to add up only the teams of June, Kit and Moss and the last row; those hold every task once.
- **What is in it.** Names of sub-agents, with the last eight characters of their ID, because a report by team is of no use without them. The AFTERHOURS report still has none. No task title, note, prompt, answer or model name. Chats are not tasks and are not in it. There are no prices, because the app sees none.
- **The file** is the text shown on the page, where a character that cannot be seen is written as its number, in a new folder beside the profile, `teams-report-` and a random number, and only when the button is pressed. If the records have changed since, it is refused. Nothing is sent.
- **What cannot be read**, the profile, the board, the roster or the teams, is said to be so and no report is made.

`src/team_report.gd` only reads. The token counting is the one of the AFTERHOURS report, `measured` in `src/afterhours.gd`, which had a private name before. `tests/team_report_smoke.gd` checks three levels of teams against figures of its own, on the page and in the file read back, and that saving leaves the profile as it was. Outside the repository, eight faults planted one at a time each failed it.

Limits. The model replies in that test are put on the board by the test; no live model was used. The board holds sixty-four tasks, so the report covers no more than those. No keys were pressed on this page, and it was not opened in a packaged app.

### Clearing finished tasks

The board holds sixty-four tasks and nothing ever took one off, so the sixty-fifth was refused for good. The owner asked for a way to clear it. "Clear finished tasks" is on the task board as soon as one is done, failed or cancelled.

- **You choose.** Every finished task that can go has a box; none is ticked at first.
- **The copy comes first.** The chosen tasks are saved whole, with their replies, their owner's name and their lines of the activity log, to `cleared-tasks.json` in a new folder beside the profile. Unlike the reports, this file holds titles, answers and names of notes. If it cannot be saved, nothing is cleared. If the board cannot be saved after it, the copy is removed again.
- **What stays.** A task that a queued or running one waits for, and one whose department handoff is not acknowledged yet. The page says why for each.
- **What goes with it.** Its department link, in the same save. The page says so, and also when a carriage desk has the task pinned when no follow-up to its handoff can be prepared afterwards, or when SOMNIA could offer a second follow-up to the task it came after. The handoff itself stays, marked "source cleared off the board".
- **Numbers** are not used again. A later task says that the one it came after was cleared.

A full board now says that it is full; it asked for "a title, a listed recipe and a crew member" before. `src/board_clearing.gd` decides, and `clear` in `src/workbench.gd` checks again that no task is unfinished or waited for. `tests/clear_finished_smoke.gd` fills the board to sixty-four, clears five through the page and compares the copy, the ledger, the rest of the board and a new start with what they should be. Outside the repository, fifteen faults planted one at a time each failed it.

Limits. The app cannot read the copy back in. The AFTERHOURS and team reports count tasks only while they are on the board; handoffs and model requests already recorded stay counted. The ledger of handoffs has a limit of its own, forty-eight; the next section is about that one. The model replies in the test are put on the board by the test; no live model was used, no keys were pressed on this page, and it was not opened in a packaged app.

### Clearing acknowledged handoffs

The department ledger holds forty-eight handoffs. Only a pending one could be withdrawn, so forty-eight acknowledged ones closed it for good. "Clear acknowledged handoffs" is on the AFTERHOURS Operations Floor as soon as one has been acknowledged, and works as clearing tasks does.

- **You choose.** Every acknowledged handoff has a box; none is ticked at first. Pending ones are counted and stay: the sender can withdraw them, the receiver can acknowledge them.
- **The copy comes first.** The chosen ones are saved as the ledger has them, with their task titles, to `cleared-handoffs.json` in a new folder beside the profile. If it cannot be saved, nothing is cleared. If the ledger cannot be saved after it, the copy is removed again.
- **What it changes.** The operations report counts handoffs only while they are on the ledger. A task still on the board can be handed off again. The page says both, and says when no follow-up was queued for such a task. Tasks, links and follow-ups stay as they are.

A full ledger now says how many it holds and what makes room. `review_clearing` and `clear_handoffs` in `src/afterhours.gd` decide; the boxes on both clearing pages come from the same two functions in `src/station.gd`. `tests/clear_handoffs_smoke.gd` fills the ledger to forty-eight, clears three through the page and compares the copy, the rest of the profile, the report and a new start with what they should be. Outside the repository, twenty-one faults planted one at a time each failed it.

The review of this also found an older fault: the handoff of an Archive note count stopped matching its source after a restart, so it could not be acknowledged or followed up. Its whole numbers come back from the saved profile as fractions, and only model results were compared in their saved form. Now every result is. A note count handed off before this change and already not matching has to be withdrawn and sent again.

Limits. The app cannot read the copy back in. No keys were pressed on this page, and it was not opened in a packaged app.

### A sub-agent who is still at work, in the packaged apps

Row 3 listed "a firing while a sub-agent's task is running" as open. A task is running only while a model request is out, and the staff journey had no model. The stand-in of the section on a made crew member can hold its answer for as long as a step needs, so one journey with real keys now asks for the firing at the right moment. Pull request 192 has what the hosted runs showed. The status line now says how a chat ended, as the section above has it, and this key list and the next one expect those words.

- `tests/fixtures/packaged-busy.json` is one journey of 287 key presses and 8 savings, with a restart. A sub-agent is hired and allowed chats and tasks; a model task is sent for them, and Fire is pressed while its answer is held. The app must refuse. The answer comes and is saved. After the restart they are sent a chat message, and Fire is pressed while that answer is held; the app must refuse again. The message is cancelled, its answer comes all the same, and then the same keys open the review and they are fired.
- From outside a packaged app a refusal is known by what is saved. `tests/packaged_busy_linux.py` and `tests/packaged_busy_windows.py` require the whole profile byte for byte as it was, with the sub-agent on staff, their permissions on and the request counted, and require the stand-in to be holding a request both before and after the press.
- The late answer to the cancelled message must change nothing: no chat turn, and no token counts, so the day's figures end as two attempts and one report.
- `tests/packaged_busy_expect.py` works out every saving. The firing takes the permissions and leaves the finished task and its answer. `tests/packaged_busy_source_smoke.py` checks the same keys on the source scene, where the words of both refusals are read as well.
- The first hosted run corrected the journey, not the app. The key list expected "Finish or cancel the running task before firing." while the task runs. The app says "Finish or cancel this reply before firing." both times and opens the page where the request can be cancelled, because `review_staff` looks for an open request before it looks at the board. By the code, the other words are for a task still marked as running with no request open, such as one whose answer came and could not be saved. This journey does not reach that.
- `tests/test_packaged_busy_expect.py` has 16 unit tests, three of them with a real stand-in on a free port. Outside the repository, ten faults planted one at a time in the rule, the added steps, the stand-in and the fixture each failed them.

The stand-in now says when it is done with a request, and the source stage has two hooks for a journey that holds answers; the other journeys leave both empty. Nothing in the app changed: it already refused.

Limits. The refusal is the desktop's. A firing while the worker runs a task cannot be asked for in one profile, because the worker needs the desktop closed. A permission taken away while a request is out is not tried here. Its two steps out of text boxes use Tab alone, as the app has since pull request 152. No live model, no Mac, and no person.

Next actionable step: unchanged. What is left of row 3 needs a live model with consent, a person, or the packaged macOS app.

### A model request with no model running

The likeliest thing to go wrong with the local model is that nobody started it. The app then said "The model request failed, was redirected, or timed out.", which is also what it says when a reply is dropped halfway, and a chat message typed for the request was gone from its box. Two changes in `src/crew_chat.gd`, `src/providers.gd` and `src/station.gd`:

- Where no connection could be made, the app now says "Nothing answered at Ollama · local, so nothing was sent. Start it, then ask again.", with the provider's own name, and "Check the connection" in place of "Start it" for the two providers on the internet. Every other failure keeps the old sentence, because in those the request may have gone out. A task saves the sentence as its reason, whether the desktop or the worker sent it.
- A chat message whose request ends in an error stays in its box, for that crew member, until they are asked again or the app closes. It is not saved. The box for allowing the request is not ticked for the second try, and the request is previewed and approved again as before. A message the person cancelled is not kept. The approval that reached nobody still counts as an attempt, as every approval does.

Pull request 193 has what the hosted runs showed.

- `tests/fixtures/packaged-silent.json` is one journey of 215 key presses and 6 savings, with a restart. Nothing listens at the app's Ollama address, and the rehearsals stop at once if something does. A task about a note is approved for June and must be saved as failed with that sentence. A chat message is approved and must leave only a counted attempt. Then the stand-in is started, and the message is approved again without a letter being typed; the stand-in must be sent the first message byte for byte, once, and nothing else.
- `tests/packaged_silent_linux.py` and `tests/packaged_silent_windows.py` send the keys to the packaged apps, where the task's sentence is read from the saved profile. `tests/packaged_silent_source_smoke.py` checks the same keys on the source scene, where the sentence beside the chat and the message in its box are read on the page.
- `tests/safety_stage.gd` holds the sentence to each of the four providers, and the old one to a dropped connection, no response, a time-out and a failed TLS handshake.
- `tests/test_packaged_silent_expect.py` has 18 unit tests. Outside the repository, ten faults planted one at a time in the rule, the added steps, the stand-in and the fixture each failed them.

The first hosted Windows run stopped at the task that nothing answers: Linux refuses a closed port at once, but the Windows app was still trying after the 15 seconds the rehearsal gave it, and the task still read as running. The two approvals that nobody answers now get up to a minute there, every other step keeps its 15 seconds, and each rehearsal prints how long the app tried, from the task's own two times. On the next hosted run that was 30 seconds on Windows and less than one on both Linux machines, so on Windows a person waited half a minute for the sentence. "Half a minute less to wait when no model is running" below shortens that.

Limits. That a message was lost shows only on the screen, so the packaged rehearsals give it eight seconds, and 12 on Windows, instead of watching for it. A failed task is not asked again; it is queued anew, as before. No provider on the internet was tried, and no live model. No Mac, and no person.

Next actionable step: unchanged. What is left of row 2 needs a live model with consent, or more providers.

### A source counted, searched, cited and reported, in the packaged apps

Rows 9 and 11 had no evidence from a packaged app. One journey with real keys now goes through both tools on the same Archive: `tests/fixtures/packaged-evidence.json`, 363 key presses, 7 savings and one saved report, with a restart. Pull request 194 has what the hosted runs showed.

- First start: a note is written in the Archive. A source of five lines is typed into ABYSSAL's import, reviewed and saved as a second note. DEAD SIGNAL counts that note after its exact revision is approved. ABYSSAL finds a word in it and names the line. A quote is asked for with no line and refused; with its line it is reviewed and saved.
- After the restart DEAD SIGNAL still shows the counts. An inference is cited from another line, and a quote from the first note. That note is then changed in the Archive, and the citation report is previewed and saved.
- `tests/packaged_evidence_expect.py` works out every saving. It counts the source's lines, TODOs and FIXMEs itself, and requires that the saved count holds no word of the source. It hashes each cited source again. It also works out the whole text of the report from the profile: the quote as confirmed, the inference as inferred, and the quote whose note changed as unknown, with what it was when it was reviewed.
- `tests/packaged_evidence_linux.py` and `tests/packaged_evidence_windows.py` send the keys to the packaged apps and compare the whole profile after every step, so the search and the refusal must leave the file byte for byte. The report must be one file in a new folder beside the profile, with exactly that text.
- `tests/packaged_evidence_source_smoke.py` checks the same keys on the source scene, where the counts, the passage found, each review and the state of each citation are read on the page.
- `tests/test_packaged_evidence_expect.py` has 18 unit tests. Outside the repository, ten faults planted one at a time in the rule, the shared report check and the fixture each failed them.

The first hosted run corrected the key list, not the app: on the way to the report Tab met the empty claim box and stayed in it, so that box is now left like the others.

The shared check of a saved report could only look for the AFTERHOURS one. A journey now names its kind of report; the other journeys name none and are checked as before. Nothing in the app changed.

Limits. The source is typed, not pasted from a clipboard and not chosen as a file: the system's file chooser belongs to the desktop, and its reading is rehearsed on the source scene. Reviews of a file, of several files and of a folder are not tried in a packaged app. Twelve times Tab leaves a text box, five of them read-only ones. That a claim is confirmed means its words are on that line, not that they are true. No Mac, and no person.

Next actionable step: unchanged. A folder and a document read in parts are in the last section below.

### What saved work tells a screen reader

The check of row 5 opened a new profile, so nothing had asked what a listener is told of notes, tasks, citations and reports once they exist, and nothing had asked a packaged app at all. Reading those pages first showed two things that only the eye could tell apart:

- Words that are not the app's own (a model's answer, a note, a source, a report) are marked by a bar drawn beside them. A listener heard them as the app speaking. Each such text is now described as "Quoted. Not the application's own words." (`src/station.gd`).
- Crew Permissions has the same three switches for June, Kit and Moss under a drawn heading each. They were told as "Ollama" three times over. Each is now told with its crew member's name.

`tests/fixtures/saved-work.json` is a profile full of saved work with fixed times, and a tour of 23 of its pages in 44 presses. For each page it says which title, texts, quoted texts, filled boxes and switches must be told. `tests/saved_work_told.py` is the rule; it also fails a page where something takes the keyboard without a name, or where two such things are told with the same one.

- `tests/saved_work_told_x11_smoke.py` takes the tour on the source scene, beside the private message bus of the first check.
- `tests/packaged_told_linux.py` takes it in the packaged Linux apps on x64 and ARM64. F6, Tab and Enter are real keys, and it goes only by what the app tells: Tab is pressed until the app says that the wanted button has the keyboard. The profile must be the same, byte for byte, at the end.
- `tests/test_saved_work_told.py` has 13 unit tests. Outside the repository, eleven faults planted one at a time in the rule and the fixture were each caught.

The first hosted run toured an empty profile, because the rehearsal had put the saved work in place after the app had read its own; that was the rehearsal's fault, and it now comes first. The next one passed: 654 things told on the 23 pages of the source scene, and 672 in the packaged app on ARM64. Pull request 194 has the runs of the merged change.

Limits. No screen reader ran and nobody listened: this is what one would be given, not how it is spoken. Linux only; Windows and macOS pass the same names on by another route. A page shared with the mall and opened from the World Directory (the Archive, Command Mode, Crew Quarters) keeps the directory's title, so its opening is not spoken by a new title. The tour reads saved work and changes none.

Next actionable step: unchanged. What is left of row 5 is a screen reader heard by a person, and the same outside Linux.

### Files chosen in the packaged apps

Every check of a chosen file so far handed the app a path, because a headless engine has no file chooser to show. So nothing had shown that a packaged app can open one, or what it does with a real answer. `tests/fixtures/packaged-chosen.json` is a journey of 169 key presses that asks for a chooser five times, over four files that the run writes and then deletes. Pull request 197 has what the hosted runs showed.

- First start, DEAD SIGNAL: a choice is cancelled. A file one byte over the 8 KiB limit is chosen and refused when it is read. A source file is chosen, read on a second yes, reviewed and counted. ABYSSAL: a letter is chosen, read, reviewed and kept in the Archive. All three files are then deleted.
- After the restart DEAD SIGNAL still shows the count with its label and hash. A file is chosen and then deleted before it is read, which the app must say. ABYSSAL finds a line in the letter, whose file is gone.
- `tests/packaged_chosen_windows.py` works the chooser that Windows gives every program: the rehearsal waits for that window, types the file's whole path into its name box and presses Return, or Escape to cancel. The chooser must then be gone and the app's window must have the keyboard.
- `tests/packaged_chosen_linux.py` runs beside `tests/chooser_portal.py`. A Linux app asks the desktop's portal to show a chooser, and the stand-in is that portal on a private message bus. It requires that the app asked for its own window's chooser, for one existing file, with exactly the endings that room reads. The engine adds a last row of its own, "All Files", so a person can still pick anything; what refuses a wrong ending is the app's own reading. It shows nothing and answers with the file or a cancel.
- `tests/packaged_chosen_expect.py` holds the files, counts the source and finds the lines that DEAD SIGNAL's four fixed patterns match by expressions of its own, and works out the whole profile after both savings. A choice, a cancel, a reading and a refusal must leave the profile byte for byte, and no path may be in it.
- `tests/packaged_chosen_source_smoke.py` checks the same keys on the source scene, where the pages, the counts and the refusals are read.
- `tests/test_packaged_chosen_expect.py` has 20 unit tests. Outside the repository, fourteen faults planted one at a time in the rule, the Linux and Windows runs, the stand-in and the fixture each failed them.

Nothing in the app changed.

Limits. No Linux desktop's own chooser was shown, nor the one the engine draws where there is no portal. The files are small ones written for the test. No file with a wrong ending is picked through "All Files" in a packaged app. No recovery and no Electron archive is chosen in a packaged app. No Mac, and no person.

Next actionable step: a set of files reviewed in a packaged app, which is the next section.

### Several files reviewed together in the packaged apps

`tests/fixtures/packaged-several.json` is a journey of 213 key presses, one saving and one saved report. It asks for a file chooser six times, in the ways of the section above. Pull request 197 has what the hosted runs showed.

- First start: three files are chosen one after another, each read on a second yes, previewed and gathered. One is left out again. One approval counts the other two, and the report is previewed and saved. One of the two is then changed on disk.
- After the restart the counts, labels and hashes are still shown. Each file is chosen once more and compared with the report. The app must say that one is the text that was reviewed, that the changed one is not, and that the one left out matches nothing.
- `tests/packaged_several_linux.py` and `tests/packaged_several_windows.py` require that gathering, leaving out, and comparing leave the profile byte for byte. The report must be one file in a new folder beside the profile, with exactly the text that `tests/packaged_several_expect.py` works out from the files.
- `tests/packaged_several_source_smoke.py` checks the same keys on the source scene. What a comparison says is on the screen only, so it is read there.
- `tests/test_packaged_several_expect.py` has 15 unit tests. Outside the repository, thirteen faults planted one at a time in the rule, the source stage, the Windows run and the fixture each failed them.

One hosted Linux run of the section above never started the app: the package mirror stopped answering and the minute given to it ran out. `tests/fetch_packages.sh` now does those fetches, in up to three tries of a minute each, and checks nothing less than before.

Nothing in the app changed.

Limits. As above, no Linux desktop's own chooser was shown. No label was changed by hand and no pasted text was gathered here; `tests/dead_signal_desktop_smoke.py` has those on the source scene. A review that says more than counts and places does not exist yet, and no folder is read. No Mac, and no person.

Next actionable step: unchanged. A folder is the next section. What else is left of row 9 is a decision about what a review should say, or needs a person.

### A folder and a long document in the packaged apps

The two sections above choose single files. `tests/fixtures/packaged-folder.json` is a journey of 289 key presses and 3 savings that gives DEAD SIGNAL a whole folder and ABYSSAL a document too long for one note. The pull request that adds it has what the hosted runs showed.

- First start, DEAD SIGNAL: one choice is cancelled, then a folder is chosen. Its names and those of the folder below it are listed in one step. One listed file is read on a second yes, reviewed and counted under its path below the folder. Two words are looked for in every listed file, and the lines that hold either are shown. A file is then opened from the listing after it was deleted, which the app must say.
- After the restart ABYSSAL is given a document of 43 KiB. It is refused as one note, then read once in two parts, and deleted. Each part is reviewed and saved as its own note, and a line is found in the first.
- `tests/packaged_folder_expect.py` holds the files. It finds the lines and cuts the parts by a method of its own. Only the count and the two notes may change the saved profile: a listing, a search, a cancel and a refusal must leave it byte for byte. The two notes put together must be the document. No name that was only listed, no line that was only found and no path may be kept.
- `tests/packaged_folder_linux.py` and `tests/packaged_folder_windows.py` choose in the ways of the sections above. On Linux the app must have asked for one folder and not for a file. On Windows the folder is chosen in Windows' own folder chooser.
- `tests/packaged_folder_source_smoke.py` checks the same keys on the source scene, where the listing, the search and the refusals are read.
- `tests/test_packaged_folder_expect.py` has 18 unit tests. Outside the repository, seventeen faults planted one at a time in the rule, the shared files, the Linux and Windows runs and the fixture each failed them.

Nothing in the app changed.

Limits. As above, no Linux desktop's own chooser was shown. The folder is a small one written for the test, with no link and no hidden name in it; `tests/dead_signal_folder_smoke.py` has those, the limits and the other ways of searching on the source scene. No Mac, and no person.

Next actionable step: unchanged. What is left of rows 9 and 11 is a decision about what a review should say, or needs a person or the packaged macOS app.

### What is written and brought in, in the packaged apps

Two texts could not be written by keyboard in a packaged app until Tab left a text box, and two of the app's file choosers had only been answered on the source scene. `tests/fixtures/packaged-brought.json` is a journey of 307 key presses and 5 savings through all four. The pull request that adds it has what the hosted runs showed.

- First start, written: two lines at SOMNIA's Quiet Stacks, and two in the brief of AFTERHOURS' Research department.
- First start, brought in: for a crew file one choice is cancelled and a room's file is refused. The right file names two people. One is reviewed and taken in. For a community room the crew file is refused; the right file is read and reviewed, then deleted, then approved, so the text that was reviewed is what is installed.
- After the restart both texts, the traveler and the room are there. The observation gets another first line, and the room is entered, where its notice can be read from the first tile.
- `tests/packaged_brought_expect.py` holds the files and works out the whole saved profile after each saving. Of the crew file only one ID and one name may be kept: no profession, nothing of the other person, no path. No permission and no memory may come with the traveler. A cancel and a refusal must leave the profile byte for byte.
- `tests/packaged_brought_linux.py` and `tests/packaged_brought_windows.py` choose in the ways of the sections above, and `tests/packaged_brought_source_smoke.py` checks the same keys on the source scene, where the reviews, the refusals and the restart are read.
- `tests/test_packaged_brought_expect.py` has 18 unit tests. Outside the repository, nineteen faults planted one at a time in the rule, the shared files, the Linux and Windows runs and the fixture each failed them, one of them only after a gap in the tests was closed.

Nothing in the app changed.

Limits. As above, no Linux desktop's own chooser was shown. Both files were written for the test and not by the Electron edition or by somebody else. No task, train ride or chat is given to the traveler here. No Mac, and no person.

Next actionable step: unchanged. What is left of rows 3, 7, 8 and 13 needs a person, a live model with consent, the packaged macOS app or a decision.

### Half a minute less to wait when no model is running

On Windows a person who approved a request with no Ollama or LM Studio running waited 30 seconds to be told so. Linux refuses a closed port at once; on Windows the engine goes on trying until its own limit for a connection. A server on the same computer that runs takes a connection at once, so the app now gives up by itself after five seconds, says the same sentence and keeps the question.

- The limit is for being connected and not for the reply. Once a server has taken the connection, the reply limit chosen on the approval screen counts as before. Providers on the internet keep the engine's limit. The change is a timer in `src/crew_chat.gd`, which the desktop and the worker share, and one question moved into a function of its own in `src/providers.gd`.
- `tests/model_unreached_smoke.py` shows both on Linux with the real core: a listening socket with a full queue neither takes nor refuses the connection, as on Windows, and the app must give up after its five seconds and before the engine's thirty. Then a server takes the connection and answers after seven seconds, and that answer must be saved.
- The packaged journey with no model running gave the Windows app up to a minute for the two requests that nobody answers. That is taken back: every packaged run must now have failed the task within eight seconds, by the task's own two times.

Limits. No live model, no Mac, and no person. A server that takes the connection and then says nothing is still waited for until the reply limit, because a model may take that long.

Next actionable step: unchanged.

### A Windows desktop too busy to be on time for a ride

On one hosted Windows run the staff journey boarded a train, and the next key's check came more than twelve seconds later: the app had ended the ride on time and the cancellation that follows had nothing left to cancel. The app was right and the rehearsal too slow. Between the boarding and that check it had kept a picture of the screen; the picture it took of its own failure took four seconds more, on a machine whose processors the app was drawing with.

`tests/packaged_work_windows.py` now keeps no picture while a ride is under way, packs the others the quickest way, and runs one step above normal priority. The app is started as before, and the ride keeps its twelve seconds. A run slower than that still fails, and should.

### The key journeys in the packaged macOS app

Until now the packaged Mac app had been driven with real keys only to choose a light and to copy. `tests/packaged_journeys_macos.py` carries the journeys that Linux and Windows run: the work board and its report, SOMNIA, AFTERHOURS, a made traveler, a hired and fired sub-agent, POOLNET, a train ride, the traveler with a stand-in model, a handed-over model task with its report, a refused firing, an approval that no model answers, a counted, searched and cited source with its report, and the four that choose files: one file, several, a folder with a long document, and a crew file with a community room.

- The key lists and the rules are the ones the other two systems use, and so are the desks that take the steps: after each step the whole saved profile must be exactly what the rule works out. This file gives those desks a Mac's keys, folders and pictures.
- The keys are pressed by System Events, each only while the app is the frontmost process. End moves to the end of a document on a Mac, so the two steps that want the end of a line ask for it with Command and the right arrow.
- The app's data must stay in Library/Application Support under a home folder made for the run, and no profile or report may be anywhere else in it.
- A chooser is known by the app's own windows and sheets: one more than before is open, the same as before is closed. The path is typed into Go to the Folder, and Escape leaves a chooser without a file.
- macOS once put its own question about finding devices on the local network over the app, minutes into two journeys, and took the keyboard with it. The question was for the rehearsal's Python and not for the app: the stand-in model's server looked up its own name when it started. It no longer does. A journey also brings the app back in front after such an interruption, says so in its log, and fails after the third.
- The Intel Mac takes them all. Apple Silicon takes three of them, the work board, the ride and the source: the app is one file for both processors, and those runners are few.
- `tests/test_packaged_journeys_macos.py` has its unit tests, with a made-up System Events and app.

Limits. The stand-in is not a live model. Nobody watches or listens, and no signature, notarization or Gatekeeper prompt is exercised.

### Two community rooms and a piece of canon, in the packaged apps

Two more journeys run in the packaged Linux, Windows and macOS apps, and the Mac app's cost at rest is measured.

- `tests/fixtures/packaged-rooms.json`: the app's own two example rooms are installed, the second only once the first is there. The second is updated from a chosen file, whose deletion after the review changes nothing, and entered on foot through the first room's door. The same version again is refused, and so is removing the first room while the second requires it. The second is copied out, removed, pasted back and installed, then both go, and the profile is what it was before.
- `tests/fixtures/packaged-story.json`: in CROSSROADS a universe gets two characters, a second one of the same name is refused, and one entry is drafted for one of them, reviewed and approved. After a restart its canon is branched, written again there for both, approved, compared and brought home as the original's second revision. Only the character the first version was shared with can still look it up, which the source scene reads.
- After every step the whole saved profile must be what `packaged_rooms_expect.py` or `packaged_story_expect.py` works out.
- `tests/packaged_poolnet_rest_macos.py` takes the Windows measurement's route, states and rule to the Mac app. The processor time is macOS's own count for the app's process. It is kept in ticks that are not nanoseconds on Apple silicon, so the run first checks that count against its own processor time.

Limits. The rooms are the app's own examples, not somebody else's. A hosted Mac is a virtual machine: its numbers say nothing about a Mac's own screen, graphics or battery, and nothing counts the frames drawn there.

Next actionable step: frames counted in the packaged Windows and macOS apps, and the Teams and leads pages with real keys.

### A whole-folder search through files longer than a review opens

Ledger row 9 left open "a file over 8 KiB looked through". A whole-folder search took the 8 KiB limit from the review of one file, and named every longer file as not read. Of this repository's own 459 tracked files of the six kinds, that left out 202. A review shows and gathers a whole file, so its limit stays. A search only counts and points, so it now looks through files up to 64 KiB, and 6 of the 459 are over that. A search of a whole repository past 64 folders or 256 file names is still open. (The next section widens it.)

What changed on the screens:

- **The question** says what one press opens: "at most 256 files of at most 64 KiB each and 4 MiB in all". Nothing else about it changed.
- **The result** marks a file a review would refuse for its size: "game.gd: 3 lines (40, 212, 1650), over 8 KiB". The mark is there with the line numbers, with the lines shown, beside a file only some of whose lines are shown ("game.gd: 12 lines, over 8 KiB, the first 8 shown") and in the list of files past the 64 lines of one screen. One note then says why: "Over 8 KiB: a file marked so was looked through here, but it is too large to open for a review." Where no file with a match is that long, there is no mark and no note.
- **A file over 64 KiB** is named under "Not read:" with "This file is larger than the 64 KiB search limit."
- **4 MiB in all.** The files are read in the order they are listed. One that does not fit in what is left is not looked through and says so: "This file is larger than what is left of the 4 MiB one search reads." A smaller file further down that still fits is read. What a search read of a file it then refused, because it is not text or runs past its limit, counts towards the 4 MiB too. The next press starts from nothing again.
- **A review** is as it was. "Open game.gd for review" on a listing still answers "This file is larger than the 8 KiB review limit." for a marked file, and a set is still eight files of 8 KiB each.

The limit in all is there because the time a search takes grows with what it reads, and one press cannot be stopped part way. On the 4-core machine these checks ran on, a search that read the full 4 MiB of ordinary text took 0.30 seconds for a plain word, 0.45 as a whole word with a second one and 0.49 for a pattern. The worst case made for it, 64 files that are each one line of nothing but the letter a, against two patterns of 39 characters that nearly fit everywhere, took 18.6 seconds, and the window does not answer while it runs. The limits before this step allowed 2 MiB, which is half of that.

`ScopedText.search_selected_tree` gives `read_listed_source` a limit of its own, the smaller of `SEARCH_FILE_LIMIT` and what is left of `SEARCH_TOTAL_LIMIT`, with the sentence that goes with it, and a count that `_read` adds every read byte to. Without them `read_listed_source` keeps the review's limit and sentence, which is what the listing, the review and the set still call. A found file carries `large`, true when more than `REVIEW_LIMIT` bytes of it were read. Every other rule of a single read holds for a longer file too: a plain name, no link, one of six kinds, UTF-8 text with no zero byte.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from forty stages to forty-two. It takes about eighty seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. inotify watches, now on thirty-nine folders, are the witness for what each stage opened. The five files the earlier stages have over the limit are longer now, so that they still are. The new stages:

- **One byte apart.** A folder has files of 8,192, 8,193, 65,536 and 65,537 bytes, one of two-byte characters that is over 8 KiB in bytes and under it in characters, one with a zero byte and one that is not UTF-8 past the first 8 KiB, and two in a folder below. "beacon" is on 7 lines in 6 of the 6 files read, the last lines of the two that end at a limit among them, line 8192 of one. The four files over 8 KiB are marked and the other two are not, with the line numbers and with the lines, and a found line of 9,108 characters is cut to characters 8872 to 8991. "short" is only in files a review opens, so there is no mark and no note. From its own listing the file of 8,193 bytes is still refused for a review with the review's sentence, and the one of 8,192 is read whole.
- **4 MiB in all.** Two folders below a chosen one have 63 files of 65,536 bytes, two of them not text, which leaves room for one more of that size. The search reads on: 65,537 bytes are over the limit for one file, 60,000 fit, 5,537 do not fit in what is left and 5,536 do, to the last byte. After that a file of 15 bytes is not read and an empty one is named as empty. The same search as a whole word reads the same files again. Looked for as either of two patterns, 189 lines match, the 64th shown is the first of three in a marked file, and the 41 files past it are named, 40 with the mark and the one a review would open without it.

Seventy-one deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: either limit a byte higher or lower, or left out; the review given the search's limit; a file that was read and refused not counted, or counted twice; the count kept from one search to the next, or started again for each file; the search stopped at the first file that does not fit; one sentence said for the other; and the mark left out in any one of its places, put on every file, put after the words about the lines shown, or decided by characters and not bytes. Two of them passed at first, the mark left out for the files past the 64 lines and the mark put in the wrong place where only some lines are shown, because no stage had a marked file there. The look for two patterns was added for them, and both fail now. The 501 breaks of the searches before this step were carried to the lines as they are now and run again: each still fails.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the safety rehearsal, the screen-reader rehearsal (82 screens, 2,374 things told), the contrast pass (2,207 texts on 70 screens of a new profile and 3,524 on 110 screens with saved work, lowest 5.64 to 1) and the 305 Python unit tests pass. The contrast pass finds a screen by the sentences on it and kept the first 600 characters of each text for that. The longer note pushed the end of one such sentence past them, so it keeps 700 now; what it measures did not change. Nothing in the Electron app changed.

Limits. A file over 64 KiB is still named and not looked through, and so is one that comes after 4 MiB were read, however short, unless it fits in what is left; the way to it is a search of a folder further down. Which files those are depends on the order of the listing, and the screen has no way to change it. A marked file cannot be opened for a review here at any size over 8 KiB, so for its other lines a person needs another program. The limits of the search before this step still apply: 64 folders, 256 file names (512 and 2,048 since a later step), 64 lines shown and eight of one file, 120 characters of a line (every line of one file, whole, since a later step). The rehearsal runs the source on headless Linux with no person pressing anything, inotify is a Linux witness, and none of it is in a packaged app.

### A whole-folder search of a whole repository

Ledger row 9 left open a whole repository "searched past 64 folders or 256 file names". A whole-folder search looked through the files the whole listing names, so every limit of that listing was a limit of the search: 64 folders, 256 file names, the first 64 files of a folder and 24 of its subfolders. Those limits are there because a listing puts every name on the screen. A search puts up only the files that hold the word, so it now walks the folders with limits of its own: 512 folders and 2,048 file names, and every file and subfolder of a folder it enters. This repository has 450 files of the six kinds outside hidden folders, in 38 folders. One search now takes them all, looks through 444 and names the 6 over 64 KiB. The listing is as it was, so a whole repository listed past its limits is still open.

What changed on the screens:

- **The question** says what one press does: it "finds the source files in the selected folder and in every folder below it, at most 512 folders, 2,048 file names and 8 folders down, opens each one of at most 64 KiB, 4 MiB in all".
- **What was held back** is said with the search's own numbers: "Stopped at 512 folders: 1 more folder was found and not entered.", "Stopped at 2,048 file names: 1 more folder was found and not entered." and "1 more source file is in these folders and not looked through: one search takes 2,048 file names." With nothing held back it says "Every subfolder found was entered."
- **A file that a listing does not name.** The listing of one folder still gives its first 64 files, and the way from a found file to a review goes through that listing. A found file past those 64 is marked: "f64.md: 1 line (1), past the 64 listed". One note says what to do: "Past the 64 listed: a file marked so was looked through here, but its folder, listed on its own, names only its first 64 files. To review it, choose it as a local source file."
- **What one screen names.** The counts cover everything found, but a screen names at most 256 files with such a line, at most 256 that were not read, and offers a button for at most 64 folders. Past that it says so: "The first 256 of the 257 files with such a line are named here."

Nearest first, a folder's files and subfolders in the order of their names, eight folders down, no link followed, no hidden name looked at, six kinds of file and 2,000 names looked at in one folder: all of that is the same walk as before. `ScopedText.list_selected_tree` and `list_selected_folder` take a last argument, `wide`, which only `search_selected_tree` gives. Without it they keep the listing's limits. A found file carries `unlisted`, true when its place among the names of its folder is past the 64th, whether or not the files before it could be read.

The walk itself costs little. On the 4-core machine these checks ran on, a search of a clean copy of this repository took about 0.23 seconds, 0.006 of them for the walk. The working copy with its installed packages has 242 folders and 1,756 names, and took 0.35 to 1.6 seconds, stopped by the 4 MiB. A folder of 73 folders holding 127,360 names of other kinds took 0.47 to 0.65 seconds to walk. By that rate 512 folders of 2,000 names each would take about 5 seconds, which was worked out and not measured. The window does not answer while a search runs, and the worst case for the reading is the one the section before this one gives.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from forty-two stages to forty-four. It takes about eighty seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. The new stages:

- **A wide folder.** A chosen folder has 71 subfolders. One of them has 66 files, the second of them empty, and the last one has a folder of its own. "harbor" is on 7 lines in 7 of the 347 files read in 73 folders, among them files in the 70th subfolder and in the folder below it. The files at places 65 and 66 of the folder of 66 are marked and the one at place 64 is not, though only 63 files before the 65th could be read. The two over 8 KiB have that mark too, and one file has both. The listing of that folder still has 64 buttons, and the whole listing of the same chosen folder still stops where it did, at 25 folders and 157 names.
- **At the edges.** 512 folders are all entered; with 513 one is found and not entered. 2,048 names are all taken; with 2,049 one is said to be left, and with a folder still waiting at the last name the search says it stopped there. 256 files with the word are all named, and of 257 the first 256 are, with the line numbers and with the lines. 64 folders have a button each, and of 65 the first 64 do. 256 names that were not read are all given, and of 257 the first 256 are.

A hundred deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: each limit one higher or lower, or the listing's own; the listing given the search's limits; a note that says the other one's number; a stop or a name left out that goes unsaid; a cut that also cuts the count; and the mark put one place early or late, left out in one of its places, or put on every file. One of them passed at first, a place counted only among the files that could be read, because every file of that folder could be. The empty second file was added for it, and it fails now. The 572 breaks of the searches before this one were run again and each fails. A few of them look for a sentence or a call this step changed, and were pointed at the new one; no expectation of an earlier stage was loosened for them.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the safety rehearsal, the screen-reader rehearsal (82 screens, 2,374 things told), the contrast pass (2,207 texts on 70 screens of a new profile and 3,524 on 110 screens with saved work, lowest 5.64 to 1) and the 305 Python unit tests pass. The contrast pass finds the result screen by the sentence "Every subfolder found was entered." now. Nothing in the Electron app changed.

Limits. A repository past 512 folders, 2,048 names or 4 MiB is still searched in part, with what was left out said; the way to the rest is a search of a folder further down. The nearest folders come first, so in a large tree with installed packages those can use up the limits before the project's own deeper folders are reached, and there is no way to leave a folder out. Hidden folders are not looked at and not counted. A marked file is reviewed only by choosing it in the system's file chooser, and only if it is 8 KiB or less. A screen that names 256 files is long, and the only way through it is to scroll. The contrast pass sees the result of one small folder, not the marks, the stopped sentences or the cut ones. The rehearsal runs the source on headless Linux with no person pressing anything, inotify is a Linux witness, and none of it is in a packaged app.

### Every found line of one file, whole

Ledger row 9 left open a search "that shows a found line whole past 120 characters or more than eight lines of one file". The lines screen of a whole-folder search cuts a line over 120 characters to the part around the first place found, and shows at most eight lines of one file and 64 in all. Those limits keep one screen readable when many files hold the word. The way to the rest was a review of the file, and only for a file of 8 KiB or less. Now each file with a found line that is cut or left out has a button of its own, "Open notes.md again and show every found line of it". It opens that one file again and shows every line of it that counts, each from its first character to its last.

What the screens say:

- **On the lines screen**, one note: "Every line: a file with a found line that is cut or not here has a button that opens it again on its own and shows every found line of it, whole." A file whose lines are all there and uncut has no such button. At most 64 files have one, and past that the screen says so: "The first 64 of the 66 such files have a button here."
- **On the new screen**, "DEAD SIGNAL · Every Found Line": `"pin" is on 13 of the 15 lines of this file, opened again on its own. All 13 are below, each whole. The lines are on this screen only, until it closes: none is kept or saved.` Then the path of the file below the chosen folder, how the lines are shown, how many characters the longest has, how many characters are shown as a middle dot, and "Over 8 KiB: this file is too large to open for a review." where that is so.
- **The lines** are in one box that cannot be written in and does not wrap. Each is one row behind its own number, and the box scrolls sideways. A line that wrapped could start a row with "line 9:" and pass for another line. The characters that could start or reorder a row are middle dots here too, as they are on the lines screen.
- **The way back** is "Open the listed files again and show the lines that hold it", which is the same search again with the same choices. The other ways on are the listing of the file's folder, another word, the review room's own first choices and forgetting the folder.

It counts as the search counted, by the same function: anywhere, as a whole word, as a pattern, for either of two words, and at the start or the end of a line. The file is read as it is at that moment, by the same reader and under the same rules as any listed file: each step from the chosen folder down is looked at again, no link is followed, plain text only, and at most 64 KiB. A file that is gone, too large, no text or behind a link by then leaves the lines screen up, with the reason in the status line. A file in which no line counts any more says so: `The file was opened again, and no line of it counts for "pin" any more. No line of it is shown or kept.`

`ScopedText.search_listed_file(path, inside, name, word, as_word, as_pattern, other, place)` is that one read. `typed_words` and `line_holds` were taken out of `search_selected_tree` unchanged, so that both refuse the same typed things and count the same lines. `found_line` takes a last argument, `entire`, that cuts nothing.

A file of 64 KiB is the most that can come up. Measured once on the 4-core machine these checks ran on, reading the file and then filling the box:

- One line of 64 KiB: 41 and 47 milliseconds.
- 508 lines of 128 characters: 25 and 44 milliseconds.
- 21,845 lines of two characters, all of them found: 136 and 601 milliseconds, the slowest of the made cases. The window does not answer during that time.

`editions/godot/tests/dead_signal_folder_smoke.py` is the same rehearsal, grown from forty-four stages to fifty. It takes about 95 seconds on headless Linux, runs in the `export` job and prints `GODOT_DEAD_SIGNAL_FOLDER_OK`. The new stages:

- **A line of any length.** One file has 13 found lines, one of them 400 characters long, one with a line separator and a made-up "line 9:" inside it, one with a carriage return at its end. Another has a line of 9,004 characters, and a third is one line of 65,536. Each comes up in its row, whole, and the way back brings the same lines screen up again.
- **Each way of looking.** The same file through six searches: whole words, a pattern, either of two typed in capital letters, the start of a line, whole words at the end, and two patterns at the start. The way back is held to the same words, notes and buttons as before.
- **One file and nothing else.** The kernel's account of what was opened holds that one file only: no other file, and no folder listed.
- **What is refused.** Nine typed things that a search refuses are refused here with the same sentence, and nine names or folders that are no plain name below a chosen one get "This file could not be opened." The kernel saw nothing opened.
- **At the edges.** Of 66 files with a cut line the first 64 have a button and the count is said; with 64 every one has a button and nothing is said. A line one character past the 120 comes up whole, in the 66th file of its folder.
- **A file that changed.** Emptied of the word, with 70 found lines instead of 9, over 64 KiB, no longer text, gone, and swapped for a link, itself or its folder. A file of exactly 8,192 bytes has no mark, and one of 8,193 bytes in 4,098 characters has it.

Ninety-four deliberate breaks of a scratch copy each make the rehearsal fail and each was put back; the untouched copy passes. Among them: a line cut after all, or the last stretch of a long one lost; the ninth line left out; a wrong number or count; a box that wraps or can be written in; the choice of words, pattern, second word or side dropped on the way in or on the way back; the whole folder read again; a button for a file that needs none; a limit or a mark one early or late; and a line kept or put in the status line. Seven of them passed at first: letters typed as capitals, more than 64 lines of one file, a long line's last character, the edges of the 8 KiB mark, and exactly 64 buttons were not looked at. Those were added to the stages, and all seven fail now. One more was dropped because it made no difference that anyone could see. The 672 breaks of the searches before this one were run again and each fails. The ones that looked for a line of code this step moved were pointed at its new place; no expectation of an earlier stage was loosened for them.

Run it on Linux: `python3 editions/godot/tests/dead_signal_folder_smoke.py "$(command -v godot)"`.

Results here: on Godot 4.8 the built-in check, this rehearsal, the DEAD SIGNAL desktop rehearsal, the safety rehearsal, the screen-reader rehearsal (82 screens, 2,375 things told), the contrast pass (2,208 texts on 70 screens of a new profile and 3,561 on 111 screens with saved work, lowest 5.64 to 1) and the 305 Python unit tests pass. The contrast pass keeps a list of the screens that show text in a box that cannot be written in; the new screen has such a box and is on that list now. Nothing in the Electron app changed.

Limits. A found line is whole only on this screen, one file at a time, and only for a file up to 64 KiB. A long line can be read only by scrolling sideways, and nothing marks the found place in it. The lines screen itself still shows at most eight lines of one file and 64 in all, and its other limits stand. The box can be selected from and copied like any other box, by a person or by a program they run; this app puts nothing on the clipboard. Replaced characters cannot be told apart, as on the lines screen. The three times above are from one run each on made files, with no window drawn. The contrast pass sees one such screen, of two lines. The rehearsal runs the source on headless Linux with no person pressing anything, inotify is a Linux witness, and none of it is in a packaged app.

### A longer document, a line longer than a part, and a look through it before saving

Ledger row 11 left open "a document longer than 256 KiB, or one with a line over 32 KiB". Both are taken now. The ABYSSAL reader that cuts a chosen file into parts takes a file of up to 2 MiB, which is 64 full parts, and a line longer than one part is cut inside instead of the whole file being refused. The button is the same, and the sentence beside it now reads "A longer file, up to 2 MiB, can be read once and cut at line ends into parts of at most 32 KiB. Only a line longer than that is cut inside. Each part is reviewed and saved as its own Archive note."

How a long line is cut (`ScopedText.read_selected_document_parts`):

- A part still ends at a line end wherever one fits in its 32,768 bytes. Only a part that holds no line end at all is cut inside its line.
- Such a cut goes after the last space, so that no word is split, as long as the part stays at least half full. With no space in the second half, the cut goes where the part is full, one to three bytes earlier if a letter would be split.
- Nothing is added or dropped: the parts in order are the file, byte for byte.
- The screens say where it happened: "in 13 parts cut at line ends, and 12 times inside a line longer than 32 KiB." on the list, and "the rest of line 1" and "Its last line goes on in part 2." on the import screen of a part.
- One byte over 2 MiB is refused: "This file is larger than the 2 MiB limit for a file read in parts."

A file of 64 parts is more than a person can open one by one, and more than the Archive can hold, so a file of more than eight parts now comes with two things on its list:

- The sentence "All Archive notes share one save file of at most 1 MiB, so save only the parts you need."
- A box, "Text to find in the held file". The search reads the text held in memory, never the file, ignores upper and lower case as the note search does, and saves nothing. Its screen, "ABYSSAL · Found in the held file", says on how many lines and in how many parts the text is, shows the first ten lines with their number in the part and in the file, and has one button for each part that holds it, such as "Review part 9 of 9 (lines 3273 to 3500, 228 lines found)". The buttons count every line, not only the ten shown. A part opened from there and saved, or left, leads back there. Characters that cannot be seen are written as numbers and warned about, as elsewhere.
- Where a line was cut inside, the same screen says "This search looks inside each part. Words that run across a cut inside a line are not found."

The list of a file with eight parts or fewer is as it was.

`editions/godot/tests/abyssal_document_parts_smoke.py` is the same rehearsal, grown by one stage. It takes about sixteen seconds on headless Linux and still works out every expected part from the file's bytes on its own, in Python.

- **Held.** This status file itself, over half a megabyte, is read in parts. The test counts in Python on which lines and in which parts "ABYSSAL" and "wayland" stand, and the screen has to agree on every count, every one of the first ten lines and both line numbers. The file is then replaced on disk, one part is saved from what was found, and the note equals the part that was read. A phrase that is not in the file is said to be on 0 lines.
- **Cut inside.** A made story of one line comes apart into 13 parts and goes together again unchanged; two words on either side of a cut are not found together, and the screen says why. A file with Windows line ends and an unseen character is searched, and its lines are shown without the carriage return and with the character's number.
- **Limits.** 2,097,152 bytes is taken as 64 parts and one byte more is refused; eight parts have no search box and nine have one; a space exactly at the half is used and one a byte earlier is not; letters of two, three and four bytes are never split.

Ninety-five deliberate breaks of a scratch copy each make the rehearsal fail and each was put back. They cover the size limit in both directions, every step of the cut (the line end, the space, the half, the letter), the four numbers and two marks a part carries, each sentence on the two screens, the counts, the ten lines, their two line numbers, the parts offered, the screen a person comes back to, and the warning about unseen characters. None of them passed, so nothing in the rehearsal had to be tightened for them.

Results here: on Godot 4.8 the built-in check, this rehearsal, the long-document, ABYSSAL desktop, DEAD SIGNAL folder and safety rehearsals, the screen-reader rehearsal (82 screens, 2,375 things told), the contrast pass (2,208 texts on 70 screens of a new profile and 3,639 on 113 screens with saved work, lowest 5.64 to 1) and the 305 Python unit tests pass. Nothing in the Electron app changed.

Limits. 2 MiB is the ceiling and the held file still lives in memory only. The search is for typed text as it stands: no whole words, no pattern, no second word, and nothing that crosses from one part into the next. The parts are separate notes that share nothing but their titles, and the Archive holds fewer than 32 full ones. A search that finds a letter on a million lines keeps the window from answering for about a second here, and the heaviest made part (32,768 blank lines) takes under three seconds to open. The files of the cut-inside checks are made by the test; no published file with a line that long is in the repository. The packaged apps still have to show this, and the system's file chooser is not operated by a test.

### Phase 1: data saved by older versions opens in this build

Ledger row 1 left open "migration evidence for saved data outside the colony database". The harness database had its upgrade rehearsal; everything else the main app writes had none: the receipts, projects and night runs, the staff, the room layouts, the content packs and studios, the colony with its crew, the list of worlds, and the plain files beside them. It has one now, and it found a fault.

**The fault.** A recovery copy written by version 0.27.0 was refused by this build with "Backup database did not pass verification: colony.db". The check asked every colony database to hold the crew chat table, and that table was added after 0.27.0. The check now asks only for the tables a store's first version made (`src/core/backup.js`). A table added later is made by its store when the copy is opened, as it already was for a profile that was never backed up.

**The saved profiles.** `test/fixtures/profile-upgrade/profile-<version>.json` holds one small profile for each of eight versions: 0.1.1, 0.2.0, 0.3.2, 0.25.0, 0.26.5, 0.27.0, 0.39.0 and 0.48.0. Each was written by that revision's own stores, driven by `capture.js` beside them through 50 named steps. A step that a version did not have yet is written down as skipped: 45 of the 50 at version 0.1.1, none at 0.48.0. The largest holds 138 rows in 52 tables of eleven databases, a second world, and an archived one. A fixture holds no path and no name of the machine that made it. The runs in it are the fixed offline rehearsal, not AI.

**What the test does** (`test/profile-upgrade.test.js`, 32 tests, a few seconds):

- **Opens.** Each profile is made again from its fixture and opened twice the way the window opens it. Every saved row is as it was, a column added since holds its declared default, the layout ends up the same as a new profile's, and the plain files and the list of worlds are untouched. An archived world is not opened or changed.
- **Keeps working.** The stores read back what was saved and go on from it: another run made, a layout change undone, a studio promoted and put back, a waiting workflow decided, the colony moved on from its saved moment, the archived world restored.
- **Nights.** A night run queued by an older version waits for its hour and then runs. One whose window has passed is marked missed, not run late.
- **Recovery copies.** A copy as each version from 0.3.2 on wrote it is inspected and restored. The world comes back paused, queued nights are cancelled until someone schedules them again, and every other row is as saved. A copy whose colony database lacks any of its first seven tables is still refused.
- **Stays honest.** Every feature has a step from the version that brought it, every table saved for the default world holds a row, and the newest fixture has the layout this build gives a new profile. A store the window opens that the test does not know, or a changed layout, fails with "capture this build too".

Forty deliberate breaks of a scratch copy each make the test fail. They cover the check on recovery copies, a restore that does not pause or leaves nights queued, a column that is missing, filled in or given another default, tables that are not made, renamed or emptied, rows changed on opening, the list of worlds and its archive mark, nights run early or late, a store the test does not know, and fixtures with a row, a step or a version taken out.

Results here, on Node 24: this test 32 of 32, `npm test` 433 passed and 1 skipped of 434, and `node src/core/rehearse.js` finished without an error.

Limits. No version has ever been released, so these profiles come from revisions of this repository and not from an installed app. A fixture holds each table, index and trigger as text, every row, and the plain files; it is not the old files byte for byte. The recovery copies are made again in the same way, with the manifest the older version wrote and fresh checksums. Eight versions stand for the ones between them. It has not been done in a packaged app or by a person, and going back to an older version of the app is covered only by the recovery copy of the harness database.

### Phase 3: a traveler signs in at the 3D Archive under the same ID

Ledger row 3 left open "an identity carried into the 3D edition". The 3D preview has a **Traveler card** now, beside Open Archive. It takes the crew file that the Electron or the 2D edition already writes. A person chooses the file, picks a name from it, reads what signing in would do, and presses Sign in. The traveler's name then shows on the wall, and is still there after a restart.

**What is kept.** The ID and the name, in one small file of the preview's own (`traveler-v1.json`). The ID is the one the other edition gave, to the letter. An Electron profession is shown while choosing and is not kept. No history, memory, provider or permission is read or carried, and there is no agent in the 3D preview for a permission to apply to. One traveler is signed in at a time. The card says so before one takes another's place, says when the same ID would get another name, and offers no Sign in for somebody who is signed in already. Sign out removes that one file.

**What is refused.** `traveler.gd` reads a file of up to 8 KiB and 16 people, by the rules of the 2D edition's reader, written again here because the preview shares no code with it. Each refusal says why and leaves the card as it was. A kept card that cannot be read signs nobody in, turns signing in and out off, and is left byte for byte.

**The check** (`editions/godot-3d/smoke-traveler.py`, about 20 seconds, in the hosted export job) uses files the two editions really wrote: the Electron command line hires two agents and exports them, and the 2D edition's own screens make a traveler and save the file. The real 3D scene is then driven with keys through the engine's input, in a fresh process for each part:

- **Signs in.** One traveler from each file, with the kept file compared to the byte, the name on the wall, and the same after a restart. The person stays the one that was reviewed even if the file is gone when Sign in is pressed.
- **Changes nothing by looking.** Cancelling, choosing, moving through the names, Escape and Close save nothing. The Electron world and the 2D profile are byte for byte as before, apart from the engine's own log.
- **Refuses.** Forty-seven files are refused with the expected sentence, and each is put to the 2D edition's reader, which must refuse it too. Two more are refused because only Electron files name a profession. A file of exactly 8 KiB with 16 people and the longest name and profession is taken.
- **Fails safely.** A save or a removal that cannot be done says so, leaves who is signed in and leaves no pending file. Twelve damaged or foreign kept cards are left as they are.
- **Keeps out of the way.** Tab stays inside the open card, the card and the notebook are never open together, walking stops while the card is open, F at the desk opens nothing behind it, and an unsaved note is still there afterwards.

Seventy-three deliberate breaks of a scratch copy each make the check fail. Two others passed at first. One showed that an ID one character too long was not tried, and is tried now. The other showed a test for a zero byte that could never change the answer, and it was taken out.

Results here, on Godot 4.8 from source: this check, the preview's own save and reopen checks, and the graphical Archive rehearsal with real X11 keys pass. Exported packs for the three systems hold the new reader and none of the test files.

Limits. The system's file chooser cannot be driven in a headless engine, so the check answers its signal with a path. The card has not been used in a packaged preview or by a person, and no screen reader has been heard on it. The crew file is not signed, so a file of this shape written by anything else is accepted; all it can do is put a name and an ID on the wall. Nothing links the editions afterwards: a rename in one does not reach the others, and nothing goes back out of the 3D preview. A name of 64 wide letters runs behind the desk when seen from the door, and is whole on the card.

### Release: files with rewritten line endings are named

Ledger row 14 left open that a working folder whose line endings were rewritten after the checkout gives other archives. It always will: the export packs the project's bytes, and those are other bytes. What was missing is that a person could not tell. Tried here on a clone: a script saved with Windows line endings shows as changed in `git status`, but with no difference in `git diff`. Once it is staged, `git status` shows nothing at all, and `git checkout -- editions/godot` leaves the file as it is. The export would still differ from the published one.

`tests/second_machine_compare.py --working-folder` now names those files before it exports anything, up to twenty and a count of the rest. It says that `git status` may show nothing, and how to get the committed files back: keep a copy of anything changed in them, delete them, then run `git checkout -- editions/godot`. It changes no file itself.

`tests/test_second_machine_compare.py` has two new tests, 16 in all. One makes a small repository in exactly that state, shows that git calls it clean, reads the names from the comparison itself, follows the advice and finds the committed bytes again. The other holds the list to twenty names. Thirteen deliberate breaks of a scratch copy each make the tests fail.

Limits. The comparison names the files; it does not repair them, and it still fails when the archives differ. It covers the Godot project folder only. Nobody has run it on a machine of their own.

### Release: the same files from a machine that is not a hosted runner

Ledger row 14 left open whether a machine outside GitHub's hosted runners gives the same archives. It does. On 2026-12-23 a cloud machine (Ubuntu 24.04, Python 3.13.18, zlib 1.3) took the four archives of the run on main at `62ddd5c`, exported that commit again with the official Godot 4.8 editor and templates, and got the same four checksums. The hosted machine that made them ran Ubuntu 26.04, Python 3.14.4 and zlib 1.3.1. The working folder gave the same four too.

**One command for a person.** `tests/second_machine_compare.py EDITOR FOLDER --own-machine` needs none of the environment that the hosted runs set. It says which commit is checked out, stops when one of the four archives is missing, and compares as before. The hosted runs do not use the word. [Make the same files on your own computer](../REPEAT_A_BUILD.md) gives the steps for this edition and for the main app.

**Two exports at once spoil each other.** Two comparisons started together here failed, on the macOS archive only; the same commit run alone matched. The editor puts every macOS app together in one folder of the system's temporary directory, named after the app, whatever project copy, home folder or `TMPDIR` it runs with. The command says to leave other exports until it has ended. A file that another program leaves in that folder beside the app does end up in the editor's archive, and `pack_godot_macos.py` already refuses such an archive, so it cannot be published.

**The main app.** Its Linux x64 archive of the same commit also came out the same here. Its Windows ZIP did not at first: 95 of the project's text files had Windows line ends in the hosted one, because Git for Windows rewrites them on checkout. With the same rewriting done here, the ZIP was the hosted one byte for byte. The repository now has a `.gitattributes` that gives every checkout the committed line ends, and `scripts/release-check.js` names the files and stops when a package was made from a checkout that rewrote them. With that in place the Windows ZIP that the hosted run of pull request 200 kept for commit `8504592` and one built here from an ordinary checkout of the same merge commit are the same file, SHA-256 `a932b3c40a00925f02c5328979c4e2194c604468f33201dab764c9d19583e085`. The Linux ARM64 archive of that merge commit, which the hosted run makes on a machine with an ARM processor, also came out the same here on an Intel one, SHA-256 `cd004f544a3e8bd03e4c02d8eb3b57bfaf59fa4d794e2a046ea877a8bae926fc`.

`tests/test_second_machine_compare.py` has 19 tests, three of them new; seventeen deliberate breaks of the new option each make them fail. `test/release-check.test.js` has 13, four of them new; twenty deliberate breaks of the line-end rules each make them fail.

Limits. The machine is a virtual one in a data centre with an Intel processor, and it was run by the project's own tooling. A person has not done it on a computer of their own. The Windows and macOS archives were compared here, not opened or run. Signing and notarization are untouched.

### Release: the editor for ARM can make the macOS app

The hosted checks export every commit again on other machines. On 2026-12-23 one with an ARM processor joined them, and its first run, on `5504a90`, failed: "Cannot export for universal or x86_64 if S3TC BPTC texture format is disabled." The Linux and Windows apps were made; the macOS app was not. Anybody with an ARM computer would have met the same refusal, in this edition and in the 3D one.

The macOS app has an Intel half and an ARM half, and for an app with an Intel half the editor wants the texture format S3TC BPTC switched on. When the project does not name that format, the editor goes by the processor it was built for itself, so the Intel editors had it and the ARM editor did not. Both `project.godot` files now have `textures/vram_compression/import_s3tc_bptc=true`. Neither edition has a texture stored in that format, so the apps gain one line of settings and nothing else.

What was run here: the official Godot 4.8 editor for Linux ARM64, whose checksum is the published one, under QEMU on an Intel machine. Before the change it refused the macOS preset of both editions with the sentence above. After it, both came out. All four presets of this edition were then exported from one source folder with the Intel editor and with the ARM one, and every file, including each file inside the macOS app, is the same.

`tests/test_second_machine_compare.py` has 20 tests, one of them new: every edition with a macOS preset names the format. It fails when either file loses the line.

Limits. An emulated processor is not a real one, so the hosted ARM machine compares the packed archives on every run; on `e59a72f2` all four had the checksums of the Intel machine, from the kept commit and from its working folder. The 3D edition's macOS app was made by the ARM editor but not compared with another, and none of these apps was opened on a Mac.

### Release: a stalled package download starts again

One hosted run stopped because the Ubuntu package server sent part of what the graphical 3D check needs and then nothing more for the rest of its minute. Four steps of the hosted Godot checks download packages this way. They now share `editions/godot/tests/fetch_debs.sh`, which stops a download after a minute, throws away what arrived and starts again, three times at most. Nothing a check tests or accepts changed, and a third download that does not finish still fails the job. `test_fetch_debs.py` runs the script against a stand-in for `apt-get` that stalls, fails or answers.

### Release: a Mac that refuses one question is asked again

A hosted Intel Mac failed the packaged clipboard rehearsal on `e59a72f2` with "osascript is not allowed assistive access". The app was running and in front, and minutes earlier on the same machine the same tool had pressed 44 keys. So the permission was there; System Events refused one question about the windows of an app that had only just started. It was the second such refusal (the first is recorded above, in the keys step), and both rehearsals gave up at the first one.

`Refusals` in `editions/godot/tests/packaged_keys_macos.py` now decides for both. One refusal means nothing: the rehearsal asks again, and prints `SYSTEM_EVENTS_REFUSED` with the count and the seconds when the refusals stop. Refusals on end for 20 seconds still fail with the same sentence, so a Mac whose owner has not allowed it is named as before. What a rehearsal presses, copies or compares did not change, and a key that macOS refuses to press still fails.

Three new unit tests cover a refusal that passes, one that lasts and an error of another kind. All three fail against the code before this change.

Limits. The cause inside macOS is not known, and the refusal cannot be made to happen on demand, so only a stand-in has shown the second question.

### Release: the Mac check has twenty minutes

The packaged checks of one Mac had ten minutes in all. In seven hosted runs of the same steps the Intel Mac needed between six and a half and nine and a quarter of them. On `c6969475` it got a slow machine: every rehearsal passed, and the job was cut off in its last step, the 3D preview. The limit is twenty minutes now. The limits of the single steps and everything they check are as they were.

### An optional Discord status, off by default (main app)

The roadmap's one optional desktop integration, [issue 32](https://github.com/crabmane/liminal-os/issues/32), is built for the main app. **Comfort and display → Discord status** has two switches, both off: one tells the Discord app on the same computer `Has the app open`, the other adds `World: Closing Shift` while that built-in world is the open one. The panel shows both lines before anything is sent, says who can see them, and says what is never shared. [Discord status](../DISCORD.md) has the whole of it.

**Nothing private has a way in.** Both texts are fixed in `src/core/presence.js`. The rest of the app can only pass two switches and whether the built-in world is open, so the name of a world, project, agent or task cannot reach Discord, even by mistake. The app takes the status back when the switch is shut, when another world opens and when it quits.

**It cannot be switched on in this build.** Discord shows a status only for a registered application, and registering one is the owner's to do. `docs/DISCORD.md` gives the steps. An ID can be tried with an environment variable before it goes in the build.

`test/presence.test.js` has 23 tests and `test/presence-ui.test.mjs` four, against a stand-in for Discord on a real local socket (a named pipe on Windows). Fifty-two deliberate breaks of the program, the main process and the panel each make them fail. `npm run accept:ui` has three new checks in the real window: the switches are shut without an ID; the stand-in got exactly the two lines shown, and never the name of a made world; and the status was cleared before the connection ended on quitting.

Limits. The stand-in is not Discord. No real Discord app has shown this status on any system. Discord's own limits for an application it has not approved are untested. A Discord from Flatpak or Snap may not be found. The 3D Archive preview has no Discord status.

### Discord status in the isometric edition

Issue 32 asks for an optional status in Discord. The owner asked for it in this edition too; the main app has its own, described above, with the same first line and the same environment variable. One registration serves both.

- **Two switches, both off.** The first shows `Has the app open` under the application's name. The second adds `World: ` and the public name of the built-in world the visitor is in; a ride counts as ETERNAL TRANSIT. A community room is never named. The page shows the lines above the switches, from the file that sends them.
- **Not possible yet.** No application is registered with Discord, so `APPLICATION_ID` is empty and both switches stay shut. `LIMINAL_DISCORD_APPLICATION_ID` names one for a trial. A status that Discord shows under another name than LIMINAL OS is taken back at once.
- **Taken back** when the switch is turned off and when the app closes, waiting at most a second for Discord. If Discord is not there or goes away, the app looks again every half minute.
- **The choice** is kept in a file of its own beside the profile, so a recovery copy does not hold it. A window that may not save shows no status. Turning a switch off counts at once, also when the choice cannot be saved; the page then says that the next start uses the earlier one.
- **A Discord that stops reading** is dropped, so that the window does not wait for it. A write to a full Windows pipe waits until somebody reads, and the engine has no other kind, so the app never has more than 16 KiB on its way that Discord is not known to have read.
- **Windows.** The engine can only open pipes one folder below Discord's, and it makes a pipe that is not there. The path leads back up, and the app checks first that Discord's pipe exists. A run on a hosted Windows machine showed that both work with this version of the engine, 4.8.

`tests/discord_status_smoke.py` runs new desktops against a stand-in that speaks the documented connection, and compares the whole conversation: a switch turned on and off, three quick moves between worlds, a community room, a ride, a choice kept from an earlier start, a choice that cannot be saved, a second window, a damaged profile and a damaged choice, Discord going away and coming back, another name, a refusal, a closed connection, silence, a slow greeting, a Discord that stops reading, broken and oversized answers, no Discord, a socket left behind, a folder others can write to, and no valid ID. It also reads the lines on the page.

Limits. The stand-in is not Discord. No real Discord app has shown this status on any system, so none is claimed to work. The macOS way is the Linux one and was not run. Another program that holds a Windows pipe with Discord's name and gives it hardly any room could still hold the window still while the switch is on. It was not tried in a packaged app.

### Expenses a person types in

The roadmap asks AFTERHOURS for a measured usage and expense report. The app measures tokens; it cannot see a price or a bill. **Operations Floor → Typed expenses** lets the person write down what they paid, and the operations report adds that up beside the counts.

- **What is kept.** Date, amount, three-letter currency, what it was for (one of the four providers, or something else), a department or none, and one line of note. At most 200. The amount is kept as an exact decimal with up to four places, written one way (0.1 as 0.10), and sums are made in whole ten-thousandths, so 0.1 and 0.2 are 0.30.
- **What is refused.** A comma in an amount, because it means a point in one country and a thousand in another; zero and less; a date that has not come or does not exist; a note with characters that cannot be seen. What was typed stays on the page, whole, however long it is. No purpose is chosen beforehand.
- **The report** gives sums in all and by month, purpose and department, each currency for itself. It never converts one, gives a price per token, or sets a sum against the token counts. `expenses` still says that actual expenses are unavailable; the sums are under `typed_expenses`, which is only there when something was typed. Notes are left out.
- **Removing** one asks first. There is no editing: remove it and type it again.
- **The profile** gets its `expenses` section with the first one, so a profile without any stays as it was. An earlier build keeps the section when it saves. A section this build cannot read whole is not saved over, and no report is made from it.

`tests/typed_expenses_smoke.gd` types them into the desktop's own page and compares the list, the sums, the report, the saved file and the reopened profile.

Limits. A refund or a credit cannot be typed. Nothing is read from a bill, a file or a provider. Real keys work the page in a journey of their own, told below.

### The Teams and leads pages with real keys

The sections on hiring, moving, handing down and the team report each end by saying that no keys were pressed on their pages. `tests/fixtures/packaged-teams.json` is a journey through all of them, 257 key presses and 12 savings, for the source scene and for the packaged Linux, Windows and macOS apps.

- **First run.** finch and wren are hired under June, and wren is moved under finch. Both are allowed the offline Arcade sample. A sample is queued for June, handed down to finch, handed down again to wren, and approved and run there. A second one is queued for finch.
- **After a restart.** finch is fired, wren is moved to Moss, and the team report is opened and saved.
- **What is held.** After every step the whole profile must be what `tests/packaged_teams_expect.py` works out. A move writes a new revision for the one who moved and for nobody else. A firing, in one save, puts wren back under June with a new revision, takes finch's permission and cancels the task still queued, and leaves the finished one with its result and both former owners. The saved report must be the text worked out there from the profile, to the letter, and hold no title of a task.

The identities and revisions are drawn at random by the app; the check takes them as found, requires their shape, and refuses a revision the file had just before. Its own 19 unit tests hold it to a second, hand-written account of each saving, and 60 faults planted one at a time each failed them, after two rounds in which six had not.

On f18a1ce the Intel Mac runner carried 26 of the 27 journeys, this one among them, and stopped one, the colony's factions, at its start: "showed no window or took no writer lease". The picture taken at that moment shows the app drawn, in front, with its lease folder in place. The reason was not kept, so on d8b848b a question about a starting app is given up on after 10 seconds and asked again, for 90 seconds in all as in the lights rehearsal on the same Mac, and a stop says what the desktop last answered. There 26 of 27 passed again, the crew's life stopped at its third start, and the answer was told: System Events was "not allowed assistive access" to that app's windows. The app was up, with the keyboard, the start before it and the one after it were answered, and the picture shows its window. Both stops ended when the next app started. So one start in some eighty is refused by macOS, for a reason not found; whether a screen reader would be refused there too is not known.

The rehearsal now has a second way to see a window: macOS's own list of what is drawn, which needs no such permission. It is used only on that refusal, only after it has told of a window System Events named too earlier in the same run, and only for a window of the app's own process, at least 200 points a side, under the app's title where macOS tells the title. The log then has a line with the refusal and with the answer about another app, so that a next time says whether every app was refused or one. Journeys that work the system's file chooser still need System Events and stop with its reason. 21 faults planted in this are each caught. Nothing asked of the app changed.

**First-start refusal (hosted Intel job 160152738456).** The chosen-file
journey stopped before sending a key on stable `98bdef`: its writer
lease was present, and the actual failed desktop picture shows the
normal titled LIMINAL OS Godot window and active application menu.
System Events returned its assistive-access refusal. The first journey
had no preceding AX/CoreGraphics calibration, so the old observer
would not even query the drawn windows. Later in the same job at
15:13:53 UTC both observers named LIMINAL OS Godot (1060 × 708); the
next AX refusal was answered by that already-calibrated fallback and
the later journeys passed. This supports an observer-gate defect;
the exact first-start CoreGraphics response was not logged.

The revised cold fallback runs only on the explicit AX refusal. It
requires the actual launched process's ordinary on-screen CoreGraphics
window with the **exact known application title**, existing minimum
width and height, and a separate positive native frontmost PID
observation. Nameless windows still require prior AX/CoreGraphics
calibration, and a cold fallback cannot establish that calibration.
Unanswered AX queries, wrong titles, small windows, foreign/unknown
frontmost PID or dead processes cannot qualify. The same writer lease,
bounded opening budget, keyboard guards and all post-step/save/close
checks remain mandatory. A full made-up journey reproduces the old
first-start failure and exercises the correction plus refusal cases.
This is a test-only observer repair, not a native Mac result; the
actual corrected hosted rehearsal remains to be run.


Four files of unit tests for earlier journeys were run by hand only, because the workflow names each file. They are named now, and a test fails when one is not.

Limits. The new lead and the new owner are chosen from short lists. Nobody is on a train or answering when the staff files change, no model task is handed down, and no report has a token count in it. What a page says and where the focus is are read on the source scene only.

### How often the packaged Windows app hands over a picture at rest

Row 12 still named frames counted in the packaged Windows app. Its at-rest measurement read processor time and memory and said that nothing counted the frames drawn.

On the hosted runner the app draws through Direct3D, and gives each finished picture to DXGI with one call, Present. Windows can write such calls down without the app's help: DXGI is an event provider of its own, and each line names the process and the time. `tests/dxgi_presents.py` starts that writing with Windows' own `logman`, ends it, turns the file into a table with Windows' own `tracerpt`, and counts the lines that say this process began to hand over a picture. Both programs are called by their full path in the system's folder. Nothing is put into the app, asked of it or sent to it, and nothing in the app changed.

`tests/packaged_poolnet_rest_windows.py` writes from before the app starts until it has ended, notes when each two-second reading began and ended, and prints one more column: pictures handed over a second. Judged with the Linux rule and its share, unchanged: each of the three POOLNET states at rest must hand over less than half as many as the mall, and a mall that handed over none fails. One rule is new, because no known drawing is counted first here as on Linux: a focus session counting on screen changes its clock every second, so a count of none there fails too.

Nine new unit tests in `tests/test_dxgi_presents.py` and two more in `tests/test_packaged_poolnet_rest_windows.py` run in the `export` job. They cover lines of other processes and providers, Windows' clock against Python's, the two ways Windows may write the table, a table without what is read from it, the two ends of a reading, the exact words given to Windows' programs, a program that refuses, and a table that never names the app, whose first lines are printed for whoever reads the run. Outside the repository, 32 faults planted one at a time each failed those tests.

Windows answered at the first try, on `accb272`. Pictures handed over a second, and percent of one core, the middle of three readings:

| State | Pictures | Processor |
|---|---|---|
| Mall | 62 | 200 |
| World Directory | 62 | 252 |
| Sanctuary | 1 | 7 |
| A session counting | 2 | 12 |
| Writing | 2 | 13 |

Limits. Written without a Windows machine. A picture handed over is not known to have been seen, since Windows may show one twice or skip one. An app that draws through an OpenGL driver of its own, as on many computers with a graphics card, never passes DXGI and would count as none, which fails the run and does not pass it. Starting such writing needs an administrator. One runner, software drawing, six seconds a state. The packaged macOS apps are still not counted.

### What a firing leaves behind

Two gaps around a firing were noted when its journey was written, and left as they were. Both are closed.

- **The permissions change log.** Turning a switch off by hand writes a line with the time; a firing took every switch away and wrote none, so the log's last word on that sub-agent could be "on". Each switch that was on now gets its line in the same save as the firing, in the order of the switches. A switch that was off gets none, and hiring somebody again turns nothing on and adds no line. The log keeps its last 48 lines, as before.
- **The train.** A sub-agent off staff could still board. They now board no train, and the World Directory says so in place of the boarding buttons. They stay in its riders' list, marked as off staff, with their place, their journeys, their carriage desk and a plan they saved, and a train they were on when fired still arrives. Hired again, they may ride.

`tests/hr_smoke.gd` checks both on the source scene: three switches that were on give three lines in order after another crew member's own, the fired sub-agent's boarding is refused and theirs alone, the page shows the sentence and no boarding button, and once hired again the log is the same and they board. The rules of the three packaged journeys that fire somebody (`packaged_staff_expect.py`, `packaged_busy_expect.py` and `packaged_teams_expect.py`) now require the lines, so the packaged apps are held to them with real keys. No key press of those journeys changed.

The upgrade runs hand one profile between this app and a build of an earlier commit, and there the first app of each order does the firing. In an upgrade that is the earlier build, which writes no line, and the first run of this change stopped at that difference on Windows (accb272). The staff rule is now told which of the two fires: the earlier build is held to its silence, this one to its line, and each must keep the log the other left.

Limits. A profile saved by an earlier build keeps its log as it was: lines a firing never wrote are not made up. Godot first ran it on the hosted machines of pull request 208, where it passed.

### A wide folder and a longer document in the packaged apps

Rows 9 and 11 had their wider limits shown on the source scene only. The folder journey uses small files, a folder of two and a document of two parts. `tests/fixtures/packaged-wide.json` is a second one, 227 key presses and 2 savings, for the source scene and for the packaged Linux x64 and ARM64, Windows x64 and Intel Mac apps.

- **First run.** ABYSSAL is given `tides.txt`, 316,954 bytes with one line of 42,019 characters. It is read once and deleted. A word is looked for in the eleven parts that are held: three lines in two of them. The part with two is opened from what was found, saved, and the page goes back to what was found. Then the part that starts inside the long line is saved.
- **After a restart.** DEAD SIGNAL is given `coast`: 26 subfolders where a listing offers 24, 65 files in one of them where a listing names 64, a file of 10 KB where a review opens 8, and one a byte longer than a search opens. A word is found on 14 lines of 3 files out of 91. The lines are shown, then all 12 of the long file, whole. The files are deleted and the same search, asked for again, finds nothing.
- **What is held.** After every step the whole profile must be what `tests/packaged_wide_expect.py` works out from the files: two notes, byte for byte, and nothing else. The search saves nothing, and no line, name or path of what was only searched may be in the profile.

Its 23 unit tests run in the `export` job. They hold the rule's limits to the ones in the app's source, so a limit that moves there fails here. 43 faults planted one at a time are each caught.

Limits. Written without Godot, and run there first on the hosted machines of pull request 221. What a page says and where the focus is are read on the source scene, not from outside a packaged app. The limits of 512 folders, 2,048 names and 4 MiB in all are shown on the source scene only here; the next section takes a packaged app to them. No person has used these pages.

### The longest document and the widest search in the packaged apps

The journey above goes past the limits of a listing. The limits of a document and of one search had been tried at their edges on the source scene only. `tests/fixtures/packaged-full.json` works them in the packaged Linux x64 and ARM64, Windows x64 and Intel Mac apps too, with 219 key presses.

- **First run.** ABYSSAL reads a document of 2 MiB to the byte, the longest it takes, in 64 parts of 32 KiB. The file is deleted. A word is found in its last line, and that part is saved as a note.
- **After a restart.** DEAD SIGNAL searches a folder that is over each limit of one search by one: one folder more than 512, one file name more than 2,048 and one byte more than 4 MiB. The word stands in four of its files, and only the first may be found; the page names what was not read and counts what was left. Then it searches a folder that is all three limits exactly. The word stands in the very last file that is read. That file is opened from the search and counted.
- **What is held.** After every step the whole profile must be what `tests/packaged_full_expect.py` works out. A search saves nothing, and what it says cannot be read from outside a packaged app. The count can: it is saved only if the search at full size came to its last file.

Its 18 unit tests run in the `export` job. They walk both folders a second time by the app's own order and limits. 60 faults planted one at a time are each caught.

Hosted result on `a8edc2b` (pull request 222, first run): the packaged Linux x64 and ARM64, Windows x64 and Intel Mac apps each read 2,097,152 bytes in 64 parts and searched 512 folders and 2,048 files; nothing had to be changed.

Limits. Written without Godot. How long a search at full size takes is not measured: after each of the four large steps the run waits a fixed time before its next key. Both folders are one level deep.

### The other ways of searching, with real keys in the packaged apps

The two journeys above look for one word anywhere in a line. `tests/fixtures/packaged-sought.json` works the rest of the search page in the packaged Linux x64 and ARM64, Windows x64 and Intel Mac apps, with 192 key presses.

- **First run.** Two words go into the two boxes of the page, the end of a line is chosen from its list, and the whole-word button is pressed. The second folder found is listed, its file opened and counted.
- **After a restart.** Another folder is searched by the pattern `b?oy*\*`, typed key by key with Shift held for the two signs that need it, and kept to the start of a line. The first folder found is listed, its file opened and counted.
- **Why the count says how the search went.** A search saves nothing, and what it says cannot be read from outside a packaged app. So every other folder fails the search in one way alone: the word inside a longer one, in the middle of the line or at its start, a line without the star, no character where the `?` is, or two of them, and the pattern as it was typed. Were one part of the search lost, the same button would lead to another file or to none, and the saved label, hash and counts would tell. The unit tests go through thirteen such wrong searches one by one.
- **What is held.** After every step the whole profile must be what `tests/packaged_sought_expect.py` works out. Nothing that was looked for is kept, nor any line of a file.

Its 17 unit tests run in the `export` job. 81 faults planted one at a time are each caught. The Linux, Windows and Mac desks learned to type a question mark, a star and a backslash, by the keys of a US keyboard.

Hosted result on `a8edc2b` (pull request 222, first run): the same four packaged apps found the lines they had to in 11 files; nothing had to be changed.

Limits. Written without Godot. The button that changes a search from whole words to any place and back is pressed on the source scene only. No person has used this page.

### Text contrast on Windows, macOS and a Wayland desktop

The contrast check measured the frames the application draws on one display, X11 on Linux. `tests/contrast_x11_smoke.py` now runs on the desktop it is started on: Windows, macOS or, with `--wayland`, a Wayland session made for the run, with no X server in it. What it opens, what it counts as text and what it asks of each text are unchanged: both passes, a new profile and one with saved work, 4.5 to 1 or 3 to 1 for large text, and no text, screen or pixel left out. The stage stops if the engine reports another display than the one named.

- The hosted jobs that export the previews with the official editor for Windows, for an Intel Mac and for Linux on ARM run it after the export, the last one in the Wayland session. The export job goes on measuring X11.
- Saved work goes to a folder of its own on each system: `APPDATA` on Windows, the home folder on macOS, the XDG folders on Linux.
- The window has to have its default size, 1060 by 680, on the two displays made for the run. A person's screen, or a hosted Windows one, can be smaller; there the check accepts what the system leaves of it down to 960 by 600, and prints it.
- The files the check chooses are written with the same bytes everywhere, because the screens name their sizes.

**What the first hosted run found.** On `517b888` the Wayland session on Linux ARM64 passed. Windows stopped at the first screen: 8,647 pixels of text belonged to nothing the check reads. The fault was the check's. In a window of another shape than the application the engine centres the picture between two bars, and says where a control is with the bar counted in, while the frame read back holds no bars; so every text was looked for a bar's width from where it stood. Each place is now taken in the frame. The X11 run of the `export` job opens the first screen in two such windows too, 1000 by 680 and 1060 by 640, and must find the same texts there, the running clock aside, and a failure now says the size of the window and of the frame.

**What Windows found next.** On `87f826f` the Windows desktop read all 2,289 texts of the first pass, and ten fell short: `Passage Gate`, on the ten screens that show the mall floor, had 4.41 to 1 where 4.5 is needed. This one was the application's. The name stood a step too low on its sign, and in the slightly smaller window of that desktop the feet of its two g touched the sign's own edge. `src/floor.gd` now paints the nine names one step higher, in the middle of their signs. The X11 run measures the mall floor in a window of 1027 by 680, the size that gives the same letters, and in the smallest, 960 by 600, as well.

11 unit tests hold the choice of display, the folders, the window's size and shape, and the files. 51 planted faults, each caught.

**Hosted result on `c750c2a`.** All four passed, each with 2,289 texts on 72 screens and 3,661 on 113 with saved work. X11, Wayland on Linux ARM64 and the Intel Mac had a window of 1060 by 680 and 5.64 to 1 as their lowest. Windows gave the application 1028 by 680, its lowest 5.52 to 1 in the first pass and 4.59 to 1 with saved work, in the source text of DEAD SIGNAL's snapshot page.

Limits. The source scene and the official editor, not the packaged apps. The frame is what the application hands over, so the system's own colour filters, high-contrast settings and the monitor come after it. The Apple Silicon Mac does not run it. The other limits of the X11 section stand: one window size but for the first screen and the mall floor, standard reading size, no pointer-over state, tooltip, selection or focus outline.

### Text contrast in a full screen window with the largest reading size

The contrast check measured one window size at the standard reading size, and the first other window it met, on Windows, showed a real fault. `tests/contrast_x11_smoke.py --large` now runs both passes once more in a window of 1920 by 1080 with the reading size at 150%, the largest the comfort page offers.

- Every page wraps its text anew at that size, so each text stands somewhere else than in the usual window. The rule stays 4.5 to 1. What counts as large text, where 3 to 1 is enough, is decided by the size the text would have in the usual window: a larger window makes no text easier to read for whoever sits before it.
- The reading size is set in memory, as the comfort page would. Nothing is saved for it.
- A text taller than the panel that shows it is never whole on screen. The stage measures it where it fills the panel from top to foot. At the usual size there is no such text.
- A first letter such as J hangs out of its line to the left, by about a tenth of its size. The room the check allows for that grows with the letters now. The first hosted run, on `0ec6423`, stopped on one such letter.
- A screen the stage cannot measure no longer hides the next one: the run goes on and names them all.
- The application sets its clock when it gets the keyboard. On `82ee579` the hosted Intel Mac run saw one screen change once while it was measured, which this fits: a Mac can hand the keyboard over a while after the start. The clock now stands still while a screen is measured.
- The read-only text on ABYSSAL's "file read" page wraps once more after it opens at this size, as the long bundle text does at the usual one. The stage measures it from the settled picture, and the driver allows it there by name.

Found and fixed in the application: on DEAD SIGNAL's "Search whole folder" page the introduction was 1,022 letters long and stood above the scrolled part of the panel. At the 150% reading size it was taller than the window and pushed the two boxes, the list and all four buttons out of it. Three sentences of it stay there now; the full rules stand in the scrolled part, above the boxes. The hosted run on `82ee579` stopped on this page, and it was the only one it named. A unit test keeps every such introduction to 340 letters.
- It runs on Linux ARM64, on an X11 display made for the run, after the Wayland measurement of the same job.

15 unit tests hold the choice of run and the rest. 66 planted faults, each caught.

Limits. Written without Godot: the hosted runs of the pull request that adds this section are its first. One large window with one reading size, on Linux with software rendering. 125%, a window with a higher pixel density and the packaged apps were not measured, and no person has looked at it.

### Typed expenses with real keys in the packaged apps

Row 8's page of typed costs had been worked by a script inside the source scene only. `tests/fixtures/packaged-costs.json` is a journey through it, 251 key presses and 5 savings, for the source scene and for the packaged Linux x64 and ARM64, Windows x64 and Intel Mac apps. The costs are made up.

- **First run.** A cost of 19.90 dollars is typed with a department and a note, then a tenth of a euro with neither. A third is typed as `0,2`: it is refused, nothing is saved and what was typed stays. Typed over as `0.2`, it is kept. The same cost is then typed once more, as if by mistake.
- **After a restart.** The one typed last is opened for removal and kept, opened again and removed. The operations report is opened and saved.
- **What is held.** After every step the whole profile must be what `tests/packaged_costs_expect.py` works out: each cost with its number, its amount written one way and its currency in capitals, and nothing else changed. The two costs that read the same are told apart by their number. The saved report must be its text to the letter: 19.90 USD and 0.30 EUR, never added together, by month, purpose and department, and without the note.

Its 18 unit tests run in the `export` job. They write out each saving a second time by hand, and hold the words, the order of the lists and the limit to the app's source. 51 faults planted one at a time are each caught. The Linux, Windows and Mac desks learned to type a comma, a minus and a full stop.

Godot's first run, on `063c454`, took all 251 presses and ended with the saved costs worked out here. It stopped on one name: the first list of the World Directory is told as "Traveler: You", and the journey expected its shorter label. A run that stops now also prints which expected words were not on a page.

Limits. What a page says and where the focus is are read on the source scene, not from outside a packaged app. The list at its 200, a report kept from an earlier build and a bill of anybody's were not tried. No person has used the page.

### How often the packaged macOS app hands over a picture at rest

Row 12 still named frames counted in the packaged macOS app. `tests/packaged_poolnet_rest_macos.py` read processor time and memory there and said that nothing counted the pictures.

macOS lets a test see what is on the screen only with a person's permission to record it. So the app is counted from inside: `tests/mac_shown.c`, a library of sixty lines, is built on the runner with Apple's compiler and loaded beside the app for this one measurement. It wraps the two calls that can end a picture, `flushBuffer` for OpenGL, which Godot's Compatibility renderer makes, and `nextDrawable` for Metal, in case Godot draws OpenGL through Metal. Each does what it did and adds one to a number in the run's own folder. Of the two ways only the one the app uses is reported. The packaged files are not changed, and every key journey still starts the app as shipped.

The rules are the Windows measurement's own: each POOLNET state at rest must hand over less than half as many pictures a second as the mall, and a count that saw none while a clock ran on screen fails. Before the app starts, `tests/mac_shown_known.m` hands over thirty pictures by OpenGL and seven by Metal, each only where the machine has it, says how many it did, and the count must be exactly that.

Eight unit tests are new and two are changed; they run in the `export` job. The library itself is built there against a made-up Objective-C runtime and must count each picture once, still hand it over, leave a refused drawable out, and do nothing without its file. 27 faults planted one at a time are each caught.

Limits. Written without a Mac: only the hosted packaged jobs show whether the app takes the library and which of the two ways it uses. A picture handed over is not known to have been shown. The app carries two short extra calls a picture while it is measured, so its processor time there is not to the last tenth the shipped app's. No graphics card of its own, no Raspberry Pi and no person are in this.

## Magnitude local inference adapter (preview)

Electron Command Mode has a named Magnitude provider with a fixed local-only OpenAI-compatible endpoint; agent budgets and tool approvals are unchanged. Godot 2D built-in Crew Chat has a separately disabled-by-default permission, exact preview, direct local request and metered receipt. No install, model download, network exposure, remote worker access, Godot 3D inference UI or live model/hardware verification. See [setup and limitations](../MAGNITUDE.md). Synthetic protocol tests cover request path, credentials, local-only scope, usage and permission rejection.

## Living Hypernet: Phase 0 audit and Phase 1 employee office (Electron source)

The [expansion roadmap and first-slice evidence](LIVING_HYPERNET.md) and [18-gate manifest](LIVING_HYPERNET_STATUS.json) add the owner's December 24, 2026 civilization expansion to Multiverse without replacing the shared Node Harness or either Godot edition. Live starting point: 26066b3f7acabbe1453fc4f661025924115ce21b. The first employee office is one explicit versioned desk assignment over existing agent UUIDs in the existing per-world Harness settings; no new schema migration, remote listener or tool permission. It is reached at the Engineering District, from Station tools, and from the existing generated Command Office through Command Mode. The actual selected agent's task budgets/recorded usage and attributed task reports are shown, with unknown total API costs and separately labelled scripted steps.

The new source test drives the real app DOM and Node Harness through employee assignment, queued scripted task, no pre-approval write, exact approval and verified file, automatically archived memory and three zero-token scripted steps. It checks unrelated records excluded, genuine Harness restart, HR dismissal/history/rehire, stale revisions including ABA and vacancy, invalid persisted rows unchanged, unknown fields/IDs refused, world isolation, and physical Command Office entry. No live LLM, paid action or real financial measurement, native package, signing or device verification is claimed. At the first-slice head, close/reopen kept the office, but fresh backup restore intentionally wiped settings during security disarm. The next section addresses that gap through a narrowly tested data-only preservation path, not relaxed disarm. The broad manifest remains 1 complete / 17 partial (5.6% strict full-gate completion); this limited source slice does not close the remaining acceptance gates.

Focused local tests: 2 office + 16 colony-map passed. Full local suite: 473 total, 453 pass, 1 designed skip, 19 fails, all unchanged Discord test socket EPERM (exact baseline: 471 total, 451 pass, 1 skip, same 19 failures). Independent npm run rehearse passed. xvfb-run/Xvfb are absent; the native-window and hosted gates remain pending. No tests weakened or skipped.

## Living Hypernet Phase 1 follow-up: safe backup restore and native acceptance path

The office's earlier backup restoration gap is fixed in source: restore still erases all original settings and disarms pending work, approvals, grants, checks, schedules, plugins, remote provider access and workers. At most one strictly decoded occupied office record is reconstructed on schema 9+, after bounded text/field/version/UUID/timestamp and retained employee checks. It receives a freshly minted revision. Malformed, unknown, orphaned, vacant and non-text values are omitted; all other settings remain deleted. Archived employees restore offline and retain their history without reactivation. A fresh restore still contains no workspace files.

Actual export/restore/reopen tests verified a fully armed source disarms, a real completed approved scripted task and its report persist for active and former employees, firing/rehire gates continue working, twelve invalid/checksummed backup cases safely become vacant, and source records and archive bytes remain unchanged. Office + map + harness backup/upgrade + profile upgrade + world/workflow backup + M9 regression: 78/78 pass; independent rehearsal pass. [Living Hypernet catalog](LIVING_HYPERNET_CATALOG.md) added to preserve full scope. A reviewed native Electron acceptance path tests physical office assignment, exact persisted task/memory/ledger and real app relaunch; Node syntax and source tests passed, but no local display (Xvfb absent), so hosted native acceptance remains pending.

Full suite after integration: 476 total, 456 pass, 1 designed skip, 19 unchanged Discord UNIX-socket EPERM failures (parent: 473 total, 453 pass, 1 skip, same 19 failures). Independent rehearsal passed; no threshold/test gate weakened. The expansion remains 1 complete / 17 partial; native and physical-device evidence is still pending.

### macOS packaged chooser harness guard recovery

PR #227 head `197ad3e` Intel macOS packaged smoke job 159895569243
reported `LIMINAL_NOT_FRONT 1 (-2700)` during the chosen journey's
second run, before the path command could be sent. This is a recorded
foreground guard refusal, not evidence that the underlying app rejected
the file. Apple Silicon packaged upgrade was cancelled without logs.

The chooser harness now reacquires foreground and verifies that a chooser
is still open before dispatch. Only an exact, bounded AppleScript guard
marker identifies commands not sent: the known unsent suffix is sent after
the existing bounded foreground recovery, never the already-sent prefix.
An ambiguous error, held modifier, closed chooser or exhausted interruption
limit still fails. Profile/actual journey assertions and existing timeouts
are unchanged. Source regression reproduces the logged partial dispatch and
tests refusal of unknown/closed-dialog failures; 53 focused Python tests pass.
Actual native macOS CI still required; no rerun or merge claimed.

### System Update Center native gate repair and current-main integration

PR #227 exact head `197ad3e` passed 20 of 22 checks. Intel Mac
packaged-smoke failed in the chosen-file journey: foreground guard
`LIMINAL_NOT_FRONT 1 (-2700)` reported one sent key before the chooser
lost foreground. The harness now resumes only the verified unsent
suffix after bounded foreground recovery with the chooser still open;
unknown/ambiguous errors or a closed chooser remain failures. Existing
journey assertions and timing limits are preserved. Godot Apple Silicon
upgrade was cancelled before any steps/logs; it does not count as passed.

Main `f9b2c635` introduced the arrival/orientation experience, whose
native tests failed because the modal intercepted pointer inputs while
underlying keyboard handling remained active. Integrating main preserves
the cinematic and Update Center. The corrected modal makes the workspace
inert, guards map keys, restores focus, persists reviewed dismissal, and
opens real orientation tools after modal closure. Native acceptance now
exercises the actual keyboard arrival/partial tutorial/skip and persisted
relaunch before the original unchanged map journeys. Native graphics
verification remains pending.

The scoped development parser dependency fix and fail-closed full dependency
audit check are included; ordinary audit reports zero and the original
offline release:check remains separate. No omitted development checks,
advisory exclusions, or automatic publication.

### Godot Comfort scrolling layout and Update Center return focus

PR #227 exact head `95e6efb`, Godot Intel macOS other-system
[job 159947318211](https://github.com/crabmane/liminal-os/actions/runs/51735722394/job/159947318211),
verified archive SHA-256 and all four cross-machine repeated archives.
The source contrast rehearsal then failed its no-rewrap assertion
(`contrast_x11_smoke.py:522`): only the initial standard-size Comfort and
display page was flagged `rewrapped: true` (47 measured texts). The stage
reports this when the supposedly settled frame changes after the first
text-colour-only theme cycle; it is not a recorded contrast-ratio failure.
The exact Mac pixel mismatch cannot be reproduced in this Linux headless
environment.

The real source layout did demonstrate the underlying instability: the
AUTO vertical scrollbar changed a 360px feature column to 347px when it
appeared, and the long Motion description at 150% changed from 277px to
312px high in the resulting narrower layout. Comfort and its Update
Center now reserve the vertical scrollbar gutter before creating any
wrapped controls, so appearing/disappearing scrollbars cannot change
their width. Other pages retain AUTO, and Back to comfort settings
restores focus to the Update Center entry. No font, colour, contrast
threshold, screenshot or native gate is changed.

The existing export-workflow `update_center_smoke.gd` now exercises actual
headless Control geometry at 100% and 150%, standard/compact logical
window shapes and a deliberately tall window with a hidden scrollbar.
It checks stable geometry across scrollbar visibility and the same
text-only theme toggle, focus/scroll reachability, offline entry,
return and restored scrolling mode; saved profile bytes and the fixture
request counter are unchanged. The separate geometry rehearsal failed
32 assertions against the exact old source and passes 138 after the
fix; integrated Update Center 224 assertions pass, including the original
84. Existing headless pointer desktop rehearsal passed all 53 real
scene pointer clicks; contrast arithmetic/display helper unit tests
21/21 and Motion source smoke pass. Actual graphical/native macOS
validation and exact-head hosted checks remain required. No release or
merge is claimed.

Main advanced to `3341c8b` (owner-side merge #224) during the prior
hosted run. The pending updater repair was synchronized without discarding
its explicit once-only Escape/Command+Q recovery or the existing
unsent-suffix focus guard. The merged test initially failed because its
unknown-window fixture reported no chooser *before* the initial key,
where the guard now correctly refuses to send. The fixture now models
loss of the window report after the first press, preserving its no-replay
assertion, and a separate before-press test verifies no key is sent when
window state is unknown. All 46 macOS journey helper tests, 224 actual
headless Godot Update/Comfort assertions and 15 focused Electron tests
passed locally. Native macOS behavior still requires fresh exact-head
hosted checks; no release readiness claimed.

### Intel macOS pasted-source journey: diagnostic follow-up

The exact prior #227 head `95e6efb` finished at 18 of 22 checks:
Intel Mac packaged-smoke [job 159947318294](https://github.com/crabmane/liminal-os/actions/runs/51735722394/job/159947318294)
reported `pasted, run 1, step 14, save the source: Nothing was saved.`
The actual job screenshot shows ABYSSAL Import source, title `harbor`,
and an empty body placeholder. Earlier native journeys passed, including
file choice and crew; the later independent clipboard and POOLNET rest
checks passed. The native failure is not proof of a database save defect,
and its actual cause is unconfirmed. Two Apple Silicon jobs were cancelled
without a passing result; Intel contrast rewrap remains the other failure.

The macOS journey now reads the exact synthetic TextEdit clipboard text
immediately before and after the single native Command+V. It fails closed
if the expected fixture is absent, without logging its contents, writing
the clipboard, replaying a sent key, or bypassing the real save assertion.
A source rehearsal uses actual keyboard events to confirm title→Tab
focuses the editable empty source field and Preview refuses empty input
without saving. This supplements (does not replace) the original source
fixture and native clipboard journey. The new harness diagnostics passed
47 local Python helper tests; the Godot source paste rehearsal passes the
empty-body refusal and original 103 presses/two actual saves/seven lines.
This is diagnostic evidence, not a claim that macOS paste is fixed.
Fresh exact-head hosted testing is required for all prior gates; the
separately reproduced Comfort gutter defect has a validated source fix.

### Intel macOS packaged native result on f181585 and two observation repairs

Exact PR #227 head f181585e4d9cfdb8f43b50f36fa068165401f907,
tree19cb56372778e38f27fcc4e6178fd906b0398d0b, 19/22 checks passed;
two Apple Silicon jobs canceled before setup, not product failures.
Actual Intel Godot packaged-smoke job160844492979 in run52017384519
([native log](https://github.com/crabmane/liminal-os/actions/runs/52017384519/job/160844492979))
failed the real keyboard journeys step, 2026-12-27 00:05 UTC.
Brought repair actually passed (324 keys, five saves, four chosen, one
cancel); all other reported journeys except Chosen and Work passed,
including keys, folder/large-file, Ride, Poolnet rest and pasted input.
Two actual failures:
- Chosen run1 step8, choose long.txt: Go To Folder path acceptance no
  positive sheet transition; named diagnostic selected-row-or-folder-
  not-unique after stable footer and positive active Open. Failed
  screenshot visible File chooser blue selected long.txt and enabled
  Open. Exact log image SHA-256
  1bb9d447e5b65cc05d3ae6dbd4840a3922e840f6a4bdd0f1bc636852932f0c49.
- Work run1 step1, open World Directory: could not verify Directory
  after F6; no navigation/action repeated. Failed screenshot visibly
  Multiverse World Directory, Keyboard focus: Traveler. Image SHA-256
  b9f92c513fc69317f10f349f46986d7fbc2ba3c93a9d8dc22b7d860901b7758b.
  Exact full-resolution original Vision observations were not retained;
  the reduced JPEG is evidence of visible state, not forensic proof of
  the underlying OCR failure.

Chosen repair exact ee2c1f44f914c153c3e593c5f7cf1fcf8f9fcdf1,
tree1ff27264aa8e02abb8b00347d006a89f2b8c11bf, preserved
2f726285cad9b0c6bf63930af60b5720a59e9557. Independently actual reduced
image sRGB mask found one qualifying band x368–456,y169–179 on 800×450,
occupancy .951136, consistent with visible blue selection. New same-frame
bounded actual blue component and localized exact OCR only after
existing stable footer, active Open, modal/path/PID/fixture evidence
checks; contradictory broad rows/titles, ambiguous or duplicated bands,
unknown OCR and stale/outside evidence refuse. No guessed text or color-
only inference, no new action replay and no reduced existing threshold.
Author103/103 mock, independent128/128 targeted plus ten independent
negative cases; actual author source chosen169/2 saves.

Work repair exact eed2a30fd73d8e7e9ce0eaebf3a9a9abe960567f,
treecbb893ac78ce6c42a12359480f2cf8e5862b261e, preserved
41b07c29be3872142d19a933c6ccde5c8759fe67. Original full View Vision plus
independent bounded enlarged right pane of the same captured frame in
original coordinate space. Requires a complete exact named title and
focus witness from one pass; never stitches partial positives. Contradictory
Nexus/modal/title/focus, duplicate, out-of-pane, wrong case/dusk or
coordinate drift refuse. Legacy single F6 recovery still requires
complete original full-frame Nexus evidence; no new F6/typing/Return
or save replay. Independent offline actual reduced JPEG probe recovered
localized exact Directory title (confidence .956, x .6608 y .7356)
but not exact focus; complete proof correctly refused. Masked title
and unrelated Chosen image refused. This is offline diagnostic evidence
only, not Apple Vision positive proof. Author78/78 mocked, independent
129/129 broader mocked plus eight out-of-crop negatives, actual source
work209 presses/8 saves/day3 + lost-F6 and compact focus.

Integrated exact local source3b2832fd609f51bfd9c004b1afd95c56fc1826a1,
treea2e6084086d502a6369d4cdb9964a232076235cf, independent131/131
broader mocked platform driver, exact function/test AST union of shared
files, disjoint changes, all other supplying blobs byte-identical.
Root121/121 related Mac Python tests and actual chosen169/2, work209/8
and day3 (lost-F6 repro and compact focus), brought307/5, keys restart
source runs pass using external host fontconfig cache; no profile
assertion removed. Native Swift/Vision compilation and actual live
Mac transition are unverified in Linux source environment. Preserve all
native gate thresholds, exact head check, and no merge or publication
until fresh full validation. No retry of old failed or canceled jobs
after a corrected head.

### Synchronization with Raspberry Pi desktop changes (2026-12-27)

The reviewed two-observation repair (416e3f2cf6a16fe84661379f4cee2ad031dd6eb2,
tree 2cfc3094e5891f5ff633c7782a5b047fbbfe1283) was integrated with main
7174735fe633f41fcda837c6689c7e49942237ad, including merged PRs #239 and
#240, at local merge 7f12d3b3cdd4ba05115b87bf9f393e50353af285 (tree
2d5beebe5c67583de8cb93cbeb9d53da7f620557). The sole conflict,
scripts/accept-ui.js, preserves the complete Update Center acceptance
block and the Linux packaged Pi close/relaunch lifecycle; only the
redundant unconditional app close was removed. All Godot blobs match
the independently reviewed repair. Syntax and diff checks passed.

On that exact integrated source, 166/166 focused Python Mac driver,
fixture, and packaging helper tests passed. Headless Godot source
journeys passed: Chosen 169 presses/two saves/four chosen/one cancel/two
refusals; Work 209 presses/eight saves/day three, including lost-F6 and
compact-focus probes; Brought 307 presses/five saves/two writes/one
traveler taken in/one room/two refusals/four chosen/one cancel; Keys
first/restart persisted preferences. Linux source verification also passed
41/41 focused Node Pi/display/update/packaging/release tests, 8/8 Python
Pi launcher tests, and the CORE rehearsal. Full Node suite: 645 tests,
625 passed, one skipped, 19 failed, all 19 with the known sandbox
Discord Unix-domain socket listen EPERM (not a green full suite).
No native macOS Swift/Vision compilation, graphical/native package
acceptance, or physical Pi operation was verified in this Linux
environment. The merged candidate still requires a fresh all-platform
exact-head hosted matrix; no prior native gate is waived.

## Infinite City M0/M1 source and first packaged Linux checkpoint (2026-12-25)

The staged unified source commit
`0377bc574b48f89237728061f682bc8a7e8cf0c6` (tree
`d93ef08b7f821721a8e5703e7de7acb6cf2a50bf`) adds the first physically
connected Central District plaza to the Godot 3D mall. Four real existing
tool kiosks, the conventional directory, bounded local cosmetic seed and
versioned fixed registry work in the source rehearsal. The 11 additional
districts are deliberately planned rather than simulated. The independent
audit reproduced real doorway/kiosk/seed and additional lateral boundary
checks; legacy Crew, Atrium and all 30 updater assertions passed. Combined
58 focused Node tests passed; full source 620 total, 600 passed, one
designed skip and 19 unchanged local Discord AF_UNIX bind EPERM failures;
offline rehearsal and seven 3D packaging fixtures passed.

Two fresh Linux x64 3D candidate exports of that exact source tree used
the verified Godot 4.8-stable editor and SHA-512-pinned templates. The
actual 30,470,194-byte ZIP repeated SHA-256
`0425e1a451c9ae01486481f4e5f23c20a34b5e622f9e33736a9a5c346d82518f`.
The separate native Linux verifier checked the actual digest, archive and
two headless starts; a fresh third packaged startup with the explicit
rehearsal flag showed `city_registry true true`, with no notebook or
city seed file created. An independent earlier checkout produced the
same archive digest. This proves the registry loads in that Linux
package, not native graphical city traversal, other-platform launches,
physical devices, or measured FPS. The original Blender asset kit is
source-ready but not loaded in the current primitive plaza. City
acceptance manifest remains conservative (no fully complete strict gate).

### Infinite City: real minimap and original kit integration

Central City includes a coordinate/facing map, four collision-checked
registered approaches and conventional keyboard routes. Independent
headless tests cover actual obstruction refusal and corrupt registry
handling. The four original GLBs are loaded through a fixed hash and
length allowlist; real street/office/hotel meshes decorate the existing
plaza without changing colliders or authority. Actual engine mesh facts,
navigation, original city persistence, and nine Python packaging tests
pass. Two clean integrated Linux resource packs repeat SHA-256
`9a3af5d17ab764394c0c723dac3d08a7d0750fad9a62e6bcd939db8a4d5e7a1f`;
mounted navigation passes from an unrelated directory. Native graphical,
executable package and performance evidence remain open. No simulated
productivity, new services, user-imported assets or model requests.

### Cross-edition Crew census and spatial Enterprise desks

The Electron Engineering District leads to the real Evidence board and
Website Studio, retaining conventional desktop and Atrium access. Actual
map-to-desk tests read stored check evidence, export an explicitly
approved HTML file, preserve the draft across passive redraws and close
it on world switch. The 3D Crew Gallery offers an explicitly selected,
separately confirmed Electron civilization/1 aggregate report, labeled
unsigned historical counts. Both Godot editions share a strict data-only
validator. Independent tests rejected malformed JSON, altered encoding,
linked and invalid paths; maximum populated roster fits 960x600 with
keyboard focus intact. Existing Crew and City routes and persistence pass.
Source integrated suite: four actual cross-edition/map/registry tests
and offline rehearsal passed. Previous Enterprise source full suite
630 total, 610 passed, intended skip 1, unchanged Discord AF_UNIX EPERM
19 in this sandbox.

Exact candidate `77a1c346de1918b4ad4c374ff2d23dc5a58dfedc` produced
two independent 464892-byte Linux-preview resource packs, both SHA-256
`cdc2830ee961679db341ced13d0c307a862358d0120fb93a5e519c3e0a65018e`.
From an unrelated temporary directory, mounting the actual pack and
reviewing an actual Electron CLI-exported disposable census passed the
City census rehearsal. The raw report and source Harness database stayed
byte-identical. This is mounted resource-pack and headless source
evidence, not executable archive installation, graphical acceptance,
live identity synchronization or release readiness.

### Enterprise Phase 9 / 10 source integration gates

Actual HQ passive-update draft retention and world-change closure corrected;
CRM keyboard focus and bounded data controls improved. Independent direct
UI review and real 100-record DOM tests pass. Native compact-window/reduced
motion acceptance is staged, not verified. Actual selected-world recovery
refuses stale source/cross-kind approvals and export tickets even with
identical historical IDs; queued work remains disarmed. Actual prior-source
SQLite upgrades and earlier Enterprise recovery preserve selected records
and keep original data unchanged. Combined 77/77 source checks, complete
Node suite 631/611 pass/1 skip/19 existing host AF_UNIX EPERM failures.
See the linked [Enterprise checkpoint](ENTERPRISE_DISTRICT.md).

### City M5 scoped crew observations and M2 overview camera

Central Crew kiosk displays only a valid manually requested identity-scoped
Electron observer snapshot, no identity or title on the physical sign, with
neutral reset on close, failure or expiration after sixty seconds. Strict
report grammar and genuine CLI observer/route tests pass, including wrong
identity, refusal, expiry, revocation and compact controls. No automated
network read, live presence or fabricated productive behavior. A real
keyboard-accessible overhead Camera3D frames the fixed Central plaza and
all kiosks at landscape and portrait viewport sizes; first-person movement
and spatial F are paused in the overview, Escape restores safely, and
opening other panels/travelling restores first-person. Independent review
and existing route/persistence/portraits pass. Integrated source overview,
crew observer, actual census/registry/map-to-desk tests passed (4/4 Node
focused plus both Godot rehearsals). Two clean integrated resource packs
repeat SHA-256 `70be78e49555f13623e39199dfc97ef757f5cb01b5be14014d22ec98c0ca5680`
and mounted overview rehearsal passes. Native graphical, full living city,
additional camera modes and final package validation remain open.

### Enterprise launch and corrected dependency gate

Actual synthetic offline launch through scoped owner approval, four exact
scripted task writes, campaign and website review, actual local five-file
check and recorded usage, final approval and reopen passed. Independent
22/22 source tests. Fresh npm audit on the prior candidate identified a high
dev parser chain; a scoped compatible-tested override removes the finding
without exclusions. Clean install, current full audit zero, 29 license
checks, independent 47/47 UI/launch and integrated 632/612/1/19 host Discord
EPERM. Actual exact remote candidate `697db26` produced three identical
218-file Linux Electron archives (126203796 bytes, SHA-256
`c8eeba6eb7fe09faf7aae1b33a5ac0dcc194ae0bae34c7ed6ea5fa3fe9a16203`);
actual extracted Run-As-Node 72/72. Native GUI and live providers, other
platforms and later exact release commit remain separate verification.

### City M7 bounded deterministic courtyard

North of the Central plaza is a continuous physical corridor and enclosed
exploration-only courtyard. Four solid generated structures keep stable
IDs and footprints, varying bounded height/tint by the existing seed.
Original registered functional kiosks and layout v1/v2 parsing remain
unchanged. Accessible directory travel uses the existing collision refusal
and a fixed arrival; actual walking, outer wall, return, seed variation and
restart plus old route regressions pass. Central camera and map remain
clearly bounded to their original plaza. Two exact Linux preview resource
packs repeated SHA-256
`36ba68e939aaafe652d3dbc9dcd445334f0b6effd0a38b3a93f4005fe27506b6`;
mounted real navigation passed. No operational building or activity
inference added; native graphics and unbounded streaming remain open.

### City M8 fixed transfer and M9 local-time atmosphere

Two real physical stop signs lead to the existing accessible city map; F
opens the choice without moving, and an explicit destination uses the
existing collision refusal. Both directions and blocked targets, old
registered kiosks and original walking routes pass. These are fixed transfers,
not simulated train rides. No terrainless subway stairs, new authority or
profile/network change. Local-time outdoor lighting is off by default and
uses a camera-specific environment copy, an actual local clock and bounded
palette. Indoors, disabled state and external camera transitions restore
prior resources; no location lookup, weather, sound or operational activity
inference. Independent actual source atmosphere, overview, transit and
registry tests passed; full prior M8 source632/612 pass/1 skip/19 unchanged
host AF_UNIX EPERM. Two clean integrated resource packs repeat SHA-256
`93f50f7c4c4c10792a8d51b19223edeaefd09974988c411ae458023d5dca4afb`
and mounted actual atmosphere/navigation pass. Native visuals and further
transport/atmosphere features remain open.

### City M10 cross-edition 2D directory

Godot 2D World Directory now opens a real keyboard-accessible City directory
using a byte-pinned copy of the same canonical fixed spatial registry.
Existing local Archive/Crew/Update tools open explicitly; 3D-only physical
features/CORE and planned districts are clearly distinguished. There is no
new network, authority or shared writable profile. Actual 960x600 controls,
existing F6 routes, canonical packaging and tampered registry refusal pass
independently, old Mall hub and Update Center regressions pass. Actual
Linux-preview 2D resource pack SHA-256
`d30758d38a5c7c71713ee716d41d07a58452049a4507ce1e8b39cfdc5445c901`
mounted from unrelated directory passed actual City UI rehearsal. This
source/pack-resource compatibility evidence does not prove native GUI,
shared persistence or complete cross-platform parity.

### City M12 staged native distribution evidence

Independent source release readiness audit keeps all 11 strict acceptance
criteria partial. Exact staged `db301f` produced seven actual Godot 2D/3D
platform archives, each repeated byte-for-byte using SHA-512-pinned official
Godot 4.8 editor/templates. All package integrity/architecture/license checks
passed. Actual Linux x64 2D executable passed disposable startup/restart,
recovery and transit settlement; 3D executable launched twice and explicitly
reported its real canonical registry, with no unintended profile writes.
Other architecture artifacts are export evidence only. See
[City release readiness](../city/RELEASE_READINESS.md),
[2D package evidence](../city/M12_GODOT2D_PACKAGE_EVIDENCE.md) and
[3D distribution](../../editions/godot-3d/DISTRIBUTION.md). Native GUI,
Windows/macOS/ARM execution, device trust/signing, final exact-head CI and
complete City features remain open. No stable release published.

### Enterprise Phase 5 explicitly scoped local MCP census

The existing stdio receipt service now supports a separately configured
counts-only organization census mode. An absolute base profile and saved
selected organization ID must match at launch. Only the existing original
world's civilization report can be read; child/other organization or arbitrary
tool arguments are denied. Real subprocess tests show selection and returned
counts, catalogue reselection and database replacement revocation, refusal
without a runtime or data fallback, unchanged stored queued tasks and
existing receipt mode. No external client or AI provider is started. Source
5/5 new, 21/21 focused regressions; full 640/620 pass/1 skip/19 unchanged
host AF_UNIX EPERM. [Scope and invocation](ENTERPRISE_DISTRICT.md#phase-5-follow-up-opt-in-local-mcp-organization-census).
Enterprise strict acceptance remains partial.

### City Memory District local notebook annex

Canonical registry v2 adds a single fixed physical `memory.notebook`
service at X34 / Z118, retaining the four Central registrations, their
keyboard indices, twelve district IDs and existing local layout save
format. Both bundled copies are byte-identical, SHA-256
`cf3500c7844c4c7cd1382cedd50d6376ad06bb6136ef6a28881f0a59f601f593`.
A roofed brutalist reading annex opens east of the courtyard only after
registry validation; the shape-valid altered-coordinate fixture leaves
the old east wall solid. Real F opens the existing isolated 3D traveler
notebook; explicit Save, in-session draft continuity with Central, and
actual restarted read pass. Directory/map shortcuts refuse obstruction,
preserve existing focus/returns and fit 960×600 and 600×960 in source
rehearsals. Compact map and layout sizing were corrected without changing
old test thresholds. Godot 2D labels the annex 3D-only and retains its
separate Archive. The earlier Central route/persistence, navigation,
legacy layout migration and refusal rehearsals passed. No new AI-memory,
database, provider/network or execution authority. This is a source
building slice, not a complete Memory District or final native release.
Exact runtime source gate also passed the three-process Memory rehearsal,
original navigation, overhead camera, atmosphere, 2D directory/refusal,
and nine distribution tests. Full Node suite 640 total / 620 pass /
1 intended skip / 19 unchanged sandbox AF_UNIX Discord listen EPERM;
offline rehearsal exit 0. The updated eight headless lifecycle cycles
retained 896 scene nodes, 3742 loaded objects, 1621 after release and
three cached models; cumulative maximum child RSS 114372 KiB, first and
reopen wall times 4.179/3.977 s including scheduled waits. The raw
tampered bundle likewise refused registration. These are source/headless
measurements, not native frames per second, GPU or device measurements.
Two fresh Linux-preview resource packs from runtime source `8a65cfb`
repeated byte-identically: 478100 bytes, SHA-256
`d276aa205cd2db73686ee5354fc43734a2ebd27617d3c76469642c70a3df514e`.
The actual mounted pack from an unrelated disposable profile passed
the Memory annex walkthrough/collision, notebook write, compact controls,
draft continuity and route return rehearsal. Registry resource is included;
the source rehearsal script is not shipped. No native executable launch,
window rendering or device trust is proven by these packs.

### Enterprise recurring workflow review and isolated operation

The exact original source exposed a real automatic-start gap: direct
creation with a schedule and no enabled flag returned `enabled=true`
with a due time. A new failing regression captured it. The existing
Harness now saves automatic routines off, disarms changed timing,
trigger, project or executable graph, and requires a separate explicit
arm bound to the current exact policy and profile fingerprint. Automatic
policy revisions also prevent same-millisecond A→B→A or arm→disarm
replay. CLI `workflow on` remains a deliberate local command; raw API
and renderer arming compare reviewed fingerprints. Revocation does not
require an active employee graph. Due-clock and run-row claims re-read
under the existing SQLite writer transaction; failed start database
writes roll back before skipping only an unchanged occurrence. No
external rollback or expanded runtime permissions are inferred.

HQ routes to the existing Automation Plant. Real source tests exercise
the displayed schedule-off state and separate arm, two-controller
disarm/claim interleave, unchanged policy save, stale/foreign review
refusal, old-profile disarm, and a scripted (not AI) Alpha/Beta
organization run: denial, a closed-profile missed interval, single
catch-up at reopen, per-tool file approval, persisted result and
revoke. No external provider, spending or new scheduler. Existing
native acceptance provides the reviewed token for its explicit local
fixture arm; the native journey itself is not newly run. Strict
recurring-workflows and overall Enterprise acceptance remain partial.
Runtime source `ed9fc6a`: full Node suite 645 total / 625 passed /
one intended skip / 19 unchanged sandbox Discord AF_UNIX listen EPERM
failures; offline rehearsal exit 0. Independent fresh archive reviewer
passed 40/40 focused source tests. A final recovery assertion passes
6/6 recovery tests and proves identical reviewed workflow row bytes/ID
from another profile produce a different scope fingerprint and cannot
arm the restored disabled workflow. No public release or native gate
is claimed.

### 2026-12-26 · staged Aesthetic Engine and local resource slices
Godot 3D Technology Annex one-shot local OS readings: reviewed exact source tree 745f604e; actual Godot 4.8 read, reopen, historical/live CORE and four city navigation journeys passed again. No GPU, hardware device or native package claim. Electron Comfort and display now has two reversible built-in aesthetic palettes alongside the Classic default; actual seven focused display/Station tests passed. Native appearance, per-district overrides, pack import, scene/audio transformation and radio playback remain open. See docs/AESTHETIC_ENGINE.md and docs/city/LOCAL_DEVICE_RESOURCES.md.

### Stable/Finder and civilization integration preflight

This isolated two-parent source candidate combines stable `f12ae11` (PR 227 recovery + current Station Finder main) and staged civilization `3913020`. Twelve conflict locations were reconciled without replacing either application's functionality:

- Electron retains the generation/scope/epoch-gated refresh, mounted private-panel cleanup and one-use native operations from the civilization branch, with the stable arrival controller, explicit dismissal, modal key isolation, Finder world-change history clearing and guarded orientation resume/start added.
- Comfort retains canonical cinematic persistence and fail-closed display sequencing. The root IPC allowlist includes both cinematic preferences and organization selection operations; no general privilege is added. Territory usage aggregates all persisted task rows and retains historical ledger and per-model usage; scoped workforce, conference, spreadsheet, time and calendar routes remain intact.
- Godot preserves source panel teardown, radio, calculator, history and city directory with the stable reserve-scrollbar layout and return-to-Comfort focus. All four presets combine fixed radio inclusion and both branches' test exclusions. Electron dependencies preserve the pinned parser override and WebSocket dependency, with the strict full dependency audit.
- Both independent automation regression cases, native journey checks, and style rules remain. Historical evidence above remains evidence for its original commit only.

Local source preflight is not hosted acceptance, native graphics, hands-on platform installation, or a stable release. Exact hosted checks and the owner's merge policy remain required; do not infer completion from this integration.

### Electron Dream Radio sync preflight

The follow-on staged source `def7b9c0` adds the actual Mall and desktop radio routes and its reviewed generated recording. The sole integration conflict was the mounted panel context: retain both the stable guarded orientation resume and the source's application-owned lazy player and complete panel registry. A world switch invalidates and closes the old radio panel, preventing its stale controls from operating; the same optional player remains session-local and can be deliberately controlled from the new world's Mall/desktop. No automatic playback, cross-edition synchronization, IPC write, file or network capability was introduced. The retained Content-Security-Policy permits data media only (no external media URLs); the player supplies only the fixed vetted recording. Exact original recording validation and focused Station/route/epoch tests passed. Native audible output and stable release remain unverified.

### Portable appearance and editor-only export synchronization

The follow-on staged source `a36a111` adds canonical text-only appearance preview/import and exclusion of the reviewed editor hook from runtime resources. This integration preserves the strict one-input display mutation and read-only preview at the device-level allowlist alongside the existing cinematic and organization operations. Settings generation, mounted consent, literal preview and canonical reconciliation remain unchanged. The four Godot presets retain the exact existing radio/civilization/contrast fixtures and the one explicit editor-addon directory exclusion; their strict unit assertion checks that exact union. The actual resource archive gate still requires the empty extension seal and fails if any editor-only source is packaged. Repeated package and native launch gates remain required. Prior private 3D preview evidence is not a stable release.

### 2026-12-26 · scoped retained links, capacity and destination guidance

See [Next Frontier source evidence](../frontier/ROADMAP.md#scoped-task-links-worker-capacity-and-city-destination-guide-26-december-1327-utc).
The integrated source has real selected-task retrospective links, an advisory
worker capacity view, physical scope ambiguity refusal for approval/triage/
capacity, and accessible Godot 3D registered destination guidance.
Combined exact source 10b8313: 1,453 tests, 1,407 passed, 27 opt-in skips,
19 unchanged restricted-host Discord AF_UNIX listener errors; CORE0,
independent 46/46 focused, manifest2/2 and Godot distribution19/19.
38/400 narrow Next Frontier criteria, 0/100 full; all City broad gates
remain partial. The [3D distribution notes](../../editions/godot-3d/DISTRIBUTION.md)
record an actual cross-filesystem PCK ordering mismatch despite identical
payloads and working mounted tests, so independent archive reproducibility
remains open. No native graphical installation or stable release claim.

### 2026-12-26 · retained profiles, workflow review, standalone pack experiment

See [Next Frontier evidence](../frontier/ROADMAP.md#retained-workspace-profile-restore-and-workflow-version-comparison-26-december).
Layout Studio now previews/restores retained local layouts with undo and exact
scope/deadline checks including actual rollback. Automation Plant compares
retained run stations with the current saved workflow, no replay or task
mutation. Exact combined 04f272e: 1,464 total, 1,418 pass, 27 opt-in skips,
19 unchanged restricted-host Discord listener failures; 38/38 root and 55/55
independent focused, CORE0, package tests19/19. 39/400 narrow Next Frontier
criteria, zero full broad criteria. A [non-shipping experiment](../../experiments/godot3d-pck-order/README.md)
uses the pinned official Godot writer and strict exact-member verification to
reproduce known standalone PCK bytes across two filesystems, with external
mounted tests; no distributable, embedded binary, signature, runtime or CI
change. Full native archive reproduction, signing and public stable release
remain unverified.

### 2026-12-26 · configurable Finder and Linux resource-archive experiment

See [Next Frontier evidence](../frontier/ROADMAP.md#configurable-station-finder-shortcut-and-linux-sidecar-prototype-26-december).
Station Finder now supports a bounded persistent alternate shortcut or
keyboard-off while the actual Find control remains accessible. Exact
combined 798c899: 1,467 total, 1,421 passed, 27 opt-in skips, 19 unchanged
restricted-host Discord listener failures; root21/21, author and independent
source regressions, CORE0, Godot distribution19/19. 40/400 narrow Next Frontier
criteria, zero fully verified broad features. A Linux-only non-shipping
[official sidecar experiment](../../experiments/godot3d-pck-order/LINUX_SIDECAR.md)
reproduces two native-headless archives; actual valid replacement sibling
acceptance is an explicit integrity blocker. No production package, native
GUI, cross-machine archive, stable release, or newer-main sync claim.

### 2026-12-26 · local MCP discovery and City all-sites map (future integration)

The [next combined source evidence](../frontier/ROADMAP.md#bundled-mcp-connector-discovery-and-city-all-sites-schematic-26-december)
records actual bundled MCP declaration discovery (no connection or tool
invocation) and an optional accessible schematic of the existing fixed
City approaches. Exact combined b520346: 1,486 total / 1,440 pass /
27 opt-in skips / 19 unchanged restricted-host Discord failures; root
33/33, CORE0, distribution19/19. Independent source and mounted
resource pack checks are recorded separately, not native platform or
cross-procedure reproducibility claims. 41/400 narrow Next Frontier
criteria (10.25%), zero fully verified broad features. This is a future
integration candidate based on the not-yet-accepted newer-main sync;
no stable release or merge verified.

### 2026-12-26 · evidence-linked Academy practice and privacy test

See [Next Frontier evidence](../frontier/ROADMAP.md#evidence-linked-academy-practice-and-deterministic-privacy-regression-26-december).
HR now offers one documented QA follow-up practice from verified retained
checked-task/owner-acceptance evidence, without granting skills, scores,
permissions, dispatch or live inference. A separate test-only correction
reproduced the Broadcast privacy assertion's legitimate timestamp collision
and enforces the exact public response while retaining actual leak refusal.
Exact combined6a0883b: 1,490 total /1,444 pass /27 opt-in skips /19 unchanged
restricted-host Discord listener failures; root13/13, CORE0, distribution19/19.
42/400 narrow source criteria; zero broad feature gates fully verified.
Future integration only; no current native-platform, merge or release claim.

### 2026-12-26 · retained source provenance coverage (future integration)

The [Research Institute source coverage assessment](../frontier/RETAINED_SOURCE_PROVENANCE.md)
is a real metadata-only alternative to the private offline collection, with
exact selected retained fingerprint, current origin/revision and recorded
reference/link coverage. No source truth, external author or credibility
claim. Scope is unique physical Harness and one-use reviewed page; no model,
network or write. Both rendered assessment and collection disappear
synchronously on Stop/Resume and accepted pause transitions, not after
an acknowledgement. Corrected source 57d8110 (tree 2d6e95d): related
17/17 and independent28/28; full1,494 total /1,448 pass /27 opt-in
skips /19 unchanged restricted-host Discord socket failures; CORE0.
43/400 narrow Next Frontier criteria (10.75%), zero broad gates.
Future candidate only; no native platform, release or merge claim.

### 2026-12-26 · combined planning/provenance and optional outdoor atmosphere

[Combined evidence](../frontier/ROADMAP.md#combined-daily-agenda-and-retained-source-provenance-26-december):
real retained civil-day agenda and provenance coverage (no availability,
external author verification or factual credibility claim), with strict
physical scope and immediate stale-view cleanup. Exact Node source
4441fa4: 1,498 total /1,452 passed /27 skips /19 unchanged restricted-host
Discord socket errors, root20/20 focused, independent combined46/46,
CORE0. City-only fe5af97 adds optional default-off camera-local mist with
source/mounted Environment and profile safeguards; root atmosphere2/2,
distribution19/19, manifest2/2. 44/400 narrow criteria (11%), zero full
feature gates. Future candidate only; no native graphical/stable release.

### 2026-12-26 · selected retained research links (future integration)

[Research Institute retained links](../frontier/RETAINED_RESEARCH_LINKS.md)
maps two to six selected current retained revisions into a bounded
node/edge list from matching recorded metadata only; no raw metadata,
verified identity/source truth, inferred contradiction, network/model
or mutation. Exact source 9f91a26 (tree 1a4f5e2), related 14/14,
full 1,503 total / 1,457 pass / 27 opt-in skips / 19 existing
restricted-host Discord socket failures, CORE0. Scope and stale view
checks including held/failing Stop/Resume validated. NF-040-1 only,
45/400 narrow (11.25%), zero broad criteria complete; future source
candidate, not native-platform or release evidence.

### Next Frontier retained specialization and research links

Reviewed source integration f58b92d46d7b779206f4fefb956e83325faa8b02
(tree 3a80a1887d4a8b8da1586c6a5d8213b9458e8984), not merged to main.
Selected HR saved class history and selected retained research record
metadata-equality map use current physical scope, exact saved records
and fail-closed mounted lifecycles. Independent 55/55 combined, root
13/13, full 1,507 / 1,461 pass / 27 skip / 19 unchanged sandbox-only
Discord AF_UNIX EPERM, CORE0. Manifest 46/400 narrow, 11.5%, 0/100 full.
See [roadmap](../frontier/ROADMAP.md); no native or stable-release claim.

### 2026-12-26 · Workday review quick action (future integration)

[Workday review](../frontier/WORKDAY_REVIEW.md) provides one explicit
read of bounded existing task status and approval records and selected
local day saved appointment count, with fixed direct desk routes and
no execution, summed workload or availability claim. Exact source
75c9071 (tree a805991), related21/21 and final modal4/4, full1,511
total /1,465 pass /27 opt-in skips /19 unchanged restricted-host
Discord socket errors; CORE0. Actual scoped native handler and mounted
route/modal/stale/pause evidence only. NF-085-1: 47/400 narrow
(11.75%), zero broad criteria fully verified. Future candidate only,
no arbitrary macro, native platform or release claim.

### Next Frontier Workday quick review and direct delegation evidence

Source integration 0ab3318d2dfb9f47c50fa8f2f0f355c5b9eea1f9
(tree 65046cbe6ef067006106efe2922925485d6e3888), not merged to main.
Real scoped task/approval/appointment counts and retained direct handoff
evidence; no automatic action, skill certification or authority change.
Independent 66/66 combined, root30/30, full 1,516 / 1,470 pass / 27 skip /
19 unchanged restricted-host Discord socket EPERM, CORE0.
Manifest 48/400 narrow (12%), 0/100 broad; see
[roadmap](../frontier/ROADMAP.md). Native/release gates remain open.

### 2026-12-26 · agent database logical allocation (future integration)

[Agent database allocation](../frontier/AGENT_DATABASE_ALLOCATION.md)
measures actual logical SQLite pages and reusable freelist bytes in
current open Harness from Server Room, with separate existing volume
totals preserved. No physical storage, WAL size or drive-health
inference, content fetch, mutation or tool dispatch. Exact9805433
(tree4dde870), related24/24, independent74/74, CORE0. Full1,520
total /1,473 pass /27 opt-in skips /20 failures: 19 known
restricted-host Discord AF_UNIX errors and one unchanged
local-embedding-review timing assertion, reproduced early fail-closed
deadline in a disposable fixture; no source/test correction in this
slice. NF-054-1 49/400 narrow (12.25%), zero broad verified gates.
Future candidate only, not native platform or stable release.

### Next Frontier storage and radio integration

Actual source057c9aff7f1826dc2d69b69326bca42efdee33dc tree
b6b887b1e5566d01237197a79355d85dc99e7bb8. Scoped logical SQLite page
allocation, independent deadline test correction only (production
unchanged), shared Enterprise radio. Full Node 1,520 / 1,474 pass /
27 skip / 19 known restricted-host Discord AF_UNIX EPERM, CORE0;
root six real radio fixture cases, distribution19/19, manifest2/2.
49/400 narrow, 12.25%, 0/100 broad. Retry safety correction still
under independent review, not integrated. Native/release gates remain.

### Workflow retry safety hardening

Reviewed combined source1a38ada2c351b7a2ef456112aff0d75fa615a18f tree
23410d4228f874876cfe9658671f76556d717175. Automatic workflow retries refuse
recorded side effects and inconsistent prior receipt/reservation evidence;
actual malformed/lost prior links now fail closed without additional
requests, valid read-only restart and Stop/Resume remain supported.
Independent136/136 integrated, root41/41, full 1,529 / 1,483 pass / 27 skip /
19 known sandbox-only Discord sockets, CORE0. Existing NF018 evidence
strengthened; 49/400 narrow, 0/100 broad. No provider idempotency,
native-package or merged stable-release claim.

### Offline RSS snapshot comparison (Next Frontier NF-037-1)

Actual bounded manual two-snapshot RSS metadata comparison in existing
Archive, inert native XML parser, no network or persistent data mutation.
Exact source 066edc555dce9fcd70ed45e078f200c0a880f6f5 tree
209a26c215bf21c3d468ccc4e5e1cc637a9ffaa2. Mounted hidden pinned Electron
45.6.1 Chromium parser with production preload 1/1, default focused
7/7; full 1,540 / 1,494 pass / 27 skip / 19 known restricted-host Discord
AF_UNIX listen EPERM, CORE0. Standalone future candidate 51/400 narrow,
12.75%, zero full criteria. No live publication monitoring, native
installer or stable download claim.

### Existing local resource read, physical Technology console

Corrected bbc8f070/treeea9f6f8c, preserved ea2256f9; the separate original
wall console opens the unchanged manual CPU/RAM snapshot via plain R only
when nearby, facing, and present as the exact visible anchored object.
No new measurement on open, sensor control, file access or profile
mutation. Initial hidden/moved physical route defect corrected and actual
independent source, walking and mounted refusal/re-entry tests passed.
Author 2 clean byte-identical runtime PCKs, 1,690,112 bytes, both mounted,
five hostile adjacent resources ignored. Independent different packaging
procedure also passed mounted tests. RSS independently 29/29 plus 13 actual
Chromium probes; root 8/8 including real hidden Electron. 51/400 narrow,
0/100 full. No graphical, audible, hardware or stable release claim.

Actual combined RSS + physical Technology source rerun: device read/reopen,
all six City navigation cases, and 8/8 focused Electron including actual
pinned hidden Chromium parser and mounted Archive passed. Existing signed
City registry and CORE service unchanged; independent native-platform
validation is pending.

### Employee text-only execution policy (Next Frontier NF-041-1)

Actual owner-selected current paused employee restriction in Harness,
schema 11 policy and proposal revision, unused approval revocation,
provider tools omitted and actual tool invocation (file/check/plugin/
delegate and other tools) refused independently of prompts. Restore
requires exact current scope and separate Cancel-default native consent
to the existing approval-gated baseline; old proposals cannot revive.
No new broad privileges, live inference, or undo of already-started work.
Actual forced-kill recovery and interrupted unused approval void, new
unlinked actual agent check refused before a receipt, current compatible
backup/restore, stale HR/Stop/Resume and held actual provider transport
status tested. Independent held transport stays working until it settles,
not inaccurately idle when another pending task is revoked.

Exact source a9e1768/tree1504931, preserved 4cc575ac, author 96/96,
independent 68/68; standalone 1,550 total / 1,504 pass / 27 skip /
19 unchanged restricted-host Discord AF_UNIX listen EPERM, CORE0.
Combined 8b1e02c/treecbcd4aea independently 119/119 actual scoped and
mounted lifecycle tests, preserving RSS and HR bindings and exact supplying
source paths. Combined 52/400 narrow (13%), zero full gates. Schema 11
is not downgrade-readable by old builds; retain untouched prior profile
and backup. No native platform or release claim.

Root exact combined run: 1,553 / 1,506 pass / 28 skip / 19 known
restricted-host AF_UNIX listen EPERM (all confirmed), zero canceled,
CORE0; separate actual Chromium plus policy/idle focused20/20,
manifest2/2. Source evidence only, no native release or publication.

### Saved storyboard draft comparison (Next Frontier NF-080-1)

Read-only selected canonical retained storyboard versus current explicit
owner draft, exact scope/source recheck, position and changed-field
metadata with no raw saved dialogue, new revision writes or publishing.
Source26258db074e5d2f84d9e79a0a4fdcc75673aadd3 tree
86d892820378d3c9363664fabffd2297e7d5b91e, author18/18 independent55/55,
full1,557 /1,510 pass /28 skip /19 unchanged restricted-host Discord
AF_UNIX listen EPERM, CORE0. Standalone future candidate53/400 narrow
(13.25%), zero broad. Existing prior source persisted after reopen;
new revision persistence, full creative versioning and native/Godot
validation still open.

### Independently retained Harness audit checkpoint (Next Frontier NF-045-1)

Actual bounded read-only Security Bureau desk: the owner explicitly
generates a private token for event prefix #1–N and manually retains it
outside this app; paste the external reference later to compare one
consistent current-scope SQLite snapshot. SHA-256 uses canonical typed
event fields/data, unique current world/profile location and exact end
ID. Refuse incomplete, unfamiliar, oversized or foreign scope rather
than infer a match. A valid modified prefix differs; later events are
not reviewed. No raw payload output, automatic storage, copy, network,
dispatch, repair, or new permission. No signature, independent time,
portable recovery or tamper-proof history claim.

Exact corrected source c1d2af7/tree76287a3a, author6/6 actual SQLite,
oracle, malformed/missing/order/append bounds, unique scope and
restart/copy/refusal, unchanged main DB/WAL, actual Station routes and
held Stop/Resume/map/world/tokens. Independent44/44 plus augmented
held different-map route cleared stale Match/controls. Full1,559 total /
1,512 pass / 28 skips / 19 unchanged restricted-host Discord AF_UNIX
listen EPERM; CORE0. Standalone 53/400 narrow (13.25%), zero full
gates; no native/Godot, trusted time, broader audit, or release claim.

Combined source cc96993/tree3f4f0aed independently 76/76 focused, zero
fail/skip, both existing read-only features' actual scope and mounted
lifecycle protections preserved, including prior policy/RSS/exports.
Combined manifest54/400 narrow (13.5%), zero full. No native package,
trusted time or full version-history claim.

Root exact source run 1,563 / 1,516 pass / 28 skip / 19 unchanged
restricted-host Discord AF_UNIX listen EPERM (all confirmed), CORE0,
separate root30/30 actual mounted audit/storyboard/policy/Chromium,
manifest2/2. Native release and full roadmap acceptance remain open.

### Agent Annex Work History station

The original wall station opens the existing manual historical Time
Tracker review via plain H while close and facing the exact visible
owned anchor; no automatic read, network or URL action, no timer or
profile change. Existing signed Crew, Operations and conventional
routes preserved; stale controls cannot affect later sessions. Exact
f75a470/tree0c5c2148 preserved e591c12f, author and independent actual
SQLite-derived 25-case review/reopen and mounted runtime, walking and
hidden/moved/substituted refusal. Two same-procedure author PCKs identical
1,691,360 bytes; separate independent PCK mounted. Headless life cycle
2,100→2,100 nodes, peak2,116, resources43→43 over ten opens; no FPS,
native graphical/device or stable release claim. No extra Frontier credit.

Root combined source rerun passed actual history review/reopen 25 each,
byte-identical Godot parser, prior device read/reopen and all six City
navigation cases. Existing reviewed Node integration remains unchanged.

### Local screenplay treatment (Next Frontier NF-078-1)

Actual selected canonical owner storyboard as source of deterministic
plain-text timed treatment; visible exact UTF-8/hash preview, Cancel-default
same-live-owner native confirmation, scoped expiring single-use ticket
and exclusive verified fixed new screenplay-draft.txt. No overwrite,
invented dialogue, media, provider or publishing. Observed post-open
drift refuses before bytes; failed writes may leave empty, partial or
complete reviewed residual, no success/automatic unlink/retry.
Exact clarified source f8922bae1d22b54ae5a09d3912db45abf4858757 tree
96916ac2d0f9fdba1db0a601526fa06455e717d8, author36/36 related plus
final6/6, independent64/64 plus final7/7, final exact full1,569/1,522
pass/28 skip/19 unchanged restricted-host Discord AF_UNIX listen EPERM,
CORE0. Standalone55/400 narrow (13.75%), zero broad; full creative
screenplay editing, multimedia and native/Godot/platform checks open.

### Recorded security conditions (Next Frontier NF-047-1)

Actual local current unique physical Harness review in the existing
Security Bureau audit desk. Explicitly inspect the latest contiguous
256 typed event IDs at most, 2 MiB raw text fields cap, count fixed
approval deny/void, tool deny/refusal, restricted-or-stale employee
policy, private review refusal, plugin refusal/error/timeout and
worker revoke conditions; return up to five numeric event IDs per
category, not raw payload or identities. A condition is not an
incident, intent/actor attribution or current authorization proof.
Malformed even unrelated selected event, missing/gap/tail, bounds or
changed scope means unavailable; zero is not all-clear. No action,
network, capture, automated monitoring or fictional alert.

Exact corrected source 5a8b776/tree19d38940. Author12/12 related,
actual scripted owner denial/void/tool/refusal, authorized matching
private reference refusing tools, persisted UUID worker revoke with
synthetic key/platform and no link; typed plugin fixture outcomes.
Independent25/25 plus actual WASM plugin timeout/error and other real
producer fixtures; isolation refusal fixture only. Exact wording/UI
independent12/12. Byte-identical DB/WAL, mounted routes and stale
Stop/Resume/Finder/map/world, independent audit token/report.
Full1,569 / 1,522 pass / 28 skip / 19 unchanged restricted-host
Discord AF_UNIX listen EPERM; CORE0. Standalone55/400 narrow
(13.75%), zero full gates. No native/Godot or stable release claim.

Integrated source 383e109/treef06ea545, independent73/74 focused pass,
one opt-in RSS native skip due executor reset, zero failures. Root
separate official pinned Electron restored and actual hidden Chromium
mounted RSS1/1. Scope, approval and privacy safeguards preserved in
shared desktop/renderer code, exact supplying other source/test paths.
Manifest56/400 narrow (14%), zero full gates. No native or stable claim.

Root combined full run 1,575 / 1,527 pass / 28 skip / 20 fail:
19 existing restricted-host AF_UNIX listen EPERM, plus unchanged
OpenAI advisory frozen-performance-clock assertion at line85 (expected1,
actual0; exact prior cause unestablished). Root related41/41, actual
Chromium1/1 and CORE0, manifest2/2. Combined gate held pending real
deadline diagnosis; no branch advancement or stable claim.

### Deadline fixture correction; no production behavior changed

Observed legitimate actual pre-dispatch expiry in unchanged OpenAI
provider after a 25ms credential callback against the original 20ms
total deadline (one key read, zero requests/cancels); not forensic
proof of previous test failure's precise cause. Test-only5591ed6/
tree22ebe364 replaces nondeterministic fragment timing with explicit
independent monotonic clock progression, preserves exact20ms, original
real late response cleanup and independent deadline guard. Positive,
early refusal, four-fragment cancellation and no replay checks.
Disposable actual hrtime guard removal fails the test. Author106/106,
independent18/18, root13/13. Exact corrected full1,575/1,528 pass/
28 skip/19 known restricted-host Discord AF_UNIX listen EPERM
(all confirmed), CORE0. Combined56/400 narrow (14%) remains,
0/100 full. No production changes, native package or stable release.

### Optional original Transit wall detail

Corrected exact5ada22f/treec20cc41 preserved952b2a1, optional session
Original/Detail lower-station HUD; original 20 pieces/240 triangles,
three shared meshes/two materials, default untouched. Test-only actual
physics synchronization fixed initial registry restoration fixture,
original stale refusal and route/lifetime assertions strengthened.
Actual source atmosphere4/4, two clean author identical runtime packs
1,694,480 bytes, both mounted, five hostile adjacent resources ignored.
Independent separately packed mounted3/3, actual wall ray and original
collider preserved, physical lift/Broadcast and focus, no collision,
camera/AA/light/registry/profile change. Headless ten toggle cycles
2,102→2,102 nodes, peak2,123; resources43→43. No rendered FPS/device
or AAA claim. No extra Frontier credit.

### Private offline research briefing (Next Frontier NF-039-1)

Actual selected owner-approved current project saved revisions become
literal cited statements, current retained record metadata and evidence
gap counts. Exact source/packet hashes; no factual truth, authorship,
credibility or contradiction claim. Map-only/mode/Finder/selection/
held Stop/Resume/world stale results synchronously scrub old text;
no auto-copy, writes or network/model. Source6c75c15d6dfbd6b5a78ef0558b554efad685d065
tree82da04d0a4243629148074e8dd9d87c5366e1ada, author27/27,
independent52 pass/1 RSS opt-in skip/0 fail, full1,579/1,532 pass/
28 skip/19 unchanged restricted-host Discord AF_UNIX EPERM, CORE0.
Standalone57/400 narrow (14.25%), zero broad. Research verification,
saved reports and native/platform acceptance remain open.

### Next assignment workload preview (Next Frontier NF-094-1)

Actual HR read-only planning aid for the next unqueued assignment:
choose current project and optional exact saved class, inspect bounded
actual current world aggregate queue counts, exclude former/offline/
blocked/running/uncertain and unmatched/missing class in explicit
first-match precedence. Lower global queue, then selected-project
queue; equal minima tie, 12 maximum example identities and full tie
count. No unrelated project names/content in the result, no task
prefill/creation, change of employee/authority, provider or dispatch.
Recorded states/profile not availability, ability, fairness or
measured production capacity. Limits128 roster/projects and10,000 task
metadata rows, invalid/nonmatching reference/status unavailable.

Exact0bfd052/treef1df8edf author24/24 related, independent23/23 incl
aggregate2×5000 exact boundary and larger impossible totals refused,
UUID suffix collision/bidi label checks. Actual persisted local queues
and child tasks/status/class/dismissal fixtures (not live execution),
unchanged DB/WAL/task rows, zero provider call, restart, strict current
physical scope, mounted HR and held route/Stop/Resume/world/events.
Full1,581 / 1,534 pass / 28 skip / 19 unchanged restricted-host
Discord AF_UNIX listen EPERM; CORE0. Standalone57/400 narrow
(14.25%), zero full features. Native/Godot, measured capacity/scheduling
and stable release remain unverified.

Combined exact2ce7dc0/tree23b0ce6b independently84/84 actual focused,
zero skips/fail, including restored official Chromium RSS test, HR
workload and briefing scopes, privacy and all eight route invalidations.
Exact shared action/context union, other reviewed source/test paths
unchanged, actual visible HR map-mode old control zero IPC. Combined
manifest58/400 narrow (14.5%), zero full criteria. No native or stable
claim yet.

Root exact combined full1,585 / 1,538 pass/28 skip/19 unchanged socket
EPERM (all confirmed), zero canceled, CORE0; root42/42 focused actual
Chromium, workload and briefing lifecycle plus prior policy/audit and
security, manifest2/2. Native acceptance and release gates remain open.

### Offline supplied webpage text archive (Next Frontier NF-035-1)

Exact accepted owner-pasted plain UTF-8 and recorded unverified URL
saved to existing owner-only Memory after visible preview/digest and
same-live-window native confirmation. One-use unique physical scope,
transaction rollback, original version/digest after edit/reopen,
separate duplicate capture histories, generic import quarantine and no
automatic recall/network/provider. Actual mounted literal preview and
saved search/View, stale input/map/Finder/mode/pause/world approval
revocation. Source8315bff72213af6ab7dbd8f183f7968ee5b4cff4
tree521e720af579eccc36b8d8e1f97125c832076dab, author43/43 independent66/66,
full1,590/1,543 pass/28 skip/19 unchanged restricted-host Discord AF_UNIX
listen EPERM, CORE0. Standalone59/400 narrow (14.75%), zero broad.
No live capture, external identity verification or native/platform claim.

### Physical Memory local notebook recovery cabinet

Exact f7aa2b6/tree9523156a preserved cb18e2aa; plain V close/facing
visible owned original cabinet opens existing fixed local recovery empty,
no automatic read/restore, unchanged signed Notebook F/conventional/
Retail and original draft/revision/pending-file guards. Author and
independent actual thirteen source stages and mounted recovery/reopen
and unsafe symlink refusal, only existing note file unchanged elsewhere;
author two identical clean 1,696,256-byte packs, five adjacent hostile
fixtures ignored; independent separate pack actual walk/wall collider/
retained callback and focus. Headless 84 triangles, ten open/close
cycles2,112→2,112 nodes, resources43→43. No new authority or native
graphics/device/FPS claim. No extra narrow Frontier criterion credit.

Root combined actual source recovery driver 13/13 and City navigation
6/6 passed on the exact supplying City bytes; earlier private webpage
archive source unchanged.

### Next Frontier NF-057 — local reversible low-power presentation

Review and confirm Reduce motion, Low effects and automatic Palm Court Off in existing Comfort and display; original tuple persists for explicit restore or keep-current. Existing manual still preview, other preferences, projects and dispatch unaffected. Native scoped single-use review, strict canonical bounded disk inspection, unique exclusive settings temp and exact post-close bytes, real FIFO refusal, actual missing-root first-run creation and discarded passive redraw, stale same-route/Finder/Stop/Resume/world controls denied. Same profile restart only; existing selected-world backup does not include display.json; older app save may remove optional metadata. No OS power configuration or physical energy/FPS claims.

Exact source6cd4472f4458ccf36bd124358a51f9ac39e4c090 tree01131beb3ffd19564762e36bd03772cc54ba26a5, author69/69 related (10 new), independent56/56 plus first startup/old temp link/separate process restore and mounted/FIFO tests. Full1,596 total /1,549 pass /28 skip /19 unchanged restricted-host Discord AF_UNIX listen EPERM; CORE0. Standalone manifest59/400 narrow (14.75%) /0 full. Actual named Linux source scheduling evidence only, native Windows/macOS/Linux packages, Godot/Pi, power measurements and stable release unverified. See docs/frontier/LOW_POWER_PRESENTATION.md.

Combined source9fbb0da/tree03542070 independently79/80 focused pass,
one opt-in Chromium skip removed by executor reset, zero failures,
both manifests4/4; root official pinned Electron restored and actual
Chromium1/1. Shared main consent/route context union reviewed; all
other supplying source/test blobs exact, first launch and safe writer
plus private webpage approved record/held scope and stale controls.
Combined manifest60/400 narrow (15%), 0/100 full; no native or
measured hardware energy claim.

Root exact combined1,601 / 1,554 pass /28 skip/19 known restricted-host
socket EPERM failures (all confirmed), CORE0; separate50/50 actual
power, Archive and prior lifecycle/permission tests, Chromium1/1 and
manifest2/2. Source acceptance only, no stable/native or measured
energy claim.

### Offline ComfyUI graph inspection (Next Frontier NF-072-1)

Executive HQ Creative Studios explicit owner-pasted API-format graph
inspection with exact bounded node/link metadata, unfamiliar class names
withheld, no data reflection beyond reviewed structural fields. Duplicate
keys, unsupported format, cycles, unreasonable bounds and dangling links
refused; no execution, file access, persistence, IPC, API or provider.
Mounted selection/route/modal/map/pause/world input and result scrub,
including accepted automatic project replacement before held refresh.
Source7a12872768bc9a9d82b73ac44d048c1871dd0a67
tree1961ba5ba817733f72be752eb00796ab2d658a34, author24/24 independent42/42,
full1,593/1,546 pass/28 skip/19 unchanged restricted-host Discord AF_UNIX
listen EPERM, CORE0. Standalone60/400 narrow (15%), zero broad.
No installed dependency validation, actual live ComfyUI workflow
execution, native application acceptance, GPU performance or platform claim.

Combined exact6d10d7a/tree23aebcdf independently85/86 focused pass,
one opt-in native RSS skip, zero failures. Root31/31 related including
actual pinned Chromium and graph/private archive/power lifecycle;
full1,604/1,557 pass/28 skip/19 existing socket EPERM, CORE0,
manifest2/2. Integrated source61/400 narrow (15.25%), zero full.
Native package/release and live ComfyUI execution remain open.

### Raspberry Pi lightweight Godot 2D foundation

Exact39541c0/tree7128e853 preserved37144bb. Source opt-in
--pi-lightweight actual cap30, retains lower17, uses Low effects in
four views and locks session preference without persisting. Existing
default and worker/unknown malformed refusal retained. Author and
independent actual source + ARM64 preset data PCK mounted x64, seeded
saved settings bytes/mtime intact; root actual source four cap runs,
main entry/refusal and isolated worker line passed. Exact-source
standalone ARM64 archive built twice with repository's official
hash-pinned template, ELF+ZIP identical, AArch64 interpreter verified.
Archive 30,871,134B SHA39729049238d5760cbb1188a7e3ddb2fd2510dfa7c21bc816fc140e17bde44f2,
embedded PCK3,731,348B SHA37696ec098f61686386f75dc82704c594150c1573e0814f901b0c9c82f2f2a98
verified actual x64 runtime startup/refusal. ARM executable unlaunched
(no emulator/sysroot), physical Pi, graphic/FPS/CPU/RAM/thermal and
signed release unchecked. Private experimental artifact only, no
published stable release. No extra criterion credit.

### Future roadmap integration preflight (2026-12-27; private source)

The reviewed future source d3a7a0b73270a8679880cb2164edcfa52cfc67a2
(tree 2a4d408715bfc16e20e40d1aa41bf61d6ce798d2) was locally integrated
with the detached verified PR #227 synchronization b1a2d6eea26cc7ee58ba02820f04731f56b1df6d
(tree 50ba0fc70ba8ecd54778fbd53a0d0daf77cff8f6; main parent 7174735).
The original Mac observation functions and threshold-bearing tests are
preserved. Five conflicts: development history (both retained), Godot
Station (independent calculator/radio and keyboard-caption functions),
and Electron display, main and Settings. The merged Electron launch
overlay is distinct from the durable reviewed NF057 tuple: Pi launch
sets temporary motion/effects/lighting while ordinary saves keep those
saved fields, the hardened display-file writer and appearance/profile
metadata; the durable profile review is unavailable in Pi launch at
both native IPC and UI. Normal launch still offers reviewed apply,
restore and keep. An actual conflict probe caught a new kiosk's
floor-glint layer built in Pi mode; it is now omitted only in that
mode, retaining normal scene art. The original Pi test passes with
colony 1352 to 1119 and local 3379 to 3164 SVG descendants.

Godot source initially demonstrated that adding Nexus calculator/time
tracker buttons ahead of original route controls changed the
intentional lost-F6 reproduction to Calculator instead of Crew
Quarters. The new buttons now follow the established Nexus transit
controls, restoring the exact original lost-F6 failure fixture and
normal Work route, with no acceptance assertion removed or weakened.
The source Chosen 169 presses/two saves, Work 209 presses/eight
saves/day three (including lost-F6 and compact focus), Brought 307
presses/five saves and Keys first/restart all passed. Calculator
cross-edition 83-case oracle and mounted source; Time Tracker 25-case
review and 25-case reopen; Pi caps 0/30/17/0 and actual main entry and
malformed worker refusal all passed. 106 focused Mac Python helpers,
50 focused Node Pi/display/update/package/release tests including
native IPC rejection of durable power-review operations during a
temporary Pi session and retention after restart, eight Python Pi
launcher tests and CORE rehearsal passed. Native macOS, actual
packaged graphics and physical Pi remain unverified. This is private
preflight, not merged main, not a new release gate pass and not an
additional Frontier acceptance criterion.

Independent reviewer approved source-only synchronization at
d7a45d99e7f2133fc0217182c55aa74f91215943 (tree
90471a60ed2774f9b76bb990f1e5b9bacff47fbb): actual Linkedom map count
test, saved versus effective Pi overlay, whole-view save retaining
durable NF057 snapshot, appearance import/named/district operations
and original tuple restoration preserving appearance choices all
passed. The Mac Work driver and original lost-F6 assertion source
blobs match b1a2d6e exactly. The reviewer's temporary-directory
restriction prevented independent Mac helper runs; no pass is claimed
for those in that environment. Author full Node run on the exact
reviewed source: 1608 total, 1561 passed, 28 opt-in skips, 19 failures
all confirmed existing sandbox Discord socket listen EPERM (both
error-message and code counts 19); not a green full suite. Frontier
manifest 2/2 tests, unchanged 61/400 narrow verified (15.25%) and 0/100
broad complete. No native or additional release gate claim. These are
source preflight results only, requiring fresh exact-head native checks
after PR #227 and current-main integration.

### Adaptive Local AI synchronized source preflight (2026-12-27)

The independently reviewed scoped Staff preference and assigned Crew Chat
source (`254e3c4eaa413d5ca4c663581a378fee26eacca5`, tree
`f09cddf1cd1a3abd2c8173230fe95fc92723f5dc`) was integrated with the
reviewed Next Frontier/Pi/Update Center preflight
`9ac9618ab57719ec8bb060b8e68e95ec17b4ce7c`. Seven overlapping files were
resolved to retain both feature sets; no Godot source or Mac acceptance
assertion changed. Existing renderer guards were extended to the current
mounted Local AI/Crew Chat route, project, world and operation; only the
two required read-only actions may populate the current inert holder.
Stop All, world/organization change, owner-window replacement, and Finder
activation invalidate pending local approval or results. Accepted project,
world and pause changes synchronously detach old views before subsequent
asynchronous refresh. Cancellation does not retract a previously transmitted
request or guarantee termination of an independent daemon.

The final source, local `857314e4676a899c16ab38ad6117bbf8c932e956`,
tree `537de2b4fb7e327fe82f35188e8b5a9433d15779`, was preserved as exact
detached commit `469c266c875926409cc48a54dc64087efcb032d1`. Its four
final correction blobs matched the independently reviewed worktree
byte-for-byte. Independent exact 14 Local AI core/controller tests,
the prior Pi DOM and three Update Center tests, and current mounted
Finder/project/world delayed-consent and stale-control probes passed;
no unexpected request was emitted. Independent desktop-controller fixture
probes refused stale organization/window/Stop All/manual-chat states;
no actual native dialog or model provider was used. Disk fixture
execution by the independent reviewer was restricted by its read-only
sandbox, not counted as passing.

Root exact-source tests: 54/54 focused Node Local AI persistence,
actual mounted Crew Chat fixture, display/Pi, Finder and Update Center;
CORE rehearsal exit 0; Frontier manifest 2/2. Full Node 1637 tests:
1590 passed, 28 opt-in skips, 19 failures, all 19 existing Discord
Unix-domain-socket `listen EPERM` environment errors (message and code
counts 19); this is not a green full suite. Manifest remains 61/400
narrow verified criteria (15.25%), 0/100 broad criteria completed.
The Adaptive Local AI first source workflow is separately documented in
`docs/ADAPTIVE_LOCAL_AI.md`; it is not a live-provider or physical-device
verification. No native desktop startup/restart, live Ollama inference,
Godot parity, stable package or release gate is claimed. Do not advance
the roadmap branch or dispatch competing hosted checks while PR #227's
exact current native matrix remains unresolved. Sync actual main again
before any approved branch integration/merge.

### Master roadmap historical-base source preflight (2026-12-27)

Synchronized reviewed future source `8e5047c156924c543227e0e127a0e7c486b0ed37`
with historical main `24cdf4aa2904c5ec54985265bcb581b090e039a5`.
Seven textual conflicts were resolved; no production permission or existing
test threshold was relaxed. The aggregate parent/sub-task recorded token
guard, prospective request estimate and supported-provider reply cap
coexist with the durable attempt reservation, per-call timeout, private
review and per-agent tool-policy controls. A truncated capped reply is
recorded but cannot request tools. The context inspector counts currently
authorized project knowledge and tool schemas, refuses private-review
projection, and writes no events. This is not a guarantee of provider
billing, concurrent token reservations or actual model tokenization.
The employee office retains both aggregate remaining recorded tokens and
dispatch attempt details. Pi covered rendering deferral and still transit
preserve current accepted-state refresh generations. Contrast keeps the
stable-clock measurement and exact frame-difference diagnostics; the
exact runtime exclusion gate now expects the three preexisting Pi test
exclusions as well, still rejecting any omitted or extra entry.

Independent source reviewer approved exact local
`550d215976896963ba26cf00b37e54580e4e3ab7` (tree
`a8ab3d2ad84fcbf5d5c3491d836ff465e03517a9`), preserved as detached
`9a4e3d7cce3e15289ac6095e0300e1e899356192`. The two exact master audit
documents were then added without changing code or tests:
`adccd8655b768412639ff5230e249e3d28029794`, tree
`ee0e402f2f14b4f38cadb4aadbbd4c4a8847dd8b`. Independent 49/49 focused
Node, 16/16 contrast displays and standalone context regression passed.
Author 45/45 focused Node, context regression 1/1, Pi launcher 13/13,
contrast displays 16/16, contrast judge 10/10, isolated Godot script
check-only exit 0; no actual rendered contrast or native gate claimed.

First full Node run was interrupted by executor replacement and is not
counted. Exact rerun on the preserved production/test tree: 1649 tests,
1602 passed, 28 skipped, 19 existing Discord Unix-domain socket
`listen EPERM` failures (both error-message and code counts 19), no
other failures; CORE rehearsal exit 0 and Frontier manifest 2/2.
Master phase exits remain 0/8; the older 61/400 narrow criteria apply only
to the Next Frontier source scope, not the new master release. Main has
since advanced; this detached preflight is not a tested merge to current
main, a current native-check pass, a live inference result or stable
release. Reconcile actual main and reviewed Mac fixes before any ref
update, wait for existing CI, and require fresh exact-head native gates.

### Shared estimator historical-source integration (2026-12-27)

Merged the separately reviewed versioned Local AI estimate contract
`58c23f60ac631e93f7701a0e8ae8d6ead91e1aca` into the historical-main
master-roadmap source preflight `f7b7423e7367ae5d30fdef3f9ce9033e460362cb`.
Exact local `02bad247467006afb8016aff081ac78b63d6598b`, tree
`9f3a0e47e577f4e121e192cb61b199f265d6b170`, preserved detached as
`9d6220dc1534602453f7f79074725c4427010e1b`. Only one textual conflict:
the strict contrast runtime exclusion test now expects both estimator
test entries in addition to the three prior Pi entries; exact equality
remains required. The workflow adds the estimator vector check without
removing earlier gates. The two Godot estimator implementations are
byte-identical to the reviewed parent; existing Electron estimator,
Ollama and persistence are unchanged.

Independent source review: 86 shared vectors compared through actual
Node reference and headless Godot 2D and 3D contract execution, 16/16
contrast helper tests and 16/16 3D distribution tests passed, strict
exclusions and exact parent blobs confirmed. Author: 16/16 focused Node
with actual 86-vector Godot branches enabled, 16/16 contrast displays,
10/10 contrast judge, 16/16 3D distribution and 3/3 native verifier
helper fixtures. No GUI/cross-device or live provider evidence.
Full regression rerun (default opt-in Godot vector test skipped in this
full run, enabled separately above): 1651 tests, 1603 passed, 29 skipped,
19 existing Discord Unix-domain socket `listen EPERM` failures
(both message and code counts 19), no other failures; CORE exit 0.
No new phase exit or broad completion is claimed. The preflight is based
on historical main `24cdf4aa`; the live branch has advanced. Preserve both
parents and synchronize actual main only after independent Mac repair
validation and current native CI gates. No publication or release claim.

### 2026-12-27 – Mac Work observer: actual window layouts (source candidate)

On exact PR #227 head b1a2d6eea26cc7ee58ba02820f04731f56b1df6d, Apple
Silicon job 160969569908 stopped Work at step 3 before Return, although
the reduced diagnostic image (800×600, SHA-256
eb0bf1afad4e11dcbce4dea2132bad87a875b665bb480036d6ae9a70a9c1404b)
shows Directory, Shared Command Mode focus, and the selected control.
The log reports full exact title/focus/control 1/1 each but the old pane
only the control. Intel job 160969569927 stopped Work at F6 step 1: both
passes reported 0/0 title and focus, though the 800×450 diagnostic image
(SHA-256 a1fa2e9c113b2420e6541046f3bd8e133de881c2b6f19bf38cfa807f07e0b8ad)
shows a smaller centered app window, correct Directory and Traveler focus.
No original full-resolution Vision coordinates remain in those logs; the
precise veto cause is not established. Intel Chosen independently failed
its native sheet transition; this Work-only change does not fix Chosen.

The proposed test helper derives the crop from the unique visible layer-zero
window of the exact foreground PID on a single display, with matching
logical/image aspect and bounded scale. It refuses ambiguous/offscreen/tiny
geometry, rechecks the same window number and crop after recognition and retains independent
full-frame recognition. Crop is the right 40% of the app window, top 6%
through bottom 96%, bounded to the screenshot; the local row screen
envelope is the exact normalized geometry returned by the native helper; Python requires finite bounded dimensions and every localized row to fall inside it. Missing, malformed, too narrow, oversized and out-of-crop geometry fail closed. The original confidence,
required exact labels, full-screen positive label bounds/order, cross-pass
position tolerances, conflicting focus/panel/modal/duplicate veto, and
one-complete-pass requirement remain unchanged. Veto diagnostics contain
fixed category labels only, never raw OCR text. No key or user action is
retried; the original initial unchanged Nexus one-F6 recovery is unchanged.

Offline Tesseract on the reduced images with manually observed window
rectangles (Intel x179–621,y59–354; Apple x0–800,y20–554) recovered all
three Apple exact labels at 3x, Intel title only (Traveler caption remained
misread). This is not a native Vision result, nor proof of actual geometry
query support on the Mac runner. Source-only tests and native validation
are separate. Actual Swift/CoreGraphics compilation and Vision, both
Mac packaged Work journeys, and the Intel Chosen failure remain release
gates. Do not bypass or merge based on this source diagnostic.

Linux source verification: 81 Mac-driver unittest fixtures passed, including
reduced-layout centers and exact contradiction/partial/out-of-envelope
negatives. Actual headless Work source ran 209 presses, eight saves and
day three; lost-F6 and compact-focus checks passed. First source attempt
found host Fontconfig cache files in the isolated profile; the unchanged
test passed using a separate writable external Fontconfig cache. No actual
Mac native execution or Chosen correction is claimed.

### Combined Work and Chosen repairs — source evidence (2026-12-27)

Exact PR #227 head b1a2d6eea26cc7ee58ba02820f04731f56b1df6d
finished 19/22: Intel and Apple Silicon Godot smoke had actual failures,
Electron Apple Silicon canceled before setup. Intel Chosen step 8
failed with band-local filename evidence not unique; Intel Work first
F6 reported no Directory/focus witnesses in either pass, though the
reduced image visibly shows the centered app's Directory/Traveler.
Apple Silicon Work step 3 reported all three required full-frame labels
at high confidence but lacked pane title/focus; the reduced image shows
Shared Command Mode focused. The underlying native Vision veto reason
is not established by those reduced screenshots. No user input was
repeated to repair the observation.

Work source 3d902b75295c45818aaac83570d7099530137a1c (tree
416aa753a913be194a7c6bfc979eef151ec90f6c), exact detached
6ad56747b767b66e3fc523c10a16c884d541f90d, derives the right-pane crop
from a uniquely identified normal window of the actual foreground PID
on a single display, uses the same-frame independent full OCR, verifies
stable window ID/geometry and exact crop row membership, and retains
all original confidence, label, order/contradiction and action gates.
Chosen source 50e10692bf24cf7a145951c689e2396a839a1a9e (tree
c9c86d0f014811f5af483ffdb7c0db1777351979), exact detached
01a16a532c699f0e304768a71ffe669ccff6d03a, allows one read-only fresh
capture only after successful complete localization with genuinely zero
filename witnesses and all other gates clean. Failed/unavailable,
weak/conflicting/duplicated evidence cannot authorize a recapture;
exact fixture and foreground binding and the prior positive gates are
re-established, no Go To, typing or Return replay.

Each independently reconstructed patch matched its exact source tree
and 81/81 Mac driver tests passed. Root combined a48133b83ecb0c938262a711e9672a1203d9b9eb
(tree d22597ba4ac4cfd1583dd94e6d1f4bed1ff5c583; remote detached
ab31ecc9c5d38b8bc9cccd3143f4e25a293155c6) with no shared AST function
conflict or wrong supplying parent. Root combined 123/123 Python
Mac/packaging helpers and four actual Linux headless Godot source
journeys passed: Work209 presses/8 saves/day3 plus lost-F6/compact focus,
Chosen169/2 saves/4 selected/1 canceled, Brought307/5, Keys restart.
Native macOS compilation, Vision and window-coordinate support are
unverified. This is source-only evidence, not stable release or native
passing status. Synchronize latest main and repeat relevant verification
before a new exact-head hosted matrix; never retry the obsolete head.

The combined source was synchronized with main a33901fdb7e06df8524d7b9da1623f4adce102f6
at local9c3bd42879b82d59d1f3cf69d84ebc97e240c791, tree
380be781d0d404a4e860e31cabac70e0c22816dd, detached exact
831d236999c0a47a237bfcf28762c9f25339a483. Preserved the latest
main hard-cap/task-context, Pi and Scout changes. Sole manual conflict
contrast_x11_stage.gd retains main's frozen visible clock and prior
pixel/focus diagnostics; explicit visible Label reference (not invisible
spare), strengthened original exact freeze assertion and real headless
regression verified. Independent final review approved source only;
26/26 contrast tests passed independently and in root final, and actual
headless CONTRAST_DIAGNOSTIC_OK with visible/spare distinction.
Root 149/149 Mac and contrast helper tests on the synchronized source
before the diagnostic-only correction; exact final changed contrast
assertions rerun 26/26 and Godot parse/actual diagnostic pass. Four actual
source journeys again Work209/8/day3 + lost-F6 and compact, Chosen169/2,
Brought307/5, Keys restart. All Node source bytes unchanged by the final
three diagnostic-only commits. Full Node 662 tests: 642 pass, one skip,
19 unchanged AF_UNIX Discord listen EPERM failures (both counts 19),
CORE0; not a green full suite. Current exact native check remains pending.
No branch/ref changed; do not start CI until competing runs finish and
main/head still match this candidate, and only merge with all required
exact-head checks successful. No release or native-device claim.

### Combined master roadmap, synchronized Mac and hardware review (2026-12-27)

Locally integrated the historical future master/estimator/audit source
`0156776341154108c9c589d21a1b862e261ea0c1` with the independently
reviewed Mac source `d68101a8da0c28ece581926a9fb0f471b6b79787` (which
already includes historical main `a33901fdb7e06df8524d7b9da1623f4adce102f6`).
Both development histories were preserved; the visible-clock contrast
helper is byte-identical to the reviewed Mac parent, and its diagnostic
assertions coexist with the exact runtime export exclusion inventory.
The six newly merged Scout core modules and their test are byte-identical
as well; no additional operational integration is implied. Exact local
`7f16ab8276eb658d7c02e11cbfdf5418626f10a1`, tree
`cca2354939ff796dccba89ec7a6b7912cb1c6b89`, independent source approval,
preserved detached as `580dfb326d3f2039f694306217a26214624a7913`.
Author Mac Python helpers 115/115, contrast displays/judge 26/26,
actual Godot 4.8 headless `CONTRAST_DIAGNOSTIC_OK`, and 41/41 focused
Node tests including the real shared 86-vector two-Godot contract.
Initial full test found the local dependency-directory symlink was
correctly refused by the Twitch exact-package guard; copied physical
same-lock dependencies without modifying the source or security test.
Twitch rerun 10/10 and exact full run 1657 tests: 1609 passed, 29
skipped, 19 existing Discord Unix-domain socket `listen EPERM` failures
(both message and code counts 19), no other failures. CORE exit 0.

Integrated reviewed Godot 2D offline hardware-fit review source
`2f519d40daa4de2a4ef56a32f2a9f7cd6c002868` as separate audited merge.
Exact local `d07811f6cdc1e9315cbf7cdb88305a09b428e7b5`, tree
`58e32f8c287bd54c8b2fda4413f6736e9e918d52`, independent source approval,
preserved detached as `3a241d0698465491cdeb41f5f394be6d4a104d9d`.
The eight-path diff retains exact reviewed hardware code/docs/export
presets, strengthens the strict runtime exclusion inventory by only
its two listed rehearsal entries, preserves the Mac clock assertions,
and adds rather than replaces its hosted workflow rehearsal. No Node
source, tests, package or lockfile changed. Actual headless mounted
`LOCAL_AI_REVIEW_OK` and `GODOT_PACKAGED_KEYS_SOURCE_OK` (first/restart)
passed; contrast 26/26 and actual 86-vector shared contract 2/2 passed.
The exact hardware-integrated tree full Node rerun again recorded 1657
tests, 1609 passed, 29 skipped, 19 existing Discord Unix-domain-socket
`listen EPERM` failures (both message and code counts 19), no other
failures, and CORE exit 0. This is source evidence; there is no green
full native matrix, hardware benchmark, live model discovery/inference,
3D hardware panel or actual deployment. Existing references to 61/400
Next Frontier narrow criteria are not a new master-roadmap percentage.
Master phase exits remain 0/8 pending the independent acceptance gates.
The live main has advanced beyond this historical base; preserve both
parents, synchronize actual main after the current Mac native repair
checks and independent review, and do not start competing CI or publish
until the exact current acceptance gates are met.

### Godot 3D offline hardware-fit parity — integrated source (2026-12-27)

Merged the separately reviewed 3D advisory source
`45577128535ff0c3c3f5642a69a0a23215782e12` into the historical
master/2D/Mac candidate `64e528d0ac7d54739db74e88f061e6b6dfe1f279`.
Exact conflict-free local merge `23739b3081db124af0e46ce9b85768c926450a0e`,
tree `75c8fcdf604ba61559ba3e82ad8f32e4b7c9f96b`, separately approved
by an independent source review, preserved detached as
`b9b38ad44cf17ed07c5d6833a0b0fdef62626445`. Twelve non-workflow changed
paths are byte-identical to the reviewed 3D parent. The workflow retains
all prior gates and adds its 3D smoke. Both shared review math resources
are byte-identical and the real two-edition estimator test enforces that.
2D export exclusions, visible Mac clock diagnostic and assertions are
unchanged; 3D export exclusions add only the two reviewed rehearsal
entries. Production Node bytes unchanged; one Node test adds the math
byte equality assertion.

Actual Godot 4.8 source: 2D mounted `LOCAL_AI_REVIEW_OK`; 3D mounted
`GODOT_3D_LOCAL_AI_REVIEW_OK:read` and `:reopen`; 3D local device
resource `:read` and `:reopen`; 2D keyboard `GODOT_PACKAGED_KEYS_SOURCE_OK`
(first/restart); contrast helpers 26/26; package distribution/native
verifier synthetic fixtures 19/19; actual 86-vector shared estimator
through Node and both headless Godot editions 2/2. Exact full Node rerun
1657 tests: 1609 passed, 29 skipped, 19 unchanged Discord Unix-domain
socket `listen EPERM` environment failures (both error-message and code
counts 19), no other failures; CORE exit 0. Not a green native matrix.
Advisory remains explicit and offline: no daemon/model discovery,
GPU/VRAM measurement, inference, provider grant, native package or
physical-device proof. No phase exit or broad completion claimed.
The reviewed Scout hardening based on newer main is kept separate
because its wiring-specific documentation and ancestry are outside this
historical candidate. Synchronize actual main and repeat exact acceptance
checks before any branch integration. No competing CI or publication.

Additional synchronization with current main 95259f4e627dff0b501797867365d8973e5cd164
for #247 preserved all previously reviewed Mac/Godot files unchanged.
Local source 95ff9e7e7cfc143eddc023786ad01de5e9d87e6e, tree
e41961af96222fb4879b7bd457adec223a8f68c7, exact detached
7b5c9d1d9a36347fb4f2bd3c4367774c9344a4cc. Independent review
confirmed automatic conflict-free merge and exact four new Scout files
from main, Scout helper tests 6/6; those surfaces are not mounted or
production-ready. Root full Node 668 tests: 648 passed, one designed
skip, 19 existing Discord Unix socket listen EPERM failures (both counts
19), CORE0. Godot source tree identical to prior reviewed candidate;
no new native runtime, live provider or stable acceptance claim. No
branch/ref dispatch until current competing CI terminal, live main and
PR #227 head rechecked and every fresh exact-head requirement met.

### Current PR #227 source and reviewed Scout boundaries — combined preflight (2026-12-27)

Merged exact current PR #227 source
`deb8157aa8e8929f7fe20adcacb2d67660faf88d` with the independently
reviewed master/2D/3D/Mac source `ca2b403bf5b9862e3903a42bd1add32d049bcf63`.
Exact local `3ccea0969e5f6aaf96ff40f369ecba11bda2fd99`, tree
`6a691845c972373ce38af8d31d9d80a94eb42873`, detached
`b3c92d9ddf0e168f81bf3174fea0b3c0c6e16ede`. Sole conflict was the
append-only development record; both histories retained. The four
new Scout wiring paths are byte-exact to the PR parent. The actual main
base `95259f4e627dff0b501797867365d8973e5cd164` is now an ancestor,
so subsequent Scout source merges have truthful ancestry. No wiring
was mounted and existing main/preload/app routing was not changed.

Merged the reviewed Scout focus and command-receipt hardening plus its
source evidence `86316a5e76d9b903b4bb590bca229c67ffaf9f5d` without
conflicts: exact local `159f8fd1a48b2b22c59ba0defc525110b16a3e19`,
tree `6f6239e00cde71fb5b49494c29c4f6a487485b66`, detached
`53ebec4cf3d6a9f3b3b807562bf290d2e8f444d4`. All four changed paths
exactly match that reviewed parent. Independent source review approved.
Author focused 38/38 (including actual shared 86-vector Godot contract),
contrast helpers 26/26; full Node 1668 tests, 1620 passed, 29 skipped,
19 existing Discord Unix-socket `listen EPERM` environment failures
(both error-message and code counts 19), no other failures, CORE exit 0.

Merged the reviewed Post/Quest report-only boundary and its evidence
`ed33e726607ba9b4d52352b3133e953a4fb65926` without conflicts.
Exact local `58a424ab26ca5ff4545610aa44faf3e34970005b`, tree
`6340b82eb07842e06e986a22c79f2aed9dc8bdef`, detached
`1faaf08bbbbfb0f23e9ae0b070adf6b65df79e60`. All five changed paths
byte-identical to the reviewed parent; independent integration review
approved and focused Scout 15/15. Author focused 42/42 including
actual shared vectors. Exact full Node 1672 tests, 1624 passed, 29
skipped, 19 unchanged Discord Unix-socket `listen EPERM` failures
(both message and code counts 19), no other failures, CORE exit 0.

Post Office records local, bounded immutable caller reports only and
cannot verify delivery; Quest Board accepts unverified manual reports
without completion, rewards or verified HP and does not grant authority.
No mounted UI, message send, credentials, persistence or authenticated
receipt is implied. See `docs/SCOUT_WIRING.md` for provenance, explicit
limits and independent adversarial tests. Prior harness/Godot 2D/3D,
Mac source and workflow bytes unchanged. The updated PR #227 has its
own fresh hosted native matrix; this detached combined future source
was not committed to that branch and did not trigger competing CI.
It is not a green full native matrix, full master phase exit or stable
release. Reconcile actual main and final PR acceptance separately
before any publication or branch integration.

### Typed local catalog parity — integrated source (2026-12-27)

Merged reviewed typed metadata projection source
`f3f9d7c0a3eab9ae0fd0f3d5f1aa84c4631e7a50` (tree
`b751f3130d6828426391b6b33e95cde5854e2336`) into the previously
verified future/Scout candidate `d4d0a894e25f7ca03d8b2c4e95af463ed8159ee1`.
The cloud workspace was reprovisioned; recovered the exact preserved
Git ancestry and candidate tree, freshly installed the pinned lockfile
with lifecycle scripts disabled, and verified the existing Twitch exact
package gate 10/10. Conflict-free exact local merge
`17f854d1a6dffb9f72c661d5f4656c9db90927b2`, tree
`ba9de5aa1137308b84c4910422adff01aa3c267d`, source-only independent
approval, preserved detached `1cfa3c338423ec2c0f7145d1e8ff596efe2b5075`.
Nine of the eleven changed paths are byte-identical to the reviewed
catalog parent. The workflow adds the catalog test to the existing
estimator invocation; no prior check removed. The exact runtime
exclusion inventory adds only the two named 2D rehearsal files and
3D exports the same new pair; the existing hardware/estimator, Pi and
Mac visible-clock gates remain. Godot catalog resources are byte-identical.
Prior Ollama/estimator, UI, Scout/harness and Mac source are unchanged.

Author actual focused 42/42 with shared 59 typed catalog and 86
estimator vectors across Node and both headless Godot editions;
contrast helpers 26/26; 3D package distribution/native verifier fixtures
19/19. Independent source-only review ran two data-only Node tests and
the strict export assertion, all passed; two optional Godot tests were
not counted in that independent run. Exact full Node rerun 1674 tests:
1625 passed, 30 skipped (opt-in vectors separately actually enabled),
19 unchanged Discord Unix-domain-socket `listen EPERM` environment
failures (both message and code counts 19), no other failures; CORE exit
0. The suite is not green. Typed metadata is an offline in-process
projection only; no live daemon/model discovery, trusted digest,
installation or execution authorization, credential, storage, network,
native package or physical-device claim. Master phase gates remain open.
Current PR #227 hosted native acceptance is separate from this detached
future integration. No additional CI or live branch update occurred.

### Strict raw model catalog parser — integrated source (2026-12-27)

Merged independently reviewed raw reader source
`ea732eb45aec72cafb7e2e265e8d5e5a8ce24795` (tree
`912597beb58c2266f536cdec9bf72c8ce88724ab`) into the reviewed
future/catalog candidate `eb99ec35ea0bb1687357fed98efdc6a977da6532`.
Conflict-free exact local `ed2883c72b9edf5b52ad8ffe532ed5e185ac61ea`,
tree `3e6517644d537fe2752cab208a119c6ded20b5b6`, independently
approved for source integration, preserved detached as
`95220c210582e2d637751610ede60788acfeb988`. Eight of nine changed
paths byte-identical to the reviewed parser parent. The strict runtime
exclusion assertion adds only the corresponding two 2D fixture entries;
3D export exclusions add the equivalent two. Previous Mac, Pi and
estimator/review/catalog gates retained. Existing workflow invocation
already runs the expanded catalog test; workflow itself and prior
Scout/harness/desktop/UI/provider source unchanged. Both raw parser
resources are byte-identical.

Author actual focused 43/43 including the raw-reader fixture in both
real headless Godot engines, typed catalog 59 and estimator 86 vectors
across all three editions, contrast 26/26 and 3D package/native verifier
fixtures 19/19. Independent integration review actually ran 5/5 shared
Node/Godot tests (including both raw readers), and exact export check
1/1. Exact full Node 1675 tests: 1625 passed, 31 skipped, 19 unchanged
Discord Unix-domain-socket `listen EPERM` failures (both message and
code counts 19), no other failures, CORE exit 0. Optional headless vector
and raw tests were separately enabled and actually passed, not counted
as passing in the default full run. The suite is not a green native
matrix.

The bounded raw reader is a conservative offline byte-to-metadata
validation seam only: it rejects malformed UTF-8/JSON, ambiguous keys,
unsafe numeric precision and oversized/deep structures before any typed
catalog operation. No local GET authority, daemon request, credentials,
installation or inference, profile or persistent record, owner grant,
physical device or native packaged validation is implied. Master phase
acceptance gates remain open. No branch/ref was changed or competing CI
triggered; the current PR native checks are separate.

### Godot 2D explicit installed-model inventory — integrated source (2026-12-27)

Merged independently reviewed final owner-bound inventory source
`2cd2fe8e19da394081a10fa1d9537ebd4ea13163` (tree
`366a11c93a01d36ab25a478a3036ad9df963c7e8`) into the reviewed
future/raw-parser candidate `9f9a71a5ee754b5a68cd3172be1acbd8c4b3eb1e`.
Conflict-free exact local `107304607a3e2c378694cac3b982f68839c14c38`,
tree `cedaade11aebfa77b961236723832d47a5a5612c`, independent source and
fixture-only approval, preserved detached `4ebdc02adb1e5ce18c479279c1f57f8488a6be30`.
Six of eight changed paths byte-identical to reviewed inventory parent;
workflow only adds its mounted fixture and strict exact runtime exclusion
assertion only adds its two specific test entries. Prior Mac and 3D
source, Scout/harness and earlier 2D test checks are retained; actual
main `95259f4e627dff0b501797867365d8973e5cd164` remains an ancestor.

Author actual Godot 4.8 mounted `LOCAL_AI_INVENTORY_OK`, mounted hardware
`LOCAL_AI_REVIEW_OK`, and Keys first/restart `GODOT_PACKAGED_KEYS_SOURCE_OK`.
Independent exact integration also actually passed mounted inventory and
exact exclusion assertion. Earlier independent source reviewer verified
world replacement and failed pause invalidate completed results; revocation
and replacement during actual HTTPRequest child attachment are checked
unconditionally at the final intercepted socket boundary (zero stale
calls, one fresh eligible call). No real network/socket was executed;
native OS confirmation in a packaged graphical app is unverified. Author
focused 43/43 with actual raw parser, 59 catalog and 86 estimator vector
rehearsals; contrast 26/26. Exact full Node 1675 tests, 1625 passed, 31
skipped, 19 existing Discord Unix-domain socket `listen EPERM` environment
failures (both message and code counts 19), no other failures; CORE exit
0. Optional vector/raw tests separately enabled and actually passed.

The 2D native-preview route requests one explicit, expiring, Cancel-default
owner confirmation for fixed loopback metadata GET; the mounted rehearsal
uses injected replies and intercepts final socket dispatch. No automatic
inventory, live daemon response, model installation, profile mutation from
inventory, model selection, credential or inference authority was verified.
The source remains subject to an actual native dialog and loopback fixture,
3D discovery, live-provider consent and exact packaged-platform tests.
Master phase acceptance gates remain open. No branch update, competing CI,
main merge or release occurred from this detached combination.

### Godot 3D owner-bound installed-model inventory parity — integrated source (2026-12-27)

Merged independently reviewed final Godot 3D inventory source
`39baea5d12edb7d0af76d08115959c93a05bac8e` (tree
`31219eb791a34f477fa4d3fdddd01fe9af1f678c`) into the reviewed future/2D
candidate `6e6bfc5d0ce8e6f3f212a119e7bbf9d6871471be`. Conflict-free
exact local `b84286179415137da277c4005546298fbf16c4e3`, tree
`aad61de1d9149784c936b74bef90e637c2b9d0a7`, independent source and
fixture-only approval; preserved detached
`f73b65576702b016bc058fa4ff00daec21a13258`. Ten of eleven changed paths
byte-identical to reviewed 3D parent, sole workflow modification adds its
mounted read/reopen fixture without removing any prior gate. Existing 2D
smoke, strict export test, Mac diagnostics and Scout/harness code unchanged.
Shared inventory service copies byte-identical, enforced by existing
cross-edition test. The actual main base `95259f4e627dff0b501797867365d8973e5cd164`
remains an ancestor.

Author and independent integration actual Godot 4.8 3D mounted inventory
`GODOT_3D_LOCAL_AI_INVENTORY_OK:read` and `:reopen` both passed against
an existing disposable city layout and Archive record with unchanged
profile bytes and timestamps checked by the wrapper. Independent earlier
3D source review included additional observed transform A→B→A permanent
revocation after the visitor returned to the original transform. Old actual
2D inventory marker `LOCAL_AI_INVENTORY_OK` passed author and independent;
3D hardware review read/reopen passed author; contrast helpers 26/26 and
3D package distribution/native verifier fixtures 19/19. Author focused
43/43 with actual raw parser, 59 catalog and 86 estimator vector tests.
Exact full Node rerun 1675 tests: 1625 passed, 31 skipped, 19 established
Discord Unix-domain-socket `listen EPERM` environment failures (both
message and code counts 19), no other failures, CORE exit 0. Optional
Godot vectors/raw tests separately enabled and actually passed. The full
suite is not green.

3D is a scene-owned preview of the same source service and does not
import another edition's Core, dispatch/pause or permissions. Both native
confirmation paths fail closed in shipping headless mode; mounted tests
inject final socket replies and count calls unconditionally. No real
socket opened; no native OS confirmation, live daemon, model installation,
profile mutation, model execution or cross-edition permission/authority
was verified. Master phase acceptance gates remain open. This detached
future checkpoint does not change the live PR native matrix, branch or
release, and has not dispatched competing hosted CI.

### 2026-12-27 – Mac Work board heading (source candidate)

On exact PR #227 head deb8157aa8e8929f7fe20adcacb2d67660faf88d,
Apple Silicon packaged Work job 161054950179 reached the Directory and
Command Mode with both OCR passes confirming every exact witness. It then
stopped before step 5's Return (new-task) with both passes observing the
exact Queue a new task focus caption and button (1/1 each), but neither
observing the exact old board title (0/0). The reduced log image
(800×600, SHA-256
e9e60e63aa0599b68d9f590470825b454bdc97eabcdb5c25665619c141db91ae)
shows the actual unwrapped visible title, focus and selected button.
Offline Tesseract 3x on the reduced right pane read
`Command Mode - local recipes (not Al)`, substituting dash for middle
dot and lowercase l for uppercase I. This is not the original Vision
transcript, and the precise cause of native recognition failure is
unproven.

The user-facing board now reads `Command Mode local scripted recipes`,
avoiding the two fragile glyphs. The adjacent actual body retains explicit
non-AI wording (`Queue bounded offline work, not AI.`). All prior exact
heading checks use the new heading, including the app smoke, work route,
building, mall hub/pointer and wing journey fixtures. The observer retains
exact normalized title, two independent full/pane witnesses with the same
confidence, geometry and contradiction veto, exact focus and action label,
and no replay. The old title is refused; tests refuse truncated/substituted
headings and conflicting old/new titles. This is an actual user-facing
wording change, not an OCR alias or an authorization change.

Linux source verification: 83 Mac-driver fixtures passed; actual Godot
Work source 209 presses, eight saves, day three, unchanged lost-F6 and
compact focus. Work stage also verifies the actual title and adjacent
non-AI notice are visible and fully enclosed by the normal-sized scroll
view at the observed Queue a new task action (compact focus test retains
its existing rule). Mall hub desktop, mall pointer desktop (53 clicks,
53 hovers), Wings (171 presses, twelve saves), building parity and app
smoke passed. Tests use separate external Fontconfig cache, no native
Mac Swift/Vision or screenshot rendering proof. The native matrix still
must run again on reviewed exact head; this source result is not a
native pass or stable release.

### Mac Work board heading — integrated roadmap source (2026-12-27)

Actual two-parent merge of worker evidence checkpoint
`11f8482b8e3337d29232ea9399c9d3f359c0fec9` and independently reviewed
Mac heading repair `872b3ba1b5e17ba315b4052514b2ca83a5e7fc9e`.
Local source `5b548dcbe223142d8a7ae6e6b953e20ae801afb2`, tree
`adab65a655d271f19f4a653c23c4cd420366e9e4`, preserved detached
`a659d51f4d991f3864ce48c06921a2f24dce565c`. The sole conflict was the
additive status history above. The station's heading, adjacent explicit
non-AI text and matching built-in assertion are the only changes to the
station; seven Mac/title test and fixture files are exact reviewed parent
bytes. Existing inventory routes, worker implementation, source gates,
Mac observer confidence/geometry/focus checks and CI workflow are unchanged.
Independent source integration review approved the exact tree and passed
8/8 focused Mac observation checks.

Exact Linux source verification: 109 Mac fixture Python tests passed.
Actual Godot Work source passed 209 presses/eight saves/day three, lost-F6
and compact focus; mall hub, pointer (53 clicks and 53 hovers), Wings (171
presses, 12 saves), Buildings and app smoke passed. Actual 2D inventory,
3D inventory read/reopen, 3D hardware review read/reopen and contrast
16/16 passed. Separate Fontconfig cache outside the disposable profiles.
Existing worker/private fixtures 27/27 and CORE scripted rehearsal exit 0.
Identical lockfile and physical `ws` 8.23.4 dependency retained.

First full Node run concurrent with the headless suite: 1,681 tests,
1,630 passed, 31 skipped, 20 failures. Nineteen were the established
Discord Unix-domain-socket `listen EPERM` restriction. The additional
unchanged Gemini timing fixture (`test/gemini-advisory.test.js:48`) expected
one simulated fetch under a 10 ms deadline but got zero, because the
predispatch deadline refused under concurrent load. No Gemini source or
threshold changed. The unchanged focused Gemini suite passed 9/9 after
headless work stopped, and the isolated full rerun on the exact same source
had 1,681 tests, 1,631 passed, 31 skipped and 19 failures exclusively in
existing Discord socket `listen EPERM` (both message and code counts 19).
Do not count the full suite as green; the first load-sensitive failure
remains recorded.

This is a source/headless and synthetic fixture result, not an actual Mac
Swift/Vision OCR pass, native graphical approval, live model or platform
release claim. No live branch, competing hosted CI, main merge or release
was initiated by this detached integration.

### Combined Mac Work heading and worker frame hardening — source preflight (2026-12-27)

Merged the separately reviewed and evidenced Mac future checkpoint
`265b58f4d06e889eabe75a4b737593e901087d4f` (tree
`246a44a156dc7026679cc4062559f36e47d4cf88`) and worker framing checkpoint
`92fa312086bffeaee9875b95c2a9ed2919e34da0` (tree
`c294f9990cd506998fe949f48371999a7b51ca86`) with actual two-parent
ancestry. Conflict-free exact local `f5b3cfdd89f525bfc1bb2e2b29d4e2bbb0d129cb`,
tree `61a774386b6d20b01187938bf0bbdc2e4c00d2cf`, independent source
approval, preserved detached `51dcd32dd5eae87cebb9fd02f9748868e88fc477`.
All four changed framing/doc/test paths byte-identical to reviewed
framing parent. Existing Mac status record including the prior
concurrent-load Gemini timing failure, 2D/3D, CI, worker lease logic and
all other prior source remain as reviewed. Actual main `95259f4` remains
an ancestor. The shared TLS frame reader retains the protocol-1 code-unit
limit and adds its compatible raw-byte ceiling, fatal streaming UTF-8,
strict per-line pre-parse bounds and terminal rejection/reentry as recorded
in `docs/WORKERS.md`; neither provider nor authorization scope changed.

Author Linux source verification: Mac Python helper fixtures 116/116,
contrast 26/26, actual Work title source journey 209 presses/eight saves/day
three and lost-F6/compact focus passed; mall hub and pointer passed (53
clicks/53 hovers), Wings 171 presses/12 saves, Buildings passed after
correcting the initial invocation to include the required `--hr-smoke`
isolated-profile argument (initial exit before fixture ran, no source
change), and the existing mounted 2D inventory marker passed. External
Fontconfig cache was kept outside disposable profile directories. Worker
framing, lease, capacity, private-worker and actual local scripted TLS
suite 40/40. After all headless work finished, exact isolated full Node
suite: 1689 tests, 1639 passed, 31 skipped, 19 established Discord Unix-
domain socket `listen EPERM` environment failures (both message and
code counts 19), no other failures; CORE exit 0. The previous separate
Mac parent's unchanged concurrent-load 10-ms Gemini test failure remains
recorded above; no test threshold was changed. The full suite is not
green and the optional Godot vectors are still separately evidenced.

This is source and scripted local TLS fixture verification, not actual
Mac Swift/Vision/native-device approval, live provider calls, distributed
remote worker/device, durable exactly-once execution or release evidence.
All master phase acceptance gates remain open. No branch/ref, competing
CI run, main merge or public release was performed from this detached
future checkpoint.

### Godot selected catalog model hardware-fit advisory — source checkpoint (2026-12-27)

Direct child of the exact prior combined source checkpoint
`3a62ba374eb4d9c42f4b948336b258e4f9d7f69f` (tree
`fe3ac7dbcc9a1b9ed48a0c29ef87897b9e6b90df`), separately reviewed source
`74e222c9b379cfa875b5f18422df956899e0beae` (tree
`59b2f3f934c352f1fc85ca301ee7a7aae52915d8`) preserved as detached
`c24699290c6c27e00cfd16912b051ca0f500a852`. Both Godot editions now
offer an explicit selection and device-fit action on the owner-approved
catalog view. Byte-identical selected-fit controls validate projected
rows with the existing estimator and use actual host RAM/thread helpers;
no preselection, automatic hardware read, metadata refetch, digest output,
assignment, provider execution or persistence. Model metadata and GPU
status are clearly unverified/unknown. Selection changes (including
observed A→B→A), cancelled/replaced listing, scope revocation and detached
views discard the transient estimate.

Actual Godot 4.8 mounted Linux source fixtures: 2D
`LOCAL_AI_INVENTORY_OK`; 3D `GODOT_3D_LOCAL_AI_INVENTORY_OK:read/reopen`
with existing disposable profile bytes and timestamps unchanged;
both manual review routes passed (`LOCAL_AI_REVIEW_OK`,
`GODOT_3D_LOCAL_AI_REVIEW_OK:read/reopen`). Independent reviewer
approved the exact source and reproduced both mounted selected-fit
fixtures. All final socket method calls are fixture-intercepted; no actual
daemon or model was contacted. Actual cross-edition 59 catalog and 86
estimator vectors, strict raw reader in both engines and identical
selected-fit code checks passed (5/5 focused).

Locked installation: `npm ci --ignore-scripts --no-audit --no-fund`,
30 packages. Exact isolated full Node suite with
`LIMINAL_LOCAL_AI_GODOT` set: **1689 tests, 1642 passed, 28 skipped,
19 established Discord Unix-domain socket `listen EPERM` failures**
(both error-message and code counts 19), 0 cancelled; exit 1. This differs
from the preceding combined source baseline of 1639 pass/31 skip solely
by the three optional Godot source tests now enabled; the same 19
environment failures remain, no threshold was changed, and the suite is
not green. Separate `npm run rehearse` exited 0 with real scripted offline
receipt and zero cloud cost.

No actual native approval, loopback socket transport, live inference,
physical device, native package, Mac Swift/Vision or release verification
is claimed. All eight master phase exit gates remain open. No branch/ref,
competing CI run, main merge or publication was initiated.

### Godot exact decimal SUM scratchpad — source checkpoint (2026-12-27)

Starting from `19e1f187ad4e1f92d792c7e7ad93e83e9e3f1662`, both actual
Godot calculators now expose an optional selected-values SUM scratchpad
through their existing calculator routes. The original calculator is
unchanged. This is a bounded, transient exact-decimal work surface, not a
spreadsheet editor: at most 30 literal rows, signed fixed-point millionths,
Electron's production selected-cell grammar and blank/error semantics, no
formula execution, file access, clipboard reads, network or persistence.
The source implementations share identical versioned test vectors.

The initial source checkpoint `faac20a095775995cf214bc16936f41b934400b7`
was independently blocked: native TextEdit could normalize a lone CR
before validation (`1\r2` became `12`). It is superseded by corrected
local source `26f35a8b06bb382af073738e061e738a34bf4d60` (tree
`bd2048103727ff3fb41845d0efc3d80c2bf31998`), exact detached
`af66179d8dee78334e7c1d2c2fea885efcaa4a73`. The final scratchpad uses a
private bounded typed-only ASCII buffer and read-only display. Enter adds
a row, Backspace edits the buffer, Clear resets, and unsupported paste,
drag/drop, clipboard and alternate Unicode/IME input cannot insert raw
values. Display divergence is rejected before evaluation and scrubbed;
unsupported raw control characters fail closed until explicit Clear.
The limitations are visible in the panel. It is not a general text editor,
and native platform accessibility and IME behavior remain unverified.

Author actual Godot 4.8 Linux source fixtures: 2/2 Node contract cases,
81 cross-edition decimal oracle vectors; both mounted calculator fixtures
passed 83 existing calculator vectors plus typed scratchpad interactions,
including Clear, Backspace, exact decimal, raw CR/CRLF refusal, paste/drop
refusal, overflow, physical and conventional routes, profile bytes and
mtime unchanged. Strict contrast 16/16 and 3D packaging 16/16. Independent
review APPROVED corrected exact tree, repeated both mounted fixtures and
81 vectors, and additionally proved both actual panels reject lone CR,
CRLF, VT, TAB, U+2028 and U+200B after an existing prefix, clear and lock
instead of computing a joined value, then allow explicit Clear/reset and
exact sign/decimal/Backspace behavior. Close scrubs the draft.

Locked dependencies: `npm ci --ignore-scripts --no-audit --no-fund`, 30
packages. Final isolated full Node suite with `LIMINAL_LOCAL_AI_GODOT`
and `LIMINAL_DECIMAL_GODOT` enabled: **1696 tests, 1649 passed, 28 skipped,
19 established Discord Unix-domain `listen EPERM` environment failures**
(message and code counts each 19), zero cancelled, exit 1. The earlier
selected-fit baseline was 1689 tests/1642 passed/28 skipped/19 failures;
this comparison adds seven passing checks across the intervening source,
not seven scratchpad-specific tests. The suite is not green; no failure
threshold changed. Separate `npm run rehearse` exit 0, real scripted
offline receipt, zero cloud cost. This is source/headless-fixture evidence,
not native GUI/IME/accessibility, full spreadsheet parity, live provider,
platform package, stable release or closed master acceptance gate. No
branch/ref, CI run, main merge or release was initiated.

### 2026-12-27 – Intel Chosen filename refusal (diagnostic-only source candidate)

On exact PR #227 head deb8157aa8e8929f7fe20adcacb2d67660faf88d,
Intel packaged Godot job 161054950155, Chosen run 1 step 8 (choose
long.txt), verified the exact copied fixture path. The unavailable native
focused-field query was not treated as success. The actual localized
selection veto was `band-local-filename-contradiction`; no final Return
was sent because positive sheet transition was not established. The
800×450 reduced log JPEG SHA-256
`6d982fecf668c3b31daa7ddeeecce7ba8367e70a5b7fa5c3058ccff6ec87be7f`
visibly shows a blue selected-looking long.txt row and active Open.
Offline enlargement of the reduced row, including its leading-icon-free
crop and inverted red channel, does not independently yield the exact
filename. The original full-resolution Vision observations were not
logged; the precise cause remains unknown.

The existing contradiction refusal now reports only fixed categories:
credible other visible text, invalid list, weak exact observation,
invalid or weak other observation, ineligible box, outside band, or
inactive pixels. Ambiguous and genuinely absent evidence retain their
separate existing categories. No raw OCR text, path, arbitrary metadata
or coordinates enter these new logs. No acceptance condition, bounds,
threshold, focus/path/fixture binding, action sequence or recapture policy
is changed. Only an entirely absent witness with all prior gates clean
can authorize the same single read-only reobservation. Contradictory,
malformed, weak and inactive proof remains a hard veto. This is a
diagnostic change, not a native fix: do not mark Chosen or release green.

Linux verification: all 110 packaged Mac Python fixture tests passed;
actual Godot source Chosen 169 presses, two saves, four selected files,
one cancellation, two refusals; Work 209 presses, eight saves, day three,
both lost-F6 and compact-focus regression checks passed. Independent
differential fixture testing compared 5,000 deterministic mutated and
malformed filename reports against the prior predicate: identical
acceptance and absence-only recapture decisions. These are source and
synthetic fixtures, not native macOS screenshot/Vision results.

### 2026-12-27 – Native Work supported maximized presentation (source candidate)

Intel Godot job 161054950155 on the exact previous PR #227 head
deb8157aa8e8929f7fe20adcacb2d67660faf88d failed Work step 1 after its
single F6, with both exact Directory/Traveler OCR witnesses absent (0/0)
and reason `foreign-panel`. No action was repeated. The reduced diagnostic
image (800×450, SHA-256
f6a33997810adf6110e837b7d288524ad64a6fb7e061160c7aa0b2d9b10da4e6)
shows the correct Directory and Traveler focus, no visually evident modal,
in a centered app window spanning approximately 55% of the display width.
The earlier Intel failure had the same small-window presentation; Apple
Silicon Work reached the later task-form step in a screen-filling window.
Offline Tesseract 3x on the manually cropped right pane of the latest
reduced Intel image recovered the exact Directory title, but read the
focus caption as `Reybourd focus Treveter`. The visible Open ETERNAL
TRANSIT control was not read as standalone Open by that offline run.
The original full-resolution Vision foreign witness is not retained,
so its specific cause is unknown and none of the existing vetoes is
removed or relaxed. The Intel Chosen failure is separate.

The native Work rehearsal now asks Godot for its documented
`--maximized` launch mode (Godot 4.8 CLI help: request a maximized window).
Only Work gets this flag, on each original launch; no new window input,
action replay, resizing after launch, hidden app hook, or fallback if the
window manager ignores the request. The actual unique normal window for
the same foreground owner must occupy at least 80% of available display
width and 65% height; Swift verifies this from actual one-display Quartz
geometry before same-frame recognition and rechecks the same window
number and crop after recognition. Python also checks the resulting
40%-wide/90%-high normalized crop minimum of .32 width/.585 height.
The original two separate exact OCR passes, all witness/focus/title
confidence/order/position checks, cross-pass contradictions, all modal and
foreign-panel vetoes, profile assertions and original bounded F6 recovery
remain unchanged. Geometry failure stops before any further action. New
diagnostics identify only fixed public veto categories per pass and the
normalized crop dimensions; raw OCR text is never printed.

This is actual supported maximized-window native test coverage, not a
claim that default smaller Intel Work presentation is native-verified.
Existing compact/default headless source scenarios and other native
journeys remain unchanged. No new product launch default is imposed.
Linux verification: 85/85 Mac-driver fixture tests passed, including
Work-only launch arguments, wrong geometry, no further Return or repeat
F6 on refusal, fixed-veto diagnostics and no raw OCR. Unchanged actual
headless Work209 presses, eight saves, day three, lost-F6 and compact
focus checks passed with an external Fontconfig cache. Actual native
maximized geometry support and Vision remain unverified until a fresh
exact-head native matrix passes; no merge or stable claim.

### 2026-12-27 – Combined PR #227 macOS source preflight

Both previously reviewed narrow candidates retain their actual parent
commits, the Chosen diagnostics `503f57df4aff9b035ff1318fd36880cd1ac2199c`
and Work maximized mode `a24ece3e2a0dbee095ece82e8adf870d31b52d29`.
Their common Apple Work title correction remains in the history. The only
merge conflict was this status document; both earlier evidence reports are
retained verbatim. Driver and test additions merged without overlap. The
combined source tree `707f6723f9670b1a2026f00a22ef6afeaf5a83ad` was
independently reviewed: disjoint AST changes, unchanged Chosen
absence-only read, unchanged exact focus/path/filename/geometry vetoes,
and 21/21 targeted fixtures passed. No gate is disabled or relaxed.

Linux exact combined source verification: 112/112 packaged Mac Python
fixtures passed; Godot 4.8 headless Work passed 209 presses, eight saves,
day three, lost-F6 and compact-focus scenarios; Chosen passed 169 presses,
two saves, four selections, one cancellation and two refusals; Brought
passed 307 presses, five saves, four selections, one cancellation and two
refusals; Keys source and restart passed. An external temporary Fontconfig
cache kept generated fonts out of the fixture profiles. These are real
local source journeys and synthetic Mac observer fixtures, not native
macOS Vision, AppKit, window-manager or packaged-runtime verification.
Intel Chosen remains unresolved: diagnostics only, no new action or retry
authority; the new native Work maximized test and Apple title remain
unverified on an exact fresh native matrix. No merge, release or platform
completion claim follows from this source preflight.

### Master future source synchronization with current PR #227 — checkpoint (2026-12-27)

Exact detached combined source `8752a39ae2bb68412a95a80e46699fea0b567b91`
(tree `55ffa7b1250c63434e208f3a4b1e08fa04e36cf3`) has actual parents
`299e431b4ad316c5ad42b234cc4fe27836954120` (future decimal correction
with independent source review) and `c93e91aee5be7238ba602663e4b5ddc8f6f2f9e8`
(current PR #227 checkpoint at synchronization). The common ancestor is
`872b3ba1b5e17ba315b4052514b2ca83a5e7fc9e` (Apple Work title). The only
conflict was this status document; the entire future report remains the
prefix and both historical Mac reports plus combined evidence are
appended. Four changed Mac fixture/observer files are byte-identical to
PR #227; no workflow, product source, exact export gate, worker or Finder
changes from the future parent. Independent review approved all of these
source boundaries. The current PR #227 hosted validation is separate.

Exact integrated local Linux/Godot 4.8 regression: **112/112** packaged Mac
Python fixture tests; actual Work209 presses/eight saves/day three, lost-F6
and compact-focus; Chosen169 presses/two saves/four selections/one
cancellation/two refusals; Brought307 presses/five saves/four selections/
one cancellation/two refusals; Keys source and restart; all exit 0.
Both actual mounted calculator smoke wrappers passed 83 prior arithmetic
oracle vectors and corrected typed-only SUM scratchpad workflows with
unchanged disposable profile bytes and mtimes. Both wrappers emitted
Godot's invalid-NUL input warning on the hostile fixture, without script
errors. Actual 7/7 focused cross-edition contract tests passed: 81 decimal,
59 catalog and 86 estimator vectors plus strict raw parser in both
Godot editions. Tests ran sequentially with external temporary Fontconfig
cache and a physical dependency directory copied from a matching exact
package lock (no dependency change).

Isolated full Node suite with `LIMINAL_LOCAL_AI_GODOT` and
`LIMINAL_DECIMAL_GODOT`: **1696 tests, 1649 passed, 28 skipped, 19 established
Discord Unix-domain `listen EPERM` environment failures**, message and code
counts each 19, zero cancelled, exit 1. The exact future parent's baseline
has the same totals. No additional failure or test threshold change; full
suite remains not green. `node src/core/rehearse.js` exit 0, real local
scripted-offline receipt, zero cloud cost.

Source-only evidence. No native Mac Swift/Vision/AppKit/maximized-window
pass, native device/IME/accessibility, live provider or stable package
claim. Intel Chosen remains diagnostic-only and unresolved. No additional
CI dispatch, branch/ref update, main merge or release was initiated by
this source synchronization. All eight master phase acceptance gates remain
open.

### Portable Time Tracker aggregate duration — source checkpoint (2026-12-27)

Exact local `ae8861ae0c54fb997c65eda2c05d99ce42905605`, tree
`dc8195697aeef20f355d37277b5646e13498a7ba`, preserved detached
`6fe6602ecd33a1a4e5bd50bb792eadc22d16e3b1` on exact parent
`f2ede9f5cc30e843944bff98b27349071ef5cf83`. Eleven files changed; exact
individual blob hashes and tree verified. The existing canonical
`liminal-time-tracker-history/1` payload, writer, revision/world scope,
private handoff authority and validation are unchanged. Electron's
explicit historical preview and both Godot manual and approved-local
review surfaces render the existing recorded wall-clock aggregate in raw
milliseconds and exact H:MM:SS.mmm (hours do not wrap), plus average per
stopped record rounded down to a whole millisecond. Interrupted records
are excluded from the average. No stopped record means both unavailable;
a recorded stopped zero is distinct. No new disclosure, inferred
individual record/distribution, storage, model call, network route,
automatic clock sample or timer writer. The historical Godot result
remains explicitly unverified and not live/authenticated.

Actual shared vectors: four authoritative disposable Electron SQLite
reports plus eight exact arithmetic edge vectors and 22 malformed/
overflow/foreign negatives (34 cases each in actual Godot 2D and 3D
review/reopen). Author mounted real source keyboard/physical routes
verify actual zero and nondivisible average, prior maximum aggregate,
old edit/focus/clear/refusal/restart paths and unchanged disposable
profile bytes and timestamps. Node focused 4 pass/1 existing loopback
opt-in skip; strict contrast 16/16, 3D package 16/16. Independent source
review APPROVED exact ae8861/tree; independently repeated Node 4 pass/1
opt-in skip and all 34 actual Godot review/reopen cases in both editions.
The pre-existing approved-local handoff fixture passed 30 synthetic
loopback wire cases plus six isolated actual server lifecycle cases
(2D/3D valid, stale revision and foreign scope), with the native dialog
and clipboard callbacks simulated only. Both approved-local displays
assert the same derived duration summary; no real credential, clipboard,
external network or provider involved. No new transport implementation.

Locked dependencies: `npm ci --ignore-scripts --no-audit --no-fund`, 30
packages. Exact isolated full Node suite with both
`LIMINAL_LOCAL_AI_GODOT` and `LIMINAL_DECIMAL_GODOT` enabled:
**1697 tests, 1650 passed, 28 skipped, 19 established Discord Unix-domain
`listen EPERM` environment failures** (message and code counts each 19),
zero cancelled, exit 1. This is exactly one additional passing check over
the integrated f2ede9 baseline (1696/1649/28/19), with no changed failure
threshold; optional Node loopback tests not enabled during full run.
Separate `npm run rehearse` exit 0, actual scripted-offline receipt, zero
cloud cost. Full suite is not green. Not native graphical approval or
clipboard/device validation, individual-record parity, Godot timer
writer, live provider or stable release evidence. All eight master phase
acceptance exit gates remain open. No branch/ref update, CI dispatch,
main merge or publication was initiated.

### Optional static raised City destination guide — source checkpoint (2026-12-27)

Exact independently reviewed local `eb5cfe4dc5aaf742e7d523146ed4d6ebe3925dd2`,
tree `eafcd70e2f7c6cca4626a67dc582885a232cc869`, preserved detached
`ea99d1e483341fe038d300a63ceb8a0d39684c9a` on exact parent
`f3af733a84190b428a0ccf90feb8f5be21e66c33`. All six source/documentation
blob hashes and the complete tree verified. The existing City Search
offers a third explicit **Raised marker** action in the same compact
guide row, preserving the original text-only and floor-ring options.
One existing mesh is reused for destinations of the same style, replaced
instead of stacked when switching style, and released on text-only or
Clear. Exactly 144 unchanged floor-ring triangles plus 32 new triangles
in two crossed double-sided planes form a narrow bordered amber
diamond/stem, 1.2 m high and 0.36 m wide per plane, total 176 triangles.
Opaque unshaded material retains ordinary depth testing, no collision,
shadow, light, animation, pathfinding, automatic travel or new data,
permission, operational or profile writes. A wall may hide the marker;
it does not guarantee visibility or a clear route. Existing signed
approach selection, modal/overview/external camera/Dream/Retail/flight
suspension, Clear and restart guarantees remain. The default still
allocates no marker, and existing low-resource rendering options remain.

The initial local separate-row UI attempt was caught by the existing
compact 960x600 navigation test; moved the third action into the
existing guide row before freezing, without weakening viewport bounds.
Final actual Godot 4.8 source navigation/search/refusal **7/7 stages**
including all 15 signed approaches in both marker styles, unchanged
original ring vertices, exact raised AABB and planar positions,
normal-depth material, no additional child geometry/collision, identical
visitor pose/velocity and approach collision results, no stacking,
keyboard and compact 960x600 and 600x960, stale query/hidden controls,
tampered registry, release/reopen and both original and raised lifecycle
tests. Existing actual atmosphere 4/4 and overview/turn 2/2 passed.
Independent review APPROVED exact eb5cfe4/tree and repeated original and
raised marker lifecycle stages, geometry, default, scope and no new
authority. Additional short packaging/contrast rerun was interrupted by
executor disconnect after full Node/CORE completion; not counted.

Locked packages: `npm ci --ignore-scripts --no-audit --no-fund`, 30
packages. Exact isolated full Node with both `LIMINAL_LOCAL_AI_GODOT`
and `LIMINAL_DECIMAL_GODOT` enabled: **1702 tests, 1655 passed, 28
skipped, 19 established Discord Unix-domain `listen EPERM` environment
failures** (message and code counts each 19), zero cancelled, exit 1.
The earlier isolated runtime-memory baseline was 1702/1651/32/19
with the four optional Godot cases not enabled; the current run enabled
those existing cases, no new Node tests, no failure threshold changes,
optional Node loopback tests not enabled. Full suite is not green.
Separate `npm run rehearse` exit 0, actual scripted-offline receipt,
zero cloud cost. Source/headless geometry and UI state only, not native
rendered pixels, visual contrast, accessibility certification, GPU/FPS
benchmark, AAA graphics or stable release evidence. All eight master
phase acceptance gates remain open. No branch/ref, CI dispatch, main
merge or publication initiated.

Raised-guide supplemental source checks: after executor reattachment,
the exact original `eb5cfe4dc5aaf742e7d523146ed4d6ebe3925dd2` working
tree `eafcd70e2f7c6cca4626a67dc582885a232cc869` was reverified clean.
The previously interrupted `python3 editions/godot-3d/test_package_distribution.py`
and `python3 -m unittest discover -s editions/godot/tests -p 'test_contrast_displays.py'`
both ran to completion (16/16 each, exit 0), including existing
distribution asset bounds and test exclusion checks. No source was
modified. This supersedes the interrupted check only; no actual native
build, visual quality/performance or release claim.

### Bounded Security Bureau investigation timeline — source checkpoint (2026-12-27)

Exact source local `2f292e25c94de9de41352b274a9a8109fab2fbdb`, tree
`835d4d6e087bda8499f8efea1c21abc0240b1d12`, detached counterpart
`299197fb3e76a9d12166c9bf0c74cfaef034ef8d`, parent exact
`9f887da639ec46caf0afecad535ad539c858b4ef`. The existing Security Bureau
has a separate explicit recorded investigation timeline read. The original
one-argument counts/IDs response is unchanged. The fixed optional mode
`liminal-harness-security-timeline/1` adds only the same existing sampled IDs,
recorded UTC milliseconds and fixed categories, at most five per category
and 45 overall, from the same validated read-only transaction. No additional
query, arbitrary event lookup, background monitoring, raw payload, identity
projection, database write, network, dispatch or recovery authority. The
renderer strictly requires exact one-to-one correspondence and descending
event ID order, clears on existing scope revocations and does not interpret
recorded time as trusted causality, incident or attack evidence.

Author 20/20 focused source checks (actual SQLite owner denial/void/policy
and private-review refusal, disposable worker revocation and typed additional
fixtures; mounted Station, existing checkpoint and seven recovery regressions).
Independent exact reviewer 13/13 Security conditions + checkpoint and 15/15
additional hostile one-to-one projection/sparse/extra/time/foreign/legacy
mismatch checks, approved source-only. First full run interrupted by executor
reconnection before summary, not counted. Final isolated exact full run
1,707 total / 1,656 pass / 32 opt-in skips / 19 established restricted-host
Discord AF_UNIX listen EPERM failures, all 19 matched the listen syscall and
EPERM code; combined suite not green. Separate offline CORE rehearsal exit 0.
No native/package/physical/live incident or full forensic/recovery evidence.
Existing authorized recovery flows remain separate. No main/ref update,
competing CI or release performed. Master gates remain open; no feature
manifest predicate change in this evidence checkpoint.

### Fixed Retail City Kit geometry inventory — source checkpoint (2026-12-27)

Exact local independently reviewed `e730a743eaab43af68fd4b8945b9cfea1e3b4705`,
tree `ff0dabec99eb88394295db8f394fb12d15fe6a78`, preserved detached
`500c0fe7aa930ea03ea07711b81895123dbe7bdf` on exact parent
`bb13db6d561a0d311e184d5b0c0280e301a1129e` (seven exact changed blob
hashes and tree verified). The existing Godot 3D Retail catalogue adds
a separate explicit **Inspect geometry** action for the existing four
original bundled City Kit assets only. Original hash/length-only Verify
and cached decorative renderer behavior remain. Each inspection rechecks
the exact fixed SHA-256 and size before the existing GLTFDocument loader
generates a temporary passive unattached mesh-only scene. Actual referenced
triangle counts, mesh instance and surface counts, root-local metre AABB
minimum and size (displayed to three decimals) are derived from the
decoded geometry, not copied from declared mesh metadata. The documented
original MIT license is not a general external provenance verification.

Inspection is bounded to 128 nodes, depth 16, 64 surfaces, 30,000 vertices
and 10,000 triangles. Nonfinite/out-of-bound coordinate or transform,
nontriangle surface, inconsistent vertex/index arrays, out-of-range
indices or non-passive node refuse the whole projection. The temporary
scene is freed on success/refusal; no new runtime node, cache mutation,
arbitrary file/asset/network/credential/script access, render insertion,
authority or persistence. Same-size changed and missing raw bytes refuse
even when an existing valid renderer scene is cached. Selection,
subview, close and restart clear the transient display; hidden controls
cannot inspect. The static local geometry dimensions do not measure
GPU, draw calls, performance, screen coverage or collisions.

Final actual Godot 4.8 Linux source focused **6/6 stages**: existing
asset smoke compared actual fresh decoded geometry with independent
existing rendered mesh arrays for all four original models
(3552/1848/516/324 triangles, actual mesh/surface counts and AABB);
physical Retail walk/F and conventional keyboard catalogue with compact
960x600/600x960 checks, explicit selection, subviews, stale callback,
close and separate-process reopen; same-size tamper, actual cached-before-
tamper, and missing raw asset, only in disposable project copies. Actual
bounded helper negative tests covered invalid IDs/classes, excessive
nodes/vertex/triangle limits, nonfinite and out-of-bound transforms.
The mounted tests checked unchanged scene node count, renderer cache,
visitor pose, existing layout and no profile writes from inspection.
3D packaging source 16/16 and strict contrast/export exclusion 16/16,
existing asset bounds/route/collision regressions passed. Independent
review APPROVED exact e730/tree and repeated actual asset source plus
Retail/reopen stages and scope. Native GUI/device/graphics not verified.

Locked dependencies: `npm ci --ignore-scripts --no-audit --no-fund`,
30 packages. First exact full run with optional Godot vectors interrupted
by executor reconnect before summary, not counted. On reconnect exact
source tree reverified; final isolated default `npm test` completed:
**1707 tests, 1656 passed, 32 skipped, 19 established Discord Unix-domain
`listen EPERM` environment failures** (message and code counts each 19),
zero cancelled, exit 1. This matches the preceding exact bb13db source
baseline; no threshold or Node test count changed. Four Godot vector
opt-ins, optional local socket/native/browser fixtures and Windows-only
shell-process-tree case remain skipped in the default full suite.
Separate `npm run rehearse` exit 0, actual scripted-offline receipt,
zero cloud cost. Full suite is not green. This is a bounded candidate
operation for NF-077-1; no manifest predicate changed in this checkpoint.
General secure user asset catalogue/import/export/provenance, cross-edition
parity, native hardware/GPU/FPS/AAA graphics and all broad/master release
gates remain open. No branch/ref, CI dispatch, main merge or release.

### Native Work: bounded draw settling and exact refused frame

On exact PR #227 head `c93e91aee5be7238ba602663e4b5ddc8f6f2f9e8`,
Intel Mac job 161099992408 reached maximized Work run 1, step 1.
The actual two-pass OCR crop was 0.400 by 0.809; both passes reported
zero exact Directory/Traveler witnesses and the fixed `nexus-comfort`
veto. The driver sent exactly one F6 and no subsequent action. Its later
diagnostic 800x450 JPEG (SHA-256
`e8839762b7623aa47f77bfc7e001b1f365351312790b4d483c1f5752297475f1`)
visibly shows the expected World Directory and Traveler focus. That JPEG
was a separate capture after the refused observation, so it does not
establish what the OCR frame showed or prove an OCR recognition defect.

Only native Work now waits 1.5 seconds after each originally authorized
F6 and before its first OCR screenshot. Same foreground process, no held
keys and exact unchanged saved bytes are checked on both sides of the
wait. The actual unique owner-window geometry, independent full/pane
proof and every existing contradictory-label veto remain mandatory.
The previously approved initial complete unchanged-Nexus exception is
unchanged; an incomplete Nexus such as the observed failure cannot
authorize it. No new input replay or post-veto OCR polling is added.
The wait addresses a possible asynchronous native drawing delay; not a
proven diagnosis. When a valid foreground OCR observation refuses, the
failure JPEG is reduced from the exact already-captured PNG, never a
later recapture, and marked `exact-ocr-frame`. No OCR transcript is
printed. The app and default-size native layout are unchanged.

The first local variant passed 88 driver fixtures and Godot headless Work
(209 presses, 8 saves, day 3, including lost-F6 and compact focus). The
executor disconnected before the source was committed, and the candidate
was reconstructed from the exact base and recorded edits. The reconstructed
candidate still requires focused tests and independent review. Native
Intel and Apple results remain unverified on this change.

The exact reconstructed detached candidate `31ae7e67a5e6278c31f8ef6279daa3d233c1f3a3`
was fetched into a fresh Linux checkout. Its 88 driver fixtures and all 114
packaged Mac Python fixtures passed; the actual Godot source Work journey
also passed with 209 presses, eight saves and day three, including lost-F6
and compact focus. An independent source review identified one diagnostic
lifecycle issue: the already-authorized initial complete-Nexus recovery
could report the previous frame if the second F6 or its settling guard
failed before a new capture. Clear the retained OCR diagnostic immediately
before that recovery, without changing the recovery authorization or any
action or acceptance rule. The added regression confirms the second
settling guard failure sends no further key and retains no stale frame.
On this corrected source, all 115 packaged Mac Python fixtures and the
actual source Work journey (209/8/day three plus lost-F6 and compact)
passed again. The directory-draw timing explanation remains a hypothesis;
the native Intel acceptance failure remains unresolved until the actual
packaged run passes. No release or merge is claimed.

### Native Busy: positive route checkpoints before hiring

On the same exact failed Intel packaged job 161099992408, Busy run 1
step 13 sent the hire Return and found no saved profile. The later 800x450
diagnostic shows the World Directory with Traveler focus, not the HR form.
This is evidence of a missing native route/focus proof, not a demonstrated
persistence defect; the first diverging step is unknown. The actual exact
previous-head source Busy rehearsal passed 287 presses, eight saves, two
scripted local requests, both refusal gates, finish/cancel/fire.

The desktop now exposes its existing non-interactive keyboard-focus
caption for the Shared Crew Quarters, Crew Permissions, HR Department,
name, lead and hire controls. It is a real user-visible caption tied to
actual focus, never a hidden test success label. The native Busy rehearsal
alone joins Work in requesting the application's supported maximized
presentation and requires actual owner geometry. During the first hire
sequence, fixed positive same-frame route/focus witnesses are required
before initial navigation, Crew/HR entry, name entry, lead-menu entry,
and the final Hire action. Unknown, weak, duplicate or contradictory OCR,
wrong page/focus/name/lead, or changed foreground/profile refuses without
sending that action. One bounded pre-observation draw interval does not
retry input. The lead popup's two original non-saving selection keys are
unchanged and are not separately visually certified; the exact closed
selected lead and name are verified again before Hire. The original save,
identity, permission, task and dismissal assertions remain unchanged.

Linux source verification on this candidate: 117/117 Mac Python fixtures
passed (including the two Busy guard tests); actual Busy source passed
287 presses, eight saves, two requests and both refusal gates; actual
960x600 compact source route reached the Hire focus caption and stopped
before saving. Actual Work 209/8/day three with lost-F6 and compact,
Crew 302/12 and Traveler 506/16 all passed; contrast source 16/16.
The new checks expose the first unverified route instead of guessing a
persistence fix. They are not proof that native Intel Busy navigation,
the popup, or the previous default-size native layout now works. No
native run, merge, release or live provider call is claimed here.

Independent review of the initial Busy checkpoint identified a narrow
contradiction issue: a full-frame Kit witness could coexist with a
pane-only Moss witness. That source was blocked. The corrected rule vetoes
any differing `Reports to` label in either same-frame pass when an exact
lead is required, including a partial alternate or low-confidence Moss.
The focused Busy fixtures passed with cross-pass replacement and same-pass
alternate lead negatives for both June and Kit. No source hire behavior,
permission, profile expectation or original key sequence was changed.

### Native Chosen: optional exact-frame glyph diagnosis, not acceptance

Fresh Intel job 161099992408 on `c93e91a` again stopped at the first
`long.txt` choice, now classified `band-local-filename-invalid-or-weak-other`.
The reduced later JPEG visibly suggests a selected file, but it does not
provide independent exact filename evidence. All existing exact path,
owner/dialog, selection geometry, depth/color, title and contradiction
rules remain unchanged; the weak/invalid-other refusal still does not
permit a recapture or another Return. Native Chosen is unresolved.

An optional lossless diagnostic is derived from the actual localized OCR
frame only when there is a strong exact synthetic filename witness and a
single weak contrasting view wholly confined within that same glyph box.
The diagnostic-only projection of the exact witness must pass the old
independent selection constraints; it is never used to accept an action.
The crop is inward-clipped to the verified glyph, not the full band or
window; no other file, path, screen area or raw transcript is emitted. If
fixture/path/foreground/dialog or evidence scope is uncertain, no crop is
emitted. The disposable test runner bounds dimensions, pixels and encoded
bytes, validates PNG chunk structure, CRC and exact decompressed image
length, and discards known non-pixel metadata before output. Other formats,
unknown chunks, unrelated geometry or invalid evidence are unavailable.
This does not imply an actual failure will have sufficient diagnostic scope.

Final Linux source validation of the combined Work, Busy, and Chooser
candidate: 119/119 packaged Mac Python fixtures passed, including glyph
privacy, scope, unchanged refusal/recapture and corrected lead-contradiction
checks. Actual Godot source Work 209/8/day three (lost-F6 and compact), Busy
287/8 with two refusal gates plus compact no-save hire focus, Chosen 169/2
with four selections/one cancellation/two refusals, Brought 307/5 with four
selections/one cancellation/two refusals, Keys/restart, and contrast 16/16
passed. The earlier adjacent Crew 302/12 and Traveler 506/16 passed on the
same production focus-caption changes. The added Swift glyph diagnostic
cannot be compiled or executed by this Linux host. Native macOS, the
actual Intel filename and route failures, default small-window coverage,
and public release remain unverified; no merge follows from source tests.

The exact combined repair source was independently reviewed in three
parts (settling/diagnostic recovery lifecycle; Busy route and alternate
lead veto; chooser glyph privacy). The final actual Node source suite on
this narrow PR branch completed 668 tests: 648 passed, one skipped and
19 established Discord socket sandbox failures, all `listen EPERM` in
`test/presence.test.js`; zero canceled. CORE's actual scripted-offline
rehearsal exited zero with zero reported cloud cost. The locked dependency
install ran without lifecycle scripts or audit, using an isolated cache;
an earlier install with the unavailable default cache was not a test run.
This is source evidence, not successful native Swift/Vision or Intel
packaged acceptance. Chosen remains diagnostic-only and Busy adds a
positive pre-hire check rather than asserting the native route is fixed.

### Integrated future source: Intel test repairs without losing roadmap work

The verified future manifest checkpoint
`01bc538c814f9d940bed47b2808d38edfcaa632a` (64/400 narrow Next Frontier
criteria) was combined with the actual new PR #227 source head
`997ff5c36412746f3c1ab9c4566f073d267d3643`. The shared base is
`c93e91aee5be7238ba602663e4b5ddc8f6f2f9e8`. The resulting source tree is
`e89025a6ba1b6b01d6db0385411d217e760240e9`; all seven Mac test/helper
paths match the PR parent byte-for-byte, the Station change is only the
reviewed visible focus-caption/hire-control refactor, and the future
status history is intact with the PR's exact appended evidence. All
other files, including the manifest and execution gates, are unchanged.
Independent source integration review approved those exact parent and
file comparisons.

Actual integrated Linux source checks passed 119/119 Mac Python fixtures,
headless Work 209/8/day three with compact and lost-F6, Busy 287/8 with
both refusal gates plus compact pre-hire no-save, Chosen 169/2 and Brought
307/5 with their original selection counts, and contrast 16/16. Both
mounted Calculator/SUM paths passed their 83-case source rehearsals;
36 City memory stages (including the verified Retail inventory and tamper
cases), seven City navigation stages, the City search persistence/refusal,
and research/operations/broadcast panel checks passed. With both existing
local-AI and decimal actual Godot opt-ins set, the full Node source suite
completed 1,708 tests: 1,661 passed, 28 skipped, 19 established Discord
socket sandbox `listen EPERM` failures (all in `test/presence.test.js`),
zero canceled. CORE scripted-offline rehearsal exited zero. The Godot
calculator oracle's deliberate embedded-NUL case emitted the existing
engine warning, not a script error. Native execution, GPU performance,
live providers and complete phase gates remain unverified. This future
source checkpoint does not alter the PR head or start another CI run.

### Task triage: approval-state records (Electron source)

The existing current-world triage inbox and exact Curtain Archive link
now also accept the fixed recorded `approval` task status. The read uses
the existing transaction, scoped identity, original metadata projection,
1,000-record bound, and oldest-24 visible page sorted by updated time
(with original stable row-ID ties). The renderer rejects nonmonotonic
timestamps. No new schema, IPC endpoint, decision, retry, dispatch, tool
authority, or provider call was added. The interface distinguishes an
approval-state task from an actual pending request; Approval attention
remains the independent request-count view. The link remains one-use,
expires after 60 seconds, and rechecks the exact current row before
presenting existing bounded event evidence.

The actual scripted runner reached an owner-gated write with no file
created; the task remained accessible after 55 newer records and its
Archive contained the actual approval-request receipt. A separate state-
only fixture had no such receipt. The mounted inbox/link issued no
decision or mutation, and a real subsequent denial invalidated the old
link without creating a file. Scope, old filters, sorting, 24-row page,
1,001-record refusal, malformed UTF-8 and invalid finished-time cases
passed. Author focused suites 22/22 plus the additional cap test 1/1;
independent exact review 11/11. Full opt-in Node suite 1,710 tests,
1,663 passed, 28 skipped, 19 established Discord AF_UNIX sandbox
`listen EPERM` failures (all in test/presence.test.js), zero canceled;
CORE scripted-offline rehearsal exited zero with no cloud spend.
Native desktop, Godot parity, and full universal inbox acceptance are
not established by this change. NF089-1 and NF087-1 were already verified;
no new roadmap credit (64/400 narrow, 0/100 broad, Master 0/8).
The exact source remains a future candidate, separate from PR #227.

### Godot 2D Archive: explicit saved-note links (NF-006-1)

The local Archive can read a bounded one-hop graph for an explicitly
selected saved note with no unsaved edits. Exact case-sensitive
`[[Saved note title]]` references form directed outgoing links and
incoming backlinks between existing saved notes; duplicates are folded
per source, self-links are separate, unresolved targets are counted
without exposing their text. This is a literal reference scanner,
not a Markdown/semantic parser, AI-generated relationship, or a shared
cross-edition graph. No file paths, bodies, models, external sources,
new database, permission or writes are involved. It fails without a
partial graph beyond 64 notes, 256 KiB, 128 distinct references, 4,096
occurrences, and unsupported note title/body metadata. The existing
Archive control order remains intact; the new review and Back controls
refuse detached views.

Actual Godot 4.8 mounted local Archive save and reopen stages passed
independently twice. Tests covered exact directed neighbors, repeated
references, distinct unresolved counts, nested/malformed references,
self-links, draft refusal, detached controls, bounds/invalid data and
byte-identical persisted profile on read. The existing Electron memory
CLI-to-Godot import/restart and Godot-to-Electron export source
rehearsal passed. Adjacent mall hub, Chosen (169 presses/2 saves),
Brought (307/5), Keys first/restart, Work (209/8 including compact
and lost-F6), and Busy (287/8 including compact refusal) passed.
The exact packaging test exclusion pair is additive; strict contrast
suite 16/16 and independent final source review passed. The test is
added to the future Godot source workflow, not to the current PR.

Full Node regression completed 1,710 tests with both Godot oracle
opt-ins: 1,663 passed, 28 skipped, 19 established Discord socket
sandbox listen EPERM failures (all in test/presence.test.js), no
cancellations. CORE scripted-offline rehearsal exited zero.
Only NF006-1 changed false to true in the independent manifest review:
65/400 narrow criteria (16.25%), 0/100 full features, 0/8 Master gates;
manifest structural tests 3/3. Evidence source
`89818a3020074a9da0a03069370ece7c28066b0d` (tree
`1d0877c0b6b3c45f31266916cffe19403c6680d1`).
Native graphical/platform devices, accessible rendered presentation,
full personal knowledge graph, other editions and broad release gates
remain unverified. This future source is not a stable release.

### Godot 3D Research Evidence: declared numeric claim comparison (NF-034-1)

The existing physical Research desk and conventional City Directory
Research action now offer an opt-in Compare declared claims subview.
It compares two explicitly supplied snippets, each with one exact
`claim: key|context|unit|decimal-value` declaration. Key, context and
unit must match literally before values are compared. Comparison uses
canonical decimal strings (no binary floating-point rounding), shows
equal, differing supplied values, or not comparable, and includes
line numbers and SHA-256 of the displayed text. Source text remains
session-only; other text is neither exposed in the result nor inferred.
Conflicting supplied claims do not verify a contradiction or truth.
No source fetching, new database, agent execution, or file writes.

Independent review reproduced two defects in the initial source:
Godot's editable TextEdit stripped a lone CR inside a numeric claim
(12 CR 3 became 123), and direct reopen hid retained claim drafts.
The final source uses a read-only authoritative draft before display:
explicit visible Paste source buttons validate clipboard text as
delivered by the OS; valid CRLF becomes LF, lone CR/hidden controls,
oversize, malformed values and display divergence refuse. Typed
append/backspace is validated, native keyboard paste/IME/drop/cut
paths are blocked, and open/close/Back clear claim text and result.
Native clipboard delivery is not established by the headless fixture.
The existing literal Evidence Review and default Retail instance are
preserved. Returning from claim review retains the original literal
draft; closing the overall tool clears it as before.

Actual final Godot 4.8 mounted Research smoke and independent hostile
probe passed: exact long decimal differences, equal normalization,
key/context/unit mismatch, duplicate and invalid declarations, raw
CR/CRLF and exact display hash, rejected direct display mutation,
same-frame keyboard stale-result clear, readonly paste/IME refusal,
compact landscape/portrait and direct reopen wipe. Final physical
Research and conventional Archive-to-Research stages passed, including
unchanged notebook SHA-256 and fresh reopen; adjacent Retail and
Retail-reopen and Operations smoke passed. A broader 36-stage City
memory run crossed source iterations and is not used as exact final
evidence. Exact 3D distribution suite 16/16; existing smoke exclusions
unchanged. Full final opt-in Node suite 1,710 tests, 1,663 passed,
28 skipped, 19 established Discord AF_UNIX sandbox listen EPERM
failures (all test/presence.test.js), zero cancellations; CORE
scripted-offline exited zero. No native rendering or live verification.

Source `ed2753a3e4de850b70a7b5b29684c84fb02b9adf`, exact tree
`d91a8cc13fed620cb5a71f44d2313645135998a0`. Independent manifest
review 3/3: only NF034-1 false→true, row Missing→Partially implemented
for this actual bounded functionality; all other criteria and Master
roadmap gates unchanged. Now 66/400 narrow criteria (16.5%), 0/100
complete features and 0/8 complete Master phases. General semantic
research contradiction detection, verified provenance, cross-edition
parity, native usability and release gates remain open.

### Optional worker Ollama free-memory admission (NF-056-1)

An existing worker Ollama provider can now carry an optional exact
whole-number minimum `minFreeMiB` (1–16,777,216) via Command Mode,
the canonical desktop/API provider configuration, and CLI
`--on-worker any|NAME --min-worker-free-mib N`. Default absent
keeps existing scheduling. An opted-in job waits for its exact pinned
or any eligible model worker with a fresh authenticated reported OS
free-memory snapshot (at most 10 seconds by monotonic time, bounded
against the advertised total). Missing, malformed, stale, impossible,
retired, revoked or future-clock observations cannot satisfy the floor.
Each new lease consumes the observation, so a further constrained
lease needs a new valid heartbeat. No new timer, service, credentials,
provider route, model installation, memory reservation or worker
authority; the coordinator-only floor is not sent in model payloads.
The worker reports floored MiB and the Relay display labels the last
reported amount. Reported OS memory is not measured fit, actual free
GPU memory, or a guarantee. The UI refuses an unavailable pinned
draft rather than silently falling back; explicit selection can change
routes. Profile and inert backup round trips preserve the floor.

Independent review found and reproduced three concrete issues in
initial source revisions: callback cancellation could send and replace
a terminal row, an abandoned persisted lease could still send, and
a later reply could be accepted despite a lost terminal receipt.
These were corrected. The new guarded path rechecks authenticated
link, model, slot, task/provider, employment/tool policy and exact
current authorized context. It rechecks the same sample, job/queue
identity, persisted reservation, authority and monotonic deadline
after callbacks and wire serialization; conditional SQL protects
queued/leased identity and terminal receipt. No sent frame is made
on a refused pre-egress reservation. A post-egress stale reply or
failed exact terminal update is rejected, never emitted as done.
A resource-constrained retry is recorded only after its exact actual
queue update, not before. Existing unguarded worker behavior remains
separate. No claim of atomic cross-process external execution or
ability to recall an already sent request.

Final actual authenticated localhost TLS synthetic peer/runner tests
and mounted Command Mode passed 10/10; independent 10/10 plus
original cancellation, pre-egress persisted abandonment and
post-egress stale-receipt probes. Cases include no/low/invalid/stale
report, wrong model, pinned selection, one-use fresh sample, Stop,
external cancel/policy change, real recovery and substituted rows,
callback/SQL/serialization cancellation, expired post-store deadline,
no false done or retry, CLI/profile and backup unarmed. No live model,
remote device or paid inference was contacted. Final related suites
69/69, full opt-in Node 1,720 tests with 1,673 passed, 28 skipped,
19 established Discord AF_UNIX sandbox listen EPERM failures
(all test/presence.test.js), zero cancellations. CORE scripted-offline
rehearsal exited zero. The final manifest structural suite passed
3/3 independently; only NF056-1 was credited: 67/400 narrow
criteria (16.75%), 0/100 completed features, 0/8 Master phases.
Source `c0216d516e880be861a4f3f0a9e1ef8fa004b88b` exact tree
`9da1a347cdd10bd679207c64ca1f5cfbee72660f`; broader CPU/GPU/device
scheduling, live inference, native client parity and measured resource
fit remain open. Source staging is not a release.

### Opt-in daily recorded project activity summary (NF-007-1)

The existing Automation Plant has a deterministic new
`daily-recorded-activity` template (schedule 07:00 local time,
off until explicit reviewed arm) and `activity-summary` station.
It counts retained task creations and terminal done/failed/cancelled
records for the previous UTC calendar day of the immutable workflow
run start, within the selected project only. A delayed approval
does not shift the report to a later day's activity. The receipt
is retained in the existing workflow_steps/run history, not
archived into project memory by default. No AI provider, task
dispatch, file access, OS activity capture, or new scheduler/database.
These are recorded task counts, not computer activity, time at work
or proof of live inference. A zero is a real retained-data zero;
unavailable data cannot masquerade as one.

The read operates inside the existing workflow transaction. It
bounds the unindexed world task scan at 50,000 rows and matching
daily records at 1,000. Invalid selected-project status/timestamp
metadata fails the whole read; foreign rows are not projected.
Exact UTC half-open boundaries prevent double counting. No
labels, goals, results, provider output or other project data are
included. The distinct existing agent-based daily-digest template
and plugin template allowlist remain unchanged. CLI creation works
without an agent, and status prints the actual retained report.

The conventional Automation Plant now permits the dedicated local
summary template and its standalone reports even with no active
agent. Existing approval gates remain accessible in the same state.
Independent review found detached old Turn on could arm a workflow
and a detached project selector could change the next visible
form's hidden project. Final Plant actions and draft events require
the actual attached current panel, world, route, operation and
selected workflow/run, with inert ancestors refused. The dedicated
form uses its current displayed project/name rather than a shared
hidden draft; ordinary template creation also reads its actual
current controls. Former delete confirmation clears on navigation.
The exact initial repros were independently rerun and refused.

Actual source tests: five new tests passed, including real SQLite
UTC boundaries, invalid and cap failures, project isolation,
disabled default and separate arm, due/missed scheduling, Stop and
Resume, disarming, delayed approval, persistence, CLI report and
mounted no-agent real scheduled receipt. Detached cross-project
input/creation/arm/run/schedule/trigger/save/remove/delete controls
cannot mutate current records. Related 72/72; independent 46/46
plus separate original hostile mounted regressions. Full source
regression with both actual Godot oracles: 1,725 tests, 1,678 passed,
28 skipped, 19 established Discord AF_UNIX sandbox listen EPERM
failures (all test/presence.test.js), zero cancellations; CORE
scripted-offline rehearsal exited zero. Manifest 3/3 independent:
only NF007-1 false→true and row Missing→Partially implemented;
68/400 narrow criteria (17%), 0/100 complete features, 0/8 Master
gates unchanged. Exact source
`da78e36bbf11069c206878184095d39c4847c3ae`, tree
`29892a423d7493ebdc0333350f2ab3b3b7168fc4`.
OS capture, general activity history/semantic summary, full
cross-edition parity and native/performance/release gates remain open.

### Next Frontier NF061 — reviewed owner-local apartment furniture exchange

The Station desktop Layout Studio and existing physical Residences open the
same Personal apartment floorplan, using the four actual saved housing
alcoves. Two distinct furnishings can be exchanged through a local explicit
preview and apply. The existing housing.db remains authoritative and one
existing Undo restores both; the mall map consumes the same saved slots.
No employee home assignment, separate ownership, path/collision change, AI,
network, files outside the existing store or new privileges are involved.

The existing native layout review session binds a one-use 60-second ticket
to the exact pair, canonical layout and bounded retained history, current
world/organization/store identity, pause and generation. The renderer
refuses stale detached, pending, malformed, inert and changed selection
controls; the writer checks the exact reviewed state again. Independent
review reproduced ignored SQLite writes yielding false success; final
swap-only transaction now verifies both persisted layout and exact
appended/trimmed history after the existing replace, then checks scope
before committing. Both ignored update and ignored history insert fixtures
roll back the entire exchange. This is not a defense against arbitrary
malicious same-process or same-user database access.

Exact corrected source `a0e36156892aec745728de7e3cfa485860b2a607`, tree
`a3143b4cbcff85b5e5f3d2cbe369645f4121c269`: author 19/19 targeted
actual SQLite, mounted app/map, native main/preload boundary fixture,
scope, lease, stale two-writer, physical alias, Stop/Resume, cross-world,
ignored-write, history trim, reopen and one undo tests; independent 15/15
after correction. Prior baseline opt-ins (Godot Local AI/decimal) full
1,730 tests, 1,683 passed, 28 skipped, 19 established Discord AF_UNIX
sandbox listen EPERM failures, no cancellations. CORE scripted-offline
rehearsal exited zero.

An expanded run enabling additional disposable IPv4 and Godot
civilization fixtures had 1,730 tests, 1,707 passes, 3 skipped and 20
failures (the same 19 AF_UNIX plus one optional 3D census smoke).
The actual 3D census largest-roster viewport failure at
`test/civilization-report.test.js:54` (panel y165+452, inaccessible
Close crew roster and Review civilization census) was separately
reproduced on the exact previous source `7cec155358a215d4eaf4bd2773fa8f5ca8f92cd5`:
same fixture, Godot 4.8, same font-cache setup, 1/2 passed, same failure.
No Godot source file changed for this apartment slice; the inherited
optional viewport issue remains unresolved, thresholds unchanged. The
native Electron executable was not available and native RSS was not run;
the optional real Unix socket Docker fixture remains off. No native
platform, separate apartment ownership, full catalog, 3D or cross-edition
parity claim. Only NF061-1 is newly verified: 69/400 narrow criteria
(17.25%), 0/100 complete features, Master 0/8 gates unchanged.

### Compact 3D Crew roster viewport regression — verified source correction (2026-12-27)

This separate correction addresses the inherited optional Civilization smoke
failure recorded immediately above, not the Electron apartment feature. On
exact corrected apartment tree `a3143b4cbcff85b5e5f3d2cbe369645f4121c269`
(local `a67dae8679ac51e3937d52ec049093c2b69ba191`, remote
`a0e36156892aec745728de7e3cfa485860b2a607`), actual Godot 4.8 Linux
reproduced `test/civilization-report.test.js:54`: 1/2 passed, all 16 maximum
wide identity rows had a roster rectangle at (20,165) size (440,452),
ending at y617 in the existing 960x600 viewport. Close crew roster and
Review civilization census were outside it. Temporary diagnostic-only
instrumentation in the disposable checkout (restored byte-for-byte) found
231 px for the nine-line full identity label at 16 px, 60 px for the item
list, and 159 px for five 31 px action rows plus four gaps. The first two
existing action minimum widths (171 and 109) fit together within 440 px.

The real source correction only groups Choose crew roster and Next identity
in a single horizontal equal-expanding row, saving one 32 px vertical row
without changing text, font, list height, global HUD position, viewport,
callbacks, trust boundary, identities, census report or explicit relative
keyboard focus ring. Existing largest-roster geometry assertions remain
unchanged. The fixture adds 600x960 portrait and 960x600 landscape resize
assertions for full selected name/profession/ID text, full label/list and
all six control bounds and exact focus cycle. No viewport, font, test
timeout, provider or release gate was relaxed.

Exact independently approved local source `2c7340bb72469015499f4157a9590eb91c966d72`
(tree `59a811e47d98f79e1660fc6fcccfb58f2e8bfe11`) is preserved detached
as `668eec879bc5c7e0256a2a86fe121f3df9dba4d1` on the corrected apartment
source parent. Actual combined staging source `b754f1985c5fc56bdf6e137bd654a523b6e48913`
(tree `c2377dd02883c8aed376347ceeee0014ba6659f6`) has exact parents
`4529e15db35a6286eec72da5d0fd418e0d7e807c` (apartment evidence/manifest)
and the reviewed correction. Only `editions/godot-3d/archive.gd` and
`editions/godot-3d/smoke_city_census.gd` changed, both byte-identical to
the correction parent. Existing apartment documentation and manifest are
unchanged. Independent reviewer approved source and reproduced the actual
integrated optional Civilization CLI-to-both-Godot fixture: **2/2** passed.

Author actual source regressions all exit 0: optional Civilization 2/2,
3D City real route and persistence, navigation/search/persistence/refusal
(7 stages), overview (2), atmosphere (4) including retained detail lifetime,
and actual Electron+Godot 2D exported Crew Quarters portraits. Separate
external temporary Fontconfig cache was used; profile invariants and exact
existing parser/chooser checks remain. The corrected view is tested in
headless source, not native GUI or on physical hardware.

Final isolated expanded full suite on exact combined source enabled
`LIMINAL_LOCAL_AI_GODOT`, `LIMINAL_DECIMAL_GODOT`,
`LIMINAL_CIVILIZATION_GODOT`, and disposable IPv4 fixture-only opt-ins
`LIMINAL_TEST_LOOPBACK=1`, `LIMINAL_TEST_LOCAL_DOCKER_TCP=1`,
`LIMINAL_TEST_HOME_ASSISTANT_TCP=1`; native Electron and Unix Docker
fixture remained off. **1730 tests, 1708 passed, 3 skipped, 19 established
Discord Unix-domain `listen EPERM` environment failures** (message and
code counts each 19), zero cancelled, exit 1. This is exactly one recovered
passing fixture versus the previous expanded 1707/3/20 result; no other
failure or threshold change. Actual 81 decimal, 59 catalog, 86 estimator
cross-edition vectors included. CORE offline rehearsal exit 0, zero cloud
cost. The suite is not fully green. No native, GPU/FPS, live provider,
release or complete feature claim. Narrow criteria remain 69/400 (17.25%),
complete features 0/100 and Master phase gates 0/8. No new credit, branch,
CI, main merge or release was initiated by this source preflight.

### Native Work: make the actual offline Nexus check label clear

Exact PR #227 head `997ff5c36412746f3c1ab9c4566f073d267d3643`,
Intel job 161154624708 failed at Work run 1 step 1 after exactly
one F6. Maximized owner crop 0.400 × 0.809 passed geometry. The full
and pane OCR both found zero Directory/Traveler witnesses, and only
`nexus-comfort` as a fixed veto. The newly preserved **same OCR frame**
800 × 450 JPEG (SHA-256
`3bb9915e41df137d6cb09277b568ea72751e1f8c0156ad3300faec20ee8da2bc`)
shows the actual unchanged Nexus, both district/title and the controls
Comfort and display and Offline sample check (not AI). It is not a
later screenshot. The expected second exact Nexus witness was missed
in both passes; the precise Vision recognition cause and why native
F6 had not changed the view are not established. No navigation
or other action was repeated.

The real Nexus control is now titled **Offline scripted sample check**
without punctuation. Immediately underneath, the separate visible
notice, tooltip and accessibility description explicitly say **Uses
scripted samples, not AI.** The button's original offline fixture
preview and approval path are unchanged. The native full-frame
unchanged-Nexus positive proof now requires the new exact label; the
old label is rejected, including as a hard foreign-label veto. Both
old and new labels veto a non-Nexus route. No alternate matching,
confidence relaxation, geometry change, new input replay or recovery
after an incomplete/ambiguous Nexus is authorized. The previously
approved single non-saving F6 recovery still requires the original
complete unchanged initial Nexus proof, foreground and unmodified
disposable profile. This targets a plausible missed text witness, not
a demonstrated native fix.

Verified locally: 94 driver fixtures passed, including exact new
label, clipped/old/foreign labels, no repeat on partial evidence and
existing one bounded recovery. Actual headless Godot Work passed
209 presses, eight saves, day 3, including lost-F6 and compact focus.
The new source stage asserts the actual visible Nexus label and
non-focusable accessible notice fit the scroll area, opens the real
offline preview and returns unchanged to Nexus without saving.
The native contrast route fixture uses its exact new caption; native
Mac Vision and graphical contrast execution remain unverified here.

### Combined PR #227 Work, Busy and Chosen evidence correction (source preflight)

The exact narrow Work source `cb90ebee6eb2d7504239c1899c4c48761d08900c`
was combined with the exact independently reviewed Busy diagnostic source
`226b39e8622cd05f5d5c89ce634230a524a3fec1`, both based on the prior real
PR head `997ff5c36412746f3c1ab9c4566f073d267d3643`. The actual detached
merge `2e88ab9e6bda26ec47309b9d17788e511b9b1c77` retains both parents and
all three Busy blobs, including the single additive CI fixture invocation.
The previously used Busy later-route foreign-label list did not recognize
the changed real Nexus sample caption. The Busy correction now rejects
both old and new exact labels in either OCR pass, even at low confidence,
for every later Busy proof state; shared initial Nexus/Directory proof
uses the corrected Work rule. Fixed diagnostic counts, categories, bounded
geometry and malformed data refusal add no raw OCR text or action authority.
No screenshot/query/key/retry is added by those diagnostics. The same
original exact owner frame, focus and save/refusal boundaries remain.

The independently reviewed Chosen readiness diagnostic source
`72e9af09a15c7bba79d025bc9f4022f69d85f435` was then combined as the actual
second parent of detached `ff48268b3a3096486bf6b798f5bc339d48018dc7`
(tree `479595dae7840e4cca1c0c10da5c4f5e6dcb2e9f`). Two Chosen files are
byte-identical to that parent; shared test file is the exact disjoint
three-way union with the Work tests. Chosen readiness diagnostics use only
fixed categories and booleans from already captured observations; no new
OS query/capture/action or accepted path. The original positive readiness,
exact fixture path/focus/filename, and selection/close/profile verification
are unchanged. Independent exact combined source review approved these
boundaries. In particular, the Chosen Intel readiness failure is still
unresolved: diagnostic-only, not authorization for a blind retry or an
assertion of native success.

Independent 113 conflicting-label probes across Busy states and both OCR
passes (including weak/zero confidence and exact Hire witnesses), shared
Directory/Nexus and unrecognized private OCR omission passed. Exact local
Linux source verification: **124/124 packaged Mac Python fixtures** and
**26/26 contrast fixtures** passed. Actual Godot 4.8 headless source
journeys all exited 0: Work 209 presses, eight saves, day three and
lost-F6, compact focus and real Nexus sample preview/Back with no save;
Busy 287 presses, eight saves, two requests, two refusals, one finished,
one cancelled, one fired and compact focus; Chosen 169 presses, two saves,
four selections, one cancellation, two refusals; Brought 307 presses, five
saves, four selections, one cancellation, two refusals; Keys source and
restart. External temporary Fontconfig cache kept generated font files out
of disposable profile assertions. These are actual source journeys and
synthetic Mac observer/driver checks, not native Vision/AppKit/Swift or
packaged OS/window manager behavior.

`npm ci --ignore-scripts --no-audit --no-fund` installed 29 pinned
packages. Exact full Node regression: **668 tests, 648 passed, 1 skipped,
19 established restricted-host Discord Unix-domain `listen EPERM`
failures** (message/code counts each 19), zero cancelled, exit 1. CORE
scripted offline rehearsal exit 0, zero cloud cost. No failure threshold
changed; suite is not fully green. Native contrast rendering is still
unverified. No branch/ref, CI dispatch, main merge, signing or publication
was performed in this source-only preflight. Fresh hosted checks against
an authorized exact current PR head remain necessary.

### Exact PR #227 Work/Busy/Chosen source synchronization into Master staging

The current staging checkpoint `d21bb42126bea479c53aad35abff8005adff5db9`
(tree `b55f61008de91679c8e8ee341c5a74a4fd16bda2`) and the actual new
PR #227 head `da49c533bb8ae6a150638513dd3a2d797b3248c0`
(tree `17df95788133eecb3b5a60ae460cee523876322d`) were merged into a
separate detached source checkpoint `ec60b994607228097f5bb1111ef9e59d6feb5afb`
(tree `1b4d1c18224efe4a5253544f0bc4b37ada8f5ff9`). The actual two remote
parents and common prior PR head `997ff5c36412746f3c1ab9c4566f073d267d3643`
are retained. Only 12 paths changed. The sole status-doc conflict was
resolved by preserving every byte of the staging history (878347 bytes)
and appending the second parent's exact new 6043-byte status suffix. Nine
Mac test/helper/evidence/contrast paths are byte-identical to PR #227;
workflow adds only the exact Busy diagnostic fixture invocation, retaining
all previous staging gates. Godot 2D Station receives only the reviewed
new **Offline scripted sample check** label, visible adjacent explanation,
accessibility description and tooltip. No other product source, roadmap
criterion, Master gate, or previous review/test path changed. Independent
source review approved exact local `fdd458cd2112adb8f3f409b2d652bca2be7234bf`
and the byte-identical detached tree. This does not change the official PR
or its independent current hosted checks.

An executor reconnect interrupted the initial test launch before a
completed test result; it is not counted. Actual resumed Linux/Godot 4.8
source verification on the exact merged tree: **124/124** packaged Mac
Python fixtures, **26/26** contrast fixtures; Work209 presses/eight saves/
day three including lost-F6, compact focus and real Nexus sample preview
then Back with no save; Busy287 presses/eight saves/two requests/two
refusals/one finished/one cancelled/one fired and compact focus; Chosen169
presses/two saves/four selections/one cancellation/two refusals; Brought307
presses/five saves/four selections/one cancellation/two refusals; Keys
source and restart; all exit 0. The corrected optional Civilization
CLI-to-both-Godot census fixture independently retained **2/2** pass on
this combined source. External temporary Fontconfig cache protected
profile-file assertions; the physical dependency directory was copied
from the byte-identical package lock and verified source checkpoint.

Final isolated expanded full suite with `LIMINAL_LOCAL_AI_GODOT`,
`LIMINAL_DECIMAL_GODOT`, `LIMINAL_CIVILIZATION_GODOT`,
`LIMINAL_TEST_LOOPBACK=1`, `LIMINAL_TEST_LOCAL_DOCKER_TCP=1`, and
`LIMINAL_TEST_HOME_ASSISTANT_TCP=1`: **1730 tests, 1708 passed, 3 skipped,
19 established restricted-host Discord Unix-domain `listen EPERM`
failures** (message and code counts each 19), zero cancelled, exit 1.
This exactly matches the preceding staged expanded baseline. Native
Electron RSS, Unix Docker and Windows-only process-tree fixtures remain
skipped; no native device, live connector/provider or release validation
is implied. CORE scripted-offline rehearsal exit 0, zero cloud cost.
No failure threshold changed and full suite is not green. Chosen Intel
readiness remains diagnostic-only, and actual native Work/Busy/Vision/
AppKit/window-manager behavior remains unverified on this staging tree.
The separate official PR's hosted validation proceeds independently.
Narrow roadmap status remains 69/400 (17.25%), complete features 0/100,
Master phase gates 0/8. No new predicate, reference update, CI dispatch,
main merge, signing or release was initiated by this source synchronization.

### Next Frontier NF074 — exact session-local PCM WAV trim

The existing Electron Dream Radio settings now include an optional local
WAV clip editor. Actual user-selected canonical RIFF PCM16 mono/stereo
8–48 kHz samples, at most 4 MiB with no extra chunks, can be losslessly
cropped by exact half-open frame interval. The separately reviewed
in-memory result has the original sample representation and a fixed
neutral WAV File name/type, with no source metadata copied and no
changes to the original file. An explicit one-use add puts that exact
clip into the same existing session radio queue. It starts no playback,
creates no second player, and does not interrupt current playback.
There is no audio generation, network, filesystem write, microphone,
external model, recording, project export or new authorization.

The current attached settings/route/world/operation guard and exact
station token invalidate old, copied, inert and stale controls,
including a station or world A→B→A switch and Stop/Resume. One temporary
actual File/Blob read is permitted per shared radio until it settles,
even after a canceled or remounted view. Sixteen generated copies and
32 MiB across stations are bounded separately from the existing local
queue; refusal does not clear unrelated tracks. No automatic save or
persistence is implied. Ordinary Dream Radio playback is unchanged.

Independently reviewed exact standalone source
`e5c70da503f98912a515dc7889b78c45b6984515`, tree
`744b824c51719c9f6a3dceef89eddea3e6624303`: author 17/17 focused
(12 existing radio, 4 strict byte/format/queue tests, 1 actual mounted
settings sample/File/Blob queue); independent 17/17 plus 1,216 exact
inert byte crops and hostile stale/buffer/player/queue checks.
True clean source integration
`bcd9963997cd81e86c4474688966db644adfc975`, tree
`7f1e6f0f9041dd3eed27d366743ef15b862e4c37`, actual parents
`7f4a80a614bbe4117b31249cafc239cb51111e06` and the standalone source,
all six changed source/test blobs byte-exact second parent. Combined
50/50 focused audio, settings, display, presentation, lightweight and
Finder tests passed.

Exact integrated expanded full suite using prior local AI, decimal,
civilization Godot 4.8 and disposable IPv4 loopback/Docker/Home Assistant
opt-ins: 1,735 tests, 1,713 passed, 3 skipped, 19 established restricted-host
Discord Unix-domain listen EPERM failures (message/code counts 19 each),
zero cancellations, exit 1. Five additional passing cases over prior
expanded 1,730/1,708 with unchanged known failures/skips and no new
failures; actual Godot census passed. CORE scripted-offline rehearsal
exit 0, zero cloud charge. Native Electron RSS, Unix Docker and
Windows-only process tree remained skipped. Native audio output, native
app/graphics, advanced editing/recording, persistent export, measured
performance and Godot audio-editor parity are not established.
Only NF074-1 becomes verified: 70/400 narrow criteria (17.5%), 0/100
complete features, Master 0/8 unchanged. No branch, CI or release change.

### Next Frontier NF038 — bounded supplied-study screening

Godot 3D's existing Research Local Evidence Review now has a separately
opened supplied-study screening tool, from both the explorable Research
desk and conventional city directory. The user supplies 2–6 study text
bodies in one strict <=32 KiB plain-text packet with a review topic,
literal inclusion term and optional exclusion term. Actual deterministic
case-insensitive line screening classifies all supplied labels as
included/excluded/ambiguous/no-match; the disclosed rule also reports
all-supplied and unique-body counts. Exact normalized duplicate bodies
retain their individual labels/citations but do not inflate unique
classification totals. Each body has an actual SHA-256 and byte/line
counts, plus exact bounded first matching-line excerpts with body-relative
line/column citations and matching-line counts for both terms.

The existing strict explicit-paste draft component is reused; no new
automatic clipboard operation, source retrieval, network, file, database,
model, permission or persistence was added. Stale focus/edit/route/close
controls clear or refuse private results, including Back/Escape/reopen,
and the older hidden literal draft is cleared when entering the new
tool. Existing literal evidence and declared-claim comparison are
retained; Retail does not obtain screening authority. The result is
a preliminary offline screening of supplied text, not verified
publication sources, comprehensive literature coverage, credibility,
agreement, scientific conclusions, or a complete literature review.
See `docs/frontier/SUPPLIED_STUDY_SCREENING.md`.

Independently reviewed exact standalone source
`104109acf6d0cc6b1f86c1195ac5282a7eaa0953`, tree
`ce0c3d7d0ef34fc501b8cc756d1ca40b3a367430`, parent
`7f4a80a614bbe4117b31249cafc239cb51111e06`: author and independent
actual Godot 4.8 dedicated Research smoke passed (all classes, exact
hash/excerpt, duplicates, CRLF/control/Unicode/32 KiB boundaries,
stale focus and close, portrait and landscape). Author full City Memory
wrapper exit 0 with 36 successful City stage markers, Research,
Operations and Broadcast panel checks, and no script errors; strict
export inventory assertion 1/1. True clean integrated source
`2026b6ade6783e8a471dee73822fb745a78ed14c`, tree
`4c45bf0d5ad383575a7428388c494cf70cae6e9c`, actual parents
`ac8013a327133c9b5a0d24ff06f8308c30f19cbe` and the standalone source;
six changed paths byte-identical second parent, all prior audio/source
and gates preserved. Integrated full City Memory wrapper again exit 0,
36 stage markers plus Research/Operations/Broadcast checks, no script
errors, including actual physical and conventional Research screening,
previous claim/research, Retail and restarted process. Expanded Node
`LIMINAL_LOCAL_AI_GODOT`, `LIMINAL_DECIMAL_GODOT`,
`LIMINAL_CIVILIZATION_GODOT`, local loopback/Docker TCP/Home Assistant
TCP fixture opt-ins: **1735 tests, 1713 passed, 3 skipped, 19 existing
restricted-host Discord AF_UNIX listen EPERM failures** (message and
code counts each 19; zero cancelled, exit 1); exact preceding baseline.
CORE rehearsal exit 0. No native/UI-device, paid or live provider
operation, complete review, persistent review or other-edition parity
verified. Only NF038-1 receives narrow source credit: 71/400 (17.75%),
broad 0/100 and Master 0/8 unchanged. No remote ref, hosted CI,
main merge, signing or release from this detached workstream.

### Next Frontier NF088 — retained task-report interactive checklist

The existing Electron Command Mode task board offers an explicit
**Review checklist** action for the exact selected completed task's
retained reply when the whole report uses `liminal-checklist/1` and
`end-checklist` markers, strict LF-only bounded plain-text labels
(1–20, <=240 UTF-8 bytes each, <=8 KiB packet). The original report
remains untouched and visible. The optional viewer marks/reverts local
review selections, counts labels marked, resets and closes without
treating labels or marks as instructions, actual task completion,
verified facts, approval, permissions, earned experience, or an
independent provenance guarantee. No network, provider, tool, clipboard,
filesystem, database, task status, approval or execution operation is
added by the viewer. Scope is exact selected task and current world,
route, operation and mounted generation; stale/detached/inert/refresh/
Stop controls cannot act, and a newly entered world requires explicit
task selection. See `docs/frontier/RETAINED_TASK_CHECKLIST.md`.

Initial source `01aec32f2348419ee4c58b06468569c3754ae929`, tree
`f9163f815b74de78e14af6ca22f93abd65f2db19`, actual parent
`e3756fa28b39e6038412851801a5e5d9113a52da`, was independently blocked
for accepting visually ignorable Unicode and obvious markup/scheme
patterns. Corrected exact source
`36fd0e3db2dea405fea07f0fcd449690d111e201`, tree
`7d1f73bcccbc7d64509ede8511b2aa596b2a7efa`, actual parent `01aec32f2348419ee4c58b06468569c3754ae929`, rejects
Unicode Default_Ignorable_Code_Point, category C, mark-only labels,
obvious Markdown and URI-scheme patterns. Remaining accepted strings
are literal plain-text labels, not a universal confusable/URL classifier.
Author 11/11 focused checklist, Command board/UI and triage tests:
actual injected provider fixture through real Runner, two exact
completed replies persisted across SQLite close/reopen, mounted marks
and reset/close, malformed/duplicates/truncation/inert/world/route/
refresh/Stop/foreign identity refusal, unchanged task/event/approval/
tool-call snapshots and no viewer IPC. Independent reviewer approved
corrected exact source with 9/9 focused, all 4,174 Unicode default-
ignorable code points refused in both singleton and duplicate packets
(8,348 cases), 18 syntax negatives, visible multilingual controls and
20 valid packets.

Exact expanded Node suite with local AI, decimal, civilization Godot
4.8 and disposable IPv4 loopback/Docker/Home Assistant TCP fixture
opt-ins: first run externally interrupted by cloud executor reset
without a summary after 1,035 log lines, no completion asserted;
reattached, exact unchanged default-concurrency retry completed
**1737 tests, 1715 passed, 3 skipped, 19 established restricted-host
Discord AF_UNIX listen EPERM failures** (all failure locations
`test/presence.test.js`; message/code counts 19 each; zero cancelled,
exit 1). Two added passing tests, same preceding 1735/1713 baseline
failures/skips. Native Electron RSS, Unix Docker and Windows-only
process tree remain skipped. CORE scripted-offline rehearsal exit 0,
zero cloud charge. No live external provider or device-service request, native desktop or
Godot checklist parity claimed; loopback traffic was test fixtures only. Broader persistent/interactive
artifacts and live inference remain open. Only NF088-1 changes:
72/400 narrow (18%), broad 0/100 and Master 0/8 unchanged. No branch,
hosted CI, main merge, signing or release by this detached workstream.

### Next Frontier NF090 — contextual model routing dry run

The existing Electron Executive HQ Model Research Laboratory now
evaluates actual current configured employee model revisions against an
owner-selected review policy. It excludes scripted/non-AI candidates,
incompatible configured route boundaries, unsafe or unspecified labels,
unknown mandatory privacy/tool/context evidence, and unknown or
over-limit manual cost estimates when an exact optional cap is supplied.
A fixed reason code describes each exclusion. Exact integer 10^-12
dollar units distinguish equal, over, zero and unknown manual estimates
without floating-point approximation. The first eligible candidate in
the existing presentation order is identified for **owner review only**,
not selected for execution. A loopback address is not proof of private
on-device processing. No model/worker is queried, dispatched, selected
or changed, no fallback executes, no credential value or raw endpoint
is newly disclosed, and no permission/billing guarantee is made. The
legacy three-field model comparison, result ordering and output remain
unchanged. No additional backend or IPC capability was introduced.

The contextual request binds actual current configurations in one
read-only SQLite snapshot with the existing unique physical Harness
identity and scope. Its exact version/world, input, result/admissions
and review recommendation are verified in the mounted HQ panel before
display. Edited inputs or selection, world/route/Finder changes, refresh
and Stop/Resume revoke held results, including a failed pause. Detached
fields cannot alter a newer review. This is a session-only preliminary
policy review, not live model capability, privacy, availability, context,
latency, actual billing or production runtime routing.

Initial exact source `cb8db9abe1bf18809c27261bc2d518034e76d0fa`,
tree `9c689f0a2ca5fa536b5e8bef81529418406d2935`, parent
`09b89ac9ca47f29c99baf273e69534ae24ee9b1a`, authored focused
8/8. Independent direct local HarnessHub review reproduced a getter
that could change the requested strict route to an unexpected value,
yielding an incorrect review recommendation even though execution
authorization was still false. Corrected exact child
`0a0ac6a9895be448775bd3478db3a61f5148fce1`, tree
`8e6a4d6e3df863160c2675e972a8f7804a18ac28` independently approved,
focused 9/9. The new contextual-only boundary rejects Proxy objects,
accessors, non-enumerable/extra/symbol keys, invalid prototypes and
non-dense arrays; a branded frozen exact data snapshot is copied
before any world callback or SQLite operation and enum validation
fails closed. Thirty-four hostile envelopes through actual direct
HarnessHub plus direct model comparison refused with zero getter/
Proxy trap invocations, world callbacks or DB transactions; a
legitimate scope callback mutating the original caller data could not
relax the immutable strict policy. The previous source/legacy
comparison and actual mounted route tests remained intact. These are
direct local input robustness tests, not a demonstrated native
transport exploit. See `docs/frontier/CONTEXTUAL_ROUTING_REVIEW.md`.

Exact expanded Node regression with the same local AI, decimal,
civilization Godot4.8 plus disposable IPv4 loopback/Docker/Home Assistant
TCP fixture opt-ins: first run externally interrupted by cloud executor
reset after 403 output lines, with no summary or CORE result. Exact
default-concurrency retry **1740 tests, 1717 passed, 3 skipped, 20 failed**:
19 established restricted-host Discord AF_UNIX listen EPERM plus one
unchanged 2D civilization subprocess timed out at its existing
30-second limit (null process exit status after engine banner, test
elapsed 34.85s, no script assertion). CORE exit 0. Exact isolated
civilization fixture then passed 2/2 (both editions actual journey,
9.35s total); Godot and census sources/tests were unchanged. Final exact
same expanded selection with `--test-concurrency=2` (no changed test,
threshold, or disabled coverage) completed **1740 tests, 1718 passed,
3 skipped, 19 established restricted-host Discord AF_UNIX listen
EPERM failures** (message and code counts each 19, all in presence
fixture, zero cancelled, exit 1). CORE exit 0; three new passing tests
over 1737/1715 prior expanded baseline. Full duration 475.7s. Full
suite is not green; native Electron RSS, Unix Docker and Windows-only
process tree remain skipped. No native graphical, live provider,
actual billing, privacy/capability proof, runtime fallback or Godot
routing parity verified. Only NF090-1 changes: narrow evidence
73/400 (18.25%), broad 0/100 and Master phase gates 0/8 unchanged.
No branch update, hosted CI, main merge, signing or release from
this detached source workstream.

### Next Frontier NF096 — deterministic scheduled project proposal drafts

The existing Automation Plant daily project proposal review template,
also accessible with no active agents and through the CLI, creates
a fixed review-only workflow that starts off until separately armed.
It reuses the validated previous-UTC-day task activity read scoped to
the selected project and immutable run start (50,000 world rows,
1,000 matching rows maximum, no task bodies, identities, results or
errors projected). At least two retained failed terminal task rows
in the window generates a deterministic proposed reliability follow-up
review title/objective, exact count and window; otherwise a no-proposal
receipt skips approval. No root-cause conclusion, actual work quality
or live AI initiation is inferred. A real existing approval checkpoint
records owner acceptance/refusal of the proposal draft only. No project,
task, employee assignment, provider dispatch, tool, spending, external
connection, new permission, database or memory archive is created.
The ordinary fixed graph is manual or daily only; event/interval
triggers, free-form run input and graph changes are refused. Existing
Stop/Resume, separate arm, pending gate, cancellation, routine retention
and missed-run semantics are preserved. See
`docs/frontier/DAILY_PROJECT_PROPOSAL.md`.

Initial standalone `33516509051b748047bb20581653b09045c9c05b`, tree
`cfe5d983f8db571d00c3efdea56827c9a1dac5e1`, parent
`09b89ac9ca47f29c99baf273e69534ae24ee9b1a`, was independently blocked
for a public manual entry accepting a forged schedule label and late
mounted run reply selecting an obsolete review. Corrected approved
`aa35306a69a601ff728633850c657e1952523b48`, tree
`44da639aefd9ca21199481b651e656377496102d`, actual parent the initial
standalone, requires a strict own-data manual no-input envelope; only
the existing actual due scheduler creates the scheduled receipt.
Proposal-specific condition and approval validate the complete
canonical retained output (run day, bounded count, fixed YES/NO
framing), never a generic substring or supplied task text.
Real disposable same-user SQLite corrupted output fixtures fail closed
before gate or refuse approval; deny/cancel remains available.
No protection against arbitrary same-user canonical database rewriting
or authenticity of the original failure count is claimed. Attached
route/world/operation and selected-workflow/run continuations suppress
late save, arm, manual-start, inspect and decision replies without
replaying or undoing an already authorized action.

Corrected standalone author 69/69 related proposal/summary/scheduler/
Plant/graph/recovery/backup tests; independent 26/26 with 30 hostile
direct starts, ten malformed receipt negatives, zero traps and no
unapproved run/event/clock mutation, actual due scheduling, corrupted
approval refusal and mounted held-reply ABA checks. True clean
integrated exact `efb041b23fca13c7b73d4f49ead1e0372a1482d5`, tree
`3e5c9c1f1461d2b40092445fa238111086300905`, actual ordered parents
`ee87a4fab8d8275f948e9ad0b694f7d039a849d8` and the corrected standalone.
All 12 changed paths byte-identical reviewed second parent; independent
integration review approved both-parent union, earlier Model Lab,
app, previous manifest and Master gates unchanged. Exact combined
78/78 focused including previous Model Lab and Treasury.

Exact expanded full `node --test --test-concurrency=2 "test/*.test.*"`
with prior local AI, decimal, civilization Godot 4.8 and disposable
IPv4 loopback/Docker/Home Assistant TCP fixture opt-ins and isolated
Fontconfig: **1745 tests, 1723 passed, 3 skipped, 19 established
restricted-host Discord AF_UNIX listen EPERM failures** (all failure
locations `test/presence.test.js`; message/code each 19, zero
cancelled, exit 1). Five additional passing tests over previous
1740/1718 baseline, unchanged failures/skips. Native Electron RSS,
Unix Docker and Windows-only process tree remain skipped. CORE
scripted-offline rehearsal exit 0, zero cloud charge. No live
inference/device integration, native platform accessibility/performance,
full autonomous AI-agent proposal or Godot parity established.
Only NF096-1 receives narrow source credit: 74/400 (18.5%), broad
0/100 and Master 0/8 unchanged. No branch, hosted CI, main merge,
signing or release by this detached workstream.

### Native Work and Busy: distinguish the three actual Nexus visual roles

Exact PR #227 head `da49c533bb8ae6a150638513dd3a2d797b3248c0`,
Intel native job 161203952610: Work step 1 after its first F6 again
refused (both passes zero Directory/Traveler witnesses, both exact
Nexus-control vetoes now recognized). Its exact OCR frame
SHA-256 `009230e7ed6f60db981e4d8b4e597f84a927ab7ab8aec4c30a8449df4c99c11b`
shows the unchanged Nexus. Busy refused its initial Nexus observation
before any navigation. Its separate exact OCR-frame SHA-256
`d565de36b33b66f643b7eabaca03535a19cf6e10ab4ffc2e28bbf2483bcde8a8`
and fixed diagnostic establish the actual distinction: the world picker,
panel heading, and painted map sign are three physically present labels
that normalized to 01 The Nexus. Native Busy full OCR counted 2/3 (two
confident of three); the pane counted 2/2 and recognized both controls
1/1 in both passes, but full proof refused duplicate-nexus. This is a
real ambiguous visual vocabulary, not evidence of a Vision defect.
The Work driver's precise initial F6 delivery/render delay remains
unestablished; neither run repeated an action after the refusal.

The production panel heading is now **Nexus station**, the painted map
sign is **01 NEXUS**, and the picker remains **01 The Nexus**. This
changes presentation only: the atlas id, number, name, short name,
click target, routes, accessibility map identity and saved profile
records are unchanged. At the map's 11 and 12 pixel font sizes,
measured Godot 4.8 fallback-font caption widths shrink from 75/82 px to
52/56 px; same text paint, color, background, border and size rules
remain. These are local font measurements, not native rendered
contrast or pixel-spacing evidence.

The shared Work/Busy initial Nexus proof now requires four distinct
unique exact full-frame labels: picker, new heading, Comfort and
display, and Offline scripted sample check. Each must lie in the
actual owner-window right pane, meet the original confidence, be
ordered and co-located. Either same-frame pass vetoes any duplicate
of any of the four, even a low-confidence duplicate or one outside
the owner pane. No old three-witness or duplicate-title allowance
remains. The full frame alone must be complete; pane-only or stitched
positive proofs are refused. Cross-pass positions, foreign/modal
and focus vetoes, ownership, unchanged saved bytes and the original
bounded positive-only, non-saving initial Work F6 recovery remain.
The unique new heading is also a hard foreign veto on all non-Nexus
Work and Busy states; ordinary picker/map captions may be present
on other legitimate views. No new keys, replay, or recovery after
partial/ambiguous evidence are authorized. Busy uses the same proof
and reports only fixed witnesses, not raw OCR.

Final local tests: 104 Work/Busy native-driver fixtures passed, actual
headless Work 209 presses/eight saves/day 3 including lost-F6, compact
and no-save Nexus preview/Back; actual Busy 287 presses/eight saves,
hiring, requests, refusals, completion, cancellation and dismissal
with compact focus; Mall hub and 53/53 confirmed pointer clicks
(seven wheel turns, no asked-twice) passed. The actual painted map
regression now asserts the distinct sign on its own plate; its Godot
script parses headlessly. Updated native screen-reader expectation
reflects the new heading, not a change in the canonical arrival
announcement. Native map rendering/contrast, screen-reader execution,
Mac Vision and native keyboard delivery are not verified here.

### Combined native source-repair preflight (Work, Busy, Chosen)

The actual isolated source merge combines exact independently reviewed
Work/Busy `528c48016e0f068ec232057091f2ba81070cd238` and corrected
Chosen `6e4432b0a77c5311714627fc7ae1c6bd97c7232b`, each descended
from the same native PR #227 head `da49c533bb8ae6a150638513dd3a2d797b3248c0`.
The detached merged source is `889b66a82778dca52b51479c6a8b9c25d6199c5d`,
tree `f607fa2712889b836f66b9afef83d5b1631d748b`. Only the
shared Mac journey test file needed an automatic disjoint hunk union;
all remaining changed paths are exact parent blobs. Both parent diffs
are whitespace-clean; independent combined source review approved.
The reviewed corrections and underlying native failure evidence remain
in the existing history and MACOS_CHOOSER_EVIDENCE.md. No change to
the actual fixture content/coverage or native acceptance matrix was
introduced beyond the reviewed parent changes.

Exact combined local source validation (Godot 4.8, Node 24.24.0):
147/147 Mac helper unit fixtures (`test_*macos*.py`), 579/579 generic
packaged expectation fixtures, 26/26 contrast fixtures and the actual
headless stopped-clock/focus contrast diagnostic passed. These are
separate fixture groups; they do not represent native operating-system
test counts. Actual source Work ran 209 presses/eight saves/day 3,
including lost-F6 reproduction, compact focus and no-save Nexus sample
preview/Back. Busy ran 287 presses/eight saves, two requests, two
refusals, one finish, one cancellation, one dismissal and compact focus.
The execution transport disconnected during the first Chosen rehearsal;
that interrupted run is not counted. After reattaching the same clean
exact source tree, Chosen passed 169 presses/two saves/four choices/one
cancel/two refusals and the seven-line harbor.py count; Brought passed
307 presses/five saves/four choices/one cancel/two refusals and the
expected retained writes/import/room. Keys passed first launch and
restart with exact saved focus and light settings. Mall hub passed and
Mall pointer passed 53/53 confirmed clicks, seven wheel turns and zero
asked twice. No native system chooser, Vision, Swift compilation,
screen-reader output, native rendered contrast or OS keyboard delivery
is claimed from these headless source checks.

Full exact Node source regression at concurrency two: 668 tests,
648 passed, one skipped, 19 failures, zero cancellations. All 19
failures are the established sandbox AF_UNIX Discord presence fixture
bind restriction (`listen EPERM`, matching error/code counts);
the full suite is not green. CORE rehearsal exited zero. No test gate,
threshold or permission was weakened. No live ref, hosted CI dispatch,
main merge, release or native success is claimed by this source-only
preflight. New exact-head hosted validation and remaining native
release gates are still necessary.

### Native source synchronization into the verified future staging

The official PR #227 fresh head
`2c728b0b50e294b772896e3cbc0e352fe76dad60` has now been synchronized
in an isolated source merge with the actual roadmap staging
`32671bd6c08e69bdc3019e3f2b995283b777f49b`. The preserved detached
source union is `40d2c2f940c46aa0cf83307d0fd0121589383a4b`, tree
`2fb7079fffc0b4888c427711d0c885926e1583b0`, actual ordered parents
as above. Independent exact source review approved. The only shared
production change is the single Nexus heading expression in the
existing future station script; all 15 other non-document changes
are byte-exact official parent blobs. The sole documentation conflict
preserves all 907118 bytes of first-parent status plus the 6414-byte
official-only appendix. The earlier future implementation, strict
tests, feature manifest and uploaded Master acceptance gates are
otherwise unchanged. No new roadmap predicate is claimed: 74/400
narrow Next Frontier predicates (18.5%), broad 0/100 and Master 0/8.

Exact integrated headless source checks passed: 148/148 Mac helper
fixtures (including the existing additional future fixture),
579/579 generic packaged expectations, 26/26 contrast fixtures and
actual stopped-clock/focus diagnostic. Actual Godot Work passed
209 presses/eight saves/day 3 with lost-F6, compact focus and
no-save Nexus preview/Back. Busy passed 287 presses/eight saves,
two requests, two refusals, one finish, one cancellation and one
dismissal with compact focus. Chosen passed 169 presses/two saves,
four choices, one cancellation, two refusals and seven retained
harbor.py lines; Brought passed 307 presses/five saves, four choices,
one cancellation, two refusals and expected write/import/room
records. Keys passed first and restart; Mall hub and pointer passed
53/53 confirmed clicks, seven wheel turns and zero asked twice.

The initial expanded full test was interrupted by an execution
workspace reset, which removed the complete checkout/logs; no result
from it was counted. The exact detached source was fetched again,
the tree verified and lockfile-pinned dependencies reinstalled with
scripts disabled. Exact same full selection and fixture options at
concurrency two then completed: 1745 tests, 1723 passed, three skipped,
19 established Discord presence AF_UNIX `listen EPERM` failures
(matching error/code counts), zero cancellations. CORE exited zero.
No test gate or threshold was changed. The full suite is still not
green in this environment. These results are source/headless and
local fixture evidence, not native macOS, native screen-reader,
Vision/Swift, native render, live provider, device or release evidence.
No live reference, CI dispatch, main merge or release was performed
by this future-source integration.

### Next Frontier NF-079 — local WAV render queue (bounded source slice)

Exact independently reviewed source `283e35e56503ca3b5eaf94a51b905d883fa753f2`
(tree `a5caf38b3f405a5ef6a7dc993972aa828573c222`) is now integrated as
`a6e9be73ec37903e53a9a06dbaa24cea28c3cda4`
(tree `656f3d5dfd81a1b5403064816c30f82e66b63263`), actual ordered parents
`9a6d4f827cf64a1fa33aee06066c55a2cb7580aa` and the reviewed source above.
The merge was conflict-free, all seven WAV source paths byte-exact from
the second parent and all prior Mac changes and validation gates preserved.

Settings → Dream Radio → Local WAV clip editor now permits 1–4 unique
smaller whole-frame intervals for a user-selected bounded canonical PCM16
WAV, renders exact bytes serially on separate timer turns with truthful
per-job receipts, cancels pending work and discards uncommitted previews,
and explicitly adds all rendered copies atomically into the existing radio
queue. Existing single-clip flow, active player and other tracks are retained;
no autoplay, original modification, media generation, network, provider,
file export, persistence, microphone or second player. One unsettled read per
radio, 4 MiB source, 16 MiB preview bytes, existing generated queue cap
16 clips/32 MiB. Independent review identified and corrected fluctuating
Proxy batch length (now one bounded own-data snapshot) and actual cinematic
Resume Employee Orientation → Skip stale approval (now synchronous cover
revocation). Real mounted source tests exercised held read, pending job,
cancel, failure, exact copied bytes, capacity and stale routes; only inert
synthetic PCM test bytes were used. Browser Proxy traps in arbitrary
same-process code are not a sandbox boundary.

Combined exact source focused radio/arrival/persisted settings **29/29**,
CORE rehearsal exited zero (scripted offline, cloudUsd0). First expanded
concurrency-two run was interrupted by external executor reconnect after 97
observed log lines, with no final result. Retry recovered exact tree and
completed identical selection and six opt-in fixture settings:
**1748 tests, 1726 passed, 3 skipped, 19 established Discord presence
AF_UNIX listen EPERM failures**, matching error/code counts and all in
`test/presence.test.js`, zero cancellations, exit one. Prior exact
1745/1723/3/19 baseline thus gains three passing checks, no additional
failure. Native Chromium RSS, disposable Unix Docker and Windows process-tree
tests remain skipped. Full source suite is not green in this environment;
no native audio device, media provider, general durable render queue,
file export/restart recovery, native platform, resource benchmark or Godot
parity is claimed.

Only NF-079-1 now verified, row Missing → Partially implemented. Explicit
Next Frontier criteria **75/400 (18.75%)**, full features **0/100**; all
399 other predicates and Master Roadmap gates unchanged (**0/8 full**).
No main merge, release, CI dispatch or live reference update performed by
this source integration.

### Next Frontier NF-029 — retained model answer comparison arena (bounded source slice)

The independently reviewed exact source is
`15e787a87aadd572a102ad314de9f34fd2c6e6ec` (tree
`6d21d617ab28d9a663c53fa3c52f936d0fc7897f`), descended from the
verified prior staging `f78f7915103e1f08219ab4635b984286d51cdb14`.
The initial new source `c24fef617b154ffd6d260bec23e208ae899a4b2a`
and chronology correction `bf63edcea01a8b050b4ce61e26c088d4a53e23e4`
are retained in its actual history.

Executive HQ → Model Research Laboratory → Open retained answer arena
uses the existing current-world Harness. Explicitly select a project and
two to four distinct employees' retained completed root task records
with identical title and goal. A single bounded read rechecks the exact
selection and immutable revision, one dispatch and returned model step,
canonical created/running/done evidence, task/result/message/usage
concordance and absence of private/business context, tools, delegation,
extra attempts and contextual messages. The owner supplies an independent
bounded expected answer; byte-exact equality, lengths, digests, recorded
provider/model attribution and reported or estimated step usage are
displayed. Scripted results are explicitly not AI. The system message
body is not fetched; answer and goal text, provider configuration and
credentials are not exposed in this view. No new provider call, task,
approval, persistent score, XP, permission, storage or runtime.

Initial independent review reproduced an impossible retained done event
timestamp at zero that the original proof accepted. Corrected producer
bounds now require nondecreasing evidence event times in ID order,
created event at or after task creation, returned model step at or
before recorded finish, and finish at or before terminal event. Actual
Runner equal-millisecond and increasing clock tests pass, hostile
reversed/zero/invalid time records fail closed. No tolerance is invented
for clock rollback; this checks consistency, not authenticity against
arbitrary same-user database forgery or measured benchmark time.

Independent review also reproduced a retained result/expected answer
surviving an actual same-HQ idle Palm Court cover then wake. Both real
idle and orientation covers now synchronously clear the existing Model
Lab review scope with prior unrelated scrubs preserved. Actual mounted
completed and held comparisons are revoked before Palm Court wake,
as well as delayed orientation preferences returning after HQ opens
and actual cover/Skip. Fresh explicit review still works. Project,
selection, expected text, refresh, Finder, Stop/Resume, world ABA and
detached controls refuse stale replies. No provider or record mutation
occurs during comparison. Author actual focused 27/27; independent
final reviewed 28/28 including adjacent model/routing, audio, screensaver
and cinematic regressions.

Expanded exact source regression at concurrency two with the same six
fixture-only opt-ins completed **1753 tests, 1731 passed, three skipped,
19 established Discord presence AF_UNIX listen EPERM failures**, matching
error/code counts, zero cancellation, CORE exit zero. The prior exact
1748/1726/3/19 baseline gains five passing checks with no new failures.
The full source suite is still not green in this environment. Actual
Runner results include explicitly scripted local and injected adapter
fixtures; there is no live model inference claim. Same retained title
and goal do not guarantee identical system prompts or model versions;
this is exact historical output equality, not a measured controlled
benchmark, verified model ability, provider latency/cost or native/Godot
parity evidence.

Only NF-029-1 now verified; its prior Partially implemented classification
is unchanged, along with all other 399 predicates. Next Frontier narrow
**76/400 (19%)**, broad **0/100** and uploaded Master **0/8** full gates.
No live ref, CI dispatch, main merge or release performed by this slice.

### Screen-reader train rehearsal: preserve the exact unordered assertion

On official PR #227 head `2c728b0b50e294b772896e3cbc0e352fe76dad60`,
Godot export job 161244908097 failed the actual X11 rehearsal after
two trains at once, although the runner heard both exact expected
announcements: `Arrived at The Nexus. June arrived at ETERNAL TRANSIT.`
and `Nexus station`. The original fixture explicitly permits these
simultaneous messages in either order, but sorted only the actual
sequence before comparison. The former numeric heading sorted
before Arrived; the new alphabetic heading sorts after it. This is a
deterministic assertion mismatch, not proof of a screen-reader
delivery-order defect.

The comparator sorts both exact sequences, preserving message
strings, counts, rejection of extras/duplicates/omissions, the
unchanged observation interval, and all 84 existing screen assertions.
No product source, pause, replay, accessibility event lifecycle or
native acceptance requirement changed.

Earlier detached candidate `ec9d247f8dd655c69ee3506777e80bc667e0588b`
with identical comparator and two regression methods passed source
tests; the attempted official ref update returned an unknown error
and did not change the ref. This separate source-only equivalent
places those same two methods in the existing accessibility
`test_saved_work_told.py` unit suite, already registered before
both real native X11 stages. The workflow is byte-for-byte unchanged.
The existing suite now discovers 15 tests (13 original plus both
new), exercises both exact permutations and all train cases, and
rejects missing, duplicate, extra, wrong-case/whitespace, old-heading
and intermediate-stop messages.

Verified locally on this source-only candidate: 132/132 packaged Mac
helper fixtures, 579/579 generic packaged expectations and 83/83
accessibility/packaging/clipboard/release fixtures (794 executions,
all passed), including the existing registered 15/15 accessibility
suite. Registration guard confirmed exact comparator blob
`e64da876d62bdbb19bf93c4fd78992540dfb20af` equals the earlier
candidate and the unchanged workflow invokes the existing suite and
both actual X11 screens. On the earlier test-only candidate, the
same product tree passed actual headless Work, Busy, Chosen, Mall
hub and pointer regressions. There are no product changes between
these two test candidates. Local Xvfb, xvfb-run and xdotool remain
unavailable, so no fresh native X11 or Mac acceptance claim follows.
All hosted release checks must still run and pass on the exact
official head before merge.

### Future source synchronization: official unordered accessibility assertion

Integrated the exact official source-only correction
`0dc4a4477612d3ae6538a65fb44dba55adbe9c59` into prior future staging
`246d06b33d037b5d3c8a81e881fd33a7d4f20979` as the detached genuine
two-parent commit `bc68d130c284e8aeae06a8720bed6780ddb36509`
(tree `fd3dc2b622724ddb6882b0d7f95f93edec6a29ce`). Authenticated
comparison found the actual common parent `2c728b0b50e294b772896e3cbc0e352fe76dad60`
and exactly three official incoming paths. The two test blobs are
byte-identical to the official second parent, and the status document
retains the exact future first-parent bytes plus the official
second-only added section. The local test checkout overlays those
three paths onto the exact future tree
`42ce28d9302a6eff7ac23955b27c5de9b4776e3d`; it does not claim the
local synthetic commit is true remote ancestry. The remote merge was
created with actual ordered parent SHAs and verified to contain both
ancestors. Independent review approved that exact union. Product,
workflow, feature manifest, prior source and Master gates are
unchanged.

Exact combined local verification: existing 15-test registered
accessibility suite discovers the 13 original and both new
regressions; future workflow byte-identical, both actual native X11
stages unchanged. 132 packaged Mac helper, 579 generic packaged
expectation, 88 accessibility/packaging/clipboard/release tests
(799 executions) passed. Actual headless Godot Work 209 presses,
eight saves/day 3 (lost F6, compact and real no-save Nexus preview),
Busy 287 presses/eight saves (compact, actual hire, refusals,
completion, cancellation and dismissal), Chosen 169 presses/two
saves/four selections/one cancel/two refusals, Mall hub and 53/53
pointer clicks (seven wheel turns, zero asked-twice) passed.

The default Node selection first completed 1753 total, 1702 pass,
32 skips and 19 established Discord Unix-domain failures, CORE
exit 0. This was not equivalent to the prior expanded opt-in
baseline. A separate exact rerun, Node 24.24 and Godot 4.8,
`node --test --test-concurrency=2 "test/*.test.*"`, used all six
previous opt-ins: `LIMINAL_LOCAL_AI_GODOT`, `LIMINAL_DECIMAL_GODOT`,
`LIMINAL_CIVILIZATION_GODOT` to the real local Godot; disposable
IPv4-only `LIMINAL_TEST_LOOPBACK=1`, `LIMINAL_TEST_LOCAL_DOCKER_TCP=1`,
`LIMINAL_TEST_HOME_ASSISTANT_TCP=1`; Unix Docker and native Electron
RSS off; external Fontconfig cache outside all fixture profiles.
**1753 total, 1731 passed, 3 skipped, 19 established restricted-host
Discord AF_UNIX listen EPERM failures** (all locations
`test/presence.test.js`, message and code counts each 19, zero
cancelled, exit 1), exactly the prior expanded baseline. CORE
scripted-offline rehearsal exit 0. Not a green full suite or native
release result.

Separate pre-existing future-only accessibility source guard blocker:
`screen_reader_x11_smoke.unnamed_inputs` throws
"local_ai_catalog_fit.gd: an input is made in a way this check cannot follow"
on both exact original future tree and this merged source; same
unchanged product blob `e74ca0bae344aeedcfa62b38002ab886bfa0c7de`.
The control is a member-assigned OptionButton with an explicit name;
its constructor does not fit the source checker's recognized form.
A broader static count found eight such constructor-pattern misses
across local_ai_catalog_fit (1), portable_counts_link (2), station (3)
and time_history_link (2). This does not establish absent accessible
names. Preserve the guard and audit the product/control accessibility
separately; no loosening, bypass or product change in this sync.
Actual X11 tools are unavailable locally. Native screen reader,
Mac, Windows and complete release validation remain outstanding.
No new narrow/broad criterion or release-readiness credit and no
remote ref or CI action in this staging synchronization.

### Godot named-input construction guard correction (2026-12-27)

Verified future source-only correction for the pre-existing source
checker incompatibility recorded immediately above. Approved source
`2c1ce25bcd3ac1a6b2f2841de4428ea53459a9cb`,
tree `d3baae9d66c055aaf1e8c085dd456dddd39a17ee`, changes exactly six
2D member-assigned input constructions to conventional locally named
construction and assignment, and normalizes two existing local LineEdit
constructor/name/placeholder assignments. Existing literal accessible
names, member references, focus, secret URL fields, input bounds and
handlers remain the same. Three shared scripts are mirrored
byte-for-byte in 3D to retain the existing exact parity checks.
The 3D station and the static scanner are untouched.

Exact integrated detached source
`513336e8e3bad3366de35933c12812dcf9d951e6`,
tree `a705023cb8355d7af11b69b194cacea4bcac758a`, is a clean true
two-parent merge of verified staging
`e2ce55aaa3084f4eca16cc3d4bdfb65dff18c663` and approved correction above,
with common ancestor `246d06b33d037b5d3c8a81e881fd33a7d4f20979`.
Local exact tree test commit
`5b7102517de3970be154e0a769d04c892159823f` has both actual parents.
Seven changed source paths versus staging, each byte-identical to the
approved correction; existing future accessibility tests/docs and all
other files remain unchanged. Independent review approved the exact
union. Actual unchanged `screen_reader_x11_smoke.unnamed_inputs` on
all Godot2D source returns an empty list, and the registered
`test_saved_work_told.py` suite passes 15/15. The prior failure was a
constructor syntax recognition issue, not proof of absent names.

Actual Godot 4.8 headless integrated verification: 2D manual hardware
review and local inventory, 3D inventory read/reopen; 59 local catalog
and 86 estimator cross-edition vectors plus strict raw catalog reader;
City Directory normal/tampered refusal and 79 portable layout parity
vectors; 21 portable counts parity vectors and 2D review/reopen/invalid;
Time Tracker historical review/reopen 34 vectors each in both editions;
packaged keyboard probe/first/restart. Existing isolated private
workforce and Time Tracker report link fixtures pass mounted read,
one-use and stale paths in both editions: workforce 13 synthetic plus
two native-source mocked cases per edition, Time Tracker 15 synthetic
plus three native-source mocked cases per edition. Loopback fixture
servers were disposable; no real provider or daemon was contacted and
no actual native confirmation window was used.

Exact expanded full source test selection on Node 24.24/Godot 4.8 with
locked dependencies installed using
`npm ci --ignore-scripts --no-audit --no-fund`, same six opt-ins as
the immediately preceding expanded baseline, external Fontconfig cache,
`node --test --test-concurrency=2 "test/*.test.*"`: 1753 tests,
1731 passed, 3 skipped, 19 established restricted-host Discord AF_UNIX
listen EPERM failures, zero cancelled, exit 1. All 19 failing locations
were `test/presence.test.js`; independent message/code counts each 19.
Skipped Unix Docker fixture, pinned native Electron Chromium RSS fixture
and Windows-only shell test. CORE scripted-offline rehearsal exit 0,
zero cloud cost. Expanded baseline is exactly unchanged, not a green
full suite or native release result.

Native X11 display and xdotool/Xvfb are absent here. Actual X11
accessibility desktop, assistive-technology behavior, native Apple/
Windows packaging and release qualification remain unverified. This is
a narrow pre-existing guard correction, not a new acceptance milestone:
Next Frontier remains 76/400 narrow (19%), 0/100 broad, Master 0/8.
No new authority, permission, test weakening, manifest credit, remote
ref, CI or release action.

### Original Blender City Kit validation receipt (NF-076-1)

Actual independent source approval: `8d890ed1b4a78ab7dd104869bf799436d5d44fbf`
(tree `24ea83d964b615db8d6357ff9c888d11756f24bb`) based on `246d06b`.
True independently reviewed integrated source checkpoint
`b8700e8df53b67cf2d1c5169a4ba3bd2267a6f1b` (tree
`ca74a061f9ca0c5156eeea027100763b17eea316`) has ordered parents
`a5a9d3b4eac33315a87f59610b99ab3b4d017cfe` and `8d890ed1b4a78ab7dd104869bf799436d5d44fbf`;
common ancestor `246d06b`. All 13 changed blobs match the reviewed Blender
source exactly. Existing original asset bytes, accessibility/Mac source,
other test gates and manifest were unchanged in this merge. The Godot
workflow only appends the mounted receipt wrapper.

Trusted developer Blender command now optionally emits one bounded canonical
stdout-only `CITY_KIT_BLENDER_RECEIPT` once the existing original asset and
actual bpy editable/clean reimport checks succeed. Four fixed original IDs,
Blender version, GLB byte length/hash, material names, triangle counts and
micrometre bounds reflect actual inspected data. Existing Retail City Kit desk
adds explicit Paste Blender receipt, validating strict 8192-byte canonical
supplied data, fresh fixed original byte pins and passive decoded geometry.
Per-asset match/mismatch/unavailable; no raw receipt display or retained data,
new file picker, arbitrary process execution, network, permission, state or
asset mutation. Legacy Verify/Inspect remain distinct. This is an unsigned
receipt comparison, not proof the supplied text was produced by Blender or that
a user's .blend was authenticated. Headless clipboard unavailable refusal is
observed; mounted fixtures enter the same guarded handler. No native clipboard,
GPU/visual performance, generalized user asset import, application Blender
launch or Electron/Godot 2D parity is established.

Actual Linux Blender 4.3.2 and Godot 4.8 combined-tree wrapper
`python3 editions/godot-3d/smoke-blender-receipt.py /usr/local/bin/godot --blender /usr/bin/blender`
passed fresh original fixture byte equality, legacy mode, two corrupt
original-kit disposable checks nonzero/no receipt and all four mounted receipt
stages (normal/restart/cache-tamper/missing). Exact original geometry scope
independently passed previous source inspection. Actual Retail Share all six
stages + reopen/refusal and Expedition all four + reopen/lifecycle, 24+48
forward/reverse sectors passed. Inherited stale fixture hard-coded tab counts
reproduced the identical earlier failure on exact parent `246d06b`; corrected
fixtures assert each actual sequential focus, including pre-existing Inspect,
then Share/Expedition, and the new receipt after Recovery. No prior layout,
collision, document, decision, or actual interaction assertions were weakened.
The first combined run disconnected after completed Blender/Share/Expedition;
retained logs proved those stages. No incomplete City or full evidence counted.
Reattached exact same tree, retried unfinished City Memory wrapper: exit 0,
36 actual mounted City Memory stage markers plus Research/Operations/Broadcast.

Exact expanded Node 24.24/Godot4.8 full source selection with matching locked
node_modules, six established opt-ins, external Fontconfig cache and
`node --test --test-concurrency=2 'test/*.test.*'`: 1753 tests, 1731 passed,
3 skipped, 19 established restricted-host `test/presence.test.js` Discord
AF_UNIX listen EPERM only, zero cancelled, exit 1. Both error-message and code
counts 19, unchanged immediately preceding expanded baseline. CORE scripted
offline rehearsal exit 0/zero cloud cost. This is not a green full suite,
native release or live integration result. Narrow manifest advances only
NF-076-1; NF-076 remains Partially implemented, 77/400 (19.25%), broad 0/100,
Master 0/8 unchanged. The exact GDScript test path is permitted only for this
criterion, with structural negative cases; no general evidence bypass.
No branch/ref, CI, main merge or release action in this checkpoint.

### Next Frontier NF-068 — manual appearance reconciliation (bounded source slice)

Exact independently reviewed source `6e46392787713f44972031638c8b4f95bdd7e79c`
(tree `3e06e6e4ca082384228ef5cb29cd48f6820d03b5`) extends the previous
verified staging `fc09a6962e844c421e7380c5f666c1cf193ab6bf`. Comfort and
display now compares an explicitly supplied common appearance export,
another profile's export, and this profile's actual canonical saved
appearance. Each of the thirteen fixed palette fields (including absent
district override) is reconciled independently; same-field conflicts refuse
the entire merge, unchanged/no-op results issue no write ticket. A separate
one-use Apply changes only appearance in the existing display store. The
existing bounded physical file snapshot is rechecked immediately before
the existing atomic replacement, and canonical actual post-write readback
is required before publishing the new view. Unrelated preference settings,
named library, desktop pins and power-profile state remain unchanged.
Actual two independent disposable saved profiles reconcile disjoint edits
in both directions and reopen with matching appearance. Strict data-only
inputs, scope/file/time/expiry/replay/ignored writes and drift fail closed.
Actual mounted Settings and source-level native main/frame/world tests
exercise conflict/no-op, changed values, held/old review, Stop/Resume,
Finder, route, Palm Court and real Orientation modal cover/uncover.

The common baseline is supplied by the owner, not authenticated as a
shared ancestor. This is manual opt-in synchronization of a non-sensitive
state subset, not general file/profile sync, a network/device discovery
service, an automatic merge protocol or a cross-process transaction or
tamper-proof boundary. No physical-device, background/encrypted transfer,
network, provider, new authority, native graphical or Godot parity proof
is claimed.

Author focused **35/35** including unchanged display/power/radio/cinematic/
retained arena regressions; independent exact review passed **25+5**
focused checks and eight additional hostile direct probes, including
expiry/clock rollback/alias/postrename drift with no false publication.
First expanded run returned exit one with known Discord tail, but a
subsequent cloud executor reset lost the complete log before summary could
be inspected: no counts or complete result are asserted from it. Recovered
the exact preserved source and reinstalled locked dependencies with
scripts disabled. Full retry on the identical six fixture opt-ins and
concurrency two returned **1758 tests, 1736 passed, 3 skipped, 19 established
Discord AF_UNIX listen EPERM failures**, all in `test/presence.test.js`
with matching message/code counts, zero cancellations, exit one. CORE
rehearsal exited zero (scripted offline, cloudUsd0). Prior 1753/1731/3/19
baseline gains five passing checks; no new failure. Native Electron
Chromium RSS, disposable Unix Docker and Windows process-tree tests
remain skipped. No full-green suite, native, live-device/provider or
stable release claim.

Only NF-068-1 is now verified; row remains Partially implemented.
Next Frontier **78/400 (19.5%)** narrow criteria, **0/100** full features;
all other 399 predicates and Master Roadmap **0/8 full** gates unchanged.
No main merge, live reference update, CI dispatch or release was performed
by this source work.

### Owner-mediated retained agent handoff (NF-092-1) and high-detail Atrium source

Actual independently approved handoff source
`7f139d8554ea81066c1191ad6f7493def79f4750` (tree
`2d2e38c2a4dd010b2d9ec5fee0ca0c2b0273998f`) and separately approved original
Atrium high-detail surface source `03dad787b32c56462468b6c4498953b32c4aa1fb`
(tree `582df38903d2642c3597b92441a5ce7eb9990d02`) were integrated using
these actual ordered parents in detached source
`40a1fe3ab88f5dfadd496b53cf912170fae16095`, tree
`00ffaaab1114900916fd6ce4b175383cf11e268c`, common ancestor
`9374ec524ee0c0e8344c46d54ed58b4e977f43d2`. All eight changed graphics
paths exactly match their source parent; no conflicting handoff changes,
workflow/manifest/Master changes or invented ancestry in this source merge.

The existing Command Mode can explicitly deliver one actual retained recent
single-turn root answer to a distinct active employee in the same project.
The owner sees the exact quote, source, recipient and fixed local route, then
can approve through Cancel-default native dialog source. Exact one-use scope,
physical Harness, source evidence, recipient employment/config revision and
bounded durable reservation are rechecked. Only configured fixed numeric
loopback Ollama or a labelled one-turn text-only scripted recipient qualifies.
The dedicated existing Runner task sends two exact messages, no tools, other
memory, delegation, cloud/fallback or task-finished automation/memory archive
write. An unused approved queue may restart with the same binding; an
uncertain or stopped reserved attempt is not replayed. Quote and response
remain deliberately in owner-visible task history. No inference that the
recipient understood the quote, that the quote is true, that a local daemon
cannot relay/log, or that reported/estimated usage is a guaranteed charge.

Independent initial holds reproduced permissive ordinary Ollama malformed
completion/hidden trace and unsafe model label; corrected dedicated default
route uses existing strict advisory wire, no tools, think:false, exact model,
done/usage and visible final answer checks, fixed endpoint, no malformed tool
data/duplicate JSON/UTF-8 reflection retained. Ordinary adapter unchanged.
Actual default adapter with intercepted synthetic local fetch rejects eleven
malformed cases and accepts one valid exact response; real usage recorded
only when reliable. Subsequent source review reproduced ignored or mutated
SQLite assistant/terminal writes, wrong-employee dispatch event and overwritten
original user quote after terminal write. The dedicated path verifies actual
atomic event/row writes, exact original system/user and assistant, immutable
task fields, event prefix/reservation, source/recipient and physical binding,
before event publication, again across final settlement, and rechecks after
reservation notification before egress. Actual thirteen ignored/mutated
settlement trigger cases roll back without false completion; wrong-employee
and synchronous stale-source dispatch refuse before provider call, ignored
failure pauses rather than invent terminal evidence. Actual twentieth prior
answer remains valid through its own completion, but a fresh request after
it leaves the recent selection window refuses. Independent exact source
approval after corrections. No live account or model contacted by tests.

The independent graphics source adds actual original Atrium high-detail
surface materials: 51 registered existing targets, twelve shared CPU texture
maps, 3,145,716 raw mip bytes. On this integrated actual Godot 4.8 headless
host the initial explicit construction measured 1,056ms (CPU construction
only, not FPS or GPU allocation). Existing Lightweight default, low-power
refusal/release, authored geometry/collision and independent lighting choices
preserved. Integrated actual Godot City Atmosphere all five modes (including
Atrium surfaces), seven City Navigation stages plus search persistence/refusal,
two City Overview stages and City route/persistence all exited zero. This is
headless state/resource evidence, not native rendered appearance, AAA quality,
FPS, GPU throughput or graphics acceptance credit. See original detailed
`docs/city/CITY_ATMOSPHERE.md` for separate resource-pack and scope evidence.

Exact integrated focused tests: 145/145 including actual mounted Command and
retained quote, native-source consent, Runner/SQLite, recovery/budget/memory/
automation, old Command/arena/checklist and existing advisory/ordinary adapter
regressions. Expanded Node 24.24/Godot4.8 full source, same six established
opt-ins and `node --test --test-concurrency=2 'test/*.test.*'`, external
Fontconfig cache: 1769 total, 1747 passed, 3 skipped, 19 pre-existing restricted
host Discord AF_UNIX listen EPERM failures (all `test/presence.test.js`; both
error code and message counts 19), zero cancelled, exit 1. The prior
1758/1736/3/19 baseline gains eleven passing tests. CORE scripted offline
rehearsal exit 0/cloudUsd0. No green full suite, native GUI, actual model,
hardware/rendered visuals, Godot handoff parity or stable release claim.

Only NF-092-1 receives narrow credit; existing Partially implemented status,
all other 399 predicates and classifications remain unchanged.
Next Frontier 79/400 (19.75%), broad 0/100, Master 0/8. No graphics or Master
gate credit. No live ref/CI/main merge or release by this source work.
### Synchronization with current main: Scout registration and scoped UI completion

Live main advanced to `d2fb5c2f2f8d6791c798a1e01a145010b051e4b7`
(PR #249) from `95259f4e627dff0b501797867365d8973e5cd164` while
official #227 `0dc4a4477612d3ae6538a65fb44dba55adbe9c59` was
checking. The actual fetched local two-parent merge had exactly one
conflicting file, app.mjs (panel modules and captions); desktop
main.js and colony-map.mjs merged cleanly. Both prior Update Center
and new Scout registrations, conventional Station and Observatory
entry points, sealed-receipt clears, existing IPC sender and world
checks, and the four new Scout clears (Stop All, world switch,
archive and quit) are retained. No preload, root allowlist or
workflow change.

Actual DOM plus real local Scout factory reproduced a non-native
renderer scope race on the initial union: when world B's summary
arrived but its casebook request was held, a still-connected old
world A Scout button issued a budget action into B. The first
guarded candidate `996f658381f42299b54c72f45f090de2030c9402` blocked
that dispatch but independent held-response testing found that a
legitimate A action resolving after a backend switch while busy
could report stale success in B. This earlier candidate is
superseded, not a merge recommendation.

The corrected true local two-parent merge
`68f3541fe4be8ccd4f2253cf4732259657dd1145`, exact detached
`761f87a204ec5c349f4f574b248c9b8f26f66998`
(tree `7bd51295d61bdd742daeacff53e44bb44edfe8c4`, ordered parents
official `0dc4a4477612d3ae6538a65fb44dba55adbe9c59` and main
`d2fb5c2f2f8d6791c798a1e01a145010b051e4b7`), adds a Scout-only
mounted-world/generation guard and exact three-operation panel
allowlist. Existing root lifecycle requests revoke old controls
before sending; summary changes and remounts revoke the prior scope.
The existing action helper's optional scope defaults to unchanged
unscoped behaviour. Scout notices are buffered until a fresh
summary verifies the same scope; a stale route completion neither
refreshes nor focuses nor reports a notice, while a newly observed
actual world refresh displays only the fresh scope. Delayed errors
also require a fresh unchanged scope before being shown. Previously
authorized local actions are not replayed or pretended rolled back.
Main retains only the incoming registration and current scope
checks; no extra privileged operation or wider authorization.

Exact independent source review approved the corrected candidate,
including actual stale connected world, Stop, detached route,
held reply, held successful mutation/backend-switch and held
rejected mutation/backend-switch rehearsals. Current mounted
actions remain functional. The Scout factory is a single local
in-memory active-world helper; its $0 envelope authorizes only its
own local budget, not actual provider spending/global Stop All.
Watchtower reports caller-recorded results and never runs or
verifies a live probe. The existing Scout helper-only milestone
and manual-registration instructions predate #249; the Electron
source now mounts the panel, but no full persistent Scout,
actual telemetry, Godot parity or native device claim follows.

Actual exact corrected local verification: 42/42 focused Scout,
Update Center, sealed receipt and registry/core tests, including
9/9 Scout-specific fixtures and the actual renderer DOM/local-core
rehearsal. Syntax checks passed. Full isolated
`node --test --test-concurrency=2 "test/*.test.*"` with the same
verified lockfile dependency versions: **671 tests, 651 passed,
one skip, 19 established restricted-host Discord Unix-domain
`listen EPERM` failures**, exact same failure locations in
test/presence.test.js and message/code counts 19 each, zero
cancelled, exit 1. Actual exact prior official head baseline
668/648/1/19; three additional passing tests, no new failures.
The superseded guard candidate's equal source count does not replace
the corrected run. CORE scripted-offline rehearsal exit 0.
Unchanged Godot packaging/native-driver source fixtures: 132/132
Mac helper, 579/579 generic expectation, 83/83 accessibility and
packaging, total 794 passed. No new native/X11 run, provider charges,
live device monitoring, package or public release verification.
No workflow file or native acceptance threshold was changed.
Every fresh hosted check must pass on the exact synchronized head
and latest main must be rechecked before merging; future staging
has broader lifecycle/mount registries and must be separately
unioned after its ongoing independently reviewed work, not replaced
with these three official files.

### Future synchronization: Scout scoped Electron registration (source only)

Fetched actual future `17340a4220951362577a45ab12b994a36de8bbc2` and
official `ba049f3750af4f57735c753f895e795f88a3ad93` parents; actual
merge base `0dc4a4477612d3ae6538a65fb44dba55adbe9c59`. Resolved four
expected conflicts (main, renderer, colony map, development status)
as genuine two-parent source `da37f4d985af920618a027d11c842caaf73032b1`
(tree `9947b224fa4997efbaafb30c0f415d1cf0b43fc3`). Authenticated
comparison against future first parent: ahead 6, behind 0, seven
changed paths; against official parent: ahead 464, behind 0. Retains
all future services and registrations, all existing Update Center
and sealed-receipt routes, and incoming Scout. No preload, generic
IPC handler, CORE/Harness, Godot, lockfile, workflow or manifests
changed. The registration wrapper checks current active organization,
window owner and shutdown without granting new authority; accepted
organization selection and existing shared lifecycle cleanup clear
Scout alongside existing services. Current local paused controls
remain allowed without resuming dispatch. The mounted Scout scope
refuses stale world/route/Stop/availability/modal/idle controls and
held success/error notices; current legitimate actions still work.
The actual mounted DOM uses real local Scout stores; actual extracted
IPC handler tests exercise wrong sender/frame/world/organization and
active success. Budget and recorded monitoring outputs remain local
caller-provided values, not real spend or independent device telemetry.

Exact isolated adjacent source tests 75/75 before final direct IPC
assertions; final Scout 10/10 and cleanup+Scout 17/17. An initial
expanded run of da37f4d9 had 1773 total, 1748 pass, 3 skips, 22 failures:
19 known environment Discord AF_UNIX failures, two existing exact
cleanup fixture expectations missing the additional Scout clear, and
one unchanged pinned ws verifier correctly rejecting a symlinked
dependency directory. CORE exit 0. No success claim for that run.
The test-only independently reviewed child
`ad5f4babbccf53975282cd2aea3bd0ddf08b368d` (tree
`51f18a5fd82d73f747a894d3e2f583fedf14c7e4`) retains all previous
cleanup assertions and adds the Scout clear to both exact sequences
and every-service failure-injection witnesses; authenticated
comparison only three existing test lines expanded, no product
change. The existing pinned loader suite passed 10/10 using the
actual local copy of the already verified lockfile dependency
directory, not a symlink or relaxed pin. Both source and test-only
child independently approved; no live ref changed by this work.

Exact revised expanded Node v24.24.0/Godot 4.8 run with the same
six opt-ins (three Godot executables, disposable local IPv4 loopback,
Docker and Home Assistant test fixtures), external Fontconfig cache,
`node --test --test-concurrency=2 'test/*.test.*'`: 1773 total,
1751 pass, 3 skips, 19 failures, zero cancelled, exit 1. All 19
are unchanged restricted-host Discord AF_UNIX `listen EPERM`
in `test/presence.test.js` (19 exact code and message witnesses).
The prior future baseline 1769/1747/3/19 gains four passing tests.
The unchanged pinned loader, actual scoped IPC, mounted Scout and
exact cleanup tests passed in this final run. CORE
`node src/core/rehearse.js` exit 0, scripted offline, cloudUsd 0.
No green full suite, native GUI, actual inference, device telemetry,
package, platform acceptance or stable-release claim.

This sync adds no new acceptance criterion: Next Frontier 79/400
(19.75%), broad 0/100, Master 0/8 unchanged. All release gates and
native proof remain required. No live ref/CI/merge/publication by
this source checkpoint.

### Integrated second Atrium architectural detail pass

Actual independently approved rounded architecture source
`4b2bc2ff0e92c6f6532494413a010995ef28cb41` (tree
`3039c7fa1f16de78a61488e29060f84d2a155582`) integrated with actual
verified Scout staging `ee844013347ccf8c2770a9af074bcd8f24a8b30e`
(tree `97c402de4d38be450e1eaf33a6cc0170bccfda47`) in true source
merge `87a6ba5714c717bb1a45be2887291e8fe1372463`, tree
`5fa963f0e76883108ed60188ee491382fd13332d`, ordered parents as above,
actual common ancestor `03dad787b32c56462468b6c4498953b32c4aa1fb`.
Independent exact union approval: all 22 prior staging-only and seven
graphics-only paths byte-exact, no overlap or removed gate, no workflow
change. Source docs and original asset/lightweight boundaries preserved.

This second pass extends the same explicit high-detail Atrium setting.
Actual geometry is rounded with smooth normals/tangents and UVs: five
shared real ArrayMesh resources, 21 existing architectural instances,
6,300 actual triangles, 69,840 returned raw vertex-array bytes, original
exact bounds and closed welded topology. Existing original collision,
poses, routes, node IDs and services remain unchanged. Material targets
increase from 51 to 64 using the same twelve 256-map resources and
3,145,716 raw mip bytes. Lightweight fallback, ownership/restoration,
low-power resource release and independent existing lights remain intact.
The exact integrated actual Godot 4.8 headless Atmosphere wrapper passed
all five modes; explicit rounded geometry and surface creation measured
1,049ms initial CPU resource construction on this host, not GPU/FPS
or rendered output. Seven City Navigation stages plus search and
persistence/refusal, both City Overview stages and actual City
route/persistence all exited zero.

Independent original source documentation records two matching normal
same-filesystem clean resource-pack exports (1,786,532 bytes, SHA-256
`7732f5447ed5369ff0de9e6127051314168f78caadd422cf0baab965f36b5f20`)
and actual externally mounted tests; those are prior exact graphics
source evidence, not an integrated native export claim. A separate
private Blender 4.3.2 offline asset study uses actual exported Godot
mesh arrays/maps under matched independent reference lighting. It is
not a Godot game screenshot, evidence of native render quality, or
shipping asset. See `docs/city/CITY_ATMOSPHERE.md` for details.

Exact integrated expanded Node24.24/Godot4.8 regression, real local
locked node_modules directory (not symlink), six unchanged fixture
opt-ins and external Fontconfig cache,
`node --test --test-concurrency=2 'test/*.test.*'`: 1773 total,
1751 passed, 3 skipped, 19 established restricted-host Discord AF_UNIX
listen EPERM failures only, zero cancelled, exit 1. Both exact error
counts 19, all existing presence tests; immediate prior baseline is
unchanged. CORE offline rehearsal exit 0/cloudUsd0. This is not a
green full suite, native GPU/renderer/frame-time benchmark, full city
graphics/AAA qualification or stable release result.

No new narrow criterion awarded: Next Frontier remains 79/400 (19.75%),
broad 0/100, Master 0/8. Manifest and Master gates remain byte identical
to verified staging. Third Transit source is not included. No ref,
CI, main merge or release by this source work.

### Integrated third graphics pass: lower Transit hall

Clarification of the previous appendix's ambiguous phrase “ordered parents
as above”: actual second Atrium source merge
`87a6ba5714c717bb1a45be2887291e8fe1372463` has first parent verified
Scout staging `ee844013347ccf8c2770a9af074bcd8f24a8b30e`, second parent
approved graphics source `4b2bc2ff0e92c6f6532494413a010995ef28cb41`.
Those actual Git parents and prior evidence are unchanged; this is an
additive clarification only.

Third Transit independently approved source
`c864879b57979fcde37c528fe6a5b4a29f50b0b2` (tree
`ecde5cbc26dfa89d34a8082e3b319bd0ab2dea9d`), with the independently
reviewed original evidence-only child `eee198fa298d68ae2fb97637dfc7f7c2410e971f`
(tree `bd63e277b0a0e9f5547260c3f1d7a116da6ea4c5`), is integrated in actual
detached source `211ed11ec5da5775a53664aab02eb079ecbdad77` (tree
`c8341041c752dc0ad13f23c3948cdd1e5b6e1441`), first parent current verified
staging `4a2591f7564b392589035a991cbc981154a81ee2`, second parent
`eee198fa298d68ae2fb97637dfc7f7c2410e971f`; actual common ancestor
`4b2bc2ff0e92c6f6532494413a010995ef28cb41`. Independent exact union
approval: 22 prior staging-only and seven Transit-only paths disjoint and
byte-exact, including the reviewed Transit evidence; manifest/Master and
workflows unchanged. No earlier Scout/handoff or graphics loss.

Actual existing station control now cycles Original, Wall detail, High
detail, Original in normal supported mode; low-power retains only
Original/Wall detail and releases high resources. The old exact Wall kit
retains 240 triangles, actual repeated headless nodes 2174→2174 (peak2195)
and resources 59→59. In High detail ten existing lower-hall surfaces
receive shared original physically based texture families; three actual
original fixture diffusers receive original shared closed rounded metal
frames without covering the center. On the exact integrated Godot4.8
headless run, three frame instances use 3,600 triangles and 55,872 returned
mesh-array bytes, nine 256-square texture maps and 2,359,287 CPU raw mip
bytes, initial explicit CPU resource construction 770ms. The five original
lights, diffusers, collision, registry, routes and existing geometry outside
the explicitly fixed lower-hall scope remain unchanged. Actual ownership,
ordinary camera/modal/foreign return, real lift/Broadcast transit,
independent resource release and low-power refusal are tested. Atrium
remains independent, actual same integrated rounded geometry five meshes /
21 instances / 6,300 triangles / 69,840 array bytes; twelve maps /
3,145,716 raw mip bytes / 64 material targets; CPU construction 1,032ms.
These quantities are actual source/headless CPU state and construction
measures, not GPU allocation, native rendered images or FPS.

Separate prior author exact Transit source evidence recorded two matching
normal same-filesystem clean resource packs, 1,792,580 bytes, SHA-256
`1ff02bbc4d5aba64fdea9b8f0c8b2212178f4a6716f350adeef84588b217752d`,
externally mounted old low-power and new normal High detail tests both
passed. See the exact preserved `docs/city/CITY_ATMOSPHERE.md` for those
separate resource-only results; no integrated native export claim.

The first integrated test attempt disconnected before stage results could
be recovered; the executor restored an earlier workspace snapshot with
neither this checkout nor its logs. No result or count is asserted from
that attempt. Recovered exact detached source/tree above, used a physical
dependency copy from byte-identical locked package (not symlink). Actual
retry mounted Godot Atmosphere all 6 stages, City Navigation all 7 plus
search persistence/refusal, Overview both stages and City real route/
persistence all exit 0. Expanded retry on Node24.24/Godot4.8 with the same
six fixture opt-ins, external Fontconfig cache,
`node --test --test-concurrency=2 'test/*.test.*'`: 1773 total, 1751
passed, 3 skipped, 19 established restricted-host Discord AF_UNIX listen
EPERM failures only (both exact counts 19), zero cancelled, exit 1.
Immediate prior expanded baseline unchanged. CORE scripted offline
rehearsal exit 0/cloudUsd0. No native visual/rendered screenshot, GPU/
FPS/AAA performance claim, green full suite or stable release.

Next Frontier remains 79/400 (19.75%), broad 0/100, Master 0/8.
No graphics/other acceptance gate credited; manifest and Master unchanged.
No ref update, CI, main merge or release by this source work.

### Integrated fourth graphics pass: Central exterior materials and spot lights

Independent approved exterior source
`e4c85089a306863e39f20b0a7c76339c8b0d5fff` (tree
`ca9bdd064dd0c81810df6b77db902706415a0a86`) and root-reviewed source
evidence child `00b3f5b6d7d175980f22309d3b6c0985e6021ae9` (tree
`87184dde64d2c78e898aa9acddae0063ba6a4c13`) integrated in actual
detached merge `dfb62c5b365d8bb33e0ad22fecbda2f7d073c048`, tree
`b6ef50ccbc674bcf63ea23123ae21e1fd51977d4`, ordered parents verified
staging `5d40a920b7fa1669f599de83de1c81cbf0b3f7aa` and source evidence
`00b3f5b6d7d175980f22309d3b6c0985e6021ae9`, actual common
`eee198fa298d68ae2fb97637dfc7f7c2410e971f`. Independently approved exact
union: 22 previous staging-only and seven exterior-only disjoint paths
byte-exact; workflow, manifest and Master gates unchanged.

Existing Central first-person HUD adds explicit session City surfaces
Lightweight/High detail control. Twenty original unseeded visual targets
(paving, asphalt, six boundary segments, six building shells and six
parapets) use nine shared original 256-square mipmapped texture maps,
2,359,287 raw returned CPU bytes. Original road markings, seeded façade,
geometry, colliders, operational IDs, clock/weather and routes unchanged.
Two real owned downward warm-neutral SpotLight3D instances add restrained
light below the existing middle street diffusers, six-metre range /
37-degree cone. Existing five Transit lights untouched. Independent
material ownership, modal/foreign camera and overview suspension,
low-power release, restart and original Lightweight remain tested.
Nothing loads arbitrary user assets or network data, no high-detail
startup allocation, global renderer switch or automatic quality claim.
Integrated actual mounted Godot4.8 CPU resource setup 822ms for Central;
Atrium 1,131ms and Transit 798ms with their established resource budgets.
Earlier Wall detail retained exact 240 triangles and headless node counts
2176→2176 (peak2197), resources59→59 including the new hidden HUD row.
These are actual returned CPU resource data and setup measurements, not
GPU memory, FPS, frame time or rendered image evidence.

Separate prior exact exterior source evidence records two normal
same-filesystem sealed Linux Preview resource-only PCKs byte-identical,
1,798,388 bytes, SHA-256
`036fb03463dbf4196e611405ba638368313364287610bd8854915ad168d7bf6a`,
both externally mounted actual Central tests passed (source distribution
and native artifact structure19/19, strict City registry1/1). That is
original reviewed source evidence documented in CITY_ATMOSPHERE, not a
fresh integrated native installer or graphical validation. Native display
and GPU remain unavailable; no AAA/render-quality or release claim.

First exact integrated test attempt disconnected before any results
could be recovered; restored snapshot lacked checkout/logs. No result
from that attempt asserted. Recovered preserved exact source/tree and a
physical copy of matching locked dependencies, not symlink. Actual
recovered retry mounted atmosphere7/7, navigation7/7 plus search
persistence/refusal, overview2/2 and actual City real route/persistence,
all wrapper exit 0. Then separate exact expanded regression on
Node24.24/Godot4.8, same six fixture opt-ins, external Fontconfig cache,
`node --test --test-concurrency=2 'test/*.test.*'`: 1773 total, 1751 pass,
3 skipped, 19 established restricted-host Discord AF_UNIX listen EPERM
failures only (both exact counts 19), zero cancelled, exit 1. Immediate
prior expanded baseline unchanged. CORE offline rehearsal exit 0/cloudUsd0.
No green full suite, native installation/GPU/renderer/AAA or stable release.

No acceptance credit: Next Frontier remains 79/400 (19.75%), broad 0/100,
Master 0/8. No live ref/CI/main merge or release by this source work.

### Native Intel Mac initial Directory recovery and Chosen diagnostic evidence

Actual #227 Intel packaged Godot job `161277082993` on prior official
head `0dc4a4477612d3ae6538a65fb44dba55adbe9c59` failed three
journeys. The Work run 1 first F6 left the initial Nexus visible;
the previously permitted one non-saving F6 after positive Nexus
proof succeeded, and all later run 1 Directory observations passed.
Work run 2 step 1 then refused Directory (full/pane both 0/0 with
Nexus heading, Comfort and scripted check vetoes) and did not replay.
Busy's initial Nexus observation had all four exact unique witnesses
in both passes. After its first F6, Directory was refused with the
same three vetoes, before any Tab or hire. Actual exact-OCR-frame
reduced JPEGs for both failures show the unchanged Nexus picker,
heading, controls, no Directory/focus caption or modal. This is
evidence the desired route did not arrive; it does not establish a
specific native key-delivery or Godot focus cause. The product
shortcut remains unchanged.

Exact official source parent
`ba049f3750af4f57735c753f895e795f88a3ad93`; independent source-only
approved child `38f6c59770cfd68c09ae8d8ffdd2aa798b98cffc`
(tree `d3bb1adc3d459cb16744f7853de883092764a438`) permits one
additional **non-saving F6 only** for exact initial Work run 1/run 2
step 1 and Busy run 1 step 1. The original F6 is preceded by complete
existing strict full-frame Nexus evidence. Recovery requires complete
same-panel before/after Nexus evidence, unchanged owner crop and
co-located exact witnesses, distinct launched PID/run, process
identity, uninterrupted foreground, acknowledged key count and no
held keys, unchanged saved bytes and exact fixed disposable writer
lease token/inode metadata. The lease token is never logged. The
ordinary independent sidecar/profile checks remain. Uncertain
observations, contradictions, a second failed F6, later F6, a reused
launch and any mutating/navigation action other than that one initial
non-saving F6 do not receive recovery. Busy still proves Directory
again before its originally specified next Tab. No Return, type,
save, approval, hire or other action is replayed. No confidence or
geometry threshold, original native source fixture, product route,
workflow or release gate was loosened. Focused author tests 24/24;
independent source review and 17 additional in-memory refusal cases
passed; independent temporary-directory fixtures unavailable on its
restricted executor, not counted as a pass.

The actual Chosen failure in the same job was
`band-local-filename-invalid-or-weak-other`, diagnostic stage
`confidence-view-overlap`, and the final selection Return was
not sent. The independent reviewer found no safe additional positive
proof from the available data. Diagnostic-only child
`5de01d59775345c1dc18d56a0ede26cc43a0ba07` (tree
`67d34334ee8906544855b12f01df6054883bf5e8`) preserves the exact
ordered compound predicates but identifies the first failed condition
as fixed `exact-confidence`, `other-confidence`, `distinct-view`,
`weak-contained`, or `exact-contained`. There is no added input,
AX traversal, capture, read, raw OCR value or acceptance path. The
existing sanitized PNG boundary and all other refusal behavior are
unchanged. Actual focused SelectedLongFileProof 14/14; independent
connector review approved source-only. Chosen remains unresolved
on native Intel, not repaired by a diagnostic label.

After the cloud executor reset, recovered actual authorized detached
`5de01d59775345c1dc18d56a0ede26cc43a0ba07` using its verified exact
tree (matching both previously tested local diagnostic blob hashes).
Lost previous broad outputs were not counted. Authenticated compare
against ba049f3: ahead 2/behind 0, five changed driver/mock test files
only; diagnostic child against 38f6c597: one commit, two files.
Exact recovered combined source checks: 134/134 Mac driver helpers,
579/579 generic expectations, 83/83 packaging/accessibility =
796/796; all exit 0. Actual installed Godot 4.8 source rehearsals
also exit 0: Work 209 presses, 8 saves, day 3, compact and Nexus
preview; Busy 287 presses, 8 saves, two fixture requests, task/reply
refusals, finished/cancelled/fired each 1 and compact; Chosen 169
presses, 2 saves, four choices, one cancellation, two refusals.
Source rehearsals do not emulate native Vision or macOS key delivery.
No product source, workflow or native acceptance threshold changed.
The earlier ba049f3 official Node evidence (671 total, 651 pass,
1 skip, 19 restricted-host failures; CORE exit 0) is separate,
not a new Node run on this driver/diagnostic-only tree.
No native Swift/Vision compilation, platform package, stable release
or new roadmap phase credit established. The next exact hosted native
run remains required; no ref, CI, release or merge in this checkpoint.

### Future source synchronization: guarded initial Mac Directory and Chosen diagnostic

Fetched the actual current future first parent
`13f2f7ec3cdd83dcdbbb216d83ba331743485576`
(tree `81bb9f252561993ff19407cae08e0a3ed27ef574`) and reviewed
official second parent `c8f6cabcc3ec72ef31b05a1aaf4ac431d52b69e5`
(tree `02d2517f4459015e3baf2c8df2b2c6d83f55f18e`).
Deepened actual shallow ancestry until Git verified common base
`ba049f3750af4f57735c753f895e795f88a3ad93`. Genuine two-parent
detached synchronization `a62c982e3556d1c8feb3572a7e5da1bb4a84d9d6`
(tree `ca6e46cc3c9021bbf0b5c343f6ba9b10b4f6f724`) has only the
five byte-identical reviewed official Mac driver/mock blobs and
this status history. Exactly one documentation conflict: preserved
all 966205 bytes of the existing future first-parent status and
appended the official 4830-byte/80-line evidence suffix, without
dropping or rewriting prior history. Authenticated compare against
future parent ahead 4/behind 0, six changed paths; against official
parent ahead 479/behind 0. Independent exact-source union approval.
No change to production source, Godot scenes/assets, workflows,
lockfile, CORE/Harness, feature manifests or Master release gates.
The earlier official source evidence and limited native refusal
remain as recorded above; this is not new native evidence.

Exact future combined source checks: 134/134 Mac driver helpers,
579/579 generic expectations, 88/88 packaging/accessibility
(including five existing future extra fixtures) = 801/801, all
exit 0. Actual installed Godot 4.8 source rehearsals also exit 0:
Work 209 presses/8 saves/day 3, compact focus and Nexus preview;
Busy 287 presses/8 saves, two fixture requests, task/reply refusals,
finished/cancelled/fired each 1, compact focus; Chosen 169 presses/
2 saves, four choices, one cancellation, two refusals. No native
Swift/Vision, macOS input, or runtime package proof follows.

Exact expanded Node v24.24.0 and Godot 4.8, real local copy of prior
verified lockfile dependency directory (not a symlink), same six
opt-ins (three Godot executables, disposable IPv4 loopback/Docker/
Home Assistant fixtures), external Fontconfig cache, and
`node --test --test-concurrency=2 'test/*.test.*'`: 1773 total,
1751 passed, 3 skipped, 19 failures, zero cancelled, exit 1. All
19 unchanged restricted-host Discord AF_UNIX `listen EPERM` in
`test/presence.test.js` (19 exact code and message witnesses);
same counts as prior future first parent. CORE
`node src/core/rehearse.js` exit 0, scripted offline, cloudUsd 0.
No green full suite, native graphics/FPS, native Chosen repair,
platform package, live provider, or stable-release claim. Next
Frontier 79/400 (19.75%), broad 0/100, Master 0/8 unchanged;
no new criterion. No branch update, CI or release by this sync.

### Integrated fifth graphics pass: Curtain Archive material and shadow detail

Independent approved production source
`c3dcfd2566a8c2c5f2542a13a8187c847a641eac` (tree
`284f3f83c43b905a8bbd47125df8173388722544`) and independently approved
test-only child `2d75a57950d90292103e6d7830dd0bf8b211c495` (tree
`cdfc4e38f48a5ce21995be06c67fbcdfc592de4d`), root-reviewed evidence
child `053bf9e36a88a3e71d1a7bfa17b457e4e1da5c5b` (tree
`222eb0e6b4f344d3e6f6823517768d15f2dc5683`) integrated into true
detached source `3e682397268c41b16203d2785a3905d5af650eaf`, tree
`ff9781b514dad55196e12ea34277fc42b64507f1`. Actual ordered parents
verified stage `aaee255e457897371007de5f9ad9bd4cf3a48625` (tree
`9dbc03a1a2e6c6a27fde8e2737adbca0a7aad144`) and
`053bf9e36a88a3e71d1a7bfa17b457e4e1da5c5b`; actual common ancestor
`00b3f5b6d7d175980f22309d3b6c0985e6021ae9`. Independent exact source
union approved all 27 prior staging-only and eight Curtain-only paths
byte-exact, disjoint 35; native driver source/fixtures and all previous
product/graphics/workflows, manifest and Master gates preserved.

Existing context-specific Curtain High detail control uses original
textile weave and brass PBR properties on the actual fixed pinned
original models: 40 drapes and two banquettes, 11,856 original rendered
triangles and exact existing two shared meshes unchanged; 210 mapped
surface slots and 44 untouched slots, ten shared material variants,
six 256-square texture maps / 1,572,858 returned CPU image bytes.
Three of five existing lamps enable owned real shadow flags only while
high is active; no new lamp, collision, world geometry, arbitrary
file/network asset or default startup allocation. Exact original
pins are validated at explicit enable and context resume even when
cached; separate missing and tamper cases refuse/fallback. Original
materials/poses, Dream and reflection route/keyboard, independent shadow
ownership, low-power/reset/restart, Central quality control and retained
cache release remain tested. No actual rendered pixels, shadow quality,
native GPU memory/frame time, automated startup quality or AAA claim.

Actual exact integrated mounted Godot4.8 source: atmosphere8/8
including new Curtain profile and independent shadow ownership,
original drape plus both new independent high pins missing/tampered
7/7, original seating3/3, room ambience1/1 (actual headless PCM and
lifecycle, not audible playback), finite Dream1/1, navigation7/7 plus
search persistence/refusal, overview2/2 and actual City route/persistence
all wrapper exit0. Actual initial Curtain CPU resource setup561ms
(Atrium1066ms, Transit805ms, Central771ms on same integrated run);
old Wall kit exact240 triangles, node count2176→2176 peak2197,
resources59→59. CPU construction/returned-byte measurements only.

Separate prior exact original Curtain source evidence: two independent
normal same-filesystem sealed resource-only Linux Preview PCKs equal,
1,803,652 bytes SHA-256
`5827ff3b24255fe9270bbaecbfd88c0bf21bdfed0369abb69e931f08d90b66e9`,
external final test-only child's smoke mounted both and passed including
added foreign shadow lifecycle. Original distribution/native artifact
structure19/19 and strict shared City registry1/1; these are prior
approved source/package observations documented in CITY_ATMOSPHERE, not
new integrated native export or cross-filesystem/graphics qualification.

Exact integrated expanded Node24.24/Godot4.8 with real local locked
dependency directory, same six fixture opt-ins and external Fontconfig
cache, `node --test --test-concurrency=2 'test/*.test.*'`: 1773 total,
1751 pass, 3 skipped, 19 established restricted-host Discord AF_UNIX
listen EPERM only, both exact counts19, zero cancelled, exit1.
Immediate prior expanded baseline unchanged. CORE scripted offline
rehearsal exit0/cloudUsd0. No green full suite, native installation,
GPU performance, AAA, rendered screenshot or stable release.

No criteria credit: Next Frontier 79/400 (19.75%), broad0/100,
Master0/8, unchanged. No live ref, CI, main merge or release by this
source work.

### Integrated sixth graphics pass: shared high-detail session request

Independent approved exact shared profile source
`3b7648a00c19515d2842d8b6d62174ea21b5604c` (tree
`79ed528131acac0fe85bc9374e0efd90a0ef8f55`), root-reviewed evidence child
`9be698df1b1b7547c62e98a0ba39d6ad89aace6a` (tree
`510de819e31d0fa1a2bec208c42d170089fe62f1`) integrated in actual true
detached merge `9a0f37cfab3cbb7f212ab9a953d751a4958afbd4`, tree
`23ef84808c43cbfac90dc1089870dc68c8d91001`, ordered parents current
verified stage `b7f0538161a49fa534898d2e9bee3037cef3d4f6` (tree
`3516dd6518015b5f0bd0a27c23059e3f6ad242b1`) and
`9be698df1b1b7547c62e98a0ba39d6ad89aace6a`; actual common ancestor
`053bf9e36a88a3e71d1a7bfa17b457e4e1da5c5b`. Independent exact union
approval of 27 previous staging-only and eight new shared-profile-only
paths disjoint and byte-exact; all previous source, native driver
fixtures, workflows, manifest and Master gates preserved.

In the actual Mall Directory compact Graphics entry, explicit request
or reset operates only the four existing Atrium, lower Transit, Central
and fixed Curtain room request flags, separately reporting requested and
currently active resources. No extra saved graphics state, automatic
startup enable, global theme switch, background allocation or renderer
switch. Opening allocates no high-detail assets; actual activation stays
lazy in the first-person mounted room, at most one active. Existing
retained room caches accumulate 12/21/30/36 mapped textures only after
visits (36 final RGB8 mipmapped map resources, 9,437,148 actual returned
CPU image bytes, not VRAM); clear/low-power releases caches while
preserving independent manual Wall detail and Atrium accent-light
settings. Fixed Curtain pins refused missing or tampered even when
cached; other existing contexts retain their exact ownership/refusal
rules. Compact keyboard/Back, stale modal/foreign camera and real finite
Dream navigation tested.

The actual RenderingServer method/driver display explicitly distinguishes
headless/no rendered output; no hardware capability inference. GL
Compatibility remains the actual project default. Native high-default,
durable preference and renderer-specific/global features require separate
validation. This is not a startup persistence claim (seventh preference
source not included), a native Forward+/Mobile benchmark, rendered
screenshots, actual shadows/reflections/ambient occlusion, GPU FPS or
AAA verification.

Exact integrated Godot4.8 Linux source all wrappers exit0: GL atmosphere
9/9 including the new shared profile, original drape and independent
Curtain high pin missing/cache tamper7/7, navigation7/7 plus search
persistence/refusal, overview2/2 and City route/persistence. Explicit
headless command-line Forward+/Vulkan and Mobile/Vulkan using the same
actual shared-profile source also each exited0; both produced the same
36 map/9,437,148 raw CPU mip-byte witnesses after visits. GL likewise
produced that actual result. Old inexpensive Wall detail exact240
triangles, nodes2178→2178 peak2199 and resources60→60. Prior room CPU
setup observations in this combined GL run Atrium1065ms, Transit810ms,
Central784ms and Curtain543ms, not frame times. Existing tested original
asset pin/geometry/light/route state unchanged.

Separate prior exact original shared-profile source evidence documents
two identical normal same-filesystem sealed Linux resource-only PCKs,
1,811,616 bytes SHA-256
`c953a9993451eb5a3a5c7ef73ea10502f75ea679575f48fdc08b9f5b93e1c770`,
external shared-profile smoke mounted both successfully; distribution/
native artifact structure19/19 and strict shared registry1/1. See
CITY_ATMOSPHERE for the separate original source test evidence; no
integrated native export, cross-filesystem or rendered output result.

Exact integrated expanded Node24.24/Godot4.8 with physical locked
dependencies, same six fixture opt-ins, external Fontconfig cache,
`node --test --test-concurrency=2 'test/*.test.*'`: 1773 total,
1751 passed, 3 skipped, 19 established restricted-host Discord AF_UNIX
listen EPERM failures only, both exact counts19, zero cancelled, exit1.
Immediate prior expanded baseline unchanged. CORE scripted offline
rehearsal exit0/cloudUsd0. No green full suite, native rendering or
stable release claim.

No new criteria: Next Frontier 79/400 (19.75%), broad0/100, Master0/8.
Manifest and Master gates byte-unchanged. No live ref, CI, main merge
or release by this source work.

### Integrated seventh graphics pass: explicitly remembered local requests

Independent approved graphics preference source
`1d514a9b520e645b9636a6db48bf6ccb8fe596fc` (tree
`9672731397b5c5cc547218954f1bbe7a4a6d0e30`), independent export-only
child `07d89926ff7ed41df35864fdfb467369e4b7bcb3` (tree
`b0cb371b4b3f56438019ff3b1486eef907d1abff`), and root-reviewed evidence
child `d52686e5d86df7868940c865ff298b7562536fed` (tree
`8c88cb6c7a89f881aa178af3451c49dfd5ea321b`) integrated in actual true
detached merge `8c09062fa4c6c80e0b9dfa34f38c437bd1c85b69`, tree
`cea009762ae6b22950eb5b8b660a05c7d73ef0f9`. Actual ordered parents
verified shared-profile stage `4c2c927c5cd3ca78e46e893c17eba24352191951`
(tree `a764b1a35a4e96aacbc60ddae4a736e2e21a905b`) and
`d52686e5d86df7868940c865ff298b7562536fed`, actual common ancestor
`9be698df1b1b7547c62e98a0ba39d6ad89aace6a`. Independent exact union
approved 27 prior staging-only and ten preference-only paths, disjoint
37 and byte-exact. Existing application/native driver/graphics paths
preserved; only exact new standalone smoke and UID excluded in every
existing strict shipping preset. Existing workflow, manifest and Master
gates unchanged.

Actual explicit Remember in the existing Graphics panel stores only four
canonical boolean requested flags for Atrium, lower Transit, Central and
fixed Curtain in the separate versioned device-local Godot3D
presentation file. Remembered versus effective session requests remain
distinct; no implicit write when merely previewing/cycling, no new
high startup resource allocation, unchanged fresh-device Lightweight
default and no automatic renderer switch. Saved high flags reload
lazily only for mounted eligible candidates, with actual room/pin
revalidation. Low-power startup starts effective original, prevents
Remember and preserves saved bytes; leaving low-power in-session does not
auto-resume high. Independent Station Wall and Atrium accent lighting
are not saved or changed. Clear then explicit Remember retains original
startup. No business, traveler, layout or notebook data migration.
Bounded exact canonical format, fixed path/byte compare-before-replace,
owned sibling temp conflict refusal and resulting exact readback;
not proof of same-user filesystem race/hardlink safety, other OS native
paths or general user-data persistence.

Actual exact integrated wrapper: 28/28 marked isolated application
processes, final multi-process/refusal sentinel, exit0; each canonical
vectors and ordinary save/independent reopen, low-power startup, manual
lightweight remember/reopen, unknown/noncanonical/duplicate/overlong
and special path/changed/temp refusal, each fixed Curtain asset missing
and cached-tampered, exact synthetic existing notebook/City layout/
traveler bytes unchanged. GL atmosphere9/9 (new Remember focus ring and
existing no-implicit-write shared profile), original drape and high pin
7/7, navigation7/7 plus search persistence/refusal, overview2/2 and
City actual route/persistence all exit0. Actual distribution/native
artifact structure19/19 and strict shared City registry1/1 pass;
existing strict exclusions maintained. Shared visited profile cache
36 resources/9,437,148 raw CPU mip bytes; old inexpensive Wall kit 240
triangles, nodes2178→2178 peak2199 resources61→61. Combined room CPU
setup Atrium1102ms, Transit812ms, Central782ms and Curtain572ms,
only CPU construction, not frame-time or GPU output.

Separate original approved source evidence records two normal clean
same-filesystem resource-only Linux Preview PCKs byte-identical,
1,817,800 bytes SHA-256
`ebd62226898d7e8ebea7c1fcb78386b880b79a05837e8f06830548e061ae2744`.
Exact external group and four separate-process preference tests mounted
both successfully (explicit write, low-power startup, normal read and
explicit remembered lightweight, lightweight reopen). Synthetic legacy
bytes unchanged, smoke absent from shipping copies. This is prior
reviewed source evidence documented in CITY_ATMOSPHERE, not a fresh
integrated native installer, physical rendered scene, VRAM/FPS, or
Windows/macOS filesystem guarantee.

Exact integrated full expanded Node24.24/Godot4.8, real local locked
dependency directory, same six established opt-ins and external
Fontconfig cache, `node --test --test-concurrency=2 'test/*.test.*'`:
1773 total, 1751 pass, 3 skipped, 19 established restricted-host
Discord AF_UNIX listen EPERM failures only, both exact counts19, zero
cancelled, exit1. Prior expanded baseline unchanged. CORE scripted
offline rehearsal exit0/cloudUsd0. No green full suite, native graphics,
forced high startup, AAA quality or stable release claim.

No new criteria: Next Frontier79/400 (19.75%), broad0/100, Master0/8.
Manifest/Master byte-unchanged. Eighth texture-detail source not included.
No ref, CI, main merge or release by this source work.

### Integrate reviewed original Atrium 512-square terrazzo source

Actual clean two-parent merge `27c9efa3c429ebad9ee05ff6da05349b83790265`
(tree `f2ebbfda4b2071c01f5f7aff82a696a502673f2e`), ordered actual
parents `21f3468613422f12d4a56b77fb70a6efdacd843e`
(tree `5d04bf76c3c5a4ef42fc7e0db760023ecd297529`) and reviewed
`a0236c2e64725a2389568b9c0e1a81ad43412086`
(tree `270b14944e91107ea5057c8ae2a00838434b3dc2`), actual
common base `d52686e5d86df7868940c865ff298b7562536fed`.
Authenticated compare first parent ahead 5/behind 0, 17 changed
paths, all byte-identical to reviewed second parent; second parent
ahead 31/behind 0, 27 existing future paths retained. Independent
source union approval. Only the prepared 512-square Atrium material,
exact four raw pins/manifest, deterministic generator, loader/fallback,
HUD label, strict shipping and regression/docs changes integrated.
All prior graphics, native-driver work, user profiles, workflows,
feature manifests and Master gates retain their existing paths.

Integrated actual two independent deterministic offline bakes matched
all four exact files byte-for-byte (831236 total bytes). All nine
actual mounted missing/tampered/same-byte symlink fixture cases
passed, zero skips; unchanged source pins and exact 256 fallback.
Actual integrated Godot 4.8 atmosphere 9/9, navigation 7/7 plus
search persistence/refusal, overview 2/2 all exit 0. Actual Atrium
12 maps, 5,505,012 raw CPU mip bytes, 64 targets; rounded geometry
unchanged (5 meshes, 21 targets, 6,300 triangles, 69,840 vertex-array
bytes). Actual chip oracle 12,919 dark, 17,871 ivory, 1,767 unique
interior colors; all four visited areas 36 maps / 11,796,444 raw CPU
mip bytes. One focused CPU resource construction observation was
836 ms, not FPS, rendered quality or VRAM. A subsequent cloud reset
lost the local files and stopped the remaining test session; only
the above completed observed outputs are counted, not unfinished
or lost-log tests. Separate reviewed source PCK evidence remains in
CITY_ATMOSPHERE.md (not a newly exported integrated/native package).

Direct Git transport refused the detached merge and second parent
after reset, while authenticated connector still retained both. The
actual first-parent Git tree was fetched and verified; all 17 reviewed
connector blobs were recovered and verified by their exact Git SHA,
including the three binary raw maps. Local staged overlay
`git write-tree` exactly matched
`f2ebbfda4b2071c01f5f7aff82a696a502673f2e`. The local overlay
was not a fabricated two-parent commit: the genuine detached merge
already existed remotely. Reinstalled the unchanged locked 30
dependency packages with lifecycle scripts disabled. Reran remaining
tests on that exact recovered tree: actual City route/persistence
exit 0, graphics preferences 28/28 isolated process markers,
strict shipping/native structure 21/21, strict registry 1/1, all
exit 0. No new renderer/native device performance evidence.

Expanded Node v24.24.0/Godot 4.8, same six opt-ins (three Godot
executables, disposable local IPv4 TCP/Docker/Home Assistant test
fixtures), external Fontconfig cache, `node --test --test-concurrency=2
'test/*.test.*'`: 1773 total, 1751 passed, 3 skipped, 19 failures,
zero cancelled, exit 1, unchanged first-parent counts. All 19
established restricted-host Discord AF_UNIX listen EPERM in
`test/presence.test.js` (19 message and code witnesses). CORE
scripted-offline rehearsal exit 0/cloudUsd 0. No green full suite,
native GPU/AAA/FPS, cross-platform bake proof or stable release.
Next Frontier 79/400 (19.75%), broad 0/100, Master 0/8 unchanged;
no new criterion, no branch update, CI, main merge or release.

### Selected-image local OCR — 27 December 2026, verified source-only integration

The reconstructed optional Electron Memory Vault OCR candidate was preserved
before further tests; earlier cloud-reset work and its lost final summary
are not counted. Final independent source approval was c4f142534042d0eebd2edc06353f1bb94e11628a
(tree 1db18e655d360cc50fb5d4a469f782057e4e8fba): actual 9/9 focused,
500 BMP orientation/padding probes and same-byte replaced inode zero
dispatch. Final test/docs-only child 69f96535aedabe9e80398475941d9c2f4a7e4136
(tree d09b398bf1d8a7c09990362f5268ecc6fcc97c16) independently passed
actual 11/11; author exact selected and adjacent 52/52.

True detached merge 742f3f5f43982f1763cb46177a4360cb54e3a11c
(tree ca8e32c608337ed978ee75e79d2ae6d8d5634419) has ordered actual
parents 2d50b2a7e2b9db9bc65fec2d61f644c040979851 (verified eighth
graphics staging) and 69f96535aedabe9e80398475941d9c2f4a7e4136 (OCR),
common base 21f3468613422f12d4a56b77fb70a6efdacd843e.
Independent exact union reviewed: 18 first-parent and 9 OCR paths,
all 27 disjoint and byte-identical to respective parent. Prior
graphics/native paths intact. Integrated 52/52 selected and adjacent
tests passed. Actual optional installed Tesseract 5.5.0 English
recognized the supplied original synthetic PGM and derived BMP
as two exact lines "LIMINAL OCR" and "LOCAL TEST"; no private user
image or real captured activity. Native-source VM and mounted Archive
exercise Cancel-default selection/approval, strict current scope,
fixed child wire, malformed and oversized input/output, known
secret-shaped refusal, opaque held/cancelled result, actual ten-second
timeout retaining lane until observed close, normal-quit cleanup,
literal output and completed/held Finder/Palm Court/Orientation,
Stop/route/refresh/world stale view controls. No automatic storage,
screen capture, clipboard, accessibility extraction or provider call.

First expanded exact source run: 1,784 total, 1,758 passed, 3 skipped,
23 failed, zero cancelled, CORE exit 0. 19 established restricted-host
Discord AF_UNIX listen EPERM; four new concrete old native fixture
expectations: graphics source VM slice included adjacent OCR
declaration; Kick exact cleanup/observe/organization regex and
cleanup VM binding list omitted OCR; Scout exact cleanup/organization
prefix omitted OCR. Independently reviewed test-only child
a4e8c0b336e2c18ae227d8c0f8f899ec90401114 (tree
42b8c267c9252cdbb90cd2eb94d07371e6aa5f87) changes only three
existing test files: same original graphics declaration slice, exact
additional OCR lifecycle witnesses and failure-injection binding,
all old ordering, scope and gates preserved. No product changes.
Author combined corrected fixtures and OCR 31/31; independent legacy
revised fixture tests 20/20, prior OCR 11/11 unchanged.

Final exact child expanded Node v24.24.0/Godot 4.8, physical locked
dependency directory, external Fontconfig cache, identical six opt-ins
(three Godot executables plus disposable local IPv4 TCP/Docker/Home
Assistant fixtures), node --test --test-concurrency=2:
**1,784 total, 1,762 passed, 3 skipped, 19 failed, 0 cancelled**;
all 19 established Discord AF_UNIX listen EPERM in test/presence.test.js
(19 exact code and message witnesses); exit 1, no new failures. CORE
scripted-offline rehearsal exit 0/cloudUsd 0. Later cloud reset
occurred during manifest writing, after actual full and CORE results
had been returned. Direct Git transport refused detached child;
actual first-parent tree fetched and verified, 12 changed source/test
blobs from corrected child recovered via authenticated connector
and individually SHA-verified. Local staged overlay matched exact
42b8c267c9252cdbb90cd2eb94d07371e6aa5f87 tree before manifest edits;
the genuine detached source commit already exists remotely. No
manufactured local ancestry or rerun of already returned full tests.

This is not a green full suite, native graphical consent, cross-edition,
Windows/macOS parity, accessibility capture, real device monitoring,
comprehensive secret filtering or accuracy guarantee. Fixed optional
local executable and English data checks are not package-authentication
or OS sandbox guarantees. Synchronous selected regular-file reads
are size-bounded, not an absolute filesystem I/O deadline. No native
release or CI claim.

Next Frontier only NF-002-1 false to true, status Missing to Partially
implemented. **80/400 (20%)** narrow criteria; broad 0/100 and Master
0/8 unchanged. No branch update, external CI, main merge or release.

### External native graphics benchmark harness — source-only integration, 27 December 2026

True detached merge 37f57df436ac4af188084633be26bf61458aebdf
(tree 7a220b25ea579fe7a8dc3e723a8f7149c32d5b3b) has actual ordered
parents d0ad776bb2e20c97c5847096ff88557c86195fed (verified selected-image
OCR staging) and a13d8bc8321916b71276a7fb794f14bcc63cec4d (external
benchmark proof tooling, tree b013c8498f5b70f4ae7daa86c72e300869a1ef5e),
common base 2d50b2a7e2b9db9bc65fec2d61f644c040979851. Independent
union approved: 14 first-parent and 5 benchmark paths disjoint,
all 19 exact respective-parent bytes. Only five docs/city paths added
relative to verified staging: PERFORMANCE.md and external measurement,
report-validation and scene prerequisite scripts/tests. No product,
edition, runtime, export preset, existing workflow, manifest or Master
gate changes. Author 8/8 and independent pure contract 6/6 are prior
separate-source evidence.

Initial integrated focused launch was interrupted by cloud reset before
a result returned; not counted. Both genuine original Git parents were
fetched after supported reattach, their real common ancestor reconfirmed,
and local staged merge exactly reproduced 7a220b25ea579fe7a8dc3e723a8f7149c32d5b3b.
Actual recovered integrated command in docs/city:
LIMINAL_NATIVE_GRAPHICS_GODOT=/usr/local/bin/godot python -m unittest -v
test_measure_native_graphics **8/8 passed** (2.399 seconds). Actual
Godot 4.8 GL Compatibility and Forward+ headless correctly refused
benchmarking, including requested screenshot mode; no numeric draw
cadence or images reported. Separate real mounted source prerequisite
checked same scene, original→512→restored original and rejection of
movement, foreign profile, wrong nonce and false 256/512 status.
Python tests exercised synthetic contract data (not performance):
strict interval/cardinality bounds, exact nearest-rank statistics
retaining outliers, duplicate/malformed receipt rejection, known
software refusal, unknown counter omission, and new directory/profile
path rules.

The user-run documented external tool uses disposable local profiles,
fixed same-pose phases, 60 post-draw warmup notifications followed by
240 actual post-draw intervals per phase, bounded timeouts and optional
own-viewport captures only on a validated graphical desktop. These
would measure end-to-end draw callback cadence, not GPU execution
time, display scan-out, input latency or guaranteed FPS. Actual native
renderer/GPU identity, frame timing, screenshot output, platform
native behavior, AAA quality and graphics defaults remain unverified.
No captured native images or fabricated telemetry in this run.

Expanded product regression rerun after physical locked dependency
installation (lifecycle scripts disabled), external Fontconfig cache,
same six opt-ins (three Godot executables and disposable local IPv4
TCP/Docker/Home Assistant fixtures), Node v24.24.0/Godot 4.8,
node --test --test-concurrency=2: **1,784 total, 1,762 passed,
3 skipped, 19 failed, zero cancelled**, exit 1. All 19 established
restricted-host Discord AF_UNIX listen EPERM in test/presence.test.js
(19 exact code and message witnesses), counts unchanged from OCR parent.
CORE scripted-offline rehearsal exit 0/cloudUsd 0. No green full suite,
native performance or graphics release claim. Next Frontier 80/400
(20%), broad 0/100, Master 0/8 unchanged. No criterion credit, branch
update, CI, main merge or release.
