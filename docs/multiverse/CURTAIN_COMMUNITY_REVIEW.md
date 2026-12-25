# Curtain community: bounded local cosmetic review foundation

This is an **unwired privileged source foundation**, not a livestream feature,
renderer, native consent dialog, overlay, or actual rendered effect. Existing
Broadcast chat readers, Godot editions and the ordinary chat display are
unchanged. No provider request, account, real viewer interaction, model,
filesystem, task, publishing, permission, tool, shell, or network action is
performed by this module.

## Contract and authority

`src/core/curtain-community-review.js` composes the existing
`curtain-chat-gate.js` in a single process-wide active lane, disabled by
default. A future trusted main-side controller must supply the exact
current organization ID, world ID, instance identity, owner identity,
platform, channel ID and authorized adapter session ID. This is a
trusted scope observation, not a claim supplied by a renderer, chat
message or remote viewer. Scope is checked before every operation;
change, failed observation, invalid clock or rollback clears the lane. Each explicit enable expires after at most 15 minutes measured by either system wall time or the independent monotonic process clock.
Only privileged owner code may call enable with exact
`{approved:true,scope,allow}`; the allowlist is copied and validated by
the gate. This boolean is not itself a native consent mechanism; the
future native integration must obtain actual explicit owner approval.

- **Trusted normalized ingress**: only already-verified normalized
  `liminal-chat-event/1` events from the selected adapter session, with a
  trusted locally assigned receipt clock strictly after enable. The
  controller is not a provider signature or token verifier. Do not pass
  renderer-supplied events or untrusted raw provider objects. HMAC-SHA256
  pseudonyms with an ephemeral per-lane key replace raw message and
  author IDs before the actual gate stores its bounded replay and
  cooldown state. The normalized raw row/text is transient only; no raw
  viewer IDs, original text, provider receipts or account metadata are
  retained by the queue, logged or returned. The lane key is cleared on
  stop; JavaScript memory zeroization of transient strings is not claimed.
- **Review**: exact case-sensitive allowlisted commands only (no
  arguments or interpreted instructions). Gate cooldown and replay windows run on bounded monotonic elapsed time, not wall time; a forward wall jump cannot age them out early. Receipt freshness uses the more conservative of wall time and a wall projection advanced by monotonic elapsed; a frozen wall cannot make an old receipt stay fresh. Future wall receipts remain rejected. Gate limits remain 512
  replay entries within 240 seconds, 120-second freshness, four
  proposals per rolling minute, 15-second author cooldown and
  five-second effect cooldown. The gate consumes replay/rate evidence
  even if the three-item queue is full. Queue holds only random UUID,
  fixed effect enum, deadline and viewed flag, for 30 seconds maximum, capped by the remaining session lifetime, with independent wall and monotonic deadlines.
  Ingress reports queued/ignored only; no owner proposal ID is exposed to
  the adapter or viewer.
- **Explicit owner view and decision**: the exact scoped owner's
  `view(scope)` returns only fixed effect enum/proposal UUID/expiry,
  current cosmetic state if any, and marks each listed live proposal
  viewed. `decide(scope,{id,decision:'approve'|'reject'})` accepts only
  exact live viewed UUID once. Reject discards; approval sets one bounded
  *in-memory desired cosmetic state*, replacing a prior state. It does
  not invoke the renderer or claim visible action. Exact effects and
  deadlines: `lights-accent` 8 seconds, `weather-mist` 10 seconds,
  `dance-gesture` 4 seconds. Both wall and monotonic deadlines apply, capped by the remaining review-session lifetime; either expiring removes the state. These are local visual affordances only,
  never world weather, task activity, permissions, costs or real agent
  status. No free-form action or callbacks.
- **Reset / stop**: reset immediately clears the cosmetic state;
  stop/privileged lifecycle clear immediately clears all proposals,
  state, gate replay/cooldown entries and key. Expiration is enforced
  by every operation at either deadline. Only the safe wall deadline is projected; the private monotonic deadline is never returned. This source module has no renderer or timer. Any future renderer must honor that wall deadline and an independent local monotonic maximum duration from the owner decision, never extend it on refresh, and regularly re-observe current scoped state (at most 250 ms between successful reads while displaying); clear on stop, expired/failed/stale response, clock rollback or suspension, and never retain a rendered effect across inability to observe. A prior snapshot alone is not continuing authority; if reliable expiry cannot be enforced, keep the effect off.
- **Replay across control changes**: exactly one active lane per
  process, and no re-use of a provider/platform/channel/session tuple
  after a stop in the same process. A bounded process-only set retains
  up to 128 keyed scope fingerprints (not raw scope identifiers) and
  refuses any new session at the ceiling rather than evicting history.
  Re-enable requires a fresh authorized adapter session and explicit
  owner approval. A new process by itself is not replay protection:
  the future adapter integration must generate a fresh authorized local
  session and refuse previously buffered rows. No disk history or
  background retries. An abandoned controller can conservatively block
  new ones until its trusted lifecycle clear; integration must clear it
  on world/owner/window/connection exit and emergency stop.

## Evidence and remaining gates

`node --test test/curtain-community-review.test.js test/curtain-chat-gate.test.js`
exercises actual gate → queue → exact viewed review → expiring cosmetic
state, invalid shape/command/foreign scope and owner, post-enable
receipt boundary, queue saturation and consumed replay identities,
author/effect/global cooldowns, actual 512-event flood, stop and
same-session re-enable refusal, exclusive active lane, stale world,
independent wall/monotonic rollback and failure, frozen-wall proposal/effect/session expiration, forward-wall jump unable to age replay/cooldowns, 15-minute lane expiry and capped deadlines, actual default monotonic clock expiring dance after 4.05 seconds despite a frozen wall, exact previously-unviewed
ID refusal (test-only UUID shim), and bounded 128-session process
history. All tests are offline with synthetic normalized rows; native
owner consent, adapter scope continuity, effect rendering/accessibility,
recovery and packaging remain unverified. No live chat/account or
actual visible effect is claimed.
