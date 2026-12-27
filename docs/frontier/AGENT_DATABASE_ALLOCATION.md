# Power Grid — logical agent database allocation (NF-054)

Open the **Server Room** from Station desktop, Finder `>SRV`,
the Observatory/district route or the Atrium tools. The existing
**Measure profile storage** reads the filesystem containing the
active world profile. A separate **Measure agent database allocation**
button now reports the main SQLite database's logical allocation and
reusable page count, based on the currently open authoritative Harness.

One explicit click reads three native SQLite metadata counters:
`PRAGMA main.page_size`, `PRAGMA main.page_count` and
`PRAGMA main.freelist_count`. These are read-only queries with no
assignment, in one consistent SQLite read transaction. The report
shows:

- Logical main-database allocation = page size × page count.
- Reusable SQLite pages = the recorded freelist page count, with
  equivalent logical bytes = page size × freelist count.
- Page size and page count and the local measurement time.

These are **logical SQLite allocation bytes**, not physical or
filesystem disk usage, actual base file size, WAL/journal/shadow file
size, sparse/compressed provisioned bytes, total profile size,
fragmentation, or drive health. Freelist pages are reusable within
the database, not guaranteed filesystem bytes reclaimed by deleting
records. No free-space forecast, SMART state or integrity diagnosis
is inferred. The former containing-volume capacity/free/available
measurement remains available separately.

## Contract and safety

`liminal-agent-db-allocation/1` contains only the current world ID,
ISO timestamp, page size, page count, free page count, logical bytes
and reusable bytes. Page size is a power of two, 512–65,536 bytes;
page count is an integer from 1 through 4,294,967,294, free pages are
a nonnegative integer less than page count. BigInt multiplication
produces canonical decimal strings for exact bytes. The renderer
validates exact response keys, world, timestamp, counter bounds and
byte arithmetic before displaying a result. MiB is truncated to one
decimal; exact byte strings are also displayed.

The native action accepts only the expected active world ID and
requires an already-open Harness with the exact unique captured
physical directory/database identity before and after the SQLite
read. It never opens a new runtime, traverses storage, reads data
rows, opens arbitrary files, modifies a database, checkpoints or
runs VACUUM, invokes repair, performs a filesystem allocation,
launches a subprocess, network request or model/agent action.
Filesystem metadata is inspected only by the existing scoped
identity guard. Unsupported/unavailable/corrupt readings, invalid
timestamps, transaction already active, stale world/physical alias
or scope drift fail without counts or raw error text. A failed
read rolls back the read transaction. This is the existing local
owner scope, not a host isolation or multi-tenant guarantee.

The manual measurement remains available with dispatch stopped.
The result is a read-time snapshot, not continuously polled or
persisted. Same-route Finder reopening replaces the old Server Room
holder and existing native reviews are revoked by their existing
cleanup. Detached, inert or modal-owned controls and stale late
responses cannot repaint. Stop and Resume remove the new
measurement subtree immediately, including while acknowledgement
is held or fails; independently accepted world/pause changes remove
the old Server Room before later awaits. Reopen to measure again.
There is no automatic read on entering or a new task/background
operation. The separate existing volume measurement is unchanged.

## Verification

```sh
node --test --test-concurrency=1 test/database-allocation.test.mjs \
  test/profile-storage.test.js test/profile-storage-ui.test.mjs \
  test/cpu-utilization.test.js test/machine-telemetry.test.js
```

24/24 pass on exact source `98054339d4af09be719a6b38dd0ee1a0bf1d4520`,
tree `4dde870385b1002f8d8770ddfd1336ce9344fbd0`. Four new source
tests exercise the actual disposable Harness SQLite database with
real growth/freelist from a test-only fixture table, native PRAGMA
counter correspondence, exactly three metadata queries inside the
read transaction, no database row/event or DB/WAL content changes
from the read, reopened database counters, malformed/boundary
values and rollback, already-active transaction refusal, unopened/
alias/changed world scope and exact preload/main handler frame,
and actual mounted Server Room click/volume preservation/passive
redraw, forged response, modal and same-route Finder late reply,
held/failing/successful Stop and Resume, independently accepted
pause and world changes. The previous volume and local machine
measurement tests remain unchanged and pass. Independent74/74.
Exact full source: 1,520 total / 1,473 passed / 27 existing opt-in
skips / 20 failures. Nineteen are unchanged restricted-host Discord
AF_UNIX listen EPERM. One additional failure in unchanged
`test/local-embedding-review.test.js:111`: the 10ms total deadline
legitimately allows rejection before the second transport, while the
test expected exactly two calls (actual one). A disposable fixture
with an explicit early tags stall reproduced the exact assertion;
the unchanged isolated test passed afterward. This proves the
possible false-positive mechanism, not the exact earlier cause.
No embedding source/test was changed in this slice; full suite is
not clean beyond sandbox failures. CORE rehearsal exit 0.

Only NF-054-1, a useful bounded storage allocation measurement, is
credited. Device health and physical disk/allocated byte metrics,
broader continuous storage monitoring, resource measurement of the
new action, native GUI/platform/accessibility and Godot validation
remain open.
