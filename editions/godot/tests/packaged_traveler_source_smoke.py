"""Check the packaged traveler journey's fixture against the source desktop scene.

fixtures/packaged-traveler.json lists one keyboard journey in two parts, with a restart
between them. First: a local traveler is made; an Archive note is written and saved as a
memory of theirs; Crew Permissions allows them chats, tasks and worker approvals with the
local model; they are sent one message and answer; Command Mode queues a task for them,
which is approved, sent and answered; and a second task is queued and approved for the
worker. After the restart the approval is taken back, the memory and the finished task are
opened, and a second message is sent and answered. packaged_traveler_linux.py and
packaged_traveler_windows.py send the same keys to the packaged apps, where only the data
folder can be read. Here every step must also leave the keyboard focus, the screen's title
and the status line where the fixture says, and seven steps name words that must be on the
page: the answers, the saved approval and the memory.

The model is model_stand_in.py, on this machine. Its answers wait a second, so that what is
saved before an answer is read first. At the end the app must have sent three requests,
byte for byte, and the one approved for the worker must not be among them.

The journey, its engine runs and its checks are packaged_somnia_source_smoke.py's, given this
fixture and packaged_traveler_expect.py's rule. When a screen has changed, run with --count:
each Tab stretch is pressed until the focus the fixture names is reached, and the presses
needed are printed. Nothing is checked then. A failed check prints the same list by itself.
No pointer, live model, shell or user file is involved.
"""
import json
from pathlib import Path
import shutil
import sys

from model_stand_in import StandIn
from packaged_somnia_source_smoke import PROJECT, journey
from packaged_traveler_expect import FIXTURE, after, told

SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_traveler_stage.gd",
              "--", "--packaged-traveler-stage"]
    ours = {"fixture": FIXTURE, "after": after, "word": "traveler",
            "shown": ("custom_crew", "agent_policy", "crew_memory", "crew_chat", "workbench", "worker_handoff", "model_usage")}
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
        assert saves == SAVES == 16, saves
        line = told(now, model)
    print("GODOT_PACKAGED_TRAVELER_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **line}))


if __name__ == "__main__":
    main()
