"""Run the packaged journey of a pasted text's keys on the source scene, headless, with nothing of the user's.

The keys of fixtures/packaged-pasted.json go through packaged_pasted_stage.gd on two engine processes
that share one new data folder. After every step the focus, the title, the status line and the
named words on the page must be the fixture's, and the whole saved profile must be what
packaged_pasted_expect.py works out. A headless engine has no clipboard: the stage puts the text in
where the journey pastes, so what a real clipboard does to it is seen in the packaged runs only.

With --count the same journey prints how many Tab presses each stretch needs, for a changed
screen; a failed run does that by itself. Linux only, for its data folders. No pointer, model,
network, shell, clipboard, file chooser or user file is involved.
"""
import json
import os
import subprocess
import tempfile
from pathlib import Path
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_pasted_expect import FIXTURE, SAVES, after, told
from packaged_somnia_source_smoke import PROJECT, journey

OURS = {"fixture": FIXTURE, "after": after, "word": "pasted", "shown": ("notes", "dead_signal")}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_pasted_stage.gd", "--", "--packaged-pasted-stage"]
    if count:
        journey(engine, True, **OURS)
        return
    try:
        presses, saves, now = journey(engine, False, **OURS)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        journey(engine, True, **OURS)
        raise
    assert saves == SAVES, saves
    with tempfile.TemporaryDirectory(prefix="liminal-empty-paste-") as home:
        env = dict(os.environ, **{key: home for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        empty = subprocess.run([*engine, "no-paste"], env=env, capture_output=True, text=True, timeout=45)
        assert empty.returncode == 0 and "PACKAGED_PASTED_EMPTY_REFUSED" in empty.stdout, (empty.stdout, empty.stderr)
    print("GODOT_PACKAGED_PASTED_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now)}))


if __name__ == "__main__":
    main()
