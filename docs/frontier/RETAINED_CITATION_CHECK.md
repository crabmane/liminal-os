# NF-033 · Retained citation check (Electron source slice)

Open the physical Archive district → **Memory Archive** (also available
through the existing Command Mode Memory Archive entry). View a saved
**project** memory and either its current citation or an earlier stored
revision. Copy the existing read-only citation reference; paste it into
**Paste citation reference for version …** on that selected revision card,
then click **Check pasted citation**. There is no clipboard access without
the owner's paste, automatic check, file picker, or separate approval flow.
The text must be the exact displayed format, including the selected record ID
and version:

```text
liminal-memory-citation/1 · <memory UUID> · version <positive integer> · SHA-256 <64 lower-case hex digits>
```

The result is one of:

- **Reference matches the current stored revision:** the selected retained
  revision is still its memory's current version, and the recomputed digest
  equals the pasted citation digest.
- **Reference matches a retained historical revision:** the exact prior saved
  version still exists and its stored digest matches. This is not a claim that
  the current version is identical.
- **Reference does not match the selected retained revision:** the version can
  be read safely but its recomputed stored digest differs.
- **Unavailable:** the selection/scope/revision cannot be established safely,
  including missing/deleted/foreign data, oversized/invalid UTF-8 values,
  malformed reference, or stored text requiring known-secret redaction.

This uses the original SHA-256 fingerprint algorithm for the exact array
`[memory UUID, revision number, stored title, stored body]` encoded as JSON
and UTF-8. Receipt checking and existing citation rendering share one hash
helper. A matching hash identifies the stored text revision, **not** factual
truth, authorship, a verified external source, a digital signature, or proof
that the database is untampered. A restored or imported matching revision may
have different origin. Neither the underlying source nor ordinary task report
is independently re-fetched or executed by this action.

For an owner-reviewed workspace document whose reference matches, the action
also compares the original (version 1) saved normalized body with the retained
workspace-body SHA-256 metadata, uses the existing reviewed workspace record
format, and distinguishes original body match, edited historical/new revision,
body fingerprint mismatch, malformed/unavailable metadata, and no established
workspace proof. The recorded original file digest is historical metadata;
**current source bytes/path are never read**, and a missing or changed source
file does not invalidate a matching retained stored revision. Ordinary user,
agent, task, imported and document memories receive no claim of a revalidated
workspace source from this comparison. The existing Archive source/history
view continues to label their available attribution separately.

## Scope and boundedness

The owner action requires one already-open local Harness and an exact
current project/memory UUID/version. The native process issues a one-use,
process-local selection ticket valid for 60 seconds of monotonic time, bound
to that exact open world/Harness, project, memory record and version. A new
selection replaces the prior ticket. A matching ticket is consumed before
the read regardless of the result; replay, retargeting, expired/backwards
clock, closed/reopened world, and A→B→A transitions are refused. Existing
native world-transition/cleanup hooks revoke it; it is never stored on disk.
The user performs one explicit comparison click.

The pasted reference is capped at 256 UTF-8 bytes, with exact shape and
no accessor/extra keys. One current or historical row is selected in a
SQLite read transaction, using an exact current project join before reading
any revision bytes. Title ≤480 UTF-8 bytes /120 JS code units, body ≤32,000
bytes /8,000 code units, and workspace source reference ≤400 bytes; source
metadata and revision versions are bounded before crossing into JavaScript.
Original SQLite TEXT bytes are decoded fatally rather than laundering
malformed UTF-8 into replacement characters. The response only contains
fixed status/provenance enumerations and world/opaque scope metadata. No
memory/project IDs, pasted digest, title, body, source path, original source
hash, task output, credentials or other record text are returned by this
new comparison action. It never runs agent recall, a provider, network
fetch, current file read, or any database mutation. The ordinary owner-local
Archive viewer continues to display the selected stored record as before.
No additional authority is granted to an agent, plugin or external service.

The renderer binds callbacks to the currently mounted world, Archive render
generation, exact current record and selected revision card, input value,
and request turn. A stale scope read does not dispatch the verification;
detached/replaced revision cards and late foreign-world replies cannot
render a result. One extra ticket may remain until expiry/replacement if
an old renderer discards the scope response, but has no autonomous effect
and can only read its exact previously selected record.

## Verification and remaining scope

Focused source tests on Linux Node 24.24.0:

```
node --test --test-concurrency=2 test/memory-citation-check.test.mjs \
 test/library-citations.test.mjs test/memory-ui.test.mjs \
 test/workspace-memory.test.mjs test/workspace-memory-station.test.mjs \
 test/dream-notes.test.mjs test/knowledge-graph.test.mjs \
 test/harness-memory.test.js test/time-bureau-project-history.test.mjs \
 test/core-project-replay.test.mjs test/curtain-archivist-ui.test.mjs \
 test/frontier-feature-manifest.test.js
```

43/43 pass. Focused runner elapsed 9.36 s; the three new tests' recorded
elapsed times were approximately 33 ms, 24 ms and 493 ms (disposable source
fixtures, not production resource benchmarking). Offline CORE rehearsal
exited zero. Tests exercise actual retained SQLite rows and reopen/deletion,
foreign projects/world/profile roots, malformed original bytes and oversized
TEXT/BLOB values, known-secret redaction, strict request shape and canonical
reference spelling, one-use retarget/replay/expiry/A→B→A refusal, real reviewed
workspace capture followed by source file replacement/removal, retained body
mismatch and malformed provenance, actual Memory Archive UI and stale input,
replaced historical card, old callback/world races, forged response shape,
and registered Electron main/preload source handler in a VM. No live model,
credentials or external access is used.

Only NF-033's narrow bounded useful source operation is supported by this
evidence. Full research-result source chains, permanent fetched web archive
provenance, external source verification, broader multi-record citation
comparison, native graphical/accessibility testing, migration/recovery across
all supported editions and production-scale resource measurements remain
unverified/unimplemented. No native platform build or Godot parity is
claimed.
