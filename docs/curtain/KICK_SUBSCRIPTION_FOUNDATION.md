# Kick subscription control foundation (privileged, inert by default)

No actual Kick account, token, webhook, API request, public URL, listener,
tunnel, OAuth registration, relay deployment, notification, or renderer
connection is configured by this code. It is a bounded HTTPS client for
a future **separately authorized owner action** in a privileged process.
Importing the module or constructing the disabled instance sends nothing.
Nothing starts automatically, retries a mutation, or cleans up subscriptions
outside this manager's own verified identity.

## Official API contract reviewed (2026-12-25)

The [official Kick Subscribe to Events OpenAPI markdown](https://docs.kick.com/events/subscribe-to-events.md)
documents both token types, GET filtering by numeric `broadcaster_user_id`,
POST with method `webhook` and event name/version, and DELETE with an exploded
query array of subscription IDs; successful POST is HTTP 200 with per-event
subscription ID, and successful DELETE is HTTP 204. The [event type table](https://github.com/KickEngineering/KickDevDocs/blob/main/events/event-types.md)
defines `chat.message.sent` v1.

**Important token distinction:** POST explicitly ignores the broadcaster
parameter for a User Access Token, inferring the broadcaster from the token
instead; an App Access Token must include the selected broadcaster ID.
The [scope documentation](https://github.com/KickEngineering/KickDevDocs/blob/main/getting-started/scopes.md)
identifies `events:subscribe` as the user-token permission needed for these
mutations, while the app-token operation requires no user OAuth scope in the
published OpenAPI. The [current official token introspection contract](https://docs.kick.com/getting-started/generating-tokens-oauth2-flow.md)
uses a Bearer POST to `https://id.kick.com/oauth/token/introspect` and returns
active, client ID, token type, scope and expiry, but not a user ID. Therefore
this foundation supports **only directly introspected app tokens**. User
tokens are refused before subscription list/create/delete even if granted
`events:subscribe`; a caller declaration cannot overcome the missing
selected-broadcaster guarantee. There is no scope escalation or token exchange.

## Privilege and exact route

The future controller must externally validate owner authorization and
the intended relay configuration before enabling this module. Its required
data-only config has this shape:

```js
createKickSubscriptions({
  enabled: true,
  relay: {
    authorized: true, ownerId: "<local owner>", routeId: "<local route>",
    clientId: "<reviewed Kick OAuth client>", appId: "<reviewed Kick app>",
    broadcasterId: 42, channelSlug: "<reviewed selected channel>",
    sessionId: "<local session>"
  }
})
```

The example is inert configuration syntax only; the synthetic number and
placeholder labels are not an account. The privileged caller supplies this
attestation from a previously approved relay setup, not a chat message,
renderer, or remote sender. It does not prove a public endpoint exists,
is registered, or is working: [Kick's official setup](https://github.com/KickEngineering/KickDevDocs/blob/main/events/introduction.md)
requires a public URL for real delivery. No arbitrary URL or public
endpoint is accepted by this manager, no registration is attempted and no
delivery is inferred from the subscription result. The expected client ID
and app ID are independently configured and verified against the provider
response fields, not assumed interchangeable.

The only mutation is the owner's explicit `create(token)`. The client
introspects the same supplied token, verifies active app type, expected
client, and live expiry, reads the selected broadcaster's subscription list,
and refuses if any chat subscription already exists or the scoped listing
is ambiguous. It sends exactly one `chat.message.sent` v1 webhook POST
with the configured numeric broadcaster. It does not claim success solely
from HTTP 200: the returned ID must then appear as the sole matching
chat subscription in a fresh bounded GET, with exact expected app,
broadcaster, event type, version and method. No unrelated listing rows
are returned to the caller.

A well-formed returned ID whose post-create GET cannot establish scope is
held internally as `pending-verification`; explicit `verifyPending(token)`
can perform a same-token, read-only listing check. Missing or malformed
create responses, transport failures, cancellation after POST or other
ambiguous outcomes leave `uncertain-create`; the instance never retries,
adopts a possibly preexisting ID, or invents a cleanup. A later explicit
owner review of the provider console is needed when the exact ID was not
verified. Listing can fail transiently; no live delivery claim is made.

`remove(token, subscriptionId)` accepts only the exact manager-created,
verified ID and the same bearer used to create it. A fresh direct
introspection and scoped GET must still confirm that sole exact row.
It issues one DELETE with that one validated ID, no broad deletion.
204 with empty body is the provider's acknowledgment, not independent
proof of webhook cessation. Ambiguous deletion becomes terminal
`uncertain-delete`; no repeated delete. If a fresh list does not establish
the scope, no deletion is issued. Multiple independently constructed
managers or application instances are not a global mutation lock; future
production integration needs a singleton control path and durable
reconciliation across restarts.

## HTTPS/credentials and bounded behavior

Only fixed HTTPS hosts `id.kick.com` and `api.kick.com`, port 443, fixed
paths, TLS certificate verification and TLS 1.2 minimum are used. The
caller cannot provide URL, proxy, TLS override, or alternate endpoint.
No redirects or compressed responses, no raw response/error disclosure.
Response bytes are capped at 64 KiB, 16 KiB headers, 1024 chunks and 256
listing rows. Duplicate framing and duplicate JSON object keys, malformed
UTF-8, excess nesting, credential reflection and malformed response shapes
refuse. One absolute monotonic eight-second deadline covers each entire
explicit operation, and expiry is rechecked before further requests.
Stop cancels the active request and is terminal; an already transmitted
mutation may still occur upstream and is reported as uncertain.

Raw bearer tokens are supplied per explicit privileged call, never stored
in files, logs, status, renderer or returned objects. The ephemeral
manager retains only a keyed HMAC correlation tag and owned subscription
ID in memory while later same-token reconciliation/removal is possible;
the key/tag is cleared on stop and the tag on acknowledged deletion.
A replacement token or restarted manager is not silently granted deletion
authority. Shared bounded credential-reflection guarding detects literal
and percent-encoded reflection, not every possible obfuscation. Only the
safe verified/deleted exact subscription identity, selected broadcaster,
event, version and method are returned to the privileged caller; no
raw provider records or tokens. There is no IPC or UI exposing this API.

## Validation and release limitations

`node --test test/kick-subscriptions.test.js test/kick-webhook.test.js test/kick-relay.test.js test/curtain-chat-gate.test.js`
uses synthetic request/response streams and real synthetic RSA signing for
the existing relay. It validates fixed HTTP method/path/TLS selections,
app versus user token behavior, owner config, preflight, single structured
POST and exact verification, duplicate/foreign/missing rows, pending and
unknown create, same-token-only exact DELETE and 204, malformed/oversized
responses, reflection, clock/expiry/deadline, cancellation and no retry.
No actual provider API, credentials, key, public listener, account
authentication, relay registration or delivery was tested. Native
integration, real token consent and app access, relay authorization and
internet deployment remain separate owner-approved gates.
