# Next Frontier NF-086 · Approval attention inbox (Electron source slice)

Open **Station desktop → Work → Approval attention inbox**, or choose the
same panel in **Nexus** or **Atrium → Station tools**, without moving through
the map. The desktop launcher can pin the panel like other fixed application
IDs. Select **Read approval attention**. The view reads recorded local
owner-review queues together for the currently selected world:

- Tool approvals: rows with `approvals.status = 'pending'` in the existing
  Harness. These are recorded requests, not a revalidation of their eligibility.
- Workflow review queue: waiting step records whose run is still running or
  waiting, using the same predicates as the existing Automation Plant.

Each source displays the number of recorded items and, when nonempty, the
oldest and newest stored timestamps in UTC. If both sources are available,
the combined count is a sum of queue items, not unique tasks or people.
The displayed snapshot time is the native process wall clock, not trusted
external time. Timestamps are persisted record times, not measured elapsed
durations; a changed local clock can affect their ordering.

Read again to replace this snapshot. It is deliberately **not live**:
normal application refreshes leave the snapshot as labelled and don't
poll the approval queries. Select **Review exact tool requests in Command
Mode** or **Review exact workflow requests in Automation Plant** to inspect
the current, full, native review context and decide there. Opening or
refreshing the inbox cannot approve, deny, start or retry anything. Closing
the inbox, switching worlds or changing Stop All state removes its old
snapshot; detached controls and held stale responses cannot navigate or
render. The existing Stop All control and source review semantics are unchanged.

## Scope and bounds

One native action accepts only the current world ID through the existing
main-frame/world-scoped Electron bridge. It uses the already-open Harness
for the active profile root. The caller's world ID and original profile root are
revalidated before handle lookup and the exact native workspace scope and
Harness identity are rechecked after reading; any resolver drift refuses
before a foreign SQL read or before exposing a stale snapshot.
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
  same-process or filesystem attacker. This action cannot open a Harness on
demand, select a different organization, create a database, request files, invoke a model,
transmit records, or acquire additional privileges. The ordinary Station's
existing independent Harness lifecycle is not changed. Read-only, in one
SQLite read transaction; no new table or migration.

Queries return at most 1,001 timestamp-only rows per queue. More than 1,000
items, or invalid SQLite timestamp types/ranges, produce explicit unavailable
rather than a truncated total. Another available source is still displayed;
the combined total is unavailable if either source is unavailable. A closed
or wrong-root Harness, malformed response or database error cannot appear
as an empty queue. No raw titles, prompts, summaries, arguments, workflow
definitions, IDs, paths or secrets are returned by the new native
projection. It counts recorded statuses rather than authenticating receipts
or matching exact call digests; the established source desks still enforce
the actual approval rules. An existing owner-only workflow review stays visible even with no agents; the draft editor still requires a project and an agent. The no-roster gate displays the exact recorded prompt and normal approve/deny actions, with no unsupported run editor or creation button. This is an owner-local application view, not
isolation from a hostile same-user process or a compromised database.

The 1,001-row bound limits returned records, JS memory and displayed data,
not a platform-independent maximum SQLite query time. Performance on large
or corrupt real profiles, a native graphical screen reader, synchronized
notifications, unread/dismissal and notification history persistence,
other organizations or editions, and broader cross-application inbox
semantics remain unverified or unimplemented. No new notification store
exists. Pending records persist through the existing Harness, not through
a copied inbox history. This satisfies only a narrow NF-086-1 operation,
not the entire notification center or NF-089 universal task inbox.

## Validation

```sh
node --test test/approval-attention.test.mjs test/desktop-launcher.test.mjs test/station-finder.test.mjs
```

Disposable actual SQLite Harness: scripted tool waiting on a write approval
(no AI or write performed), actual workflow gate waiting; preserved on
close/reopen while stopped, cleared after explicit denial in original
engine, read-only total_changes check, exact world/root/arity, two-open-world injected resolver drift before any
foreign SQL, same-root alias, changed post-read world/root and same-ID
handle replacement refusal, and source
native main-frame/preload guard. Bound/invalid integer-affinity data
returns unavailable. Mounted actual Station through Linkedom: explicit
read only, real persisted rows, source review navigation, error/refusal,
passive refresh, stale held response and detached control invalidation. An actual owner-only no-agent workflow stays waiting through the inbox/source navigation with no writes, and is denied only on an explicit current gate click.
No native packaged GUI, cross-platform installer, device or live provider
claim follows from these source tests.
