# Beyond the Curtain — Twitch EventSub read-only controller

This is a real protocol/lifecycle implementation with an injected transport
boundary. It has **not connected to Twitch**, authenticated an account,
or received a live chat message. Tests use manually authored synthetic
Twitch-shaped wire frames and a local deterministic transport recorder.
No renderer, network client, token persistence, model, command dispatch,
posting, moderation or overlay consumer is wired in.

## Official protocol research

Reviewed 2026-12-25:

- [Twitch chat EventSub reference](https://dev.twitch.tv/docs/eventsub/reference/chat/#channel-chat-message):
  `channel.chat.message` v1 WebSocket subscription, user token with
  `user:read:chat`, exact broadcaster and token user ID.
- [Handling WebSocket events](https://dev.twitch.tv/docs/eventsub/handling-websocket-events/):
  connection/welcome/subscription timing, keepalive, reconnect handoff,
  disconnect gaps and revocation.
- [WebSocket message reference](https://dev.twitch.tv/docs/eventsub/websocket-reference/):
  metadata delivery identifiers, UTC RFC3339/nanosecond timestamps,
  session fields, subscription condition and transport fields.
- [Token validation](https://dev.twitch.tv/docs/authentication/validate-tokens/):
  validated user identity, scope and periodic validation obligations.
  [OAuth](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/):
  selection of a suitable authorized application flow remains future work.

## Trusted local boundary

`src/core/twitch-eventsub-reader.js` depends on the existing normalized
chat event validator; it creates no database or provider runtime.
`createTwitchReader(config, transport, clocks)` defaults disabled. An
enabled instance requires trusted owner selection of a single Twitch
broadcaster numeric ID, read-as numeric user ID and a fresh local session
ID. Configuration is fixed for the instance. A later privileged
owner-controlled integration must bind organization, authorized channel,
validated token and connection generation outside the renderer.

The transport implements three injected operations:

- `open({generation,url})` opens only the given validated official
  WebSocket address; no generic external URL capability.
- `subscribe({generation,url,method,requiredScope,body})` performs only
  the official fixed Helix subscription request, attaching the separately
  validated authorized user access credential inside the privileged
  transport. The controller supplies no secret.
- `close(generation)` closes that exact transport generation.

The transport must implement genuine TLS validation (no insecure flags,
no redirects, no relays, no arbitrary proxy), bounded streaming/frame and
HTTP response size before buffering, standard WebSocket Ping/Pong without
application traffic, subscription timeout/cancellation, idempotent close,
no raw URL/token/body logging, and no callbacks after closing. Reconnect
URLs may carry opaque provider data: only the trusted transport sees the
validated raw URL, never returned status/renderer/log output. Transport
exceptions produce fixed error reasons, not arbitrary exception strings.

The controller must receive clocks for UTC receipt time and monotonic elapsed
time (defaults to Date.now and performance.now), drive `tick()` on a
bounded timer even on silence, and route each text frame to
`receive(generation, textOrBuffer)`. Route the corresponding completed
Helix response to `subscriptionResult(generation, status, JSONText)` and
socket loss to `socketClosed(generation)`. Old generation callbacks are
ignored; dispose the instance and create a fresh explicit session after loss.
No callback may be accessible to chat text or an unprivileged renderer.

`start(attestation)` requires a trusted caller-provided assertion that an
actual user access token was independently validated against official
Twitch authentication and carries the `user:read:chat` scope with matching
read-as user ID. The assertion has only the fields `kind:
'validated-user-token'`, `userId`, `scopes`, `validatedAtMs`, and
`expiresAtMs`; credentials cannot be included. The module does not validate
a real token, or treat this assertion as an account sign-in. A real owner
controller must verify the provider response and expected client identity
and enforce revocation, hourly revalidation and token expiry.
`revalidate(attestation)` must be driven before the elapsed validation
deadline; stale validation timestamps cannot extend elapsed authorization even if UTC freezes; expiry/clock failure/revocation stops the instance. This module
does not implement OAuth or refresh tokens, nor use consumer subscriptions.

## Lifecycle and normalization

The initial socket address is exactly
`wss://eventsub.wss.twitch.tv/ws`. A valid welcome supplies the provider
session and keepalive timeout, then requests a single
`POST https://api.twitch.tv/helix/eventsub/subscriptions` with fixed
`channel.chat.message` v1, exact broadcaster/user condition and WebSocket
session. Until a bounded HTTP 202 response confirms one matching enabled
subscription, no normalized chat is delivered. A notification arriving
before confirmation is marked as a gap, not invented or silently replayed.
Normal notification/keepalive extends the elapsed deadline.

An official server reconnect message may open one pending socket with a
strict same-origin `wss://eventsub.wss.twitch.tv` root or `/ws` path and
opaque query, no userinfo, port, fragment, whitespace, redirect or other host.
The raw approved URL is unchanged. Old socket remains tracked/usable until
the new validated welcome; after that, old generation is closed and the
existing subscription follows to the new provider session with **no second
subscription request**. The same local session ID and replay caches remain.
A pending handoff is capped at 30 seconds, and an earlier old-socket keepalive deadline may conservatively stop it. Unexpected socket loss, timeout, malformed protocol/scope, provider revocation
or exhausted cache closes tracked generations and stops. It reports a gap
for potential lost events and never invents replay, retries or an automatic
new subscription following a loss. Reopening requires fresh explicit
owner-controlled setup. Emergency stop is terminal; cleanup callback failure
is flagged separately and must be handled by the trusted transport owner.
Status is controller state, not proof of a live connection.

Every notification must match exact provider subscription type, version,
status, ID, broadcaster/read-as condition, transport method and current
provider session, with the same broadcaster in the event itself. Copied or
unknown-source shared-chat envelopes are refused. A normalized result
contains only the existing `liminal-chat-event/1` schema, fixed Twitch
platform, selected broadcaster and local session IDs, stable provider chat
message and chatter IDs, trusted local receipt milliseconds and validated
inert text. Raw envelopes, names, roles, badges, fragments, remote emotes,
metadata and transport URLs/credentials are not exposed. No chat data is
stored or forwarded to a model by this controller. The controller itself
does not call the cosmetic gate or execute any proposal; a test passes one
normalized event to it manually to verify contract compatibility.

## Bounds and limits

Text frames and subscription JSON are capped at 64 KiB; malformed UTF-8,
unknown envelopes and invalid calendar timestamps fail closed. Source
delivery timestamps must be less than 120 seconds old and not more than
5 seconds future (trust local receipt timestamp, not the remote timestamp,
for normalized events). Both local clocks must be nondecreasing. Two
separate bounded replay caches track up to 2,048 delivery and chat IDs
respectively for 5 minutes, never evicting fresh entries to admit a flood.
At cap the instance disconnects, deliberately conservative for high-volume
channels. Unsupported text and shared copies consume dedupe IDs.
No persistent replay, production transport buffer, cross-session quota or
global multi-connection governor is implemented. A trusted future caller
needs one authorized connection, cancellation and deployment review before
enabling a real integration.

## Evidence

Ten actual local Node tests cover disabled/explicit auth assertion,
welcome/fixed subscribe/HTTP confirmation, normalized event contract,
scope and HTTP refusal, pending-notification gap, safe reconnect/handoff
without resubscription, stale callbacks, keepalive/timeout, expiry/clock
rollback, revocation/stop, delivery/chat dedupe and saturation, copied chat
and unsafe text, malformed/oversize wire/timestamp, injected transport
failures and cleanup failure reporting, stale authorization replay/frozen UTC and bounded reconnect timeout. Combined with the seven existing
chat-gate tests the focused run passed **17/17**. Independent review of the preceding 16-test runtime passed; the extra regression is locally tested. No account, provider
endpoint calls, actual token, live network, real viewer, UI or native
package tests were executed.

Local offline core rehearsal exited 0. Final full source result:
698 tests, 678 passed, one intended skip, 19 unchanged Discord AF_UNIX
socket permission failures (host EPERM). Not a full green result.
Actual WSS transport is deliberately not implemented here. The current
locked dependency set has no bounded WebSocket implementation; Node's
built-in WebSocket exposes complete messages without a configurable
pre-allocation max-payload bound. A vetted bounded transport (or equivalent
safe native integration) must be selected before connecting a real account.
