# LIMINAL OS — The Living Digital Civilization

> A world beyond the interface.

The December 25, 2026 owner specification consolidates the next work into ten
phases. It is an additive scope and acceptance index, not a replacement
application, operating-system kernel, second task database or reset of the
existing roadmaps. Keep the established MIT license, local single-player mode,
and all three client editions. Preserve user profiles and existing tools.
Real operations and clearly labelled fictional simulation remain distinct.

## Phase 0: verified audit checkpoint

At 07:23 UTC on December 25, live main was
[`3341c8b6`](https://github.com/crabmane/liminal-os/commit/3341c8b6b37e4c2d418bf31ff962e51d7ea64465),
the external merge of [#224](https://github.com/crabmane/liminal-os/pull/224).
This audit uses the staged candidate
[`b36b6fd`](https://github.com/crabmane/liminal-os/commit/b36b6fdf10c50b5d5571cf60f769b20739ee6d16),
tree `5950b1943167bc52afa0934e5088da49e5bc7450`; it contains integrated
source slices not yet represented by a merged release. GitHub's comparison
reported the branches diverged, 78 commits ahead and four behind. Do not
replace current main with the staging branch or merge overlapping PRs blindly.

The branch inventory was read across three pages; the two open PRs at the
snapshot are [#227](https://github.com/crabmane/liminal-os/pull/227)
(Update Center, acceptance and audit) and
[#226](https://github.com/crabmane/liminal-os/pull/226) (another session's
contrast evidence). Source staging tracks include 3D distribution
`f41d3e1b`, stable preflight `170acb6f`, updater/Comfort repair
`7ab0244d` and the unified Enterprise/Hypernet/City candidate above.
Earlier finished branches are history, not duplicate work assignments.
Re-read the live refs, exact PR check runs and active branch owners before
every integration. At audit, #227's exact `95e6efb` head had 18/22 checks
passing, an actual Intel Mac rewrap failure, two cancelled Apple Silicon
jobs and one active job. The staged repair is not green CI or a merge.
No blanket retry or failed-gate bypass.

Reviewed project guidance and architecture, the source module and test
inventory, current branch and open PR inventory, and the existing narrow
acceptance manifests. The new documentation does not alter runtime or tests.
Fresh Linux/Node 24.24.0 checks on the staged tree:

```sh
node --test test/enterprise-schedule.test.js test/organization-census-mcp.test.js test/city-layout.test.js
```

7/7 passed (recurring restart/approval and scope; five actual stdio census
cases; canonical spatial registry). This is narrow source evidence. A prior
recorded staged suite reported 645 tests, 625 passing, one intended skip,
19 local AF_UNIX EPERM listener failures. That full run was not repeated
as part of this docs-only audit. A passing source fixture, synthetic
provider, or generated archive is not a live-model, native-render, physical
Raspberry Pi or installation/trust test. No stable downloadable release
is established by this checkpoint.

## Reuse and integration map

| Authority or surface | Actual current seam | Boundary and next work |
|---|---|---|
| Electron operational authority | `src/harness/{db,index,runner,events,auth,tools,workers,providers}.js`; existing SQLite and typed events | Retain one authoritative writer. Version and authenticate local commands/events; no renderer credentials or arbitrary shell. |
| Godot isometric 2D | `editions/godot/src/liminal_core.gd`, `profile_lease.gd`, `worker_once.gd`, `runtime_status.gd` | Local single-writer profile and explicit one-use worker; not the same runtime/database as Electron. |
| Godot immersive 3D | `editions/godot-3d/{city,core_snapshot,crew_report,traveler}.gd`, pinned registry | Local traveler/notebook/spatial state and explicit read-only observations only. No direct live profile access. |
| Organizations and employees | `src/core/organizations.js`, `src/harness/{hr,crew,classes,office,progression,feedback}.js` | Startup-bound organization scopes; IDs and permission revocation survive recovery. No rank or fictional state grants tools. |
| Real work and economy | `src/harness/{automation,task-budget,economy,model-usage,conference}.js` | Exact review → dispatch → persisted receipt. Distinguish reported/estimated/unknown cost from actual confirmed expense; fictional economy separate. |
| Knowledge | `src/harness/{memory,knowledge}.js` and existing Archive | Exact revision, provenance and scope; no wholesale scans, imported instructions, or silent cross-employee transfer. |
| Apps and integrations | Existing panels, `src/core/mcp-client.js`, `scripts/mcp-receipts.js`, `src/harness/plugins.js` | Add narrow capabilities behind review, not a placeholder panel or generic remote shell. |
| Home infrastructure | `src/core/telemetry.js`, `src/ui/server-panel.mjs`, existing workers | Read-only local host metrics first; unconfigured remote hardware and unavailable fields labelled. No LAN scans, credentials, or exposure by default. |
| Fictional world | Existing colony, world registry, property, casebook, city and narrative storage | May project real persisted activity, never dispatch work or change actual permissions. |

The 2D and 3D renderers can consume reviewed versioned projections today.
Future shared writes must use the authoritative runtime rather than opening
other edition live profiles. Plan compatibility migrations and a paused
restore before introducing a new command. An explicitly authorized
headless service may continue while a client is closed, but existing
application-lifetime jobs do not prove this service exists.

## Ten-phase integration sequence

The [machine-readable feature inventory](FEATURE_INVENTORY.json) binds each
broad feature to a phase, dependencies, evidence, limitations and individually
reviewable acceptance criteria. Dependencies require a tested usable contract
before dependent code; they do not require perfect parity on every platform
before an independent source slice. Do not close a broad phase until all of
its feature gates pass. Each phase cross-references the narrower canonical
roadmap; update those documents with actual evidence, not an invented total.

| Phase | Deliverable and first useful vertical slice | Existing evidence / next gate |
|---|---|---|
| 0 | Exact baseline, branch ownership, manifest and integration sequence | [Multiverse evidence](../multiverse/DEVELOPMENT_STATUS.md), [Living Hypernet catalog](../multiverse/LIVING_HYPERNET_CATALOG.md), [Enterprise manifest](../multiverse/ENTERPRISE_STATUS.json), [City manifest](../city/CITY_STATUS.json). Baseline audit partial until current candidate passes. |
| 1 | One scoped persistent original-world real task from shared command/event interface; exact approval, stop, receipt and reopen, then secure other clients. Continue existing recurring policy and budget ledger before more connectors. | [Runtime architecture](../multiverse/ARCHITECTURE.md), [Threat model](../multiverse/THREAT_MODEL.md), [Workers](../WORKERS.md). Start with local authenticated typed operations and an independent disposable CLI/client; no new public listener or live provider call. |
| 2 | Two isolated organizations, persistent employee office and real approved task linked to actual records, existing conference board, training and costs; then sixteen scoped corporate departments. | [Enterprise roadmap](../multiverse/ENTERPRISE_DISTRICT.md), [Conference board](../multiverse/CONFERENCE_BOARD.md), [Treasury](../multiverse/TREASURY_ESTIMATE.md), [Living Hypernet](../multiverse/LIVING_HYPERNET.md). Keep one authoritative HR record and revoke on dismissal. |
| 3 | Import a selected bounded actual document, cite exact revision, search and edit only approved memory scope; verify reopen, restore, delete and denied foreign request. | Existing FTS/knowledge graph and citations in [Living Hypernet status](../multiverse/LIVING_HYPERNET_STATUS.json). Build Grand Library with real scoped storage, then opt-in local semantic retrieval. |
| 4 | One genuine new local productivity application or existing scoped integration with actual operation, conventional route and persistence. Expand retro desktop, Hypernet, CRM, correspondence and external integrations individually. | [Calendar](../multiverse/LOCAL_CALENDAR.md), [Enterprise launch rehearsal](../enterprise-launch-rehearsal.md), [World SDK](../multiverse/WORLD_SDK.md). Never mistake launcher, draft, bookmark or fixture for full functional app. |
| 5 | Expand adjacent City district one actual functional tool at a time; preserve collision, stable IDs, keyboard/pointer/menu route and local save. Add continuous projections only through an authorized runtime contract. | [City roadmap M0–M12](../city/IMPLEMENTATION_ROADMAP.md), [Building API](../city/BUILDING_API.md), [3D roadmap](../multiverse/GODOT_3D_ROADMAP.md). Existing Central + bounded Memory, Technology, Agent and Research annexes; other districts, fully persistent construction, transportation and society are still open. Existing optional narrative/arrival stays separate. |
| 6 | Technology/data-center first: one true local-host telemetry panel with source time/unknown values and no external connections. Later one explicitly configured authorized read-only server endpoint; separate approvals for Docker/Home Assistant/NAS/server controls and remote workers. | [Workers](../WORKERS.md), [Raspberry Pi](../RASPBERRY-PI.md). Measure real device; no auto-discovery, public port or physical support invented from ARM64 CI. |
| 7 | One scoped local creative project with original versioned assets, real reviewable storyboard/episode artifact and deterministic local render/export. Add authorized editor integration and production queues only after real checks. | [City asset pipeline](../city/ASSET_PIPELINE.md), [Enterprise artifact workflow](../enterprise-launch-rehearsal.md), [Multiverse roadmap](../multiverse/ROADMAP.md). Preserve CROSSROADS and its canon stores; no automatic external publishing. |
| 8 | Validate a data-only third-party extension from isolated profile, compatibility and dependency refusal, explicit safe removal/rollback. Then opt-in LAN/shared data with authentication and isolation before multi-user writes. | [World SDK](../multiverse/WORLD_SDK.md), [Plugin SDK](../PLUGIN_SDK.md), [Threat model](../multiverse/THREAT_MODEL.md). Existing private worker is not multiplayer. |
| 9 | Synchronize all editions, compare actual same scoped task/receipt and compatibility, run exact candidate native/packaging/upgrade/rollback/security/accessibility/performance/live-consent gates and publish only once validated. | [Release checklist](../RELEASE_CHECKLIST.md), [Staged release check](../STAGED_RELEASE_CHECK.md), [hands-on test guide](../multiverse/HANDS_ON.md), [City performance](../city/PERFORMANCE.md). No percentage or public stable asset from preview tests. |

Phase 6 and 7 are **new explicit workstreams**, not a rename of existing
Server Room or CROSSROADS. Home controls must be opt-in and fail closed;
real telemetry, approved external connectors and fictional infrastructure
models are separate. A fresh actual game editor/creative workflow can run
locally even if no external media API is authorized. The existing proposed
corporate departments, 24 desktop applications, twelve city district targets,
provider and integration families, and five creative series are included
in the grouped inventory; subdivide them into specific reviewed gates as
they become concrete. Every supported operation needs a test before it may
be included in the release notes.

## Priority and sequencing of changes

1. Resolve actual native regressions in existing #227; sync its validated
   repair with current main and obtain all exact-head required checks. Keep
   actual failure, cancellation and pending results separate. Do not merge
   the other session's #226 without reviewing its ownership and evidence.
2. Integrate focused 3D distribution and preflight work once upstream is up to
   date and native gates permit. Preserve old entry points and bundle notices.
   Reconcile staged source slices in manageable PRs; no repeated duplicate CI
   fan-out, no whole-repo rewrite.
3. Continue the next authorized source slices against the unified tree while
   platform checks run: scoped authoritative core projection and one actual
   adjacent functional City/building route. No placeholder UI or duplicate
   task authority. When reusable boundaries pass, implement new local home
   telemetry and creative project workflows.
4. Each workstream uses isolated branch/worktree, scoped changed files, real
   fixture test through the user's entry point, before/after failure evidence
   where appropriate, independent review, and documented exact commit/tree.
   Merge reviewed own work only when exact applicable required checks pass and
   main is current. The owner's merge-and-continue instruction does not
   authorize skipping a gate, retrying cancelled jobs indefinitely, accessing
   secrets, spending funds, or making a public release before validation.
5. No claim of 100% or stable release without current evidence. Consent for
   live provider inference, device access, signing credentials and external
   operations remains separate. If unavailable, record the specific blocker
   and continue independent verified local work.

## Measuring progress

The new inventory contains **42 grouped feature gates / 168 explicit
acceptance criteria**, with per-feature evidence and remaining work. None of
these newly consolidated broad gates has all criteria independently verified
on the integrated candidate: **0/42 full unified gates (0%)**. Five specific
criteria do have scoped evidence: the active repository inventory, exact-head
audit status, reviewed recurring-policy restart and single catch-up, disarmed
policy refusal, and one actual local recurring output with persisted approvals.
The criterion numerator is therefore **5/168 (2.98%)**. Neither percentage is
a measure of how much existing software works. Earlier narrower gates and
source evidence retain their own verified counts in their existing manifests.
Do not average incompatible prior percentages, award progress for file/commit
counts or promote a status because the interface exists. Each verified
criterion includes its evidence reference, observation time, source paths and
scope limitation; update its record and recalculate the denominator
transparently if the owner expands scope.

The documentation contract test `node --test test/civilization-feature-manifest.test.js`
passed **2/2** on Linux/Node 24.24.0. It validates the schema, IDs,
status vocabulary, phase ordering, dependency DAG, repository evidence paths,
verification records and calculated progress. This test is structural only,
not evidence that a feature or platform works.
Historical source/fixture evidence, native hosted evidence, hands-on devices
and live providers are separate. A missing native test is unverified, not an
inferred pass or failure.

Every development status report should identify the exact base/head, changed
files, checks executed/pass/fail/skip, known environmental constraints,
limited source versus graphical/native evidence, operational/fictional
boundaries, residual risks and next actionable milestone. Release is gated
by all approved acceptance and the existing checklist; incomplete scope must
not be renamed a stable release.

## First post-audit functional slices

Technology District: a collision-checked west courtyard annex with a physical
CORE terminal and conventional navigation reuses the existing explicit
read-only observer. Registry v3 preserves the earlier stable IDs and saves.
Actual source walks, tampered-registry refusal, compact keyboard routes and
a separately started synthetic local CORE task passed; no new runtime
permissions, automatic connections or hardware data. See
[City design](../city/CITY_DESIGN.md).

Home infrastructure: Electron's existing Server Room now measures actual
active profile filesystem allocation capacity, free and available space on
explicit request. Exact byte counts, unavailable/invalid response handling,
world-switch refusal, and no path disclosure or passive polling are covered
by 20 focused source tests. See [local storage measurement](../home/PROFILE_STORAGE.md).
Neither slice satisfies an entire new broad gate or establishes native or
remote-device support; the audit's criterion numerator remains unchanged.

## Next independently validated source slices

- Agent District: a physically connected north workplace corridor reuses the
  existing explicit read-only selected-identity crew roster and observer.
  Registry v4 preserves prior IDs and layouts. Desks are unassigned and
  static; a manual read displays real bounded task-count data only at the
  local kiosk. Source walking, registry refusal and actual synthetic CLI
  observer are demonstrated; no live AI, actual occupancy or native proof.
  See [City design](../city/CITY_DESIGN.md).
- Scoped MCP operations: a separately authorized local stdio grant exposes
  only aggregate actual project, task, tool-approval and workflow-review
  counts from one selected original world. A previous census grant cannot
  use it. Read-only and query-only database access does not instantiate
  the harness or dispatch queued work; SQLite may create bookkeeping
  sidecars. Two disposable organization profiles and real approval states
  passed 19 independent focused tests; no live remote client or native
  platform proof. See [operations MCP](OPERATIONS_MCP.md).

These remain partial broader gates rather than an increase in the strict
criterion numerator.

### Creative Production: manual Storyboard Studio

The existing Electron Media Production Studio now creates a genuine
owner-authored timed planning artifact (`storyboard.json`) in the explicitly
selected existing project. Positive millisecond scene durations determine
ordered start/end times, with shot/action/dialogue and sound notes. Exact
text/hash preview, native cancel-default consent, scoped single-use ticket
with post-consent workspace validation and exclusive no-overwrite writer
are used. Reopen, stale/cross-world ticket, unsafe file, actual output and
all three export modal guards passed focused source tests. This is not a
rendered video, generated content or approved CROSSROADS canon. See
[Storyboard Studio](STORYBOARD_STUDIO.md). Native actual UI acceptance,
media rendering, licensing and broader criteria remain unverified.

### Research District: session-local evidence tool

A collision-aware fourth annex connects the existing courtyard with a
functional 3D pasted-text reader (also available conventionally without
travel). It hashes the exact entered session text and performs bounded
case-insensitive literal matching with verified line numbering; no file
read, URL fetch, saved research, provider inference or claim verification.
Actual source keyboard, focus, undo reset, compact panels, physical return,
registry v5 pin refusal and old note persistence were exercised. Prior
seven kiosk coordinates/order and saved layout v1/v2 are preserved. See
[City design](../city/CITY_DESIGN.md). Evidence retrieval remains distinct
from externally researched facts or a shared persistent library.

### Creative Production: printable contact sheets

The Contact Sheet Desk turns an existing canonical owner-authored
`storyboard.json` into a deterministic static, printable HTML shot-card
layout. It reuses the existing bounded artifact reader and writer,
regenerates canonical storyboard bytes and timings, verifies source
identity/hash again after native approval, and creates only the fixed
new `storyboard-contact-sheet.html`. Safe text-node preview, escaped
output, fixed offline CSP and reciprocal export modal guards were
exercised in actual source tests. The original source is not changed.
See [Contact Sheet Studio](CONTACT_SHEET_STUDIO.md). This does not render
footage, synthesize images/audio, approve canon, or document a completed
native or physical print test. Broader creative gates stay partial.

### Enterprise District: historical operations report review

The sixth bounded city area adds a physical Enterprise office desk and
a conventional shortcut. It accepts only the closed counts-only format
of an explicitly authorized local organization MCP operations report.
The entered text is hashed, bounded counts and their relationships are
validated, and the result is labeled unverified historical data. Actual
disposable reports from two independent organization scopes exercised the
existing real MCP query and the 3D review path; the foreign grant was
refused and source databases unchanged. The panel cannot establish
provenance, switch organizations, grant access, execute work or persist
a report. See [City design](../city/CITY_DESIGN.md). This is a narrow
read-only review, not a live shared Enterprise runtime or completed gate.

### Beyond the Curtain: December 25 expansion
The [additive roadmap](BEYOND_THE_CURTAIN.md) maps the seven requested
phases to existing core, world, creative and integration workstreams.
Current exact release head still has a cancelled native check. Preserve
original assets, safe optional fiction and authorization boundaries.
The new master inventory adds five grouped gates/twenty criteria: Curtain
Archive/Dream Council, Infinite Retail, live chat adapters, Broadcast
District and permission-gated viewer events. The preceding 5/168 (2.98%)
snapshot is historical; the expanded strict total is **5/188 (2.66%)**,
0/47 fully verified broad gates. Increased scope does not mean lost
features and this is not feature maturity or release readiness.

### Home infrastructure: measured versus unavailable counters
The existing Server Room now preserves genuine zero but marks missing,
malformed, unsupported or overflowed native CPU/RAM/process metrics
unavailable; a failed app metrics producer does not discard otherwise
valid local OS readings. Explicit local-volume measurement remains
separate from passive panel updates. Independent source review passed
18 focused tests plus 4 follow-up tests; the integrated targeted suite
passed 17/17 including actual local OS counters, malformed fixtures,
storage and manifest tests. See
[Server Room telemetry](../multiverse/SERVER_ROOM_TELEMETRY.md).
Native Electron sampling and external home-device management remain open.

Integrated check at 09:39 UTC, after Curtain Archive: the separately
combined stable-repair/new-source working tree
`127fc6ab53746eb1cbc90ce160bbe34b69d9d706`
(tree `34b6a9f6144c615d35e49ec1e2e9679d7e078578`) ran the actual
full Node suite on Linux/Node 24.24.0: 699 tests, 679 passed, one
intended skip and 19 known restricted-host Discord AF_UNIX listen EPERM
failures. Offline core rehearsal exited 0. No failures were skipped or
changed. This is a local combined source check, not an all-green native
release candidate. The corresponding staged focused source is
[11266ce](https://github.com/crabmane/liminal-os/commit/11266ce151935e8061a1678941c75a09e4b80895).

### Combined source regression and actual portable check
At 10:04–10:06 UTC, combined local candidate
`bbd066753c8ee8de62f18cc137fe63a1668646f3`
(tree `b4f433eeb2573eee57e5d0d2f0dcf0937f6a1216`, staged focused
source [83d6522](https://github.com/crabmane/liminal-os/commit/83d6522372876e7a245c58e1100d148123b8b372))
ran full source suite on Node 24.24.0: 738 tests, 718 pass, 1 intended
skip, 19 existing restricted Linux Discord AF_UNIX listen EPERM failures;
offline rehearsal exit 0. Initial release check lacked the official
Electron distribution in this checkout. After verifying the previously
downloaded exact official Electron 45.6.1 Linux x64 archive SHA-256
`c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`
and restoring the local untracked runtime folder, actual full
`npm run release:check` exited 0: version 0.48.1, 30 license-audited
lock packages, 255 files, identical repeated archives SHA-256
`0cd2faa5de86c886c2bc2149e193b51822101887dda36bdd067e6bdf59ba315e`,
problems []. The check itself cleans its temporary archive folders. This
is not native installer/graphical or final hosted evidence, and does
not erase the 19 source-environment failures or the open #227 gate.

### Strict criterion progress after reviewed portable policy evidence
A sixth narrow criterion now earns scoped verification: viewer_events-1
(strict normalized scope, untrusted command parsing, bounded rate/replay
denial and emergency off). The independent 7/7 tests and actual bundled
portable runtime evidence from staged `239ff8d`/ `15befda` exercise
the isolated default-off, per-instance proposal policy. This does not verify
real provider connections, shared limits across multiple instances, actual
cosmetic effects or viewer UI. The prior snapshot 5/188 remains historical;
the updated inventory is **6/188 (3.19%) individually verified criteria**,
**0/47 fully verified grouped gates**. No feature-wide completion or
stable release is implied.

### Combined direct navigation regression and portable check
The 10:18 source regression on local combined tree
`d62d4d497fbd430a0a8158090be4f1681634efed` found one real additional
failure beyond the 19 environment-limited Discord tests: the newly
registered Dream Council panel was accessible via Curtain Archive but
not directly listed in the Nexus district's tool list. Added the actual
direct Nexus route rather than changing the route coverage assertion.
Focused unchanged colony route/actual Council tests passed 17/17 on
both source and combined trees; no test skipped.

On that earlier exact combined tree the full local portable Linux
`npm run release:check` passed (version 0.48.1, 30 audited lock packages,
262 manifest files, two archives matched SHA-256
`e9a8c28903e0060e95002fda3078aaeedce57f6b48522aa5f480a62a220f9cd1`,
problems []). The actual source suite for that earlier tree was
758 total, 737 passing, one skip, 20 failures including the direct
route regression above and 19 known local AF_UNIX restrictions.
Offline rehearsal exited 0. This is not a green release gate or a
native installer/GUI result.

Rerun after the direct Nexus route fix, combined runtime commit
`2e2e5d5083c28cad4b3bda93e0819bbfdb49cff1`
(tree `929be9821c649156a316e59b92b9590324f71186`, same runtime as the
subsequent docs commit): 758 tests, **738 pass**, one intended skip and
19 existing restricted-host Discord AF_UNIX listen EPERM only. The real
additional route regression is corrected; no gate excluded.

### Latest combined Broadcast/Archivist source and portable verification
At 10:32–10:34 UTC, combined source
`ac677ad18150ddbe6ed0feb4d78cd7eeba867806`
(tree `2026f1c0396d733646fd735285b2d1a72f455bac`, focused staged
source [fa612b9](https://github.com/crabmane/liminal-os/commit/fa612b94f86eac497377e0155a28bdfb8b56daff))
ran the full actual Node suite: 776 tests, **756 pass**, one intentional
skip, 19 unchanged restricted-host Discord socket EPERM failures.
Offline core rehearsal exited 0. Full local `npm run release:check`
with the previously SHA-verified official Electron runtime passed:
version 0.48.1, 30 license-audited lock packages, 265 manifest files,
two archives matched SHA-256
`62fc34a646fd09cc4771ef7fc4438e7270d7db53cfd8eab0f2590f9e16ece423`,
problems []. No live accounts, native graphical tests or public
artifact were exercised by this source/portable check; hosted stable
candidate is still separate. On previous #227 head fb301ea 21/22
checks completed successfully with Apple Silicon cancelled; fresh
current-base f73c25f registered checks are still in progress, with
a new Apple Silicon Electron acceptance cancellation lacking steps.
No merge or release gate waived.

At 10:41 UTC, exact combined local candidate
`a9d6b47d599ba191743f038a1e3567121654a28d`
(tree `bf1ea3d4c1b9f38cdb6c2a761e3e34b1024a3f5b`,
staged focused source [e56209a](https://github.com/crabmane/liminal-os/commit/e56209ac0d5a31e821b4c335f6b8db53a99daac2))
ran full Node source suite after Google OAuth and Kick relay foundations:
791 tests, 771 pass, one intended skip, 19 unchanged restricted-host
Discord AF_UNIX EPERM failures. Offline rehearsal exited 0. No other
source failure reported. Actual native gates and live account tests
remain independent; no exclusions or disabled assertions.

### Combined YouTube desktop source regression
At 11:00 UTC the exact combined runtime
`6288feba28b62bf17ebd75ac3fb4751b64eba6f3`
(tree `c15a2ffaa6feb13a2efc7bae96a27cb19922ca0f`, focused
[beea971](https://github.com/crabmane/liminal-os/commit/beea9715cd2eee16131dff5563138ea005004248))
ran full suite 817 tests, 796 pass, one intended skip, 20 fail
(19 known restricted Discord sockets and one genuine integration fixture
mismatch). The combined branch preserves the existing Arrival tutorial,
whose passive `cinematicGet` read was absent from the new fixture's
explicit allowlist. Updated only the fixture to handle that known
read (asserting zero arguments, returns disabled/seen opening) and retain
the prohibition of any other unexpected action. Both actual viewer tests
and full rerun on combined `8e08e99e12fcd0f5bb27c96b556b7d43b2ce548a`
(tree `02bd72a45e214c0531b43c9de1f0e1235ed0256d`) passed 797 of 817,
one intended skip and the same 19 environment failures. No other
failure or disabled gate; offline rehearsal exited 0.

### Reviewed Broadcast foundations and current candidate (25 December)

The focused source staging ref
[60950fea](https://github.com/crabmane/liminal-os/commit/60950fea483f81183dbe43ddddf529247154bb51)
(tree `14b1e6ad48b73f42bee005ce0e3966169be21788`) incorporates
independently repeated Linux portable runtime evidence, scoped
local-only Kick HTTP transport, app-token introspection and strict
RSA retrieval/verifier trust. The independent corrected key-boundary
review passed 49/49 focused tests, including real localhost-only signed
synthetic HTTP. The integrated official full suite was 837 total,
814 pass, 19 unchanged restricted-host Discord AF_UNIX EPERM and four
skips; actual local CORE rehearsal exit 0. See
[Beyond the Curtain evidence](BEYOND_THE_CURTAIN.md). No live provider,
public webhook, actual account, GUI or stable release is verified.

As observed during this checkpoint, PR #227 exact
`f73c25fcb2bbbd192a597cd48eae4d9c4091a22c` was 16 of 22 checks
successful, four real packaged native journeys running and two
Apple Silicon allocation/pre-step cancellations. No gate skipped;
do not claim stable or merge before the applicable exact-head checks
are successful. The feature inventory remains **6/188 (3.19%) of
narrow acceptance criteria and 0/47 full grouped features**. That
strict gate count is not a representation of how much code works.

### Native release gate update (25 December)

The exact staged release PR #227 `f73c25fcb2bbbd192a597cd48eae4d9c4091a22c`
finished with 19 green checks, two Apple Silicon cancellation-before-step
results, and one actual Intel Mac packaged real-key failure (job
160054566065). The actual log/synthetic screenshots show the chosen
fixture's native Go To Folder sheet remained open with the typed path
and the pasted ABYSSAL import form remained at Preview; the latter
clipboard fixture matched before/after Command+V. The earlier exact
product candidate `fb301ea` passed both real journeys, and only README
changed before `f73c25f`. Native event timing/activation is plausible,
not a proven root cause or application/storage regression.

Independent review approved author test-only commit
`49eb55cfe3e3ae8b65f849b6cae322c2038578f5` (tree
`77e00a50553e9fdfca010b65f21a73f4030d0859`) for native CI:
82/82 Python unit/expectation tests and actual Linux Godot4.8
chosen/pasted headless fixtures passed. Runtime code, acceptance
assertions, expected profile fixtures, original final acceptance
and no-replay rules remain; the Mac chosen-file harness observes
native focused field/exact path/transition before proceeding,
pasted-focus turn and preview are separated and capture diagnostic
screenshot. No claimed internal Godot AX control or native fix proof.

Actual updated PR #227 head
[80e4681](https://github.com/crabmane/liminal-os/commit/80e468121d92d59c02b735e5decbb234b211ad28)
matches the reviewed tree and exact prior parent; main remained
`3c1c3a7d9c8ad2cf0ae5734eefac71f6a9eb5c13`. Fresh required
cross-platform check matrix has started on the new head.
A pass from earlier head or cancellation is not a verified result
for the replacement. No merge or public release before all
applicable exact native checks and release gates pass.

### 25 December 15:18 UTC — current stable and expansion evidence

Separate expansion source has 10/188 independently verified narrow acceptance criteria (5.32%) and 0/47 complete broad feature groups, not a code-volume estimate. The new narrow Retail criterion covers actual seeded finite 12/24/48 navigation, stable logical geometry and bounded true recycling, with independently verified actual collision and teardown; other Retail/City, real storage, native graphical and live gates remain open. See [Beyond the Curtain evidence](BEYOND_THE_CURTAIN.md) and the machine-readable manifest. Earlier 5/168, 6/188, 8/188 and 9/188 figures are historical checkpoints.

Combined integrated source before pooling (`57933e2365f86ba8c617fa78c49b097a35f97639`) regression with disposable TCP/loopback opt-ins: 1,114 tests, 1,093 pass, 19 unchanged restricted-host Discord AF_UNIX EPERM failures and two skips. The two stale UI test assertions from the previous broader run were strengthened to require the additional resource MCP close and immediate old-world Storage detachment; no runtime gate weakened. The latest repeat Linux dev package at prior `02b3bf2f06707b4f79c969c5a4d6e23f4c23b9d8` had 387/388 tests pass per byte-identical archive, one optional Unix skip and zero failures. It is not a public release or a desktop native install.

Separate release PR [#227](https://github.com/crabmane/liminal-os/pull/227), exact `98bdef1734a62f48caa874eb62321d68c97ba78d`: 17/22 green, four still in progress and one actual other-system Intel Mac failure at this checkpoint, job [160152738245](https://github.com/crabmane/liminal-os/actions/runs/51799672592/job/160152738245). Both Electron Mac, both Mac Godot upgrade, export and all four independent rebuilt archive checks on Intel Mac passed before the contrast stage. All 20 second-machine unit tests and 11 contrast unit tests passed; actual native first Comfort frame recorded rewrapped=True, and original strict assertion rejected it. All remaining reported screens were not flagged. The flag represents byte difference, not proof of changed geometry. Independent test-only diagnostic `44844c202e01b493096d9f05d30b8a2c4ba63803` records bounded geometry/pixel extent, focus and clock without weakening any 4.5:1 or no-rewrap gate; synthetic actual Station focus notification can update real clock after stopped Timer, but no evidence yet proves this caused native failure. No blind retry or public stable publication.

16:02 UTC workspace reset recovered latest durable staged source b04707f from GitHub; exact pinned dependencies restored and fresh 1134-test source run,1113 passing,19 baseline host socket errors,2 skips, CORE0. Lost local-only follow-up branches and development package binaries are not considered current downloadable output; recreate and independently verify before marking complete. Stable diagnostic remote object and PR preserved.

16:28 UTC stable PR #227 exact `98bdef1734a62f48caa874eb62321d68c97ba78d` terminal **20/22 passed, two actual Intel Mac failures**. Independent other-system contrast job160152738245 first Comfort pixel-stability failure despite all four archive checksums matching. [Packaged native job160152738456](https://github.com/crabmane/liminal-os/actions/runs/51799672592/job/160152738456) failed only chosen-file journey run1 at startup: `Lease: True` but readiness observer reported no window and System Events assistive access denied (-1728). Actual decoded synthetic failure screenshot shows centered visible normal LIMINAL Godot window with foreground app menu; readiness recognition or late timing is plausible, not yet proven. All later native pasted/other key journeys, POOLNET rest and TextEdit clipboard after exit passed on this exact head. Original no-replay/real native key and saved fixture checks remain. New exact diagnostic object `d122d232b555ec676996e0bfd898d3427a36e443` prepared for contrast only; do not start fresh CI until independently reviewed focused startup-observation fix is added; no blind retry or merge.

### Cross-edition one-use workforce read (source; 25 December)
Actual scoped SQLite counts served by the existing Electron authority with a separately approved one-time capability are consumed by both Godot clients. Independent and integrated tests verified replay refusal, changed-source rejection and cleanup. **11/188 narrow criteria (5.85%), 0/47 broad gates**. One read-only operation is verified, not shared writable state, full parity, live provider or native platform/device evidence. See [transport evidence](WORKFORCE_LOCAL_TRANSPORT.md).

### Local Calculator, Phase 4
Corrected exact `5df024df5d77312e04b1cdb5f4f1a4fd921c579c` independently passed 7/7 and root integrated10/10, including actual Station held world-refresh and detached evaluation refusal, pre-existing pin scope and immediate input/result scrub. The previous exact parent was refused on that same case. Dedicated bounded no-IPC local arithmetic is accessible through Station desktop and existing physical desktop doorway. See [local calculator](LOCAL_CALCULATOR.md). This is one working app, not full desktop/personal applications or native GUI completion.

### Repeated Linux workstation package (source 14f8140)
Actual source local f56876b2223d777acf5770be98902b4913fff7a0 and staged remote 14f8140e12cf3d7ea94ba454e72dd502155a25f9 share tree486941f1e497b2c40c2ac3c5e6499321e768de0e. Official Electron45.6.1 archive SHA256 c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c; all72 extracted member bytes checked. Two independently staged clean source packages, identical 125,014,101 bytes each, SHA256 c3ade1dfce85739523d70c27856623d7ac75b2baa9e966f5f15a2c47c05e02ca. Moved extractions independently verified 330/330 checksum/executable members each, 290,222,992 total bytes with manifest SHA256 9548642721607a9bc5ed03ffc787662a43718db975777dd4f4d124fdd5a45198. Actual included Electron45.6.1/Node24.23.0/SQLite3.54.1 Run-As-Node focused workforce, office, private broadcast, home and lifecycle tests **52/52 each**, no failures/skips. Test-only fixtures added after integrity verification. No native GUI, other system, physical device, signing, external provider account or stable release proof. Later Calculator source is not included in those archives.

### Employee Office historical evidence and actual host CPU sampling
Independent corrected exact Office `9e11edd81d946dab9885c3ae5a38d3be3a96d362`, tree `d5619f943600eda064f68d140ac5e113dedb32db`: author19/19, independent12/12 plus held second-read detached/selection/world cases. Actual canonical bounded SQLite desk-assignment receipts for exact currently assigned employee; original held A→B→A was independently reproduced, now separate metadata-only revision check before render refuses. No calendar-to-employee link, schedule, attendance, capacity or permission fabricated. See [office assignment evidence](OFFICE_ASSIGNMENT_EVIDENCE.md).

Independent corrected exact CPU `ba84d42aa2d4fdadda43d4141a68913b2396b2a6`, tree `761f3c7134c7979a4c5a5625d2950391f100adbd`: author36/36, independent32/32, actual OS counter sample interval253ms. Existing independently scoped explicit native action reads only aggregate CPU busy/idle difference, unavailable on malformed/reset/topology/clock; no per-thread identity or raw counters, storage, background polling or GPU claim. Actual ten-service cleanup fixture ran eleven no-failure/individual failure scenarios and always invoked all services. See [CPU utilization](LOCAL_CPU_UTILIZATION.md). Root integrated focused56/56; strict11/188 narrow gates, 0/47 broad unchanged. Native GUI, device, all integrations and broader platform/release criteria remain open.

Combined source regression initially exposed the missing direct Calculator district registration; original colony invariant rejected the indirect-only route. Added explicit Nexus entry and actual direct click/back test, without weakening the invariant. Independent21/21 route/launcher/arithmetic pass. Full integrated rerun 1,165 total, 1,144 passed, 19 unchanged restricted-host Discord AF_UNIX EPERM failures and two skips; actual offline CORE rehearsal exit0. No other observed source regression; full native matrix still required.

### Employee-linked calendar backend migration (UI pending)
Independently reviewed exact `7dd8d5fd5b2c691fa7d83a44b1636a8dca2fef23` tree `6f6087cc80a24f0bdb29e43b8dd0685a36ddecbd`. Existing v1 owner appointments remain untouched until an explicit accepted active employee link; v2 adds nullable employee link, preserves legacy unlinked records, former historical links and fresh backup revision, refuses foreign/orphan/malformed data, stale revision and old owner-action link injection. Read-only metadata and explicit local appointment mutations only; no automation hook, hours/attendance/capacity inference or task execution. Independent15/15 plus two concurrent SQLite connection stale probe, author18/18, integrated40/40 covering calendar, backup and workforce. [Employee calendar](EMPLOYEE_CALENDAR.md). Actual Calendar UI integration remains pending; no broader completion gate.

### Employee-linked Calendar UI
Exact independently approved `aaf29da38ee708c31d3932f7ed3322549b2235a2` tree `68e085aeade65bc65de55f3bc04b0fe6b163ec91` adds explicit optional roster read and checked employee association in existing Station Calendar. Independent15/15, extra actual held roster/save across A→B→A refused stale pane and no implicit mutation; root20/20 focused. Ordinary edits keep existing association, historical former remains read-only association until deliberate unlink, new active links revalidated. Backend and UI both source verified; no automatic work, live availability, attendance, other services or native graphical claim. Strict 11/188 narrow criteria unchanged.

### Godot 2D Calculator parity
Exact independent approved `aede6c42a18288b4db52c20a2933fb2a3ad3e590` tree `e653cd17ec58b44b0453aaaa68075472a41953a8`: actual Godot 4.8 source keyboard/Nexus/F6, decimal arithmetic, stale input/result clearing and byte/mtime unchanged profile; root repeated 83-case original Electron oracle and mall-hub exit0. Independent additional1,180 cases yielded one conservative refusal adjacent to 1e100 cap due native conversion rounding; numerical accepted results within four ULP, no universal bit/error boundary parity claim. Four same-import actual exported resource PCKs byte-identical2,975,616 bytes SHA256 50aa62679e06ec3cc86fb42fb4d028e25d9ac8a6b3b270ac0029797ec60aaa0d; all mounted with external 83-case tests pass; calculator stage/oracle/UID/remap test artifacts absent. Author separate import same size but different hash, no cross-import reproducibility claim. CI explicitly invokes this source oracle. [Godot2D calculator](GODOT_2D_CALCULATOR.md); Godot3D and actual native GUI/accessibility remain open. Strict 11/188/0 broad unchanged.

### Searchable 3D City destinations
Exact independently approved `4104f4b76bcbd5a355d02d074b35f959bb410986` tree `58166ec5fb33032b4fc81c2a2efeb016e2ec5662`: actual Godot4.8 four-stage original navigation/search/restart/tampered registry pass, overview and six Retail share regressions, package12/12. Root integrated four-stage source and package12/12. All 15 fixed currently built approaches are searched by bounded literal words, explicit keyboard/selected travel uses existing collision gate, not arbitrary coordinates. Compact 960×600/600×960, scroll/Up/Down/Back, old detached query and tampered/stale/blocked routes refused, saved note/layout unchanged; no operational data or new authority. [City design](../city/CITY_DESIGN.md). Not native GUI nor full new city generation, strict11/188 unchanged.

### Combined source checkpoint — 25 December 17:28 UTC
Root source `d4fe66c97728db41d898ab0d2646df3dda19e6b1`, remote `74e822bbd0faf515e73c973283480e84458fd5a1`, tree `e0ae86f01e2d7d2b497efde8cb4c8ca8cbb45504`: actual full source 1,171 total, 1,150 pass, 19 unchanged restricted-host Discord AF_UNIX EPERM, two skips, offline CORE exit0. Godot2D Calculator and Godot3D searchable city source and focused packaging separately verified above. Strict 11/188 narrow and 0/47 broad unchanged.

### Explicit employee appointment review from physical Office
Exact independently approved `66f8cafd62386904a1951752942b4719295d3d3f` tree `4d56e3a77288871dfb48c20dda7d546f19713484` reads only actual calendar associations for exact selected desk employee from the opened scoped runtime. Independent19/19 plus held final metadata selection/route/world probes; root27/27 old Office/Calendar/backup/actual linked view. Metadata recheck validates bounded full calendar record privately but returns only exact binding metadata; v1 empty selected view, former historical preserved, malformed/orphan refusal, no unrelated title/ID projection, no runner, task or schedule inference. [Office linked appointments](OFFICE_LINKED_APPOINTMENTS.md), explicit read-only time-of-read snapshot. Native GUI and broader criteria remain open.

### Godot 3D Calculator and same-frame input correction in both Godot editions
Exact combined independently approved `2704a54ed813879ca0f49d0112433157e929fe39` tree `cd68d47f979cc317cd0e09d92a058f24ba057366`. Author and independent actual Godot2D same-frame LineEdit type+Enter initially erased result after deferred notification; corrected source both editions passed 83 common oracle cases, root83 each. Byte-identical GDScript parser SHA256 82962261bd573a9df3973523eee02138173f5e10be7bca8eedb698f6015ebf10. Actual 3D direct directory and physical Atrium approach/F route, compact landscape/portrait, old controls, edit/clear and stale route rejection, original note/layout byte/mtime unchanged. Independent three same-import runtime resource PCKs identical757356 bytes SHA256 3f06d48b931a6eecd991112eeaefffd071d569ae266d9145e2be1566dc3563fc all mounted externally with actual oracle and tests excluded, old City Search/navigation and package12/12; old Mall pass. Separate author import different hash; no cross-import/archive or native graphics claim. [Godot3D Calculator](GODOT_3D_CALCULATOR.md). Hosted source rehearsal explicitly wired. Strict11/188 narrow criteria, zero broad unchanged.

### Optional Linux AMDGPU activity read
Exact independently approved corrected `0a319e68b50cf571819df564938bd3681ea0f1f0` tree `ca6312fa13119becb81caaa75e7b7221e0a4743d`. Primary kernel docs support the fixed AMDGPU firmware-derived busy percentage; explicit bounded Linux sysfs/driver read only, no IDs, daemon, arbitrary paths, background or aggregate fake. Independent reproduced initial scope callback1602ms and second1604ms both now unavailable with zero filesystem probes/attribute opens/reads; prior parent admitted late work. Actual disposable filesystem path/file/driver, alias, malformed/cap refusal, retained non-abortable lease through close and all-service cleanup; independent43/43, author42/42, integrated53/53. Same-world route detachment discards UI only; actual native world/org/Stop/quit cancels further reads, does not force a kernel/syscall or event-loop deadline. [AMDGPU scope](LOCAL_AMDGPU_UTILIZATION.md), no real GPU/device/GUI or broader gate claim.

### Explicit local Time Tracker
Exact independently approved `7991393c22164a32104d38a7b8dfc21f55ad9069` tree `6994d3566f8f62e9e8c421e87ad3c5a3ec50a7ee`. Actual scoped owner local Start/Stop/confirmed Interrupt one timer per selected world, optional current project; persisted bounded canonical SQLite records with revision, clock reversal refusal while observed, 24h/100 limits, restart wall duration, backup active becomes interrupted/null and rotated revision. Actual held authorized Start across A→B→A commits exactly one original scoped write, old pane scrubbed/no stale controls or tasks. Independent15/15 plus26 old launcher/map/display, author39/39, integrated42/42. [Clock and backup limits](LOCAL_TIME_TRACKER.md): wall-time only, unobserved clock changes while closed cannot be independently detected. No agent execution/attendance, scheduling daemon, native GUI or Godot port; no broad gate increment.

### Read-only selected project workspace shelves
Independently approved corrected `f65577c0e84114f0b77e3c570c2cfbc769c8d44e` tree `18d841cfad94ed32f05faee40cc1333a95d837bc`. Existing Engineering Evidence physical/conventional tool: explicit bounded 200 examined/2 levels, conservative names/extensions and sensitive markers omitted, no contents, hidden/link/hardlink/special/outside entries. Initial exact candidate leaked foreign selected-slug metadata when an already-open Harness directory was replaced by another regular Harness before inspection; actual two-Harness adversarial test now refuses using optional trusted lifetime root, DB, workspace and project O_PATH/mount identities, cap256 process descriptors, close/failed-open cleanup and no on-read repinning. Actual same-user offline tampering before trusted open, pathname race around SQLite open/mkdir and internal actual SQLite descriptor proof remain limits. Independent19/19 and original custom swap/recovery, author full1,182 total1,160 pass19 known host EPERM3 skips. Root integration manually combines exactly scoped workspace guard with unchanged Time Tracker guards, independent13/13, root33/33 focused and full **1,201 total1,180 passing, 19 unchanged restricted-host Discord AF_UNIX EPERM failures and 2 skips**, CORE exit0. [Workspace shelf scope](WORKSPACE_SHELVES.md). No real user files, mount or native GUI, no complete file manager/retail gate; strict11/188 narrow, zero broad unchanged.

### Latest repeated Linux developer package
Exact source staged `5e871b84aae9b34d8b16e3a0c20719d76aa784d8`, local `f0dd751df6a6408c9b3a78d99b9988f1fe61a27a`, tree `5745a15e594bbb2120770050a1110e393a04a61f`. Official Electron45.6.1 archive verified again SHA256 c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c; all72 extracted files matched. Actual two independent exact clean source package builds using existing builder: byte-identical 125,037,357-byte archives each SHA256 9c1aeeb3cfe0b623219a211b5fcde3fa916a7f3fbfc48dbc3a3910cda8d88685. Both moved extractions independently verified 337 checksum/mode members, 290,305,279 total bytes including checksum manifest SHA256 efeca2b7519d207e5a3a7566f71576a185c869d23d37fa07b78636dcfb1e378f. Actual bundled Electron45.6.1 Run-As-Node isolated test fixtures added only after archive integrity verification: **100/100 focused tests passed on each extracted build**, including latest workspace anchors, Time Tracker, AMDGPU synthetic filesystem, CPU, Calendar/Office/Workforce, scoped local services and existing lifecycle/backup. No actual host GPU, provider, user workspace, graphical native/install, other OS, public stable or latest unreviewed future feature claim.

### Manual historical Time Tracker report to Godot 2D
Exact independently approved `39c782401bf24778ee3944c874d318ffeb0b38b0` tree `88e97570f33433cfc29f404585e81e9cde44291c`. Actual scoped current SQLite revision source explicit owner-selected counts/completed total only, no active timer, IDs, individual durations/timestamps, projects, tasks or name; no clock sample, model, network, automatic clipboard or writes. Manual readonly copy/paste and strict canonical Godot2D review with history label. Independent28/28 Node, actual25 cases twice (four SQLite exports incl bounded maximum plus21 hostile), Calculator83, old Mall source, profile bytes/mtime unchanged, independent actual resource PCK same SHA256 8cade118d0499d2e68f14a1be135ea49f464f2fae32a14f6aad4b72a188c3150, test resources absent and mounted headless exit0. Root28/28 + actual25 review/reopen. Source workflow explicitly invokes oracle. [History review](TIME_TRACKER_HISTORY_REVIEW.md). Not current authenticated runtime, live state, shared writer, Godot3D or native GUI; strict11/188 unchanged.

### Explicit local Ollama version diagnostic
Exact independently approved `2f917fd13e7c3cae69c0fab61ba14c0a12f89a00` tree `0d604c94608c0dc824204404c8d2ab0572f03cd2`, same runtime as643b7f3. Official fixed numeric loopback GET /api/version only after native Cancel-default review and separate current mounted dispatch with one-use expiry. Bounded strict single-key semantic version, no identity/credentials/model pulls/inference/redirect/auto start or background. Independent50/50 plus actual ephemeral blocked admission3100ms zero requests and stalled3004ms cleanup; author42/42 plus13 doc/test child, integrated56/56. Actual raw nonclosing peer/delayed wire fixture confirms one framed response, observed local close, no proof of all future raw bytes or peer attestation; native cannot attest DOM mount, genuinely approved lost-cancellation ticket authorizes fixed GET once only. [Version diagnostic limits](LOCAL_OLLAMA_VERSION.md). No real local daemon, physical device, native GUI, live provider or model claim. Strict11/188 unchanged.

### One-use literal workspace preview
Exact independently approved corrected `4d03025180ed1abd984138a036d20422b79020f9` tree `a9f8b800dac35222db5d1850374e7a17f0a62100`. Explicit owner one-use current inventory row selection, trusted lifetime root/project plus held O_PATH mount/inode/size/mtime/ctime/nlink, bounded32KiB strict plain UTF8, hostile/link/mutated/known sensitive pattern refusal, no automatic content read, HTML interpretation, model, network or write. Original ordinary route left unused ticket valid and held inventory retained lease; independent actual reproduction now refuses old unused, exact stale returned cancel cannot revoke newer lease, old controller actions refuse, already displayed pre immediately scrubbed. Independent20/20, author17/17, integrated manually reconciled scoped renderer guard independent27/27 including portable tracker/Ollama/old Calendar/Office. Root28/28 focused, full **1,216 total1,195 pass, unchanged19 host Discord AF_UNIX EPERM, 2 skips, CORE exit0**. [Workspace shelves](WORKSPACE_SHELVES.md). No real user files/privileged mount/native GUI. Same-user/time-of-read/unknown sensitive patterns limits; not full file manager, no broad gate increment.

### Manual historical Time Tracker review in Godot 3D
Exact independently approved `4b04aec94910e28cdcd559ea3721381e1ff24aa9` tree `2bb24ca35c5b0235cc9644bf0a8ce320680f899c`. Both source editions use byte-identical reviewed history parser shared actual SQLite 25-case review/reopen. 3D conventional directory and actual checked registered Enterprise operations kiosk, explicit close/scrub of operations data and undo before review; no movement or profile write. Independent old URL receiver actual28 wire cases now including exact authentic history refusal in both editions, old Ops, Calc83, City4/Search, Mall pass. Three independently exported same-import 3D resource PCKs identical764468 bytes SHA256 773da4febd871607fbd67e3baec1b7e96b288ca5f14fc065a0386e2e1fdcea15, all mounted actual external 25-case review/reopen/compact and physical route, test paths excluded, original note/layout byte/mtime intact; separate author import different hash. Root actual25 review/reopen both. [3D history](GODOT_3D_TIME_TRACKER_HISTORY.md). No active timer/duplicate writer, network, clipboard automation, authentication, native graphics or complete parity claim.

### Explicit local LM Studio model counts
Exact independently approved corrected `b4fee041d719c2ac6c8ab7f93bf28ce5bbc8135d` tree `3cd6bf6557b4171186d064cddf2cb187c1a8d786`. Official fixed numeric loopback GET /api/v1/models (1234) using shared hardened local HTTP and distinct profile/one-use native consent. Bounded documented type-specific metadata and counts-only projection, no names/IDs/raw paths/config, no credentials/redirect/auth disable/inference/background. Initial independent strict schema concerns resolved:19 contradictory cases actual HTTP unavailable; valid optional variants accepted; auth401 unavailable. Independent28/28 prior shared transport and local native tools; author48/48, root61/61. [LM Studio model counts](LOCAL_LM_STUDIO_INVENTORY.md). Exact Node-framed local closure and genuine receipt limitations retained. No live actual LM Studio, models, verified identity or provider health, native GUI or broader acceptance claim.

### Original functional Atrium directory console
Exact asset independently approved `fb8bae71ed4c5e32d2cf03a73fb5e145d0910a23` tree `49576fd4fb7f239b4d29b375f8f1f70ad9283158`, mounted child `eff8298ea337441ce70ad297519440cf60365c7e` tree `093fa255b5b6551895a8411f9bb5faca51da7ad0`. Two actual Blender4.3.2 independent exports match tracked 526-triangle, nine passive materials, 35,356-byte GLB and manifest exactly; SHA256 e1aa384cd77d6a89e0dbd762c58f9c80bff04c49f547b4db697981a14527b870. Independent actual Blender CPU rerender matches original muted cream/teal CRT preview. Pinned raw asset scene every triangle fits original Directory body/screen envelope, passive geometry only, exact existing collider/position/sign/F/Calculator preserved; actual valid, cached-tamper, missing and invalid fixture fallback to old body/display, no profile bytes/mtime change. Independent mounted runtime-only Linux PCK795640 bytes SHA256 83b89b8b7154d0ad0321ff65a4a553bd66cb807a46f08887c570104ada84a95c real external Atrium/physics/Calculator pass; not native launcher. Root integrated append-only three preset includes/exclusions (retained old Time Tracker test paths) independently approved and actual4 mounted source conditions, Calculator83, package13/13, source workflow explicit smoke added. [Original console](../../assets/calculator/README.md). No native graphics/device/FPS claim.

Combined prior exact remote `96ad353be5cadbbfc70e31e586a19a5eda16a5e1` tree `aa2f0219ca772aaf427114ab580344b2749fb948` regression1,221 total1,200 pass19 unchanged environment Discord AF_UNIX EPERM2 skips, CORE exit0. Strict11/188 narrow and0/47 broad remain.

### Shared native private Time History transport foundation (not wired)
Corrected independently approved `b491f6aecde73d8114ba56b55be6437d40a49888` tree `8d50802a2e8d87ccbe0e9f71756502b085c72c8d`. Existing single listener/slot, distinct fixed profile/path/ticket, exact current scope and historical counts revision, separate native review/dispatch/reveal-copy, Time profile no response before verified synchronous copy; one-use IPv4 and actual cleanup. Original independent real disposable TCP final trusted scope callback changed wall clock after last sample and returned body; corrected finite ordered wall+elapsed and original native deadline after final scope/SQLite snapshot, actual wall/elapsed rollback, expiry and second same-body revision checks refuse zero body. Independent30 and actual both Godot existing workforce boundary refusal; author20/20; root27/27 + both actual old profile refusal. CI explicit source boundary. [Transport foundation](TIME_HISTORY_PRIVATE_TRANSPORT.md). New methods are intentionally not yet wired to Electron UI or Godot history URL receivers; no native dialog/clipboard/real external access or stable GUI claim.

### Explicit reviewed workspace-to-owner Memory
Exact independently approved corrected `b9976c0567a20715c6a5a389f3e5ccb3da1ea5a3` tree `d37f28960fd007fcd980338b542295700630fb3e` (backendbc72730). Existing project Memory only: verified selected original raw SHA and disclosed normalized body SHA, separate review and one-use explicit local Save, same pinned source and exact metadata/digest checked again inside transaction before commit. Actual mutation rollback, reserved owner-only provenance cannot be forged by generic ingest; import aliases quarantined, ordinary recall/tool/semantic/automatic context exclude record, independent actual synthetic Runner request lacked private body/title/provenance. UI initial detached control could invoke newer same-panel draft; independent actual Review/Save reproduced, corrected old Preview/Review/Save attached exact ticket/draft/epoch/captured control, zero stale IPC/writes after A→B→A and current Save exactly one. Independent backend57/57 plus adversarial, corrected58/58; root57/57. [Workspace Memory review](WORKSPACE_MEMORY_REVIEW.md). Quarantine is the saved record only, not original file ACL/content-wide DLP; independently authorized workspace tools or explicit ordinary user copies/ingest can access/share. No real user files/provider/model calls, native GUI or broad completion claim.

Combined exported 3D resource packs at exact source `d6d8937110a5fc09f3037180f4e369cf22ab030b` / local328f24f / treec7d6a82913594378655794e023119e06fb5be582: three runtime-only same-import presets byte-identical802736 bytes SHA256 a6c0a39d525686107df176ab7fbba01c4cb4ca2de18419185ce30f987a26da4d. Each mounted from unrelated empty cwd, actual external 25-case history review/reopen AND actual new Atrium console mount passed, note/layout bytes+mtime unchanged; Linux editor running all resource packs, no native platform binaries or GUI. Prior full Node suite identified stale exact asset include allowlist; corrected only expected two explicitly approved calculator raw/manifest, strengthened required smoke exclusions including Calculator/TimeTracker/asset, independently exact test1/1; no weakened registry/geometry or packaging checks. Integrated full **1,234 tests, 1,213 pass, 19 unchanged local Discord AF_UNIX EPERM failures, 2 skipped, CORE exit0**. No other observed source regression. Strict11/188 narrow,0/47 broad unchanged.

### Optional private Time History handoff across all three editions (source)
Independently reviewed native Station `b109bdf67d93b49e3beb0263b02646467a72d4af` tree `8eb63be8b7b00bb953512bbf741b75b2a0174729`: exact one controller/current native consent lane, explicit Cancel-default review, separate still-mounted listener start, separate native copy, opaque renderer ticket, Stop All immediate scrub/observed actual closure, stale replaced controls and lost all Stop IPC late approval no automatic dispatch; independent44/44 plus actual stale Start/Copy/Stop probes; root38/38. Independently approved Godot receiver `b358af9a3c4d7750020d4adc46e8bbe598ab192c` tree `92f7c279fba115c85feb9a66ee4778dd1adcd13c`: byte-identical two strict separate fixed Time History URL/HTTP/schema clients, actual30 synthetic wire+6 real SQLite/native-controller handoff cases, independent additional34 wire+6 native including physical3D route and immediate clean FIN/reset refusal. Same-body stale revision and foreign instance reject; manual old history25×2 each, old workforce26+4 remains. Independent resource PCK load/runtime test exclusions and root actual integrated Godot2D/3D consume/replay/stale/foreign closure, no profile writes. Exact current integrated full **1,236 total, 1,215 pass, 19 unchanged restricted-host Discord AF_UNIX EPERM, 2 skips, CORE exit0**. [Native transport](TIME_HISTORY_PRIVATE_TRANSPORT.md) · [Receiver](TIME_HISTORY_RECEIVER.md). Source-only actual local TCP using synthetic native approval/copy callbacks; no physical OS clipboard/GUI, authenticated endpoint identity, external service, shared write/live timer or complete parity. Strict11/188 and0/47 broad unchanged.

### 26 December: staged productivity and appearance slices
Six reversible device-level Electron palettes (601ad66), original noninteractive improved directory art (f568d80), one-shot Godot 3D local resource readings (a96c67a), persistent bounded Spreadsheet (9419b23) and optional session-only Vintage Hotel outdoor lighting (5a38bcd). Actual integrated full Node 1,242 tests, 1,221 pass, 19 unchanged sandbox Discord AF_UNIX EPERM, 2 skip; independent Spreadsheet bridge, malicious payload and stale profile tests passed, no actual native Electron UI claim. Godot 3D independent selected tests passed. See [Aesthetic Engine](../AESTHETIC_ENGINE.md), [status](../AESTHETIC_STATUS.json), [Spreadsheet](LOCAL_SPREADSHEET.md), [Local device readings](../city/LOCAL_DEVICE_RESOURCES.md). Radio candidate is not staged until actual old no-import project copies and package gates pass. Strict unified 11/188 and 0/47 broad still unchanged. Stable PR #227 a024d8c exact fresh CI pending.

## The Next Frontier expansion (2026-12-26)

Continue the owner's 100-feature specification using the additive
[Next Frontier audit and roadmap](../frontier/ROADMAP.md) and
[machine-readable acceptance inventory](../frontier/FEATURE_INVENTORY.json).
Existing civilization source and release gates remain independent. Reuse
the authoritative scoped harness, current Station Finder, existing memory,
workflows, HR, provider, spatial, aesthetic and radio systems; no automatic
screen/microphone capture, network discovery or duplicate service. This
audit provides only scoped baseline evidence, not standalone production
feature completion or permission to merge an unverified candidate.
