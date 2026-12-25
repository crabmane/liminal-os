# Technology District — local LM Studio reported model counts

The existing Server Room now includes a separate Model Lab diagnostic for
the fixed `GET http://127.0.0.1:1234/api/v1/models` endpoint. The [official
LM Studio REST v1 list reference](https://lmstudio.ai/docs/developer/rest/list)
documents model categories and loaded instances; its [quickstart](https://lmstudio.ai/docs/developer/rest/quickstart)
describes the default local port and optional API token authentication.
This is not model selection, model management, installation, inference or
a substitute for the existing configured OpenAI-compatible provider.

Opening the room sends nothing. Choose **Review local LM Studio model counts**
for a native Cancel-default dialog, followed by **Read approved LM Studio
counts** in the still-mounted Server Room. The separate one-use receipt
is bound to the exact native owner window, organization and opened world
instance and expires in 30 seconds. It cannot authorize the separate
Ollama version diagnostic. There is no URL, host, path, query, credential,
prompt, request body, load/unload/download, retry, redirect, fallback,
autostart, background monitoring or persistent permission. Auth-required
servers simply return unavailable; do not turn off authentication to use
this optional diagnostic.

The shared fixed local HTTP implementation accepts only bounded HTTP 200
JSON identity encoding (4 KiB headers, 256 KiB framed body, 512 fragments).
A bounded UTF-8 parser rejects duplicate keys, unknown fields, excessive
nesting, malformed metadata, duplicate identifiers, more than 128 listed
models or 256 loaded instances, or malformed types, rather than reporting
a partial or guessed count. Type-specific metadata follows the documented
REST v1 schema: nonapplicable fields are refused, embedding loaded settings
are context-only, null maximum context is accepted only for decision
models, and variant lists and selected variant must occur together.
Documented optional fields remain optional within their applicable types.
This conservative schema may refuse new or differently shaped server
versions rather than silently accepting uncertain inventory. The projection
includes only total reported
available models, counts by documented type (LLM, embedding, decision),
number with one or more loaded instances, and total loaded instances,
with a UTC receipt timestamp. Zero is reported only from the actual empty
or unloaded list, not errors. Names, identifiers, descriptions, paths,
configuration, capabilities and raw data are never sent to the renderer or
stored/logged by the diagnostic. The native process transiently receives
the bounded documented metadata to validate and count it.

The same scoped cleanup and three-second monotonic deadline as the Ollama
diagnostic apply. A blocked event loop or OS cleanup has no hard wall-time
guarantee. Framed-body validation does not prove every later raw wire
byte absent; after a valid response the client closes its one connection.
Observed local closure is not proof the remote peer voluntarily closed.
Departure clears the result and requests cancellation; Stop All, world
or organization transition and normal quit revoke the native lease.
The native handler cannot attest DOM mount; if cancellation IPC is lost,
a genuine separately approved captured same-world receipt can authorize
only its one fixed read until expired, consumed or natively revoked. Normal
Station UI does not dispatch stale approval.

A loopback process can impersonate or relay the endpoint. These are
endpoint-reported counts, not proof of LM Studio identity, actual local
model files, inference readiness, capabilities, privacy, hardware or
availability of any specific model. No live service, credentials, model
or external network was accessed by the tests: actual ephemeral loopback
TCP served synthetic documented-shape metadata. Native graphical dialogs,
actual LM Studio interoperability and physical platforms remain unverified.
