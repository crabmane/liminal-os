# Technology District — local Ollama version check

The existing Server Room exposes a Model Lab diagnostic for one explicitly
authorized request to the fixed numeric IPv4 loopback endpoint
`GET http://127.0.0.1:11434/api/version`, documented by [Ollama's official
API reference](https://github.com/ollama/ollama/blob/main/docs/api.md#version).
Existing Chat and Command model discovery already use `/api/tags`; the
new diagnostic does not duplicate that inventory or select models.

Opening the room sends nothing. Choose **Review local Ollama version check**
for a main-owned native Cancel-default approval; then choose **Read approved
local version** separately within the current mounted room. The one-use
receipt is bound to the exact current owner window, organization and opened
world instance, and expires in 30 seconds. No renderer-supplied URL, query,
model name, credential, request body, fallback, redirect, discovery,
installation, startup, inference, background timer or persistent permission
is accepted. Departure clears the displayed data and requests cancellation;
world/org change, Stop All and normal quit revoke the native lease. The
actual transport lease remains held until observed request, response and
socket closure; an undelivered renderer cancel is not a guarantee of
cancellation and the UI directs the owner to Stop All. The trusted native
handler cannot attest renderer DOM mount: a genuine separately approved
same-world receipt retained after lost cancellation IPC can authorize
only its one fixed GET until consumed, expired or natively revoked.
The normal Station UI will not automatically dispatch stale approval.

The response must be HTTP 200 JSON, identity encoding, capped 4 KiB
headers and 1 KiB body, with exactly one literal version key and a bounded
numeric version (optionally alpha/beta/rc). Other custom version labels,
duplicate members, extra fields, malformed responses, redirects,
proxy-marked headers and errors are refused, not displayed. The only
projection is the endpoint-reported version and UTC completion timestamp,
not arbitrary server data. Node validates the framed HTTP response body,
not the absence of every later raw wire byte. A peer may keep its side
open or attempt delayed trailing bytes beyond Content-Length after the
valid framed response; the client actively closes its one connection
and displays only the validated version. Observed local connection
closure is not remote-side attestation or proof that the peer voluntarily
closed. A three-second monotonic transport deadline
prevents further accepted work after expiry; a blocked event loop or
underlying OS cleanup cannot be guaranteed to complete within a fixed
wall time. No logs or storage are created by the diagnostic.

A local process may impersonate the endpoint or relay requests elsewhere.
The version is not proof that Ollama itself is running, installed models
are available, generation works, or future prompts will remain private.
A missing version response does not imply that no models are installed;
unavailable is simply unavailable. No model health or live inference is inferred. The tests use
actual disposable local TCP at ephemeral ports with a trusted test-only
transport adapter and synthetic version responses, not a real Ollama daemon,
user models, credentials or cloud call. Native graphical dialog and
physical-platform validation remain open.
