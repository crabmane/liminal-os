"""Run the packaged unanswered journey's keys on the source scene, headless, with nothing of the user's.

The keys of fixtures/packaged-silent.json go through packaged_silent_stage.gd on two engine
processes that share one new data folder. After every step the focus, the title, the status
line and the named words on the page must be the fixture's, and the whole saved profile must be
what packaged_silent_expect.py works out. The words matter most here: the sentence that says
nothing answered, on the task, beside the chat and again after the restart, and the message that
is still in its box. Nothing listens where the app looks for Ollama until the journey asks for
model_stand_in.py to be started, by leaving a file.

With --count the same journey prints how many Tab presses each stretch needs, for a changed
screen; a failed run does that by itself. Linux only, for its data folders.
"""
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import threading

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
from packaged_silent_expect import FIXTURE, after, told
from packaged_somnia_source_smoke import PROJECT, journey

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


class Door:
    """Starts the stand-in when the stage leaves the file `start`, and answers with the file `started`."""

    def __init__(self, model, folder):
        self.model, self.folder, self.shut = model, Path(folder), threading.Event()
        self.thread = threading.Thread(target=self.watch, daemon=True)

    def watch(self):
        while not self.shut.wait(0.02):
            if (self.folder / "start").exists():
                self.model.start()
                (self.folder / "started").touch()
                return

    def __enter__(self):
        self.model.alone()
        self.thread.start()
        return self

    def __exit__(self, *_wrong):
        self.shut.set()
        self.thread.join(timeout=10)
        self.model.stop()


def carried(engine, count):
    """One journey with a stand-in of its own, which is not there at first."""
    ours = {"fixture": FIXTURE, "after": after, "word": "silent", "shown": ("notes", "workbench", "crew_chat", "model_usage")}
    model = StandIn(delay=1.0)
    with tempfile.TemporaryDirectory(prefix="liminal-silent-gate-") as folder, Door(model, folder):
        os.environ["LIMINAL_STAND_IN_GATE"] = folder
        return journey(engine, count, **ours), model


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_silent_stage.gd", "--", "--packaged-silent-stage"]
    if count:
        carried(engine, True)
        return
    try:
        (presses, saves, now), model = carried(engine, False)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        carried(engine, True)
        raise
    assert saves == SAVES == 6, saves
    print("GODOT_PACKAGED_SILENT_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now, model)}))


if __name__ == "__main__":
    main()
