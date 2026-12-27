# Beyond the Curtain — offline social chat proposal gate

This is an isolated, dependency-free CommonJS validation and rate-limiting
foundation for later Twitch, YouTube and Kick adapters. It is not a
network integration, connection, viewer identity service, or a working live
chat UI. The tests manually supply normalized local fixture data. No user
account, authorization token, device, stream, platform API or model is used.

## Contract and explicit enablement

The trusted local controller can construct `createChatGate(config, now)`
from `src/core/curtain-chat-gate.js`. The default configuration is disabled.
The only supported enabled configuration supplies a single explicit scope
and a nonempty exact allowed-command list, for example:

```js
const {createChatGate, EVENT_SCHEMA} = require('./src/core/curtain-chat-gate');
const gate = createChatGate({
  enabled: true,
  scope: {platform: 'twitch', channelId: 'local-fixture-channel',
    sessionId: 'local-fixture-session'},
  allow: ['!lights']
}, () => 1000000);
const result = gate.review({
  schema: EVENT_SCHEMA,
  platform: 'twitch', channelId: 'local-fixture-channel',
  sessionId: 'local-fixture-session', messageId: 'fixture-message-1',
  authorId: 'fixture-viewer-1', receivedAtMs: 1000000, text: '!lights'
});
gate.stop();
```

This example is manual synthetic data, **not a live Twitch event**.
A future transport must authenticate/connect with the owner's express
authorization using official APIs, normalize fields itself, bind the
selected platform/channel to that connection, assign a new trusted local
session identifier and trusted local receipt timestamp, and never honor
chat content as identity or control-plane instructions. This module
validates shape and matching scope, not provider authentication. It does
not imply that any particular provider supplies the fields in this format.

The versioned event accepts only eight data fields:

| Field | Constraint |
|---|---|
| schema | `liminal-chat-event/1` |
| platform | `twitch`, `youtube`, or `kick` (future adapter labels) |
| channelId, sessionId, messageId, authorId | Nonempty ASCII identifiers, maximum 128 characters; alphanumeric first, then alphanumeric or `_.:-` |
| receivedAtMs | Nonnegative safe whole milliseconds, from trusted local ingress |
| text | 1–500 UTF-16 code units, no control, format/bidi, surrogate or line/paragraph separator characters |

Unknown fields, accessors, inherited non-plain objects, invalid identifiers
or malformed types are refused. `validateEvent` copies only those exact
fields. A valid text payload is untrusted inert text, not a prompt or HTML.
The gate does not display, log, persist, interpolate or forward text.
Ordinary text, URLs, mock badges, role claims, publishing requests,
`!project`, shell or tool commands never produce a proposal.

Only these fixed case-sensitive whole-message matches exist:

| Command | Cosmetic proposal effect |
|---|---|
| `!lights` | `lights-accent` |
| `!dance` | `dance-gesture` |
| `!weather` | `weather-mist` |

No arguments, whitespace normalization, arbitrary colors, targets, paths,
user-selected entities or other effects are accepted. Even in an enabled
gate each command must be in the explicit local allowlist. A successful
review returns exactly a fixed typed proposal, for example
`{status:'proposed',proposal:{schema:'liminal-cosmetic-proposal/1',kind:'cosmetic-only',effect:'lights-accent'}}`.
It contains no viewer identifiers, text, arbitrary fields, permissions or
dispatch action. Nothing actually changes lighting, animates a viewer,
modifies weather, or affects application state. A future separately reviewed
trusted UI renderer may consume these cosmetic proposals locally; they must
never reach privileged systems, model prompts, tools or operating commands.

## Budget, replay and stop

Per gate instance:

- Fixed one platform/channel/session scope; mismatched events are denied
  before occupying replay memory.
- Trusted local clock controls all limits. Future, aged 120 seconds or more,
  invalid, unavailable and clock-rollback receipts are denied.
- Each accepted in-scope fresh message ID, including noncommands and
  denied-command attempts, is remembered for 240 seconds. Duplicates are
  blocked regardless of claimed author or edited text. Maximum 512 recent
  IDs; at capacity the gate refuses new IDs until expiry rather than
  evicting a protected recent entry.
- Maximum four cosmetic proposals per rolling 60 seconds; 15-second
  per-author and 5-second per-effect cooldown. IDs/cooldown windows are
  bounded in memory. No real-world identity or privilege is inferred from
  the author ID. These are proposal limits, not transport bandwidth limits.
- `stop()` is terminal for this gate instance, clears its bounded caches,
  and cannot be reversed through an event or chat. There is no generic
  resume, mutation, transport, execution or effect callback. A future
  owner-controlled enablement flow must explicitly construct a new gate
  with a fresh session ID to resume; do not treat gate creation as consent.

These are volatile, single-instance limits and duplicate checks, not a
permanent anti-replay store. A trusted adapter must preserve actual stable
message IDs and its normal platform replay semantics; re-stamping an old
message after expiry or constructing a new session is not prevented by
this module alone. Multiple simultaneous future connections need a separately
reviewed shared global quota/stop controller. No per-viewer data is stored
on disk. Gate status exposes only counts and enable/stop state.

## Evidence

Seven actual Node tests use deterministic local clock and normalized
fixtures: explicit enablement/immutability, malformed shape/accessor and
privilege rejection, exact commands only, scope/freshness/clock rollback
and duplicate rejection, deterministic per-author/effect/global limit,
512-entry fail-closed capacity and terminal stop, and independent sessions.
No connection, graphics, platform event subscription, account identity,
viewer avatar, moderation, persistence or public release is proved.

Local offline core rehearsal exited 0. Full Electron source test suite:
683 total, 663 passed, one intended skip, and 19 unchanged Discord
AF_UNIX socket permission failures (host EPERM). Not a full green result;
no hosted/native checks were run for this slice.
