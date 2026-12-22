"""Check the packaged staff journey's fixture against the source desktop scene.

fixtures/packaged-staff.json lists one keyboard journey in two parts, with a restart between
them. First: a sub-agent is hired in the HR Department, its name typed and Kit chosen as its
lead from the list; the offline Arcade sample is allowed for that sub-agent alone in Crew
Permissions; Command Mode queues a sample for the sub-agent, chosen from the crew list with
Enter, three Down presses and Enter, and it is approved and run; a second sample is queued;
the sub-agent is chosen in the World Directory's list of riders, boards a train and the ride
is cancelled; and the HR Department fires the sub-agent. After the restart: the sub-agent is
rehired; a third task is queued with the same three Down presses, which now come round to
the list's first name; the sample is allowed again; a fourth task is queued, the same
keys reaching the sub-agent once more; and the sub-agent boards the train again, no key is
pressed, and the app saves the arrival at ETERNAL TRANSIT by itself when the ride is due. packaged_staff_linux.py and packaged_work_windows.py
send the same keys to the packaged apps, where only the data folder can be read. Here every
step must also leave the keyboard focus, the screen's title and the status line where the
fixture says, so the list of leads is seen to show Kit, the list of riders the sub-agent,
and the crew list June where the sub-agent is not on it.

The journey, its engine runs and its checks are packaged_somnia_source_smoke.py's, given this
fixture and packaged_staff_expect.py's rule. When a screen has changed, run with --count:
each Tab stretch is pressed until the focus the fixture names is reached, and the presses
needed are printed. Nothing is checked then. A failed check prints the same list by itself.
No pointer, model, network, shell or user file is involved.
"""
import json
from pathlib import Path
import shutil
import sys

from packaged_staff_expect import FIXTURE, after, told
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
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_staff_stage.gd",
              "--", "--packaged-staff-stage"]
    ours = {"fixture": FIXTURE, "after": after, "word": "staff", "shown": ("custom_crew", "agent_policy", "workbench", "multiverse")}
    if count:
        journey(engine, True, **ours)
        return
    try:
        presses, saves, now = journey(engine, False, **ours)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        journey(engine, True, **ours)
        raise
    assert saves == SAVES == 14, saves
    print("GODOT_PACKAGED_STAFF_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now)}))


if __name__ == "__main__":
    main()
