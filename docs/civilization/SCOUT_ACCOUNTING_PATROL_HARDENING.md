# Feature Scout cores: exact accounting and atomic anomaly observations

The existing standalone core modules `budget-envelope.js`, `context-bom.js`
and `anomaly-patrol.js` now reject unrepresentable totals and malformed
inputs rather than fabricating successful accounting or a clean patrol.
These are core/source contracts. No workflow, provider, payment, system
monitor, spatial renderer, permission or production runtime is connected
by this change.

## Budget envelopes

- Version 1 receipts still use numeric integer cents and a JSON-compatible
  representation. Every actual aggregate is checked **before** appending a
  line; `Number.MAX_SAFE_INTEGER` is accepted, a larger total fails explicitly
  with RangeError. This is a representability error, not a budget-limit
  refusal: representable actual charges past the budget still append as
  observed facts. The caller must not interpret a rejected unrepresentable
  charge as "free", successfully recorded, or authorize further work from it.
- Restore checks each validated copied line and recomputes the checked total
  before constructing an envelope, including when the optional stored total
  is absent; sparse records and a conflicting stored total fail.
- A denial may have an unrepresentable negative projected balance. The
  reported `projectedRemainingCents` is then explicitly null, while the
  actual safe remaining balance, reason, warning and denial remain intact.
  No rounded amount is reported. Authorization remains a non-mutating check,
  not a reservation or a live provider control.
- An invalid or reentrant injected clock cannot append a partial line or
  advance the sequence. These contracts do not implement an unlimited
  arbitrary-precision financial ledger or a durable transaction system.

## Context bill of materials

The aggregate token count is checked before storing a block or reserving
its label. Every reported integer subtotal is a nonnegative subset of that
checked total; no overflow or lost unit can be reported as exact. The
composition fractions and text chars/4 estimates retain their documented
semantics. Baseline diff recomputes from each validated numeric block count
even if the optional aggregate is absent, and refuses a supplied conflicting
or unrepresentable aggregate. The rejected input leaves the current builder
unchanged. Context options, block and baseline envelopes accept only passive
own data; accessors, proxies and sparse/extended baseline arrays are refused
without running their callbacks. Removed block projections include only
modeled accounting fields and recomputed shares, not caller metadata or text.
The optional injected clock is trusted code, but may not mutate or reenter
the builder during report. This remains a local accounting helper, not an actual model
tokenizer, model prompt interceptor, or production context trace.

## Anomaly Patrol

Both observations are copied/validated as bounded plain data before
comparison. Values may be finite numbers, booleans, strings, null,
explicit undefined (present-undefined remains distinct from missing), dense
arrays of these values and data-only plain records. No cycles, custom
prototypes, Date/Map/Set/typed-array instances, functions, symbols, BigInts,
nonfinite numbers, accessors, proxies, hidden properties or sparse/extended
arrays are admitted. Native brand checks also reject recognized built-ins
whose prototypes were replaced to mimic plain objects. This is a data-only
contract, not a sandbox against arbitrary same-process JavaScript or hidden
custom private slots with deliberately erased prototypes. Valid state entries are compared structurally, not by
identity; shared references are copied by value and property names such as
`__proto__` remain inert own data. Each observation is limited to depth 16,
512 children per container, 4,096 visited nodes and 262,144 UTF-16 code units
across string values and property names. A combined round accepts up to
1,024 anomalies; its wrapper bounds are depth 18, 1,024 children per
container, 16,384 nodes and 1,048,576 UTF-16 units. These are processing
bounds rather than exact process-memory guarantees.

A round validates the complete copy, requires unique nonempty keys and
matching changed/missing/appeared semantics, and appends its entire
audit record before updating the streak, round count, correct count or
escape latch. Invalid or noncopyable inputs cannot advance a partially
audited round. Accepted input and returned audit history are isolated
copies; no malformed value is assumed healthy. The in-memory history
continues to retain all accepted rounds until reset, and is neither a
durable forensic log nor a real device health scan.

Focused tests exercise MAX_SAFE_INTEGER, MAX+1/MAX+2 invalid accumulations,
restore and baseline cross-check, no mutation after denied overflow,
valid boundary round-trip, clock failure/reentrancy, differing Dates, cyclic
and noncloneable snapshots, accessor/proxy refusal, sparse/oversized data,
prior-history atomicity and a real maximum-width observation-to-round flow.
The original valid fixtures remain included. This evidence is standalone
Node source tests only, not native GUI, device, cloud, release or operational
integration validation.
