# LIMINAL OS: Archive 01 (3D source preview)

Open `project.godot` in Godot 4.8 and run, or use `godot --path editions/godot-3d` from the checkout. WASD walks, Q/E turns, and F near the desk opens the archive. Tab and Enter can open it without moving. Close Notebook or Escape returns to the room.

The notebook is one explicit local text save (8 KiB) in this edition’s separate user directory, `liminal-os-3d-preview`. There is no import, shared profile, cloud, AI activity, or automatic save. Use synthetic text in this preview.

Original procedural geometry, no downloads. Not a release, native package, accessibility certification, or measured Raspberry Pi target.


Linux preview verification (Godot 4.8 editor and official matching templates already installed): `bash editions/godot-3d/smoke-linux.sh /absolute/path/to/godot`. It writes then replaces and reopens a synthetic notebook in the source test, and exports and starts a Linux x64 binary twice headlessly in separate disposable storage. The binary runs do not check keyboard interaction, graphics, or packaged saves.

The standalone **Windows x64 Preview** export is separate from the 2D release. On a disposable Windows runner, `python editions/godot-3d/smoke-windows.py` checks official Godot 4.8 downloads against pinned SHA-512 values, uses temporary AppData, exports, and launches twice headlessly. Those headless launches do not verify rendered pixels or GUI input. With `--graphical`, and only when `LIMINAL_DISPOSABLE_DESKTOP=1` marks the desktop as disposable, it then runs `smoke-graphical-windows.py` against that export: the same Archive rehearsal as Linux (open by Enter, type, Esc without a file, reopen the draft, save with Tab and Enter, exact bytes, relaunch and append), with real Windows key events sent only while the preview is the foreground window, screen pixels read from its 960×600 client area, and the same pixel thresholds. It uses Python's standard library only and its own temporary profile. Never run it on a desktop in use: the keys go to the real keyboard queue. Neither mode uses a real notebook or uploads a package.

The separate **macOS Universal Preview** uses the Godot 4.8 editor and templates. The hosted macOS check (`bash editions/godot-3d/smoke-macos.sh`) validates pinned downloads, checks for both executable slices, and starts the preview twice headlessly on the runner’s own architecture. It does not upload the 3D bundle or verify graphics, interactive notebook use, Developer ID, notarization, or Gatekeeper.
