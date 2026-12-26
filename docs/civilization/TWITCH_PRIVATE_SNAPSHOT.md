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

## Protected native delivery proof (source only)

`src/desktop/twitch-private-native.js` is the next narrow trusted integration
seam. A future native caller injects a **trusted** selection and side-effect-free
current binding (including immutable selection revision), the existing shared
Broadcast dialog guard, and the actual native dialog. The controller reserves
one slot before any callback, snapshots up to 8 exact selected receipts / 2 KiB
text, and displays their literal text and UTC timestamps in a cancel-default
native review. Native consent is one-use for those exact copied rows; no
listener or receiver starts before affirmative consent and rechecked scope,
revision, permission and age. Expiry/Stop clears controller data and refuses
late approval; an already-visible native OS dialog may retain its displayed
text until dismissed, as with any native user review.

After approval and separate explicit dispatch, the capability is passed directly through a privileged
same-process lexical call to an in-process fixed HTTP receiver. No renderer,
system clipboard, browser, subprocess argument/environment, log, or public
relay sees it. The receiver only uses numeric IPv4 loopback, no redirects,
bounded exact expected response length, strict content type/framing, abort and
independent native deadline. It verifies actual returned bytes against the exact
approved projected JSON and clears its buffer. The caller receives fixed
delivery/cancellation/unavailable/cleanup-unconfirmed status only, never the
capability or raw rows. Cleanup waits for actual native closure and is sticky
on uncertainty. This proof intentionally does not yet display a separate
Godot live chat or wire Station IPC/selection. Actual owner UI, trusted scope
and selected receipt integration, quit-lane registration, and receiving
physical world display remain required. Same-process memory is protected
from ordinary renderer API access only, not a compromised privileged process,
debugger or OS owner. Do not enable HTTP debug logging of capabilities.

`LIMINAL_TEST_LOOPBACK=1 node --test test/twitch-private-native.test.js test/twitch-private-snapshot.test.js`
exercises synthetic native approval/cancellation and actual disposable
local receiver/source, exact-copy mutation rejection, late scope/revision/TTL
and stop, without actual accounts, native GUI, provider reads or public output.

## Electron Broadcast Station integration

Open Broadcast District → Twitch, explicitly authorize the current read-only
session and enable local sample review. Manually drain messages, refresh the
local sample, select up to 8 exact recent rows (2 KiB, within 30 seconds from
original receipt), then choose **Review private local delivery**. This triggers
a distinct native Cancel-default review with exact copied texts and UTC
receipt times, then displays **Deliver approved private snapshot** only on affirmative approval.
A separate explicit click in the still-mounted pane consumes the exact one-use
opaque receipt and starts the private source and trusted in-process receiver.
An affirmative native dialog response alone does not bind or deliver, even if
all navigation cancellation IPC calls are lost. The renderer supplies
the current sample revision and row indices for review and the opaque receipt
for separate dispatch, and receives fixed delivery / cancellation / unavailable / cleanup-unconfirmed status, not new message data
or a capability. There is no additional provider request.

New drain, sample clear/stop/expiry, transport generation change, world/window
clear, Stop All and quit revoke the handoff; the existing Broadcast shutdown
barrier includes its observed listener cleanup, and uncertain cleanup blocks
replacement. Navigation normally stops the sample through its existing scoped
cleanup; the privileged process cannot independently attest renderer DOM
mounts. A deliberately captured current owner-approved action is still
bounded to the one fixed private destination, with exact scope and expiry.
No physical Godot receiver, OBS public chat display, native OS GUI trial or live
Twitch is claimed. The private receiver proof verifies the exact approved
bytes and discards them; it does not supply a new persistent or live feed.
