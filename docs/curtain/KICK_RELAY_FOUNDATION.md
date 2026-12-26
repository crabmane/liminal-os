# Optional Kick relay foundation (in-process only)

This is a bounded, disabled-by-default **local intake component**, not a deployed
webhook, browser client, authenticated Kick session, or live integration.
There is no listener, URL registration, tunnel, key download, OAuth, secret
access, publication, command execution, renderer IPC, or automatic startup.
A future privileged controller must obtain separate owner authorization before
exposing any endpoint or registering a subscription. No actual Kick key,
account, event, or network request was used in this implementation.

## Trust and routing boundary

The reviewed [Kick webhook security documentation](https://github.com/KickEngineering/KickDevDocs/blob/main/events/webhook-security.md)
describes RSA PKCS#1 v1.5/SHA-256 verification over the delivery message ID,
timestamp and exact raw body separated by periods. Subscription ID, event
type and version are **not signed**. Pass the original raw request bytes,
not reserialized JSON. The official public key may rotate; this foundation
accepts only a privileged caller-supplied trusted RSA public key. It does not
download or hardcode a public key. [Kick's event setup documentation](https://github.com/KickEngineering/KickDevDocs/blob/main/events/introduction.md)
requires an internet-reachable registered webhook for actual deliveries; that
deployment is intentionally not implemented or authorized here.

The privileged caller constructs `createKickRelay({enabled:true, routes, publicKey})`
using reviewed route records, each exactly
`{routeId, ownerId, broadcasterId, channelSlug, subscriptionId, sessionId}`.
Route ID is a local bounded identifier chosen by the trusted transport adapter,
not a subscription header, an owner supplied by a remote request, or an
arbitrary URL. Every exact route has one configured owner. Two configured
aliases for one signed broadcaster are allowed only when owner, channel slug
and local session all match; a subscription ID cannot be used for two routes.
The signature must verify and the signed broadcaster ID and slug must match
that explicit configuration. Unsigned headers are additional refusals, never
proof of delivery scope or authorization.

A single relay group shares a monotonic receipt clock and bounded replay
ledger across its receiver aliases. Both signed delivery IDs (global within
that group) and signed chat message IDs (per broadcaster) are held for the
full accepted freshness window; capacity refuses rather than evicting live
records. A separate instance/process does not share this in-memory replay
state. Public deployment would need a single authoritative intake or durable
cross-process/restart replay protection, account authorization, current-key
rotation, transport authentication/configuration, rate limiting, monitoring,
and reviewed handling of retries. Stop is terminal for this instance; it
does not silently create a new receiver.

## Bounded local interface

`receive(routeId, method, rawHeaders, readable)` accepts a Node Readable
containing the exact byte chunks from a privileged caller. Before consuming
the stream, it refuses unknown routes, non-POST, invalid/duplicate
framing, unsupported encoding, excess headers (64 pairs, 16 KiB total), stale
signed-header timestamps and invalid signature shape. JSON with identity
encoding is supported, with one positive content length up to 64 KiB or
explicit chunked framing, not both. No decompression. Receipt rechecks
freshness and the full signature at completion, including actual body size,
body timestamps, signed event fields and scope. It caps the raw body at
64 KiB, 1024 chunks, eight in-flight streams, and a three-second wall-clock
deadline (a smaller timeout can be configured by the privileged caller).
Malformed streams, close, error, mismatched lengths and cancellation refuse.
Early refusal destroys the supplied stream without reading it; there is no
HTTP status handling or external listener here.

The verified intake returns only `{status:'verified'}` (or an ignored
reason). It does not dispatch a command or produce a visual effect. A trusted
caller can explicitly drain a configured owner's in-memory feed with
`drain(ownerId)`. The manager does not authenticate the caller: this is a
privileged in-process method, not a renderer or network interface. The
bounded global queue holds at most 128 normalized records. The owner view
includes only platform, local receipt time, and untrusted plain chat text;
it excludes raw signature, subscription, channel, message, author IDs,
profile metadata and keys. Existing detectable credential patterns are
redacted; this is not perfect DLP or an assurance that public chat text
contains no sensitive data. Do not automatically execute any text. No
network, private file, or AI provider authority is granted. Queue pressure
can refuse an event; if capacity fills while a signature is being checked,
its verified replay claim remains held even though its feed record is dropped.
Stop clears pending streams, replay ledger and queue. Reconstructing an
instance requires the caller's separate explicit local configuration.

## Source validation

`node --test test/kick-webhook.test.js test/kick-relay.test.js` exercises
synthetic RSA keypairs/signatures, original verifier regression, signed
broadcaster/slug checking, forged unsigned subscription route, same-owner
aliases and cross-owner refusal, duplicates and shared capacity/expiry, real
stream chunks, pre-body refusal without reading, malformed/chunked/framing and
header mutation, wrong key/tampered body, timeout, stale completion, clock
rollback, queue limits, owner-only metadata projection with pattern redaction,
and terminal cancellation. The tests do not bind a socket, use a real Kick
key, exchange OAuth, register a webhook or claim a live integration.
