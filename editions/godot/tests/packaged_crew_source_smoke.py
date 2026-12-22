"""Check the packaged crew journey's fixture against the source desktop scene.

fixtures/packaged-crew.json lists one keyboard journey in two parts, with a restart between
them. First: a local traveler is made and named in Crew Quarters; the offline Arcade sample
is allowed for that traveler alone in Crew Permissions; Command Mode queues a sample for the
traveler, chosen from the crew list with Enter, Down and Enter, and it is approved and run;
the traveler, who starts in no department, is placed in Research; the task is linked there
and handed to Engineering. After the restart: the traveler is given a longer name; a second
sample is queued under the new name; Engineering acknowledges the handoff; the permission is
taken away; and on the second task's page the keys go to where the approval would be and
Enter is pressed there. packaged_crew_linux.py and packaged_work_windows.py send the same
keys to the packaged apps, where only the data folder can be read. Here every step must
also leave the keyboard focus, the screen's title and the status line where the fixture
says, and the button found where the approval would be is the one that cancels.

The journey, its engine runs and its checks are packaged_somnia_source_smoke.py's, given this
fixture and packaged_crew_expect.py's rule. When a screen has changed, run with --count:
each Tab stretch is pressed until the focus the fixture names is reached, and the presses
needed are printed. Nothing is checked then. A failed check prints the same list by itself.
No pointer, model, network, shell or user file is involved.
"""
import json
from pathlib import Path
import shutil
import sys

from packaged_crew_expect import FIXTURE, after, told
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
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_crew_stage.gd",
              "--", "--packaged-crew-stage"]
    ours = {"fixture": FIXTURE, "after": after, "word": "crew", "shown": ("custom_crew", "agent_policy", "afterhours", "workbench")}
    if count:
        journey(engine, True, **ours)
        return
    try:
        presses, saves, now = journey(engine, False, **ours)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        journey(engine, True, **ours)
        raise
    assert saves == SAVES == 12, saves
    print("GODOT_PACKAGED_CREW_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, **told(now)}))


if __name__ == "__main__":
    main()
