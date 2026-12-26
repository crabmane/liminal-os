# Retained station comparison

Next Frontier NF-020 (workflow versioning), an additional narrow read-only
source operation. It does not add another accepted criterion to the
existing NF-020-1 and does **not** implement webhook ingress (NF-014).

Open Command Mode → Automation Plant → Open an existing workflow → Details
of an actual retained run → Compare retained run stations. The same Plant
is reachable through existing Station/world district routes; no traversal
or new unlock is required. The report identifies added, removed and
changed station IDs and compares the order of common stations. It
compares the exact station definitions stored when the run began with
the current saved station definitions, not a draft or invented history.
It intentionally labels a change to any normalized station field as a
definition change, not necessarily a behavior change. The result
identifies station IDs only; it doesn't duplicate the prompt, goal,
provider arguments, task outputs or run inputs already visible elsewhere.

A run's immutable snapshot does not contain all historical schedule and
arming metadata. The report therefore does not compare schedules,
enablement, names, descriptions, current permissions, provider results
or approval receipts, and does not assert that equal station definitions
grant execution authority. The project must match both versions and exist in the same read transaction.
Missing runs, changed selected versions, malformed/unsupported definitions,
noncanonical JSON, duplicate keys, non-text or over-limit records,
unavailable read scope and active SQLite transactions fail closed.
Each stored definition is limited to 1 MiB before transfer into JS,
at most 24 existing validated stations. No new persistent store or
schema/migration; both definitions are read from existing SQLite in one
read transaction. Current-world main frame and unique physical open
Harness, including directory/database identity, must match before and
after the query. Only passive plain or null-prototype own enumerable data fields are accepted by the request boundary; accessors, proxies and unexpected fields are rejected. No opening another Harness or automatic query on mount;
detached/pending results are refused. Existing local owner boundaries
are not a hostile same-user process sandbox.

The operation does not run, schedule, replay, cancel, approve or edit a
workflow; neither Stop All nor existing confirmation/arming is changed.
It works with the runner paused, entirely offline, without a model,
network listener, file picker or provider. Existing version snapshots
are the source of evidence even after restart. Where a historical
definition is not in the exact canonical writer shape it is unavailable,
not reconstructed.

Evidence: focused tests use actual disposable SQLite Harness workflow
creation, approval denial, editing, reopening, source inspection and
mounted Station DOM. The synthetic scripted agent is never invoked.
The test confirms an old run's immutable definition and failed status,
zero new DB changes/tasks, added/removed/changed station IDs, order
difference, same-version equality, malformed/stale/cross-project refusal,
orphaned project references, proxy/accessor zero trap and zero SQL checks, physical duplicate-root refusal before SQL, changed world before/after
read and current-world main-frame enforcement. Mounted controls test
explicit read, refusal of foreign and malformed response shapes before array projection, stale saved revision, detached late result, resume/Stop All and accepted world-change invalidation.
No actual native graphical platform, screen reader, measured resource
benchmark, cross-edition Godot parity, production release or connector
validation is claimed. Arbitrary webhook integration remains blocked
on a real bounded authenticated ingress design and separate live
authorization; pasted JSON as manual run input is not a webhook.
