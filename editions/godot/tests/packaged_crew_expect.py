"""What the profile must hold after each step of fixtures/packaged-crew.json, worked out here.

Shared by packaged_crew_source_smoke.py, which runs the journey on the source scene, and by
packaged_crew_linux.py and packaged_work_windows.py, which run it on the packaged apps. A step
names what it saves, if anything; `after` returns the whole profile expected then, not only
the section that changed.

The journey's crew member is made by the user. The app gives it an identity of its own at
random, so that is taken as found once, checked for its shape, and required unchanged from
then on: every later record must name the traveler by that identity and never by its name.
The rules the app keeps are kept here too, and a fixture that asks against them is refused
before the app is asked anything: nothing is queued or run for a traveler who has not been
allowed the offline sample, a task is linked only in the department its traveler is in, and
only a finished, linked task is handed over. Times cannot be known beforehand: each must
lie between the moments the caller gives, and is then taken as found. The first run's
result and the receipt are packaged_work_expect.py's.
"""
import copy
import json
from pathlib import Path
import re

import packaged_somnia_expect as outpost
import packaged_work_expect as work
from packaged_work_expect import PROFILE, check_beside, differences, digest  # noqa: F401 (the callers' names)

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-crew.json").read_text(encoding="utf-8"))
NAME, ADDED = "rowan", "oak"
TITLES = ("dusk", "dawn")
DEPARTMENTS = ("operations", "engineering", "research", "creative")
LEGACY_CONTROLS = ("ollama", "claude", "openai", "lmstudio", "archive_context", "offline_fixture", "local_model", "local_worker")
CONTROLS = LEGACY_CONTROLS + ("magnitude",)
SAMPLE = "offline_fixture"


def traveler(profile):
    """The one made crew member's identity, as the roster saves it."""
    row, = profile["custom_crew"]["members"]
    return row["id"]


def allowed(profile):
    """Whether the traveler may queue and run the offline sample now."""
    return profile["agent_policy"].get("rules", {}).get(traveler(profile), {}).get(SAMPLE) is True


def after(effect, before, found, since, *, legacy=False):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times and the new identity are read, and checked."""
    if effect == "create":
        assert before is None, "The traveler is made before anything else is saved."
        want = copy.deepcopy(work.EMPTY)
        row, = found["custom_crew"]["members"]
        assert isinstance(row["id"], str) and re.fullmatch(r"crew-[0-9a-f]{32}", row["id"]), row
        # Two fields only: a name and an identity. No lead, no department, no permission.
        want["custom_crew"] = {"version": 1, "members": [{"id": row["id"], "name": NAME}]}
        return want
    want = copy.deepcopy(before)
    who = traveler(want)
    board, ledger, policy = want["workbench"], want["afterhours"], want["agent_policy"]
    if effect in ("allow", "refuse"):
        on = effect == "allow"
        assert allowed(want) != on, f"The switch is already {'on' if on else 'off'}."
        # Every switch is written out, the sample's alone as asked; nothing here opens a model or a worker.
        policy.setdefault("rules", {})[who] = {key: on and key == SAMPLE for key in (LEGACY_CONTROLS if legacy else CONTROLS)}
        log = policy.setdefault("audit", [])
        log.append({"agent": who, "permission": SAMPLE, "enabled": on,
                    "utc": outpost.moment(found["agent_policy"]["audit"][len(log)]["utc"], since)})
    elif effect in ("queue", "queue again"):
        number = len(board.get("tasks", [])) + 1
        assert allowed(want) and number == ("queue", "queue again").index(effect) + 1, effect
        board.setdefault("paused", False)
        board["next"] = number + 1
        events = board.setdefault("events", [])
        events.append({"action": "queued", "id": number, "time": outpost.moment(found["workbench"]["events"][len(events)]["time"], since)})
        board.setdefault("tasks", []).append({"id": number, "title": TITLES[number - 1], "crew": who, "recipe": "fixture", "note": "",
                                              "after": 0, "memory_ref": {}, "state": "queued", "result": {}})
    elif effect == "run":
        assert allowed(want) and [task["state"] for task in board["tasks"]] == ["queued"], board
        # The sample's result does not name who ran it; the task above it does, by identity.
        want = work.after("run", want, found, since)
    elif effect.startswith("place "):
        to = effect.removeprefix("place ")
        assert to in DEPARTMENTS and who not in ledger.get("assignments", {}), effect
        want["afterhours"] = {"assignments": {who: to}, "briefs": {}, "handoffs": {}, "links": []}
    elif effect == "link":
        assert ledger["assignments"].get(who) == "research" and ledger["links"] == [], ledger
        ledger["links"].append(1)
    elif effect == "hand over":
        task = board["tasks"][0]
        assert task["state"] == "done" and ledger["links"] == [1] and ledger["handoffs"] == {} and ledger["assignments"][who] == "research", ledger
        ledger["handoffs"]["1"] = {
            "title": task["title"], "source": "research", "destination": "engineering", "state": "pending", "received_utc": "",
            "revision": digest([1, task["title"], "fixture", who, task["result"]])}
    elif effect == "rename":
        row, = want["custom_crew"]["members"]
        assert row["name"] == NAME, row
        row["name"] = NAME + ADDED
    elif effect == "receive":
        row = ledger["handoffs"]["1"]
        # The handoff was signed over the traveler's identity, so the new name leaves it standing.
        assert row["state"] == "pending" and row["revision"] == digest([1, TITLES[0], "fixture", who, board["tasks"][0]["result"]]), row
        want = work.after("receive", want, found, since)
    elif effect == "cancel":
        task = board["tasks"][-1]
        # Enter went to the first button of a queued task's page. With the permission that is the approval,
        # and the task would have run; without it the page offers no approval, and the first button cancels.
        assert not allowed(want) and task["state"] == "queued", "A queued task is cancelled from where its approval would be only once the permission is gone."
        task["state"] = "cancelled"
        events = board["events"]
        events.append({"action": "cancelled", "id": task["id"], "time": outpost.moment(found["workbench"]["events"][len(events)]["time"], since)})
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    who = traveler(end)
    board, ledger = end["workbench"], end["afterhours"]
    assert end["custom_crew"]["members"] == [{"id": who, "name": NAME + ADDED}], end["custom_crew"]
    assert [(task["crew"], task["state"], bool(task["result"])) for task in board["tasks"]] == [(who, "done", True), (who, "cancelled", False)], board
    assert ledger["assignments"] == {who: "research"} and ledger["links"] == [1] and ledger["handoffs"]["1"]["state"] == "received", ledger
    assert not allowed(end) and [row["enabled"] for row in end["agent_policy"]["audit"]] == [True, False], end["agent_policy"]
    return {"traveler": NAME + ADDED, "tasks": len(board["tasks"]), "finished": 1, "cancelled": 1, "handoff": "research to engineering"}
