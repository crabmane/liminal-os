"""Make a crew member, allow and run their offline sample, hand it over, rename them and take the permission away, in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-crew.json to the focused window. In the first run a local traveler is made
in Crew Quarters, its name typed; Crew Permissions allows that traveler the offline Arcade
sample and nothing else; Command Mode queues a sample for the traveler, chosen from the
crew list with Enter, Down and Enter, and the sample is approved and run; the traveler is
placed in Research; the task is linked there and handed to Engineering. The window is asked
to close. A second run adds to the traveler's name, queues a second sample under it,
acknowledges the handoff in Engineering, takes the permission away, opens the second task
and presses Enter where its approval would be. A third run is opened and closed with no key.

After every step the whole saved profile must be what packaged_crew_expect.py works out, so
a step may change its own part and nothing else, and a step that saves nothing must leave
the file byte for byte. The traveler's identity is the app's own random draw: it is read
once, where it is made, and every later record must carry that identity and not the name.
So the new name must change one word of the roster and nothing of the task, the link, the
handoff or the permission, and the handoff signed before the new name must still be
acknowledged after it. The permission is seen from outside twice. Allowed, Enter on the
first button of a queued task's page runs the task. Taken away, the same keys on the
second task's page must cancel it instead and leave no result: the page offers no approval
then, so its first button is the one that cancels. No other file may appear beside the
profile. Each start and each close must leave the profile as it was.

The keyboard focus and the screen cannot be read from outside the app:
packaged_crew_source_smoke.py checks the same fixture on the source scene, where they can.
The app, its starts, its keys and its closing are packaged_work_linux.py's, through
packaged_somnia_linux.py's steps, which this gives its own rule; how keys are delivered and
heard is told in packaged_keys_linux.py. Linux x64 and ARM64. No pointer, model, screen
reader, installer or signature is exercised; the traveler gets no chat, no model task, no
worker run and no memory, and is neither hired through HR nor sent on a train.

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
from packaged_crew_expect import FIXTURE, after, told
from packaged_keys_linux import Listener
from packaged_somnia_linux import Outpost

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


class Quarters(Outpost):
    """The SOMNIA rehearsal's steps, held to this journey's rule."""
    after = staticmethod(after)
    word = "crew"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-crew-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Quarters(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (FIXTURE["first"], FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 12, packaged.saves
        end = json.loads(packaged.kept)
    print("GODOT_PACKAGED_CREW_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": 3, **told(end)}))


if __name__ == "__main__":
    main()
