# Curtain advisory council — bounded local provider foundation

This is a bounded owner advisory controller with a separate Electron
Station panel and native-consent source integration, not a live AI
demonstration, task run, synthesis, or new runtime. Existing Dream Council
workflow drafts, ordinary Harness tasks/tools/budgets/memory/agents,
Godot editions and Broadcast viewer behavior are preserved. No model was actually invoked against an installed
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
boolean is not a substitute for native permission: the Electron bridge
below binds it to current user/session/world authority, actual runner
ownership and Stop All/pause/shutdown, and clears on scope/window loss,
reset, Stop All or quit. Other future integrations must preserve those
checks. No renderer, chat, model,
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
Synthetic wire fixtures are not live/inference evidence. The Electron panel, native-consent source seam and lifecycle wiring are tested below; actual native graphical approval, installed model interoperability and packaged execution remain separate work.

## Electron advisory-only Station integration

The Electron edition now exposes a separate **Advisory-only Council**
in the Station tools, the physical mall/colony tool directory, Curtain
Archive and ordinary Dream Council. The older disabled workflow draft
remains a separate button with its original explicit workflow approval
and normal task/tool behavior; this advisory route never creates that
workflow, task, memory, file or agent-state event.

The new `harnessAdvisoryList` requires the exact already-open Harness
owned by the current running world. It does not open or start a
Harness and refuses while the world/runner is paused or another
process owns the runner. The bounded roster selects existing eligible
current employees using the same selected-row byte/shape checks and
canonical provider config revision as actual execution. Ordinary
tool-bearing scripted demos, remote, worker, Claude Code, Magnitude,
Anthropic, Gemini and other endpoints are not offered; a text-only
scripted fixture already in the roster is explicitly labelled not AI.
No provider script, raw endpoint, key setting or workspace path is
projected. The owner chooses a project, 2–4 distinct participants and a
one-line agenda, explicitly previews, checks the exact approval box and
selects Run. The preview is inert and any edit invalidates it.

The privileged `council-desktop.js` bridge uses an opaque per-view scope
ticket and exact one-use preview ticket, bound to actual organization,
world, owner window, world instance, open Harness and allowed running
state. It retains its own preview copy for native consent rather than
accepting an echoed renderer approval or raw provider configuration.
The separate `council-native-consent.js` prompt shows organization,
world, project, selected participants/professions/provider model labels,
agenda, fixed loopback destination, and bounded call limits. Cancel is
default. It explicitly warns that the configured local endpoint can
relay information elsewhere, and locality/cost are unverified.
This shares the native authorization dialog lane with Broadcast and
is refused during shutdown. After native approval the exact scope and current selected records are rechecked by the actual advisory controller, and only a short five-second, one-use dispatch receipt is returned. Native consent itself sends no provider request. The still-mounted exact Station panel must explicitly hand that receipt back through a separate scoped dispatch operation; it rechecks generation, wall/monotonic/hrtime lease and the original core preview before any provider call. A detached panel never sends that handoff even when cleanup IPC is lost. Unused receipts expire and are cleared. Only the owner agenda/profession are sent; no
credential picker or new provider setup is performed.

Run and Cancel are explicit. Cancel invalidates an exact outstanding
ticket and aborts local inference request handling; the UI clears and
withholds late text even if an already-sent model request keeps running.
A disposed/changed panel cannot adopt a late result or cancel a newer ticket. Cleanup attempts the exact known cancellation ticket, verifies the scoped acknowledgement, and retries at most once on rejected, malformed or timed-out delivery (300 ms per attempt). Idempotent terminal acknowledgement is limited to bounded exact tickets in the same scope and cannot clear a newer review. If cancellation cannot be verified, the Station warns the owner to use Stop All; late text remains withheld. Already dispatched requests may still have run. The shared native lifecycle cleanup (world switch/archive,
Stop All, window close, renderer loss/navigation/reload, quit) clears the
Hub advisory controller in addition to ordinary Broadcast cleanup;
the Hub's own Stop All, close and replacement action binding also clear
it. The already-reviewed process lease remains held until an ignored
abort transport actually settles; a new preview cannot dispatch work
while that lease is unresolved. No claim of remote daemon cancellation
or automatic recovery is made.

The UI renders only bounded literal individual responses, each with
fixed participant identity/provider label and reported/estimated-visible/
unknown/scripted usage. A truncated answer is labelled. There is no
automatic synthesis, model/private reasoning display, hidden dispatch,
or cost claim. There is no page navigation or executable markup from
the output; losing the world/section hides it.

Source verification: `test/curtain-advisory-ui.test.mjs` drives the
actual Station DOM via the Archive, real HarnessHub, selected disposable
SQLite records, real native consent helper with an injected dialog,
actual local provider adapter via synthetic Fetch, and stored text-only
scripted fixture. It verifies no unopened runtime creation, eligible
roster exclusion, inert preview, cancel-default owner consent, no call
before approval, literal hostile markup, separate labeled per-agent
usage, no task/memory/event/tool/workflow persistence, late/canceled
native consent, revision/world-instance/Stop All/shutdown changes,
exact cancellation through the actual Station button, ignored-abort lease with late reply and newer preview, malformed native owner scope refusal and main lifecycle wiring. The independently reproduced detached pending-consent race is covered with both first-only and both cancellation IPC failures; neither can dispatch a late native approval, exact retries stop after two attempts, and an unverified cleanup shows the global Stop All warning. Short receipt expiry, one-use dispatch and stale cancellation acknowledgement preserving a newer review are also tested. Native graphical Electron dialogs, installed local model,
real inference, packaged applications and all other editions remain
unverified. No actual model, account, credentials, remote provider or
publication was used.
