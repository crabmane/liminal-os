# Private local Time Tracker history — native source foundation

The existing one-use workforce native listener/controller now has a second,
**fixed Time Tracker history** profile on the **same controller instance,
same single slot, and same loopback listener/cleanup lifecycle**. No second
server or general route selection is introduced. In this source slice the
existing workforce main-process path remains wired and unchanged in purpose;
the new Time Tracker methods are **not yet exposed to Electron IPC or UI or
connected to a Godot receiver**. Manual Time Tracker copy/paste remains
available. Do not create another controller instance to wire history.

The new trusted methods are `reviewTimeHistory(worldId,scope,revision)`,
`dispatchTimeHistory(ticket)`, `copyTimeHistoryUrl(ticket)`,
`statusTimeHistory(ticket)` and `stopTimeHistory(ticket)`. The existing
workforce method names remain. Both profiles share `clear` and the existing
shutdown observation. All Time History operation arities are explicit.
Wrong-profile tickets cannot dispatch, reveal, observe or stop the other
profile, even after terminal cleanup. While one profile owns the slot the
other cannot begin. The controller's existing trusted current-scope callback
expects organization, world, exact opened Harness scope, native owner and
window instance. No caller-supplied root, host, port, path, body, provider,
tool, identity or server configuration is accepted.

Time History reviews reuse the existing canonical historical
`portableTimeTracker` projection and exact persisted revision. Active
timers, time stamps, individual duration, titles, IDs, notes and identities
are excluded. A change with identical exported aggregate bytes but a
different revision invalidates approval as well as a body change. No clock
measurement of the timer, model, filesystem read beyond existing SQLite
record, task, timer start/stop, or duplicate timer runtime is introduced.

## Native consent/transport contract

- Native Cancel-default approval shows the exact bounded historical counts
  body and privacy warning; it starts no listener.
- A separately invoked exact profile ticket dispatch opens a temporary server
  exclusively on numeric IPv4 `127.0.0.1`, OS-assigned port, no DNS, no
  public bind, no other route. The distinct Time History request is
  `GET /private-time-history/<43-character base64url capability>` with the
  exact existing Host, Accept and Connection: close framing. The workforce
  path is still `/private-workforce/`. Wrong path/token/headers or surplus
  bytes in the request buffer are refused without a body.
- A separate native Cancel-default reveal/copy shows the exact one-time URL
  only in the trusted dialog; renderer status has no URL, response body or
  credential. Existing workforce behavior is preserved. Time History
  additionally refuses a valid request until the owner approves the
  synchronous native clipboard write and exact current source/scope is
  rechecked. An unconfirmed asynchronous/throwing copy closes the slot;
  if the OS clipboard exposed a URL before an error, it still cannot be
  served. The owner must not share the capability or sync it publicly.
- Exact current scope/revision/body and bounded wall/elapsed/actual
  monotonic deadline are rechecked around native prompts, binding, copy and
  response. TTL is 30 seconds from review; existing 3-second I/O and
  close-observation bounds apply. One accepted request consumes the capability.
  Actual listener closure and tracked socket closure are observed; uncertain
  cleanup blocks new work. Clear/Stop revoke the same slot.
- One-use capability proves neither the identity of a local receiver nor
  authenticated historical metrics. Other same-device processes that obtain
  it can race the intended reader. Counts are not live, attendance, labor,
  uptime, agent activity or productivity.

Future integration must wire the new methods into the existing
`workforcePrivate` instance and existing shared native consent/shutdown
guards, with distinct Time Tracker titles and exact scoped renderer
lifecycle. It must implement a distinct fixed-path Godot receiver using only
the approved Time Tracker schema and bounded response parser. The current
workforce clients cannot read this profile. No public service, tunnel,
generic server or automatic clipboard should be added.

## Validation

`LIMINAL_TEST_LOOPBACK=1 node --test test/time-history-private-native.test.js test/workforce-private-native.test.js`
passes all 13 tests (seven new and six original) with actual disposable
SQLite and IPv4 TCP. New coverage: exact profile ticket isolation in active
and terminal state, reciprocal single slot, deny/foreign scope and stale
revision with identical aggregate, final trusted scope callback modifying
source before dispatch, actual native reveal-only request refusal, explicit
copy, wrong route/token/header/trailing-body, exact one-shot wire response
and observed close, replay and wrong-scope invalidation, rollback/expiry,
late consent/Stop, copy callback scope change and asynchronous/throwing copy.
The SQLite record remains byte-identical after transport.

`python3 test/time-history-private-boundary.py godot` runs both existing
Godot workforce source receiver parsers against the actual disposable
Electron Time Tracker projection in the exact HTTP frame and the distinct
Time History URL. Both reject the foreign URL and body, and accept their
own URL grammar; no receiver/client code changed. This is source and
disposable real TCP evidence, not actual native dialogs, OS clipboard,
Godot Time History connectivity, live telemetry or public release.

Follow-up independent actual TCP regression: the final trusted scope callback
could roll the wall clock back after the previous clock sample but before the
final SQLite projection, and the original controller served HTTP 200. The
corrected shared egress guard samples wall and injected elapsed clocks again
**after both the final scope callback and final exact SQLite snapshot**,
checks finite integer ordered samples and the original 30-second deadline,
and rechecks actual monotonic time and slot/terminal state. No additional
scope/snapshot loop is introduced. The reviewer reproduction failed before
the fix with the actual body sent; after the fix, wall rollback, injected
elapsed rollback, callback-induced expiry, and rollback during the final real
SQLite read all refuse and close the listener. Combined actual controller,
workforce Station, scoped workload, manual Time Tracker reports: 20/20 pass.
