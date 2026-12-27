"""Run the packaged busy journey's keys on the source scene, headless, with nothing of the user's.

The keys of fixtures/packaged-busy.json go through packaged_busy_stage.gd on two engine
processes that share one new data folder. After every step the focus, the title, the status
line and the named words on the page must be the fixture's, and the whole saved profile must be
what packaged_busy_expect.py works out. A step that saves nothing must leave it as it was, the
two refusals above all. The model is model_stand_in.py, which holds every answer until the
journey lets it go, so that a request is out for as long as the refusal needs, however slow the
machine. The stage has no hand on the stand-in: it leaves a file to let an answer go, and is
left one when a request has come.

With --count the same journey prints how many Tab presses each stretch needs, for a changed
screen; a failed run does that by itself. Linux only, for its data folders.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_stand_in import StandIn
from packaged_busy_expect import FIXTURE, SENDS, after, told
from packaged_somnia_source_smoke import PROJECT, journey

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


class Gate:
    """Files in one folder between the stage and the stand-in: `go` lets an answer go, and the
    name of a request's saving says that the request has come."""

    def __init__(self, model, folder):
        self.model, self.folder, self.shut = model, Path(folder), threading.Event()
        self.thread = threading.Thread(target=self.watch, daemon=True)

    def watch(self):
        while not self.shut.wait(0.02):
            if (self.folder / "go").exists():
                (self.folder / "go").unlink()
                self.model.answer()
            for name in SENDS[:len(self.model.posts)]:
                (self.folder / name).touch()

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_wrong):
        self.shut.set()
        self.thread.join(timeout=10)


def carried(engine, count):
    """One journey with a stand-in and a gate of its own."""
    ours = {"fixture": FIXTURE, "after": after, "word": "busy", "shown": ("custom_crew", "agent_policy", "workbench", "crew_chat", "model_usage")}
    with StandIn(hold=True) as model, tempfile.TemporaryDirectory(prefix="liminal-busy-gate-") as folder, Gate(model, folder):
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
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_busy_stage.gd", "--", "--packaged-busy-stage"]
    if count:
        carried(engine, True)
        return
    try:
        (presses, saves, now), model = carried(engine, False)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        carried(engine, True)
        raise
    assert saves == SAVES == 8, saves
    print("GODOT_PACKAGED_BUSY_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now, model)}))
    with tempfile.TemporaryDirectory(prefix="liminal-busy-compact-") as folder:
        env = dict(os.environ, TZ="UTC", **{key:folder for key in ("XDG_DATA_HOME","XDG_CONFIG_HOME","XDG_CACHE_HOME")})
        compact = subprocess.run(engine+["compact-hire"],env=env,capture_output=True,text=True,timeout=60)
        assert compact.returncode == 0 and "GODOT_PACKAGED_BUSY_COMPACT_FOCUS_OK" in compact.stdout and not any(line.startswith("SCRIPT ERROR") for line in (compact.stdout+compact.stderr).splitlines()), compact.stdout+compact.stderr
        assert not list(Path(folder).rglob("colony-v1.json"))
        print("GODOT_PACKAGED_BUSY_COMPACT_FOCUS_OK")


if __name__ == "__main__":
    main()
