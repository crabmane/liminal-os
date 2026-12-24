"""What the profile must hold after each step of fixtures/packaged-staff.json, worked out here.

Shared by packaged_staff_source_smoke.py, which runs the journey on the source scene, and by
packaged_staff_linux.py and packaged_work_windows.py, which run it on the packaged apps. A step
names what it saves, if anything; `after` returns the whole profile expected then, not only
the section that changed.

The journey's sub-agent is hired by the user in the HR Department. The app gives it an
identity of its own at random, and a second random mark, its revision, that is drawn again
at every firing and rehire. Both are taken as found, checked for their shape, and the
identity is required unchanged from then on, while a revision may never be one the staff
file has carried before. The rules the app keeps are kept here too, and a fixture that asks
against them is refused before the app is asked anything: nothing is allowed, queued or run
for a sub-agent who is off staff or has not been allowed the offline sample, a firing takes
the permission and cancels the queued work and touches nothing finished or travelled, and a
rehire gives back the place on staff and nothing else. Times cannot be known beforehand:
each must lie between the moments the caller gives, and is then taken as found. A ride's
times are the device clock's readings, and a ride is due twelve seconds after it starts. The
first ride is cancelled before it is due. The second, boarded after the rehire, is left alone,
and the app must save its arrival by itself: no sooner than the ride was due, at the stop the
ticket named, in one more line of the travel log. The log's times never go backwards.
The first run's result is packaged_work_expect.py's.
"""
import copy
import json
from pathlib import Path
import re
import time

import packaged_somnia_expect as outpost
import packaged_work_expect as work
from packaged_work_expect import PROFILE, check_beside, differences, digest  # noqa: F401 (the callers' names)

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-staff.json").read_text(encoding="utf-8"))
NAME, LEAD = "wren", "Kit"
# In the order they are queued. The third is typed after the rehire, before the permission is given again.
TITLES = ("dusk", "dawn", "moon", "tide")
# The crew list's first name, where three Down presses come round to when the sub-agent is not on the list.
FIRST = "June"
QUEUES = ("queue", "queue again", "queue round", "queue last")
LEGACY_CONTROLS = ("ollama", "claude", "openai", "lmstudio", "archive_context", "offline_fixture", "local_model", "local_worker")
CONTROLS = LEGACY_CONTROLS + ("magnitude",)
SAMPLE = "offline_fixture"
# Whether the app that fires writes what it took away into the permissions change log. This one must.
# packaged_upgrade_*.py hand part of the journey to a build from before it did, and say so here.
LOGGED = True
STOP = "eternal-transit"
RIDE_SECONDS = 12.0
# An arrival is saved by the app's one-second clock, so it may be this much later than due.
LATE = 10.0
HOME = {"world": "mall", "ride": {}}
RIDERS = ("you", "june", "kit", "moss")


def mark(value):
    """An identity or a revision, in the one shape the app draws."""
    assert isinstance(value, str) and re.fullmatch(r"crew-[0-9a-f]{32}", value), value
    return value


def member(profile):
    """The one staff file, as the roster saves it."""
    row, = profile["custom_crew"]["members"]
    return row


def allowed(profile):
    """Whether the sub-agent may queue and run the offline sample now."""
    row = member(profile)
    return row["active"] and profile["agent_policy"].get("rules", {}).get(row["id"], {}).get(SAMPLE) is True


def reading(value, since):
    """A device clock's reading taken during the run."""
    assert isinstance(value, (int, float)) and not isinstance(value, bool) and since - 1 <= value <= time.time() + 1, value
    return value


def after(effect, before, found, since, *, legacy=False):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times, identity and revisions are read, and checked."""
    if effect == "hire":
        assert before is None, "The sub-agent is hired before anything else is saved."
        want = copy.deepcopy(work.EMPTY)
        row, = found["custom_crew"]["members"]
        # A staff file: a name, an identity, a lead, on staff, and a first revision that is the identity. No permission.
        want["custom_crew"] = {"version": 1, "members": [{"id": mark(row["id"]), "name": NAME, "lead": LEAD, "active": True, "revision": row["id"]}]}
        return want
    want = copy.deepcopy(before)
    row = member(want)
    who = row["id"]
    board, policy = want["workbench"], want["agent_policy"]
    if effect in ("allow", "allow again"):
        assert row["active"] and not allowed(want) and who not in policy.get("rules", {}), "The switch is turned on for a sub-agent on staff who has none."
        assert len(policy.get("audit", [])) == {"allow": 0, "allow again": 1 + LOGGED}[effect], effect
        # Every switch is written out, the sample's alone on; nothing here opens a model or a worker.
        policy.setdefault("rules", {})[who] = {key: key == SAMPLE for key in (LEGACY_CONTROLS if legacy else CONTROLS)}
        log = policy.setdefault("audit", [])
        log.append({"agent": who, "permission": SAMPLE, "enabled": True,
                    "utc": outpost.moment(found["agent_policy"]["audit"][len(log)]["utc"], since)})
    elif effect in QUEUES:
        number = len(board.get("tasks", [])) + 1
        assert number == QUEUES.index(effect) + 1, effect
        if effect == "queue round":
            # The same three Down presses that reached the sub-agent come round to the list's first name,
            # because a rehired sub-agent has no permission and so is not on the list.
            assert row["active"] and not allowed(want), "The list is gone round only while the rehired sub-agent has no permission."
            crew = FIRST
        else:
            assert allowed(want), "Nothing is queued for a sub-agent without the permission."
            crew = who
        board.setdefault("paused", False)
        board["next"] = number + 1
        events = board.setdefault("events", [])
        events.append({"action": "queued", "id": number, "time": outpost.moment(found["workbench"]["events"][len(events)]["time"], since)})
        board.setdefault("tasks", []).append({"id": number, "title": TITLES[number - 1], "crew": crew, "recipe": "fixture", "note": "",
                                              "after": 0, "memory_ref": {}, "state": "queued", "result": {}})
    elif effect == "run":
        assert allowed(want) and [task["state"] for task in board["tasks"]] == ["queued"], board
        # The sample's result does not name who ran it; the task above it does, by identity.
        want = work.after("run", want, found, since)
    elif effect in ("board", "board again"):
        assert row["active"], "Only a sub-agent on staff is sent to the train here."
        ride = found["multiverse"]["visitors"][who]["ride"]
        left = reading(ride["started"], since)
        assert isinstance(ride["arrives"], (int, float)) and abs(ride["arrives"] - left - RIDE_SECONDS) < 0.01, ride
        aboard = {"world": "mall", "ride": {"to": STOP, "started": left, "arrives": ride["arrives"]}}
        line = {"rider": who, "name": "departed", "world": "mall", "at": left}
        if effect == "board":
            assert want["multiverse"] == {}, "The sub-agent boards first from a travel record nobody has written."
            # The record is written whole the first time: the four who were always there, at the mall, and the rider.
            want["multiverse"] = {"schema": 1, "sites": {},
                                  "visitors": {**{rider: copy.deepcopy(HOME) for rider in RIDERS}, who: aboard}, "log": [line]}
        else:
            travel = want["multiverse"]
            assert travel["visitors"][who] == HOME and [past["name"] for past in travel["log"]] == ["departed", "cancelled"], \
                "The second ride is boarded at the mall, after the first was cancelled."
            # A staff file's first revision is its identity, so another one means the firing and the rehire are behind it.
            assert row["revision"] != who and allowed(want), "The second ride is boarded after the rehire, once the sample is allowed again."
            assert left >= travel["log"][-1]["at"], "The travel log's times never go backwards."
            travel["visitors"][who] = aboard
            travel["log"].append(line)
    elif effect == "arrive":
        travel = want["multiverse"]
        ride = travel["visitors"][who]["ride"]
        assert ride and [past["name"] for past in travel["log"]] == ["departed", "cancelled", "departed"], "Only the second ride arrives, while it is under way."
        at = reading(found["multiverse"]["log"][len(travel["log"])]["at"], since)
        rode = at - ride["started"]
        assert RIDE_SECONDS - 0.1 <= rode <= RIDE_SECONDS + LATE, f"Arrived {rode:.2f} s after boarding; a ride takes {RIDE_SECONDS:g} s."
        # The rider steps off at the stop the ticket named, and nobody else moves.
        travel["visitors"][who] = {"world": ride["to"], "ride": {}}
        travel["log"].append({"rider": who, "name": "arrived", "world": ride["to"], "at": at})
    elif effect == "stay":
        travel = want["multiverse"]
        ride = travel["visitors"][who]["ride"]
        assert ride, "A ride is cancelled only while it is under way."
        at = reading(found["multiverse"]["log"][len(travel["log"])]["at"], since)
        assert 0 <= at - ride["started"] < RIDE_SECONDS, f"Cancelled {at - ride['started']:.2f} s after boarding; the train is due at {RIDE_SECONDS:g} s."
        travel["visitors"][who] = copy.deepcopy(HOME)
        travel["log"].append({"rider": who, "name": "cancelled", "world": "mall", "at": at})
    elif effect in ("fire", "rehire"):
        firing = effect == "fire"
        assert row["active"] is firing, f"Only a sub-agent {'on' if firing else 'off'} staff is {'fired' if firing else 'rehired'}."
        assert not any(task["state"] == "running" for task in board.get("tasks", [])), board
        assert want["multiverse"]["visitors"][who] == HOME, "The staff file is changed with the sub-agent off the train."
        drawn = mark(member(found)["revision"])
        assert drawn not in (who, row["revision"]), "A new revision is one the staff file has not carried."
        row.update(active=not firing, revision=drawn)
        if firing:
            # The permission goes with the place on staff, and the change log says so.
            assert policy["rules"].pop(who)[SAMPLE], policy
            log = policy["audit"]
            if LOGGED:
                log.append({"agent": who, "permission": SAMPLE, "enabled": False,
                            "utc": outpost.moment(found["agent_policy"]["audit"][len(log)]["utc"], since)})
            events = board["events"]
            for task in board["tasks"]:
                if task["crew"] == who and task["state"] == "queued":
                    task["state"] = "cancelled"
                    events.append({"action": "cancelled", "id": task["id"],
                                   "time": outpost.moment(found["workbench"]["events"][len(events)]["time"], since)})
            assert events[-1]["action"] == "cancelled", "The journey fires a sub-agent who has work queued."
        else:
            # Nothing comes back with the place on staff: no permission, and the cancelled work stays closed.
            assert who not in policy["rules"], policy
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    row = member(end)
    who = mark(row["id"])
    board, travel = end["workbench"], end["multiverse"]
    assert (row["name"], row["lead"], row["active"]) == (NAME, LEAD, True) and mark(row["revision"]) != who and len(row) == 5, row
    assert [(task["crew"], task["state"], bool(task["result"])) for task in board["tasks"]] == [
        (who, "done", True), (who, "cancelled", False), (FIRST, "queued", False), (who, "queued", False)], board
    assert allowed(end) and [(line["agent"], line["enabled"]) for line in end["agent_policy"]["audit"]] == [
        (who, True), *([(who, False)] if LOGGED else []), (who, True)], end["agent_policy"]
    assert travel["visitors"] == {**{rider: HOME for rider in RIDERS}, who: {"world": STOP, "ride": {}}}, travel
    assert [(line["rider"], line["name"], line["world"]) for line in travel["log"]] == [
        (who, "departed", "mall"), (who, "cancelled", "mall"), (who, "departed", "mall"), (who, "arrived", STOP)], travel
    return {"sub_agent": NAME, "lead": LEAD, "tasks": len(board["tasks"]), "finished": 1, "cancelled": 1, "queued": 2,
            "rides_cancelled": 1, "rides_finished": 1, "at": STOP}
