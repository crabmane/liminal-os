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

## Godot 2D and 3D exact decimal SUM scratchpad

From either Godot edition's existing **Calculator · local arithmetic**,
choose **Exact decimal SUM scratchpad**. It is also available through the
existing World/City Directory calculator shortcut and the 3D physical
Atrium console (C). Enter up to 30 selected values, one value per line;
line breaks are deliberate separate values, blank lines are skipped, and
no cell is trimmed. Use a literal optional sign, at most 9 whole and 6
fractional digits. Formula-looking text, exponent syntax, spaces and
nonnumeric values do not execute or produce a total. Press **Sum selected
values** for the exact decimal result, then **Clear sum draft** or return
to the ordinary calculator. Both modes begin empty, and leaving/reopening
discards scratchpad input, result and undo history. There is no spreadsheet
file, table persistence, import, clipboard API, provider, task or network
operation. Ordinary keyboard text entry/paste remains user-controlled.

The shared Godot grammar implements the Electron selected-cell SUM rules
without binary floating-point arithmetic: at most 30 values of maximum
999999999999999 millionths total less than 3×10^16, within signed 64 bit.
The rendered exact total can therefore exceed binary64 integer precision
without rounding it. Text is bounded by the original cell limits (120 UTF-16
units, 240 UTF-8 bytes), 30 lines, and a bounded aggregate; excess pasted
drafts are cleared/refused, not calculated as a truncated prefix.

Run `LIMINAL_DECIMAL_GODOT=godot node --test test/decimal-sum-contract.test.mjs`
for the existing Electron selected-values oracle and actual Godot 2D/3D
cross-edition vectors. The equivalent parser and panel sources are byte
identical; both vector scripts are excluded from the runtime export.
The existing actual Godot calculator desktop and 3D calculator rehearsals
now cover this mode as well: keyboard input/selection, exact signed and
maximum totals, invalid/31-line/oversize refusal, detached callbacks,
return/reopen, physical Atrium route and unchanged disposable profile bytes
and timestamps. This is source/headless evidence for the stateless SUM
slice only, not native desktop, clipboard, screen-reader, financial
application, spreadsheet file compatibility or full persisted Godot
spreadsheet parity.
