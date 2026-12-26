# Godot 2D / 3D private Time Tracker history receive

Both existing historical Time Tracker panels now expose **Read approved local
Time Tracker URL**, a separate session-only receiver with the same exact
runtime source in both project roots. The existing manual paste and workforce
receivers are retained unmodified. The 2D route is available from World
Directory and Nexus; the 3D route is available from the directory and the
existing physical Enterprise operations kiosk's historical Time Tracker
action. No productivity tool requires travel.

Only use the owner-approved one-time Electron Time Tracker capability
described in [the shared native transport](TIME_HISTORY_PRIVATE_TRANSPORT.md).
Enter the URL in the hidden input and explicitly choose **Receive local
history once**. The receiver accepts only canonical numeric IPv4
`http://127.0.0.1:<port>/private-time-history/<43-character canonical base64url token>`.
It sends one exact GET with Host, Accept and Connection: close headers to that
port; no DNS, proxy, redirect, retries, automatic clipboard access, URL history,
background discovery, request body or other destination. On submit, the old
input is emptied/detached and replaced, so undo cannot restore its value.
No live profile writes, timer commands, project/agent identities or operational
authority are introduced.

The response must match the native controller's HTTP 200 JSON protocol:
bounded 4096-byte headers and 256-byte ASCII body, required matching Content-
Length, exact cache-control/no-store and connection headers, no unknown or
duplicate headers. The receiver waits for observed stream closure within
three monotonic seconds and rejects surplus bytes, reset/error, malformed
framing, foreign workforce/operations formats and invalid canonical Time
Tracker counts. The closed existing Time Tracker parser remains the authority
for exact historical counts and recorded aggregate duration. Nothing is
displayed before a valid completed response. Cancel, Back, Escape or a
route change closes the connection and clears input/result/undo; reopening
starts empty. The conventional manual paste remains offline.

A local capability is not authenticated identity or live synchronization.
Any same-device process with the URL may race the intended receiver or
impersonate its source. Do not share it or enable public clipboard sync.
Displayed historical counts can disclose activity; they exclude active
timers and individual records. Recorded aggregate wall-clock duration is
not attendance, labor, productivity or agent activity.

The source smoke exercises both actual Godot scenes and synthetic local TCP
responses: valid historical and maximum-duration SQLite exports, invalid
URL/path, redirect, duplicate/noncanonical headers, proxy markers, foreign
schemas, malformed counts, body cap, delayed surplus, reset, timeout,
replay, explicit Cancel and navigation, focus/undo, both viewport sizes and
unchanged existing profile bytes. It also drives the actual disposable
native one-use controller with explicit simulated review/copy, real SQLite
read, valid consume/replay closure and stale exact revision with identical
aggregate bytes or foreign scope refusal in each edition. No real clipboard,
GUI device, user history, external service or public listener was used.
