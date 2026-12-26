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

## Optional official OpenAI API participants (source integration)

The same Station advisory roster now recognizes an existing active
employee whose **canonical stored** `openai-compatible` configuration
has exactly `https://api.openai.com/v1`, `remote:true`, a supported
explicit OpenAI model ID, and an OpenAI-specific named API key variable.
This is not a new agent schema or remote endpoint picker. Arbitrary
compatible servers, noncanonical hosts/paths, invalid key variable
names, Gemini/Anthropic/worker/Claude Code and tool-bearing scripted
participants still do not qualify for this Council route. The ordinary
Harness provider configuration is not changed. Local Ollama and scripted
participants retain their existing no-tools adapter path.

The roster and exact preview display the selected OpenAI model as
**external OpenAI API**; no credential or configured environment
variable name is projected. The fixed local-only approval is not
sufficient: the owner sees a second cancel-default native prompt for
the exact reviewed agenda, selected external participant professions
and provider/model choices, warning about the official destination
`https://api.openai.com/v1/chat/completions`, actual unknown API charges
and that a consumer subscription does not imply API access. Each
approved request sends only the fixed advisory instruction plus the
owner agenda and selected profession as its user message. Project
labels, employee IDs/names, memory, files, prior answers, tool schemas
and other data are not sent. No secret is read during roster/preview,
either dialog, or the one-use still-mounted dispatch receipt. Only
the final scoped dispatch reads the exact named variable through the
shared approved OpenAI advisory route. If any external participant
was selected, the core requires a distinct explicit external approval;
declining or stale scope/revision prevents every call in that review.

The shared one-use router uses the standalone fixed official
OpenAI no-tools Chat Completions adapter, with no fallback, no streaming,
no task or history writes, output/usage bounds and separate deadline/
scope checks. No further model or synthesis follows. Existing 2–4
participants, 30-second per-call/120-second total limit and one process
lease apply. The Council additionally tracks the underlying external
Fetch, response body and reader operations: if the standalone adapter
returns early upon abort but a transport ignores it, no replacement
review begins until those operations actually settle. Cancellation
never claims server computation or charging stopped. Reported, partial
or unknown token counts are labelled independently from actual unknown
cost; only public final text is returned.

Verified source tests in `test/curtain-openai-council.test.mjs` use
actual Station DOM, real Harness roster, two native consent seams with
injected dialogs, a synthetic named-key lookup and synthetic Fetch
through the actual shared official route. They check exact canonical
provider selection, no key read at either approval and no dispatch
before still-mounted receipt, second-dialog denial, late cancellation/
scope/permission changes, literal bounded output, exact data sent,
no credential/variable projection, no DB work, and ignored-abort Fetch
and reader lease. Direct core approval omission is refused before key
read. No actual API key, provider request, model execution, API charges,
native graphical dialog or package release was used or verified.

Cloud roster validation additionally requires the actual persisted provider
record to match its validated values exactly and its compact Harness JSON
serialization byte-for-byte. Ordinary provider-input normalization is
unchanged; tampered stored whitespace, coercible model arrays, alternate
endpoint/key/permission values, unknown and duplicate fields cannot be
silently normalized into an eligible cloud participant. A real disposable
SQLite regression edits the stored record after preview and checks both
roster omission and refusal to dispatch/re-preview (no key/transport read).

## Mixed official external advisory participants (source integration)

The same Electron Station now supports canonical existing OpenAI-compatible
stored profiles for these three specific official bases. The independent
`mapPersistedAdvisoryProfile` validator checks exact stored model spelling,
provider-specific named environment variable, fixed slashless base,
explicit remote=true, and exact shape. The actual persisted compact JSON
also has to match its parsed serialization and the ordinary validator's
values (no normalization, duplicates, unknown fields or coercion).

| Existing stored base | Advisory-only actual recipient |
|---|---|
| `https://api.openai.com/v1` | OpenAI `https://api.openai.com/v1/chat/completions` |
| `https://generativelanguage.googleapis.com/v1beta/openai` | Google Gemini `https://generativelanguage.googleapis.com/v1beta/models/{selected model}:generateContent` |
| `https://api.anthropic.com/v1` | Anthropic Claude `https://api.anthropic.com/v1/messages` |

These are deliberate fixed direct-adapter routes for advisory-only work,
not claims of ordinary compatible task-endpoint support. No automatic
provider discovery, arbitrary endpoint, provider fallback, or cross-cloud
retry. Consumer subscriptions are not API access. Existing local-only
Ollama and scripted fixtures remain separate, unchanged routes.

The exact Station preview labels each selected external provider/model.
After the ordinary native confirmation, a single separate cancel-default
native warning enumerates **every exact selected external API recipient,
model and corresponding participant profession** plus the exact agenda and
unknown possible API charges. The owner must authorize all listed requests
or cancel the entire review. Selection, scope, current revisions, and the
still-mounted five-second one-use dispatch receipt are rechecked before
any call. No API key lookup occurs during roster, preview or native
approval. Each selected route receives only the fixed public advisory
instruction, its own profession and the owner agenda, with the provider's
required request parameters/credential. No project memory, files, name,
other answers, tools or work records are sent. Known selected key-variable
reflection (raw or selective/double percent encoding) in the chosen
agenda or selected labels/answers is rejected; this is not arbitrary
obfuscation or a guarantee that arbitrary user text has no secrets.

The existing max four independent sequential calls, 256 requested output
tokens, 1 KiB accepted answer, 30 seconds each / 120 seconds total and
bound process lease apply. Existing actual transport-body tracking is
shared by all three external routes; ignored-abort Fetch or reader calls
retain the lease until actual completion. All text is withheld on any
failure or stale scope/revision. No fallback, retry, tool/action, model
synthesis, persistence or cost claim. Stop All/cancel cannot prove a prior
server request stopped or was not charged.

Verified `test/curtain-multicloud-council.test.mjs` actual disposable
Harness/Station DOM/native-dialog seams plus synthetic fixed-provider
wire fixtures for all three external routes and scripted participant:
mixed recipient consent, deny-all, no early key lookup, independent
exact request data, literal safe output and private thought suppression,
actual recorded token labels, tampered SQLite values, stale/revoked
approval, ignored-fetch/body closure lease for each provider, no fallback,
and selected key-name reflected agenda/response refusal. Full focused
advisory profile/router/all adapters/core/Station and detach regression:
86 passed, zero skipped. No real account credential, model inference,
network request, native graphical dialog, provider charge or installation
was used or verified.

### Selected actual key preflight before any mixed dispatch

A reproduced mixed-provider regression sent the Gemini fixture key embedded
in an owner agenda to the earlier OpenAI route before Gemini's own adapter
could refuse it. The correction occurs **after** the separate exact native
approval and still-mounted receipt, but **before any local or external
participant request**. Only the selected external routes' exact approved
named key variables are looked up (one per selected provider/name), with
current scope, records, permission and wall/monotonic/native elapsed
deadlines checked around each lookup. If any key is missing, malformed,
cross-provider correlated, or the scope/permission/deadline changed, no
participant dispatches. The lookup values are kept only in an ephemeral
private map; the selected direct adapter receives its own exact selected
named value through a guarded in-memory lookup. No other environment
variables are inspected. The map is cleared at terminal completion or
cancellation; an already in-flight adapter may necessarily retain its
credential/request until its underlying operation settles.

All selected actual keys are checked against the actual selected agenda,
names, professions, model IDs, fixed recipients, fixed public instructions
and serialized per-participant prompts before the first call, including
adjacent text combinations. The actual external request URL/body is
checked again on egress. Final public responses are checked against every
selected key, including adjacent response text before projection. This
includes exact raw text and bounded common reversible encodings (percent
including double/selective, standard/base64url, hexadecimal, escaped
Unicode/ASCII, numeric HTML). This is not arbitrary obfuscation detection
or a scan for unselected credentials. Owner-entered text remains local
before this authorized preflight; do not enter secrets in the agenda.
No raw key is added to a result, status, persisted record or log.

Disposable SQLite and synthetic wire regressions cover the original
foreign key leak, local-first and cross-provider raw/encoded/split
prompts, foreign first/split answer projection, missing/invalid second
key, credential correlation and exact recipient reflection, cancel,
revoked permission/scope and an elapsed deadline during lookup. The first
raw-leak regression failed against the prior core (two attempted calls
rather than zero) and passes with the correction. No actual credential or
external traffic was used.

## Optional owner-reviewed local synthesis (Electron source integration)

After a **completed, verified advisory-only Council** run, the Station
offers a separate optional synthesis. The existing controller retains the
2–4 bounded public answers and exact source selection/scope/revision under
a random ephemeral source ID for at most two minutes. Renderer inputs may
select two to four answer IDs and an existing eligible local participant
ID/config revision; the renderer cannot supply answer text. The selected
source and current agent/project/scope/permission binding are re-read at
preview, native approval, dispatch and result. Only fixed local Ollama or
text-only scripted participants qualify; no cloud synthesis. New review,
explicit cancellation, route departure, Stop All, world/window lifecycle,
expiry, or consumed synthesis clears the source. Source data is not saved
to the database or transferred between sessions. A detached panel's
late affirmative receipt is never sent back for dispatch, even if its two
cleanup IPC attempts are lost.

The separate cancel-default native dialog shows every exact selected
public answer text, the selected local route/model and relay/cost caveat.
No provider call happens before the owner's explicit approval and the
still-mounted five-second one-use dispatch receipt. The actual local
request contains only the selected answer text and a fixed public
instruction, not names, agenda, prior private reasoning, files, memory,
other answers, tools or task data. Local port 11434 does not establish
where inference physically occurs. Scripted output is labeled not AI.
One 30-second / 256-requested-output-token call with 1 KiB accepted
answer bound; the displayed result is a **suggestion, not verified
consensus**, with token provenance and unknown costs. No automatic
action, task, write or external provider fallback.

Synthesis uses the same module-level Council process lease, not a second
scheduler. If cancelled while a local transport ignores abort, the lease
remains held until its actual promise settles. Previously selected cloud
credential values are never re-read; bounded ephemeral one-way
fingerprint guards for the prior run's already-vetted keys and key names
check the new local selection and returned suggestion for raw/common
encoded reflection. The previous actual keys are not stored as raw values
for synthesis. This is not arbitrary obfuscation detection or unselected
secret scanning.

Actual Station DOM/native dialog seams with disposable SQLite and
synthetic local/official-adapter traffic test exact selected-answer
payload, separate approval and literal output, native denial,
cancel/late consent, detached panel with both cancellation IPC attempts
lost, stale profile/scope/source, no supplied renderer answer text,
one-use consumption, wall and monotonic source expiry, scripted label,
shared ordinary Council lease while ignored-abort local transport is
pending, and prior cloud key reflection with no credential re-read. No
actual model, real credentials, native graphical dialog, external request
or release was used.

### Shared local-review lease (internal infrastructure)

Trusted future local-only review callers can use
`runSharedLocalReview({scope,currentScope,signal,timeoutMs,approved,mounted}, action)`
from the existing Council controller module. This is not exposed via IPC
and does not itself confer authorization: the caller must first perform
its own exact native approval and verify the still-mounted one-use
dispatch receipt. The exact scope includes the already-open Harness,
organization, world, instance, owner and allowed-run state. Timeout
must be 1–30,000 ms. The existing single processRun reservation excludes
ordinary advisories, synthesis and other shared reviews in both
directions.

The trusted action receives a frozen `{signal,check,trackSettlement}`
context. Call `check()` immediately before actual dispatch and around
every awaited boundary; register each actual underlying native Promise
for Fetch, reader operations and cancellation/cleanup immediately with
`trackSettlement(promise)` before the callback settles. Never register
only a wrapper racing an underlying operation. No new dispatch is
permitted after cancellation or failed check; cleanup can still be
tracked while the callback is pending. Return only safe projected
results from the callback. The lease enforces exact scope, wall,
monotonic and native hrtime deadline checks and local scope observation.
A cancelled, failed, stale or timed-out caller receives a generic
rejection without a result. If a transport ignores abort, the occupied
lease remains until the actual callback and every registered operation
settle. A caller must disclose that cancellation cannot attest actual
transport completion. The helper itself does not call a model, open a
network connection, persist data, or expose renderer actions.

Disposable Harness synthetic tests exercise reciprocal ordinary/
synthesis exclusion, ignored-abort callback and reader retention,
success delayed until tracked settlement, malformed consent/scope,
stale scope, timeout and reader failure. No native GUI, external API,
model or real credential used.

The shared lease also checks all three clocks and authorization **both
before and after** each trusted current-scope callback, including initial
reservation and every egress check. A synchronous scope read cannot
silently consume the deadline or cancel the owner between the clock
sample and the actual callback/egress. Regression tests block the first,
second and third scope reads for 40 ms against a 20 ms deadline, and
cancel the owner inside the pre-action/pre-egress scope callback. The
former reproduced a late action on the previous implementation; both
now refuse dispatch.

## Explicit Archivist local semantic review (Electron source integration)

The existing Curtain Archive literal retrieval remains offline and returns
only authorized current record metadata. The owner can explicitly select
1–8 returned records, enter a separate semantic query and the exact
already-installed local embedding tag, digest and dimensions. Preparation
does not access metadata or send anything. The reviewed native Cancel-default
dialog shows the actual query/snippets, scope, model, digest, dimensions and
fixed daemon recipient. Only a separate still-mounted dispatch click within
the five-second approval receipt consumes the review. Current literal
candidate membership, versions, fingerprints, scope, owner and permission
are rechecked before and after request boundaries. Stop All, route leave,
world change, close and cancellation invalidate the review; if cleanup IPC
cannot be verified no detached panel dispatches, and the UI warns to Stop All.

Dispatch uses the same existing process-wide Council review lease. The
actual bounded Node HTTP transport registers request/response/socket
closure observation before dispatch. Calling destroy or rejecting an
adapter promise does not establish closure. The lease waits for actual
request and response close events and every assigned socket close; missing
closure evidence conservatively leaves the lease occupied. This relies on
the native Node HTTP contract; no public or alternate endpoint is available.
Only the fixed loopback Ollama metadata and embedding routes run, with
pre/post exact installed digest checks, no automatic model pull, no raw
vectors displayed or saved, no credential access, no task/memory writes.
A verified local response gives bounded cosine estimates, not verified
relevance or source truth; localhost does not prove where the daemon
processes data.

Tests exercise actual Station DOM→Hub→native consent→synthetic transport,
no early request, explicit final dispatch click, scoped record references,
literal ranking, no DB writes, late scope/denial, both detached cancellation
IPC failures, and reciprocal shared lease retention after ignored destroy
until request, response **and socket** close. A real Node IPv4 loopback
synthetic HTTP daemon (test-only injected ephemeral port) also verifies the
actual close events and metadata/embed/metadata flow. This is not a live
embedding-model test or native graphical dialog verification. No external
traffic, actual model, account credential, release or public action.

Literal searches, including malformed, foreign/stale or otherwise valid
same-world searches, carry no semantic-ticket cancellation authority.
The owning renderer explicitly retires only its own exact semantic
ticket when changing its selection or query. Stale asynchronous
consent/dispatch errors are gated to the exact held ticket and operation;
they cannot clear or overwrite a newer prepared review in the same panel.
Actual SQLite/Hub and Station regressions reproduced both defects before
correction, and verify that newer review consent/dispatch remains usable.
