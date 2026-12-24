"""Paste what another program copied into the packaged Linux app with real X11 keys, and save it.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool and l3afpad, a small GTK text editor, on the path. The editor opens a file
that holds the text of fixtures/packaged-pasted.json and is given its own Select All and Copy by
real keys. A second X client then reads the clipboard: it must hold that text before the app starts,
so what goes wrong later is not the editor's doing. On a bare X server the text goes with the
program that copied it, so the editor stays open until the journey is over.

In the first run the text is pasted into ABYSSAL's import with Ctrl+V, reviewed and saved. After a
restart one of its lines is found by a part of an accented word, and DEAD SIGNAL counts it. After
every step the whole saved profile must be what packaged_pasted_expect.py works out: the note to
the letter, its tab, its empty line and its letters of seven scripts. A third run is opened and
closed with no key.

What a page says and where the keyboard focus is cannot be read from outside the app;
packaged_pasted_source_smoke.py reads them. The app, its starts, its keys and its closing are
packaged_work_linux.py's. Linux x64 and ARM64. No pointer, Wayland, file chooser, model, screen
reader, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_clipboard as clipboard
import packaged_pasted_expect as rule
from packaged_work_linux import Packaged
import paste_elsewhere


class Pasted(Packaged):
    """The work rehearsal's steps, held to this journey's rule."""
    after = staticmethod(rule.after)
    word = "pasted"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    for tool in ("xdotool", paste_elsewhere.Leaf.name):
        if not shutil.which(tool):
            raise SystemExit(f"{tool} not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-pasted-") as tmp:
        desk = clipboard.LinuxDesk()
        elsewhere = Path(tmp) / "elsewhere"
        elsewhere.mkdir()
        with paste_elsewhere.copied(desk, elsewhere, rule.BODY) as program:
            packaged = Pasted(str(Path(sys.argv[1]).resolve()), Path(tmp))
            for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
                packaged.run(steps)
        desk.finish()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == rule.SAVES, packaged.saves
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_PASTED_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, "copied_in": program, **line}))


if __name__ == "__main__":
    main()
