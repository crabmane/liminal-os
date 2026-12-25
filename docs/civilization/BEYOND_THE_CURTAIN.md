# Beyond the Curtain — additive roadmap
Owner scope received 2026-12-25 09:27 UTC. This is a continuation of the
MIT-licensed Living Digital Civilization and Infinite City, not a new runtime,
new app, or permission to publish a release before validation.

## Phase 1: current baseline and architecture
At 09:29 UTC, live main was `3c1c3a7d9c8ad2cf0ae5734eefac71f6a9eb5c13`
and staged civilization source was
`7de49705ae6602fd11eb519eb5ee599575ab4c03` (tree
`c4b55108ce63277fec53e7f8dc6896e2c9485e8c`). PR #227 exact
`fb301ea30fca877f4ab3849cd7d2d9b484372e2d`: 19 of 22 required
checks passed, one Apple Silicon native smoke cancelled, Windows and Intel
Mac native journeys still running. Separate external draft #226 remains
untouched. Finish that release validation and existing focused integration
sequence before additional CI fan-out.

The existing Harness event log, project/workspace scope, conference board,
Memory Archive/FTS, CROSSROADS canon, local storage meter, pinned City
registry, fixed city asset kit, world SDK and existing approval gateway are
reusable. No Twitch/YouTube Live/Kick chat adapter nor official OAuth vault
was found on the inspected branch. Preserve existing edition/profile and
saved-layout paths; keep the renderer without unbounded native access.
Operational tasks come from one authoritative Harness. Use versioned,
strict data-only local contracts before any additional writable connection.
Optional scenes must never gate conventional access to tools.

## Phases 2 and 3: original environments
- **Curtain Archive (Department of Dreams):** original dark theatre
  interiors, red fabric, contrasting geometric floors, vintage waiting
  room furnishings and optional atmospheric fiction. No television
  characters, iconic set replicas, dialogue, recording or music copied.
  First slice: explicit existing project/task selection, actual typed
  timeline/receipts, reflection/report as clearly labeled user-authored
  notes or suggestions. Show only public-facing task summaries, proposals,
  allowed evidence and review events, never private model thinking.
  Later actual budgeted multi-agent roundtable builds on existing
  conference/approval workflow; cancel, time and spending limits.
  Archivist retrieves scoped real memory records with provenance, separates
  retrieved facts from generated suggestions.
- **Infinite Retail:** original modular low-poly storage/showroom areas
  with deterministic stable IDs, bounded seed layout and navigable return.
  First slice: physical and conventional access to actual fixed local
  reviewed asset catalog and safe cosmetic layout persistence. It cannot
  enumerate arbitrary files or claim real digital storage from decorative
  movement. Later explicitly selected scoped files/projects/assets/imports
  and backups; keep file changes separate from decorative state and
  require existing approval boundaries. Streaming, pooling, larger
  procedural layouts, ownership, survival mechanics and native benchmarks
  are separate gates. Optional fiction never controls system operations.
  Original branding and original MIT-compatible assets only; no SCP text,
  names, imagery, or derived source material bundled. Any direct future
  adaptation requires separate attribution and compatible content-pack
  licensing review first.

## Phase 4: provider-specific documented live integration
Documentation reviewed 2026-12-25. These are implementation requirements,
not claims of a connection. No accounts, secrets, subscriptions, public
relay or paid API has been created or authorized in this run.
| Platform | Read path | Auth and lifecycle |
|---|---|---|
| Twitch | Official EventSub WebSocket `channel.chat.message` v1; bind broadcaster and authenticated chat user to subscription | User access token and `user:read:chat`, validate at startup/hourly; create subscription on welcome, handle keepalive timeout, reconnect URL handoff, revocation, dedupe delivery ID, mark gaps (no replay on lost socket). Prefer one connection. Verify supported desktop OAuth grant before implementation. |
| YouTube | Official `liveChatMessages.streamList`, or list polling with `pollingIntervalMillis`, exact `activeLiveChatId`, nextPageToken and message IDs | Public eligible chat/API credential or appropriate user OAuth for restricted data; supported installed app OAuth with PKCE, no secret in renderer. Quota/revocation/end/disabled stop; backoff rate limits. Review policy before any derived analytics or AI summaries: YouTube restrictions on creating derived data and retention prohibit treating it as an unrestricted data source. Do not archive or send to models by default. |
| Kick | Official `chat.message.sent` v1 Events webhooks rather than undocumented transport | Explicit channel and `events:subscribe` or authorized app scope. Developer exchange/refresh requires secret, not embedded in client. Public webhook is separately authorized secure relay (no automatic public tunnel). Verify signature using provider public key and raw body, message ID/timestamp freshness, channel binding and dedupe; no credentials on renderer, no silent hosting cost. |

Primary references:
- Twitch [chat reference](https://dev.twitch.tv/docs/eventsub/reference/chat), [WebSocket lifecycle/limits](https://dev.twitch.tv/docs/eventsub/handling-websocket-events/), [OAuth](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/), [validation](https://dev.twitch.tv/docs/authentication/validate-tokens/).
- YouTube [list](https://developers.google.com/youtube/data/reference/rest/v3/liveChatMessages/list), [streamList](https://developers.google.com/youtube/data/reference/rest/v3/liveChatMessages/streamList), [OAuth for native apps](https://developers.google.com/identity/protocols/oauth2/native-app), [developer policies](https://developers.google.com/youtube/terms/developer-policies).
- Kick official developer documentation [events](https://github.com/KickEngineering/KickDevDocs/blob/main/events/introduction.md), [event types](https://github.com/KickEngineering/KickDevDocs/blob/main/events/event-types.md), [webhook security](https://github.com/KickEngineering/KickDevDocs/blob/main/events/webhook-security.md), [subscriptions](https://github.com/KickEngineering/KickDevDocs/blob/main/events/subscribe-to-events.md), [OAuth](https://docs.kick.com/getting-started/generating-tokens-oauth2-flow).

## Phases 5 and 6: Broadcast and viewer interactions
Use a privileged, explicit local connection owner, OS credential store if
available and documented opt-in. Bind transport to organization/channel and
connection generation: stale callbacks after disconnect/scope switch denied.
Provider-specific capabilities are separate, including sends and moderation.
First normalized receiver is volatile, bounded and disabled by default;
display literal untrusted data with no remote media loading, never copy
private projects, credentials or raw model conversation to overlays.
Fixture/manual viewing must be visibly distinct from actual authorized
connection. If retention becomes supported, recheck each provider's rules
and implement opt-in deletion/revocation, not automatic permanent storage.

Only fixed, explicitly allowlisted cosmetic proposals may originate from
external chat; strict parsing, bounded replay protection, per-user and global
cooldowns, emergency stop. Cosmetic event queue has no authority to run
commands, access files/network, initiate model work, modify approvals/memory,
or infer permissions from user name/role text. No project details from chat.
Add actual trusted world consumer only after independent test. User review
for suggested responses, moderation and publication; avoid YouTube-derived
AI summaries/analytics unless policy and permission are established. OBS
uses a minimal explicitly public allowlisted projection only, disabled by
default, no external listen/relay or project data.

## Phase 7: integration/polish and gates
Preserve current Electron, Godot 2D and Godot 3D; retain old world IDs,
registry exact pins and existing data-only saves. No large model or audio
bundles by default. Test seed, caps, restart, denied links, actual process
scope, keyboard/no-travel route, disconnect/late/stale messages, output
escaping and malicious text, provider quotas/revocation, live connection
only with consent, overlay leak tests, actual packaged launches and
cross-edition operation. Native support, accessibility, low-end/physical
hardware and actual live provider tests are independent.
Five grouped gates extend the master feature inventory, not replacement
or a claim that initial source slices have completed them. New scope adds
twenty acceptance criteria and requires recomputation. Release remains
blocked until the applicable validated native and stable acceptance gates
pass; do not treat skipped/cancelled jobs, fixtures, historical snapshots
or available controls as proof of operation.

### Implemented offline cosmetic proposal policy
The [chat proposal gate](../curtain/CHAT_GATE.md) independently verifies
the three exact fixed commands `!lights`, `!dance` and `!weather`.
It accepts only a normalized fixed session/channel/platform event and
returns only typed cosmetic proposal enums, default disabled. Per-instance
global/author/effect cooldown, bounded duplicate cache, clock rollback
refusal and terminal stop are tested. It has no files, tools, model calls,
renderer, connected account or actual cosmetic consumer. Authenticated
adapters need trusted monotonic elapsed time, stable provider IDs and
shared per-organization quotas and emergency stop before connection.
Independent exact source tests passed 7/7; no full criterion promoted.

### Implemented Curtain Archive evidence desk
The [Curtain Archive source slice](CURTAIN_ARCHIVE.md) can review actual
selected scoped task receipts from existing opened Harness through the
Nexus and Station. The main boundary projects only strictly typed, bounded
facts; raw goal/result/tool/model prose and malformed historical rows are
not sent to the renderer. Unopened, foreign and stale scope requests refuse
without opening a runner. The owner-authored reflection remains separate,
local, unsaved and clears on selection or close. Independent exact tests
22/22 passed and eight malformed row probes were refused; integrated
targeted tests passed 15/15 including telemetry and chat proposal regression.
No persistent dream journal, actual council execution, real memory search
or physical reflection room is claimed yet. Native package UI remains open.

### Implemented Twitch protocol controller (injected transport)
The [EventSub reader](../curtain/TWITCH_EVENTSUB_READER.md) implements
fixed official read-only endpoints, selected-channel/read-as/session
binding, welcome followed by matched subscription acknowledgement,
bounded normalized notifications and delivery/chat ID deduplication,
reconnect generation handling, keepalive/timeouts, revocation and
cancellation. Independent 17/17 source tests passed, including stale
authorization revalidation/expiry and independent frozen-monotonic
wall expiry. The actual transport is injected in tests with synthetic wire
envelopes; no real account or network request occurred. A secure, bounded
native WebSocket implementation must be chosen before live connection;
the installed dependency set has no vetted pre-allocation payload cap.
Actual TLS, OAuth token binding and provider validation are still open.

### Separate fixed Twitch HTTPS helper
The [HTTPS reader](../curtain/TWITCH_HTTPS_READER.md) provides the actual
Node request implementation for the fixed token-validation and read-only
subscription endpoints, with exact selected user/client/scope, TLS
verification, redirects and content compression refused, bounded streamed
response, one overall eight-second deadline and cancellation. No credential
is retained, returned or logged. Independent source tests passed 26/26 and
additional cancel/late-response/deadline probes. These used injected HTTP
transport fixtures, not actual credentials or DNS/TLS/provider requests.
The future authenticated coordinator must cancel both halves in lockstep,
enforce the welcome deadline and prevent stale callback acceptance. A
bounded WebSocket library still needs dependency and packaging review.

### Implemented original bounded Retail showroom
An actual mall-connected 3D walkable showroom with six deterministic shelf
bays, verified four bundled City asset records, conventional catalogue
route, exact typed cosmetic seed preview and explicit guarded save/reopen
is independently tested. Prior registry IDs and v1/v2 save compatibility
are preserved. Two copies of the final runtime-only PCK matched exactly;
actual mounted Retail route and persistence passed. See
[City design](../city/CITY_DESIGN.md). No real user files are enumerated,
moved or deleted, no unlimited world streaming or survival simulation is
claimed. The original catalogue is functional; broader secure storage,
construction and performance goals remain open.

### Separate YouTube and Kick foundations
The [YouTube reader](YOUTUBE_LIVE_READER.md) uses the documented fixed
read-only HTTPS list endpoint, scoped explicit in-memory bearer, bounded
streamed response and per-session/page/message state, provider-minimum
poll duration, rate/backoff caps and terminal access-loss handling. It
returns only transient literal messages, no stored chat, model/gate,
analytics or derived data. Independent testing reproduced a malformed
pagination token reflecting the bearer into the request URL; correction
refuses raw and encoded credential reflections in selected ID, paging,
request URL and all returned fields before projection. Independent
24/24 focused tests passed, including unchanged reproduction refusing
the first response without a subsequent request. Encoded checks are
bounded; not an arbitrary obfuscation detector. Actual provider OAuth,
network, retention/deletion/moderation and native viewer remain unverified.

The [Kick verifier](../multiverse/KICK_WEBHOOK_FOUNDATION.md) uses actual
RSA SHA-256 PKCS#1 signature verification of the exact signed raw bytes,
message ID and timestamp, strict UTF-8/JSON/header and size bounds,
selected broadcaster and bounded replay state. Generated-key fixtures
independently passed 13/13 focused tests and additional tampered timestamp
/ duplicate-key cases. Kick subscription/type/version headers are not
cryptographically bound by this signing format. A future authorized
relay must independently map authenticated endpoint and owner scope,
share replay protection across receivers, enforce pre-body and rate
limits, and validate rotating public keys; header-only scope is not
cryptographic subscription proof. No public listener or live webhook
subscription was created.

A [separate WSS packaging review](../curtain/WSS_PACKAGING_REVIEW.md)
identifies a pinned candidate and its current advisory fixes, with
required payload/fragment/chunk/pong caps and dependency notices,
checksums and native extraction verification. All three existing
Electron packagers are source-only, so merely adding a dependency in
development would not ship it. Nothing was installed, no lock files
were changed, and no bounded WSS transport is claimed.

### Actual Linux portable packaged-runtime rehearsal
The exact staged source
[15befda](https://github.com/crabmane/liminal-os/commit/15befda93866efe1825358cf7c7f3ae1e3b0d959),
tree `a47ecad9c60f3c91f2fd35dcd19a915e89892c0f`, was packaged twice
from clean copies using the official pinned Electron 45.6.1 Linux x64
archive (verified SHA-256
`c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`
before extraction). Both archives matched: 126238087 compressed bytes,
SHA-256 `79fa552ace2649442780d2c4d0c7ea5ab9ae3027b4b73c160c7cb55473fd2928`.
Both moved extracts passed manifests (233 listed files, 234 including
manifest; extracted size 289300984 bytes). Each actual bundled Electron
45.6.1 / Node 24.23.0 executable passed 39/39 original Twitch controller,
HTTPS, YouTube, Kick and cosmetic proposal tests in isolated Run-As-Node
mode. The first extract also passed both original Curtain Archive
tests with actual disposable Harness records and simulated Linkedom DOM
using dev dependency supplied only after archive manifest verification.
Tests were not shipped in the package. No live credential, network,
native GUI/installer, other OS or public release was exercised. No
archive was published. This is exact portable Linux packaged backend
evidence only; current stable candidate gates remain separate.

### Original Curtain theatre and guarded personal journal
The Godot 3D original plum-curtain/geometric theatre has a real owner-authored
journal at a fixed local profile location, available from the world or
conventional directory. An explicit save checks bounded UTF-8, reads and
compares the previously observed record, stages a fixed temporary file,
checks bytes and renames before readback. Stale changes, symbolic links,
directories, malformed/oversized data and occupied temporary files refuse.
A same-user hardlink alias is not detected by Godot; a synthetic test
demonstrates a guarded rename detaches it and leaves outside bytes
unchanged, not an OS-level filesystem isolation guarantee. Notes are
unencrypted local records, not a vault for sensitive data or agent
memory. Independent source 24-process driver, exact corrected 2D registry,
actual typed text and note boundary/stale/navigation tests passed; the
additional synthetic hardlink stage passed independently with the same-user outside bytes and inode preserved.
No actual AI council, semantic memory bridge, shared authority or native
graphical release is claimed.

Using exact runtime source 66d6f9f/tree6eb9d197, two clean runtime-only
3D Godot packs matched byte-for-byte: 524788 bytes, SHA-256
`7ed843550f9124eb5057af93ad5d5f6af412bd68152d6730b588e54597f14758`.
Mounted from an unrelated directory, v8 canonical pin and Curtain runtime
were present; tests excluded, old two panels and actual journal walk/save/
reopen passed, external changed text preserved and separate Archive note
remained absent. The subsequent doc/test-only final correction 69c33f9
does not change runtime. Data-pack/headless evidence only.

### Bounded WebSocket dependency: separate packaging source
The reviewed [packaging implementation](../curtain/WSS_PACKAGING_IMPLEMENTATION.md)
pins official MIT ws 8.23.4 and every one of its 19 exact regular file
bytes, checks the approved lock row, stages only those files plus notices
within the existing app, and verifies the extracted module resolution.
No optional native peer or dev package ships. The official npm tarball
SHA-512 matched independently; dependency audit then reported zero
vulnerabilities, not a permanent guarantee. Actual Windows/Linux archive
fixtures and Mac-shaped staging, native future probes, and tamper checks
passed **34/34** independently. The reproduced macOS temporary-parent
alias issue was corrected only for the trusted freshly-created verification
root; arbitrary internal alias paths still refuse.

An actual Linux x64 portable Electron 45.6.1 archive was built using the
exact earlier runtime 86a4770 (before the macOS-only fix): 126275113 bytes,
SHA-256 `31156ebde57b1106e4281909b3f8306d2eceacb12d8c9c927724f2e693db4495`,
253 verified files. The moved extracted bundled Electron Run-As-Node
probe loaded ws8.23.4, parsed a synthetic valid frame and refused an
over-limit declared frame without receiving the oversized payload. No
socket, real provider, native GUI or Mac/Windows package runtime tested.
Local root integrated package/release subset 20/20 passed. No release or
account connection; the actual optional WSS coordinator remains separate.

### Optional actual Twitch WSS coordinator
The [privileged coordinator](../curtain/TWITCH_LIVE_COORDINATOR.md) now
uses the exact verified app-local ws runtime, shared packaged pin,
optional-native-peer disabling flags, fixed TLS/upgrade limits,
bounded message/fragments/queue and generation checks. It is not wired
to renderer/startup; explicit owner scope and in-memory read-only token
are required, HTTPS and websocket stop together. Initial review
reproduced selective percent-encoded credentials in chat and double
encoded credentials in reconnect address. The corrected bounded helper
refuses them before any outbound URL/correlation or projected event
and terminates without delivering a message or second socket. Independent
71/71 focused tests passed; root integrated subset 44/44. Two decoding
levels are tested, not arbitrary obfuscation detection.

Actual Linux portable corrected-runtime archive at source 7b9dd4e:
126280122 bytes, SHA-256
`1bd13b05c08f850d31a5cc966592de54dc36c3f8bb9a9da9933b3d6b8cdcd640`,
257 manifest-verified files. Moved extracted bundled Electron Node
verified actual pinned loader/optional-peer disable/default-off/encoded
reflection refusal, and actual Receiver normal/over-limit frames. The
probe constructed no socket, called no provider and had no credential.
Actual authorization, native UI, live platform test and permission-gated
account integration are outstanding; no connection or release claimed.

### Actual owner-reviewed Dream Council workflow draft
The [Council workflow desk](CURTAIN_COUNCIL.md) builds a real disabled,
unscheduled manual Automation definition from one selected existing opened
world project, a bounded owner agenda and two to four active existing
agents. Scope/project/agent/provider/employment freshness is checked
again against the one-use preview ticket before save. Saving creates no
run, task or model invocation. Starting uses the existing Automation Plant:
a real initial human gate precedes independent stations, zero workflow
retries and five-minute ordinary task guard; a final owner review follows
the individual reports. No model synthesis, permission grant or external
action follows. Existing provider/tool/delegation controls apply; an
advisory instruction is not an enforced read-only sandbox or dollar cap.

Independent 17/17 focused tests passed. An actual disposable scripted
(not AI) two-agent run exercised denial/cancel (zero tasks) and approval
(two actual task receipts and final human review); foreign/stale/expired
and malformed selection probes refused. Initial approval shows short exact
draft-time agenda and public crew/project/provider labels; long scope uses
complete SHA-256 fingerprints and explicit omitted-text notices, never
misleading truncation. It warns the current graph/providers/tools may
have changed and must be inspected. No live AI, credentials, automated
dispatch or newly granted permission was used.

### Optional Twitch public-client Device Code OAuth helper
The [device authorization foundation](../multiverse/TWITCH_DEVICE_OAUTH_FOUNDATION.md)
uses the official documented read-only public client device grant with
no embedded secret, and fixed TLS POST endpoints. Explicit enablement,
selected public client ID, fixed verified activation URI plus bounded user
code, conservative wall/elapsed expiry, interval/single-flight, cancellation
and credential correlation/reflection checks are enforced. Access token is
passed only once to a trusted synchronous privileged callback, never in
public status; refresh token is discarded. Actual registered client setup
and scope-parameter interoperability (official table/sample discrepancy),
binding issued user/client via official validation and UI/coordinator
wiring remain separate. Independent 34/34 focused tests and root combined
35/35 passed with injected synthetic requests only. No account, actual
client credentials, device authorization, network request or publication.

### Actual read-only Archivist task evidence
The [Archivist evidence desk](../multiverse/CURTAIN_ARCHIVIST.md) is an
explicit sub-control in the existing Electron Curtain Archive. It reads
only bounded stored task/project facts in the existing opened scoped
Harness, with known unfinished states, separate terminal failed records,
and projects with no task rows. Dates are actual stored timestamps;
no inference of a forgotten project, no raw goal/output/model/tool/private
memory, no advice represented as fact, no new execution or storage.
Scope is rechecked before display. Independent 7/7 focused tests and
actual million-byte malformed embedded-NUL ID probe verified the SQL
byte-length correction (malformed IDs now null at projection; valid
Unicode labels retained, zero writes). The same root integrated 7/7
focused tests passed including earlier Council/Archive. Full semantic
memory exploration and active AI Archivist remain separate; native
graphical tests not performed.

### Actual optional Electron Broadcast District connection path
The [desktop session](../curtain/BROADCAST_DESKTOP_SESSION.md) and
[Broadcast viewer](BROADCAST_DISTRICT.md) expose one explicit read-only
Twitch device authorization flow through conventional Nexus/Station
access. Only public client/broadcaster/read-as IDs are entered; native
cancel-default confirmation precedes device initiation and covers the
conditional read-only session after official-device-page authorization.
The main process binds session to actual organization/world-instance/
window, handles stop, Stop All, world change, reload/render loss and quit,
and keeps all bearer data private. Manual owner polling drives device
authorization; coordinator independently verifies selected scope before
opening its bounded official connection. The renderer only sees fixed
verified public URI/code, typed status and capped literal chat text/
local receipt time, never credentials, raw provider payload or a command
dispatcher. No posting, AI, persisted chat or simulated audience metrics.

Independent backend55/55 and renderer29/29 passed. Real original UI
adversarial fixture exposed and corrected foreign-ticket stop/adoption
from Drain, Stop or detached late status; a reported session is
observational until an explicit fresh same-ticket claim. Scope editing
resets local consent, stale approval does not start a new or stop a newer
session, cleanup failure blocks Begin. Root integrated34/34 focused
passed on both source and combined candidates with existing arrival
tutorial retained. These are controlled native-confirm, actual scoped
manager/DOM and injected provider fixtures, not real native GUI or live
chat. No account/registered client authorization occurred. Live Twitch
validation requires an owner's explicitly authorized registered Public
client and current selected user/broadcaster IDs. YouTube/Kick live
connections, 3D physical broadcast room, multistream telemetry, OBS
and avatars are still open; never claim chat displayed from an
unconnected account.

### Station-to-Broadcast production-code bridge rehearsal
A separate actual test imports the Station DOM and production scoped
Broadcast session manager, Device OAuth, HTTPS and WSS coordinator,
injecting only synthetic network/time and native-confirm stand-in.
It proves entry is inert; cancelled native prompt starts zero requests;
explicit read-only device code, minimum polling interval and validation
before socket; welcome/subscription and actual normalized received
literal XSS-like text; exact ticket Poll/Drain/Stop; stop clears socket,
timer and visible text; late world-switch approval cannot authorize and
old ticket cannot stop/drain a new session; detach stops the exact new
owned ticket. No bearer/device/refresh secret in public calls, returned
data or DOM. Independent31/31 focused pass, root bridge/UI/backend/map
30/30 pass. This is an actual production-code integration with synthetic
provider and native-confirm boundary, not actual Electron IPC/native
dialog clicking, a real account, or live Twitch traffic.

### Google Desktop read-only YouTube OAuth foundation
The [privileged helper](../multiverse/YOUTUBE_DESKTOP_OAUTH.md) implements
documented installed-app authorization with cryptographic random single-use
state and S256 PKCE, fixed official authorization/exchange addresses,
strict IPv4 loopback peer/Host/path/port/callback data, exact youtube.readonly
scope, bounded streamed token response, conservative timeouts and cancel.
The optional registered Desktop secret is private and only permitted in
its intended HTTPS token form field. Independent review reproduced a
malformed client ID containing that secret leaking it into the browser
authorization URL; corrected bounded raw/selective/double-decoded
credential correlation refuses before constructing public URL/fields or
sending non-secret form fields. Normal positive PKCE fixture still works;
independent23/23 focused tests pass. Access is delivered only to a trusted
private callback, refresh discarded. No actual browser or localhost
listener invoked, real account/app configuration, native callback
coordinator, selected-chat authorization, UI and live testing remain
separate. Do not claim connected YouTube or derived chat analytics.

### Actual exact Broadcast desktop portable-runtime evidence
The exact focused staged source
[fa612b9](https://github.com/crabmane/liminal-os/commit/fa612b94f86eac497377e0155a28bdfb8b56daff),
tree `e7d2f1a7e57852381ec52c9db8bb92f5175c9661`, was built twice
in isolated clean checkouts using the SHA-verified official Linux x64
Electron 45.6.1 distribution and official pinned ws bytes. Every one
of the 72 runtime files was compared to the verified upstream ZIP.
Both portable archives matched exactly at 126292677 bytes, SHA-256
`4a05b82ef20c4b3f930dee5cb8563356c235e85917e7e4be8fc0abaf71def076`.
Both moved, unrelated extracts verified all 263 manifest-listed files
(264 including manifest), total 289542670 bytes. Each actual bundled
Electron 45.6.1 / Node 24.23.0 passed **79/79** original tests including
Station-to-real-manager Broadcast bridge, desktop session/UI, Archivist,
Council/Archive, OAuth and Twitch/YouTube/Kick transport/gates. Fixture
tests and dev DOM dependency were made available only after verification
of the moved extract, not shipped in the archive, and removed afterward.
Actual local SQLite/extracted runtime exercised; native consent, DOM,
protocol transport used synthetic fixtures. No real account, live provider,
native installer/graphical or other OS validation happened. No archive
published; stable exact-head native gates remain separate.

### Inert Kick relay intake and shared signature replay boundary
The [Kick relay foundation](../curtain/KICK_RELAY_FOUNDATION.md) accepts
a privileged caller's explicitly configured local route-to-owner/channel
mapping and trusted key, bounds raw header/framing/body/chunk/time and
concurrency before/while receiving a stream, and checks the actual original
signed bytes with the existing verifier. All aliases for one signed
broadcaster must share the same owner and local session. Unsigned
subscription/type/version headers are only additional refusal checks,
not authentication. A shared bounded ledger denies duplicate concurrent
alias delivery and per-channel message IDs; stopped or stale intake fails
closed. Local bounded drain returns verified-scope untrusted text and
receipt time/platform only to the selected owner; detectable credential
patterns are redacted, not universal DLP. Independent20/20 focused
verified synthetic generated-RSA fixtures and additional concurrent alias
replay probe (one accept, one duplicate, different owner alias refused).
Root20/20 combined verifier/relay/gate passes. No actual HTTP listener,
key retrieval, OAuth, account, public relay deployment or tool command.
Future authenticated transport routing, upstream preallocation/rate caps,
durable replay and authorized key rotation are separately required.

### Actual bounded local YouTube OAuth callback coordinator
The [loopback coordinator](YOUTUBE_LOOPBACK_COORDINATOR.md) adds an
explicitly approved, single-use actual Node HTTP listener on IPv4
127.0.0.1 with OS-selected ephemeral port, bounded header/parser/sockets
and deadlines. It builds the official PKCE URL only after that port is
verified, checks exact peer/local port, raw Host and duplicate headers,
GET root callback, no body/forwarded/upgrade/Expect, then closes the
listener and other sockets before the exact helper exchange. Browser
response is fixed, no-store plain text, never reflecting state,
authorization code, secret or token. Stop/expiration/stale callbacks
cannot revive authorization. It does not open a browser or access
accounts on its own.

Independent19/19 focused and **2/2 actual local IPv4 TCP smoke tests**
passed using a synthetic HTTPS token provider (real listener and parser,
no external Google call). An independent additional actual concurrent
socket probe admitted eight, refused ninth, and two competing callback
requests produced exactly one synthetic exchange/private receipt and
closed listener. Root19/19 and actual local2/2 passed. This is real local
TCP evidence, not a native desktop browser/registered-client/live Google
authorization or selected-chat validation. Privileged desktop owner
consent/browser opening and read-only viewer wiring remain separate.

### Scoped Kick app-token subscription control
The [subscription foundation](../curtain/KICK_SUBSCRIPTION_FOUNDATION.md)
implements fixed official HTTPS token introspection, broadcaster-filtered
subscription preflight and post-create verification, plus explicit deletion
of only the exact manager-created, freshly verified subscription with
same in-memory bearer correlation. It is inert unless trusted caller
supplies an explicitly approved relay/app/owner/broadcaster mapping. A
user token is refused: current official Kick Swagger specifies that the
broadcaster field is ignored for user tokens but required for app tokens.
An ambiguous response is terminal, with no automatic mutation retry or
invented deletion. Bounded TLS response/framing and duplicate JSON, time,
scope and secret-reflection controls are enforced. Independent29/29
focused tests and root29/29 passed using synthetic HTTPS fixtures. No
registered app/token, real API mutation, public endpoint or relay
deployment. Actual authorized relay mapping, app relationship and
durable singleton/reconciliation are future requirements.

### Actual optional YouTube desktop viewer source
The [desktop session](../curtain/YOUTUBE_DESKTOP_SESSION.md) and
[separate Broadcast viewer](YOUTUBE_BROADCAST_UI.md) implement one
explicitly selected read-only YouTube live-chat session, separate from
Twitch. Native main-only chooser reads a bounded strict Google Desktop
configuration, rejects unexpected endpoints/shape, symlinks/hardlink
file aliases or stale identity, never supplies the config path/client
secret to renderers. The owner separately approves authorization and
explicitly opens the validated fixed Google URL in the system browser;
a correct-nonce early callback before Open refuses before token exchange.
The private OAuth callback forms an exact selected-chat polling reader.
Google granted account scope is broader than that read-only selected
chat path; no actual identity/ownership/quota verification claimed.
A single active provider, exact world/window/ticket lifecycle and
terminal credential/queue cleanup are enforced; switching tabs stops
only the owned session. No posting, AI, derived analytics, persistent
chat or command dispatch. Literal bounded text and local receipt time.

Independent review reproduced a provider-shaped pagination token
reflecting the chosen native client secret in the next GET URL. The
corrected source now holds a bounded private fingerprint matcher for
consumed/unused OAuth materials, no raw unused values retained, max six
pins, 8 KiB per checked value, up to two percent-decoding levels and
64 candidate SHA confirmations across the checked value. Guarded before
page cache/derived URLs/transport and projected fields; collision
budget conservatively refuses. Original raw/selective/mixed/double
reflections stopped before second request; independent39/39 and 300
randomized matcher probes passed. Not arbitrary obfuscation detection
or guaranteed JS process-memory zeroization. Separate renderer
independent22/24 actual DOM tests and combined focused41/41 passed.
The backend author full suite had796 tests, 776 passing, one intended
skip, 19 unchanged restricted-host Discord EPERM; rehearsal0. All
authorization, native file dialog/browser and provider responses in
this desktop slice were controlled fixtures. No actual selected Google
client/account, external browser/provider request or native graphical
user test occurred. Earlier actual local TCP callback evidence remains
separate.

### Actual YouTube Station-to-manager bridge rehearsal
The test-only production-code bridge path instantiates the real Station
Broadcast UI and actual scoped manager, strict disposable configuration
file parser, PKCE/loopback helper and selected-chat reader. Native chooser,
consent, system browser, listener and provider transport are injected
synthetically. It verifies entry inert, explicit approval/Open (valid
early nonce before Open cannot exchange), exact selected chat and
one synthetic token/read request, backend100/UI50 literal projection,
stale exact ticket/owner/world/provider switch cleanup, unmodified
config, and no secret, private identifiers, config path, authorization
URL, PKCE state/challenge/verifier or token in DOM/public renderer
calls/results. Independent **46/46** relevant tests passed and root
30/30 bridge/map combination. This is not native Electron IPC/browser
operation, actual account consent or live Google traffic. The previously
verified real local loopback TCP tests used synthetic exchange separately.

### Actual opt-in local-only HTTP relay transport
The [Kick local HTTP adapter](../multiverse/KICK_LOCAL_HTTP_RELAY.md)
uses the existing signed scoped relay, explicitly approved IPv4
127.0.0.1 ephemeral bind, exact configured route and local peer/Host,
strict POST framing and bounded parser/headers/body/sockets/time. Generic
bodyless responses expose no text, IDs or secret; privileged selected
owner drain remains in-process. Actual independent40/40 source/loopback
tests include real localhost synthetic-RSA signed requests, duplicate
and malformed framing rejection, actual clean stop. Initial tests
reproduced misleading shutdown if close threw; corrected status retains
actual listener, binding and tracked sockets until observed close and
reports sticky cleanup failure. Real Node same-turn start→stop now
defers close until late binding resolves, never admits requests after
stop, and does not falsely fail clean resolution. A genuinely unresolved
binding triggers bounded deadline and sticky failure. Root40/40 passed
with opt-in local TCP synthetic fixtures. No public listener, external
relay proxy, real key/account or live Kick traffic was attempted.
Production public TLS/route mapping and provider signup require separately
approved deployment and correct scope.

### Independently repeated Linux portable rehearsal (2026-12-25 UTC)

The exact staged local source `46a186af4b36ec462b4279f80e98f287c3416c63`
(tree `98aa5c9594f76e410bb0ad94a0671b9f5f13b6a7`, corresponding
remote staging commit `3f5e1e1ed195d5d3ae98c287a65a81f186f46057`)
was independently archived twice with the pinned Electron distribution
and the locked `ws` dependency. The Linux x64 portable archives were
byte-identical: 126,318,962 bytes, SHA-256
`0ddc71002537d4120cf3458367af272c9476b0d829d17f23f54e2583f760f9e8`.
Both pristine moved extracts passed all 271 manifest entries; each
included exactly 19 pinned `ws` runtime files, without test files or
development dependencies. See [staged release evidence](../STAGED_RELEASE_CHECK.md).

Both shipped Electron 45.6.1 / Node 24.23.0 runtimes executed a separate
test copy of the real bundled source with test-only fixtures. Each passed
128 of 131 selected tests with three opt-in local loopback skips; a
second explicit loopback-only run passed all 13 (eight overlapping
tests). Thus 133 distinct tests passed in each package, including actual
local IPv4 parser/callback/listener/close fixtures with synthetic auth,
the YouTube and Twitch Station-to-manager paths, Kick relay and the
Curtain Council/Archivist. This is bundled-runtime evidence, not actual
GUI interaction, live platform consent, external provider traffic,
public relay deployment or a stable release.

The combined source checkout `4ad9e39798b8a77a0babb267a075d2618844a063`
(tree `1053bd84cceda28136254adf70563679b87ed806`) ran its full Node
suite: 828 tests, 805 passed, 19 failed on the unchanged restricted-host
Discord AF_UNIX listen EPERM, and four skips (three opt-in socket
fixtures separately passed, one Windows-only fixture). The actual local
offline CORE rehearsal exited 0. The full source suite did not pass;
no failing gate was suppressed or made optional.

### Kick app authentication and provider public-key foundation

[App authorization and key retrieval](../multiverse/KICK_APP_AUTH.md)
adds disabled-by-default, explicit, bounded official fixed HTTPS
client-credentials exchange followed by exact app-kind active client
and empty-scope introspection. The public RSA key retrieval is separate
and credential-free. Neither automatically creates subscriptions,
installs a key, sends messages or exposes a listener. It uses the
existing privileged callback boundary, not a renderer credential store.

Independent immutable review of initial author commit
`eb89dead2879ac15d55b8f19aad4f40f812d7025` reproduced malformed
RSA e=1 and e=2 acceptance despite canonical key shape. The corrected
author commit `22233e9e0d83dccc58f72ced189f6d38f1d3d051` (tree
`6625068a73869d6830a3ac0bd77497447b3ad91e`) uses one strict
validator at both public key retrieval and actual webhook verification:
conservative exponent 65537, canonical unsigned modulus, odd modulus,
2048–8192 exact bits and canonical source SPKI. Independent exact archive
49/49 tests passed with opt-in actual local-only synthetic HTTP including
malformed exponent/even modulus/noncanonical encoding, genuine generated
RSA signature, rotation fingerprint and bounded listener cancellation.
Root integrated focused 46 passed, 3 opt-in local skipped, 0 failed.

No real app client credentials, external network call, registration,
public relay, provider-issued key, live auth, live subscription or
native graphical session has been exercised. The strict local exponent
policy may need review against a future genuine provider rotation.

After integrating the reviewed key boundary, the exact combined checkout
`cfaf16b9e6dba0b13e55be0417dc2ae3fab0a393` (tree
`69d065a6ef02c61ede9e05511aacc1376167a12d`) ran the official
`npm test`: 837 tests, 814 passed, 19 unchanged Discord AF_UNIX
listen EPERM failures, four skips (three explicit loopback fixtures
passed independently and one Windows-only check). `npm run rehearse`
exited 0. The complete source suite remains ungreen on this host.

### Staged privileged Kick reader lifecycle

The [coordinator foundation](../multiverse/KICK_READER_COORDINATOR.md)
composes the independently reviewed authentication/key retrieval, inert
IPv4 relay and exact app subscription controls. Its first stage prepares
an authorized scope and binds only an inert ephemeral loopback endpoint;
all intake remains refused. A second separately approved operator
attestation of existing authorized webhook forwarding and exact cleanup
consent permits an exact scoped subscription create. Only a verified
receipt activates the route. The state is **awaiting delivery** until
a verified signed event is actually drained. The attestation is not
proof an external relay is reachable. Stop shuts local intake first;
same-token exact verified-ID deletion is attempted at most once with
the required remaining lifetime. Ambiguous creation, expiry or
unverified cleanup is explicitly sticky rather than retried/guessed.

Original author commit `908ec3f765a3d6ddcad715b89f5f2e36ea60872c`
passed independent 56/56, including real localhost synthetic signed
HTTP, activation while a socket was held and overlapping Stop with
one exact held DELETE. Independent resource testing exposed a
547.39 ms synchronous bounded 128-message drain on that host.
The corrected author commit `c5363ed8ead681235cc0364d4efdb24f6b6c84ea`
(tree `4740cb99b1501521f2fbc6a64f6d49df66c43e93`) uses the
audited rolling prefilter with keyed exact HMAC, max 64 candidate
confirmations across the entire batch, no raw retained secret and
fail-closed collision exhaustion. Independent exact **58/58** passed
including actual opt-in local signed traffic. Original independent
128×496-char ordinary workload now took 4.75 ms vs 547.39 ms
on that host; separate fixture ordinary 2.87 ms, collision-heavy
0.76 ms. These are local synthetic Node measurements, not UI FPS
or device-wide performance. Raw/mixed/selective/double-encoded
reflection, real credential refusal, ordinary noncandidate allowance,
preactivation sockets and once-only concurrent DELETE remained proven.

Integrated combined source `1480323c0187a10c3c45b9e77259e27c3f0714ef`
has the exact same runtime tree; initial ordinary root focused 54 passed,
four explicit local opt-in skipped, zero failed. This does not yet
provide a native configuration chooser, desktop IPC or viewer.
No actual Kick app, provider key/login, public forwarding endpoint,
live subscription, account credentials or public deployment was used.

On the exact integrated coordinator tree
`4740cb99b1501521f2fbc6a64f6d49df66c43e93` (combined commit
`1480323c0187a10c3c45b9e77259e27c3f0714ef`), official
`npm test` reported 846 tests: 822 passed, 19 failed with the
same restricted-host Discord AF_UNIX listen EPERM, five skips
(four local opt-in cases verified by the independent 58/58 run and
one Windows-only cancellation fixture). `npm run rehearse` exited 0.
This is not a full green suite and does not replace the native gates.

### Explicit side-by-side dual Broadcast workspace

The [Broadcast viewer](BROADCAST_DISTRICT.md) now has opt-in dual
Twitch + YouTube mode. Both independently authorized provider sessions
can coexist; each retains its own chronological latest-50 literal
receipt list, explicit controls and visibility filter. Default remains
one inert Twitch panel. No cross-provider aggregation, sorting of
combined data, derived metrics, export or storage. YouTube policy
E.2/E.4/F.2 is documented as a conservative separate attribution
decision, not formal platform approval. Neither panel automatically
authenticates, opens, polls, drains or adopts a reported ticket.

Independent review first reproduced two real manager/DOM lifecycle
races: a competing provider cleanup failure during a native approval
and an unverified pending Stop rejected after detach. Repaired via
pure exact-scope/same-owner checks before and after native consent,
picker/browser, and callback exchange, independent manager guards,
and at most one exact detached cleanup retry only for unverified Stop.
A further independent delayed YouTube server.close failure exposed
premature manager disposal. Final fix retains closure pending until
the actual server callback/close-before-bind settles; bounded deadline
is sticky failure, and prior failure is not cleared by late success.
A failed or pending foreign provider does not grant new authorization
and no observation cancels a foreign session.

Final author `9db4cdf5b3e67d412cf303ce63b684b52d754c4c`
(tree `d8917b343ea0380029c5115a5279a1a4fd9a8e9c`):
independent exact frozen-source 100/100 focused, 14/14 actual local
TCP synthetic, and five independent edge probes. Confirmed actual
dual manager synthetic simultaneous sessions, explicit consent,
late prompt/picker/open/callback failure, exact provider cleanup
retry, delayed close success/error/deadline, and real stop before bind.
No live authorization, account credentials, native graphical prompts,
external OAuth, actual live chat or public deployment occurred.

Root exact integrated combined `e4f2e2a51d1d1e3235676faee12034f7d12118f8`
(tree `eb14649f9196218c3ca4e258c64d724427cce49d`) focused 96/96;
official full `npm test` 858 total, 834 pass, 19 unchanged
restricted-host Discord AF_UNIX EPERM failures and five skips
(four opt-in local fixtures separately verified and one Windows-only).
Offline CORE `npm run rehearse` exited 0. Full suite is not green.
The focused branch preserves its existing stylesheet and appends the
exact reviewed independent-column CSS, rather than adding unrelated
Arrival cinematic source. A native UI or release gate remains separate.

### Privileged Kick desktop manager (not yet wired)

The [Kick desktop session seam](../multiverse/KICK_DESKTOP_SESSION.md)
accepts only explicit public scope identifiers and two distinct
native approval callbacks with an owner-selected strict bounded regular
JSON file, not raw renderer credentials. It binds exact current
organization/world instance/owner identity, and never exposes native
configuration path, route URL, private ticket, provider subscription ID
or credential fields. The second confirmation is native-only and
requires the operator to attest already-authorized forwarding and
exact cleanup. Scope changes/late callbacks stop the exact owned
session; pending/failed cleanup blocks replacement. A reported
receiving state requires a signed verified owner-drained message.

Independent review initially reproduced raw/encoded literal reflections
of the native-only local URL, selected configuration path and private
subscription ID; a correlated synthetic credential also matched a
public fixed failure label. Corrected author commit
`ad30114f4bac756c9a1eb4ed9faf71b18b2737b0` (tree
`6e2579bee3b17340293b66530582bba6e4298937`) rejects all known
native-only reference reflections, including mixed/selective/double
percent escapes and Unicode paths; fixed public label correlation is
refused before provider authorization. Both scoped manager and
coordinator use bounded ephemeral keyed fingerprints, max six values
and 64 candidate confirmations per boundary per full queue, no raw
credential/path retention and wipe on terminal release. Independent
immutable **82/82** included actual local-only synthetic signed TCP,
exact DELETE and stale/cleanup fixtures, plus 300 randomized Unicode
path/encoded/adjoining malformed/noncandidate and post-clear probes.
Combined 128×496 signed-row drain 13.31 ms on local Linux. This is
local synthetic correctness/performance, not a native UI/device timing.

Root integrated combined `d2259fd8f9a0dc59f4ee585cb4b02546a75b7876`
(tree `03fc4a1768a5d43bbd8223b2d8345407f8f82923`) initial selected
80 tests 75 pass, five opt-in local skips, zero failed. Official full
`npm test` 882 total, 857 pass, 19 unchanged restricted-host Discord
AF_UNIX EPERM failures and six skips (five local opt-ins separately
verified, one Windows-only). `npm run rehearse` exited 0. Native
platform-specific reparse/mount behavior, native file chooser/IPC,
actual account, registered webhook forwarding and provider live traffic
remain unverified. No real credentials, external endpoint or deployment
was used. This seam requires separate native main/preload/renderer
integration; it is not an available live Kick UI.

### Standalone local OBS Browser Source

[The local capability overlay](OBS_OVERLAY_SOURCE.md) is an opt-in
privileged reader-status source, not an automatically configured OBS
scene or a public relay. It serves a fixed title and explicitly selected
independent provider connection-state enums only through an ephemeral
127.0.0.1 path, not broadcast status, chat text, provider/account IDs,
private project data, credentials, aggregates or arbitrary user text.
Exact Host/peer/path/bodyless GET, strict CSP, no-store/no-referrer,
bounded request rate/socket/time, stale projections become unknown,
and exact local close evidence governs pending/sticky cleanup. Loopback
is not authentication against other local processes that know the URL;
operator should not disclose or retain it in a public scene.

The initial independent review reproduced stale rendered data after
pagehide and continuing interval/late response. Corrected author
`2470bb86d50af5df6d9aac0c26e60b5a949c1855` (tree
`1d94e7bdba2c3196b5193833d1b0d6fc37197fce`) closes the actual
served script generation, clears the timer, aborts/cancels pending
fetch/reader, prevents late repaint, fails closed on malformed or
unavailable response and copies at most 256 bytes through a bounded
stream before fatal UTF-8/strict schema checks. Independent 11/11
combined source and real local HTTP/served JavaScript tests plus
4/4 independent adversarial probes (including late pagehide,
streaming length/UTF8, stale scope and actual shutdown) passed.
The 256-byte bound is on the application buffer, not browser network
internals. A hostile local process replacing a reused port remains
outside this local capability trust model. Never infer active actual
OBS connection or published stream.

No native Electron UI, OBS/CEF process, actual local viewer consent,
provider account, public OBS content or online publishing was tested.
The isolated module requires a separate reviewed desktop manager and
explicit owner reveal of the capability URL to an intended local source.

Root integrated combined `7f46ef515bfe6edbd680812c4c30eb238a13a023`
(tree `235474f1bc5b25c1a5e539eec7231a0b0e1ce80d`) standalone
OBS focused 4/4; official full `npm test` 886 total, 861 passed,
19 unchanged restricted-host Discord AF_UNIX EPERM and six skips
(five separately verified local-only opt-in and one Windows-only).
Offline CORE `npm run rehearse` exited 0. This is not fully green
or native release validation.

Actual independent [current dual Broadcast/Kick Linux portable rehearsal](../STAGED_RELEASE_CHECK.md)
from exact staged `c76bd61484fd5aa61a07c28743bd0beb4091317d`
produced two identical 126333992-byte archives, 279 verified manifest
entries each, and 186/186 distinct bundled-runtime tests in each
(eight actual localhost-only TCP fixtures, no skips). No OBS or native
Kick viewer in this exact source; no live provider or GUI.
Latest staged source itself, local `8f8a1c6ae2ce73d3fbc30073ce71d09404409228`
(tree `e764ea0b1ba933b8ff01501f64ccd53975e015bb`, remote
`dc787e4cc169273083399fbf690f130ee48436aa`) official source
`npm test` 877 total, 852 passed, 19 unchanged Discord AF_UNIX
listen EPERM and six skips; offline CORE rehearsal exit 0.
The intentionally broader combined checkout includes separate
Arrival/core work; do not conflate its 886-test count with this
focused staging tree or claim a green full suite.

### Privileged OBS desktop session seam

[The local owner/session manager](OBS_DESKTOP_SESSION.md) binds exact
organization/world instance/window owner, separately approves start
and native capability reveal, and returns only an opaque local manager
ticket and bounded status to a renderer. Native reveal callback gets
a one-use, scope-checked capability accessor; it can be consumed only
synchronously before that invocation returns, never by a later
microtask/async continuation. The trusted native callback must use it
immediately for an explicit native display/copy. Once consumed, the
privileged raw URL cannot be revoked from that trusted caller.
No URL is in general renderer status, logs, or persistent state.
A selected pure local provider observation refreshes only approved
fixed status fields every five seconds, invalid/unavailable becomes
unknown; no provider reads/requests are initiated. Exact Stop/clear,
foreign world/owner and stale callback prevent further publication;
pending/failure status stays truthful.

The first independent exact source review reproduced deferred
same-scope capability access after native callback return.
Corrected author `168fc6b0ad69165abc166a4aefc5f4f4412dbf65`
(tree `0f86c5f1d23bb0ac9db225d69d0147bd69f930e4`) revokes
inside synchronous try/finally before awaiting return. Independent
14/14 checked-in source/manager/native local tests and 2/2 extra
actual-localhost probes passed, including microtask/async/thenable
deferred refusal, synchronous one-use, owner swap/Stop during callback,
exact old endpoint closure, distinct new owner capability, scope
replacement halfway through observation suppressing later provider,
unknown fallback and no renderer/private URL. No actual clipboard,
OBS, native graphical UI, provider account or publication.
Main/preload/UI integration remains a distinct dependency.

Exact combined integrated `c50ff959fd439be8f43541dd3032fe20a8909891`
(tree `0f86c5f1d23bb0ac9db225d69d0147bd69f930e4`) root
selected OBS source+manager 8/8. Official full `npm test` 890,
865 passed, 19 unchanged restricted-host Discord AF_UNIX EPERM,
six skips (five explicit local opt-ins independently passed and one
Windows-only). Offline CORE rehearsal exited 0. This is not an
all-green full/native release validation.

### Native Kick viewer and bounded exit source

The reviewed [Kick desktop session](../multiverse/KICK_DESKTOP_SESSION.md)
now has an actual Electron main/Station route with fixed action surface,
cancel-default native registered JSON chooser after consent, and second
native-only exact forwarding/cleanup attestation. The renderer has
separate explicit Prepare, Subscribe, Status, Drain and Stop controls,
unknown queue count when not actually measured, bounded latest-50
literal messages, no automatic approval or adoption. Kick is exclusive
against an active/retiring/failed Twitch or YouTube session in this
first integration; existing independent dual Twitch/YouTube remains.
It does not connect all three simultaneously yet. Existing scope/owner,
private reference reflection and no privileged viewer commands remain.

The first native author candidate `6e6a44bfa7b523894fa11beb94ac162061a2035b`
passed independent185/185 but an actual helper lifecycle probe showed
a new Begin could be accepted during delayed application exit after
the quit latch was approved, then skip its own cleanup wait.
The corrected exact author `186c933aaa2c833fe5f465c962cc339291e64eb4`
(tree `cde61d661cafeb97ed0ea169925ec32044a350d3`) locks every new
provider authorization before any slot/native prompt throughout
normal closing/allowed continuation; only explicit owner cancel of
uncertain quit unlocks. Before/will-quit checks pure aggregate
cleanup evidence, newly worsened evidence cannot inherit prior
approval, and pending late consent is invalidated. Existing Twitch
logical generation/authority invalidation is not observed physical
WS close. YouTube callback and Kick local/remote cleanup use truthful
pending/sticky flags; bounded 10-second normal wait and cancel-default
uncertain exit warning, forced exit remains unverified.

Independent immutable **187/187** focused tests passed, including
opt-in actual localhost Station DOM→real Kick manager/coordinator→TCP,
preactivation 400, synthetic verified subscription then signed 204,
exact synthetic DELETE, literal guard, actual scope teardown,
all provider guard/cleanup and replay. Independent original quit
race now re-enters cleanup wait instead of inheriting prior approval.
Native dialog/chooser/window and provider responses were injected
fixtures, not actual GUI/live accounts. No public webhook or actual
credential/recorded streaming account accessed. New real-world
authorization and verified public forwarding remain prerequisites.

Root current broader combined `d8498b1f69d119706fd852b5ecc1d2d67e3c0769`
(tree `73bdf06e0c845e5732859a57f36ace09b455de71`) with City v10 and
native Kick ran official `npm test`: 900 total, 875 passed, 19
unchanged restricted-host Discord AF_UNIX EPERM failures and six skips
(five explicit real local opt-ins separately verified and one
Windows-only). Offline CORE rehearsal exit0. Full suite not entirely
green; native/public release evidence still required.

### Actual native OBS Station source wiring

The local [OBS desktop manager](OBS_DESKTOP_SESSION.md) now has
a conventional Station Broadcast panel alongside the independent
provider views. Explicit provider checkbox selection and separate
native-approved start, status/claim, exact stop and native
clipboard-copy approval are available. Only the trusted native
callback synchronously consumes a one-use exact-scope capability
and writes the clipboard after separate consent; no URL is returned
to renderer. Switching chat view does not silently switch overlay
scope. Provider state is a pure selected local observation only,
not a provider request or channel broadcast/viewer metric.

Initial independent source review identified an old three-service
static test regression, a scope observation that mutated the old
local listener, and stale YouTube reader status when wall clock
froze. Corrected final author
`4bd3047fdfa08390cac924c19bf554d09f0c7219` (tree
`5754dadeeaf3894781faccf16b44d83bebf27061`) covers all four
components in clear/quit exact static tests; OBS shutdown observation
uses a pure overlay snapshot and never clears another listener
as a side effect. YouTube Connected requires an actual successful
verified read and both validated wall and monotonic receipt clocks
within 60 seconds, no rollback or invalid/unknown clocks.
No additional provider request is initiated by this observation.
Twitch and Kick use actual verified reader/generation status,
not assumed channel streaming. Overlay source is explicitly local
and provider states separate; no private project/credential/chat data.

Independent immutable **203/203** focused including actual localhost
Station with injected native clipboard/consent, original three
defects corrected, all previous provider/guard/cleanup and synchronous
URL access/quit barriers. Independent actual synthetic YouTube wire
one-poll probe checks frozen wall >60s elapsed, future wall >60s,
wall and monotonic rollback all unknown; no extra provider requests.
Root combined local selected tests 45/45. No actual desktop native
clipboard/dialog, OBS/CEF application, live account or external
provider/publication. Native Release/OBS real-world validation
remain independent gates.

Root exact combined `b0b384eb02e1f80a128d5d1dcaebd907afede047`
(tree `5754dadeeaf3894781faccf16b44d83bebf27061`) official
`npm test` 901 total, 876 passed, 19 unchanged restricted-host
Discord AF_UNIX EPERM failures, six skips (five local opt-in
fixtures independently passed, one Windows-only). Offline CORE
`npm run rehearse` exited 0. No full suite green or native
release claim.

Latest independently repeated [native Kick/OBS Station Linux portable
evidence](../STAGED_RELEASE_CHECK.md), exact staged
`5f341873e5323e7140ef0a6da1f7188df054e73c` / tree
`aa57a57c4b5df4546a975d2591b473e564279416`: two identical
126351730-byte archives, 286 verified files each, 213/213 distinct
actual bundled runtime tests per archive, 15 actual localhost-only
cases and no skip/fail. The exact scope includes native source
Station controls via injected native consent/clipboard, not actual
native graphical interaction or real streaming accounts.

### Owner-reviewed community cosmetic proposal foundation

The [community review controller](../multiverse/CURTAIN_COMMUNITY_REVIEW.md)
reuses the existing exact viewer command gate. It is off by default,
requires explicit owner-scoped allowlist and a trusted normalized
provider/channel/session event, accepts only post-enable receipt,
pseudonymizes viewer/message IDs with ephemeral keyed HMAC and does
not retain raw text/IDs. Bounded queue of three proposals/30 seconds,
exact opaque previously viewed proposal approve/reject and fixed
local cosmetic effect enum only. No arbitrary command, callback,
model, tool, file, network or privileged execution. Reset/Stop
clear immediately; foreign/stale scope or clock failure ends lane.
One process lane, bounded128 used-session fingerprints, no
same-session replay reset. Actual visual effects/adapter/UI are
not yet wired by this core slice.

Initial independent review reproduced a real four-second effect
persisting under frozen wall clock and the lack of a maximum
review session lifetime. Corrected exact
`df01b2ca8e1ccabd4d3b1d33ed647223df7ed59d` (tree
`76b06689d4b5b3dccc40b709d4d71140b1737fef`) uses validated
wall+monotonic deadlines for proposal/effect/session, expires
on either and clears on rollback/failure, limits review to 15
minutes from explicit enable, caps each effect by session
remainder. Gate replay/cooldown uses monotonic elapsed, forward
wall jump cannot purge replay early; projected wall plus actual
wall bounds receipt age. Independent exact **22/22** passed,
including actual 4059 ms frozen-wall dance expiry, dual-clock queue/
effect/session and clock failure, process cap and exact viewed
approval. Future rendering must independently enforce monotonic
expiry with bounded fresh observation or turn effect off; never
extend based on refresh. No actual chat/live account, renderer
or privileged action executed during tests.

Root integrated `64dd5d6520a1afb84933faf1fed62613e5b04746`
(tree `9ab006a29c65723981812b2bace325b3afb60349`), exact
focused22/22, official full `npm test` 916 total, 891 passed,
19 unchanged restricted-host Discord AF_UNIX EPERM failures and
six skips (five explicit local opt-ins separately tested and
one Windows-only). Offline CORE rehearsal exit0. Not all green
and not a live/graphical/release claim.

### The Broadcaster: bounded Twitch-only draft preparation

The [Twitch local review preparation](TWITCH_BROADCASTER_REVIEW.md)
is an explicit owner-selected local buffered-message sample, not
a model invocation, provider polling, automatic moderation, or
publishing. It identifies exact literal question candidates and
repeated explicit suggestion phrases, with local selected-row
indices, UTC receipt span and sample counts only; no unique viewer
counts, audience metrics, cross-provider aggregation or inferred
facts. It prepares bounded reviewable untrusted draft input for a
future separately approved no-tools AI summary. No private project
or memory, raw provider ID, arbitrary execution, persistence or
automatic clipboard. Future trusted manager must prove the rows
were actually selected from its originally validated Twitch buffer;
the pure function alone cannot attest that provenance.

Initial independent review reproduced a mutable input-scope/ticket
retarget inside a trusted callback. Corrected author
`1445cbbe9629d8f1f77df129d906909bd149f9bd`
(tree `c87d4be9b103382978e85ac830aa51fe6dd9d11a`) snapshots
validated scope/ticket and bounded literal rows before any callback,
checks exact fixed active scope before and after clock/grouping,
never rereads mutable selected rows after callbacks. Independent
5/5 original tests and callback-retarget/row replacement/accessor
probes, exact 32768 bytes versus +1, 15min versus +1ms, Unicode,
literal case-sensitive grouping and post-return isolation passed.
Root selected 5/5, no actual live account, provider traffic,
model inference, clipboard, persistence or publishing. Conventional
UI and future optional user-authorized provider summary are separate
steps; do not claim an autonomous Broadcaster AI agent from this
pure source preparation.

### Actual Twitch Station owner-reviewed contained cosmetic preview

The community controller now has an actual separately consented
Twitch-only Station route. Explicit fixed command allowlist, active
exact authorized broadcaster/read-as/current world and private
transport generation, cancel-default native approval. Only actual
normalized events from the existing owner-triggered Read drain
are ingested, never renderer text/IDs, no extra provider request.
Pre-enable buffered events, ordinary/hostile literal chat,
unselected commands, replay and cooldown remain refused. Owner
explicit Review then exact approve/reject/reset/stop; a fixed
contained static local card for lighting/mist/gesture only,
no global world effect, actual viewer avatar, player permission,
provider action, model, tool, file or shell. Local effect clears on
missed/stale bounded observation and independently expires by
clock; a suspended/blocked OS event loop can delay actual redraw,
not extend the authoritative local state. Pure observation does
not mark proposals reviewed.

Initial independent220/220 source review still reproduced fast
Twitch reconnect completed between observations, leaving an
old approved cosmetic state, and a disposed canceled Begin reply
stopping a newer explicit review on the same retained Twitch
ticket. Corrected author `5ff6fe2ba99e360906cb0b200120ba17ed2130af`
(tree `ae5dba207c2c2e6c20b2eabbff26175725138263`) allocates
a private increasing generation at an actual socket open and
invalidates old review/pending consent across handoff even if
no observation occurs. Ordinary read-only Twitch handoff keeps
same authorization and subscription, no extra provider calls;
a previously successful community review remains spent until
fresh authorized session. The detached late false result has
no cleanup authority; only exact genuinely enabled response is
stopped. Independent exact **223/223** focused incl actual synthetic
Station/manager/device/HTTPS/WSS, fast handoff and pending prompt,
newer review after canceled stale reply, no extra provider
authorization/subscription, prior OBS/dual/Kick/YT local fixtures
and scoped approval, literal/watchdog/rate/replay/clear.
No real Twitch account, native GUI, external publication or
actual global visual effect tested.

The independent Broadcaster source review above is integrated separately
in combined `719cade220a5e144b61c8058fc37f51cb7375991`
(tree `c87d4be9b103382978e85ac830aa51fe6dd9d11a`) full
`npm test` 921 total, 896 passed, 19 same restricted-host Discord
AF_UNIX EPERM and six skips; offline rehearsal exit0.

Root exact integrated community `94524e9b134c66d92d648ad8ba2d08b258753de0`
(tree `5ae712414467523cd698359244b1b4063dc09113`) official
`npm test` 926 total, 901 passed, 19 unchanged restricted-host
Discord AF_UNIX EPERM failures and six skips (five opt-in local
fixtures independently passed and one Windows-only). Offline
CORE rehearsal exit0; full suite remains ungreen and not a native
release gate result.

### Actual Station Broadcaster local sample review

The corrected native-source [Twitch Broadcaster review](TWITCH_BROADCASTER_REVIEW.md)
now opens from the Station, separately owner-approved for transient
sample collection. Only future actual manual Read drains of validated
Twitch literal text/UTC are eligible, never arbitrary renderer viewer
text/IDs, no extra provider poll. Bounded current sample latest50,
32 KiB/15min, exact opaque revision and selected row indices; another
drain invalidates the old revision, owner/world/transport generation,
stop/clear or lifecycle departure clears both sample and report.
Actual selected local extractive question/repeated suggestion
candidates and optional untrusted review draft are literal; no model
invocation, tools, automatic clipboard, stored chat, moderation or
publication. Native callback/owner consent source wiring tested with
injected prompts, not actual OS GUI/account.

Initial independent230/230 focused review still reproduced a real
privacy-retention defect under a frozen wall: a sixteen-minute-old
private selected sample remained viewable/preparable and could
survive display departure. Final author
`afb3ae76e4c13aa7ef40ae6736999ea9abb6a142` (tree
`14c7641ec2a004844ebfea053c09383ae306dc2e`) records private
trusted monotonic receipt sidecar at actual normalized queue
ingress, not at later manual drain, retains ordinary chat and
community normalized projection unchanged. Reject pre-aged/missing/
foreign generation, nonfinite/rollback clock, and expire the whole
private sample at earliest row wall/elapsed deadline via local
generation/slot/revision-bound timer even absent renderer UI;
stale timer cannot erase a newer approved sample. Independent
**231/231** actual local-only focused incl prior provider/community/
OBS/shutdown, plus independent real manager/wire frozen wall elapsed
16min, old queue rows omitted while ordinary Read retained, rollback,
old generation omitted after handoff with exactly three existing
HTTPS calls, stale timer new sample survived. No live/provider/
model/actual clipboard/native GUI or remote activity.

Root integrated combined `e5070286ebdbd89f83ce2eb0b7f4bec74ef66000`
(tree `e13b02c0f4e440d3255a27d25dce0ed1abc72687`) official
`npm test` 929 total, 904 passed, 19 unchanged restricted-host
Discord AF_UNIX EPERM, six skips (five opt-in local fixtures separately
tested and one Windows-only). Offline CORE rehearsal exit0. No
all-green full suite/native release claim.

Latest independently repeated [portable Electron regression evidence](../STAGED_RELEASE_CHECK.md)
from exact staged `083f4cae74e62d588d1f7c8b1da983a21964cb08` /
tree `2c3c81d998e9d95d83e162d55b0768ffb634b9bc` passed all
240/240 distinct real bundled-runtime selected tests per archive,
15 actual localhost synthetic cases, 291 file hashes, two identical
126364782-byte archives, no fail/skip. This Electron archive includes
actual City v10 registry only, not Godot engine or Blender GLB;
separate mounted Godot/Blender verification remains its own evidence.
Native graphical, actual live providers and public OBS remain untested.

### Standalone bounded Gemini advisory adapter

The [Gemini advisory adapter](GEMINI_ADVISORY_ADAPTER.md) is a
standalone provider-source foundation, not a current native model
choice or successful live request. It uses the documented fixed
Google v1beta generateContent HTTPS endpoint, exact model label
and named environment credential only after explicit exact scope
approval, one POST with credential header (never URL/query).
Bounded textual role map, no tools/retries/redirects/fallback,
requested output max, strict bounded response and completion/usage
validation. Thought parts/signatures and private credential
reflections are not projected. Actual usage is reported separately
or unknown, no price/bill inference.

Independent review initially reproduced microtask-starvation via
999999 empty chunks bypassing configured 1ms timeout. Final
author `b873f5c7846b08e13401b8a28478c32aeb6f5c86` (tree
`d5efc6096d1919c79b05d782473468a5ff014a5a`) refuses empty/
malformed chunks, caps 1024 nonempty chunks and verifies native
monotonic deadline before/after scope/key/fetch/read/projection,
remaining-time timer/rollback/nonfinite/late cancellation fail closed.
Independent exact **7/7** plus original-equivalent zero flood
(first read refused/canceled), frozen nonempty flood (1025th read
refused/canceled), forward/rollback clock, allowed dotted/tilde
credential header and exact encoded reflection refusal passed.
No actual API key, model, network, cost or provider registry/UI
integration. Future caller must bind unique active scope, per-request
informed transfer and spending consent, and validate live eligibility.

Gemini deadline defense-in-depth final author
`259fe51ac92b474c08028619c587b6fa86f583fd` (tree
`a623484775a01ba2dffa237e86e29962bdc40bfa`): independent native
Node hrtime in addition to injected/performance monotonic deadline,
both must remain valid and nonrollback. Exact8/8 independently
approved, actual synthetic frozen injected clock and within-cap
valid chunk delayed across microtask chain exceeded the approved
native elapsed deadline: refused and reader canceled once.
Root selected8/8. No real provider inference, credential or
billing validation.

### Strict no-tools local Dream Council advisory core

The [local advisory controller](../multiverse/CURTAIN_ADVISORY.md)
is separate from the existing saved disabled ordinary Council workflow
draft, which retains its original permissions. It reuses the existing
already-open Harness selected exact project, 2–4 eligible active
employee records and provider digests/config/employment revision,
exact organization/world instance/window owner and allowRun state,
bounded owner agenda and 2-minute one-use preview. Only fixed literal
loopback native Ollama route and explicitly labeled scripted fixture
are accepted here; no remote, worker or Claude Code auto-switch.
After separate explicit approval, at most four sequential one-shot
independent advisory requests; no prior reply context, no tools field,
task runner/delegation/memory/files/project history/permission write,
no synthesis or external action. Ollama official documented options
include `think:false`, requested `num_predict:256`; 1KiB accepted
answer/64KiB raw, 30-second per-call/120-second total budget, strict
response and usage with reported/estimated-visible/unknown/scripted
labels, no cost claim or private thinking. Loopback alone does not
prove local physical processing or privacy; no real inference tested.

Independent initial exact source review reproduced timer-starvation
empty/fragment floods and per-call deadline violation despite
overall budget; further frozen performance clock valid chunk chain
revealed an independent deadline requirement. Final author
`713f2693560ed183f340bdd81999ef18473a625c` (tree
`4dc934c0320c16e63f49032efee6653257ffc1b7`) uses actual
nonempty genuine byte views/1024 fragments, bounded copies and
native performance plus independent hrtime check before/after every
advisory read/parse/projection, rejects invalid/rollback. Controller
dual per-call and aggregate deadlines recheck actual scope/revision
before/after each reply and before next, abort/withhold on mismatch;
ignored-abort process lease retained until actual transport settles,
no hidden fallback/retry. Ordinary provider default options unchanged.
Independent **20/20 actual SQLite/synthetic advisory + 30/30 ordinary
Harness/foundation/Magnitude regressions**, plus direct empty flood
refused first read, fragment cap after1025, frozen performance microtask
late valid response refused/canceled at actual native elapsed, 31-second
first response no subsequent call. Author broader84/84.

No live installed model, account credentials, external inference,
native dialog/Station execution or billing validation. Native explicit
owner interface and remote adapter integration are separate work.

### Standalone direct Anthropic advisory provider

The [direct Anthropic adapter](../multiverse/ANTHROPIC_ADVISORY.md)
uses official documented developer workspace-scoped Bearer credential
named environment variable and pinned version 2026-10-21; not consumer
OAuth or organization-key workspace routing. Fixed HTTPS Messages
endpoint, one exact reviewed immutable no-tools request, bounded
role/system/text/max_tokens and response/usage, omit thinking,
reject tool parts, no fallback/redirect/retry/secret projection or
billing calculation. Source integration into the existing advisory
registry and native per-request external transfer/cost consent remain
required before actual use.

Independent initial probes found mixed-case split hex credential
reflection, zero/excess chunks and content length mismatch, late fetch
body cancellation and abort during credential read. Final author
`0a4f2fc238c18e04b5e2337c83faf6bd969d5b7c` (tree
`d59e01e7375a6613c9d835aafe49ba14a4b1f1fd`) uses strict
nonempty bounded chunks/actual declared byte match, credential
reflection raw/encoded/mixed-case, zero transport after pre-dispatch
cancel, late body cancellation, valid nonrollback independent
performance and native hrtime deadlines. Independent exact **13/13**
and original frozen-performance valid 4000-chunk late reply refused,
clock invalid/rollback and all earlier probes pass. No real credential,
model, network or paid request.

Root all three advisory families on exact combined
`428bbfeaf7fb6ba276dad912cf9073e1b0267a72` (tree
`b73bd53faa33557490c2685edadc9d981e491589`) 41/41 selected
tests. Official full `npm test` 970 total, 945 passed, 19
unchanged restricted-host Discord AF_UNIX EPERM failures and
six skips. Offline CORE rehearsal exit0. This is not a full
green native/release result and no live model inference occurred.

### Shared owner-reviewed advisory routing seam

[Routing source](ADVISORY_PROVIDER_ROUTE.md) now shares the existing local
Ollama/scripted, fixed Gemini and direct Anthropic no-tools adapters through
one immutable selected-profile request. Review returns a nonsecret
fingerprint. Any `run` attempt consumes that binding, even denial: stale,
malformed or canceled requests cannot be retried using the previous review.
Cloud routes additionally require explicit external consent and revalidate
scope before and after named key lookup and before output projection.
There is no automatic fallback, ordinary task execution or secret output.
Gemini also refuses common reversible credential representations in the
request and raw/assembled response. These bounded checks are not an
arbitrary obfuscation detector.

Independent reviewed author `c9dc73738727d03498f80c89b5086f234e4386f7`
(tree `26972a0a4cb9cd446865f5296a03436977316f4e`): **27/27** exact
router, Gemini and Anthropic cases, plus denial/reapproval with zero key
lookup or transport, seven common reversible split-output encoding probes,
and normal success. Root integrated exact tree and all four advisory
families **47/47** passed. No actual provider call, key, cost or native
selection is verified. This routing seam is not yet connected to the
Council's native multi-provider selection; future caller must abort on
actual scope/lifecycle changes rather than merely refusing stale output.

### Native local advisory-only Dream Council

The existing Electron Station and Curtain Archive now offer a distinct
[Advisory-only Council](../multiverse/CURTAIN_ADVISORY.md) alongside the
ordinary disabled workflow draft. The existing open Harness selects two
through four eligible active employees and their exact local provider/project
revision. Native Cancel-default consent returns only a five-second one-use,
scope-bound approval receipt. Actual execution requires a separate explicit
still-mounted panel dispatch using that receipt. No cloud profile can be
selected through this local Council. No task/tool/memory writes or automatic
synthesis, and scripted fixtures are labeled not AI.

Independent review of the initial implementation reproduced a detached
panel cancellation IPC failure that could dispatch on late native consent.
Corrected author `8ec3f894db65e3eb63b2c09b1e4facec08e545b3` (tree
`dccb223a68f4e5c792bd158512ec7b8e34522aa6`) uses two-phase approval,
wall/performance/native monotonic receipt expiry, exact lifecycle revalidation
and bounded same-ticket cancellation retries, preserving newer tickets.
Both one and two failed cancel IPCs with late affirmative consent now result
in zero dispatch calls. Unverified cleanup displays a Stop All warning;
already dispatched real work cannot be assumed to cancel or avoid a charge.
Author 156/156 broad, independent 35/35 including the original adversarial
Station fixtures; root source integration 35/35 on each of both branches.
Native GUI, installed model, actual provider or cost remain unverified.

### Persistent owner-authored Dream Journal (Electron)

The [Curtain Archive Dream Journal](CURTAIN_DREAM_JOURNAL.md) now opens
actual existing DreamNotes directly. Its explicit owner saves use the
same versioned Memory Archive SQLite records, not a parallel database or
separate private diary. Colony or project authorized agents can recall
saved notes; the UI discloses that before entry. Retrospective evidence
and unsaved reflections are not automatically copied or treated as tasks.

Corrected exact author `110d60a9077a127c7a2751932e326a5a5bfeb105`
(tree `489bfcccc4288714b51017373e0938022f0e9a44`): 10/10 independent
including real Station save/reopen/revision/scoped recall, detached old
Archive navigation refusal, delayed same-world read and cross-world save
acknowledgement (no stale repaint/focus/follow-on request). Root integrated
native local Council and Journal together; actual 18/18 selected tests
on both staging and combined trees. No native packaged UI or new private
storage claim, no automatic model/task/permission writes.

### Transient literal three-platform chat search

The existing Twitch, YouTube and Kick read-only provider-local feed now
supports an accessible literal case-insensitive search across that
provider's existing maximum 50 displayed messages. Search is bounded to
120 UTF-16 code units; invalid controls are refused; no regex or query
projection into external requests. Both independent Twitch/YouTube
columns preserve separate scopes and visibility. Clear, stop, terminal,
foreign scope or detach clears the local feed and filter; an already
explicitly requested same-scope drain may still display newly returned
messages after ordinary local Clear, unlike terminal/stop/detach.
No more provider requests, storage, export, analytics or model dispatch.

Independent `fade4463e82b18b0b85a89c92fe7e895e3473804` (tree
`0344eb0851b711305e55746d716d186af9ac94ba`) **58/58** actual Station
synthetic protocol/native localhost fixture tests, zero fail/skip.
Root integrated 32 pass, one opt-in skipped, zero fail in selected suite.
No live accounts, native keyboard/screen-reader validation, combined
chronological aggregation or real platform permissions are claimed.

### Standalone OpenAI advisory adapter

The [direct OpenAI source adapter](OPENAI_ADVISORY_ADAPTER.md) follows the
current documented fixed HTTPS Chat Completions API, exact selected
workspace owner/organization/current world scope and named API environment
key only after consuming exact separate external-data approval. No consumer
subscription assumption, automatic credential lookup, arbitrary endpoint,
redirect, fallback, retry, execution tools or task/memory write. Requests
are one reviewed two-message text-only completion with bounded requested
output tokens and `store:false` (not a zero-retention promise). Only one
visible response and separately provider-reported or unknown usage are
projected; no claim of cost or actual inference.

Corrected independently approved author `0ba9848f3c6d36151e6b36a7a7675c3b54ba5730`
(tree `7997c05f57e85b19e8732f7f0ee861ec1a7e20f0`) closes observed
spoofed typed-array byteLength size bypass, explicit private-trace reflection
and root/choice tool metadata; native clock, genuine buffer views,
strict terminal fragment and encoded split credential protections tested.
Independent **13/13** plus original malicious repros; root five advisory
families **60/60** selected synthetic/local fixtures. No live API/key,
account, billing or native provider selection tested, and shared routing
wiring is a separate source milestone.

### Actual repeated Linux portable runtime evidence (journal / search / Council source)

Staged GitHub source `5efd6c869729f5e9765e32c63820ee156e524161` and
local `02dfd022bec62cc83d9b0ecaaf62a243608da11e` have exact tree
`80fb6c9fea64dc95cbcada99ff2f99dcc9682644`. Two independently clean
`git archive` source checkouts, actual existing Linux packaging script,
pinned official Electron 45.6.1 distribution (whole ZIP SHA-256
`c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`,
72 runtime files compared), GNU tar fixed commit epoch 1798204946 and
`gzip -n -9` produced two byte-identical **124,475,840-byte** archives:
SHA-256 `564d12ca469d5cfb3c0a6027b5557a4ff851cebf4923c7ae6f00b208c9174219`.
Both gzip-tested, moved fresh extraction and actual portable verifier, plus
independent all-member bytes/hash/mode checks. 298 manifest members, 299
regular files including manifest, 289,903,581 extracted bytes; manifest
SHA-256 `b9554a3413dbb2e7e45dfcf52f1472f9e967b4796dd413bb5b92bda5d92f32cf`.

Both actual extracted bundled Electron45.6.1 / Node24.23.0
Run-As-Node runtimes passed **242/242** selected tests each, no skips or
failures (484 executions, not 484 distinct tests). Test-only exact source
fixtures and dev Linkedom linked after archive integrity verification;
runtime source and bundled `ws` dependency unchanged. Included actual
local TCP/HTTP opt-in fixtures, advisory routing, Council native synthetic
approval/detach, Journal SQLite and three provider feed search. Test
results checked directly; no skipped test reported as successful.
This is not native graphical launch, live authenticated inference, actual
platform account, installer/upgrade or other-OS evidence. Does not include
subsequent standalone OpenAI adapter source. Package format/metadata only
remains development evidence, not a public release.

Root later combined OpenAI source tree `7578a0e360bcd35d2cc7f48533742bf55ac371f2`
(local `16cf14371c35dfeb40485d1cf3e9854f2e2fb3b1`) official full suite
997 total, 972 passed, 19 unchanged restricted-host Discord AF_UNIX listen
EPERM, six skips. Offline CORE rehearsal exit0; no full-green native claim.

### OpenAI in the shared advisory route

Exact independently approved `ea2f8b134a893a4c18908ca85aea6b6987d27f6f`
(tree `6eb776c05e07b5ffbdc2cb976f5530d5c14ecc28`) adds only the explicit
fixed Direct OpenAI advisory profile to the existing one-use route. The
separate scope-bound nested adapter approval and external-data consent
remain necessary. A simultaneous second attempt on the same binding was
independently rejected before contacting the provider: exactly one fake
key lookup and one synthetic fixed request. Reported reasoning tokens are
a subset of output tokens, not added again; cost remains unknown.
Independent **43/43** router and direct adapters; root five advisory
families **63/63** selected. No actual keys, accounts, inference, or
native external provider configuration; local Council remains distinct
until explicit native cloud consent is integrated.

### Native separately approved OpenAI API Council source

Corrected independently approved author `4de8d95fc36250847bc21efb2ec22337e126bb06`
(tree `a0bff54438128638cff831eaf6ec7f9d8c3523b4`) extends the same actual
Station advisory-only Council with existing stored, explicitly remote,
canonical official `https://api.openai.com/v1` agent configurations only.
No arbitrary compatible endpoint or provider reconfiguration. Existing
model identifier and named credential reference must already be exactly
canonical, including compact persisted JSON; duplicate/whitespace/coerced
or unknown shapes refuse. Other ordinary provider normalization and local
Ollama/scripted advisory behavior remain unaffected.

A second native Cancel-default consent explicitly shows the agenda and
profession data sent to OpenAI and selected models, limits and potential
external cost (unknown), no assumption of consumer subscription access.
No credential value or environment-variable name shown. Late consent,
foreign/stale or canceled scope cannot dispatch; a separate exact
still-mounted action remains required. Actual external adapter goes through
the same one-use route, bounded process lease retained while ignored-abort
Fetch or response reader is still active. No fallback, tool execution,
project files/memory, task/workflow writes or automatic synthesis. Source
synthetic responses only, no real key or inference/charge.

Independent **76/76** including actual Station/SQLite consent and route;
separate raw SQLite probe rejects six noncanonical provider variants, valid
stored config still eligible. Root integrated local Council + OpenAI +
Journal and shared router on both source trees **55/55** each. Native GUI,
actual account/provider/price validation remain open. No external route is
automatically enabled; owner consent is explicitly required on each run.

Root prior combined source `a797f43028d0ebe4cd2bea9be10aff5f5b419cd4`
(tree `87fb55199810465b41614e3c2834a3be6f4a56ca`) official full suite
1000 total, 975 passed, 19 unchanged restricted-host Discord AF_UNIX listen
EPERM failures and six skips; offline CORE rehearsal exit0. Not a full
native acceptance pass. This is the previous tree, not this new cloud UI.

### Canonical stored provider mapping for direct advisory

[Mapping source](ADVISORY_PROFILE_MAPPING.md) reviewed independently at
`9abd1b7f94d5800a2f5a9276d75e27da65b0b0f1` (tree
`2232338928e7bb89b661c0b291dd47361aa65409`) maps only the three documented
canonical remote OpenAI-compatible base URLs (OpenAI, Gemini, Anthropic)
from existing exact five-field stored profiles to frozen narrow direct
advisory candidates. Official provider compatibility documentation and
existing stored slash normalization were independently confirmed. Raw
whitespace/alias/foreign model config/trailing slash/proxy/accessor and
wrong provider-specific key names refuse; no key lookup or network.
The original ordinary profile is unchanged. Mapping is not execution
approval, user permission, provider subscription or credential availability.
Independent **40/40** mapping and direct adapter tests, root **48/48**
mapping, shared route and direct adapters. Native Gemini/Anthropic Council
consent wiring still needs implementation and separate verification.

### Historical development blocker: mixed-provider secret isolation (corrected below)

Do not connect real credentials to this development branch's advisory
cloud feature yet. Independent review of the next mixed-provider source
(not staged or released) reproduced a synthetic cross-provider credential
reflection: an agenda/answer containing another selected provider's fake
key can evade the currently provider-local reflection check. No actual
credentials, network request or user data were involved. Corrective work was required to validate every selected bounded credential after final approved
still-mounted dispatch but before any provider request, then fail closed
on raw/common reversible selected-secret reflections across all outbound
prompts and visible results. No arbitrary key enumeration or persistence.
This risk may apply to multiple profiles within the existing cloud source
as well. Native external provider validation and public release remain
blocked until independent adversarial correction and native validation are verified. The source correction is recorded below.

### Corrected mixed OpenAI, Gemini and Anthropic native advisory Council

The independently approved corrected source
`bbaa3930f198bd9df4681a0d6e335d5b1404af86` (tree
`4e0c32ba29186189fe6734c8adf82e1d51f76b40`) supports existing exactly
canonical stored profiles through fixed direct adapters. One separate
native Cancel-default external approval lists every selected provider
recipient/model/profession and precise agenda, the potential unknown
charges and what leaves the computer; deny cancels the whole review.
Only the final still-mounted approved dispatch can read the exact bounded
selected credential names. Before any local or cloud request all selected
key values are privately preflighted, exact owner scope/revision and time
rechecked around each, and all prompts/labels/recipients/outgoing bodies
screened for each selected key and bounded common reversible encodings.
Only that participant's exact selected credential is supplied to its own
fixed adapter, never another model or normal output. Every visible answer
and cumulative answer projection is screened for cross-selected secret
reflection; fail closed, no fallback/retry. Ephemeral map cleared at
terminal; an already dispatched adapter may retain its own credential
until actual transport settles, so process lease still holds. No arbitrary
unselected secret enumeration or claim to detect arbitrary obfuscation.

Independent **90/90** exact; prior two real synthetic repros and raw,
base64, hex, single-literal-backslash Unicode/hex, percent and entity
encodings refused in first agenda or answer, split across answer fields,
invalid final key (even local-first) zero dispatch. Two same-provider
same-key participants read once and used correct own header/model;
distinct provider kinds with same key stop before transport. Root
**90/90** each on both integration trees. Original failure was synthetic;
no actual credential or network was involved. Source blocker corrected;
actual installed application, real provider/key access, policy/cost and
native graphical usage remain unverified. Development builds are not
stable and should not be trusted with live credentials until final
security and native validation.

### Archivist literal retrieval of authorized stored memory metadata

The [Curtain Archivist retrieval desk](CURTAIN_ARCHIVIST_RETRIEVAL.md)
uses the existing opened Harness SQLite with explicit colony or selected
project scope. Literal stored title/body substring search, maximum 20
rows; returns eligible titles/source/version/point-in-time citation
identity only, not raw body, result, source reference, private reasoning
or agent memory. An authored title can itself look path-shaped; it is
literal data, never a source reference or navigation. No semantic/model,
automatic agent execution, new database, network or writes.

Independent review reproduced a malformed reserved coaching source prefix
with tab/Unicode whitespace leaking existence via omitted/capped count.
Corrected exact author `7d3562785f6fc593e58bd1536cce37e805d1cd23` (tree
`e5f74fc04cfcaca615bc05cba9b612b387e25dcc`) excludes reserved namespace
before searching and counting using existing full whitespace normalization;
JS guard remains. Independent **22/22** actual SQLite/Station/Council,
all 25 JS trimStart whitespace variants checked for reserved title and body,
no records/omission/cap indistinguishable from absent query, ordinary valid
retrieval preserved. Root combined **25/25** on both trees including
current mixed Council/Journal. Current world/holder/late result guards;
no native packaged proof or semantic retrieval claim.

The narrow `curtain_archive-1` source criterion (existing actual task
evidence and scoped memory citations, no private model reasoning) is now
verified from the independently tested Archivist retrieval and existing
receipt route, not native/live/semantic approval. The manifest therefore
counts seven of 188 narrow criteria (3.72%), rather than the previous
six. Zero of 47 broader complete feature groups are marked verified;
criterion percentage is not an estimate of code or visual completion.

### Exact repeated Linux portable runtime after multi-cloud correction and Archivist

GitHub staged source `cc60210d3aea4ff7137c857e6901875c54cd6ebc` and local
`457ba4c30b33f294c96379887b2351519df94747` share exact tree
`749a00482a5121515e3d2f94214b9b30aa2310a0`. Independent two fresh
source extracts, actual existing Linux package builder and pinned official
Electron45.6.1 ZIP SHA `c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`
(72 runtime files rehashed, ws8.23.4 pinned), deterministic tar/gzip,
produced two matching archives of **124,488,504 bytes**. SHA-256
`71193da6c00bc7fb07673507a68c0a26c2fccf3d1c5e9c20a2c9d5894cd397cd`.
Each unrelated moved extraction verified 302 manifest members, 303 regular
files including manifest, 289,949,688 bytes total; checksum manifest
59,518 bytes SHA `2db5507b65e146b4ed53921dcb37ab4ec8166123655b6ffd2aa7574b12acb579`.
Both actual bundled Electron45.6.1/Node24.23.0 Run-As-Node **285/285**
selected tests, 570 total executions, no skips/fails and exit0 (no masking).
Explicit test-only source fixtures and dev Linkedom linked after archive
verification, no runtime source modification; actual opted-in local TCP/HTTP
fixtures, plus corrected multicloud preflight and Archivist. No model/key,
actual account, native GUI, installer, other OS or public release.

Root exact combined `b79ad32a8d14c2e344be2335749e14b5ae1f730f`
(tree `5f4626f2fc2a87cae5cf10dc649d763dfab475a8`) official full source
1023 total, 998 passed, 19 unchanged restricted-host Discord socket EPERM,
six skips, offline CORE rehearsal exit0. No full-green source/native claim.

Independent combined-runtime security review of exact `457ba4c` (same
runtime as source `cc60210d3aea4ff7137c857e6901875c54cd6ebc`): **112/112**
focused actual synthetic Station/SQLite tests, plus pending external
Council native consent held while navigating to the Curtain Archive and
Dream Journal. Late affirmative consent caused zero credential reads,
zero provider requests and no memory rows; the Journal remained mounted.
Existing opened-scope/reserved citation safeguards and packaged application
source allowlist checked, no user files or actual credentials scanned.
This is source/security regression evidence, not live provider clearance.

### Standalone local-only Council synthesis review seam

[Separate synthesis source](COUNCIL_SYNTHESIS_SOURCE.md) exact independently
approved `1c2d1e35e3d20418b216a2169eee4305efc7c2bb` (tree
`b74b819aa051d8948905914b61e1f0a0f01374e8`). Receives only trusted exact
prior visible source results selected by ID, current source/profile/scope
revision and a canonical local Ollama or labeled scripted provider, with
immutable reviewed exact transmitted texts and a warning local daemon may
relay even cloud-origin text. Separate one-use explicit local-data consent;
one bounded 30-second/256 requested token/1024 accepted byte no-tools call.
Only owner-selected literal answers and ordinals, no names/IDs/project
files/memory/fallback/execution. The output is suggestion, not verified
consensus or automatic follow-up. No new process lock: future native caller
must acquire the exact existing Council process lease and hold until
actual local transport settles. No live inference or source caller trust
by renderer content.

Independent **46/46** focused and actual held synthetic Fetch: source or
profile changes while in flight prevented projection and no early promise
release; only selected ordered literal answers sent. Root local seam+route
+Council **31/31**. Native UI/shared lease wiring is still open.

### Independent home infrastructure foundation: explicit Docker state counts

[Read-only local Docker source](LOCAL_DOCKER_INVENTORY.md) corrected
independent exact `e2950a03bb53326ef87797594a4ca9f27aaf3d81` (tree
`ffac9be6ca30c239b89411db2bf81c2bb132fa30`) supports only explicit trusted
Linux approval for one fixed local `/var/run/docker.sock` GET
`/containers/json?all=1`. No auto daemon detection, start/privilege,
remote endpoint, shell, arbitrary paths, credential lookup, mutation,
container names/env/labels or raw metadata. Final symlink/device/FIFO or
unexpected parent/changed inode refuses; trusted local host is still
required (not atomic inode-bound connection). One use, 3-second native
deadline, bounded framed body/header/counts and exact current scope.

Independent 11 pass/1 Unix fixture opt-out, actual disposable IPv4 parser
and post-frame suffix no reuse fixture, root same 11/1. Explicit disposable
Unix fixture bind denied with EPERM before any transport; no real Docker
daemon accessed. Node validates framed HTTP body; raw bytes after the
frame may be discarded, not strict whole-wire validation. One non-pooled
GET and Connection: close. Native Server Room consent/detach integration
remains separate; no Windows/mac support or actual container control.

### Native optional local Council synthesis

Independently approved author `8d5e90f28c74836e5e1f99e2868b8ced32ddddd8`
(tree `3ae888b3274b56986bd72b64d42bd90ef66abf9d`) connects the prior
source seam to actual Station completed result IDs (bounded two-minute
opaque source, profile/project/current owner scope), never renderer answer
text. Owner selects exact visible answers and an eligible configured local
Ollama or labeled scripted participant. Separate cancel-default native
approval shows exact selected answer data, local daemon relay and cost
warning; short one-use still-mounted dispatch and existing module
`processRun` execution lease prevent concurrent ordinary/synthesis work.
Cancellation/late stale results suppressed while actual ignored-abort
operation retains lease; 30s/256 requested tokens/1024 visible byte bound.
No prior raw credentials retained/re-read; bounded common encoded selected
credential fingerprints screen the synthesis input/output. No agenda,
files, memory/task writes, tools or automatic action; result is independent
suggestion, not verified consensus.

Independent **42/42** actual synthetic Station/SQLite/lease tests plus
five credential encoding variants withheld without reread. Author99/99
broader tests and 6/6 additional Stop All final. Root actual **64/64**
selected synthesis+mixed Council+Journal/Archivist+embedding seam on each
integration tree. Native graphical and live local model inference remain
unverified.

### Local embedding ranking source foundation

[Fixed local embedding review](LOCAL_EMBEDDING_REVIEW.md) corrected exact
`5b022dc07000e22cfb499e207f38b22ee1bda687` (tree
`c4532b3760332edd95e1ddb04274044e5dfef76f`) follows official Ollama
`/api/tags` and `/api/embed` through direct fixed loopback approved review.
Trusted caller must reread exact current allowed snippets/version/scope;
immutable one-use review shows exact bounded query and up to eight
snippets, local daemon may relay/log. Metadata-before+after verifies exact
installed local GGUF model tag and digest; one bounded embedding request,
no model pull/remote/autostart/fallback, actual finite normalized matching
dimensions/nonzero vectors and cosine ranking. Estimates only, not fact;
no raw vectors/bodies in result, storage or task execution.

Independent initial hostile Buffer length shadow caused uncaught error;
duplicate JSON model metadata/embedding fields could override conflicts,
and wrong fingerprint was reusable. Corrected strict genuine intrinsic
byte views + guarded callbacks, duplicate/escape-equivalent/depth checks;
consume every invocation. Independent **12/12** plus original malformed
probes now generic refusal (duplicate metadata no embed, duplicate vector
no score, spoofed chunk no crash, genuine subview score1). Author/root
combined **20/20** tests with existing real SQLite Archivist, no actual
HTTP/model or native semantic authority. Source-only until exact trusted
caller and shared model-review lease wiring validated.

### Actual native Server Room Docker counts source

Exact corrected independent `656c3d79a793ec7bdfa9bc41e48be9d369d6094e`
(tree `4c4d28dbe94be1de95bc803420b37e54d6e9f32b`) adds a Linux-only
Server Room explicit one-shot measurement. Native Cancel-default dialog
shows `/var/run/docker.sock`, `GET /containers/json?all=1`, three-second
cap, aggregate counts only/no commands. Native yes only prepares a short
scope-bound receipt; the actual current mounted trusted panel then needs
a separate explicit Measure click (no auto dispatch) before socket
preflight. Stop All, world/refresh/remount/window/quit and stale scope
clear results/reject. Counts validated both sides; unsupported/malformed
states show unavailable, never inferred. Actual native UI mount is not
privileged DOM attestation: a compromised same-world renderer holding a
genuinely user-approved receipt can dispatch only the exact one fixed
read within 30 seconds, never arbitrary command/endpoint/replay. This
residual is documented; actual normal detached lost-cleanup/late yes
produces zero automatic call.

Independent **47/47 executed** focused synthetic Station/consent/storage
regressions, three optional sockets skipped, zero fail. Root both integrated
branches 29 pass, one Unix fixture skipped, zero fail, actual disposable
IPv4 fixtures included; main JS syntax passed. No actual Docker daemon,
privileged access, native graphical interaction or other-platform support.

### Shared local model-review lease foundation

Corrected independently approved `579d845674bdaf380d9d40df5c40d938c7371fcb`
(tree `ae4f97bf0a059ce54bab43e4c1bb9668644eb4a5`) exposes a narrow trusted
internal review action using the same existing Council `processRun` lease,
not a second executor. Exact current owner/Harness scope, approved mounted
native caller and bounded 30s deadline required. Ordinary Council and
synthesis mutually exclude reviews; registered real transport/reader/
cleanup promises and actual callback must all settle before release, even
on abort or timeout. Cancellation/stale/late result withheld promptly,
no renderer/IPC/network/model path added.

Independent original delayed scope getter caused action invocation after
its deadline before refusing the result. Corrected both before and after
callback native clocks, exact slot and outer abort; independent **42/42**
plus 50ms sync block vs25ms at initial reservation/action/pre-egress and
reentrant cancel at all three positions, actual zero dispatch. Root **40/40**
selected mixed/ordinary/synthesis/lease after integration. Trusted future
caller still must register every underlying real operation and recheck
before egress; no live proof.

Root prior exact combined `deecf862b1bc2ee605c43591e6cc28ca24182d5e`
(tree `235f155bfa1b36dece19befe1ced538148bdfdc5`) official full suite
1061 total, 1033 passed, 19 unchanged restricted-host Discord AF_UNIX
EPERM failures and nine skips (additional Docker opt-ins); offline CORE
rehearsal exit0. No full-green or actual cross-platform release claim.

### Trusted inert Archivist semantic preparation

Corrected independently approved `86365c0d55d639a6583aa751f7bba54dc033687e`
(tree `b275eb45cae42e6aba8c4303bbb079275b386dc2`) reuses existing literal
candidate SQL and reserved filters/cap. Trusted exact current selected
IDs/version/hash only (up to eight, at most 2,000 UTF-8 byte excerpts),
not renderer body authority. Immutable native Cancel-default review shows
organization/world/project, destination/model/digest/dimensions and exact
JSON-quoted selected input strings; local relay/log warning. Prepared and
confirming lifetime maximum120s on nonrollback native clocks, receipt
maximum5s limited by original remaining time; clear scrubs stored references,
old native dialog may remain visible until closed but late yes cannot revive.

Independent original final scope callback cancel could report current true
for revoked slot. Corrected exact slot/phase rechecks after each trusted
callback/read/timer and native age after callback; old catch clears only its
own exact held slot. Independent **29/29** actual SQLite/Station/synthetic
and original cancel+replace preserves newer slot, cap eviction and original
deadline; root **29/29** combined. Deliberately inert no dispatch/IPC/model
network or writes; actual trusted native shared-lease binding still open.

### Exact repeated Linux portable runtime after synthesis and Docker source

Staged source `03c6a2571cc91291493442714492ca0fffa78705` and local
`92304c21f716fb19c69374ce125dda9603ff3d39` share exact tree
`78b2f8804866b4a4c730e3dd646f74de04268e35`. Two independent clean builds
using existing package builder, pinned Electron45.6.1 distribution
SHA-256 `c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`
all 72 runtime files independently rehashed, deterministic tar/gzip.
Both archives byte-identical 124,509,904 bytes SHA-256
`e76e00f7b732b30f05fa7dd511cc45664529cd099b329445a877126c589ccbe7`.
Each actual moved package all 309 manifest members independently
verified, 290,028,051 extracted bytes including manifest SHA-256
`027356173d2fcfacdd5f1ac33e877764fecc3887e46ec11063b1b1b12c758492`.

Actual bundled Electron45.6.1/Node24.23.0/SQLite3.54.1 Run-As-Node:
**337 tests total, 336 passed, one optional Unix socket fixture skipped**,
zero failed/canceled on each archive, including two actual disposable
IPv4 Docker fixture tests. Unix fixture has prior host EPERM before
transport; not counted as successful. Dev-only test fixtures after
integrity verification; no runtime source changed, actual process
exit not masked. No real Docker daemon, provider accounts, live keys,
model inference, native graphical/installer/physical or other OS claim.

### Actual native source Archivist semantic review

Corrected independently approved `7ee1e4f6f13cbd7f153fc3cf11a78c046ed9ee36`
(tree `d3a489b1e34cd3310203fc15392466cd74645fb0`) connects the prior
inert review to actual Station selected literal candidate IDs/version/hash,
explicit local installed model/tag/digest/dimensions/query, exact current
trusted snippet reread. Native Cancel-default dialog shows exact owner
organization and selected excerpt/query/model/destination/relay warning;
separate explicit still-mounted dispatch within five seconds and current
scope (zero metadata calls before). Fixed local metadata/embed/metadata,
shared existing process lease, real request/response/socket close tracked
before request (destroy/early reject alone cannot release). No fallback,
cloud/pull, persisted vectors, raw result body, tools, writes or automatic
execution. Actual cosine estimates labeled not verified relevance.

Independent initial foreign/stale literal query was rejected but revoked
newer valid semantic ticket before scope validation, and old rejected UI
consent could overwrite a newly prepared review. Corrected literal read
nonmutating (including valid older same-world read), exact owned ticket
retirement only; held identity/generation gates all late IPC/error/finally.
Final UI clears prior estimates immediately on query/model/selection edit
or new Prepare. Independent **44/44** actual Station/SQLite/synthetic and
disposable IPv4 fixtures including prior rejected search preserve receipt,
ignored socket close retains lease, late errors and stale estimates cleared.
Root integrated both source trees **49/49** selected. No installed provider,
actual embeddings/model/network to external, native GUI or paid validation.

Root exact combined tree `db81671aebfc905f5d47633bca960ae4c7ee6e14`
(local `a8b1a24058f8b317ea1250d08ca66264442eb59b`) official full
source suite after native semantic, Dream corridor and Electron layout
review: **1,081 total, 1,053 passed, 19 unchanged restricted-host Discord
AF_UNIX listen EPERM failures, nine skips**. Offline CORE rehearsal exit0.
Actual three-way layout source oracle passed 79 cases separately. This is
not a full native green result.

### Exact repeated portable runtime after semantic review and Electron parity

Staged source `b6cdf62723e000617af49a85cf14c0482b4508d3` and local
`df26b46d8f62410c63f98ac7e7af81cc72234200` share exact tree
`c2295b1eb17a4ee0edf0dbf371ad2bd0733b0997`. Independent two clean
source archives built with actual Linux package script, official pinned
Electron45.6.1 ZIP SHA `c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`
and all 72 runtime file hashes rechecked, ws8.23.4 pinned. Both actual
deterministic archives byte-identical, 124,517,048 bytes SHA-256
`b5cb691203512de10396b33fcd56437edc1e9e9cb6d3847d81e72f209221e71d`.
Moved extraction verified 310 manifest members /311 regular files including
manifest, 290,048,563 bytes extracted; checksum manifest61,213B SHA
`6b70000b812b06b2950c050613a96e28d5cd92301a32501d56d91cddf3be291d`.
Both actual bundled Electron45.6.1/Node24.23.0 Run-As-Node: **343 total,
342 passed, one known optional Unix socket fixture skipped**, zero fail
or canceled, direct process exit0. Actual native semantic source and
Retail renderer/layout tests plus TCP/loopback opt-ins passed. Added
explicit test-only fixtures and dev Linkedom after integrity verification,
no runtime source modifications. No actual graphical app, real model/key,
Docker daemon, account, other OS/physical device, installer or public
release claim.

### Separately scoped MCP actual resource usage read

[Resource usage MCP](RESOURCE_USAGE_MCP.md) corrected independently
approved `98099112480ec718da9a374e432f4db78d72ec24` (tree
`fdc539a27a166f89f5aa0b40646eb82b08e0dc58`) adds an explicit separate
stdio launch/grant for existing selected organization original-world
aggregate recorded resource usage; existing census/operations grants do
not authorize it. Fixed documented JSON-RPC/MCP protocol, exact empty
arguments, strict bounded UTF-8/duplicate frames, original-world storage
identity/read-only/query-only with permanent revoke on invalid or changed
scope. SQL projects only the five existing ledger fields, reuses actual
Treasury grouping/caps, distinct reported vs estimated token counts,
scripted/unknown/omitted, explicit cost unavailable, no identity/model/
raw prose/credentials/workspace/Runner or new DB.

Independent first malformed escaped NUL JSON key alias caused SQLite
JSON path to falsely count reported token fields. Corrected pre-projection
BLOB NUL key rejection; independent actual stdio fixture 45 malformed
variants unknown, one valid exact in2/out1, same DB bytes. Unread stdout
backpressure stops intake and bounded subprocess failure rather than
unbounded queue, independent actual 20,000 request pipe test. Independent
17/17 actual resource/census/operations and8/8 economy; root 17/17 actual
stdio. Existing read-side SQLite sidecar caveat, no actual user/provider
or externally connected client. Native connection test still separate.

### Approved temporary Twitch viewer cosmetic on local Electron mall map

Independent exact `4d5e4e053c20a7c5161d15410f5b47b2d9de3000` (tree
`58d024ca4183401e1ad1b1d2f67910aa974c5695`) extends existing Twitch
approved contained cosmetic preview with a separate explicit owner Show
on mall map action. Only the next existing verified observation can
apply one fixed static lights/mist/gesture CSS display overlay; approval
alone does nothing on the map. Visible label says cosmetic viewer
preview, not actual events. Pointer-safe, reduced motion/no animation,
no arbitrary classes/raw chat/provider request, world/agent/task/tool/
permissions/OBS/public effect or persistence. Exact route/owner epoch and
existing bounded watchdog; expiry/lost observation, reset, blur, hidden
page, Stop All before backend response, detach/world/scope handoff or
new lease clears immediately and no restoration.

Independent **40/40** actual Station synthetic Twitch/dual/review plus
real SQLite operational records unchanged, direct hidden/clear-epoch/old
release/revoke probe. Root integrated **24/24** each branch, including
new Retail/semantic routes. Actual CSS/DOM source only, not verified
native graphical appearance, live Twitch or broader real-world simulation.

### Narrow MCP default remote closure acceptance

Independent exact `524eeed` / staged `92e66d1c6ece3a18cbb93869b1f8f55f6319850c`
review verified scoped MCP transport is explicitly granted local stdio
only, no default remote listener. Fresh actual isolated HarnessHub/CLI/
Presence with synthetic interception observed zero listener/network/
provider/model calls; scoped stdio tests and existing explicit localhost
observer/worker/Broadcast fixtures pass. This is **not** a whole-app
configured startup or remote authentication gateway guarantee. Existing
explicit `harness serve` binds loopback control, optional CORE/crew
observer flags, previously approved persistent LAN workers/queued work/
configured Discord presence can resume. No real live service, remote
provider or native hardware validated. Disposable Unix test blocked by
host EPERM (not passed); IPv4 counterpart passed. Therefore only narrow
MCP-4 checked, other MCP gates remain false. Strict manifest now eight
of 188 (4.26%), zero of 47 broad feature groups; not code percentage.

### Bundled local resource MCP connection-client foundation

Independently corrected `839dea55e97ec626872712901ef21cef4973d42e`
(tree `a882cfc3cb001a5f773d539ea31c433329cd510d`) adds trusted one-shot
fixed bundled resource MCP test-client: existing explicitly selected
organization original-world scope (not active child), native current
owner/instance and storage identity, separate one-use 30s review before
fixed executable/script/args/minimal environment spawn. No arbitrary
server/command/path from renderer, remote/network, credential, new grant,
raw content or write. Strict bounded UTF-8/JSON-RPC initialized exact
sole tool/list and count result, no extra fields/trailing output,
clean actual process close before 3.5s read deadline. Cancel kills and
waits actual close (250ms forced termination if ignored), no automatic
retry or late stale result.

Independent initial blocked permission/scope callback allowed late child
spawn/tool or result; later reentrant owner changed during permission
callback. Corrected native temporal/abort checks after each callback and
fresh exact scope re-sampling after permission/identity, no speculative
retry. Independent **14/14** actual subprocess including two additional
actual owner mutation before egress and blocked first permission callback
zero spawn, prior ignored child waits actual close; root **29/29** resource
client and scoped stdio. No live user profile/external service; native
Server Room connection consent/dispatch UI still separate.

The narrow `viewer_events-2` source criterion is now verified for the
actual approved fixed local Electron map cosmetic consumer: independent
40/40 actual synthetic Station/SQLite and unchanged real operational
records, root24/24 each branch. No capability or private-data authority
is introduced. This is not live provider/native graphics, other worlds,
viewer avatars or polls verification. Strict criterion count is now
nine of 188 (4.79%), zero of 47 broad feature groups. Not code maturity.

Root exact combined source `03053b49768c119c3b226b241fc6e9ca77ad4f87`
(tree `0e94c3c2f7e828407ef3f95ab8b8068a65a5d717`) official full suite
**1,102 total, 1,074 passed, 19 unchanged restricted-host Discord
AF_UNIX EPERM failures and nine skips**. Offline CORE rehearsal exit0.
This includes viewer cosmetics, local resource MCP client and other
combined source, not full native release or live provider validation.

## Repeat exact Linux development package (25 Dec 2026, 15:02 UTC)

Two independent clean git archive builds of remote source cd09030b16309e0c0efc152fb78a3f98e4675482, local f87dcae793d2aaa0cb840a71e066d3e41c76e81d, tree e63cf79a26cd87cf7476e67e82cd7a28640e5c80, produced byte-identical 124,523,007-byte Linux x64 portable gzip archives, SHA-256 `37042b03862b05cdcc65dca490f3ac873719440e597c1ed825665d4ebb024ed5`. Pinned Electron 45.6.1 ZIP and all 72 runtime hashes verified; each fresh moved extraction contained 314 manifest members plus manifest, 290,076,418 bytes, manifest SHA `cb8aaf373d1e277b21685359c63f1aa127a11c7c02beaee95fee9c5b257c0e03`. Actual bundled Electron 45.6.1 Node 24.23.0 ran 379 tests in each extraction: 378 passed, zero failed, one optional Unix Docker socket test skipped. Real child resource-MCP stdio client, original-world scoped usage, disposable TCP fixtures, viewer-map fixed cosmetic effects and stale layout refusal passed. Root independently compared both archives and their hashes. This is a development package, not native GUI, physical-device, live account/model/daemon validation or a published release.

### Resource connection and private Twitch transport (source, 15:05 UTC)

Corrected Electron Server Room resource MCP UI `a659d3a8d272321c4a047084bf5d51bf629fafb5` independently passed 43 tests with one optional inaccessible Unix socket skip: fixed separately reviewed original-world local stdio child, native approval receipt, explicit dispatch, count-only result. Accepting a changed world/pause summary clears both Docker and MCP holders/displays synchronously before further await; pending approval and a completed delayed child response cannot repaint stale output, and tracked original-world cancel waits for actual child closure. This is actual synthetic Station/subprocess evidence, not native graphical consent or an actual user service.

Separate inert [private Twitch snapshot transport](TWITCH_PRIVATE_SNAPSHOT.md) corrected `60afa0b4f9e8870dfe6c8d8725976b78a829df77` independently passed 5/5 actual disposable loopback plus raw TCP framing checks. Exact copied 1–50 normalized literal messages, one short-lived local capability GET, no identity fields, no public OBS, no origin/referrer or replay, no logs or storage. Malicious reentrant Proxy inputs that previously revived the stopped listener now refuse before any reflective traps, accessors or bind; actual stop remains terminal. Native approval/receiver wiring and live provider validation are not implemented. Root combined focused tests in both integrated branches: 45 total, 44 pass, zero fail, one optional Unix Docker socket skip. No broader acceptance criterion or stable status changed.

### Longer Retail expeditions (source and mounted runtime, 25 December)

Original default 12 aisles remains unchanged. Independently reviewed `350aea3203b5c947f28c748ce9de7c07318b1213`, tree `43bf8782dcf83d3d3a886051ea5099e8fa111bb8`, adds explicit 24 or 48 aisle expedition length selections with the same seed, first 12 exact identities/geometry, three resident chunks and locked selection while active. Actual source full forward/reverse, east/west/side collision caps, far-end physical and conventional controls, small layouts, optional fictional story collection/clear, obstructed return and canceled fallback verified. Peak 220 descendants, 88 meshes, 32 shapes; nodes 1939→1939 and resources 25→25. Old default seed731 mesh SHA unchanged, restart and all six saved-only sharing stages pass. Independent reviewer observed x1407.52/1791.52 east cap and x1024.48 west cap. Author exported two independently clean, byte-identical 717,104-byte PCKs SHA-256 `2c1afeea7bf2a894b067ac2329e17733f274b30def66a71bfce5228ab5b5b771`; mounted all new 24/48 and original12 paths pass with no layout writes. Fixed headless traversal about 35 seconds, not a graphical frame rate. This is finite bounded streaming, not infinite expansion or actual node pooling. No native graphical/device or live storage claim; existing license pins and registry unchanged.

Root integrated Retail driver confirms original/reopen/lifecycle and full 24/48 headless actual traversals on both branches, 29.055 and 76.736 seconds with concurrent load, same 220/88/32 resident peaks and 1939→1939 nodes/25→25 resources. These are not FPS measurements.

Protected native private Twitch receiver proof `cb61d82dd76af0dd691c529674ef7bf8e243062f` independently approved: 8/8 combined actual synthetic Cancel-default consent and real local IPv4 listener/receiver; 33 extra independent reentrant stop, revision-change and Proxy probes refused at approval, bind, receiver and cleanup. Separately reviewed exact limit <=8 selected rows/2 KiB, native literal text review, original wall and monotonic times, immutable current-revision and scope rechecks; bearer never leaves lexical native scope, no browser/renderer/OBS/log/provider or subprocess args/env, response exact selected bytes and fixed delivery/cleanup status only. Actual Station selection and user-visible receiver remain separate work. Root same 8/8 each branch.

Two latest exact Linux development packages of local02b3bf2f06707b4f79c969c5a4d6e23f4c23b9d8 / remote49c817a8675ffece0512376e78c5c30cc060e5eb, tree2a0ad61dade8ab45b5944a917706fcfee55142fd, repeat byte-for-byte: 124,542,302 bytes, SHA-256 `5fd142b45b1dd02ad4fab7889e4615f8c15e1db1fbebc9477d10081380e1e0e4`, 319 verified manifest members plus manifest, extracted290,123,411 bytes, manifest SHA `21e7727ce5a27dc947e58a1251134aad32c2fa9437c7c3f0deaa742a3e46872c`. Actual bundled Electron45.6.1/Node24.23.0 each 388 targeted tests: 387 pass, one optional Unix socket skip, zero fail; new native resource Session/Station and private Twitch literal loopback pass. Focused package suite is not full regression. Root broader integrated 02b3bf2 full suite initially 1111 total, 1088 pass, 21 fail (19 pre-existing restricted-host Discord sockets and two outdated regression assertions) and two skips, CORE exit0 separately. Two assert expectations corrected test-only `50b652113edc2eb5de746e4dcd94e51f9c683d10`: existing four provider clears now explicitly require fifth resource MCP cleanup too; old Storage DOM must detach synchronously upon accepted changed-world summary and late result cannot repaint, old detached button cannot remeasure. Author 38/38 focused; root full integrated rerun with explicit disposable loopback and TCP fixture opt-ins: 1,114 tests, 1,093 passed, 19 unchanged restricted-host Discord AF_UNIX EPERM failures, two skips. Both outdated assertions now pass, no new regression failure.

### Verified bounded Retail geometry pooling (15:17 UTC)

Exact `693e0324c07928fd03fcdd76ac8f5ace3507d3a4`, tree `5047847ba1b481e1aae2519ec739260584a65efb`: new actual reuse of detached base room geometry, solid body + own mesh/material/collision shape, visuals, lamps and signs; reset identities/transforms/materials and recreate only story overlay. At 48 sectors author counted roots3 created/90 reused, solids30/900, visuals151/1358, lamps6/180, signs3/90, peak220/88/32, nodes1939→1939 and resources25→25. Independent archived actual original 12 and full physical 24/48 forward/reverse, same seed731 legacy hash, old-world collision absent, exact stable logical indices and actual story/restart/sharing/navigation; separate reviewer-only 168 windows, 3,024 actual shelf-top physics rays exactly on expected reused shapes and all 1,764 tracked node/resource IDs invalid after teardown. Other seeds peak224/90/32. No shared mutable resident resource IDs, no operational state change. Two byte-identical runtime-only PCKs719,792 bytes SHA-256 `0841da663b671a0d58ed79576421daa8d846e30fd36708c358b95a0d258788ca` mounted actual extended physical routes, collision/teardown and old default/story passed. Narrow `infinite_retail-1` source criterion now verified; 10/188 (5.32%) narrow gates, zero of 47 broad. No actual graphical FPS, unlimited world, authorization/storage, live model/account or stable release claim.

Root integrated actual full pooled driver passes both branches: identical allocation/reuse counters, 220/88/32 peaks, 1939→1939 nodes, 25→25 resources, and original/reopen/lifecycle/24+48 markers; fixed headless elapsed33.355 and32.287 seconds, not native FPS. Manifest validation 2/2 both.

### Actual Broadcast Station private two-step delivery (15:24 UTC)

Initial `67fd7aa` independent actual lost-all-route-cleanup IPC test found late affirmative native approval could still deliver its fixed private snapshot after the pane detached (no external data exposure, still an unacceptable lifecycle gap). Corrected exact `af5a8b386c2927c6f1171a126380905d8b8a2021`, tree `6f25e971e8cefd8013e704ced7dbd7e0a60418fc`, requires trusted original manually-drained receipt sidecars with immutable revision/indices and original wall/monotonic times, native Cancel-default exact text review, then one-use opaque approved receipt and a separate explicit still-mounted dispatch click. No bind during review. Independent 87/87 actual Station synthetic wire/real local receiver and provider/MCP/quit tests, original Desktop-route test lost all three stop IPCs then late affirmative plus stale button produced **zero listener creates, receiver requests or delivery IPCs**; duplicate normalized message IDs refused, new/empty drain rotates revision, original ingress freshness enforced, foreign/replayed/expired receipts and 22 reentrant dispatch checkpoints refused. Author176/176 and root24/24 both branches. Direct captured already-authorized receipt remains limited to one exact fixed private delivery; native main cannot attest a compromised DOM. No renderer-supplied message text, credentials, new provider request or capability URL, no public OBS/chat posts or Godot receiving display. Actual native graphical consent/live Twitch not verified.

Notebook recovery candidate195296d independently blocked: identical-current restore could return success despite an existing pending `.tmp` file; no write but violated promised guard. Also preview needs clearly visible handling of authored bidi/format controls. Candidate not integrated; correction requested, independent actual tests required.

### Actual portable recovery at Retail and notebook (15:28 UTC)

Corrected exact `2380114704367e6d65d11a48743fc4f2b3b4e70d`, tree `ff2d14ba6cbe20eaea10f172da6d98ce52fcfde3`. Fixed own isolated 3D saved notebook only (no path fields); explicit bounded 8 KiB exact UTF-8 canonical base64+SHA recovery export as selectable text, explicit pasted preview and separate restore if no dirty draft and exact saved current bytes/absence remains. Existing pending file/link/directory refuses even if candidate bytes already identical, early no-op bug fixed. C0/C1 protection plus exact authored Unicode Cf/Zl/Zp rendered as escaped markers with literal slash doubled and LTR preview; original bytes never normalized. Independent actual 11 source profile processes, separate actual pending-directory sentinel check and exhaustive172 Unicode format/separator codepoint exact preview/roundtrip, old Retail layout/navigation/registry, no other profile writes. Author two clean runtime-only mounted PCKs727,620 bytes SHA-256 `69438573168cbe699a8ca62d9158af1dead87b741905b60dc74d6efa5be074ad`, all11 actual stages with unrelated 256-byte sentinel and target/pending/outside exact. Root integrated both full 11-process recovery drivers plus registry1/1. No native GUI/clipboard, arbitrary files, whole-profile recovery or same-user OS sandbox; same-user links/race limits remain explicitly documented, no broader acceptance criterion marked.

Root exact combined `da474e7f4624edf599e97b0d250c82b7a559cc11` prior to notebook integration, full Node opt-in disposable loopback/TCP regression: **1,118 tests, 1,097 passed, 19 unchanged host AF_UNIX EPERM Discord failures and two skips; offline CORE exit0**. This includes corrected private Twitch Station two-step flow, not native or live integration. Stable diagnostic remote commit object `d122d232b555ec676996e0bfd898d3427a36e443` prepared, tree `1839315175e024b41867b4dd460fd3c1ca0cd3f6`, not branch ref or CI dispatch; current native jobs must finish first. Independent source test and four resource packs exclude only new diagnostic smoke, all288 historic members unchanged; original strict native contrast gate unchanged.

### Home infrastructure foundation (15:32 UTC)

Separate Phase6 [Home Assistant reachability](LOCAL_HOME_ASSISTANT_REACHABILITY.md) exact corrected `0df61918dc5763d4d14b8143258bb2112fce232e`, tree `8f77d0e78c4f8668bb97f83c793084cc62d0df41`. Official current REST and HTTP docs: every API request requires auth, default HA OS/Supervisor port80 while Container/configured8123 supported by this fixed source; unauthenticated GET can produce 401 and affect a configured IP ban, so explicit warning, no retries/poll. This optional exact approved one-use source uses only numeric127.0.0.1:8123/api/, 3s deadline capped by original 60s approval, strict bounded headers/body/fragment count, no redirect, credential, service action, identity or authentication claim. Independent initial approval-expiry boundary defect fixed; exact 59.990s scope callback advancing20ms now zero request, all ten scope callback deadline crossings refused and actual disposable response at expiry refused, process lease until observed close. Independent10/10 and root10/10 both with `LIMINAL_TEST_HOME_ASSISTANT_TCP=1`; fixture only remaps fixed requested port to disposable local server. No real daemon or devices, native Server Room consent/dispatch still separate; no acceptance criterion or stable release claim.

Combined exact `eaebf23be3677eb38928320311a944a44ee39c2d` full Node regression using local TCP/loopback and Home Assistant disposable fixture opt-ins: 1,128 total, 1,106 pass, 20 fail (19 unchanged host Discord AF_UNIX EPERM and one existing advisory deadline test under full concurrent load), two skips; offline CORE exit0. The advisory fixture's 1ms deadline appears to expire before the test observed fetch (`signal` undefined); must verify whether test timing or runtime is wrong and preserve the strict actual monotonic deadline gate. Focused fix/review requested; not claimed all-green.

Actual latest portable Linux packages at combined `eaebf23be3677eb38928320311a944a44ee39c2d` / staged remote `17b0884953df0c4265cc8c623f21225a58faeb7a`, combined tree `9318ccdd175bd5090262f24fb3b68130c4d98c9f`, independently clean and byte-identical 124,547,177-byte gzip archives SHA-256 `f7741490529ac7a2692ee17c98486164f3e08adfc832cce2f575eac2028aae49`; 321 manifest entries plus manifest, 290,148,665 extracted bytes, manifest SHA `981dfa128c465b7522e7874c9fc8fbee3d17d5e9067792529d1c44f2ec92b5ae`. Pinned official Electron45.6.1 and 72 runtime files verified. Both moved extractions actual bundled Node24.23.0: **408 targeted tests each, 407 pass, zero failures, one optional Unix socket skip**. Actual corrected Twitch Station lost-all-IPC test and Home Assistant disposable fixed-port remap passed; no real daemon, credential, account, native desktop, filesystem profile or stable package. Root independent cmp/hash matches. Targeted package suite is not the full combined regression above.

Correction `b8eb1934c3df0652e5c97be960d4284c71a4ee12` is test-only: the actual 1ms adapter can correctly refuse before fetch if scheduling delays startup, so the test now separately verifies pre-dispatch expiry with zero egress and freezes only the test fixture startup, then uses genuine native monotonic elapsed time after entry to one valid read. Performance clock deliberately frozen; real timer callback remains starved; actual combined signal aborted independently, exact one fetch/one read. Related 100ms starved fragment test similarly deterministic startup. No runtime timeout changed. Author74/74 related, root21/21 both, full concurrent root rerun **1,129 tests, 1,108 pass, 19 unchanged restricted-host Discord AF_UNIX EPERM, two skips**, including corrected actual deadlines. No new failure.

### Native Server Room Home Assistant reachability (15:40 UTC)

Final exact `83cf2b9dbec6796540ba3bddb984623211fe6f3e`, tree `e077c3f044b6a387f2a1d6ae4e273f45eb38c308`: actual Electron fixed local reachability control, separate native Cancel-default IP-ban warning and ≤15s one-use opaque receipt inside absolute30s review, explicit still-mounted second dispatch, internal separately capped60s preparation/3s network deadline. Preserves all four Broadcast provider clears, Docker and resource MCP, six-part actual shutdown observer and selected-owner/world/pause scope; stale route/late native yes with lost scoped cancellation cannot dispatch; cleanup waits actual transport closure, direct captured same-scope receipt remains one described fixed action, not compromised DOM attestation. Independent exact runtime30/30 including actual native controller→production source→ephemeral fixture (fixed port asserted, one GET, no credentials, replay refused, second held actual request/socket closed on Stop); independent final static/Storage10/10 retained prior assertions. Author52/53 targeted one optional Unix skip and default full1134 total1100 pass15 skip19 unchanged EPERM, root46/47 each one optional Unix skip. No real Home Assistant service, authentication, device data/control, native GUI or external network. No new strict acceptance criterion; supported Electron source vertical slice only.

Archivist candidate5014db independently blocked: actual SQLite can decode malformed UTF-8 reason bytes to U+FFFD before JS canonical receipt comparison, incorrectly accepting original malformed data. Request bounded BLOB/fatal decode and exact byte comparison; no integration until corrected independent proof.

### Actual Archivist selected-project receipt reconciliation (15:44 UTC)

Corrected exact `1591d065e66721a8a39c0b234b5b5de275f5a6e9`, tree `377afd1491f7a2dda4d1698aa7309f26dd56adee` adds distinct scoped project reconciliation alongside existing unfinished-work and retrospective controls: actual stored status compared to latest canonical `task.state` EventLog receipt, fixed classifications agree/differ/no-receipt/invalid/unavailable, exact selected project/current world and valid redacted IDs, no proof of completion, no raw reason/goal/result/memory/credentials or auto action. Initial independent actual malformed UTF-8 SQLite TEXT replacement acceptance fixed with bounded original BLOB, fatal UTF-8/BOM rejection, exact canonical bytes; malformed newest remains invalid rather than fallback, legitimate encoded U+FFFD and multibyte accepted. Second actual prior-world disclosure during held refresh fixed: synchronously clear old Curtain holder and invalidate shown before later awaits on authoritative world or pause change; existing semantic/native cleanup and no-late-repaint retained. Independently25/25 actual SQLite/Station, literal/semantic/native local synthetic TCP, held prior title/receipt removed before await and late transferred result refused; author18/18. Root new state tests4/4 both. No live model/data/native GUI, no broader gate.

Root exact prior combined `4ba0a1c71605cd3b2dc5c6f8ce03880a3242fc02`, tree `46d6c83580368d81cdb44049302c2129e4137d31` with Home Assistant Station and corrected advisory fixture full local opt-in Node regression: **1,135 tests, 1,114 passed, 19 unchanged restricted-host Discord AF_UNIX EPERM failures and two skips; offline CORE exit0**. This is actual source/fixture evidence, not all native stable. Workforce candidate da38ed7 independently blocked by actual hidden malformed NULL task row and stale measured HR holder during held world refresh; correction requested, not integrated.

Root cumulative Archivist semantic/native/state and existing Curtain Archive-focused suite 19/19 in both integrated branches, zero skips.

### Actual scoped workforce report in HR and Employee Office (15:47 UTC)

Corrected exact `428b2dcd47995bddc8fc5e32c74ea005b4c2b4dd`, tree `9abdf1ecc1b1d54894da30035d4ccf690db6bf09`. Actual opened active selected world/organization/project/current department or assigned Employee Office only, complete bounded persisted SQL task state counts (505 records beyond visible 500-card board), queued/active/blocked/approval/former/offline/no-open scoped work distinguished, unknown availability/schedule where unrecorded. No task raw title/goal/result/provider in transport, no invented hours/utilization/live state, automatic staffing/actions or runtime start. Independently reproduced original historical SQLite NULL-ID row `COUNT(id)` hiding malformed task; corrected matched `COUNT(*)` with valid canonical IDs/status/references and full partition refuses malformed NULL/BLOB/status/parent/project/agent, no hidden count. Independently reproduced old measured HR holder stale after world switch while harness await held; corrected immediate physical detach/cleanup and pending invalidation on accepted world or pause, before subsequent awaits, actual old names/counts gone, late answers discarded. Independent13/13 plus actual child-world opened scope and original refusal; author12/12; root14/14 each integrated (retains prior HA and Archivist guards); no live/physical/release claim and no broader gate.

### Synchronous existing world-overlay confidentiality (15:50 UTC)

Exact `5a83a18aae31c5299845f1ae26ed9e26fccc388e`, tree `347a7f6292239133c3b74321f3296f876ba866a6`: after authoritative changed-world summary, immediately invalidate and detach holder for existing world-closing expansion/conference/Server/Broadcast/Curtain Archive/Council/Advisory/enterprise/Engineering Evidence/Website Studio/Retail layout/calendar/notes, invoke registered cleanup, before later awaited crew/case/research; no additional draft loss beyond existing world-change behavior, passive same-world redraw retains mounted draft, selective Server/Curtain pause unchanged. Separate new Workforce HR/Office immediate world/pause guard retained in integration. Independent34/34 actual Calendar appointment/draft and DreamNotes body/title/draft removed before held later await, same-world draft preserved, late old result refused; existing native consent cleanup/Archive/Server etc verified. Author45/45, root21/21 both including Workforce/HA/MCP/Archive. No writes or increased operational permissions. Separate actual overlapping-summary ABA (older held summary one arriving after accepted two regressed visible world) was reproduced; dedicated generation/late-await correction underway, this patch does not claim to fix it.

Root prior exact `2aa10b15eaa1efd777f47d2a1aa5805f2d03e253` combined full Node local fixture opt-ins 1,142 total, 1,121 pass, 19 unchanged host Discord AF_UNIX EPERM failures, two skips, offline CORE0. All new Workforce/Archivist/HA and earlier deadline fixes included; no new failures.

### Recovery of development workspace (16:02 UTC)

A cloud workspace reconnect reverted the local computer to an earlier filesystem snapshot. The exact public staged source `b04707fef3b853ef1a9efe8140f9a25171526f81` (tree `7320fd7373208ae0a300dda38338357c818a9368`) was recovered through GitHub, and current pinned Node dependencies were installed again without privileged software. All staged GitHub source and recorded evidence remain. Earlier local development package binaries and unpushed follow-up worktrees were lost in the reset; historical observed checksums/tests remain recorded, not represented as currently downloadable. Unpushed ABA and portable report candidates are being reconstructed and must have new exact source and independent tests. No user profile or production state touched.

The prior combined generic overlay full run had one outdated Curtain Journal test assertion expecting old editor still attached. Reconstructed test-only change verifies immediate physical old holder/Archive button detachment before held refresh, no prior private note text, detached click zero IPC and no Memory Archive redirect. Existing late/reopen/save checks unchanged; no runtime change. Fresh recovered exact-source test run: 13/13 focused (Journal/overlay/Workforce/Archivist/HA) and full local fixture opt-ins **1,134 total, 1,113 passed, 19 unchanged host Discord AF_UNIX EPERM failures, two skips, offline CORE exit0**. This exact source is not the lost combined integration tree.

### Refresh ordering and operational continuation protection (recovered exact source, 16:05 UTC)

Prior unpushed candidates lost in workspace reset; reconstructed exact `14c14a6dc8bf6f6850b391643786819b9d95770a`, tree `f7f398acc54df9c22022010253d8a30616ecd0d9` on durable staged b047. Actual latest initiated/accepted refresh ordering, staged dependent reads and exact scope/epoch, older summary/world and late crew/case/research/harness data cannot overwrite newer accepted state. Former independent true A→B→A operational run completion and same-world Stop+Desktop/user route/project interaction stale redirects reproduced, then corrected with distinct operational interaction generation/current epoch versus passive refresh. No old receipt IPC/summary/repaint/focus/notice; ordinary no-new-interaction authorized completion still reads exact receipt once and opens Customer Service. Does not cancel legitimate work already authorized or introduce writes/dispatch. Independent37/37 actual Station/SQLite and real local fixture scopes, native HA/MCP/Curtain/HR/Calendar/Notes/Broadcast/retail regressions. Author fresh73/73, root24/24 focused and recovered full direct source **1,136 total, 1,115 passed, 19 unchanged restricted-host Discord AF_UNIX EPERM failures, two skips and offline CORE exit0**. Old Journal test corrected separately and included. No real provider/user data/native OS claim or broader acceptance gate.

### Counts-only portable Workforce review (recovered source, 16:08 UTC)

Exact fresh recovered candidate `aff89252e8c4e2c8a048537167f3c3ae2fb7d938`, tree `eeb63741ecf57b9e0c372d646e82bd2ce2de3c0b` (old unpushed f1cd worktree lost, not reused). Explicit owner action exports closed data-only `liminal-workforce-counts/1` from current actual scoped Electron roster/category/task counts, no names, IDs, raw goals/provider/permission/credential/timestamps. Current exact returned project/department/employee selection verified before display/export, scope change clears result. Independently actual former wrong-project Q response for selected P now refused before paint/export; wrong dept/employee tests and same-scope valid data pass. JS exporter and Godot closed dual-schema parser both enforce matching classification precedence and refuse five impossible combinations (project-filtered unknown/idle, inactive-only positive running/approval/waiting/queued), legitimate unavailable/higher-priority control passes. Actual Electron SQLite/Harness scoped ordinary and assigned exports reviewed in Godot 3D Enterprise physical F and conventional review, old operations parser preserved, unrelated note exact and no other profile writes. Author fresh6/6 Node, package10/10 and targeted actual Godot/reopen/tamper pass; independent actual parser/Station/physical/conventional proof, root fresh5/5 Node. Root additional full city driver pending; no native/physical device, authenticated transport/shared writable state, live telemetry or broader verified gate.

Root recovered portable workforce exact integrated source `25f579c0bd9e7a252367023e5a7457a65b6198a7` / staged remote `cb32a6be43923f6f48cd48a6aeb4478632981d39`, tree `ef8f68902c6193de589392bdd6ef556e4f07189f`: full actual Godot4.8 headless City memory source driver exit0, 34 `GODOT_3D_CITY_MEMORY_OK` markers plus Broadcast marker, SQLite→portable counts/old Operations, actual physical/conventional review, other original route/reopen/tamper stages. Fresh editor import exit0 with settings-save warning (not a graphical editor test). Full recovered direct Node source opt-in regression 1,136 tests, 1,115 passed, 19 unchanged host Discord Unix EPERM failures, two skips, offline CORE0. No new failure. Native Pi/3D graphical/live account or stable release unverified.

### Rebuilt portable Linux development artifact (16:16 UTC)

Fresh exact source local `25f579c0bd9e7a252367023e5a7457a65b6198a7`, remote `cb32a6be43923f6f48cd48a6aeb4478632981d39`, tree `ef8f68902c6193de589392bdd6ef556e4f07189f`: official Electron v45.6.1 public release checksum and freshly downloaded full Linux ZIP confirm pinned SHA `c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c`, all72 extracted runtime hashes verified, locked ws8.23.4/Linkedom. Two independent clean exact git archive builds produced byte-identical 124,552,995-byte gzip archives SHA-256 `058d014214f203ae99624d43863e9e3b91a0f22ba83bde5d4a969733f02039db`; 325 manifest members plus manifest, 290,174,669 extracted bytes, manifest SHA `c9adc1680d8f85d73c823c57bf3577d986638c14763f5ec1aef8f0c5b676d11b`. Actual moved bundled Electron45.6.1 Node24.23.0 each **425 targeted scheduled, 424 pass, zero fail, one optional Unix Docker socket skip**. Exact real executable bits/hash/size, environments isolated; includes HA Station, canonical Archivist, HR/Workforce, refresh ABA, portable export, prior local synthetic TCP/child fixtures, no real profile/keys/account/service/model. Root independent cmp/hash. One private development checkpoint retained, not a public GitHub release or graphical/native install validation; no stable version bump.

### Scoped CORE historical project-state event replay (16:17 UTC)

Exact `13cf9f7935dea994c97ea546a52c26f928ee20a9`, tree `dcf511b4326b7b7f2bb73ec560fb923120c074f5`: actual selected project current task linkage, existing opened Harness/world and opaque scope; versioned finite high-water canonical `task.state` replay, explicit manual start/next, 25 scanned projected rows/page plus one sentinel, 500 exact member digest/cap, 200 pages/truncation, 5min native monotonic expiry, one-use opaque scope/project cursor. Read-only SQLite transaction, original bounded BLOB fatal UTF8/BOM/canonical bytes, no raw reason/title/goal/provider/result/memory, no fallback, no start/write/public listener/automatic playback. Independent32/32 actual SQLite/Station including 5,001 rows truncation, 501 membership refusal, canonical malformed/replacement distinctions, scope transfer/restart/expiry and reentrant revocation, previous Archivist/semantic/refresh safeguards; author22/22, root11/11 with prior state/ABA. SQL projected rows bounded (database engine may traverse more); current task linkage not historical project attribution, transfer out-and-back between checks and offline state tampering not guaranteed detected. No shared writable runtime or live stream/native GUI claim, no broader gate.

### Three-edition historical counts parity (16:19 UTC)

Exact `06cc4806f7290f82a075c87bf1a7a46286657abc`, tree `9e033c32f94fcc0b38552e1627c7bc547bb002a8`: extract dependency-free prior approved Godot portable counts parser/formatter into byte-identical 2D/3D export roots (SHA-256 `5b5553a766679be9fd0401646e676d6cd3e92163a4c66fcc510ac81dfa66bd95`), existing 3D operations wrapper retained, 2D AFTERHOURS ordinary, City shortcut and physical Mall Residences→Crew Quarters review of historical counts; measured local AFTERHOURS report remains separate. Independent actual one-corpus Electron real SQLite/selected-org four valid +17 hostile =21 identical parser/format results, exact profile bytes/reopen/tampered registry/compact/same-frame stale scrub, old 2D measured report and City/refusal/79-layout parity, old 3D Operations/packaging 10/10. Independent all four fresh actual resource PCKs identical 2,961,220 bytes SHA-256 `4e9134409c091b09fc1ba0d4d2c595f1e3694b8896e3962acfbd03c352e146b1`, each mounted new runtime parser present/new smoke gdc/remap/py/UID excluded, historic measured/contrast resources retained. Root same actual source driver21 case parity and review/reopen/invalid all pass after editor import. No names/IDs/raw data, live authenticated transfer or shared writable profile. Resource-only and source tests, not native platform executable or physical Pi. No broader parity gate.

Root recovered exact direct source `dc78c8200e869f1541ed96f2e471a7d05961dd2b`, remote `c48274aef527d7e6e812acacc44bdc4f6786f4f3`, tree `8132f33ecb1464623996f9f5d3193ecbed1a888b`, full Node local fixture opt-in regression **1,141 total, 1,120 passed, 19 unchanged host Discord AF_UNIX EPERM failures, two skips, offline CORE exit0**. Includes scoped CORE historical replay and 2D/3D portable parity, no new failure. Actual independent 3D release-hardening audit found adjacent override settings/audio-bus marker and attempted external extension list in a harmless disposable resource PCK; existing 2D protections already present. Separate minimal 3D parity correction underway; not treated as release-ready.

### Verified 3D resource startup boundary (16:32 UTC)

Release audit actually observed a harmless adjacent settings override changing a vulnerable disposable Godot3D resource pack, an adjacent benign audio-bus marker running, and an attempted absent extension load. This was a real gap versus existing 2D protections. Exact corrected `99f9acc65aa92e1a4a249cb5d83237b16f90e3e8`, tree `af846a8d327963f6d9115055b4e51404fcd70724`, with audit docs `1fb570aea57f159d2f001dfa3064204221da1285`, makes 3D config ignore settings overrides, specify empty default audio bus, and use exact byte-identical 2D editor-only sealed export plugin writing internal empty extension list; release builder copies only three validated regular source files, excludes editor-only source/test assets from runtime, no actual external library supplied. Independent12/12 package tests, actual direct and clean builder exported PCKs launched clean and with five harmless adjacent fixtures all ignored; previous optimized assets, tamper/missing fallback and ambience opt-in/lifecycle pass. Root exact integrated source package12/12, actual fresh local official Godot4.8 resource PCK export exit0 and clean/planted startup `3D_PACKAGE_BOUNDARY_OK` ignoring all five, no native template/platform signing or graphical validation. Audit also recorded offline locked npm/license and actual earlier Linux Electron runtime module import guards, no online vulnerability-scan claim. Main and focused 3D distribution branch originally contain vulnerable settings; independently reviewed fix must be included in future focused distribution before merging or publishing. No broader release gate verified.

### Private physical Twitch CRT snapshot (16:38 UTC)

Exact `ae6f45375c9352457208722053401e0ced608546`, tree `0331f2180e684b9a0e3e015f3b3cd6f584090e2d`: separate optional Electron physical-map CRT, existing manually drained opted-in trusted normalized receipts, exact current revision/indices <=8 rows/2 KiB, native Cancel-default literal text/UTC review followed by one-use receipt and explicit still-mounted display. Original wall, monotonic and native elapsed maximum30s; exact selection checked before local renderer projection and response rows compared, textContent only. Pure metadata bounded watchdog and elapsed IPC deduction; clear on blur/hidden/route/Stop/world/new drain/revision/expiry/detach. No extra provider call, raw identity/credential, public OBS, storage or AI; private local manual selected snapshot not live stream or screen-share output. Independent52 pass5 optional skipped then40/40 with local loopback incl actual provider/Station/private local receiver/CRT/OBS/Kick/MCP; denial, spoofed/foreign selection, held handoff/late display, lost all cancellation IPC after approval, blur/route and Stop prior acknowledgement, TTL all refused/cleared. Author180/180, root19/19. Native GUI/live provider and Godot physical receiving display not verified; native consent dialog may display approved literal text until dismissed. No broader gate.

Stable #227 fresh exact `29cd75ecfcc85d06019137ddc90a3045c065719f`, tree `cbf9f1e65cfc48eb928a82a6918cb83806a40a00`, advances terminal98bdef through reviewed contrast diagnostic d122d232 and reviewed native readiness test-only 263fe004: explicit cold AX refusal fallback requires actual launched live PID, exactly titled on-screen ordinary CG window, existing minimum dimensions and separate bounded exact frontmost PID observation, no new calibration/nameless bypass, original writer lease/native key/profile/save/refusal/contrast assertions retained. Independent93/93 source harness tests; root52 journey+16 key+12 contrast-display+10 contrast-judge unit all pass, not actual native evidence. Fresh exact head registered eight initial jobs, all22 eventual gates must pass. No old pass transferred, no merge/stable yet. Separately independently approved focused 3D distribution security remote object `3ce4a6b34f50399b7bdd5b241c5344335ab3a51e`/tree `023a672b81e3a7d027cdd502dd58fc558c4aaa0b` parent f41d3e1, old asset/preset scope retained, actual reviewer PCK boundary pass, branch not moved while this stable CI runs.

Root exact source `cf3eeaabed7d773d6737e397ae4e37f63a302e3b` / remote `00aae7b7d352b55c849753e96a75ce40af4d63b4`, tree `0997038cf8546e10b74efce9ed2c204b706cc3`: full local fixture opt-ins **1,145 tests, 1,124 passed, 19 unchanged host Discord AF_UNIX EPERM failures and two skips; offline CORE exit0**. The newly staged private CRT and 3D configuration boundary correction are covered by their focused actual tests; no new full Node failure. Exact stable #227 fresh29cd75e initial eight registered, two success, six active/queued at 16:40; all22 eventual exact gates remain required.

### Private local workforce source and Godot receivers (16:54 UTC)

Second cloud workspace reset erased local worktrees; exact remote deadb594 restored by public Git clone, fresh pinned npm dependencies, focused5/5 and CORE0. Reconstructed reviewed source cotree `ee202c9f7f12c7beff0a1d810d83d4ea530a1fe4` (original f635c994, recovered747f03e, root c17e795) staged remote `96dfcb0302ba701e93d6f8c858ced71b5c195557`. Actual scoped existing SQLite workload counts-only report exact approved native review then separate one-use listener dispatch and deliberate native reveal/copy, numeric loopback ephemeral port, fixed canonical request/path/token, absolute30s TTL and observed closure, no renderer token/identity/prose/credentials. Independent8/8 synthetic native and disposable actual IPv4, five extra reentrant scope/probe and same-turn close, root8/8 fresh. Protocol accepts exact complete header and then closes connection after one response, cannot claim detecting later-arriving separate pipelined segment; no additional disclosure. Native Station wiring not yet integrated.

Recovered client exact `cf275a92c9ff89287d0fac27ff07778e5fb5e6b5`, tree `e77e17c363a4d6574d66725ceb01831c160dffd3`: same client implementation in both Godot editions, accepts only canonical numeric loopback endpoint + 43-character one-use token, exactly one bounded TCP GET, no redirect/proxy/extra headers/body/persistence/file/auto-clipboard, strict counts schema, waits clean EOF and refuses trailing/oversized/stalled/malformed data, scrub token and current result on navigation/cancel. Independent28 actual wire cases including two real TCP RST-after-complete-response refusals, valid actual counts, replay/timeout/stale and old manual parity/source tests. Root fresh actual 26 wire cases both Godot 2D/3D source drivers pass after import. Existing physical/conventional portable review and no other profile writes. Actual server-to-Godot end-to-end test-only follow-up under independent review; no native Station copy/live/writable cross-edition or hardware claim. New Station wiring candidate7ed40f6 blocked by independently reproduced old/forged ticket falsely reporting unrelated terminal consumption; correction requested, not integrated.
