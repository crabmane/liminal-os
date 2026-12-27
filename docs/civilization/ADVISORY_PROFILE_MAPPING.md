# Exact persisted provider to advisory profile selection

This pure helper does not arrange provider access or consent. The normal
provider config and operation stay unchanged. The caller can propose an
advisory-only profile by calling `mapPersistedAdvisoryProfile(config)`.
A nonmatch yields null. A match yields a fresh frozen
`{kind,model,keyEnv}` with no endpoint, secret, remote flag or approval.
It must enter the same current owner scope and explicit one-use
external-data-transfer review as an independently entered advisory profile.
Previously enabling a remote ordinary endpoint is not permission to send
any new request, and the reviewed route must show the direct provider/API.

## Verified compatibility bases

Existing `providers.validate` removes trailing slashes before storing
the ordinary base. The helper accepts only these exact persisted strings
and exactly five enumerable own data fields:
`{kind:'openai-compatible',model,endpoint,keyEnv,remote:true}`.

| Canonical persisted base | Distinct advisory mode |
|---|---|
| `https://api.openai.com/v1` | OpenAI Chat Completions |
| `https://api.anthropic.com/v1` | Anthropic native Messages |
| `https://generativelanguage.googleapis.com/v1beta/openai` | Gemini native GenerateContent |

The OpenAI endpoint is documented in the
[Chat Completions API](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create).
Anthropic's [OpenAI SDK compatibility](https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk)
documents its compatible base with a Claude Developer API key and Claude
model. It prefers the native API for most production use. The
[API overview](https://platform.claude.com/docs/en/api/overview) documents
native API authentication. Keys requiring extra workspace headers are
not supported by the current direct adapter; no workaround or retry.
Google's [OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai)
documents its corresponding base and Gemini API key, recommending
native Gemini for direct integrations. Its [API key guide](https://ai.google.dev/gemini-api/docs/api-key)
names the GEMINI_API_KEY and GOOGLE_API_KEY environment variables.
Sources checked 2026-12-25.

The helper carries the exact existing model string and named key reference,
subject to the corresponding direct adapter validator. It refuses
ambiguous bare or latest/current/default aliases, alternate provider
families, wrong key-variable names, and whitespace. Gemini permits
GEMINI_API_KEY, a clearly scoped GEMINI_*_API_KEY reference, or
GOOGLE_API_KEY without fallback or precedence logic. Anthropic and
OpenAI use their corresponding scoped API key variable formats. The
fact that a configuration matches is not a claim that the named key
exists, that the model is available, or that billing/permissions permit
the request. Existing direct model response validation still applies.
Consumer login/subscription or free quota is not assumed.

No URL parsing, HTTP, model discovery, environment access, credential
lookup, fallback, profile edit or automatic approval happens during
selection. Reject URL aliases, trailing slash on raw input, userinfo,
case/port variations, query/fragment, other endpoints, accessors,
proxies, inherited or extra fields. A user with an unsupported endpoint
or key format must explicitly choose a supported advisory profile later;
no provider or credential substitution is made.

Synthetic tests: `node --test test/advisory-profile.test.js`.
No live provider call was made. This change implements only the mapping
helper and tests, not integration into Council execution.
