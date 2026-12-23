"""Check the packaged handoff journey's fixture against the source desktop scene.

fixtures/packaged-handoff.json lists one keyboard journey in two parts, with a restart between
them. First: an Archive note is written; Command Mode queues a task for June to review it with
a model, which is approved, sent and answered; the finished task is linked to Research in
AFTERHOURS and handed to Engineering. After the restart the handoff is acknowledged, June is
sent one chat message and answers, and the operations report is opened and saved.
packaged_handoff_linux.py and packaged_handoff_windows.py send the same keys to the packaged
apps, where only the data folder can be read. Here every step must also leave the keyboard
focus, the screen's title and the status line where the fixture says, and three steps name
words that must be on the page: the two answers, and the report's lines on the handoff, the
task's tokens and the requests.

The model is model_stand_in.py, on this machine. Its answers wait a second, so that what is
saved before an answer is read first. At the end the app must have sent two requests, byte for
byte, and the saved report must be the text packaged_handoff_expect.py works out.

The journey, its engine runs and its checks are packaged_somnia_source_smoke.py's, given this
fixture and that rule. When a screen has changed, run with --count: each Tab stretch is pressed
until the focus the fixture names is reached, and the presses needed are printed. Nothing is
checked then. A failed check prints the same list by itself. No pointer, live model, shell or
user file is involved.
"""
import json
from pathlib import Path
import shutil
import sys

from model_stand_in import StandIn
from packaged_handoff_expect import FIXTURE, after, report, told
from packaged_somnia_source_smoke import PROJECT, journey

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_handoff_stage.gd",
              "--", "--packaged-handoff-stage"]
    ours = {"fixture": FIXTURE, "after": after, "word": "handoff", "report": report,
            "shown": ("notes", "workbench", "afterhours", "crew_chat", "model_usage")}
    with StandIn(delay=1.0) as model:
        if count:
            journey(engine, True, **ours)
            return
        try:
            presses, saves, now = journey(engine, False, **ours)
        except AssertionError:
            print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
            journey(engine, True, **ours)
            raise
        assert saves == SAVES == 9, saves
        line = told(now, model)
    print("GODOT_PACKAGED_HANDOFF_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **line}))


if __name__ == "__main__":
    main()
