"""Check the packaged SOMNIA journey's fixture against the source desktop scene.

fixtures/packaged-somnia.json lists one keyboard journey in two parts, with a restart between
them. First: queue an offline sample in Command Mode, approve and run it; open the SOMNIA
outpost planner, type a seed, preview and apply it; choose a room for June and one for Kit
from their lists and save each plan; then, on the collaboration board, prepare a follow-up
to June's finished task, choose Kit, and approve its queueing. After the restart: open the
follow-up from the board, approve and run it; then type another seed, and replace the
outpost, which clears both room plans and touches no task.
packaged_somnia_linux.py sends the same keys to the packaged app through X11, where only the
data folder can be read. Here every step must also leave the keyboard focus, the screen's
title and the status line where the fixture says.

When a screen has changed, run with --count: each Tab stretch is pressed until the focus the
fixture names is reached, and the presses needed are printed. Nothing is checked then. A
failed check prints the same list by itself, so one hosted run shows every new count.
No pointer, model, network, shell or user file is involved.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

from packaged_somnia_expect import FIXTURE, PROFILE, after, check_beside, differences
from packaged_work_expect import REPORT

PROJECT = Path(__file__).resolve().parents[1]
SAVES = sum("saves" in step for part in ("first", "restart") for step in FIXTURE[part])


def journey(engine, count, fixture=FIXTURE, after=after, word="somnia", shown=("somnia", "workbench"), report=None, kind=REPORT):
    """Both parts on one new data folder. Returns the presses, the saves and the last profile;
    with `count`, prints what each step needed and where it left the focus instead of checking.
    Another journey gives its own fixture, rule, word and the parts of the profile to print, and
    one that saves a report gives what works its text out from the profile, and its kind if it is
    not the operations report."""
    presses = saves = 0
    tag = f"PACKAGED_{word.upper()}_"
    with tempfile.TemporaryDirectory(prefix=f"liminal-packaged-{word}-source-") as tmp:
        home = Path(tmp)
        env = dict(os.environ, TZ="UTC", **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        now, reported = None, False
        for part in ("first", "restart"):
            since = time.time()
            result = subprocess.run(engine + [("count:" if count else "") + part], env=env, capture_output=True, text=True, timeout=120)
            logs = result.stdout.splitlines() + result.stderr.splitlines()
            passed = result.returncode == 0 and tag + "STAGE_OK:" + ("count:" if count else "") + part in logs
            steps = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith(tag + "SEEN:")]
            if count:
                print("\n".join(f"{part}: {step['name']}: {step['times']} | {step['focus']} | {step['title']} | {step['status']}" for step in steps))
                for step, got in zip(fixture[part], steps):
                    if got["shows"] != step.get("shows", []):
                        print(f"{part}: {step['name']}: not on the page: {[words for words in step.get('shows', []) if words not in got['shows']]}")
                print(f"{part}: the engine ended with {result.returncode}; saved parts: "
                      + json.dumps({key: value for key, value in ((steps[-1]["saved"] if steps else None) or {}).items() if key in shown}))
                continue
            assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
            assert [step["name"] for step in steps] == [step["name"] for step in fixture[part]]
            for step, got in zip(fixture[part], steps):
                presses += step.get("times", 0)  # A step that waits has none.
                for field in ("focus", "title", "status"):
                    assert got[field] == step[field], (part, step["name"], field, got[field], step[field])
                assert got["shows"] == step.get("shows", []), (part, step["name"], "of these words only some are on the page", step["shows"], got["shows"])
                saved = got["saved"]
                if "saves" not in step:
                    assert saved == now, (part, step["name"], differences(now or {}, saved or {}))
                else:
                    try:
                        want = after(step["saves"], now, saved, since)
                    except (AssertionError, LookupError, TypeError) as wrong:
                        raise AssertionError((part, step["name"], repr(wrong), differences(now or {}, saved or {}))) from wrong
                    assert saved == want, (part, step["name"], differences(want, saved))
                    now, saves = saved, saves + 1
                reported = reported or "reports" in step
            profile, = home.rglob(PROFILE)
            assert json.loads(profile.read_bytes()) == now
            check_beside(home, reported, part, want=report(now) if report else None, kind=kind)
    return presses, saves, now


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_somnia_stage.gd", "--", "--packaged-somnia-stage"]
    if count:
        journey(engine, True)
        return
    try:
        presses, saves, now = journey(engine, False)
    except AssertionError:
        print("The journey did not go as the fixture says. What each step needs now, on a data folder of its own:")
        journey(engine, True)
        raise
    board, plan = now["workbench"], now["somnia"]
    assert saves == SAVES == 8 and [task["state"] for task in board["tasks"]] == ["done", "done"] and plan["assignments"] == {}
    print("GODOT_PACKAGED_SOMNIA_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, "seed": plan["seed"], "tasks": len(board["tasks"])}))


if __name__ == "__main__":
    main()
