"""Check the packaged AFTERHOURS journey's fixture against the source desktop scene.

fixtures/packaged-afterhours.json lists one keyboard journey in two parts, with a restart
between them. First: queue an offline sample in Command Mode, approve and run it, link it in
Research and hand it to Engineering; then move June, whose task it is, to Creative. The
handoff no longer matches its source, so Engineering is offered no receipt: where that
button would be, the brief's own button is found and pressed. After the restart the handoff
is still blocked; Research withdraws it; Creative, where the linked task went with June,
hands it to Engineering again; Engineering acknowledges it, prepares an Arcade follow-up,
gives it to Kit and queues it; and the follow-up is opened there, approved and run.
packaged_afterhours_linux.py sends the same keys to the packaged app through X11, where only
the data folder can be read. Here every step must also leave the keyboard focus, the screen's
title and the status line where the fixture says.

The journey, its engine runs and its checks are packaged_somnia_source_smoke.py's, given this
fixture and packaged_afterhours_expect.py's rule. When a screen has changed, run with --count:
each Tab stretch is pressed until the focus the fixture names is reached, and the presses
needed are printed. Nothing is checked then. A failed check prints the same list by itself.
No pointer, model, network, shell or user file is involved.
"""
import json
from pathlib import Path
import shutil
import sys

from packaged_afterhours_expect import FIXTURE, after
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
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_afterhours_stage.gd",
              "--", "--packaged-afterhours-stage"]
    ours = {"fixture": FIXTURE, "after": after, "word": "afterhours", "shown": ("afterhours", "workbench")}
    if count:
        journey(engine, True, **ours)
        return
    try:
        presses, saves, now = journey(engine, False, **ours)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        journey(engine, True, **ours)
        raise
    board, ledger = now["workbench"], now["afterhours"]
    row = ledger["handoffs"]["1"]
    assert saves == SAVES == 10 and [task["state"] for task in board["tasks"]] == ["done", "done"], (saves, board)
    assert (row["source"], row["state"], row["followup"]) == ("creative", "received", 2) and ledger["links"] == [1, 2], ledger
    assert ledger["assignments"] == {"June": "creative"}, ledger
    print("GODOT_PACKAGED_AFTERHOURS_SOURCE_OK " + json.dumps({
        "presses": presses, "saves": saves, "handoff": "creative to engineering", "tasks": len(board["tasks"])}))


if __name__ == "__main__":
    main()
