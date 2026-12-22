"""What the profile must hold after each step of fixtures/packaged-somnia.json, worked out here.

Shared by packaged_somnia_source_smoke.py, which runs the journey on the source scene, and
packaged_somnia_linux.py, which runs it on the packaged app. A step names what it saves, if
anything; `after` returns the whole profile expected then, not only the section that changed.
The first task's queueing and running are those of packaged_work_expect.py, which this asks.
An outpost's rooms are placed here again from its seed, by the planner's own rule, so a room
plan is checked against a room this file found and not one read back from the app. Times
cannot be known beforehand: each must lie between the moments the caller gives, and is then
taken as found.
"""
import calendar
import copy
import json
from pathlib import Path
import re
import time

import packaged_work_expect as work
from packaged_work_expect import PROFILE, check_beside, differences, digest  # noqa: F401 (the callers' names)

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-somnia.json").read_text(encoding="utf-8"))
FOLLOW_UP = "SOMNIA · Arcade QA follow-up"
CREW = {"june": "June", "kit": "Kit", "moss": "Moss"}
ROOMS = {"housing": "Crew Housing", "commons": "Cloud Commons", "archive": "Dream Archive", "greenhouse": "Glass Greenhouse",
         "lab": "Lucid Lab", "studio": "Art Studio", "workshop": "Signal Workshop", "lookout": "Fog Lookout"}


def outpost(seed):
    """The six rooms of a seed in the planner's order, each with its id and the words its picker shows."""
    def ranked(kinds, word):
        return sorted(kinds, key=lambda kind: digest(["somnia-v1", word, seed, kind]) + ":" + kind)

    chosen = ["housing", "commons"] + ranked([kind for kind in ROOMS if kind not in ("housing", "commons")], "choose")[:4]
    site = digest(["somnia-v1", "site", seed])[:24]
    return [{"id": f"{site}-{kind}", "type": kind, "choice": f"{ROOMS[kind]} · Bay {index % 3 + 1}-{1 if index < 3 else 2}"}
            for index, kind in enumerate(ranked(chosen, "place"))]


def moment(text, since):
    assert isinstance(text, str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d", text), text
    assert int(since) <= calendar.timegm(time.strptime(text, "%Y-%m-%dT%H:%M:%S")) <= time.time(), text
    return text


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times are read, and checked."""
    if effect in ("queue", "run"):
        return work.after(effect, before, found, since)
    want = copy.deepcopy(before)
    board = want["workbench"]
    kind, _, rest = effect.partition(" ")
    if kind == "seed":
        # A new seed is a new outpost: every room plan made for the old one goes with it.
        assert rest and rest != want["somnia"].get("seed", "somnia"), effect
        want["somnia"] = {"version": 1, "seed": rest, "assignments": {}}
    elif kind == "assign":
        crew, number = rest.split()
        assert crew in CREW, effect
        want["somnia"]["assignments"][crew] = outpost(want["somnia"]["seed"])[int(number) - 1]["id"]
    elif effect == "follow up":
        first = board["tasks"][0]
        assert len(board["tasks"]) == 1 and first["state"] == "done" and first["crew"] == "June", board
        board["next"] = 3
        board["events"].append({"action": "queued", "id": 2, "time": moment(found["workbench"]["events"][2]["time"], since)})
        # Only the order is kept: nothing of the first task's input or result goes into the second.
        board["tasks"].append({"id": 2, "title": FOLLOW_UP, "crew": "Kit", "recipe": "fixture", "note": "", "after": 1,
                               "memory_ref": {}, "state": "queued", "result": {}})
    elif effect == "run follow up":
        first, second = board["tasks"]
        assert second["state"] == "queued" and second["after"] == first["id"] and first["state"] == "done", board
        board["events"].append({"action": "completed", "id": 2, "time": moment(found["workbench"]["events"][3]["time"], since)})
        # The same bundled sample, checked again by itself at its own time.
        second.update(state="done", result=dict(first["result"], at=moment(found["workbench"]["tasks"][1]["result"]["at"], since)))
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    return want
