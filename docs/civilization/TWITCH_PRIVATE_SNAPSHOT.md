# Private local Twitch snapshot bridge (source only)

This optional privileged local transport is **not** the OBS browser source,
public chat relay, continuous live feed, or a renderer-callable API. It has
no native Station or Godot wiring yet. It never retrieves Twitch data itself.

A future trusted desktop caller must first obtain separate explicit owner
approval for the exact already-normalized/manual-drain batch to be sent to
the owner's local receiver. It must verify the selected organization, world,
owner and instance, Twitch channel and private session/transport generation
using the existing privileged reader scope, and provide only the matching
manual receipts with original wall and monotonic receipt times (not the drain
time). The `scope` callback must be a side-effect-free exact current-scope
observation. No caller-controlled renderer text, credentials, raw provider
IDs, approval IPC, provider polling or public OBS projection may reach this
module. The caller must close it on stop, handoff, owner/world/window changes,
or quit, and wait for observed cleanup (pending/failure is not closure).
There is no approval UI here; `approved:true` is a trusted caller assertion,
not proof of a native consent click.

`createPrivateTwitchSnapshot({scope})` starts inert. One explicit
`start({approved:true,scope,rows})` with 1–50 selected receipt records
(`text, receivedAtMs, receivedElapsedMs`) copies and validates exact data.
It binds only IPv4 127.0.0.1 on an OS-assigned ephemeral port and supplies
a random 256-bit capability URL to the trusted caller only. Send it only
through a separately protected native, local receiver channel; never log,
persist, publish, navigate with a normal browser, or disclose it to OBS.
Any local process that obtains the URL can read the selected data while valid;
loopback is not OS-user authentication. A receiver must treat the response as
untrusted literal text, not HTML/instructions, and discard it on expiry or
scope change. Chat text can itself contain self-disclosed personal information.
There are no structured author/identity fields. Downstream retention or external
publication is not authorized.

The exact URL allows a single successful native HTTP GET. The response is
JSON containing fixed version/platform plus literal text and UTC receipt time.
No server-side analytics, data aggregation, summary, user IDs or tool action.
Malformed, wrong token, host, origin, query, cookies, extra headers and
non-GET requests are refused; no redirects, CORS, cache or public binding.
A 30-second maximum TTL measured from the oldest actual receipt, independent
native monotonic deadline, scope rechecks, short socket deadlines, maximum
four tracked connections and 32 requests revoke access; successful read
consumes the entire source before sending. Stop clears data immediately;
listener cleanup is observed through actual native close callback. No
automatic retry, refresh, background retention or local persistence.

Validation: `LIMINAL_TEST_LOOPBACK=1 node --test test/twitch-private-snapshot.test.js`
uses synthetic literal messages and actual disposable loopback network only.
No live Twitch, actual user data, Godot socket consumer, OBS/publication,
external provider, or native UI was exercised.
