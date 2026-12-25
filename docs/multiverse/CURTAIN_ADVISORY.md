# Curtain advisory council — bounded local provider foundation

This is a **source-only owner advisory controller**, not a native dialog,
live AI demonstration, task run, automatic synthesis, or new runtime.
The existing Dream Council workflow draft and existing Harness tasks,
tools, budgets, memory, agents, Electron/Godot editions and Broadcast
viewers are unchanged. No model was actually invoked against an installed
Ollama daemon, cloud account or external service. No credentials,
publication, provider spending, files or persisted advisory records
are created.

## Official provider contract and narrow route

Primary documentation reviewed:
[Ollama native Chat API](https://docs.ollama.com/api/chat),
[Ollama official Modelfile parameter reference](https://github.com/ollama/ollama/blob/main/docs/modelfile.mdx),
[Ollama official OpenAPI](https://github.com/ollama/ollama/blob/main/docs/openapi.yaml),
and [thinking controls](https://docs.ollama.com/capabilities/thinking).
Native nonstreamed chat supports runtime options, including
`num_predict` for requested maximum generated tokens; the API returns
final message content and optional input/output token counts. Thinking
can be requested off, although model capabilities vary.

`providers.advisoryChat(config, request)` is an optional privileged
path through the existing `src/harness/providers.js` adapters and bounded
JSON POST transport. It permits only exact canonical stored Ollama
configurations for literal `http://127.0.0.1:11434/api/chat` and existing
local-model tag validation (no cloud/remote tags), or explicitly labelled
scripted fixtures with text-only turns. Other providers, worker,
Claude Code, remote routes, aliases, custom port/path, keys, and
tool-bearing scripted configs are refused. The fixed loopback destination
is **not proof of local model processing, privacy, availability, cost,
or a daemon's internal routing**. The owner must authorize sending the
specific agenda/profession to their configured endpoint and ensure it
is their intended local installation; this code never installs,
downloads, discovers, or starts a model.

Each advisory request has precisely a system instruction and one
owner agenda/profession JSON user message, no history/other answers,
no tools field, no tool result, no stream, no fallback, and no
credentials. It requests `num_ctx:4096`, `num_predict:256` maximum,
`think:false` and `keep_alive:0` through the normal native adapter.
The ordinary `providers.chat` API retains its existing behavior. The advisory branch additionally checks two actual monotonic observations (performance.now and independent Node hrtime.bigint) and abort state before and after every Fetch/read/decoding/parsing/projection boundary; an immediately resolved read loop cannot starve the timer and accept a late response, including if performance.now alone freezes. Invalid/rolled-back readings fail closed. Byte fragments are bounded before copying, and malformed/empty chunks fail closed.
The advisory response is bounded at 64 KiB raw and 1 KiB final UTF-8
answer text, with a maximum of 1024 nonempty genuine byte fragments, strict encoding, duplicate/overwritten JSON key,
nesting, done/model/role, nonempty text and usage count validation.
Tool/function calls, explicit malformed usage, overlimit reply, known
secret patterns, embedded identifiable reasoning markers and exact
reflection of a separate reasoning trace into final content are refused.
Separate thinking/analysis/provider diagnostic fields never leave the
adapter. Text is untrusted advisory output, not executable instructions;
no universal semantic detection of concealed reasoning or secrets in an
arbitrary model's final answer is claimed. A future UI must display it as
literal text and never interpret it as an action. Reported `finish` is
labelled stop/length/unknown, or scripted; length is a truncated answer.

Usage is per individual response: reported bounded input/output counts
when both are available; approximate UTF-8 bytes/4 estimates of **visible
prompt and final text only** when neither is reported; unknown when
only one is reported. Malformed or over-limit reported counts fail closed.
Scripted fixtures are labelled scripted, not AI, with no inference
tokens. There is no cost, savings, endpoint availability, or proof of
local computation claim.

## Owner preview and one-use execution

`createCouncilAdvisory({scope, now?, elapsedNow?})` is for trusted
privileged code only. Scope must refer to the exact current organization,
world, owner identity, world instance, already-open actual Harness
instance, and an authoritative `allowRun:true` observation. This
boolean is not a substitute for native permission: a future desktop
integration must bind it to real user/session/world authority and Stop
All/pause/shutdown. It must call lifecycle clear immediately on
scope/window loss, reset, Stop All or quit. No renderer, chat, model,
plugin or external payload may create this controller or provide scope.

Preview accepts one existing project, 2–4 distinct current active
employee IDs and their existing provider config revisions
(`providerDigest` as used by the existing Model Lab), and a bounded
plain one-line owner agenda (1200 UTF-8 bytes, no known key pattern or
unsafe controls). It reads only the selected project/agent records,
validates using the existing Harness project/active-agent methods and
provider validator, checks SQL byte bounds before parsing stored
provider/avatar JSON, and binds exact project identity/name/folder/creation
and employee identity/name/profession/department/lead/employment version,
state, updated time, raw/canonical provider revisions. No project
file, task history, secret, tool permission, memory or other model
context is read for sending. Preview returns only selected labels,
config digests, agenda, bounded request limits with no cost estimate and one opaque
ticket; no script content, raw endpoint setting or workspace path.

One explicit owner-approved Run consumes the exact preview ticket (even
if denied or stale), with a 2-minute wall/monotonic preview expiry.
Both clocks must be valid and nondecreasing. Sequential calls use
the existing adapter, one per selected employee (no synthesis, follow-up,
automatic dispatch, delegation, task or tool). Before and after *each*
call, and before final response, re-read all selected records and
scope/revision/permission. Any mismatch, failure, cancellation, rollback,
or timeout withholds every answer and stops further calls; a prior
already-sent request may have executed and no retry is automatic.
Actual answers are independent suggestions, not verified project facts
or changes to employee activity. No agent state/events/results are
written. The response includes attempted advisory call count and fixed
typed individual answers only on complete verification.

One advisory run is process-wide at a time; per-call hard deadline is
30 seconds on either wall or monotonic clock, independently anchored before each dispatch and rechecked before accepting its response and after revalidating scope/projection. Total wall/monotonic run deadline is 120 seconds and at most
4 calls/4 KiB accepted text. Actual Fetch abort is requested on stop;
even a transport that ignores abort cannot publish late text or allow a
second council start until its Promise actually settles. Cancel/clear
discards pending preview and aborts in-flight work, never claims remote
computation stopped. A stopped/unresolved transport may require
operator intervention or process restart. No hidden automatic retries.

## Evidence

`node --test test/curtain-advisory.test.js` uses real disposable Harness
SQLite records, existing scripted adapter and synthetic Fetch responses
through the actual Ollama adapter. It verifies fixed route/options and
no tools, default adapter behavior, strict malformed/hostile output and
usage, verified no trace projection, requested timeout/abort, inert
preview and one-use consent, exact current scope/permission and
selected revisions, actual private project file/memory not sent, no
database/task/tool/event changes, independent sequential calls,
mid-run roster/scope/clock changes, cancel and ignored-abort lease,
malformed stored byte bounds and active employee/local-only selection. Independent regression probes reproduced four failures before correction: empty-chunk microtask flood, >1024 nonempty fragments below byte cap, a valid single read beyond a 1 ms deadline while timers were starved, and a first reply arriving after 31 seconds yet dispatching the second call. All are now refused; wall-only, elapsed-only and combined 31-second jumps stop after one attempted request. A separate real elapsed 1 ms bounded valid-fragment chain with frozen performance.now also reproduced acceptance before the independent hrtime correction, and now aborts. The regression suite uses a 100 ms deadline with >128 ms of valid fragment work to leave startup margin under concurrent suite load and verify actual reads; invalid or rolled-back hrtime refuses dispatch.
Synthetic wire fixtures are not live/inference evidence. Native owner
approval, user-visible panel, explicit lifecycle wiring, installed model
interoperability and packaged execution remain separate work.
