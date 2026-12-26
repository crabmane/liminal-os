# Phase 4 — Godot 3D local Calculator

Open **Mall directory → Calculator here** from the starting Archive, Central
Atrium, or wherever the conventional directory is already accessible. The
physical Central Atrium directory kiosk opens that same menu with F. Calculator
does not require travel, unlocking, a city registry, a model or any service.
It does not move the visitor. It uses the existing session panel lifecycle:
movement pauses while the panel is open; Escape and Back restore the exact
directory entry and focus. City Search, existing directory order (other than
the appended last keyboard stop), and existing physical tool routes are
unchanged.

The arithmetic source `editions/godot-3d/calculator.gd` is byte-identical
to the reviewed Godot 2D source. The same Electron grammar, error categories,
256 UTF-16 code-unit input, 32 nested parentheses/unary signs and 1e100
intermediate magnitude are enforced. No eval, Godot Expression, IPC, file
access, network, credentials, storage, model, task or tool execution. This
is ordinary approximate binary64 arithmetic, not exact finance; last-place
rounding and classification immediately adjacent to the magnitude cap can
differ from Electron's native decimal conversion. Scientific notation is
not accepted as input. The new panel permits a 257-character sentinel so an
overlong prefix is refused. Nothing is saved.

The accessible expression receives focus, Enter or Calculate evaluates,
editing clears an obsolete result, Clear restores input focus, and Back
closes. A real deferred Godot LineEdit notification arriving after same-frame
typing and Enter must not erase the just-committed result; the panel compares
the exact current expression with the evaluated one. No history survives
close: expression, result and evaluation snapshot are scrubbed and old
controls removed, with stale submit/Calculate/Back and hidden directory
events refused.

## Evidence

`python3 editions/godot-3d/smoke-calculator.py godot`

Godot 4.8 Linux headless actual Archive scene, 83 shared Electron oracle
cases, exact 2D/3D parser bytes (SHA-256
`82962261bd573a9df3973523eee02138173f5e10be7bca8eedb698f6015ebf10`),
identical error strings and numeric values within four ULPs (zero exact).
The oracle includes the same documented malformed NUL JSON-decoder replacement
limitation as 2D. Actual Viewport keyboard events navigate the initial
directory, type 2+3 and submit, verify the result remains next frame (failed
before corrected deferred-signal guard), edit, divide by zero, clear, calculate,
reject overlong input, restore focus, reopen empty, and refuse stale callbacks.
Both 960×600 and 600×960 panels and directory bounds are checked. Actual
physics movement walks from Atrium arrival along the right-hand aisle around
the basin to the existing physical kiosk, uses F and the same local calculator,
and returns to the exact earlier position. A pre-existing disposable notebook
and city layout remain byte- and mtime-identical; no additional profile files.

Existing City Navigation/City Search source rehearsal reports four
`GODOT_3D_CITY_NAVIGATION_OK` stages and
`GODOT_3D_CITY_SEARCH_PERSISTENCE_AND_REFUSAL_OK`. Actual Linux x64 Preview
PCK export: 757,356 bytes, SHA-256
`22110735be145455ad602879b566f9de1a40ea3b8cbb0709a8784aba631b5c2c`;
runtime Calculator parser and panel packed, new smoke script excluded
(all three presets exclude its source and UID; the driver matches the
existing smoke-*.py exclusion). Actual PCK starts headlessly in an isolated
profile and exits after three frames. No native GUI, screen reader, physical
keyboard, graphical installer or full phase/edition parity is asserted.

Independent corrected source review of both editions confirmed prior 2D same-frame deferred-edit regression fails then passes, both 83 cases, old City Search/navigation and mall hub. Three actual resource-only PCKs (Linux/Windows/macOS presets on Linux engine) independently byte-identical within that import method, 757356 bytes SHA256 3f06d48b931a6eecd991112eeaefffd071d569ae266d9145e2be1566dc3563fc, all mounted in empty directory with actual external 83-case and physical F/compact route, exact seal marker and runtime tests excluded. Author separate import has different hash; no cross-import determinism or native platform claim. Hosted Godot source oracle is now invoked explicitly.
