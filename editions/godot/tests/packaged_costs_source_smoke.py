"""Run the packaged costs journey's keys on the source scene, headless, with nothing of the user's.

The keys of fixtures/packaged-costs.json go through packaged_costs_stage.gd on two engine processes
that share one new data folder. After every step the focus, the title, the status line and the
named words on the page must be the fixture's, the whole saved profile must be what
packaged_costs_expect.py works out, and the report saved last must be its text to the letter. What
the pages say is read here and in typed_expenses_smoke.gd: from outside the packaged app it cannot be.

With --count the same journey prints how many Tab presses each stretch needs, for a changed
screen; a failed run does that by itself. Linux only, for its data folders. No pointer, model,
network, shell, clipboard, file chooser or user file is involved.
"""
import json
from pathlib import Path
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_costs_expect import FIXTURE, KIND, after, report, told
from packaged_somnia_source_smoke import PROJECT, journey

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])
OURS = {"fixture": FIXTURE, "after": after, "word": "costs", "shown": ("expenses",), "report": report, "kind": KIND}


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_costs_stage.gd", "--", "--packaged-costs-stage"]
    if count:
        journey(engine, True, **OURS)
        return
    try:
        presses, saves, now = journey(engine, False, **OURS)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        journey(engine, True, **OURS)
        raise
    assert saves == SAVES == 5, saves
    print("GODOT_PACKAGED_COSTS_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now)}))


if __name__ == "__main__":
    main()
