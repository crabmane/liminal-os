"""Approve model requests with no model server running, in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-silent.json to the focused window. Nothing listens at the address the app
uses for Ollama, and the rehearsal ends at once if something does. A task about a note is
approved for June and must be saved as failed, with the sentence that says who did not answer
and what to do. A chat message is approved and must leave nothing but a counted attempt.

Then model_stand_in.py is started there; it answers with fixed sentences and is no model. The
message is approved again from the box the app kept it in: the keys go to the box and past it
and type nothing. The stand-in must be sent that message byte for byte, once, and nothing else.
After a restart the failed task is opened, which must change nothing. A third run is opened and
closed with no key.

What the page says cannot be read from outside the app; packaged_silent_source_smoke.py checks
the same fixture on the source scene, where the words are read. Not shown: a provider on the
internet that cannot be reached, whose sentence tests/safety_stage.gd checks, and a live model.
The app, its starts, its keys and its closing are packaged_work_linux.py's, and the stand-in's
part is packaged_traveler_linux.py's. Linux x64 and ARM64. No pointer, screen reader, installer
or signature is exercised.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each saving step and at a failure, for a person reading the
run. The test does not look at the pictures.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
from packaged_keys_linux import Listener
import packaged_silent_expect as rule
from packaged_traveler_linux import Quarters

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Unanswered(rule.Alone, Quarters):
    """The traveler rehearsal's steps and stand-in, held to this journey's rule."""
    rule = rule
    after = staticmethod(rule.after)
    word = "silent"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    model = StandIn(hold=True)
    model.alone()
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-silent-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Unanswered(str(Path(sys.argv[1]).resolve()), Path(tmp))
        packaged.model = model
        try:
            for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
                packaged.run(steps)
        finally:
            model.stop()
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 6, packaged.saves
        line = rule.told(json.loads(packaged.kept), model)
    print("GODOT_PACKAGED_SILENT_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
