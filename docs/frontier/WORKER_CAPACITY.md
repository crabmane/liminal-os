# NF-059 · Worker capacity preview (Electron source slice)

The [existing Relay Tower](../WORKERS.md) already handles explicit
registration, native network-listen consent, heartbeat/connection status,
worker capabilities, dispatch and revocation. Do not treat this new
preview as additional worker discovery or a replacement for those
controls.

Open **Station desktop → System → Worker capacity preview**,
**Observatory → Worker capacity preview**, or **Atrium → Station tools**.
Choose a supported worker provider class and select **Read registered
worker capacity**. The three choices correspond to existing worker
transports:

- Ollama on an enrolled worker: any saved model capability in that class
  (a registration advertising no model list is excluded). This does **not**
  check that the exact desired model is present.
- Claude Code on an enrolled worker: worker's own sign-in, model access
  and any provider costs are not verified by a slot preview.
- Scripted demo (not AI): existing labelled deterministic fixture
  capability. An OpenAI-compatible endpoint or arbitrary remote service
  is not a worker transport and cannot be selected.

This is an **advisory planning snapshot**, not an exact dispatch
recommendation, an execution action, or benchmark. The native action
reads the active registration records in the current already-open
Harness, and compares their saved capabilities with the already-existing
in-process links. It shows:

- active registration count and count advertising the selected class
  (not unique machines or newly discovered devices);
- matching candidates with no current link, uncertain link, or a fresh
  locally recorded link; Ollama registrations with no saved model list
  have their own excluded count;
- the sum of configured slot limits for fresh matching links, the
  locally recorded reservation count, unreserved slots, and the count
  of workers with some unreserved capacity.

Only an active saved registration, supported capability, matching current
process link capability and concurrency, an open listener, a writable
not-destroyed worker socket, a valid local last-heard time no older than
the existing 15-second timeout, and a consistent reserved-slot count
contribute to the fresh pool. Revoked registrations do not contribute even
if the old connection remains in the in-process map before its existing
sweep. Missing links are counted as not connected. Stale, clock-future,
mismatched or otherwise uncertain links do not contribute capacity;
the preview does not sweep or disconnect them. The time is the
coordinator's last-heard record (hello, heartbeat or other accepted
frame), not a new heartbeat or independently measured health check.

Unreserved slots are configured **model-call concurrency** minus the
coordinator's existing reservation count, not measured CPU/GPU/RAM, true
available processor capacity, idle hardware, actual inference availability,
or permission to send a task. One worker can advertise several classes;
these are separate class snapshots, not independent pools whose capacity
can be summed. The slot count is not guaranteed dispatch eligibility:
exact model, provider credentials, agent/job state, privacy, budget,
other queued work, Stop All, cancellation and normal routing still matter.
No tasks are allocated. For no verified fresh pool, the panel states
that capacity was not observed; registered records are not evidence of
current operational availability. If the app's dispatch is stopped, the
preview remains readable but does not resume anything.

## Boundary and bounds

- Native zero-payload (except exact active world ID and fixed class)
  action through the existing trusted main-frame/current-world scope
  check. The exact current caller world, profile root, already-open Harness
  identity and native scope are checked before returning a snapshot; changing
  the resolver between native lookups refuses without reading a different
  open Harness.
  Both reports also require a unique physical profile among live open
  Harness handles, using canonical directory and database file identities
  captured at open and revalidated before and after SQL. Missing, non-bigint
  or negative device IDs and missing, non-bigint or nonpositive inode IDs
  fail closed. An alias (literal,
  normalized or symbolic link) that introduces an ambiguous open handle,
  a changed physical identity, or an unresolvable live-handle path refuses
  the read; it never selects the first matching handle. This guard reads
  only filesystem metadata of already-open Harnesses and does not change
  their execution or permissions. Once the extra handle closes or the
  valid unique profile reopens, a new explicit read may succeed. This is
  conservative identity validation, not a defense against a privileged
  same-process or filesystem attacker. No runtime is opened by this read.
  The ordinary Station shell's independent lifecycle is unchanged.
- One SQLite read transaction and limit of 33 active registrations for
  the existing maximum of 32. Only bounded ID/concurrency/capability
  fields are selected; capability JSON must match the production canonical
  structure, with strict UTF-8 decoding, <=16 KiB per registration,
  supported needs, <=64 bounded distinct model IDs. Incorrect registration
  metadata or oversized pool means unavailable, not a partial count.
  Model IDs and registration IDs remain transient on the native side to
  compare known capabilities; only fixed class, counts, a listener
  presence boolean and local timestamp cross IPC. No names, hostnames,
  addresses, models, job IDs, credentials, prompt, error text, file paths
  or secret key material are returned.
- Inspect only existing in-process links and reservation-map sizes;
  never request remote state. No new listener, external service, worker
  enrollment, connection, interface scan, command, credential access,
  provider/model call, queue mutation, new permission, setting or DB
  write occurs. The optional **Open Relay Tower separately** button
  navigates to that original administrative desk; any operations there
  follow its existing separate controls and native authorization.
- Every read is on demand; passive refresh, filter selection and ordinary
  navigation do not automatically request capacity. Fixed filter, mounted
  route and world checks prevent stale result painting/navigation;
  changing filter clears the old result; changing world, exiting the pane
  or accepted Stop All state clears the snapshot. No report history or
  background service is created. Registered capability records retain
  their original persistence; after restart links must actually reconnect
  before capacity is observed.
- The query caps materialized records and metadata, not a hard
  database/OS deadline. This is an owner-local preview, not attestation
  against a compromised worker/coordinator or hostile same-user process.
  Existing worker authentication and dispatch protections are unchanged.

This is only a bounded NF-059-1 capacity-planning operation. It does not
complete general resource-aware scheduling, automatic allocation,
distributed LAN discovery (NF-058), hardware benchmarking or live model
routing, UI/accessibility/performance or native cross-platform/device
validation. No physical Raspberry Pi or live AI execution is claimed.

## Source validation

```sh
node --test test/worker-capacity.test.mjs test/relay-ui.test.mjs \
  test/harness-workers.test.js test/desktop-launcher.test.mjs \
  test/station-finder.test.mjs
```

Actual disposable Harness registration/hello and persisted SQLite records
with synthetic socket/key fixtures (no real network in the new fixture),
current process reservation counts, stale and revoked exclusion, closed
world and restart without fresh connection, bound/corrupt input and
explicit refusal. Tests prohibit network/credential/dispatch/sweep methods
during the new read and verify unchanged DB changes and no job records.
The actual mounted Station filter, current scope, two-open-world resolver
drift (including same-root alias and zero foreign SQL reads), held/detached
controls,
passive refresh, error handling and exact main IPC/preload source are
exercised. The pre-existing real encrypted **disposable loopback** Relay
fixture additionally reads the new preview while its already-enrolled
scripted worker is connected and after existing revocation, without a
new connection or dispatch. That is source/runtime loopback evidence,
not a physical host, actual Ollama/Claude inference or native graphical
application result.
