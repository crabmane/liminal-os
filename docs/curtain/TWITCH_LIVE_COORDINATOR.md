# Beyond the Curtain — optional bounded Twitch coordinator

This is a real privileged-side Node connection implementation, not a
mocked network adapter. It composes the existing [EventSub controller](TWITCH_EVENTSUB_READER.md),
[fixed HTTPS helper](TWITCH_HTTPS_READER.md) and
[separately pinned ws dependency](WSS_PACKAGING_IMPLEMENTATION.md).
It has not been enabled from the app, connected to Twitch, acquired an
OAuth token or interacted with a live account. All coordinator lifecycle
tests use injected synthetic wire/HTTP/clock interfaces with a fake token.
No renderer, public overlay, tool, AI model, moderation, posting, analytics
or cosmetic effect is wired in. Stable release branch remains separate.

## Privileged owner boundary

`src/core/twitch-live-reader.js` exports `createTwitchLiveReader`.
Construction defaults disabled, starts no timer/socket/request, and does
not load ws. An enabled instance requires explicit immutable selection:
`{enabled:true, organizationId, clientId, broadcasterId, readAsUserId}`.
A later trusted owner action (not renderer/chat/model input) must invoke
`start(inMemoryUserAccessToken, organizationId)` with the same configured
organization. Invalid or foreign scope, disabled or terminal state cannot
start network. The actual HTTPS helper performs official validation of
client ID, token user ID, scope and expiration first; only then can the
coordinator open the official WSS connection. The controller generates
a fresh local session UUID, not supplied by any viewer.

There is no OAuth acquisition, token refresh, storage, settings/IPC or live
auth UI. The trusted owner must acquire a correctly scoped user access
token through a separately authorized documented flow before calling
this module. It is held only in the private active session in-memory
closure for subscription/revalidation, cleared on stop/disconnect/revoke.
No token is written to disk, logged or returned. JavaScript strings and
HTTP client temporary memory cannot promise zeroization. A consumer must
not pass credentials to a renderer, worker, model or untrusted tool.
Construct one owner-approved coordinator per live channel; a later owner
integration must enforce process-wide connection/session quota and stop
the old instance before any organization switch. This module does not
authorize future callers or create a public service.

## Bounded actual WSS

The original pin data moved unchanged into
`src/core/runtime-ws-pin.json`; packagers and runtime use one shared
read-only verifier, not independent mutable authorities. The lazy
`loadPinnedWs` pins the application-relative node_modules/ws exact path,
verifies all 19 canonical regular files/MIT notice against official
tarball SHA-256/size data, refuses unexpected files/links or prior
uncontrolled loading of this package's modules, then sets
`WS_NO_BUFFER_UTIL` and `WS_NO_UTF_8_VALIDATE` before requiring the exact
absolute entry. No ambient NODE_PATH lookup for ws or optional native
peer, no new dependency. A patched or redirected installed package
refuses; same-user race/OS control is outside this boundary.

The actual socket factory constructs ws only after validation. It accepts
the controller's official fixed initial Twitch EventSub WSS URL or
strict official-origin opaque reconnect URL; no application-level changes
to provider reconnect values. A reconnect URL carrying the live credential
in raw, selective/mixed ASCII percent or up to twice percent-decoded form is refused before opening a socket. The same bounded reflection guard checks the selected organization/client/channel/user, fixed URLs, request and response fields, and all projected normalized data (including IDs and timestamps). It is conservative, not arbitrary obfuscation detection. Correlation triggers a generic terminal refusal. No auth header/token in WSS.
TLS certificate/hostname checks are enforced, minimum TLS 1.2, no HTTP
redirect, no alternate host, no compression, no socket proxy/agent
injection in the production path. Actual fixed client options:

- Maximum payload 65,536 bytes, 64 fragments, 128 buffered chunks, four
  pending automatic protocol Pongs; compression disabled and UTF-8
  validation enabled, asynchronous event dispatch requested.
- Eight-second handshake timeout, one-second graceful close bound
  configured, 8 KiB header limit. Terminal teardown invalidates callbacks
  before immediate socket termination. No application messages are sent
  over the WSS connection; standard provider Ping/Pong is handled by the
  vetted library.
- Incoming text frames must be bounded Buffers and nonbinary; malformed
  binary/oversize/upgrade/error disconnect with fixed reason. Unexpected
  upgrade responses are destroyed, never read/logged. Controller
  validates protocol, exact subscription scope and stable IDs. Only the
  existing normalized event contract reaches the owner-scoped volatile
  queue. A message reflecting the active credential in any
  normalized field triggers terminal refusal and clears the queue. No provider names, roles, avatars,
  raw badges, URLs, headers or exception strings are returned.

The coordinator drives the controller's elapsed-time tick every 250 ms
and scheduled token revalidation before expiry (normally at 50 minutes,
earlier at half remaining lifetime). No token refresh flow is implicit.
All asynchronous HTTPS callbacks require current instance epoch and
socket generation. Validation, welcome, exact subscription confirmation,
keepalive, bounded reconnect preserving the local session, terminal revoke,
and loss/gap behavior remain controlled by the original protocol module.
The real HTTPS helper has its eight-second absolute validation/POST
deadline; only current generation callbacks can affect the controller.

The volatile normalized-event queue is capped at 100. The same
organization can explicitly call `drainEvents(organizationId)`; another
organization cannot read it. Capacity exhaustion fails closed with a
gap instead of silently dropping events. Terminal stop clears the queue,
invalidates the epoch, cancels HTTPS work and timer, closes both tracked
old/pending generations if necessary and refuses later callbacks or restart.
An observed cleanup failure is surfaced as a fixed flag. Revocation, socket
loss or invalid scope requires a new owner-controlled session. A later
trusted UI may consume the data separately; there is no automatic command
execution or viewer effect.

## Evidence and limits

Ten new coordinator source tests use an actual read-only pinned-loader child probe
plus injected synthetic socket/HTTP/clock fixtures: disabled/default and
foreign scope refusal; validation before fixed socket options; exact
selected-org normalized drain and active credential suppression; initial
validation stop; pending subscription cancellation and late callbacks;
handoff/generation/revocation and URL refusal; binary/oversize/upgrade/error
cleanup; bounded queue/keepalive and monotonic revalidation cancellation; raw, selective, mixed and double-percent credential reflection, fixed endpoint/client/channel correlation and remote session/message ID refusal. An additional HTTPS boundary test verifies selected credential correlation cannot transmit.
Combined coordinator/protocol/HTTPS/chat gate and packaging regression run
passed 71/71. No socket factory was allowed to perform a real network
connection in these tests. The underlying actual ws Receiver payload cap
is separately verified from the package without opening sockets.

Actual TLS transport, remote handshake, fragmented/chunk/Pong production
performance, supported-platform native builds, physical-device and genuine
Twitch authorization/message receipt are still unverified. Current branch
has no caller in app startup or UI. The live owner integration, official
account flow, retention/moderation policy and per-organization shared
emergency stop/connection governor remain gated work.

Final corrected full source suite: 740 tests, 720 passed, one intended
skip, 19 unchanged Discord AF_UNIX socket permission failures (host EPERM).
Offline core rehearsal exited 0. Not a full green suite.

Actual local Linux x64 package evidence on corrected runtime
`7b9dd4ebd5b40a3c9943e3b3231c8b4e402af445`: reused the independently
verified official Electron 45.6.1 distribution, actual production packager
verified 257 files; archive 126,280,122 bytes, SHA-256
`1bd13b05c08f850d31a5cc966592de54dc36c3f8bb9a9da9933b3d6b8cdcd640`,
archive check no problems. Extracted tar and verified all 257 files.
The actual extracted bundled Electron Run-As-Node loaded the actual
packaged privileged module and shared pin verifier; output
`{"pinnedLoader":true,"optionalPeersDisabled":true,"disabledByDefault":true,"encodedReflectionRefused":true}`.
Its separate offline Receiver probe returned
`{"version":"8.23.4","validFrame":true,"oversizeRefused":true}`.
No WebSocket was constructed or network/account attempted by these probes.
Native Windows/macOS/ARM, actual graphics and real authorized Twitch
connection remain unverified. This local disposable archive is not a release.
