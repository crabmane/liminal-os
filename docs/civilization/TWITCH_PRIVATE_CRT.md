# Private physical Twitch CRT snapshot (Electron)

The Broadcast District's existing viewer cosmetic effects use only fixed
approved labels, while the public-compatible OBS connection source exposes
only connection states. Neither displays chat. The separate private local
delivery proof has its own reviewed receipt and same-process receiver.
This optional CRT is a different **private local visual snapshot** on the
Electron mall map, not an OBS/public output, live chat stream, analytics,
AI summary, viewer command, or continuous playback.

Open Broadcast District → Twitch, explicitly authorize the selected read-only
session, then Enable local sample review. Manually read buffered messages,
refresh the sample and select 1–8 exact rows (maximum 2 KiB UTF-8 text and
within 30 seconds of original receipt). Choose **Review private CRT snapshot**.
A native Cancel-default dialog displays the exact selected literal text and
UTC times. Affirmative consent only produces an opaque one-use approval
receipt; no map display is started. Separately choose **Display approved
private CRT** in the same mounted route. The privileged reader checks the
existing current owner/world/session/transport generation, selection revision,
indices and original receipt clocks. Only the already-authorized matching
literal rows and fixed short-lived lease metadata return; no channel/user
identities, raw provider event, bearer, capability URL, new API request,
clipboard, write, data export, external sharing or model execution.

The CRT uses textContent only with a fixed map style and source label.
Renderer verifies every returned row matches the selected text and receipt
time. Native/renderer elapsed deadlines and wall/monotonic age enforce
at most 30 seconds from the oldest original receipt; delayed IPC reduces
the local available time. A bounded metadata-only local observation checks
lease/current sample without provider reads. Clear private CRT, new manual
drain, changed sample revision, Stop All, session/generation change, world,
route/map mode, blur/pagehide, hidden document, detached panel or expiry
clears the physical overlay; focus never automatically re-displays it.
A lost navigation cancellation IPC cannot trigger a late second display call.
No additional message sample is persisted or retained; the renderer's
already opted-in original local sample remains governed by its existing
retention/cleanup. An open native OS review dialog may retain the displayed
text until it is dismissed. This protects ordinary local UI use, not a
compromised renderer/privileged process or OS screenshot capture. Do not
broadcast or screen-share the private view; messages can contain
self-disclosed personal information.

Validation: `node --test test/twitch-crt-snapshot.test.mjs` uses actual
synthetic Twitch normalized device/WSS reader and native-dialog fixtures
through the actual Station physical map. It covers denied approval, no
automatic display, exact IPC revision/index selection, literal markup,
spoofed renderer projection, blur/focus, map route, stale held display
response, all lost stop IPC/late native approval, original receipt lease
expiry, local expiry timer, immediate Stop All before delayed backend
acknowledgement and world change. No real Twitch, OBS, native GUI/browser,
provider account, publication or physical Godot receiver was exercised.
