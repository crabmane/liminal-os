# Broadcast District — explicit desktop Twitch session backend

This source slice connects the existing [device OAuth helper](../multiverse/TWITCH_DEVICE_OAUTH_FOUNDATION.md),
[fixed HTTPS helper](TWITCH_HTTPS_READER.md), and
[optional bounded coordinator](TWITCH_LIVE_COORDINATOR.md) to the existing
privileged Electron main process. It does not add a renderer, OAuth
credential store, public relay, live social posting, or any automatic
agent/tool/LLM/cosmetic action. No account was connected or actual request
sent during development/tests. The renderer is a separately reviewed UI.

## Owner workflow and narrow IPC

Only an explicit local action to request authorization can begin a session.
The renderer supplies **public** client ID, broadcaster numeric user ID and
read-as numeric user ID only. Main displays an actual cancel-default native
confirmation identifying those values and describing the conditional
read-only connection. It asks the owner to request the device authorization,
manually use the official activation page and public code, then connect only
after successful read-only authorization and verification. Cancelling the
confirmation does not instantiate the device flow or send a request. No
browser window, website, account or credential is opened automatically.

The existing main-process API and its existing main-frame/current-world
scope check expose only the following five operations:

- `broadcastTwitchStatus()` reads the current scope's safe session view.
  Initially inert/idle; no request, runtime, socket or timer.
- `broadcastTwitchBegin({clientId,broadcasterId,readAsUserId})` accepts
  exactly three public identifiers. Native consent is required; on success
  the actual device helper requests an authorization and returns only the
  fixed public activation URI `https://www.twitch.tv/activate` and public
  user code. No raw provider URI, bearer, refresh or device credential.
- `broadcastTwitchPoll(ticket)` explicitly checks authorization. The
  existing helper enforces interval/freshness/expiry; no automated
  authorization polling begins. Before owner authorization, a pending
  response cannot start a socket. Once the token arrives, the trusted
  synchronous device callback clears the code and passes the short-lived
  bearer directly into the existing privileged coordinator. It safely
  observes its asynchronous start promise; independently verifies selected
  client/user/scope/expiry via HTTPS before allowing the official WSS reader.
  No bearer or callback is exposed to the renderer or stored by the
  session manager. The active coordinator uses only its existing private
  volatile in-memory token while running and clears it on stop.
- `broadcastTwitchDrain(ticket)` explicitly takes at most 100 of the
  current scope's validated normalized events as
  `{view,events:[{text,receivedAtMs}]}`. Only literal safe text and
  receipt time are returned. IDs, badges, raw provider objects, device
  and token fields are not returned. The renderer must use text nodes,
  not HTML rendering. Text is untrusted public chat, not instructions.
- `broadcastTwitchStop(ticket)` requires the exact current local ticket,
  invalidates pending work and tears down its device/coordinator session.

The view has exactly `{state,ticket,busy,device,queuedEvents,gap,reason}`.
Ticket is a random local opaque scope handle or null if idle. Device is
null or `{verificationUri,userCode}` while awaiting owner authorization.
Terminal views retain their last ticket until replaced in the same
scope. The queue count is bounded 0–100. Reason is a fixed local reason
code, never an exception, raw provider message, account identity or
credential. Cleanup failure is explicit (`cleanup-failed`, gap true),
and blocks another session for this process because the previous transport
cleanup was not verified.

## Lifecycle and scope

One instance for the desktop main process. It binds an actual organization
ID selected at process start, current world ID, actual world object and
actual owner window identity. No renderer scope field may substitute a
different organization or world. Exact ticket and object identity are
checked before and after each asynchronous native consent/device request/
poll, and before the token callback starts a coordinator. An old session
cannot disclose a new ticket, receive an event, cancel a newer session or
revive on a delayed callback. An already open native confirmation may remain visible after invalidation; its delayed approval is ignored and cannot request authorization for the old scope. World/archive navigation clears first;
Stop All, reload/navigation, render process failure, window close and
before/will-quit stop and clear the session. Selecting the next
organization does not change the current process's actual organization;
normal process shutdown clears before any next launch. The UI also stops
its own exact ticket when leaving its panel. Stop is terminal for the
particular ticket and coordinator. No scope is persisted or transferred.

Only the approved read-only Twitch device flow/reader is available here.
There is no real user-token acquisition during tests, OAuth refresh,
remembered login, channel discovery, browser integration, chat posting,
moderation, video processing, cosmetic proposal execution, tool/agent
calls, event logs/persistence, external listeners or inferred user
permissions. Literal text can contain untrusted chat content; never send it
to a model or evaluate commands/markup through this backend.

## Evidence

Ten actual local manager tests cover inert/default strict IPC, cancel
before any request, actual device OAuth + actual HTTPS helper + actual
EventSub/coordinator over injected synthetic HTTP/Socket/clock data,
public code only, explicit interval-throttled Poll, selected-client/user
validation before opening the fixture socket, subscription and literal
text receipt/drain, no token/device credential/refresh projection,
world instance switch or stop during confirmation/request/poll/validation,
late callbacks, wrong account and invalid activation response, global
clear of active socket and queued events, cleanup failure latch and
malformed/foreign event rejection, and main-source checks for scope,
cancel-default prompt and lifecycle hooks. Combined with existing gate,
device OAuth, fixed HTTPS, EventSub and coordinator fixtures, 55/55
focused tests passed. No actual account, provider network, native modal
execution, UI integration, packaged launch or live chat proof is claimed.


Local offline core rehearsal exited 0. This branch's full source suite:
759 tests, 738 passed, one intended skip, 20 failed. Nineteen were the
unchanged Discord AF_UNIX host EPERM restrictions. The other was the
preexisting exact-base `colony-map.test.mjs` missing `curtainCouncil`
district routing assertion, reproduced independently on an archive of
`9d489508e455ce48d1c588a77eef239984b1e3c2` (exit 1, same missing key).
No UI or map files are changed by this backend branch. The integration
branch must preserve route coverage and validate its own full suite.
