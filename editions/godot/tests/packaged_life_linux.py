"""Offer two pairs of the crew a scene, choose, change and forget it all in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-life.json to the focused window. In the first run crew life is opened from the
Botanical District's colony; June and Kit are offered a scene, which is watched, with their
miniature placed and their debrief held; June and Moss are offered one, which is skipped, with
their flowers put in storage. In the second run that scene is watched after all, the flowers are
placed, the debrief is skipped and both friendships are forgotten. A third run is opened and closed
with no key.

After every step the whole saved profile must be what packaged_life_expect.py works out, so
opening crew life and working its lists must save nothing, and nothing in it may touch a task, the
crew or the colony. What a page says cannot be read from outside the app;
packaged_life_source_smoke.py reads it. The app, its starts, its keys and its closing are
packaged_work_linux.py's. Linux x64 and ARM64. No pointer, file chooser, clipboard, model, screen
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
import packaged_life_expect as rule
from packaged_work_linux import Packaged

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Life(Packaged):
    """The work rehearsal's steps, held to this journey's rule."""
    after = staticmethod(rule.after)
    word = "life"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-life-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Life(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 12 and not packaged.reported, (packaged.saves, packaged.reported)
        line = rule.told(json.loads(packaged.kept))
    print("GODOT_PACKAGED_LIFE_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
