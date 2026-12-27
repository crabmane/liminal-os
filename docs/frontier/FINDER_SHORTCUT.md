# NF-083 · Station Finder shortcut (Electron source slice)

From **Station desktop → Comfort and display**, the station's tool list, or
the `?` keyboard-help route, choose **Station Finder shortcut (this window)**:

- **Ctrl / Cmd + K** (default and migration fallback).
- **Ctrl / Cmd + Shift + K** (fixed alternate).
- **Shortcut off** (Find remains an accessible ordinary button).

The fixed action opens only the existing navigation-only Station Finder dialog.
It uses the existing trusted device-local `displayGet` / `displaySet` and
`display.json` preferences; no new IPC action, profile, command, database,
global hotkey, or dispatch capability is added. The renderer reads the
confirmed preference and updates the keyboard reference, button title and
`aria-keyshortcuts` (removed when disabled). Invalid settings retain a prior
valid choice; legacy files missing the field use the original standard binding.
Other display and appearance settings are preserved. A shortcut cannot assign
an arbitrary action or key; the only alternate uses the same letter with
Shift, and no other binding changes.

The handler checks the exact modifiers, rejects mixed Ctrl+Meta, Alt/AltGraph,
composition, repeat, already consumed events and typing/editing targets.
Arrival/Finder modal state blocks the shortcut; an open idle-court dialog
also blocks navigation when that separate main-branch feature is integrated.
The current live main idle court consumes wake events at capture phase.
No user-supplied chord string, OS-wide registration or shell invocation is
accepted. The source tree and live main desktop did not contain another
application menu accelerator, global-shortcut registration or native
before-input-event handler for the alternate. OS/browser accessibility
conventions are not fully tested.

Focused source validation mounts the actual Station and existing Comfort UI
against a disposable real display-store file. It checks startup with a saved
alternate, real default/alternate/disabled key events, typed fields, modal
blocking, ordinary Find and keyboard reference, saved profile round-trip,
detached controls, out-of-order saves and denied writes. Existing display,
Comfort and Finder regressions continue to exercise map, dialog, focus and
keyboard paths. These are source/DOM test results, not native desktop device
validation. Godot 2D/3D, arbitrary conflict-checked registries, cross-edition
settings, physical keyboard/IME behavior, screen-reader, actual native restart
and platform/performance evidence remain unverified.

Exact source `14dd29a77e799e6d536eff15a66d9d8b1a154831`, tree
`2caaf3582ac0c3b99df98be3bd6569669ca6f902`: **17/17** focused
display, Comfort, new bounded shortcut and existing Finder tests.
Full exact source **1,467 total / 1,421 passed / 27 skips / 19 unchanged
restricted-host Discord stand-in AF_UNIX listen EPERM failures**; all 19
failed at listener admission, with no additional source failures. Offline
CORE rehearsal exit 0. No native packaged or actual Mac/Windows device claim.
Only NF-083-1 credited.
