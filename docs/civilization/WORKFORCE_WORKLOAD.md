# Phase 2: scoped workforce workload (Electron)

The existing Residential HR desk and assigned Engineering Employee Office
offer **Review workforce workload**. This complements (does not replace)
the task board, lifetime token ledger and recent office task cards. Nothing
is read by this new control until the owner opens it and explicitly chooses
**Read workload snapshot**. The dropdowns select all or one existing project,
all/current/unassigned department; an assigned office limits the same
component to that employee. The view is owner-local, from the currently
selected already-open Harness only. It does not open a new world or runner,
connect to a provider, dispatch work, alter permissions, transfer staff,
promote employees or create scheduling data.

A single SQLite read transaction counts all matching persisted task states
(queued, running, approval, waiting, done, failed, cancelled) per actual
agent ID; it does not return task titles, goals, messages, results,
provider configuration, workspaces, memory content or private reasoning.
Current department membership is used, not historical cost attribution.
The report also includes roster members with no matching task. Former
employees or agents recorded offline are unavailable even if the stored
assignment counts are inconsistent. A recorded running task is not verified
live provider activity. Approval/waiting counts indicate blocked work;
queued is queued. World-wide no open tasks with recorded idle/terminal
agent state is not a staffing or schedule guarantee. In one project,
no open scoped work does not imply global idleness; global active agent
state is not exposed in that filtered view. No schedule, working hours,
utilization, estimated available capacity or automatic recommendations
are inferred.

The main process binds reads to the active selected world and exact
open Harness instance. Closing/replacing the world invalidates its read
ticket; no renderer-supplied path/root is accepted. The view is a historical
snapshot as read, not live telemetry. Changing filters discards earlier
results. An accepted world or pause-state change synchronously removes the old HR/Office holder before any later refresh awaits; detached or changed-world panels discard late responses.
Limits are 500 roster rows/projects/departments and one million matched
task rows, with refusal rather than silently truncated totals. SQL
projects only bounded fields, validates every matched task ID/status/reference, matches the independent row count against aggregate partitions,
and display labels visibly escape Unicode format separators. This is a
read-only report, not a new persistence format or shared authority.

Tests: actual disposable SQLite task status/transfer/cancellation/restart
fixtures, exact counts beyond the 500-card board limit, malformed field
and foreign/closed world refusal, and actual Station DOM HR/Office
navigation, explicit scope change, cancellation-refresh and late
response discard. Synthetic fixture state is recorded for testing;
no live inference or native display/accessibility certification is claimed.


## Portable counts (Electron → Godot 3D)

After an explicit successful workload snapshot, **Prepare portable counts**
shows selectable, read-only JSON. The closed `liminal-workforce-counts/1`
schema contains only fixed edition/format/scope strings, four zero-or-one
filter flags, roster size, the seven classification counts and seven
task-state counts plus their total. No world or organization identifier,
scope ticket, project/department/employee name or ID, task ID, goal,
result, provider, permission, credential, schedule or timestamp is copied.
The Electron view checks the returned project, department and employee
match the chosen query before displaying or exporting. Counts can still
disclose activity (especially single-employee reports); select and copy
deliberately. Nothing is sent or saved; scope change, refresh or leaving
the panel discards the report.

In Godot 3D, use the existing Enterprise physical kiosk (F) or
**Review ops / workforce** directly in the Directory. Paste and Review
snapshot. The same read-only session panel still accepts the older
operations MCP report. Workforce JSON is limited to 1 KiB UTF-8, fixed
keys/strings, canonical nonnegative integer tokens, roster maximum 500
and task total maximum 1,000,000. Checks enforce scope flags, status and
category partitions, and valid workload categories for positive open-task
counts under actual classification precedence. Duplicate/unknown keys,
extra fields, non-integer or inconsistent counts and excess bytes are
refused. The hash is of supplied text, not proof of origin or
authentication; historical reports are unverified, not live activity,
capacity or shared state. No storage, network, model, authorization or
task changes. Close clears pasted text, results and undo. Invalid city
registry disables the same Enterprise kiosk and direct route.

Actual Station tests verify explicit export from SQLite counts,
non-disclosure, mismatched query refusal and scope-change invalidation.
The existing Godot city-memory source rehearsal creates disposable paused
Electron Harness assignments and exports two scopes using the actual
portable exporter, exercising physical/conventional review, hostile
inputs, focus, close/restart and unchanged unrelated local files.
No native clipboard, packaged OS, graphical or live inference claim.


### Godot 2D reader

The same read-only portable counts report is available in the 2D preview
through World Directory → AFTERHOURS Operations Floor, at Crew Quarters
(walk to Residences and open it on the mall floor), or via Infinite City's
cross-edition directory. Use **Review portable operations / workforce**.
The City directory entry requires the existing validated bundled registry;
the ordinary AFTERHOURS/Crew tools do not depend on the 3D city. Returning
or opening F6 clears source text, selectable output and undo state.
The existing local AFTERHOURS measured report remains a separate tool.

Both Godot project roots carry byte-identical dependency-free
`portable_counts_review.gd` copies. This is the previously reviewed
3D operations parser and formatter extracted without changing its data
contract; the 3D panel now delegates to it. A hosted source test asserts
copy equality and compares exact parsed payload and formatted text across
both editions for four genuine disposable Electron SQLite reports (two
operations, two workforce) and seventeen hostile variants. The 2D actual
Station checks keyboard navigation, physical Mall Residences walk and
Crew Quarters review, scope variants, compact 960×600 and 600×960,
same-frame stale invalidation, repeated start/exit and a fresh process,
tampered City registry refusal, and exact saved synthetic note/profile
bytes. Both readers are manual and unverified, with no shared live state
or native provider access. No native Raspberry Pi, GUI or screen reader
certification is implied by source tests.


### One-use local read in both Godot previews

The existing pasted report review remains available. Choose **Read approved
local workforce URL** to enter a separately authorized, one-time local URL
manually; only **Read local counts once** opens a direct numeric loopback
connection. The hidden field accepts exactly
`http://127.0.0.1:<canonical decimal port>/private-workforce/<43 canonical base64url characters>`
with a 256-bit capability. No DNS, redirects, proxy, retry, cookie,
credential or automatic clipboard use. The field is replaced and emptied
before connecting, so its undo cannot restore the capability. Cancel,
navigation, hiding and exit set no ongoing request. No URL is printed,
stored or displayed in the report.

Both editions use byte-identical `portable_counts_link.gd` code. It sends
one exact GET, waits for peer disconnect within three monotonic seconds,
limits header bytes to 4096 and body bytes to 1024, and enforces a fixed
200 status, content type, canonical Content-Length, Connection close,
no-store cache policy, bounded known headers and the existing strict
workforce-only data schema. Extra data, redirects, proxy markers,
compression, chunking, duplicate headers, non-ASCII/malformed data and
stalled responses are refused. It shows only the report's reviewed counts
and digest; no raw capability or authority. This is a historical snapshot,
not authenticated identity or live state. Other local processes knowing
the URL can read or spoof a local bearer response, and deliberate
clipboard use may expose it; never share it publicly.

Source rehearsal exercises actual Godot 2D and 3D UI entry and numeric
TCP through disposable Electron SQLite-derived counts and one-use test
listeners, replay and malformed responses, exact request bytes, compact
layouts, cancel/navigation, secret/undo clearing and unchanged local
profile records. Native graphical, real account, public listener,
native clipboard or cross-device support are not established.

When the native source is present, the hosted rehearsal also starts the
actual privileged one-use server with fresh, disposable SQLite assignments
and test-only native confirmation/copy callbacks (not a real dialog or
clipboard). It verifies the approved exact body agrees with the existing
portable export, both Godot clients consume and cannot replay the local
capability, and the server reports observed close/cleanup. Changing the
task after the capability is issued refuses the stale report in both
editions and confirms the listener closes. No real account or persistent
local listener is involved.
