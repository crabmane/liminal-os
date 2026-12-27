# Beyond the Curtain — fixed Twitch HTTPS read-only boundary

The separate privileged-side Node helper in
`src/core/twitch-https-reader.js` implements the official token-validation
and chat EventSub subscription HTTP paths using Node's built-in HTTPS client.
Its default configuration is disabled; no module initialization opens
a network connection. No Electron IPC/renderer, user account, actual token,
provider connection or live API request was used in tests.

It complements the [EventSub controller](TWITCH_EVENTSUB_READER.md).
A bounded WebSocket client and owner-controlled live connection/OAuth
implementation are still required. The repository's locked dependencies
do not include a bounded WebSocket library; Node's global WebSocket does
not expose the needed pre-allocation maximum frame/message bound. We do
not substitute an unbounded socket. This helper cannot connect to the
EventSub stream or receive live chat on its own.

## Official endpoints and scope

- [Twitch token validation](https://dev.twitch.tv/docs/authentication/validate-tokens/)
  is implemented as a fixed `GET https://id.twitch.tv/oauth2/validate`,
  using the supplied user access token only in the OAuth Authorization
  header. The response must match the explicitly configured client ID,
  read-as user ID, include `user:read:chat`, and have a positive bounded
  expiry. The returned attestation is compatible with the controller:
  user ID, exactly the required scope, local validation/expiry timestamps
  and fixed validation kind. No raw response or credential is returned.
- [Twitch EventSub subscription reference](https://dev.twitch.tv/docs/eventsub/reference/chat/#channel-chat-message)
  and [EventSub create subscription](https://dev.twitch.tv/docs/api/reference/#create-eventsub-subscription):
  the fixed `POST https://api.twitch.tv/helix/eventsub/subscriptions`
  includes Bearer and Client-Id headers. Only the exact controller
  `channel.chat.message` version 1, selected broadcaster/read-as user
  and provider-issued WebSocket session body are accepted. No webhook,
  moderation, posting, arbitrary endpoint or additional capability.
  A fresh validation of the same supplied token precedes the POST, avoiding
  a stored token or token-hash authorization cache.

`createTwitchHttps(config, deps)` uses the real Node HTTPS implementation
by default. An enabled configuration requires `enabled:true`, explicit
`clientId`, `broadcasterId` and `readAsUserId`. Neither construction
nor status performs network operations. Only the trusted future caller
may invoke `validate(token)` or `subscribe(token, controllerRequest)`,
with an explicitly consented in-memory user credential. For subscription
success the result is a bounded canonical projection of exactly one
matching enabled provider subscription with a UUID and matching selected
condition/session. This projection alone is sent to the controller's
`subscriptionResult(generation,httpStatus,body)`. Refusal responses
carry only the HTTP status and empty JSON (or generic error), not raw
external messages.

There is no generic URL or HTTP helper exposed. Input property keys and
scope are checked, supplied token is bounded ASCII without header
characters, and a token cannot be inserted into the subscription body
or returned projection. Credentials are passed per call and not retained
between operations or in any database/log/status. JavaScript and HTTP
client temporary memory cannot promise cryptographic zeroization. A
future OS credential store and authorized OAuth acquisition/refresh
boundary remain unimplemented. Never expose these methods to renderer,
chat, models or user-provided task content.

## Safe request behavior

Only fixed HTTPS hosts, port 443, and known methods/paths are constructed
internally. Requests enforce certificate verification and TLS 1.2 or
higher, no shared Agent, no redirects (3xx refusal, never followed),
no compressed response, capped 8 KiB response headers and streamed
64 KiB response bodies with length/read/UTF-8 checks. No external
response error strings, raw headers, URLs with credential data, or
unvalidated response bodies are surfaced. Status does not expose
selected account identifiers.

A single absolute eight-second deadline covers the entire validation
or validation-plus-POST operation; timeout/abort destroys the active
request and rejects. This is not two independent eight-second windows.
One flight per explicitly enabled helper; concurrent requests fail
closed. `stop()` is terminal and cancels active work. The privileged
future transport must stop/cancel the relevant helper when the matching
controller generation closes, including an elapsed welcome deadline,
and ignore late callbacks. It must verify the actual token with this
boundary when commencing or revalidating a connection, use the
controller's fresh session, apply correct TLS/preallocation-bounded
WebSocket handling and require a separate explicit user authorization
before any account access. This slice does not itself issue or own a
WebSocket session and does not prove the POST will succeed on the
actual provider.

## Validation evidence

Nine tests inject synthetic Node-style HTTP requests and streamed
responses; no DNS, network or real credentials. They exercise disabled
setup; malformed config/token refusal before request; exact client/user,
scope and expiry validation; correct endpoint, headers and body using
fixture values; same-token prevalidation before POST; canonical response
accepted by the actual EventSub controller; arbitrary URL/method/scope/
body/foreign subscription refusal; redirects, compression, oversize
stream/header length, invalid UTF-8 and abort; fixed refusal response
without sensitive text; single flight, terminal stop and one deterministic
operation timeout spanning both requests. Combined with the ten local
EventSub reader and seven cosmetic gate tests, the focused run passed
26/26. Provider network behavior, actual OAuth permissions, live response,
socket allocation, chat latency, UI and platform compatibility remain
unverified.

Offline core rehearsal exited 0. Final full source suite: 707 tests,
687 passed, one intended skip and 19 unchanged Discord AF_UNIX socket
permission failures (host EPERM). Not a full green result.
