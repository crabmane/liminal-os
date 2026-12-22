"""Block, withdraw, resend, acknowledge and follow up an AFTERHOURS handoff in the packaged Linux app with real X11 keys.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-afterhours.json to the focused window. In the first run an offline sample
is queued, approved and run for June, linked in Research and handed to Engineering; then
June is moved to Creative, chosen from June's list with Enter, Down and Enter and saved
with that row's own button. In Engineering the keys go to where a receipt would be offered and Enter is
pressed there. The window is asked to close. A second run goes to the same place again
without pressing; withdraws the handoff in Research; hands the task over again from
Creative; acknowledges it in Engineering; prepares a follow-up there, gives it to Kit and
queues it; then opens that follow-up, approves it and runs it. A third run is opened and
closed with no key.

After every step the whole saved profile must be what packaged_afterhours_expect.py works
out, so a step may change its own part and nothing else, and a step that saves nothing must
leave the file byte for byte. That is how the blocked handoff is seen from outside: the
Enter pressed where a receipt would be must leave the handoff pending and the file as it
was, in the run that moved June and, unpressed, in the run that only read it. Moving June
changes June's place and nothing of the handoff; the withdrawal removes the handoff and leaves
the link; the second handoff names Creative as its source; the follow-up is Kit's, holds
nothing of June's task but its place in the order, and is written with the handoff's note
of it in one save. No other file may appear beside the profile. Each start and each close
must leave the profile as it was.

The keyboard focus and the screen cannot be read from outside the app:
packaged_afterhours_source_smoke.py checks the same fixture on the source scene, where they
can, and there the button found where a receipt would be is the brief's. The app, its
starts, its keys and its closing are packaged_work_linux.py's, through
packaged_somnia_linux.py's steps, which this gives its own rule; how keys are delivered and
heard is told in packaged_keys_linux.py. Linux x64 and ARM64. No pointer, model, screen
reader, installer or signature is exercised, a department's brief is not written, and no
model work is handed over.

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
from packaged_afterhours_expect import FIXTURE, after
from packaged_keys_linux import Listener
from packaged_somnia_linux import Outpost

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


class Floor(Outpost):
    """The SOMNIA rehearsal's steps, held to this journey's rule."""
    after = staticmethod(after)
    word = "afterhours"


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-afterhours-") as tmp:
        desk = Listener(None)  # Names the close request before the app starts, as a window manager would have.
        packaged = Floor(str(Path(sys.argv[1]).resolve()), Path(tmp))
        for steps in (FIXTURE["first"], FIXTURE["restart"], []):
            packaged.run(steps)
        desk.close()
        text = packaged.log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, f"The app reported errors: {text[-3000:]}"
        assert packaged.saves == SAVES == 10, packaged.saves
        end = json.loads(packaged.kept)
    board, ledger = end["workbench"], end["afterhours"]
    row = ledger["handoffs"]["1"]
    assert [task["state"] for task in board["tasks"]] == ["done", "done"], board
    assert (row["source"], row["state"], row["followup"]) == ("creative", "received", 2) and ledger["links"] == [1, 2], ledger
    assert ledger["assignments"] == {"June": "creative"}, ledger
    print("GODOT_PACKAGED_AFTERHOURS_OK " + json.dumps({"keys": packaged.keys, "saves": packaged.saves, "starts": 3,
                                                        "handoff": "creative to engineering", "tasks": len(board["tasks"]), "finished": 2}))


if __name__ == "__main__":
    main()
