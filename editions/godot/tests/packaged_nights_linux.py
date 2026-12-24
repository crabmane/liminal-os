"""Approve, run and cancel Night Shifts in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-nights.json to the focused window. In the first run a sample check is approved
for 15 seconds later and the app is left alone until it has run it; then another is approved on
three nights, and the second night is cancelled. In the second run the rest of the series is
cancelled and the check is cleared with the ended Night Shifts. A third run is opened and closed
with no key.

After every step the whole saved profile must be what packaged_nights_expect.py works out: the
starts are held to when the keys were sent, and a check may be saved only once its start has
passed. That a night is missed, blocked or held back by paused dispatch is shown with a test's own
clock in guide_night_smoke.gd, not here, and so is every later night of a series. What a page says
cannot be read from outside the app; packaged_nights_source_smoke.py reads it. The app, its
starts, its keys and its closing are packaged_work_linux.py's, and its waiting is
packaged_staff_linux.py's. Linux x64 and ARM64. No pointer, file chooser, clipboard, model, screen
reader, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_keys_linux import Listener
import packaged_nights_expect as rule
from packaged_staff_linux import Office

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Nights(Office):
    """The staff rehearsal's steps, with its waiting, held to this journey's rule."""
    after = staticmethod(rule.after)
    word = "nights"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-nights-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Nights(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 6, packaged.saves
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_NIGHTS_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
