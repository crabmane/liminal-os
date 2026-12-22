"""What the profile must hold after each step of fixtures/packaged-afterhours.json, worked out here.

Shared by packaged_afterhours_source_smoke.py, which runs the journey on the source scene, and
packaged_afterhours_linux.py, which runs it on the packaged app. A step names what it saves, if
anything; `after` returns the whole profile expected then, not only the section that changed.
The first task, its link, its first handoff and a receipt are those of packaged_work_expect.py,
and the follow-up's run is that of packaged_somnia_expect.py, which this asks.
The department ledger's own rule is kept here too: a handoff counts only while its task's crew
member is in the department that sent it. A receipt or a second handoff that the fixture asks
for against that rule is refused here, before the app is asked anything. Times cannot be
known beforehand: each must lie between the moments the caller gives, and is then taken as found.
"""
import copy
import json
from pathlib import Path

import packaged_somnia_expect as outpost
import packaged_work_expect as work
from packaged_work_expect import PROFILE, check_beside, differences, digest  # noqa: F401 (the callers' names)

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-afterhours.json").read_text(encoding="utf-8"))
FOLLOW_UP = "Arcade follow-up for #1"
DEPARTMENTS = ("operations", "engineering", "research", "creative")
USUAL = {"June": "research", "Kit": "engineering", "Moss": "operations"}


def department(profile, crew):
    """Where a crew member is now: where they were last moved, or their usual department."""
    return profile["afterhours"].get("assignments", {}).get(crew, USUAL[crew])


def counts(profile, key="1"):
    """Whether the handoff of a task still matches its source: the task finished and linked,
    and its crew member in the sending department."""
    row = profile["afterhours"]["handoffs"][key]
    task = next(task for task in profile["workbench"]["tasks"] if task["id"] == int(key))
    return task["state"] == "done" and int(key) in profile["afterhours"]["links"] and department(profile, task["crew"]) == row["source"]


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times are read, and checked."""
    if effect == "receive":
        row = before["afterhours"]["handoffs"]["1"]
        assert row["state"] == "pending" and counts(before), f"No receipt can be given for this handoff: {row}"
    if effect in ("queue", "run", "link", "hand over", "receive"):
        return work.after(effect, before, found, since)
    if effect == "run follow up":
        return outpost.after(effect, before, found, since)
    want = copy.deepcopy(before)
    board, ledger = want["workbench"], want["afterhours"]
    kind, _, rest = effect.partition(" ")
    if kind == "move":
        # Only the crew member's place changes. A handoff sent from the old place stays as saved.
        crew, to = rest.split()
        assert crew in USUAL and to in DEPARTMENTS and to != department(want, crew), effect
        ledger["assignments"][crew] = to
    elif effect == "withdraw":
        assert ledger["handoffs"]["1"]["state"] == "pending", ledger
        del ledger["handoffs"]["1"]
    elif effect.startswith("hand over from "):
        source = effect.removeprefix("hand over from ")
        task = board["tasks"][0]
        assert "1" not in ledger["handoffs"] and 1 in ledger["links"] and task["state"] == "done", ledger
        assert source in DEPARTMENTS and source != "engineering" and department(want, task["crew"]) == source, effect
        ledger["handoffs"]["1"] = {
            "title": task["title"], "source": source, "destination": "engineering", "state": "pending", "received_utc": "",
            "revision": digest([1, task["title"], "fixture", task["crew"], task["result"]])}
    elif effect == "follow up":
        row = ledger["handoffs"]["1"]
        assert row["state"] == "received" and "followup" not in row and counts(want) and len(board["tasks"]) == 1, ledger
        assert department(want, "Kit") == row["destination"], ledger
        board["next"] = 3
        board["events"].append({"action": "queued", "id": 2, "time": outpost.moment(found["workbench"]["events"][2]["time"], since)})
        # Only the order is kept: nothing of the first task's input or result goes into the second.
        board["tasks"].append({"id": 2, "title": FOLLOW_UP, "crew": "Kit", "recipe": "fixture", "note": "", "after": 1,
                               "memory_ref": {}, "state": "queued", "result": {}})
        row["followup"] = 2
        ledger["links"].append(2)
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    return want
