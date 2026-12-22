"""Plan a SOMNIA outpost and its follow-up work in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-somnia.json to the focused window. In the first run an offline sample is
queued, approved and run for June; the outpost planner is opened, a seed typed, previewed
and applied; a room is chosen from June's list and from Kit's, each with Enter, Down and
Enter, and each plan saved; and on the collaboration board a follow-up to June's finished
task is prepared, given to Kit and approved for queueing. The window is asked to close. A
second run opens that follow-up from the board, approves and runs it, then types another
seed and replaces the outpost. The board lists the follow-up, and the planner asks before
clearing the room plans, only because the second run read what the first one saved. A third
run is opened and closed with no key.

After every step the whole saved profile must be what packaged_somnia_expect.py works out,
so a step may change its own part and nothing else, and a step that saves nothing must
leave the file byte for byte: opening a list and moving in it save nothing, a chosen room is
not a plan until its own button is pressed, and the second task holds nothing of the
first. No other file may appear beside the profile. Each start and each close must leave
the profile as it was.

The keyboard focus and the screen cannot be read from outside the app:
packaged_somnia_source_smoke.py checks the same fixture on the source scene, where they can.
The app, its starts, its keys and its closing are packaged_work_linux.py's, which this
extends; how keys are delivered and heard is told in packaged_keys_linux.py. Linux x64 and
ARM64. No pointer, model, screen reader, installer or signature is exercised, and the note
box of a field site is not written in; an open draft about Tab in text boxes has that.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each saving step and at a failure, for a person reading the
run. The test does not look at the pictures.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_keys_linux import Listener
from packaged_work_linux import QUIET, SHOTS, Packaged
from packaged_somnia_expect import FIXTURE, after, check_beside, differences

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


class Outpost(Packaged):
    """The work rehearsal's app and keys, with this journey's own expectations and pictures.
    packaged_afterhours_linux.py gives another rule and another word."""
    after = staticmethod(after)
    word = "somnia"

    def shot(self, name):
        if SHOTS and shutil.which("import"):
            self.shots += 1
            slug = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
            subprocess.run(["import", "-window", "root", str(Path(SHOTS) / f"{self.word}-{self.shots:02d}-{slug}.png")],
                           capture_output=True, timeout=30, check=False)

    def take(self, number, step):
        self.at = f"run {self.starts}, step {number}, {step['name']}"
        since = time.time()
        self.send(step)
        if "saves" in step:
            self.wait(lambda: self.saved() != self.kept)
        time.sleep(QUIET)
        now = self.saved()
        before = None if self.kept is None else json.loads(self.kept)
        if "saves" in step:
            self.need(now != self.kept, "Nothing was saved.")
            found = json.loads(now)
            want = self.checked(self.after, step["saves"], before, found, since)
            self.need(found == want, f"Something else was saved: {differences(want, found)}")
            self.kept, self.saves = now, self.saves + 1
            self.shot(step["name"])
        self.need(now == self.kept, f"The saved profile changed: {differences(before or {}, json.loads(now or b'{}'))}")
        self.checked(check_beside, self.home, False, "after the step")
        self.alive()


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-somnia-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Outpost(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (FIXTURE["first"], FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 8, packaged.saves
        end = json.loads(packaged.kept)
    board, plan = end["workbench"], end["somnia"]
    assert [task["state"] for task in board["tasks"]] == ["done", "done"] and plan["assignments"] == {}, (board, plan)
    print("GODOT_PACKAGED_SOMNIA_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": 3,
                                                    "seed": plan["seed"], "tasks": len(board["tasks"]), "finished": 2}))


if __name__ == "__main__":
    main()
