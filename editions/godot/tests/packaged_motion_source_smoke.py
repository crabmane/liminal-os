"""Run the packaged motion journey's keys on the source scene, headless, with nothing of the user's.

The keys of fixtures/packaged-motion.json go through packaged_motion_stage.gd on two engine
processes that share one new data folder: in the first the computer is said to be set to reduce
motion, in the second it is not. After every step the focus, whose caption tells the setting, the
title and the status line must be the fixture's, and the whole saved profile must be what
packaged_motion_expect.py works out.

With --count the same journey prints how many Tab presses each stretch needs, for a changed
screen; a failed run does that by itself. Linux only, for its data folders. No pointer, model,
network, shell, clipboard, file chooser or user file is involved.
"""
import json
from pathlib import Path
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_motion_expect import FIXTURE, after, told
from packaged_somnia_source_smoke import PROJECT, journey

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])
OURS = {"fixture": FIXTURE, "after": after, "word": "motion", "shown": ("full_motion", "reduce_motion")}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_motion_stage.gd", "--", "--packaged-motion-stage"]
    if count:
        journey(engine, True, **OURS)
        return
    try:
        presses, saves, now = journey(engine, False, **OURS)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        journey(engine, True, **OURS)
        raise
    assert saves == SAVES == 4, saves
    print("GODOT_PACKAGED_MOTION_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now)}))


if __name__ == "__main__":
    main()
