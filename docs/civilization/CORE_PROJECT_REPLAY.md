# CORE project task-state replay / v1

The existing EventLog live stream and raw `harnessEvents` query serve the agent
runtime. Curtain Archive already has per-task retrospective and latest-state
receipt comparison. This separate, read-only user view offers bounded manual
pagination of the actual stored **task.state** receipts across one explicitly
selected project, without reading or sending the raw event payload to the
renderer. No new execution runtime, automatic playback, live subscription,
public API/listener, MCP capability or persistent data is created.

Open Curtain Archive → **Choose project replay**, select one listed project,
then **Start finite state replay**. Use **Next state receipt page** manually.
Only the currently opened Harness of the selected organization/world and its
existing opaque scope is accepted; a closed/restarted world requires a new
selection. The existing world/reset/Stop All lifecycle revokes outstanding
cursors. A foreign observed scope or new explicit replay also disarms an
existing cursor. Paused worlds may still explicitly review their stored
receipts.

Versioned `liminal-core-project-state-replay/1` page: selected world/scope and
project ID, fixed inclusive project state-event high-water ID (`through`),
last scanned ID (`after`), up to 25 scanned state rows, valid receipt projections
(`id,taskId,at,state`), invalid row omission count, opaque one-use next cursor
or null, and a truncation flag. No task title, reason, result, prompt, provider
credentials, tool args or raw event payload appears in this protocol.
SQLite original bounded BLOB bytes are decoded with fatal UTF-8 and compared
to canonical EventLog bytes; duplicate/malformed/BOM data is omitted, not
rewritten. A genuine encoded replacement character is not malformed UTF-8.

The cursor is held only in memory, exact scope and project membership digest
bound. It expires after five minutes on the native monotonic clock; it cannot
be replayed to choose an arbitrary offset or another project. The fixed
high-water excludes append-only newer receipts. Maximum 200 pages (5,000
scanned rows) with explicit truncation; projects above 500 current tasks or
invalid member IDs are refused, rather than silently truncated. Each page
runs a synchronous SQLite read transaction with bounded materialization. It
does not start a runner or write application records.

Membership is checked again on every page. A transferred/new/removed task
in the current project invalidates the replay. A task's history is linked by
its current project membership, not proof each event happened in that project.
No immutable snapshot of offline database tampering or undetected
transfer-out-and-back is claimed; normal EventLog history is append-only.
Sequence gaps are legitimate, not inferred missing work. A historic status
receipt is not evidence of current execution, correctness, completion,
readiness, or permission. A detached renderer cannot repaint or automatically
advance; reopening and starting replaces the prior cursor. A captured cursor
is not an authorization grant beyond the current authorized scope.

Validation: `node --test test/core-project-replay.test.mjs` uses actual local
disposable SQLite with fresh/reopened profile, exact IDs and canonical bytes,
foreign/current membership, one-use cursor, malformed UTF-8/BOM, bounds,
reentrant revocation and synthetic deadline/rollback; actual Station DOM
manual pagination and stale response/selection/world refusal. No native GUI,
live provider, remote connection or account access was exercised.
