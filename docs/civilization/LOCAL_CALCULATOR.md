# Phase 4 — local Calculator (Electron source)

Open **Station desktop → Personal → Calculator** from the dock or the existing
physical Nexus application launcher, or open Calculator directly at the Nexus. Use the labeled text box, Enter (ordinary
form submission) or Calculate, and Clear. A calculator pin is an optional
data-only device display preference, not a saved expression. Existing valid
pins and older profiles without pins continue to load.

Supported grammar: decimal numbers (e.g. `.5`, `2.`, `10.25`), unary
`+`/`-`/`−`, parentheses, binary `+`/`-`/`−` and
`*`/`/`/`×`/`÷` with ordinary precedence and left associativity.
Input is at most 256 UTF-16 code units; parentheses/unary nesting is at most
32; every intermediate absolute value is bounded by 1e100. Empty or malformed
expressions, unsupported characters/syntax, division by zero, and out-of-range
numbers yield explicit errors rather than stale or nonfinite results. Numeric
operations are ordinary deterministic JavaScript binary floating point (for
example 0.1 + 0.2 displays 0.30000000000000004); **not** exact currency math.
Scientific notation as input is not supported, although JavaScript may use it
when formatting a result.

The unprivileged renderer's small recursive-descent arithmetic parser has no
eval/Function, dependency, IPC, filesystem, persisted history, network request,
model, tool or task authority. Only the unrelated existing pin preference goes
through the display store. Editing clears stale output, a passive refresh
preserves mounted input/focus, and leaving the panel or changing worlds
scrubs the input and result. An accepted world change removes the old holder immediately, before awaiting any later harness/crew refresh. Detached desktop launcher callbacks cannot navigate;
detached calculator events cannot evaluate.

Evidence: `node --test test/calculator.test.mjs test/desktop-launcher.test.mjs`
passed 5/5 including a real Station renderer module in the disposable Linkedom
DOM, actual SQLite Harness and actual display profile. The fixture verifies
existing launcher/pin routes, calculator decimal and invalid input, actual
form submission, no IPC while calculating/editing/clearing, focus, stale
result removal, passive refresh, detached handlers, reopening empty and
world-switch closure including during deliberately held harness refresh (regression failed before the fix and passed afterward). This is headless source execution, not a native keyboard
or screen-reader, graphical install, Godot port, or full Phase 4 completion.
