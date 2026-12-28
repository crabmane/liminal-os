# Model Research Laboratory — retained timing evidence (NF-024 narrow slice)

Open Executive Headquarters (from the Nexus or conventional desktop),
then **Open Model Research Laboratory**. Choose exactly one listed,
unchanged non-scripted, non-worker model configuration with a safe model
label and choose **Read retained model timing**. This is a separate
read-only, explicit historical query; opening the laboratory does not
automatically run it. No model, tool, worker, credentials, remote service,
network request, task or inference is started. The response contains
only bound selected-world and selection identifiers, counts, aggregate
duration statistics and fixed protocol fields; no new provider/model
labels, names, endpoints, task IDs, prompts, answers, individual durations,
timestamps or raw event contents are returned. The selected label was
already shown in the existing laboratory roster.

The query uses the already-open current-world Harness SQLite store and
retained `step.model` events, not a second runtime or database. Inside a
read transaction it revalidates the active selected employee's exact
model configuration digest. Read at most the latest 1,000 qualifying
event rows inside the latest 10,000 event IDs, with at most 8,192 bytes
of event data per row. The older-history flag is conservative: it also
appears when the event-ID window excludes earlier non-model records.
Strict typed canonical UTF-8 JSON, supported provider/model fields and
whole nonnegative elapsed values up to 24 hours are required. Returned
scripted and worker steps are excluded from measurements and counted
separately. Unrecognized, malformed, unsafe-label or out-of-range records
are unknown; valid retained provider/model labels that do not match
exactly are counted as other. These disjoint counts sum to inspected
rows. A matching group is the exact recorded provider and returned model
label, not an employee-specific report, endpoint identity or hardware
verification. No matching valid timings means unavailable, not zero.

Minimum, median (p50), nearest-rank p95 and maximum are actual recorded
integer milliseconds, with percentiles rounded to an observed sample
using ceil(n*p/100), not interpolation. A returned step's `ms` is the
harness's recorded elapsed measurement from the prior dispatch path
(using its elapsed clock), not provider-only compute time. Different
inputs, prompt/context size, cache state, network/transport, endpoints,
models sharing labels and host workloads may be mixed. This is not a
controlled model benchmark, quality score, success rate, comparative
speed ranking, tokens/sec estimate, invoice, routing choice or
authorization. Missing/failed/unreturned attempts and history outside
the window are not measured. Retained records are local data, not
tamper-proof external verification.

The request uses only exact agent ID and configuration digest, with
canonical own-data fields and scope checked before/after the read.
World switch, stale active configuration, ambiguous physical database
identity, and changed operation epoch refuse. The mounted read
invalidates and clears on selection or input changes, reload, route,
world, Stop/Resume and existing Finder/cover cleanup; stale results
cannot reappear and after a revoked mount reopening is required.

Validation: `node --test test/model-timing.test.js test/model-timing-ui.test.mjs`
uses actual SQLite persistence/reopen, measured retained Runner elapsed
records with injected synthetic provider answers, explicit synthetic
typed distribution fixtures, invalid UTF-8/duplicate/oversize records,
both history limits, exact unknown and unavailable semantics, revoked
scope/current-config checks, and mounted Executive HQ with held,
malformed and cross-world replies. No actual local or remote model
inference, native GUI, visual accessibility, controlled benchmark,
cross-edition parity or device performance measurement was performed.
NF-024 completion and progress credit remain subject to independent
review and integration verification.
