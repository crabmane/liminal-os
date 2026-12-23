"""Run the packaged chosen-file journey's keys on the source scene, headless, with nothing of the user's.

The keys of fixtures/packaged-chosen.json go through packaged_chosen_stage.gd on two engine
processes that share one new data folder and one new folder of four files. After every step the
focus, the title, the status line and the named words on the page must be the fixture's, and the
whole saved profile must be what packaged_chosen_expect.py works out.

A headless engine has no system chooser. The stage checks that the app asked for one existing
file and answers in its place; the choosers themselves are opened by packaged_chosen_linux.py
and packaged_chosen_windows.py.

With --count the same journey prints how many Tab presses each stretch needs, for a changed
screen; a failed run does that by itself. Linux only, for its data folders. No pointer, model,
network, shell, clipboard or user file is involved.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_chosen_expect import FIXTURE, after, put, told
from packaged_somnia_source_smoke import PROJECT, journey

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


def go(engine, count):
    """The journey with files of its own, which it deletes on the way."""
    with tempfile.TemporaryDirectory(prefix="liminal-chosen-files-") as tmp:
        folder = put(Path(tmp) / "files")
        os.environ["LIMINAL_CHOSEN_FILES"] = str(folder)
        ended = journey(engine, count, fixture=FIXTURE, after=after, word="chosen", shown=("notes", "dead_signal"))
        assert count or not list(folder.iterdir()), sorted(folder.iterdir())
        return ended


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_chosen_stage.gd", "--", "--packaged-chosen-stage"]
    if count:
        go(engine, True)
        return
    try:
        presses, saves, now = go(engine, False)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        go(engine, True)
        raise
    assert saves == SAVES == 2, saves
    print("GODOT_PACKAGED_CHOSEN_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now)}))


if __name__ == "__main__":
    main()
