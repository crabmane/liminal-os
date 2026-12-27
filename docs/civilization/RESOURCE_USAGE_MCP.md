# Selected-original-world resource usage MCP

This is a separately granted, local stdio-only counts projection of the
existing Electron Harness returned-step ledger. Explicitly select the
organization in the existing installation catalogue and approve this
new invocation; an old receipt, census or operations grant cannot be
used to read resource usage.

```sh
node scripts/mcp-receipts.js --organization-resource-usage ABSOLUTE_BASE_PROFILE SELECTED_ORGANIZATION_ID
```

The owning MCP client starts this subprocess; do not give an untrusted
client access to an arbitrary installation path. The existing selected
organization original/default-world boundary applies, even if a child
world is active. The process exposes only `organization_resource_usage`
with empty arguments, after the versioned initialize and initialized
handshake. Client arguments cannot select a world, organization, model,
provider, file or query. No listener, remote discovery, worker/task
dispatch, model, environment access, approval or data export/write.
The scope is local explicit launch approval, not tenant authentication.

## Meaning of the snapshot

The result is `liminal-organization-resource-usage/1`, edition
`electron`, scope `selected-original-world`. `reported` and
`estimated` each contain an exact total of valid returned model steps,
input tokens and output tokens. The ledger's stored `estimated` flag
controls this split; it is not an independent provider-billing claim.
`scriptedSteps`, `unknownSteps`, `omittedModelSteps`, `inspectedSteps`
and `olderHistoryOmitted` describe the existing bounded Treasury
partition. Scripted steps contribute no reported/estimated token totals,
even if historical fixture counters exist. Unknown/malformed steps
contribute only to their count, never inferred tokens. The latest 10,000
step rows and at most 64 distinct recorded model groups are considered.
Older/group-omitted history remains explicitly incomplete, not silently
included. Duplicate JSON keys and any NUL-bearing top-level keys (including escaped NUL aliases of real ledger fields) are treated as unknown. All accepted
counts are exact safe nonnegative integer aggregates; overflow, schema
damage, unreadable storage or an expired grant yields unavailable, not
zero. Actual API cost is always null; no rates or charges inferred.
A valid empty ledger yields true zero counts.

Internally the existing shared model-usage grouping algorithm uses
the provider and model ledger fields solely for validation and group
caps. SQLite projects just five relevant fields (model/provider labels,
tokens in/out, and estimated flag); private event prose, IDs, employee
names, task data, department/worker info, workspace, credential values
and raw payloads are never returned or loaded as raw event objects by
this reader. No model or provider names leave the aggregate report.

Reads use an existing canonical SQLite database with read-only access,
query-only/trusted-schema-off, schema version/ordinary events table and
column checks, bounded busy timeout, and one consistent transaction.
The current source limits the existing database/sidecar file sizes to
512 MiB each and all event rows to one million before the targeted
table integrity check; then the Treasury payload/history/group caps
apply. Oversize or incompatible stores are refused. No application
records or schema are written, no database or Harness/Runner opened
for execution. SQLite read-side WAL/shared-memory bookkeeping can
create or update sidecars (not a guarantee of byte-for-byte filesystem
immutability for those sidecars). The selected catalogue and stored
application database bytes remain unchanged in the closed-fixture tests.

The existing scope reader verifies canonical profile, original-world
harness, DB and catalogue identity before and after each read. Changed
selection (even reselected), replaced database or read failure
permanently revokes this subprocess grant; explicitly reopen a reviewed
scope after repair. Hardlinked/redirected database/sidecars are refused.
A hostile same-user host is outside this local scope's trust boundary.

## Protocol and verification

The existing fixed MCP 2025-11-25 version is used with UTF-8 newline
framing, JSON-RPC initialization/notification, tools/list and tools/call.
Resource mode has strict bounded UTF-8 bytes (32 KiB/frame), duplicate
JSON field rejection, bounded nesting, and an empty tool input schema.
If stdout reaches stream backpressure, the mode stops processing requests
immediately (including already-buffered subsequent input), discards its
input state, closes the session with a failure code, and exits within one
second if the output pipe remains blocked. At most one bounded response
can cross the stream high-water mark; stalled clients must reopen an
explicitly approved scope rather than expect a replay.
It does not support additional tool metadata, pagination or alternate
protocol transports. See the official
[MCP transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports),
[lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)
and [tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)
documentation (checked 2026-12-25).

Tests: `node --test test/organization-resource-usage-mcp.test.js`.
Actual stdio child uses two disposable organizations, original and
child worlds, real persisted Runner steps from synthetic provider and
scripted fixtures (not live AI), malformed ledger rows, reselect and
replacement, grant separation, malformed protocol, group/history caps
and overflow, and database byte comparisons. No live inference or paid
service was accessed.

## Bundled native connection client (source vertical slice)

The separate trusted native-only `prepareResourceUsageClient` in
`src/core/mcp-resource-client.js` captures the current selected organization,
installation base, active world, native owner and window/session instance
from a trusted callback. Its review explicitly identifies the
**selected-original-world** ledger, not the active child world's ledger.
A native caller must obtain separate explicit approval for its generated
fingerprint, then execute that exact one-use receipt within 30 seconds.
Preparing the review only checks current catalogue/DB identity (not usage
content). Prior MCP grants and generic approval are insufficient.
It does not independently present a native consent dialog; future desktop
wiring must do that and supply an AbortSignal on Cancel/Stop/owner or world
switch. A transient native scope change not reported by the trusted scope
callback or cancellation is not DOM/navigation attestation.

The fixed bundled script is launched via the same `process.execPath` and
minimal per-platform environment/Run-As-Node structure as the existing
receipt client. No shell, arbitrary MCP server, network transport,
environment variables other than required platform boot values, model
execution or retries. The actual read request is sent only after an exact
bundled initialize response, initialized notification, and exact sole
resource-usage tool schema. It accepts only canonical UTF-8 JSON newline
frames emitted by this version of the bundled server, including the inner
counts projection; duplicate or rounded/noncanonical counts, extra
fields/tools/frames, mismatched IDs, output beyond 32 KiB or 4,096 chunks,
malformed UTF-8 and invalid aggregate partitions fail. Counts are not
presented until the child closes cleanly, with no trailing output, within
a native monotonic 3.5-second deadline beginning before run approval validation. The review’s 30-second expiry also remains binding throughout the exchange. Both clocks and cancellation are checked after every trusted scope, permission and identity callback (which may synchronously block or abort). Native authority is sampled after the permission callback and re-sampled after identity validation, so a reentrant permission callback replacing the current owner or instance cannot reuse an earlier scope sample. This is a finite two-sample check, not atomic attestation of arbitrary hostile callbacks. Scope/catalogue/DB identity and
cancellation are checked before spawn, throughout the exchange and after
close. Cancellation or failure destroys stdin and terminates the child,
escalating to SIGKILL after 250 ms if needed. The promise waits for actual
process close even if OS termination delays it beyond the read deadline;
it never returns a result after the deadline. No automatic retry or fake
zero report. This does not provide tenant or hostile-host isolation.

`node --test test/mcp-resource-client.test.js` exercises real subprocess
stdio against the bundled server and separately injected disposable test
children; two synthetic persisted organizations demonstrate exact
original-world scope and unchanged application DB bytes. It covers
missing/one-use approval, reselect, owner/instance changes, malformed
protocol/counts (including rounding, private extra fields and trailing
bytes), unread/silent timeout, cancellation, and waits for actual close.
No native GUI, live user data or external services were accessed.

## Station Server Room connection test

Open **Station desktop → Server Room** (also available from its physical
building). The scoped local resource MCP section is not tested on entry
and does not connect automatically. Choose **Review scoped local resource
MCP connection**, read the cancel-default native dialog identifying the
selected organization, original/default world (not the current child),
fixed bundled script and empty-argument tool, then choose **Test approved
scoped local resource MCP connection** in the still-mounted panel. The
short receipt expires no later than 30 seconds after review preparation.
Native approval alone does not start a child. A distinct, explicit action
runs the one approved count read, verifies its clean actual child closure,
then displays its timestamp and reported/estimated/scripted/unknown/
omitted counts and unknown actual cost. The snapshot is not live
telemetry or saved history; starting a new review, leaving the room or
stopping dispatch clears it. A newly accepted world/pause summary synchronously removes the old Server Room snapshot and receipt before slower crew/research refreshes, including both native cleanup hooks; delayed old responses cannot repaint the new scope. The machine, volume and Docker measurements
remain separate.

Cancel, Stop All, world/organization change and native window/navigation/
renderer shutdown revoke the outstanding lease. The normal-quit barrier
also observes the actual resource subprocess reading lease and waits for
closure; if OS cleanup cannot be verified in the existing bounded
shutdown window, the existing cancel-default warning remains visible.
The child cannot produce a result after cancellation. An in-flight native
review or child retains its lease until it settles; a new explicit review
can discard a prior unused receipt after a detached renderer loses its
cancel signal. The mounted-panel condition is implemented by the trusted
renderer lifecycle, not native DOM attestation: an already approved
current-scope receipt captured manually can execute only that one exact
read before expiry, never a second or different tool. No persistent grant,
credentials, arbitrary server, background polling, external connections
or model execution.

Source rehearsal `node --test test/resource-mcp-server-room.test.mjs
test/docker-server-room.test.mjs`: actual Station DOM and actual bundled
stdio child reading two disposable organization ledgers, synthetic native
dialog, lost-cancel/late-approval, malicious result, explicit Stop All,
actual running-child detach and both neighboring cleanup hooks, held harness refresh on world/pause change with measured result, pending receipt and delayed genuine child response, actual
SIGTERM-ignoring test child with forced close and normal-quit barrier.
Native graphical dialog and real user data are not tested.
