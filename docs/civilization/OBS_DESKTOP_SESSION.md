# OBS desktop session manager (source-only)

The privileged `src/desktop/obs-session.js` wraps the existing local-only OBS Browser Source. It is not yet wired into main IPC, renderer, clipboard or native dialogs. No actual OBS, provider, public stream, or credentials were accessed.

## Integration contract

`createObsSession({scope,confirmStart,confirmReveal,reveal,observe})` is inert until an explicit exact selected-provider Begin. Supply existing main-only `scope()` returning the current organization/world/instance/owner identity; window and world teardown must call `clear()`. The renderer-facing seam is:

- `broadcastObsStatus()`: minimal view, no URL.
- `broadcastObsBegin({providers:['twitch','youtube']})`: requires explicit separate owner approval via injected native cancel-default `confirmStart({providers})`. No provider API request, no automatic clipboard, no browser, no account login.
- `broadcastObsReveal(ticket)`: separate explicit native cancel-default `confirmReveal({providers})` (no URL). If approved, a trusted native bridge callback receives a **one-use function** `takeUrl()`, not the raw URL. Invoke it synchronously immediately before native display/copy; it verifies exact current scope/ticket/state, source listener, and active reveal authorization. Do not cache the result, defer disclosure, send to renderer, log or persist. A callback that waits until the owner/window/world has changed cannot retrieve the URL. Native revealer must itself honor that boundary; this source does not implement an OS clipboard or modal.
- `broadcastObsStop(ticket)`: exact known ticket, no null/foreign stop. Pending native closure is reported and blocks new sessions; cleanup failure is sticky. No hidden retry.
- `clear()`: stop active or pending exact scope and forget renderer-facing ticket; retained retiring source must prove actual closure.

The view contains only state, ticket, busy, selected provider names while active, cleanupPending, cleanupFailed, and fixed reason. No provider outputs, identities or capabilities appear. Native approval lane is single-flight across pending actions, including after scope teardown; late return cannot start a replacement session. A 5-second local timer reads `observe(provider)` synchronously, once per explicitly selected provider, only while the authorized local source is active. This callback must be a pure, local, exact current-scope projection from actual manager state (not an IPC command, poll/drain, subscription, API request, or cross-provider aggregate). Accepts only primitive `live|unknown|disconnected`; invalid/unavailable values become unknown. `live` displays local reader connected, not a stream's broadcast status. Unknown is the safe default. Source freshness/one-hour expiry still enforced by the existing core. Timer is cancelled on stop/scope change/expiry/failure; callbacks that arrive late cannot update stale scopes.

Run `node --test test/obs-session.test.js` for scoped consent, deferred native disclosure and actual core closure fixtures. Optional `node --test test/obs-session-native.smoke.js` runs actual local HTTP and verifies server projection/foreign scope teardown with synthetic native consent and observation. No OBS or provider transport occurs in these tests.
