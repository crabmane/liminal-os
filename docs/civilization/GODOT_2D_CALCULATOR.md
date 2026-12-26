# Phase 4 — Godot 2D Calculator parity

The existing Nexus district menu and F6 World Directory now offer **Calculator
· local arithmetic** without travel, unlock, API, or new data store. The
expression has an accessible name and receives focus; Enter or Calculate
evaluates it, edits clear outdated output, Clear returns focus to the input,
and Back returns to the origin menu. Leaving destroys the control and clears
its input/result immediately. F6 bypasses travel and cannot preserve a stale
calculator result. Detached launcher/Back/submit callbacks are guarded against
opening or changing a newer panel.

`src/calculator.gd` is an independent, bounded recursive-descent parser with
the same Electron grammar and error categories: decimal, unary plus/minus,
binary plus/minus/multiply/divide (ASCII or the explicit displayed symbols),
parentheses, 256 UTF-16 code units, nesting 32 and absolute intermediate
magnitude 1e100. It does not use Godot Expression, evaluate code, call the
runtime, read/write a file or profile, send network requests, or use a model.
The input field allows 257 characters specifically to reject a prefix beyond
the 256-unit limit rather than accidentally accept the truncated valid prefix.
No saved calculation history or pin is introduced in this edition.

Results use approximate binary64 arithmetic, not financial-exact decimals.
Godot's native decimal conversion may drop significant digits following many
leading zeroes, so only already-validated numeric digits are internally
normalized to scientific notation before conversion. User scientific notation
is still unsupported. Last-place rounding can differ from Electron and display
formatting is native. The runtime result never asserts exact financial math.

## Evidence

Run from the repository:

`python3 editions/godot/tests/calculator_desktop_smoke.py godot`

Actual Godot 4.8 Linux headless source Station creates a disposable profile
through the existing Atrium smoke stage, then opens the Calculator using Tab
and Enter from the Nexus, types with actual Godot Viewport key events, submits
with Enter, clears and calculates using buttons, rejects overlong field input
and zero division, verifies stale controls are scrubbed/inert on F6, and
reopens empty from the World Directory. Profile bytes and mtime do not change;
the writer lease is released. The independent Electron source parser is the
oracle for 83 valid/invalid/limit cases including long tiny decimals, Unicode
operators, malformed characters, and length/depth/overflow. Error strings
must match exactly; independent Python compares numeric binary64 results
within four ULPs (zero exactly). Godot JSON decoding replaces embedded NUL
with U+FFFD and the resulting malformed fixture is still rejected; this does
not assert that a native Godot String preserves raw NUL. The established
mall-hub desktop source regression also passes.

The test-only Node oracle, Python driver and Godot stage (including its UID)
are explicitly excluded from all four existing export presets. This evidence
is headless source/key-event, not actual native GUI, screen-reader, physical
keyboard, signed release, Raspberry Pi or full cross-edition parity evidence.

Actual local Linux x64 preset PCK export also succeeded (2,975,616 bytes,
SHA-256 `89706d8a0e002e3e99a58dd35fc53153a335dfc2b44382c8b9238c1ffbe79cc6`);
its stored path table includes `src/calculator.gdc` and the remap, but no
new Calculator test paths. The official local Godot engine started the PCK
headlessly in an isolated profile and exited cleanly after three frames. This
does not establish a native installer or graphical packaged Calculator path.

Independent additional 1,180-case seeded numeric/error corpus found all accepted numeric results within four ULPs and one conservative refusal immediately above the absolute limit (Electron rounded it down to 1e100). Error category matched the original 83-case oracle, not every numeric boundary: native rounding may change acceptance immediately adjacent to the cap. Four independently exported same-import resource-only PCKs were byte-identical 2,975,616 bytes SHA256 50aa62679e06ec3cc86fb42fb4d028e25d9ac8a6b3b270ac0029797ec60aaa0d, all mounted and external 83-case stage passed, new test paths absent. Different from the author's separate-import hash above; cross-import archive reproducibility is not claimed. Hosted Godot export workflow now explicitly invokes the source oracle.

Follow-up same-frame input/Enter regression: Godot may deliver a deferred
LineEdit.text_changed after Enter has already committed the calculated answer.
The stronger actual source test reproduced the just-computed result being
erased on the next frame. An ephemeral exact evaluated-expression snapshot now
prevents that late notification from erasing a result for the current unchanged
input, while edits still clear obsolete output. It is scrubbed on Clear and
panel departure. The strengthened shared 83-case/source keyboard test passes.
