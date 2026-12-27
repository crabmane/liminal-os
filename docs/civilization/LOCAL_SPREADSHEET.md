# Local Spreadsheet
Open the Nexus Spreadsheet or launch it from Station desktop Personal apps.
One 6 × 5 table per active world; up to 120 UTF-16 units / 240 UTF-8 bytes
of single-line literal text per cell. Formula-looking text is not executed.
Checkboxes select cells for exact decimal SUM (9 integer, 6 fractional
digits each; empty cells skipped, other text rejected). Explicit Save uses
the current scoped revision; Reload discards drafts. Stale saves refuse.
A compact textarea preserves pasted/dropped line breaks, unlike HTML text
inputs; any multiline value is refused before calculation or saving.
Snapshot backup restores valid saved cells with a fresh revision. Invalid
saved data is not overwritten by a normal save and is omitted by safe
restore. No tasks, providers, network, file imports, or timer activity.
This is not full spreadsheet compatibility or Godot parity.
Tests are disposable SQLite and Linkedom Station source rehearsal, not
native keyboard, clipboard/drop OS interaction, or screen-reader evidence.

The desktop save sends exactly three positional IPC arguments: active world,
active scope, and an own-data-only envelope containing revision and cells.
The existing main-process three-argument limit is not widened. The focused
bridge test executes the actual preload and registered IPC handler source
with injected Electron boundaries and real disposable Harness/SQLite,
rejects the obsolete four-argument call and malformed envelopes, and
demonstrates accepted save/replay refusal. Native Electron GUI remains
unverified by this source rehearsal.
