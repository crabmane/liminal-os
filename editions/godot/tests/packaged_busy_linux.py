"""Try to fire a sub-agent while a model request of theirs is out, in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-busy.json to the focused window. In the first run a sub-agent is hired and
allowed chats and tasks with the local model; a task is queued for them, approved and sent; and
while its answer is awaited they are to be fired. The app must refuse. The answer then comes and
is saved. The window is asked to close. In a second run they are sent a chat message and are to
be fired while its answer is awaited; the app must refuse again. The message is cancelled, its
answer comes all the same, and only then are they fired. A third run is opened and closed with
no key.

A refusal is known by what is saved, and the focus and the screen cannot be read from outside
the app: at both, the whole profile must stay byte for byte as it was, with the sub-agent on
staff and their permissions on. Where they are fired at the end, the same keys open the review
that the app would not open before. packaged_busy_source_smoke.py checks the same fixture on the
source scene, where the refusal's words are read too.

The model is model_stand_in.py on this machine; it answers with fixed sentences and is no model.
It holds each answer back until its step, so a request is out for as long as the refusal takes.
The cancelled message's answer is let go after the cancelling, and the profile must not change.
After each step the stand-in must have been sent what the fixture allows by then and nothing
more, byte for byte.

Not shown: a live model, a firing while the worker runs a task, and a permission taken away
while a request is out. The app, its starts, its keys and its closing are
packaged_work_linux.py's, and the stand-in's part is packaged_traveler_linux.py's. Linux x64 and
ARM64. No pointer, screen reader, installer or signature is exercised.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each saving step, at each refusal and at a failure, for a person
reading the run. The test does not look at the pictures.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
import packaged_busy_expect as rule
from packaged_keys_linux import Listener
from packaged_traveler_linux import Quarters

SAVES = sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part])


class Personnel(rule.Late, Quarters):
    """The traveler rehearsal's steps and stand-in, held to this journey's rule."""
    rule = rule
    after = staticmethod(rule.after)
    word = "busy"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-busy-") as tmp, StandIn(hold=True) as model:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Personnel(str(Path(sys.argv[1]).resolve()), Path(tmp))
        packaged.model = model
        for steps in (rule.FIXTURE["first"], rule.FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 8, packaged.saves
        line = rule.told(json.loads(packaged.kept), model)
    print("GODOT_PACKAGED_BUSY_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": packaged.starts, **line}))


if __name__ == "__main__":
    main()
