# Shared operational counts: explicit local stdio projection

This is an additive read-only Electron profile projection for Living Digital
Civilization phase 1/2. It reuses the local MCP stdio server and existing
organization scope checks, not a new database, service, background worker,
permission grant or integration account.

## Owner selects a scope

For a trusted local client only, explicitly authorize this separate mode:

```sh
node scripts/mcp-receipts.js --organization-operations ABSOLUTE_BASE_PROFILE SELECTED_ORGANIZATION_ID
```

Use the existing installation's base profile (absolute), and its saved
next-launch organization ID (or `legacy` for the original legacy profile).
This is the selected organization's **original/default world** only: the
currently explored child world in any graphical edition is not substituted.
The client cannot pass paths, identities, world IDs, project selection or
arbitrary SQL. The old explicit `--organization-census` grant remains
limited to its original workforce counts tool. Receipt mode is also
unchanged. The new invocation never exposes census or receipt tools.

The existing MCP initialization and `notifications/initialized` handshake
must complete. `tools/list` advertises exactly `organization_operations`;
`tools/call` accepts only that name and an empty arguments object. For example:

```json
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"organization_operations","arguments":{}}}
```

Do not send the profile path or returned operational counts to a hosted
model or another person unless separately authorized. This implementation
does not provide a network listener, shipping client, cross-device tool
transport, remote API or automatic disclosure.

## Versioned data-only contract

The result text contains a JSON object with format
`liminal-organization-operations/1`, edition `electron` and scope
`selected-original-world`. Counts are actual stored state, never progress
guesses or visual simulation. A **synthetic scripted fixture** with real
stored actions produced the following exact counts:

```json
{
  "format":"liminal-organization-operations/1",
  "edition":"electron",
  "scope":"selected-original-world",
  "projects":{"total":3,"withUnfinishedTasks":1,"withPendingToolApprovals":1},
  "tasks":{"total":6,"queued":2,"running":0,"approval":1,"waiting":0,"done":2,"failed":0,"cancelled":1},
  "toolApprovals":{"total":5,"pending":1,"approved":1,"denied":1,"used":1,"void":1},
  "workflowApprovals":{"waitingSteps":1}
}
```

- Projects include all existing Harness project rows, including empty
  projects; unfinished/pending counts deduplicate projects. Tasks include
  both root and delegated task rows. Unfinished means queued, running,
  approval or waiting. This is not a count of graphical employees.
- Tool approvals include historical decisions in the stored approval
  table. Only **pending** means a decision is requested; approved/used
  differ, and the report cannot approve or use either.
- Workflow waiting-step count uses the existing Automation waiting-gate
  predicate in active runs (including check approvals), separately from
  tool approvals. It does not infer completion or dispatch a run.
- No project, task, agent, approval, call, workflow or organization IDs,
  names, titles, paths, raw notes, result bodies, token/credential data or
  unpublished business content is returned. No live model capability,
  execution telemetry, financial amounts or provider health is claimed.

The reader opens one existing canonical database via read-only SQLite and
query-only/trusted-schema-off state, with a bounded busy timeout, one
consistent read transaction, current Harness schema version, ordinary
operational tables, per-table count cap (1,000,000), targeted integrity
checks, fixed status partitions and relevant relationship checks.
Unknown states or malformed references are refused, never coerced into
plausible zero values. Workflows are counted by actual waiting step rows;
private graph definition, task or approval prose is not deserialized.
No application records are written, no migrations run and no Harness
or Runner is initialized. SQLite's normal read-side WAL/shared-memory
locking or bookkeeping may create or update `harness.db-wal` and
`harness.db-shm` sidecars; this is not a byte-for-byte filesystem
immutability guarantee for SQLite sidecars.

## Scope lifecycle and limits

The existing organization validator preflights the saved selected
organization catalogue, known profile/world paths, canonical original
world/harness/database identity and known link boundaries before and
after each read. A changed/reselected catalogue, replaced DB or missing
scope is refused. The operations grant also expires permanently when
a read fails or is invalid; repair the data and explicitly reopen the
approved scope rather than using the old child/session. A same-user
adversary changing files during reads is not an OS tenant boundary;
the scope does not guarantee protection against in-place forged but
structurally valid records or exfiltration by the client's own behavior.

## Source acceptance

Five actual stdio subprocess tests cover two disposable organizations,
legacy and child-world selection, the full persisted tool approval
status set and actual workflow gate, queued work untouched, restart,
wrong arguments/tool/organization, old-grant isolation, exact readback,
unknown statuses, orphan references, malformed/linked storage, current
schema enforcement and fake-table/view refusal, reselection and
replacement revocation, and no private strings/IDs in output. The
fixture uses real scripted (not AI) Runner approval/write actions to
populate test data, then closes the runtime before inspection.
Existing census, civilization report and receipt MCP protocol/client
tests remained passing. See the implementation and
`test/organization-operations-mcp.test.js`.

This is source-verified local interoperability only. A live external MCP
client, shared Godot runtime, network transport, multi-user security,
native packaged UI or public release is not established by this slice.

Exact runtime source `4136b4e` independent fresh-archive focused validation
19/19; root focused operations/census/report/receipt regression 17/17.
Full source suite 662 total / 642 pass / one intended skip / 19 unchanged
host Discord AF_UNIX EPERM listen failures. Offline rehearsal exit 0.
No remote publication or hosted/native checks are claimed.
