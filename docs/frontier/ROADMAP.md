# The Next Frontier — phase 0 inventory and implementation plan

This is the additive scope from the owner's 26 December 2026 Next Frontier
specification. It extends the existing
[Living Digital Civilization roadmap](../civilization/ROADMAP.md), rather than
renaming or restarting the mall, building a second OS/runtime/database, or
replacing the Electron, Godot 4 isometric 2D and immersive 3D editions.
All districts remain optional; every operational tool must have an ordinary
accessible entry point. Real operations and optional fictional projections
remain separate.

## Exact baseline

Observed 09:27 UTC, 26 December 2026:

- Live [main b3d957d](https://github.com/crabmane/liminal-os/tree/b3d957d2fd378474b1b9d53f646f7af0c8a5c772)
  (tree `93128ce343a36472099e858da8ff0c13f1ffbfa5`), merged #233 Station Finder.
- Frozen source candidate [b59aeb0](https://github.com/crabmane/liminal-os/tree/b59aeb0db2135942755a328cb275fb17ff49f2fc)
  (tree `55b47a451d3588bcf1bdcb78055c8377636216dc`). GitHub's comparison
  reported divergent histories: 217 staged commits ahead, 14 behind.
  This audit's local checkout has exactly that tree; source work is not a
  merged release. In main only, the Station Finder resolves known catalog
  app/district/crew IDs, recent/pinned links and rail previews. Its
  `src/ui/station-finder.mjs` and `test/station-finder.test.mjs` were
  inspected on live main and must be reconciled, not rewritten. They were not
  re-executed in the staged audit.
- Active [#227](https://github.com/crabmane/liminal-os/pull/227) exact head
  `a024d8c89d9fed48382e03befd665d21ce0b3ddd` had 21/22 checks passing
  (one active, none failed/cancelled at this snapshot). #231 and #226 are
  other sessions' open PRs: do not overwrite, duplicate or merge them based
  on this audit. Re-read main and exact checks before integration.

Read both baseline guidance files, runtime architecture and current
roadmaps, including Dream Colony, Living Hypernet, Enterprise, City, Beyond
the Curtain, Aesthetic Engine, Godot migration and release gates.
Read the existing test/module inventory and critical implementation seams.
Fresh focused Node 24.24.0 Linux audit from frozen tree:

```sh
node --test test/civilization-feature-manifest.test.js test/workflow-graph.test.js \
  test/harness-automation.test.js test/harness-memory.test.js test/harness-economy.test.js \
  test/enterprise-feedback.test.js test/enterprise-progression.test.js \
  test/cpu-utilization.test.js test/machine-telemetry.test.js test/harness-plugins.test.js \
  test/stop-tree.test.js
```

66/67 passed, one intended Windows shell-spawn-only skip, zero failures.
The tests used disposable local fixtures and actual local OS counters;
scripted provider fixtures are not AI. The previous comprehensive staged
source checkpoint recorded 1,250 total/1,229 pass/19 restricted-host Discord
AF_UNIX EPERM failures/2 skips, but that full suite was not rerun for this
docs-only audit. No live model, real private activity capture, native
voice/screen/GUI, physical device, release signing or stable distribution
claim follows.

## Reference research and license triage (26 December 2026)

Reviewed primary project documentation/repositories and current license
metadata or actual license text. These are independent architectural
inspirations only: **no external source code, assets, model weights,
packages or executables are incorporated by this audit**. Recheck exact
component/version/license, transitive requirements and redistribution
rights before any future dependency. MIT project licensing remains intact.

| Reference | Design direction inferred for LIMINAL OS | License cross-check / integration approach |
|---|---|---|
| [Screenpipe](https://github.com/screenpipe/screenpipe) | User-approved local activity sampling, searchable events; start with no content or platform permission by default. | [Current Commercial License](https://github.com/screenpipe/screenpipe/blob/main/LICENSE.md) permits certain limited no-charge uses, not unrestricted commercial redistribution. Independent implementation only. |
| [Anytype](https://github.com/anyproto/anytype-ts) | Offline object identity, rich local relations and eventual separately approved sync. | [Any Source Available License 1.0](https://github.com/anyproto/anytype-ts/blob/develop/LICENSE.md) restricts commercial contexts and redistribution terms. No vendor code. |
| [Temporal](https://docs.temporal.io/workflows) | Immutable run definition, persisted checkpoints, replay vs execution distinction, bounded retries and explicit idempotency. | [Service repository](https://github.com/temporalio/temporal) metadata MIT; don't deploy a second worker service merely for inspiration. |
| [n8n](https://n8n.io/) | Visual node editing, separate triggers, branches and exact approvals. | [Sustainable Use License and enterprise exclusions](https://github.com/n8n-io/n8n/blob/master/LICENSE.md); use original limited graph schemas, optional authorized API later. |
| [Home Assistant](https://www.home-assistant.io/) | Local-first device/automation organization; one explicit authorized read-only adapter before controls. | [Core](https://github.com/home-assistant/core) metadata Apache-2.0; integrations/devices need separate consent. |
| [Open WebUI](https://docs.openwebui.com/) | Provider-agnostic offline UX; local metadata and model routing through existing harness. | [Current license/branding condition](https://docs.openwebui.com/license/) differs from v0.6.5 BSD-3; do not import/rebrand current code. |
| [ComfyUI](https://www.comfy.org/) | Explicit graph artifact, node allowlist and actual render job receipt/cancellation in existing queue. | [ComfyUI](https://github.com/Comfy-Org/ComfyUI) GPL-3.0 repository metadata; optional external installation/API only, custom nodes/models independently reviewable. |
| [ArchiveBox](https://archivebox.io/) | Explicit source selection, capture timestamps, portable passive offline archive and retrieval index. | [Repository](https://github.com/ArchiveBox/ArchiveBox) metadata MIT, dependencies/website content separately review; never replay archived active scripts. |
| [Raycast](https://www.raycast.com/) | Keyboard-first command search, recent/pins and scoped destinations; reuse #233. | [Extensions repository](https://github.com/raycast/extensions) metadata MIT, not the Raycast product license. No proprietary app code/assets. |
| [ActivityWatch](https://activitywatch.net/) | Local event/time bucket metadata, separate optional capture sources and no default sync. | [Repository](https://github.com/ActivityWatch/activitywatch) metadata MPL-2.0; use original source, no raw keystrokes. |
| [Grafana](https://grafana.com/) | Real source-tagged counters/unknowns, alert conditions and nonsecret historical projection. | [Grafana](https://github.com/grafana/grafana) metadata AGPL-3.0; optional export/integration only, no bundled code. |
| [OpenTelemetry](https://opentelemetry.io/) | Correlate actual typed events using stable run IDs; local structured measurements first, opt-in redacted exporter later. | [Specification](https://github.com/open-telemetry/opentelemetry-specification) metadata Apache-2.0. No default external telemetry. |
| [Syncthing](https://syncthing.net/) | Explicit trusted devices and authenticated encrypted transfers; conflict detection before restore. | [Repository](https://github.com/syncthing/syncthing) metadata MPL-2.0; never sync a live SQLite profile or credentials as generic files. |
| [MCP](https://modelcontextprotocol.io/) | Discover resources/capability descriptions, bind exact approvals and read-only scoped transport. | [Specification/docs license](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/LICENSE) is transitioning MIT to Apache-2.0 with documentation CC-BY-4.0; check exact material. Existing separate grant and transport seams preferred. |

## 100-feature coverage, not an implementation claim

The [machine-readable inventory](FEATURE_INVENTORY.json) preserves all
exactly numbered 100 features, their assigned implementation phase, existing
scope, code/test/document paths, remaining work and four explicit gate
criteria each. Classification at this snapshot: **11 already implemented
in a bounded existing scope, 69 partially implemented, 17 missing,
3 blocked, zero not applicable**. Missing/blocked rows cite adjacent
reviewed seams, not evidence of the proposed function. Main-only Finder
evidence is identified separately. Implemented status means an actual
existing source operation, not new all-platform support.

Strict new acceptance: **24/400 narrow criteria (6.0%), 0/100 full feature
gates (0%)**. Each true narrow criterion records the exact reviewed tree,
test path and assertion scope. The same local subsystem may satisfy more
than one expressly distinct criterion; it is not independent release
evidence across platforms. All 100 retain unverified functional breadth,
entry/error/persistence and native/resource gates. These are a new scope
baseline, not a metric of how much old software works. Do not average them
with prior manifests, measure code volume or count decorative districts.

## Technical reuse and trust boundaries

- **Core:** use existing `src/harness/{db,index,events,runner,tools,workers}.js`,
  `src/core/{workflow-graph,workflows}.js` and reviewed scoped
  projection/IPC. Godot profiles and leases are separate until a trusted,
  versioned contract proves shared authoritativeness; never open another
  edition's live database. Preserve schema/version and recovery controls.
- **Privacy-first Memory Vault:** start with explicit owner-created local
  workspace/session notes; no capture permission, microphone, clipboard,
  OCR or background recorder. Persist only needed approved metadata in the
  existing selected-world storage. Next design a short-running opt-in
  native recorder whose state is visible, immediate pause/stop, per-app
  exclusions, redaction, bounded retention and genuine delete/export are
  enforced outside model prompts. Raw keystrokes and passwords out of scope.
  No network by default; trusted caller never labels a heuristic a guarantee
  against all sensitive capture. New capture permissions require their own
  authorization and adversarial platform tests.
- **Automation Factory:** existing graph versions/checkpoint state/review
  from Harness; add single scoped typed step adapters, DAG validation,
  bounded execution, dry runs, replay without rerunning, idempotency and
  restart checks. No generic network, shell, arbitrary webhook ingress or
  silent replay of an external write.
- **University and civilization:** existing HR/classes/feedback, employee
  tasks/office and usage, Academy holdouts, explicit rank recommendations.
  Expand evidence-linked evaluations without implying model fine-tuning or
  granting permissions. Meetings and avatars reflect actual typed events;
  fictional population behavior remains visibly simulation.
- **Research/creative:** source-provenance and owner-scope archive records
  first; use safe passive bounded document data, explicit URLs, no active
  archived scripts, prompt injection safeguards and citations tied to
  original records. Connect actual local storyboard/export/asset pipeline
  before adding live rendering/model services; no automatic publishing,
  licensed media retrieval or paid generation.
- **Power and home:** use measured existing local CPU, memory, profile
  capacity and optional AMDGPU read; no guessed utilization, firmware,
  voltage, clock or thermal control. Workers require approved enrollment.
  Home Assistant fixed reachability is not authorized device access.
  No LAN scanner or remote service exposure by default; scoped read-only
  device registry first after owner connects, separate exact approvals for
  sensitive home actions.
- **Security:** platform-backed credential work must preserve no-logging
  and explicit trust; existing provider env keys are not a secure-store
  integration. Preserve exact approved tool arguments, world/instance
  scoping, stale-control cancellation and emergency Stop All. Do not
  automatically execute untrusted package/workflow/website instructions.
  Existing SQLite receipts are not assumed tamper-proof offline logs.

## Ordered execution (existing release remains independent)

| Phase | First usable extension and acceptance before next dependent work |
|---|---|
| 0 | This 100-row inventory, exact baseline and license research; re-run on synchronized candidate, no standalone feature completion. |
| 1 | Shared typed local command/event and bounded persisted metadata contract; reject foreign/stale/replayed requests, actual restart/restore; no renderer authority. Extend existing per-operation telemetry. |
| 2 | Explicit local owner history via existing Memory and Time Tracker; direct Finder/deep-link navigation after #233 reconciliation; persist/reopen/delete exact scope, no screen capture by default. Then actual privacy-reviewed opt-in capture with visible indicator, filtering and retention. |
| 3 | Extend existing automation DAG with one real authorized local connector, dry-run and failure/retry semantics; Academy exact checked evaluation and department budget evidence, then reviewed model routing. |
| 4 | One user-selected archived document/source with provenance and offline lookup; deterministic approved local creative render job receipt from existing artifacts. No live platform/account connection without separate consent. |
| 5 | One bounded actual local resource projection, then configured read-only home integration and encrypted explicit transfer. Measure native devices, including low resource mode; no implicit network discovery. |
| 6 | Bind completed conventional tools to real City/Mall/Enterprise/Dreamworld routes, verify same service calls; telemetry drives measured state only, decorative zones never count. Preserve aesthetic choices, offline usability and access without world traversal. |
| 7 | Exact source/native platform checks, accessibility, measurements, permissions and migration/restart/rollback; review and merge authorized PRs on current main only when all applicable gates pass. Publish stable only after actual release validation. |

Supporting locations reuse the existing infrastructure: Time Bureau =
existing snapshots, revision receipts and reviewed restore; Logistics =
Relay Tower workers and separately reviewed transfer queue; Stock Exchange =
actual Treasury ledger/forecast labelled and never real-money securities;
Marketplace = existing Plugin Store, themes and data-only validated
template/package review; Observatory = existing typed events and measured
resource projections; Embassy = existing scoped MCP grants, future
explicit OpenAPI integration; Underground = disposable isolated review,
not authority or generic shell; Broadcast Network = existing separate
Twitch/YouTube/Kick adapters, consent, Bossa Nova Radio and local media
studio. Do not duplicate any subsystem for its spatial name. These are
assigned integration steps, not eight newly implemented districts.

## Verification, integration and distribution

Follow [AGENTS](../../AGENTS.md) and existing
[release checklist](../RELEASE_CHECKLIST.md). Required for each slice:
functional entry point, permission refusal and honest unavailable states,
offline behavior, persistence, restart/interruption/migration, bounded
resource measurements, actual integration tests and appropriate native platform
evidence. Live provider credentials, voice/capture OS permissions,
connected devices, paid generation and public service operation need
separate authorization. No weakening checks, permission shortcuts,
untrusted external code, competing CI, or comparing current head to stale
checks. Reconcile the isolated candidate and reviewed changes with latest
main, check exact head, preserve ongoing runs. Don't mislabel the previous
private development downloads as a stable release.

### First post-audit Power Grid slice (26 December, 09:29 UTC)

[Source candidate cc1a926](https://github.com/crabmane/liminal-os/tree/cc1a92666916aba54e3a547cd4358e00954fba44)
adds explicit one-shot **Measure AMDGPU VRAM** to the existing Electron
Server Room. The scoped, zero-argument action shares the prior GPU lease and
shutdown guard, validates fixed Linux AMDGPU total/used driver counters,
returns exact decimal bytes without identity or control access, and refuses
unsupported or stale readings. No automatic monitoring. The actual source
Station entry, scoped main/preload, disposable descriptor fixtures and hostile
counters passed 30/30 focused and 25/25 independently reviewed tests; full
source rerun: 1,258 total, 1,212 pass, 27 fixture/opt-in skips and 19 existing
Discord Unix socket EPERM failures only. Offline CORE rehearsal passed.
No physical GPU or native graphical evidence. This advances NF-052's one
bounded source operation only (25/400 narrow criteria, 6.25%; 0/100 complete
production feature gates). Original audit snapshot remains above. Candidate
is staged, not merged or released.

### First post-audit Time Bureau slice (26 December, 09:32 UTC)

[Source candidate 8dbb3c8](https://github.com/crabmane/liminal-os/tree/8dbb3c82266730994088a6f56b12f7c908f856ef)
adds an explicit UTC calendar-day filter and recorded transition counts to
the existing project state replay service, reachable through the Memory
Archive and Curtain Archive. It reads only the selected current project's
actual retained task-state receipts; a bounded cursor preserves the selected
day and maximum sequence. The independent review found a stale detached
picker defect; the corrected exact source passed 30/30 independently
rerun focused tests, including obsolete Start/Next/project/date controls,
invalid native date flags, hostile SQLite types, date bounds, persistence
and scoped registered IPC. No screen, microphone, OCR, keystrokes or
whole-device activity capture, no automated summary or new data store.
No native GUI claim. This advances NF-009's bounded source operation only:
26/400 narrow gates (6.5%), 0/100 complete production feature gates. Still
requires integration CI and native verification.

### Department performance slice and core hardening (26 December, 10:17 UTC)

[Source candidate b83a7d6](https://github.com/crabmane/liminal-os/tree/b83a7d6bf151e9866ce0f6143ef9344a3267665e)
adds a read-only current-department task snapshot to the existing HR panel.
It reports real retained task totals and terminal denominator, plus separately
revalidated owner-accepted checked evidence. It uses the existing active
organization's SQLite transaction; no user/agent/task payloads or new database,
no model execution, no retrospective assignment or productivity scoring.
Independent review blocked oversized stored values in numeric-affinity
columns; the corrected tree bounds every selected column, rejects ambiguous
stored tool arguments and uses explicit verifier projections. Independent
30 malformed oversized TEXT/BLOB and five malformed argument checks passed,
as did exact 2 MiB/1,000-event boundaries, ten focused regressions and the
offline rehearsal. Author: 15 focused pass, five existing opt-in skips.
This verifies NF-097-1 only: 27/400 narrow gates (6.75%), 0/100 broad.

Separately, the external #234 standalone Scout modules had independently
reproduced restore, arithmetic and atomicity defects. Reviewed corrections
[04f913f](https://github.com/crabmane/liminal-os/tree/04f913f3919f0635f6ea44567b04b32d198626ac)
and [fd8849d](https://github.com/crabmane/liminal-os/tree/fd8849d7364c3d02f01e984c82769beb200103a4)
require fresh approval after skill restore, validate hashes and bounded roundtrip
snapshots, redact restored traces, guard synchronous reentrancy, reject unsafe
aggregate values and malformed patrol state before mutation, and use bounded
passive context values. These are isolated utility contracts, not agents,
execution authority, runtime monitors or native integrations. Independent
96 and 54 focused tests passed on their respective exact corrected trees.
No new frontier acceptance gate is claimed for standalone hardening.

### Local network counters and retained citation check (26 December, 10:46 UTC)

[Network source 6660aa3](https://github.com/crabmane/liminal-os/tree/6660aa3776ed9ae3a3bddcc50721930753f8807e)
adds explicit one-shot Linux aggregate RX/TX cumulative byte counters to the
existing Server Room, through the same scoped device lease and a fixed
current-process procfs path. Exact decimal sums can exceed u64. It reports
neither network rates nor unique physical traffic; loopback and virtual
paths may count underlying traffic more than once. No interfaces, network
connections, IP addresses or credentials are exposed, no packets or scanning
are performed. Actual local source measurement and 46 focused tests passed;
independent review passed 41 plus descriptor replacement, filesystem magic,
malformed counters and pending-close/Stop probes. Full author suite: 1,404
total, 1,358 passed, 27 skips, 19 known restricted-host Discord socket errors;
offline rehearsal passed. This is NF-055-1, not cross-platform usage monitoring.

[Citation source 8af1f70](https://github.com/crabmane/liminal-os/tree/8af1f70dede7ffaf44f5d942b4ece2b080b8f144)
checks an explicitly pasted reference against one selected retained project
memory revision using a one-use native scope ticket and the existing Archive.
Current/historical matches, mismatch and unavailable are distinct. Actual
retained workspace-body digest evidence can be checked even after deletion of
the original source; this does not read or verify the current file or website
and is not proof of factual truth. Author and independent focused tests passed
43/43, with additional real SQLite malformed/foreign data, expired or stale
selection, mounted UI, and no reread/body-disclosure checks. Full author suite:
1,397 total, 1,351 passed, 27 skips, 19 same sandbox socket errors; CORE passed.
This supports NF-033-1 only.

Together these advance the narrow inventory to 29/400 (7.25%) while all 100
broad production feature gates remain incomplete. These source checks do not
establish native GUI, device support, full provenance, or stable packaging.

### User-authored Academy practice evaluation (26 December, 11:17 UTC)

[Source d6efaf9](https://github.com/crabmane/liminal-os/tree/d6efaf9fa177a2df4d754830aa98b12710b8c4e2)
adds one explicit session-only evaluation fixture in the existing Academy.
The user independently authors the expected outputs; the existing actual
documentation checker produces its own result. A bounded data-only JSON
preview and exact one-use approval precede local comparison, with hashes and
genuine separate check verdicts. Wrong expectations actually fail.
Independent 9/9 focused and additional ordinary SQLite/UI cases verified
each deliberately wrong expectation, exact size limits, current context,
manual copy, no model/permission/promotion/record or file writes. Existing
sealed holdout results and digest match the parent byte-for-byte. CORE
rehearsal passed. NF-027-1 is supported; this is not persistent multi-case
dataset management, inference benchmarking, model training or native GUI.
30/400 narrow criteria (7.5%), 0/100 broad before further slices.

### Dependency-preserving visual workflow order (26 December, 11:18 UTC)

[Source c406f8f](https://github.com/crabmane/liminal-os/tree/c406f8f552e3817e4c3c119aadb4065f5f48377c)
adds card reorder to the existing Workflow Graph using drag or accessible
move controls for valid topological drafts. Step IDs, dependency edges and
immutable version semantics remain intact; nothing runs by rendering the
panel or editing cards. Save, preview and existing exact approval remain
explicit. Review found an old selected version could leave the latest-20
listing while a cached preview remained visible; corrected source discards
that selection/preview, keeps an explicitly unsaved draft, and requires an
actual selected saved definition and exact fingerprint before preview or
approval. Independent review reproduced the prior edge in actual SQLite and
confirmed refusal on the corrected tree; 16/16 focused, including ordinary
Station, graph parity, and 64 independent source/target move checks (only
5 exact valid moves). Author14 focused and full1,414 total/1,368 pass/27 skips/
19 same restricted-host Discord socket failures, CORE0. Native drag,
screen-reader behavior and broader cross-edition workflow editing remain open.
This advances NF-011-1 only. Total 31/400 narrow criteria (7.75%), 0/100 broad.

**Mounted-view revalidation.** A separate writer can add twenty newer
versions without causing the already-open editor to redraw. In this case
the old immutable version could still be approved from the mounted preview.
The editor now re-reads the existing latest-20 list before Preview, Approve
and Save new revision; it binds the same route, accepted operation epoch, visible selection, fingerprint,
draft generation, entered definition and preview, and refuses before the
requested action if the reading is unavailable, malformed or mismatched.
The bounded list must contain canonical graph definitions and valid version
and run metadata throughout, including unrelated rows; the selected
definition and fingerprint must exactly match the displayed selection.
The old preview and selected parent are cleared; the draft remains local
and can be explicitly saved as a new graph or replaced by a newly selected
visible revision. An actual two-handle SQLite mounted fixture verifies the
unredrawn eviction path and the retained twentieth-version boundary. This
is a point-in-time renderer check, not a cross-process transaction: a later
writer can change the list after the check, and the existing backend exact
immutable version/SHA and approval rules remain unchanged. No backend,
scheduler, tool, permission or new authority is introduced.

Exact corrected source `ed30633592be60210ba45b8d18fa317944ae792a`,
tree `12bd1223f1b6a398b387fab75311cf5e15d29032`. The original mounted
pre-action candidate was independently blocked on a legacy fixture's
non-browser boolean attributes and incomplete unrelated-row validation;
the corrected fixture mirrors the production element builder, and every
version definition uses the existing canonical topological validator.
The selected exact fingerprint and definition are matched; unrelated
fingerprint authenticity remains the responsibility of the unchanged
main-process immutable-version check, not an independent renderer database
attestation. Author 40/40 focused tests passed, including actual Station and
two SQLite handles, explicit retained twentieth-version approval, malformed
whole list, edit/selection/operation/route changes, and legacy full
preview/run/review/collect/revision flow. Independent review 18/18 plus
720 backend-normalized order permutations passed. Full exact source
(default optional fixtures): 1,706 tests, 1,655 passed, 32 skipped,
19 previously established Discord local AF_UNIX listen EPERM sandbox
failures only; offline CORE rehearsal exit 0. The earlier blocked source
run was intentionally stopped and is not reported as a complete result.
No threshold was relaxed. No native GUI, new broad NF acceptance,
exactly-once or transaction claim.



### Scoped task links, worker capacity, and City destination guide (26 December, 13:27 UTC)

[Task link source ae78862](https://github.com/crabmane/liminal-os/commit/ae78862e27425f1c12b053913a68a1891e9d775d)
adds a one-use 60-second, exact current-world/physical-profile task triage
link to the existing Curtain Archive. It uses the selected eligible retained
row (including tasks outside recent 50) and actual bounded persisted event
projection, not private goal/output/error/tool message text or a new task
operation. The ticket binds the hidden project/employee IDs, current page
and status. Same-route reopen, Stop/Resume/world change, expired/replayed
ticket and stale detached controls refuse. Author 32/32 focused; final frozen
suite 1,445 total / 1,399 pass / 27 skips / 19 known Discord socket errors;
CORE exit 0. Independent final source 37/37 plus literal/normalized/symlink
duplicate physical handles, hardlinked database and malformed filesystem
identity probes. This adds NF-087-1 only; stable external URIs, cross-edition
lookup and packaged UI remain open.

[Capacity and approval source c0a65c1](https://github.com/crabmane/liminal-os/commit/c0a65c12d818f26e0394757b77ff5e2b5728d769)
adds the explicit Observatory/Atrium/desktop worker-capacity preview: real
registered capabilities, existing locally recorded authenticated connection
state and configured/reserved slot records, with stale/revoked/unavailable
excluded. It is not hardware load, guaranteed allocation or provider health.
No new connection, worker job, discovery, credential read or dispatch.
Independent review identified and reproduced injected world resolver drift
and two open handles to one physical profile in existing triage and approval
reads as well as the new capacity operation. All three now require exact
current world/root/Harness and unique actual physical directory/database
identity at the read boundary, including a fail-closed recheck before
return. Duplicate handles, hardlinks, malformed device/inode data and
unavailable identities refuse; a unique valid reopened profile recovers.
No execution lifecycle or persistent global ownership mechanism was added.
Author final 23/23 focused, full 1,448 total / 1,402 pass / 27 skips /
19 known restricted host socket errors; CORE exit 0. Independent 41/41 plus
14 malformed dir/DB metadata probes before and after both reads, real
disposable encrypted loopback worker and SQLite access counters. NF-059-1
only; the previously counted approval-attention criterion is not counted
twice. Native devices and actual model access remain unverified.

[City guide f378e9e](https://github.com/crabmane/liminal-os/commit/f378e9e28a54d0888d0ee0c595fb5e230324650c)
adds session-only straight-line relative destination guidance to an exact
registered built approach, no automatic movement or navigation/pathfinding
claim. Independent tests found inaccessible Clear in some existing HUD
focus rings and a short stale direction at camera transitions; corrected
both, verified actual bidirectional keyboard access, prior focus restore,
immediate pause/resume, compact layout, calculator 83-case oracle, station
lift, navigation, restart and no saved-profile change. Both independent
staging procedures produce identical within-procedure 1,662,628-byte PCK
pairs and pass actual mounted source/packaged and boundary tests; however
their ext-family vs tmpfs hashes differ. All 109 resource names, flags and
payload bytes match exactly; 63 member offsets differ. Sorted staging also
reproduced the mismatch. See editions/godot-3d/DISTRIBUTION.md for exact
hashes, procedure, and upstream exporter ordering evidence. Cross-environment
byte reproducibility remains an open release gate; no engine/preset/PCK
rewrite or native window/device/FPS claim.

Combined candidate 10b8313 tree 45fbf24c4beb678452ca3c6216e218f37a184c30
preserves one identical read-scope helper and a single shared native/renderer
route registration, reconciling both author branches without skipping prior
cleanup or scope checks. Root 35/35 focused, manifest 2/2, independent 46/46
combined, Godot distribution 19/19, CORE exit 0.
The manifest now counts 38/400 (9.5%) narrow source criteria, 0/100 complete
broad features. No extra count for security hardening or City wayfinding.

Exact combined full source on 10b8313: 1,453 total / 1,407 passed /
27 opt-in skips / 19 unchanged AF_UNIX listen EPERM failures, all 19
from the restricted-host Discord stand-in. No new source failure.
This is not a clean all-platform suite or a stable release.

### Retained workspace profile restore and workflow version comparison (26 December)

[Retained workspace source f07903f](https://github.com/crabmane/liminal-os/commit/f07903fbeefc18ab3d09a8975ffbd7485e3b039c)
adds an actual selectable review of the existing twelve retained housing
workspace layout revisions in Layout Studio. One-use current-world and
store-specific preview binds both the prior revision and current layout;
explicit restore reuses the existing transactional change/undo path.
No new profile database, task dispatch, agent, permission, profile/world
switch, external file or provider operation is introduced. Physical scope,
stale current/history and exact restore shape are checked; independent
review found expiry during a write could originally commit. The corrected
lease checks through preview/transaction scope before and after SQL and
refuses exact deadline or backward clock, rolling back the actual SQLite
change. A fresh before-deadline restore and Undo preserve the prior history.
Independent corrected 82/82 focused and actual under-deadline, expired
preview, post-write rollback, duplicate physical root/hardlink and scope
fixtures passed. Existing Harness physical guards retain their fixed
default path; housing-specific identity is separate. NF-084-1 only, not
general workspace profiles, multi-edition synchronization or native GUI.

[Workflow comparison 9b9218c](https://github.com/crabmane/liminal-os/commit/9b9218c04a1b7b9b6bb18c7dd0a8443cadd86d5b)
adds a read-only selected retained workflow run versus its current saved
version comparison in Automation Plant. Actual canonical graph definitions
are bounded and read in the same current-world physical SQLite transaction.
Only added/removed/changed station IDs and common-order changes are shown;
no prompt, goal, result, external access, new execution/approval or replay.
Independent review reproduced missing underlying project and native proxy
descriptor access in the initial source; corrected source joins the actual
project, rejects Proxy/revoked Proxy before traps, enforces exact data
fields and bounded UI response shape. Independent 29/29 and actual mounted
stale route/world/Stop/Resume, orphan project and zero-SQL foreign/alias
tests passed. Author final 24/24 and full 1,460 total / 1,414 passed /
27 skips / 19 known restricted-host socket errors, CORE exit 0. Useful
NF-020 extension with no additional criterion credited; NF-014 true webhook
ingress remains unimplemented.

### Standalone official Godot PCK writer experiment (non-shipping)

[Experiment f54eac5](https://github.com/crabmane/liminal-os/commit/f54eac51581ecacff3b692f6bef947878aaa26a1)
is isolated under experiments/godot3d-pck-order, not called by runtime,
packaging, CI or update. The pinned exact prior 3D source had 109 member
payloads with identical bytes but distinct ext-family/tmpfs enumeration
and export byte order. A bounded strict standalone validator reads only
the exact pinned 4.8 format-4 payloads; the official Godot PCKPacker writer
re-emits those exact buffers in lexical path order, without modifying the
pinned editor or rewriting an embedded executable. Author and independent
fresh two-filesystem inputs reproduce raw hashes 1418a979…53ce and
5d41cfe9…c89; both outputs and third idempotency pass are identical
1,662,628 bytes, SHA256
7c1ec1dac12bc4d64c944bd83c6bde4b576280ba2ae9ca56e7edc67f9a12075c.
All 109 member names/flags/lengths/MD5/bytes and pinned SHA validated;
7 negative tests plus additional malformed/overlay/embedded/encrypted/
unsafe path/payload probes pass. Both canonical outputs mounted the actual
City guide and ignored the five hostile adjacent runtime fixtures.
This is reproducible **standalone resource-only** evidence for this exact
known member set, not full native archives or cross-machine reproduction.
Linux/Windows official embedded-PCK variants require separately reviewed
distribution layout; macOS requires fresh signing before claiming a valid
seal. No existing packager, native signature, preset, workflow or release
gate modified; no experiment outputs shipped.

Combined local source 04f272e tree b2945f3c9c86fe7aaa665cd29217887034fa3c6a,
four app.mjs conflict unions preserve layout/automation scope, immediate
same-route/Stop/accepted world/pause teardown, and prior controls. Root
38/38 focused, independent 55/55 combined, CORE exit 0, Godot distribution
19/19. Inventory 39/400 narrow source criteria (9.75%), zero of 100 full.
No broad/native/stable verification inferred.

Author frozen NF-084 full: 1,457 total / 1,410 pass / 27 skips / 20 fail
(19 prior socket-denied Discord cases plus an existing Twitch assertion
that searched a serialized response for a numeric substring). Earlier
overlapped run also saw an existing Gemini timeout assertion. Both
unmodified exact focused files subsequently passed 16/16. A random ID or
timestamp collision is plausible for the Twitch assertion, not proven, and
no test threshold was changed.

Exact combined full source 04f272e: 1,464 total / 1,418 passed /
27 opt-in skips / 19 unchanged restricted-host AF_UNIX listen EPERM
failures, all verified in the Discord stand-in. No additional failures in
this combined run; not a full native platform or release pass.

### Configurable Station Finder shortcut and Linux sidecar prototype (26 December)

[Station Finder shortcut 40cb399](https://github.com/crabmane/liminal-os/commit/40cb3996647bcd749ea873a38e8d2276db480581)
adds an explicitly chosen default Ctrl/Cmd+K, alternate Ctrl/Cmd+Shift+K,
or keyboard-off mode in the existing device-wide display preferences. The
actual window-local dispatcher, visible Find button/hint and help reflect
the saved preference. Arbitrary chords, editing/IME/repeat/mixed modifiers,
arrival or idle modal ownership, and stale detached settings are refused.
It does not dispatch tasks or add a native/global keyboard hook or IPC.
Author 17/17 focused; frozen full 1,467 total / 1,421 pass / 27 opt-in
skips / 19 known restricted-host Discord AF_UNIX listen EPERM; CORE0.
Independent 19/19 focused plus actual mounted arrival, stopped local-only
navigation, world/reset/typing/modal and existing cinematic probes 12/12.
Native OS shortcut availability and integration with the newer main's
Palm Court idle screen remain separate. NF-083-1 only; inventory 40/400
narrow (10%), zero fully verified broad features.

[Linux sidecar experiment 0f82095](https://github.com/crabmane/liminal-os/commit/0f8209545264b80821b5a34903fc8363225afb31)
adds only `experiments/godot3d-pck-order/linux_sidecar.py` and its companion
notes. Exact pinned official Godot4.8 templates independently verified.
Two disposable official nonembedded exports on different filesystems
produced byte-identical normalized Linux x64 ZIPs, 31,447,838 bytes SHA256
3d52a7807bec2f2ab96a730e6054af84239be89c967183f019b9cd5e3aba02a6.
The exact official ELF is 75,827,976 bytes with SHA256
b82e14a8372e07ac58abf333459175bbe2c156e2c66258390dcc7adb4900a535.
The adjacent known standalone PCK is 1,662,628 bytes with canonical
SHA256 7c1ec1dac12bc4d64c944bd83c6bde4b576280ba2ae9ca56e7edc67f9a12075c,
plus three original license notices. Independent fresh same-host
two-filesystem archive, exact five names/CRC/modes/times and all 109
payloads verified; both moved native headless launcher starts and fresh
profile reopens pass, all five pre-existing hostile adjacent fixtures
ignored. Wrong sibling name and malformed PCK refuse; an actual benign
valid replacement PCK succeeds under the plain official launcher. This
is an explicit integrity blocker, not a secure sidecar distribution
claim. Restoring the exact known PCK succeeds. Keep production embedded
format intact; no host instructions, signature, native GUI, macOS/Windows
archive, cross-machine or public stable release proof. No existing
packager/preset/runtime/update/CI path changed.

Combined local source 798c899 tree 7edd3339678f5776580be986138d1c06dc901236
has all eleven reviewed shortcut files and both isolated experiment
files byte-identical to their respective approved source trees, with no
overlap/other tracked change. Root 21/21 focused including manifest,
CORE0, existing Godot distribution19/19. No production release claim.

Exact combined full source 798c899: 1,467 total / 1,421 passed /
27 opt-in skips / 19 unchanged restricted-host AF_UNIX listen EPERM
failures (all nineteen confirmed in Discord stand-in). No additional
failures. Native platform and stable-release gates remain open.

### Newer-main integration rehearsal (26 December, future candidate)

See [exact combined source preflight](INTEGRATION_PREFLIGHT.md). The
staged 40/400 narrow criteria and prior source features are preserved
while reconciling the newer main's Palm Court, local Dream Radio genre
queues, Roofline Express and disabled workflow recovery. Independent
reviews found and corrected ambiguous physical-profile recovery writes
and hidden/foreign-camera flight actions. The source is a future
integration candidate only, not the current merged or native release.

### Bundled MCP connector discovery and City all-sites schematic (26 December)

[Bundled MCP discovery 8574552](https://github.com/crabmane/liminal-os/commit/85745524e2d68ca54bcaff6b019b40e00cf64d1d)
adds an explicit local Automation Plant capability catalogue. Four
actual existing bundled in-process JSON-RPC sessions each perform
initialize/initialized/tools/list and return five exact declared tools.
The catalogue is not a connection test or permission grant. Read
callbacks are deliberately unavailable, no tool is invoked, no generic
endpoint or caller-selected server, no database/credential/file read,
network/provider action or child process. Strict complete descriptor
projection refuses malformed/unexpected responses; current-world and
mounted route/operation epochs prevent late stale controls, including
Stop/Resume. Author 75/75 focused, exact full1,486/1,440 pass27 skip19
known restricted-host AF_UNIX EPERM, CORE0. Independent 67/67 plus two
additional probes (69 total), zero filesystem/database/network/process
operations during discovery, all five tool calls outside the list
rehearsal refused against deliberately closed callbacks. Current
connector authorization and real stdio tests preserved. Supports
NF-015-1 only; live connection, external providers and native platform
validation remain open.

[City schematic daa3ed9](https://github.com/crabmane/liminal-os/commit/daa3ed9a7e681822b9f94d156e4dbf077482387d)
adds an optional all-sites view of the 13 existing signed fixed kiosks
plus arrival and courtyard, their exact approach coordinates and
keyboard focus highlight, with equivalent text. No invented roads,
routing, destination, teleport, task or profile change. Visitor marker
is an explicit snapshot on open/toggle, only in appropriate fixed
ordinary location/camera; off-map, invalid registry, foreign camera,
flight, Dream and Retail are not represented as live position. Original
Central map/keyboard order, lift, guide, calculator and actual
collision-checked Travel remain intact. Author 5/5 actual navigation
variants and calculator83, overview/FOV/MSAA, mounted Atrium/reopen and
boundary5. Two clean author runtime-only PCKs 1,676,160 bytes SHA256
4414bd66dedb1eba35b24866c0081d07423a55c3ba3f706dddd5ef3c0b90dd76
were identical within that build procedure and mounted successfully.
Independent source nav5/5, Atrium2/2, calculator83, overview and extra
inset/focus/foreign/stale hidden/profile probes passed; fresh independent
mounted PCK SHA256
16e50e76be73d11be6fa252447edca57844aec44b4b69aefbdfdd66d1d981277
same bytes length, all-sites and sealed five fixtures passed. Different
procedure hash means no general binary reproducibility claim. Author
actual 100 map toggles on headless Intel Xeon Platinum 8573C retained
nodes2073→2073/resources43→43, static memory82,203,164→82,203,332
bytes, 677,209 microseconds including 100 headless frames. This is
bounded lifecycle evidence, not graphical FPS or physical-device
benchmark. No native GUI/AAA claim.

Combined local b520346 tree1f9494f86d1b72a46e2d84f7ac5ee8535d13d162:
all ten reviewed MCP files and six independently reviewed City files
byte-exact, disjoint, no additional tracked changes. Root33/33 focused
and manifest included, CORE0, Godot distribution19/19. 41/400 narrow
source criteria (10.25%), zero fully verified broad features. This
candidate builds on the detached future integration, not latest public
main or an accepted native build.

Exact combined full source b520346: 1,486 total / 1,440 passed /
27 opt-in skips / 19 unchanged restricted-host AF_UNIX listen EPERM
failures (all nineteen confirmed in the existing Discord stand-in).
No additional failures. Native/platform release gates remain open.

### Evidence-linked Academy practice and deterministic privacy regression (26 December)

[Academy recommendation 03fef62](https://github.com/crabmane/liminal-os/commit/03fef6216015224f8e7ae854cf18feaf6bdf61)
adds an explicit current-employee HR/Training Academy recommendation:
the existing documented QA `Prepare acceptance checks` follow-up
practice, linked to one actual retained, owner-accepted, checked task.
Revalidates exact task/project/check/acceptance evidence with bounded
canonical checks and unique already-open physical profile/world
identity; returns selected IDs and fixed guidance, not raw task result,
prompt or private project prose. Unchecked, revoked, malformed,
inconsistent, oversize and foreign/aliased records are refused or
excluded. Scripted-not-AI evidence is clearly distinguished. No
inferred skill deficit, competency, score, certification, permission,
execution, provider, new data store or mutation. Author35/35 focused,
full1,489 total/1,443 pass27 skip19 existing restricted-host socket
errors, CORE0. Independent33/33 including actual wrong project/check/
event/revoked/forged scripted/failed check, alias denied before SQL,
mid-read world drift and restore, plus actual mounted stale and Stop
controls. Narrow NF-030-1 only, native/live validation open.

[Privacy regression dd739bc](https://github.com/crabmane/liminal-os/commit/dd739bcdcc8a51ff097e0e70aec99ceda6160175)
changes only the existing Broadcast end-to-end test. The previous
raw `JSON.stringify(result).includes('444')` assertion falsely rejected
a legitimate actual projected expiry timestamp 1798200040444; the
independent reproducer failed even with a UUID that did not contain
444. This proves one false-positive mechanism, not forensic
attribution of a prior intermittent CI result. The corrected test
retains the deterministic legitimate collision, checks exact public
root/proposal data fields, UUIDv4 and exact safe-integer expiry,
checks distinct long private author/message IDs, command text and
credential sentinel absence, preserves same-author cooldown, and
refuses actual injected author/message data plus synthetic additional/
hidden fields and values. No production behavior, permission,
threshold, test skip or other provider timing test changed. Author
8/8 exact targeted, related115 pass5 existing opt-in skips, full1,487
total/1,441 pass27 skip19 unchanged Discord socket EPERM, CORE0.
Independent actual original failure reproduction and related57
pass5 skips0 fail. No additional acceptance criterion credited.

Combined exact local 6a0883b tree51e7f44edc2a02ebe100c234ecd8b275b0aad339:
all ten independently reviewed Academy files and one test-only file
byte-exact, disjoint. Root13/13 focused including manifest, CORE0
and Godot distribution19/19. Future candidate 42/400 narrow criteria
(10.5%), zero fully verified broad features. The current main, base
PR and native release remain separate and unverified.

Exact combined full source 6a0883b: 1,490 total / 1,444 passed /
27 opt-in skips / 19 unchanged restricted-host AF_UNIX listen EPERM
failures (all nineteen confirmed from the existing Discord stand-in).
No additional failure; this is not native or release verification.

### City keyboard-turn comfort (26 December, future candidate)

Independent-reviewed City source 102d2d181f820eeecfeb967e95c53e161cdf6085
(tree 7e00446bd729343332fe05afa2cd9a9f4dc01a53) adds optional session-only
ordinary first-person Q/E turn comfort: Normal 1.8 rad/s (unchanged
default), Slow 0.9 and Precision 0.45, with explicit Reset. No mouse
binding, translation, collision/travel/authority, profile write or
native hardware change. Actual Input singleton key-down/up and production
physics confirm exact yaw, opposing/released keys are inert, strict
allowed modes, original compact focus order and modal/foreign/flight
camera ownership. Dream/Retail traversal, guide/map/overview/FOV/MSAA,
calculator83, prior navigation five stages, flight/Atrium/reopen and
atmosphere regressions pass. Author actual two clean runtime-only PCKs
1,677,232 bytes SHA256
71bf7c799b72ef7aaab714078c8020109c85bb8346f6e5d63b9d6af7ff845d79,
mounted turn-controls and original Atrium/reopen/overview/all-sites
and five adjacent boundary checks pass. Independent immutable PCK same
length SHA256 fc592f3cf005e791f3306beaf855c797c6f8271651cce6bec70f49fcf0e18dad
actual external turn-controls and five boundary checks pass; independent
Retail four original/reopen/lifecycle/extended tests including 24+48
sector forward/reverse and stable node/resource counts pass. Different
procedure hashes, no cross-machine binary reproduction claim.

Combined d27aaf1 tree32280de57e2904c6adb356566da3616235db45a2
adds exactly the five reviewed City files; Node source/test/script bytes
are unchanged from the 1,490-test Academy/privacy candidate.
Root actual overview and turn-controls source both exit0, distribution
19/19, manifest2/2. Remains 42/400 narrow criteria (10.5%); no new
broad completion or native graphical/controller/screen-reader claim.

### Retained source provenance coverage (26 December, future candidate)

Exact corrected source 57d811028f9581d38da115f2f1a92c421a431e76
(tree 2d6e95d497cadde3e16c70067bfe9b4530d6835a) adds an explicit alternative
to the existing offline research packet. [Assess source provenance](RETAINED_SOURCE_PROVENANCE.md)
checks one to six exact selected current retained project records from the
reviewed page, verifies recorded text fingerprint correspondence, and
reports origin/revision and bounded recorded source-reference/internal
identifier coverage. Unknown/nonmaterialized invalid metadata is compared
only by unavailable category, never as exact unknown bytes. The report
returns no title/body, raw reference/link IDs, agent names or task result.
External author and source truth remain unverified; factual credibility is
not assessed. No network, provider, agent, task, current file, write or
new database. One-use 60-second scope with exact already-open unique
physical Harness before/after. Both assessment and existing private packet
are removed synchronously on held/failing Stop/Resume and accepted pause
transitions, while the ordinary Archive remains available.

Author related 17/17, independent corrected 28/28; actual SQLite and
mounted Station stale selection/world/Finder/forged/alias/clock/IPC and
pause lifecycle tests. Full exact source 1,494 total / 1,448 pass /
27 opt-in skips / 19 unchanged restricted-host Discord AF_UNIX listen
EPERM, CORE0. NF-032-1 only: 43/400 narrow criteria (10.75%), zero
fully verified broad feature gates. Native visual/platform tests,
external attribution/credibility and broader roadmap remain open.
Future candidate only, no native release, merge or CI verification.

### Combined daily agenda and retained-source provenance (26 December)

[Daily agenda source b0fc6c8](https://github.com/crabmane/liminal-os/commit/b0fc6c8303a84f6c2532df3fc00a54091eb9ab5a)
adds an explicit selected local civil-day view of actual saved Calendar
records. It clips intersecting appointments to day boundaries, reports
merged span coverage, overlapping minutes, and unbooked intervals,
never guaranteed availability. Bounded civil-date/timezone validation
handles 23/25-hour DST, fractional-offset and half-hour transitions,
midnight gaps, skipped/discontinuous dates (refuse), preserves the
existing saved calendar revision and uses a unique already-open exact
world/profile with one read transaction and strict stale guards. No
timer, reminder, dispatch, write, unrelated-day titles or new store.
Author12/12 focused, full1,494/1,448 pass27 skip19 known restricted
host socket EPERM, CORE0. Independent12/12 plus 23 timezone boundaries,
500 actual interval oracle comparisons, actual full-day clipped/
overlap and timezone drift rollback with unchanged bytes and
total_changes; no packaged/native accessibility claim. NF-063-1 only.

[Retained provenance source fac0a70](https://github.com/crabmane/liminal-os/commit/fac0a704d50344dfd6d97dc6b055cdaa796597be)
adds aggregate retained provenance coverage for up to six explicitly
selected current existing Research Institute/Archive records, as a
separate review action from the existing collection builder. Same
one-use 60-second page receipt, current exact project/revision and
unique physical world identity, bounded recorded metadata category
and tag revalidation. Not a factual-credibility assessment or
external author verification; no title/body/raw reference/actor/task
ID, model call, network, write or tool. Unmaterialized unavailable
metadata compares only the unavailable category, not unknown bytes.
Independent found a retained visible report during pending Stop;
corrected immediate Stop/Resume and accepted pause cleanup (including
held or failed acknowledgments) clears old report and private full
text packet without unmounting the ordinary Archive. Independent
28/28 actual source/mounted and prior reproducer, author17/17 related
and full1,494/1,448 pass27 skip19 baseline, CORE0. NF-032-1 only;
see RETAINED_SOURCE_PROVENANCE.md for the bounded nature of evidence.

Exact combined local4441fa4 treeb03966059a1376b68f444fd044a3d1919d921311:
one renderer conflict union retains both resetDailyAgenda and
clearResearchSelection synchronously, and both accepted pause/world/
route guards. Shared native adapter union retains both exact scope
operations; independently reviewed feature-specific sources/tests/docs
byte-exact apart from intended shared files and recomputed manifest.
Independent46/46 actual Calendar, Archive, old lifecycle and other
scope tests; root20/20 focused, manifest, CORE0, distribution19/19.
Both new narrow criteria make 44/400 (11.0%), zero fully verified
broad features. The separate preceding source entries' 43/400 counts
refer to each standalone workstream, not this combined candidate.
No native or stable verification claim.

Exact combined full Node source4441fa4: 1,498 total /1,452 passed /
27 opt-in skips /19 unchanged restricted-host AF_UNIX listen EPERM
failures (all nineteen confirmed from Discord stand-in). No additional
failures. Node source bytes unchanged by the separate City-only mist
slice below.

### Optional outdoor mist (future City integration)

[Outdoor mist source 48a3806](https://github.com/crabmane/liminal-os/commit/48a3806c21c6a61644968c67c421bebcb394f04b)
adds a default-off session-only bounded camera-local outdoor
nonvolumetric depth fog (8–70 m, maximum 28% opacity), using
Godot4.8 documented Environment properties. Existing lighting/clock/
Hotel and flight-owned environment values are preserved, and the
preexisting fog fields restore exactly. Immediate suspension for
modal/overview/foreign-camera/indoor/Dream/Retail/flight contexts;
stale callbacks and late host overrides refuse ownership. Both
compact views, existing keyboard focus ring and City profile unchanged.
No weather/network, persisted preference, travel or new authority.
Author actual source old+mist atmosphere, nav5, overview/turn,
calculator83, mounted old atmosphere/turn/map/Atrium/reopen and mist
stage, five hostile adjacent fixtures passed. Two clean author
runtime-only packs1,680,352 bytes SHA256
558a7fd2ded53487b212d9a501843a3ef33aa409b7dec29b24616845212f39ee,
both mounted. Independent source atmosphere2, overview/turn2, nav5,
calculator83, Dream, flight/reopen2; actual extra seven tool modals and
nested directory suspension, restored environment/late host override
and zero writes passed. Independently exported same-size PCK SHA256
a433d50dc84205f050b559c7581e9b38757bc9ab317e166578404555ff88e165
mounted external actual mist and five boundary fixtures ignored.
Different procedure hashes; no cross-machine reproduction claim.
Headless Environment behavior is not rendered quality/FPS, native
screen-reader or graphical hardware validation.

Final source fe5af97 tree f743e9246c50f053e3161b7d21e6344706ec5d04 adds
the six exact reviewed City files to the combined planning/provenance
source; root actual old/new atmosphere both exit0, distribution19/19,
manifest2/2. No new City criterion; future combined 44/400 narrow,
11.0%, zero fully verified broad feature gates. No production merge,
native or stable publication claim.

### Selected retained research graph (future integration)

[Research Institute retained links](RETAINED_RESEARCH_LINKS.md) adds a
separate local metadata-only graph for 2–6 explicitly reviewed current
project memory revisions, with at most 45 pair edges from exact bounded
recorded source-reference or agent/task-identifier byte equality. No
raw metadata, source fetch, inferred identity, factual/contradiction
relationship, model, write or task action. Accessible node/edge list,
isolated node context, unique physical scope and one-use page expiry;
existing general knowledge graph, provenance and collection preserved.
Exact source 9f91a2605543b0d4d6b7d55c1f59327a9291abe8
tree 1a4f5e26eb17f497a8bfa94748379a188a142f45: related 14/14,
full 1,503 total / 1,457 passed / 27 opt-in skips / 19 unchanged
restricted-host Discord AF_UNIX listen EPERM; CORE0. Actual mounted
Stop/Resume and accepted pause clear old graph synchronously.
NF-040-1 only: 45/400 narrow criteria (11.25%) from the exact
44/400 base; zero broad features complete. No native platform/release claim.

### Saved specialization history and combined source checkpoint

[HR specialization history](SPECIALIZATION_HISTORY.md) reads only one
selected currently employed person's retained typed class transitions,
bound to their saved class revision and employment version. At most 32
records within the most recent 10,000 event IDs; an over-limit result is
unavailable, not partial. Recorded history is not a signed/comprehensive
history, competence proof, permission grant or execution. Independent
review reproduced two stale mounted controls on the first source (same
route reopen and held Resume); the corrected exact source
16f98d90790a1f55cbf0ea673da98e50a4bb6a16, tree
e63e291512e5c952c6a466412ac440ee01dd9814, binds both route and operation
epochs and disables stale controls synchronously. Both probes now
make zero additional reads; fresh HR works. Related 19/19, full 1,502 /
1,456 pass / 27 opt-in skips / 19 known restricted-host Discord socket
failures, CORE0. Reviewed detached source+docs preserved as
649f81109b6e09baac5d2726374bd64eb19e30c4; research links preserved as
95e6e5c8902c735a779e8774fc5ba1fc24e2cb64.

Integrated source f58b92d46d7b779206f4fefb956e83325faa8b02,
tree 3a80a1887d4a8b8da1586c6a5d8213b9458e8984: exact nonconflicting
shared renderer/desktop union, feature-specific runtime/test blobs
unchanged. Root focused 13/13, independent 55/55 (including prior HR,
Archive, Calendar, MCP and recovery), full 1,507 total / 1,461 passed /
27 skips / 19 unchanged restricted-host Discord AF_UNIX listen EPERM
failures (all 19 confirmed), no canceled tests, CORE0, final manifest2/2.
NF-026-1 and NF-040-1 bring future source to **46/400 (11.5%)** narrow
criteria and 0/100 complete broad features. Current preflight branch and
base PR are not advanced by these detached source checkpoints; hosted
native checks and stable release gates remain open.

### Optional City visual target ring

Reviewed City-only source 5ddb3a55bd5690822dd569b0ef2517baee290ee6
(tree 84f873b7394a26d727fd97274174be7836147c71) extends the existing
text guide with explicit second action for a stationary two-tone ground
ring at exactly one of 15 signed approaches. Original Guide default
unchanged, no default ring allocation, 144 passive triangles, normal
depth occlusion, no collider, shadows, route, automatic travel or
profile writes. Hidden across modal/overhead/foreign camera/flight/
Dream/Retail, reused for selection and released on clear or text-only.
Actual headless source/navigation/scene, author mounted pair and
independent mounted runtime/boundary pass; real floor ray clearance
all 15, 100 updates reuse mesh. See [City design](../city/CITY_DESIGN.md).
Root navigation6, distribution19/19, manifest2/2. Previous 1,461 Node
source passes unchanged (no Node source/test alterations). No new
criterion, 46/400 narrow (11.5%), 0/100 broad, native rendered quality
and stable release unverified.

### Manual workday quick action (future integration)

[Workday review](WORKDAY_REVIEW.md) from Station desktop, Finder
`>DAY`, Nexus and Atrium reads one selected-world transaction:
bounded exact retained queued/running/approval/waiting/failed task
status counts, separate existing approval queue counts and saved
appointments intersecting the chosen local civil day. No totals across
unlike records, inferred urgency/availability, private text, data export,
scheduling or automatic action. Existing source desks retain authority.
Strict unique physical scope, source-handler frame and real mounted
route/date/modal/Stop/Resume/world lifecycle tests.
Exact source 75c9071dfdb1648477eb3f64fe608caf28d9f6c6,
tree a805991ce2c339121b9bb155fee70f24ecbda011: related21/21,
final modal4/4, full1,511 total /1,465 pass /27 existing opt-in skips
/19 unchanged restricted-host Discord AF_UNIX listen EPERM; CORE0.
NF-085-1 only: 47/400 narrow criteria (11.75%) from exact 46/400
base, zero broad features verified. No arbitrary macro, native or
stable release claim.

### Workday quick review and direct delegation evidence

The [Workday review](WORKDAY_REVIEW.md) is an explicit read-only quick action
from the Station desktop, Nexus/Atrium and Finder. One current-world
transaction counts separately bounded retained task statuses (queued,
running, approval, waiting, failed), existing pending tool/workflow
approval queues, and saved intersecting appointments on one selected civil
day. No titles/IDs/raw bodies, no sum across heterogeneous records, no
availability/urgency/inference or macro execution, no automatic dispatch.
Exact independently reviewed source 75c9071dfdb1648477eb3f64fe608caf28d9f6c6,
tree a805991ce2c339121b9bb155fee70f24ecbda011: related21/21, final modal4/4,
full 1,511 / 1,465 pass / 27 skip / 19 unchanged restricted-host Discord
AF_UNIX EPERM, CORE0. Independent 82/82 including fourteen malformed
mounted reply variants, two physical aliases refused before any SQL,
mid-calendar timezone drift and invalid clock denied. Detached preservation
3b1a9eb38a63211fecc0b13f3b883d163ca41e7f.

[Delegation evidence](DELEGATION_EVALUATION.md) reviews the highest retained
eligible settled direct handoff for one selected active employee using
fixed pass/not-met/unknown criteria, real parent/child/task/event lineage,
exact canonical delegate argument digest, current project and employee
scope, actual terminal states, and explicit scripted labeling. No skill
score, certification, authority, live inference or new dispatch; direct
handoff only, no ancestry verification or deliverable quality claim.
Source 80a5b7ea8a67a70dead91c59a1baa6562e00446f tree
6b9c893a2975cf48b3979d87c40e0a87b3de1ddd related45/45, independent19/19
plus actual corrupted newest handoff refused without fallback to older
success, restored report unchanged/no mutations. Full 1,512 / 1,466 pass /
27 skip / 19 unchanged restricted-host failures, CORE0. Detached
preservation 781ab5c893d3f53a9aafb9ec45de3996a175876f.

Exact combined source 0ab3318d2dfb9f47c50fa8f2f0f355c5b9eea1f9 tree
65046cbe6ef067006106efe2922925485d6e3888 reconciles three app.mjs conflicts:
mounted workday/delegation context/modules, render cleanup, synchronous
Stop/Resume cleanup. Feature-specific source/test blobs preserved exactly;
independent combined66/66, root30/30, full 1,516 total / 1,470 passed /
27 opt-in skips / 19 unchanged Discord socket EPERM failures, all 19
confirmed, zero canceled, CORE0, final manifest2/2. NF-085-1 and NF-023-1
bring future source to **48/400 narrow criteria (12%)**, zero fully
verified broad feature gates. Detached only; no base PR ref change, native
validation, stable package or release claimed.

### Optional original Atrium lighting modes

City-only source b610d1d83843f6d9271825c14dfb6e1f4e4a425e
(tree a5af5817f2ee75f77f26933dd2c00cc5a5384313) adds session-only
Original/Warm/Detail shadows to actual Atrium interior. Original
remains default with no new lights; two bounded warm downward
SpotLight3D under the existing strips, Detail enables actual shadows
only when ordinary first-person context owns the view; modal/other
camera/room/travel/flight/generated contexts hide and disable shadows.
Reset releases; no scene geometry/collider/old environment or
operational state changes. Author/independent source and mounted PCK
pass; real floor rays, 100-cycle headless resource lifecycle and
compact keyboard tests checked (see [City atmosphere](../city/CITY_ATMOSPHERE.md)).
Root combined atmosphere3/3, distribution19/19, manifest2/2.
Previous Node source/test files unchanged; 1,470 passes as above.
Future 48/400 narrow (12%), 0/100 broad, no native rendered visual
quality, FPS or stable release claim.

### Logical agent database allocation (future integration)

[Agent database allocation](AGENT_DATABASE_ALLOCATION.md) adds an
explicit Server Room read of exact logical SQLite main-database
page size, page count and reusable freelist pages, existing volume
capacity read preserved. One read transaction, unique physical
already-open Harness, fixed three read-only PRAGMAs, no data rows,
mutation, checkpoint, repair, physical disk/WAL size or health claim.
Exact 98054339d4af09be719a6b38dd0ee1a0bf1d4520
tree 4dde870385b1002f8d8770ddfd1336ce9344fbd0; related24/24,
independent74/74. Real SQLite allocation growth/reuse and no changes,
actual mounted route/late/modal/held failed Stop/Resume/world tests.
Full1,520 total /1,473 passed /27 opt-in skips /20 failures:
19 existing restricted-host Discord socket errors plus unchanged
local-embedding-review 10ms assertion (actual one call vs expected
two; legitimate early deadline expiry reproduced with a disposable
synthetic tags stall, unchanged isolated original passed). No
embedding correction in this slice, full suite not clean. CORE0.
NF-054-1 only: 49/400 narrow (12.25%) from exact 48/400 base,
zero broad features complete. No native/device or release claim.

### Logical database capacity, deterministic deadline test and shared radio

[Agent database allocation](AGENT_DATABASE_ALLOCATION.md) adds a bounded
explicit Server Room read of the existing current uniquely opened
physical Harness: SQLite page_size/page_count/freelist_count in one
consistent read transaction, exact logical/reusable page bytes. No
contents or physical disk/WAL/journal/SMART/health or repair claims.
Author24/24, independent74/74 incl actual 512/65536 byte page sizes,
physical alias zero SQL, unchanged files/events, malformed replies and
mounted stale/Stop/modal/world. Source98054339d4af09be719a6b38dd0ee1a0bf1d4520
tree4dde870385b1002f8d8770ddfd1336ce9344fbd0, preserved
fc7479dbbfdaee06b5a1cfd4affb0e31b4f14153. Original full 1,520 / 1,473
passed / 27 skip / 20 fail (19 known Discord socket EPERM and one unchanged
embedding test's exact two-call assertion).

Separate test-only 5cff83b50008702e08de866e535b0ec394ace831 tree
19aa92b5fdd21b23851c50b34d91e17c513810d5, remote0c221b4bf60c68f11289a9c8381d428d811e587e.
A disposable fixture intentionally delayed the first /api/tags response
beyond the existing 10ms total budget; legitimate fail-closed one-call
behavior reproduced old two-call assertion failure. Not forensic proof
of the previous concurrent run's precise cause. Deterministic independent
hrtime fixture retains frozen performance and exact 10ms budget, proves
positive three-call result and both expiry sites (tags exactly one, embed
exactly two; destroy request/response, no late postcheck). Production
deadline and real abort/cleanup test unchanged. Author12/12, independent
25/25 and 12 repeat runs, negative disposable removal of actual independent
deadline predicate fails with missing expected rejection. Root combined
b68292e0ee62232c314ebe31db13b79c136dd1d6 tree
3669a13bf228bc2e5f0586489daa0cf31eebfc10: focused16/16, full1,520 /
1,474 pass / 27 skip / 19 unchanged restricted-host Discord AF_UNIX listen
EPERM (all 19 confirmed), zero canceled, CORE0.

City exact source 840a3cab2e99e0872db4ad1578a7d118bd87117f adds a real
physical Enterprise radio using the existing immutable original pinned
682 triangle mesh and shared single app player. Actual status sign,
plain F/physical Back and conventional route, no duplicate player,
autoplay, new recording, internet stream or simulated metadata.
Author/independent/root six fixture cases pass; actual mounted cross-room
continued playback, one player; author clean pair PCK and independent
mounted runtime pass. See [Dream Radio](../multiverse/DREAM_RADIO.md).
Combined source057c9aff7f1826dc2d69b69326bca42efdee33dc tree
b6b887b1e5566d01237197a79355d85dc99e7bb8, City-only files unchanged from
reviewed source; distribution19/19, manifest2/2, previous Node full
unchanged. NF-054-1 brings future to **49/400 narrow (12.25%)**, 0/100 full.
NF-018 new retry safety candidate remains blocked pending correction of
independently reproduced stale linkage/unknown-event repeat dispatch;
not included. No native/release claim, no ref update or merge to main.

### Corrected bounded automatic retry guard (NF-018 evidence strengthened)

Exact final reviewed source cc80ad54478e2a0da38fbabdac887c7c90bf72f1
(tree 00becebd526614d7c7f3629fd6a77b4587de9941) prevents automatic
retry after recorded side effects or inconsistent/unknown retained
attempt evidence. First-dispatch eligibility corroborates complete
bounded canonical run/step lifecycle even if pointer and link both
missing. All prior linked attempts are rechecked in the existing writer
transaction at schedule and due dispatch, including canonical typed
event/argument/receipt linkage, exact immutable definition, actual
ordered latest reservation/working/model and interruption receipts,
deadline and terminal chronology. Known read-only or no-tool consistent
attempts remain eligible; approved or denied writes, memory, checks,
child tasks, unknown/plugin or incomplete evidence do not replay.
Actual independently reproduced pointer reset/delete after write, unknown
events/private review/git, malformed dispatch/due time, corrupt predecessor,
relink to abandoned reservation, deleted stop or sole dispatch receipt now
make zero additional provider requests/tasks. Valid read-only retry after
restart and Stop/Resume and ordinary onFailure branches still work.
Wholly invalid saved graph JSON may block rather than auto-reconstruct
or cancel arbitrary tasks; no automatic fresh dispatch. Bounded local
receipt consistency is not provider idempotency or cryptographic/forensic
recovery proof. See [retry safety](WORKFLOW_RETRY_SAFETY.md).

Author38/38, independent60/60 + actual adversarial probes, source full
1,525 / 1,479 pass / 27 skip / 19 known restricted-host Discord AF_UNIX
EPERM, CORE0. Exact combined source 1a38ada2c351b7a2ef456112aff0d75fa615a18f
tree 23410d4228f874876cfe9658671f76556d717175 preserves all six feature
files and previous source/radio/storage/timing bytes. Independent combined
136/136, root41/41, full 1,529 total / 1,483 pass / 27 skip / 19 unchanged
Discord AF_UNIX listen EPERM failures (all confirmed), zero canceled,
CORE0, final manifest2/2. Strengthens already credited NF-018; no new
criterion, **49/400 narrow (12.25%)**, 0/100 broad. Native merge/release
gates still outstanding.

### Offline publication snapshot comparison (NF-037-1)

[Offline RSS comparison](OFFLINE_RSS_COMPARISON.md) adds actual bounded
manual comparison of user-supplied RSS 2.0 metadata from the conventional
and spatial Archive entry. Exact supplied channel title/link and item
identifier equality is not authenticated publication identity; no external
retrieval, monitoring, persistence or inferred factual credibility.
Native hidden Electron 45.6.1 Chromium parser + production preload and
mounted Station test 1/1; focused defaults 7/7. Source 066edc555dce9fcd70ed45e078f200c0a880f6f5,
tree 209a26c215bf21c3d468ccc4e5e1cc637a9ffaa2. Full source 1,540 / 1,494
pass / 27 skip / 19 unchanged restricted-host AF_UNIX Discord listen
EPERM, CORE0. This standalone future candidate credits 51/400 narrow
(12.75%), 0/100 broad; polling, consent, notification, native installed
GUI, Godot and platform validation remain open.

### Independent RSS and physical Technology console validation

Corrected RSS source 066edc5/tree209a26c independently passed 29/29
actual Chromium and mounted Archive lifecycle tests, plus 13 parser
probes (original padded identities, unknown active elements, inert standard
metadata, decoded entity equivalence). Zero external requests observed,
no comparison IPC/database changes. Root exact staged RSS 8/8 including
actual pinned Electron hidden Chromium. Source preserved c583d0257d806f7a9ce5abeabac7602f29bc202d.

The existing [Technology local resource panel](../city/LOCAL_DEVICE_RESOURCES.md)
now has a real physical close-facing wall console. It is the same explicit
one-shot OS read, no new data service, authority, automatic measurement or
profile writes. Original physical CORE and conventional routes remain.
Corrected exact source bbc8f070/treeea9f6f8c passed authored source and
repeated mounted runtime; independent actual walking, physical route
ownership, stale callback and mounted pack passed. No new broad or narrow
Frontier credit for this spatial route alone; 51/400 narrow (12.75%),
0/100 full. Native graphical/hardware and stable release remain open.

### Individual employee text-only restriction (NF-041-1)

[Employee tool policy](EMPLOYEE_TOOL_POLICY.md) implements a durable
owner-selected individual restriction enforced in the actual Harness:
an explicitly reviewed currently employed employee in the current
paused world can become text-only, with revision-bound unused approvals
revoked and all newly attempted tools refused before invocation. Restoring
the prior approval-gated baseline requires a separate scoped,
Cancel-default native confirmation; stale proposals cannot revive and
new tasks still need ordinary authorization. No broad permission grant,
OS sandbox, fine-tuning, or reversal of already begun effects.
Schema 11 migration and current compatible backup/restore tested; previous
readers cannot read the new profile, retain the untouched prior backup.

Exact source a9e176825a14036b8aa05ee9d6807a4970a72009,
tree 1504931ab3f6a8513baf29d3e7683986afade1a4, preserved
4cc575ac26e5b714e1687b48d13e263a2d258419. Author 96/96, independent
68/68 after two corrections: actual kill-9 recovery voids unused approval,
new unlinked check refuses before a receipt, and held provider request
cannot be misreported idle while another pending task's authorization
is revoked. No extra provider dispatch or file mutation from denied
tools. Actual full standalone 1,550 / 1,504 pass / 27 skip / 19 unchanged
restricted-host Discord AF_UNIX listen EPERM, CORE0. Combined exact source
8b1e02c60f2fc97377d0996eb6ee9d65350fcb0c tree cbcd4aea466f517d4624d2b26acf2d5a451100d2
independent 119/119, zero skips/fails, verifies byte-exact supplying
reviewed feature paths and union of RSS/HR renderer lifecycle bindings.
Combined manifest 52/400 narrow (13%), 0/100 full; native package,
generalized policy and all release acceptance remain open.

Root combined source run: 1,553 tests, 1,506 pass, 28 opt-in skips
(including the separately run Chromium test), 19 unchanged
restricted-host Discord AF_UNIX listen EPERM (all 19 confirmed), no
cancellations; CORE exit0. Root 20/20 focused including actual pinned
Electron Chromium and mounted Archive plus 12 actual policy tests;
manifest2/2. The full restricted-host suite is not reported as green,
and these are not native release checks.

### Saved storyboard draft comparison (NF-080-1)

[Saved storyboard draft comparison](STORYBOARD_DRAFT_COMPARISON.md) uses
the selected actual canonical retained storyboard.json and explicitly
owner-authored unsaved draft. Exact current project/source bytes and
identity rechecked in unique physical Harness scope, position/changed
field labels and validated timing/digests only, no raw saved source text
or new revision writes. Existing source survives reopening; actual held
same-route and Stop/Resume/world results are revoked and retained stale
controls cannot dispatch. No scene identity/movement, history or
publishing claim. Source 26258db074e5d2f84d9e79a0a4fdcc75673aadd3 tree
86d892820378d3c9363664fabffd2297e7d5b91e, author18/18 independent55/55,
full 1,557 / 1,510 pass / 28 skip / 19 unchanged restricted-host AF_UNIX
Discord listen EPERM, CORE0. Standalone future candidate 53/400 narrow
(13.25%), 0/100 broad. Full revision persistence/native/Godot gates open.

### Independently retained Harness audit checkpoint (NF-045-1)

The [Security Bureau audit checkpoint](AUDIT_CHECKPOINT.md) can be reached
from the actual Midnight District, Atrium, Station launcher or Finder.
The owner explicitly creates a private token and copies it into a separately
trusted record; later they paste that token to compare the exact canonical
existing typed event prefix. Read-only current unique physical Harness;
strict contiguous #1–N, 4,096 events and 8 MiB field-byte limits, typed
payloads, stable same-world/location scope, one transaction. Valid changed
records differ; malformed/missing/foreign records fail unavailable. Later
events are excluded. No raw event data, automatic store, clipboard action,
network, permission expansion, repair or re-execution. Restart tested;
a copied/restored-to-new-location profile is a different scope. No signed
or independently trusted timestamp, total ledger, hostile-process proof,
or automatic tamper monitoring claim.

Exact corrected source c1d2af7dde2ad51318759b391d8165ab929b3acb,
tree 76287a3a0fd26c9385fcbda72d5cd6e0ada26ceb. Author 6/6 actual
SQLite/IPC/mounted tests including exact digest oracle, data/order
mismatch and missing evidence refusal, unchanged DB/WAL, bounds, append,
restart, moved/aliased/foreign and changed handle refusal. Independent
44/44 related plus augmented actual held different-map navigation,
cleared fields and no stale Match/callback. Exact full1,559 / 1,512
pass / 28 skips / 19 unchanged restricted-host Discord AF_UNIX listen
EPERM, CORE0. Standalone manifest 53/400 narrow (13.25%), 0/100 full
features. Native package, Godot, resource measurement and broader
trusted audit logging remain open.

Integrated storyboard and audit source cc96993c23e5a097f5bc51c569b9faf462ca603f,
tree 3f4f0aed933caeec384bd9e26f1e3548ae6e83b0, independently passed
76/76 focused tests including actual SQLite and mounted lifecycle guards,
prior provider permission, RSS/Chromium and export regressions. The
shared desktop action list and renderer bindings preserve both independently
reviewed source actions; all other supplying paths are byte-identical.
Reviewed future manifest credits 54/400 narrow (13.5%), 0/100 fully
verified. Native and stable release gates remain outstanding.

Root exact combined source suite: 1,563 total / 1,516 passed / 28 skips /
19 unchanged restricted-host Discord AF_UNIX listen EPERM (all 19
confirmed); zero canceled, CORE0. Root separate 30/30 focused includes
actual mounted audit and storyboard, employee restrictions, idle lifecycle
and pinned hidden Electron Chromium. Manifest2/2. Restricted-host full
suite is not green, and native release gates are not satisfied.

### Agent Annex Work History physical station

The original passive Work History station in the Agent Annex opens the
[existing historical Time Tracker review](../civilization/GODOT_3D_TIME_TRACKER_HISTORY.md)
with plain H nearby/facing. No new data service, permissions, automated
retrieval or inference of work; conventional, Crew and Operations access
preserved. Exact source f75a470/tree0c5c2148 preserved e591c12f;
independent actual walking, ownership/refusal, stale controls, SQLite
25-case review/reopen and mounted resource pack verified. Author two
clean identical 1,691,360-byte packs, both mounted, five hostile adjacent
resources ignored. Actual headless 10 cycles 2,100→2,100 nodes and
43→43 resources; native rendering/performance/hardware unverified.
No additional Frontier criterion credit from this spatial route alone:
54/400 narrow (13.5%), 0/100 full.

### Local screenplay treatment (NF-078-1)

[Screenplay treatment](SCREENPLAY_TREATMENT.md) exports original owner
scene records from the explicitly selected canonical saved storyboard
into exact UTF-8 timed plain text, after visible hash-checked preview
and same-live-window native Cancel-default approval. Exclusive new
screenplay-draft.txt, source/project/scope rechecks, one-use expiring
ticket and stale modal/route/pause/world revocation. Observed post-open
source drift creates no output bytes; a new empty reservation, or
partial/complete previously approved bytes when drift occurs during
writing, may remain without success receipt. No auto-unlink, overwrite,
retry, invented dialogue, media generation or publishing. Exact clarified
source f8922bae1d22b54ae5a09d3912db45abf4858757 tree
96916ac2d0f9fdba1db0a601526fa06455e717d8. Author36/36 related plus
final6/6, independent64/64 plus final7/7, final full1,569/1,522 pass/
28 skip/19 unchanged restricted-host AF_UNIX Discord listen EPERM,
CORE0. Standalone55/400 narrow (13.75%), 0/100 broad; full screenplay
editor/multimedia/native/Godot validation remains open.

### Recorded security conditions (NF-047-1)

The [Security Bureau recorded-conditions review](RECORDED_SECURITY_CONDITIONS.md)
within the existing audit desk reads actual typed approval deny/void,
tool denied/refused, restricted-or-stale employee policy, private-review
refusal, plugin refusal/error/timeout and worker enrollment revocation
records. It returns counts and up to five numeric event IDs per category
only, in the latest contiguous 256-ID window (2 MiB raw text field cap).
No private payload, people/employee identities, provider invocation,
network, automatic action or risk/actor/intent inference. Malformed even
nonmatching selected rows, gaps, missing indicated tail, scope change or
limits make the report unavailable, never an all-clear. Older IDs are
explicitly unreviewed. It is independent of the manually retained audit
checkpoint, not a fictional anomaly, live detector or forensic proof.

Exact corrected source 5a8b776837bacf21aa763ffe217d59f1868db676,
tree 19d389404fa715e7121cb88de5e9f45ee936e643. Author12/12 related
including actual scripted denial/void, denied/refused tools, policy and
private review refusal, persisted UUID worker admission/revocation
without a link; typed synthetic plugin outcomes, bounded canonical
negative cases, unchanged DB/WAL, current physical scope and actual
mounted lifecycle. Independent earlier25/25 with actual WASM plug-in
timeout/error and other real producer probes; actual isolation refusal
not established (typed fixture only). Final exact wording/UI
independent12/12, no unrecorded actor attribution. Exact full1,569 /
1,522 pass / 28 skip / 19 unchanged restricted-host Discord AF_UNIX
listen EPERM, CORE0. Standalone 55/400 narrow (13.75%), no full features
verified. Automated real detector, investigation policy, native package,
Godot, performance and release gates remain open.

### Integrated recorded security conditions and Screenplay Desk

Integrated source 383e109ae0d8add4424a596321a82ee16505ce6d,
tree f06ea545c1a05cd962ff87b2b1f1edb442b38f71, combines independently
reviewed NF-078 and NF-047. Their supplying source/test blobs are exact
except the independently reviewed desktop action and renderer context
unions, retaining scoped approvals, explicit bounded read and synchronous
lifecycle controls. Independent combined 73/74 passes, one opt-in
Chromium test skipped after executor reset, zero failures. Root separately
reinstalled the official version-pinned Electron using its bundled
checksums and actual hidden Chromium mounted RSS regression passed 1/1.
Manifest56/400 narrow (14%), 0/100 broad; one Missing security feature
is now Partially implemented. No native package validation, not a
published stable release.

Root full combined restricted-host run: 1,575 total / 1,527 pass /
28 skips / 20 failures. Nineteen are the unchanged Discord AF_UNIX
listen EPERM (all 19 counted); one additional failure is the unchanged
OpenAI advisory frozen-performance-clock test at line 85, expected 1,
actual 0 (two assertions on that source line; exact earlier cause not
yet established). Root separate 41/41 related tests passed, plus
actual pinned Chromium1/1, CORE0, manifest2/2. Investigate the actual
deadline/fixture behavior before integrating into a branch or claiming
a clean source gate. Do not change production timeout or weaken tests.

### Corrected deterministic OpenAI advisory deadline test

Root previous combined restricted-host run recorded an additional
unchanged OpenAI advisory deadline assertion. Separate actual unchanged
production fixture froze performance.now and deliberately spent 25ms
in the credential callback against the existing total 20ms deadline.
It correctly rejected with one key read, zero requests, zero response
cancellations (no response existed). This establishes a legitimate
possible early-expiry path, not the precise cause of the prior run.

Test-only exact5591ed68feafef38aede2cb0990ff84ecf4c6392,
tree22ebe3649717d003ddfc33813906732216e71fcc changes only
test/openai-advisory.test.js. Same production 20ms deadline and real
late ignored-abort response cleanup test remain unchanged. Independent
monotonic fixture advances 5ms per fragment, requires exactly four
reads, one key read/request/cancel, real transport AbortSignal aborted,
no late reads or replay. Positive one-call case and early 20ms key
stage zero-request/zero-cancel case separately verified. Both altered
clock descriptors restored. Disposable removal of actual independent
hrtime deadline guard fails as intended (fragment-cap failure rather
than timeout). Author106/106 related, independent18/18 exact and negative
probe; root13/13 OpenAI. Exact corrected full1,575 total / 1,528 pass /
28 skips / 19 unchanged restricted-host Discord AF_UNIX listen EPERM
(all confirmed), no cancellations, CORE0. No production or timeout
change; no extra feature credit. 56/400 narrow (14%), 0/100 full;
native release validation remains pending.

### Optional original Transit wall architecture

[Transit wall detail](../city/CITY_ATMOSPHERE.md) is an independent,
optional original material and architectural kit (20 mesh instances,
240 triangles) with low-power Original default, bounded lower-station
context and no route, collision, camera, lighting, registry or data
authority changes. Corrected 5ada22fc/treec20cc41 source actual
atmosphere4/4 and two identical clean author runtime PCKs mounted; a
separate actual independent export and collision/lift/Broadcast test
passed. Restoring the registry now awaits actual physics in the test,
no weakened assertion or production adjustment. Ten headless toggles
2,102→2,102 nodes and 43→43 resources. Not a rendered benchmark, native
platform or AAA proof. No extra narrow Frontier credit: 56/400 (14%),
0/100 broad.

### Private offline research briefing (NF-039-1)

[Private research briefing](PRIVATE_RESEARCH_BRIEFING.md) produces a
readable, owner-approved local report from exact selected current
retained project revisions. Numbered citations, exact fingerprints,
literal title/body quotations and actual provenance gap categories;
recorded origin is not verified author or fact, no credibility or
contradiction inference. One-use unique physical current scope,
renderer exact revision/packet verification, synchronous old text scrub
on map-only, mode/route, selection, Finder, pending/failed Stop/Resume
and accepted world transitions. No automatic copy/write/model/network.
Exact source 6c75c15d6dfbd6b5a78ef0558b554efad685d065 tree
82da04d0a4243629148074e8dd9d87c5366e1ada; author27/27, independent
52 pass/1 opt-in native RSS skip/0 fail; full1,579/1,532 pass/28 skip/
19 unchanged restricted-host Discord AF_UNIX listen EPERM, CORE0.
Standalone57/400 narrow (14.25%), 0/100 broad. Full source verification,
report persistence, live integrations and native/Godot checks open.

### Next assignment workload preview (NF-094-1)

[HR's next assignment workload preview](NEXT_ASSIGNMENT_WORKLOAD.md)
uses the actual current world's bounded employee and task-status rows
for an owner-selected project and optional exact saved class. The
existing task schema has no unassigned task row: this is planning for a
new unqueued assignment, not a task mutation or prefill. Count
exclusions once in published precedence: former, offline, blocked
approval/waiting/dependencies, running, uncertain, then missing/different
class if filtered. Candidates have recorded idle/completed/failed state
and no running/blocked work. Compare aggregate queued counts across this
world (no unrelated project names/content in result), then selected
project queue, with equal minimum scores reported as ties and 12 maximum
examples. Displayed project labels escape control/direction/format
characters and include UUID suffixes. Recorded class/state is not skill,
fairness, live availability, security authority or measured capacity.
No task, permission, model, provider or schedule is changed.

Exact final source 0bfd05285b16ed18187c840afb81f1c078fd7d03,
tree f1df8edfc712ab29edeefab5e8a1e791899534c1. Author24/24 related
(6 actual new tests), independent23/23, including exact 2×5,000 cap
allowed and impossible 2×5,001/10,000 refused, UUID collision and bidi
label probes. Actual persisted queue/delegation/class/dismissal/state
fixtures, strict bounds/metadata and unique scope, unchanged DB/WAL and
zero provider invocation, restart and actual mounted HR with held
route/Stop/Resume/world and event invalidation. Exact full1,581 /
1,534 pass / 28 skip / 19 unchanged restricted-host Discord AF_UNIX
listen EPERM; CORE0. Standalone57/400 narrow (14.25%), zero full
features. Actual capacity-aware automatic scheduling, platform/Godot
and performance validation remain open.

### Integrated workload preview and private evidence briefing

Exact combined source 2ce7dc0921d55358fc2b42bbd5bad3ad0e6999c3,
tree 23b0ce6b694f73e68c102b4142ee3e6c3a04ac23, independently
approved84/84 focused, zero skipped/fails, actual official pinned
Chromium RSS mounted included. All supplying feature/test blobs
byte-identical except the reviewed common desktop and renderer union.
All eight existing route increments now synchronously close the stale
HR workload view and scrub private briefing, and existing transient
modal clearing, event/Stop/world invalidation and scoped IPC preserved.
Independent additional actual map-mode switch cleared visible HR result
immediately, old button disabled and forced click did not issue IPC.
Combined manifest58/400 narrow (14.5%), 0/100 full. Native package,
production scheduling, live fact verification and stable release remain
unverified.

Root exact combined source suite: 1,585 total / 1,538 passed / 28 skips /
19 unchanged restricted-host Discord AF_UNIX listen EPERM (all counted),
zero cancellations, CORE0. Root separate42/42 focused including real
pinned Chromium RSS, actual workload/briefing and prior security/audit/
employee policy/idle; manifest2/2. Restricted-host full suite not green;
no native acceptance, real automated scheduling or factual verification.

### Offline owner-supplied webpage text archive (NF-035-1)

[Supplied webpage text archive](OFFLINE_WEBPAGE_TEXT_ARCHIVE.md) stores
canonical accepted pasted UTF-8 and unverified bounded HTTP(S) URL
metadata under the existing owner-only Memory provenance quarantine.
Exact body/hash preview and same-live-window native approval, single-use
current physical scope and transaction rollback on observed drift.
Persistent original revision and digest after edit/reopen, separate
duplicate histories, private owner search/view and generic import
quarantine; no automatic agent recall, URL fetch, HTML/response-byte
capture, source truth or publishing. Source8315bff72213af6ab7dbd8f183f7968ee5b4cff4
tree521e720af579eccc36b8d8e1f97125c832076dab, author43/43 independent66/66,
full1,590/1,543 pass/28 skip/19 unchanged restricted-host AF_UNIX
Discord listen EPERM, CORE0. Standalone59/400 narrow (14.75%), zero
broad. Live authorized capture, original HTML/assets, comprehensive
archive management and native/Godot/platform checks remain open.

### Memory Annex local recovery cabinet

Original physical V cabinet opens [existing local notebook recovery](../city/SECURITY.md#memory-annex-physical-recovery-cabinet)
empty, with exact visible owned anchor and no automatic read/restore.
Prior signed F, conventional and Retail routes unchanged. Explicit
read/preview/revision/draft/restore safeguards remain the same.
Exact source f7aa2b65/tree9523156a preserved cb18e2aa; author and
independent 13-stage source, actual mounted disposable UTF-8 restore/
restart and unsafe refusal pass; two clean author identical 1,696,256B
packs, separate independent mounted pack, original wall collider/actual
walk/hidden/moved/substitute/stale checks. Headless 84 triangles and
10 cycles 2,112→2,112 nodes, resources43→43. No added Frontier
criterion credit; 59/400 narrow (14.75%), 0/100 broad. Native platform,
actual shared memory and stable release remain open.

### NF-057 — explicit reversible low-power presentation

Existing Atrium Station tools and conventional Comfort and display now preview an exact three-setting local presentation tuple (Reduce motion, Low effects, automatic Palm Court Off) before a separate confirmation. Manual Palm Court remains a still preview; restore exactly the original tuple or keep current values and remove the snapshot after explicit review. Ordinary manual edits preserve the saved original; other display choices and runtime dispatch are untouched. Existing profile only, first real legacy launch supported, no separate store. Shared settings writer uses a unique exclusive temp, pinned physical identity and exact bounded post-close bytes; tested old temp alias/substitution, simulated close-time metadata and actual FIFO refusal. Same-profile restart, not selected-world backup/export restoration; older binaries may drop optional snapshot on save.

Corrected exact source6cd4472f4458ccf36bd124358a51f9ac39e4c090 tree01131beb3ffd19564762e36bd03772cc54ba26a5; author69/69 related and independent56/56 incl real first launch, separate process restore/old alias, held lifecycle/discarded passive redraw and FIFO. Exact full1,596 / 1,549 pass /28 skip /19 unchanged Discord AF_UNIX listen EPERM restricted-host; CORE0. Linux x86_64 Node24.24.0 controlled production idle controller suppresses automatic frame scheduling and manual still remains, not a hardware energy or FPS benchmark. NF-057-1 only: standalone59/400 narrow (14.75%), zero full. Native packages, OS power profiles, Godot/Pi, measured energy and stable release remain open. See [Low-power presentation](LOW_POWER_PRESENTATION.md).

### Integrated offline archive and low-power presentation

Exact combined source9fbb0daea961a514961a2d9c9ec4ef575dce450c
tree03542070ef75d21d9edb711ad797ec61d71730f3 independently
79/80 focused pass, one explicit opt-in Chromium skip (binary absent
after cloud reset), zero failures; both manifest suites4/4. Root
separately restored the official pinned Electron using bundled
checksums and actual native Chromium RSS1/1 passed. Exact supplying
source/test paths unchanged except reviewed common native/main and
renderer route union; first launch controller after profile creation,
safe exclusive writer, retained private webpage exact scope and
synchronous stale input clear verified. No unrelated settings, task
dispatch, hardware power, native device or factual verification claim.
Combined manifest60/400 narrow (15%), 0/100 full. Source only.

Root exact combined suite: 1,601 total / 1,554 passed / 28 skips /
19 unchanged restricted-host Discord AF_UNIX listen EPERM (all counted),
zero cancellations, CORE0. Root separate50/50 actual power/display/
Comfort, webpage/briefing and prior policy/idle tests plus actual pinned
Chromium1/1 and manifest2/2. The restricted-host full suite is not green.
Native platform, physical Pi, measured hardware energy and release
validation remain outstanding.

### Offline ComfyUI API-format inspector (NF-072-1)

[Offline workflow inspector](OFFLINE_COMFY_WORKFLOW.md) in Executive HQ
performs a real bounded graph parse of explicitly owner-pasted API-format
JSON (no canvas/request wrapper). It displays actual node IDs, recognized
example class labels and recorded link edges, refusing duplicate/ambiguous
keys, dangling references, cycles, unsupported shapes and over-limit
graphs; unrecognized class names, prompts, input names/values, paths,
models and titles stay out of the report. Synchronous private draft/result
scrub on modal/route/map/project/pause/world transitions. No IPC, network,
file access, provider, storage or execution. Source7a12872768bc9a9d82b73ac44d048c1871dd0a67
tree1961ba5ba817733f72be752eb00796ab2d658a34, author24/24 independent42/42
(including corrected original accepted-project replacement and 512/513
edge boundary), full1,593/1,546 pass/28 skip/19 unchanged restricted-host
Discord AF_UNIX listen EPERM, CORE0. Standalone60/400 narrow (15%), zero
broad. Installed nodes/models/input-output validation, actual authorized
ComfyUI execution, native/Godot parity and performance remain open.

Integrated exact source6d10d7a22bf741ae207cb6ae8a1184ef443c74e9,
tree23aebcdfea16bf21bdd43c03727914a73164900d, independent85/86 pass,
one explicit optional Chromium skip after missing binary, zero
failures. Root actual official pinned Chromium separately included in
31/31 related mounted tests. All nonshared supplying source/test blobs
exact; reviewed app union preserves power/workload/briefing/webpage and
Comfy permanent route clears, transient modal clears and current scope.
Full1,604 /1,557 pass /28 skip /19 unchanged restricted-host Discord
AF_UNIX listen EPERM (all counted), no new failure/cancellation, CORE0,
manifest2/2. 61/400 narrow (15.25%), zero fully verified. No execution
or installed model compatibility, native or stable release claim.

### Raspberry Pi lightweight Godot 2D presentation

[Pi lightweight mode](../RASPBERRY-PI.md) applies an explicit session
cap of 30 FPS (keeps any lower cap) and Low effects in the existing four
Godot 2D views, preserving its profile and default mode. No OS/hardware
tuning, task limit or saved preference changes. Exact source39541c0/
tree7128e853 preserved37144bb. Author and independent actual source
and mounted data pack, prior mall and worker cases, unknown flag refusal,
seeded settings bytes/mtime unchanged; target-specific ARM archive
checksum verifies missing/duplicate/malformed/tampered refusal. Root
combined actual standard/30/17/normal source runs and isolated worker
line passed. Official hash-pinned ARM64 template produced separate
actual AArch64 executable+ZIP verified byte-identical twice (exact
source only), its embedded PCK ran under x64, native ARM/Pi unlaunched.
Private preview only; no physical performance or stable release claim.
This spatial/platform foundation strengthens the existing low-resource
goal; 61/400 narrow (15.25%), zero broad gates; no additional narrow
criterion credit without corresponding acceptance evidence.

### NF-024-1 — retained model timing evidence (28 December)

[Reviewed source](https://github.com/crabmane/liminal-os/commit/1bd1f733a661c6aeac1c8400caded50f3896c2a5)
and [source integration](https://github.com/crabmane/liminal-os/commit/f614a923faabdc08df5d0f79cef4c270ce416bc5)
add an explicit read-only historical elapsed timing report in the existing
Model Research Laboratory, for one selected current non-scripted,
non-worker configuration. Exact current-world retained returned-step
provider/model matches are measured from existing stored elapsed
milliseconds, with counts and nearest-rank min/p50/p95/max or unavailable.
No task/answer/prompt/endpoint/credential output or model requests.
Inputs, workloads, hosts and endpoints can differ: this is evidence for
benchmarking, not a controlled comparative benchmark, quality score or
speed ranking. See [scope and limitations](RETAINED_MODEL_TIMING.md).

Independent source and exact recursive integration review approved the
tree. Actual integrated focused 19/19, CORE 0 scripted-offline, and
full expanded source rerun with concurrency 4: 1,821 tests, 1,799 pass,
3 skips, 19 failures (same restricted-host AF_UNIX Discord listen EPERM),
exit 1, not fully green. Initial concurrency-2 run was interrupted and
does not count. Actual measured Runner records used injected synthetic
provider answers and read-only checks, not live model inference.

Only NF-024-1 is now verified; other three criteria and Partial
classification are unchanged. 82/400 narrow criteria (20.5%), 0/100
broad; Master 0/8 unchanged. No native/device/release evidence.
