"""Form, change and found the colony simulation's factions in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-factions.json to the focused window. In the first run the colony's clock is
started, the first three factions are formed, one crew member changes company, a feast is held
and a fourth faction founded, and a second one of its name is refused. The second run begins
more than thirty seconds later, so that ticks are owed when the next change is made. A third run
is opened and closed with no key.

After every step the whole saved profile must be what packaged_factions_expect.py works out from
rules of its own, so a refused name must leave the file byte for byte, and the game may touch no
task and no permission. What a page says cannot be read from outside the app;
packaged_factions_source_smoke.py reads it. The app, its starts, its keys and its closing are
packaged_work_linux.py's. Linux x64 and ARM64. No pointer, file chooser, clipboard, model, screen
reader, installer or signature is exercised.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_keys_linux import Listener
import packaged_factions_expect as rule
from packaged_work_linux import Packaged

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])
PAUSE = 31  # Seconds before the second run: one tick of the colony is owed every thirty.


class Factions(Packaged):
    """The work rehearsal's steps, held to this journey's rule."""
    after = staticmethod(rule.after)
    word = "factions"

    def start(self):
        if self.starts == 1:
            time.sleep(PAUSE)
        super().start()


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-factions-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Factions(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 6 and not packaged.reported, (packaged.saves, packaged.reported)
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_FACTIONS_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
