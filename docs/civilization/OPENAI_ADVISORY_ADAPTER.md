# Direct OpenAI advisory transport (standalone)

This module is not the ordinary tool-capable provider and is not registered
with the Council UI or task runner by this change. A trusted native caller
must present the exact review and obtain owner approval, never manufacture it.

`prepareOpenAI(config,{scope,messages,maxOutputTokens,timeoutMs},
{currentScope,readEnv,fetchImpl})` returns frozen `review`, `fingerprint`
and one-use `run(approval,{signal})`. Config accepts only
`{kind:'openai-advisory',model,keyEnv}`. Model is a bounded GPT or O-series
identifier, not a promise of availability. Choose an exact Chat Completions
model ID; a different returned model (including alias resolution) is refused.
No key lookup or request happens during preparation. Execution requires
the still-current owner/organization/world/instance, matching one-use
fingerprint, explicit external transfer approval and abort signal.
Only the named `OPENAI_API_KEY` or `OPENAI_*_API_KEY` is resolved by the
trusted caller after approval, never an implicit environment enumeration.
A consumer ChatGPT subscription does not provide API credentials.

The fixed API endpoint is `https://api.openai.com/v1/chat/completions`.
A leading local system message maps to the documented developer role.
The body sets `max_completion_tokens`, `n:1`, `stream:false`, and
`store:false`, and sends text only. No tools, execution, delegation,
fallback, retry, arbitrary endpoint, media, or stored conversation ID.
The completion cap includes reasoning tokens. Storage opt-out does not
promise zero provider retention. Cancelled/timed-out requests may still
be processed or billed remotely.

Bounds: 32 alternating messages, 64 KiB request and visible text,
4,096 completion tokens, 120 seconds, 256 KiB response and 4,096
nonempty response fragments. Redirects, compression, invalid UTF-8,
duplicate JSON keys, excessive nesting, malformed typed-array reader records,
shadowed intrinsic byte spans, foreign model, non-text/tool
response, refusal, annotations and inconsistent usage are refused.
Only visible literal advisory text, finish enum, empty tool calls and
reported integer usage counts (null if unavailable) are returned.
Reasoning count is numeric telemetry, never hidden reasoning text.
No cost is calculated. Raw response, headers, errors, IDs, private fields
and reasoning are not returned. Known auxiliary trace reflection into
visible content is refused. Known API key and common reversible
reflection encodings are refused; arbitrary transformed secrets cannot
be excluded with certainty.

Official reference reviewed 2026-12-25:
[Create chat completion](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)
(fixed request, developer input, token limit, store and response fields).
[OpenAI API pricing](https://platform.openai.com/pricing/) (no consumer
subscription entitlement or actual cost claim).

Run `node --test test/openai-advisory.test.js`. All tests use synthetic
responses and credentials; no live inference or charge. Native model
availability, billing, owner-consent UI and Council integration are
separate gates.
