# Home Assistant local reachability (source foundation)

This is a deliberately narrow Server Room / home-controls dependency,
not a configured Home Assistant integration. Nothing calls it automatically;
there is no renderer IPC, installed service, native dialog or user-facing
route yet. The existing local resource inventory and Docker read are
unchanged.

## One explicit check, never a login or device action

The trusted main caller can prepare
`prepareHomeAssistantReachability({scope},{currentScope})`. Preparation is
inert: no connection, environment credential lookup, DNS or detection.
It produces a frozen review of one fixed unauthenticated HTTP GET to
`http://127.0.0.1:8123/api/` and exact fingerprint. A future main-owned,
Cancel-default native consent should present this review, including its
warning, then issue a separate current, explicit dispatch. The source seam
requires exact `{approved:true,approvedLocalHomeAssistant:true,fingerprint}`
and AbortSignal. This is not a renderer-supplied permission boundary: only
trusted main code may prepare or dispatch. Every run attempt consumes the
ticket, which expires after 60 seconds. Execution ends at the earlier of
that absolute expiry or three seconds from dispatch; no callback extends
the review. Organization, world, runtime
instance and owner must remain exactly current before dispatch, each
message/fragment, and result. Revocation discards the observation.

The official REST documentation requires an access token for requests.
Therefore a 401 from this path is an expected possible observation, not
successful Home Assistant authentication. **An unauthenticated API request
may be logged as an authentication failure and contribute to configured IP
banning.** Do not use this as polling or automated monitoring; do not
repeat a denied check or change the service's authentication or IP-ban
configuration to make it work. Never approve unless you already trust the
local machine and expect a service at that address. A separately approved
future credential management flow is outside this slice.

The result projects only fixed fields: version, HTTP status, observation
status, `authenticated:false`, and `identityVerified:false`.

- `http-authentication-required` (401): a local HTTP service sent 401
  headers. The body and challenge values are not read/projected. This
  does not confirm which program answered.
- `documented-api-signature` (200): the bounded complete JSON message
  exactly matches the documented `{"message":"API running."}` shape, with
  optional JSON whitespace. Extra fields, aliases, duplicate keys and
  malformed content are refused. The response may be imitated or relayed;
  do not label the endpoint authenticated, verified, or controlling devices.
- Other, incompatible, unsafe, incomplete, timeout or cancelled responses
  are unavailable. They do not prove Home Assistant is stopped, absent or
  unreachable by another supported configuration.

No device, entity, location, configuration, version, service, automation,
event, history, settings, tokens, passwords, cookies, raw response/header
strings or errors are collected in the result. This is not a data export
or service action. No persistence, event log, API calls to alternate paths,
scanning, remote host, redirects, proxy discovery, login, HTTP auth,
commands, installation, service startup or changing security settings.

## Bounds and limits

Fixed numeric IPv4 loopback, port 8123, path including the trailing slash;
no DNS, dynamic host, alternate port, remote fallback, HTTPS upgrade,
credentials or retry. 8123 is the standard frontend port for a Container
or a configuration explicitly serving that port; the current official REST
docs say Supervisor-managed installs such as Home Assistant OS default to
port 80. That and every other port, TLS or reverse proxy are intentionally
unsupported; do not change the service configuration just for this probe. Loopback is
not attestation of who owns the process or of where it may relay traffic.
One fresh non-pooled request, one active process-wide lease until observed
request/response/socket closure. A monotonic deadline (at most three seconds and never past consent expiry) and
abort close the transport; a genuinely unclosed transport remains leased
instead of starting more requests. Native clock is checked before and
after scope callbacks and chunks. At most 8 KiB/64 response headers,
1 KiB/128 nonempty body fragments, exact declared length if present.
HTTP 401 is header-only: body is destroyed without application collection.
No compression, ambiguous length/transfer encoding, duplicate headers,
known proxy/redirect headers, upgrade or trailers. HTTP body framing is
Node's parsed message boundary; no claim is made about trailing raw bytes
outside that frame. No second response/frame is requested or projected.

## Official sources (checked 2026-12-25)

- [Home Assistant REST API](https://contributors.home-assistant.io/core/internals/rest-api/)
  (token requirement, Container/configured 8123 versus Supervisor/OS default 80, 401 and GET /api/ documented
  response).
- [Home Assistant HTTP integration, IP filtering and banning](https://www.home-assistant.io/integrations/http/#ip-filtering-and-banning)
  (configurable IP banning following authentication failures).

## Verification

```sh
node --test test/home-assistant-reachability.test.js
LIMINAL_TEST_HOME_ASSISTANT_TCP=1 node --test test/home-assistant-reachability.test.js
```

Synthetic tests exercise exact consent, one-use scope/abort, fixed
request, response limits, malformed and sensitive data refusal, one
leased request, late cancellation, monotonic timeout and exact absolute
review-expiry refusal even if a scope callback advances the clock. The optional
IPv4 test runs a real disposable HTTP listener bound to an OS-assigned
loopback port; a trusted test transport asserts the exact production
destination before substituting only that fixture's port. The actual
GET request path, headers, 200 signature, 401 response and redirect refusal
are verified. The fixture does not connect to a real Home Assistant
daemon, host/account, device or external server. With the optional test
enabled all ten tests passed in the development environment. Live
behavior, native approval/Server Room integration, TLS, actual service
identity and cross-edition parity remain unverified.
