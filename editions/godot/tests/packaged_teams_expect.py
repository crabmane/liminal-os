"""What the profile must hold after each step of fixtures/packaged-teams.json, and what the saved report must say, worked out here.

Shared by packaged_teams_source_smoke.py, which runs the journey on the source scene, and by
packaged_teams_linux.py, packaged_teams_windows.py and packaged_journeys_macos.py, which run it
on the packaged apps. A step names what it saves, if anything; `after` returns the whole profile
expected then, not only the section that changed.

Two sub-agents are hired, and one is moved under the other. The app draws each identity at random
once, and a revision of the staff file at every change of its lead, its original lead or its place
on staff. Those are taken as found and checked for their shape, and a revision must be one the
file did not carry before. Everything else is worked out: who stands under whom, whose files a
change touches, and every figure of the report, which is counted here from the profile alone.
"""
import copy
import json
from pathlib import Path

import packaged_somnia_expect as outpost
from packaged_staff_expect import CONTROLS, SAMPLE, mark
import packaged_work_expect as work
from packaged_work_expect import PROFILE, check_beside, differences  # noqa: F401 (the callers' names)

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-teams.json").read_text(encoding="utf-8"))
KIND = "teams-report/teams-report.json"
CREW = ("June", "Kit", "Moss")
STATES = ("queued", "running", "done", "failed", "cancelled")
TITLES = ("dusk", "dawn")
COVERAGE = ("A task counts for whoever has it now. A team inside another team is counted in both, so add up only the teams of June, Kit and Moss "
            "and the last row. Chats are not tasks and are not here, nor are tasks that were cleared off the board.")
EXPENSES = "unavailable: this app sees token counts, not prices or bills"


def staff(profile, name):
    """The one staff file with this name."""
    row, = [row for row in profile["custom_crew"].get("members", []) if row["name"] == name]
    return row


def who(profile, name):
    """How the profile writes somebody: the original crew by name, a sub-agent by identity."""
    return name if name in CREW else staff(profile, name)["id"]


def leads(profile):
    """Who each sub-agent on staff reports to, by identity."""
    under = profile.get("crew_teams", {}).get("under", {})
    return {row["id"]: under[row["id"]]["lead"] if row["id"] in under else row["lead"]
            for row in profile["custom_crew"].get("members", []) if row["active"]}


def top(chart, one):
    """The original crew member at the head of somebody's team."""
    while one in chart:
        one = chart[one]
    return one


def rewrite(want, chart, touched, found):
    """The staff files and the teams for these leads. A file that was touched, or whose original lead is another now, gets a new revision."""
    drawn = {row["id"]: row["revision"] for row in found["custom_crew"]["members"]}
    under = {}
    for row in want["custom_crew"]["members"]:
        one = row["id"]
        first = top(chart, one) if one in chart else row["lead"]
        if one in touched or first != row["lead"]:
            assert mark(drawn[one]) not in (one, row["revision"]), "A new revision is one the staff file did not carry before."
            row.update(lead=first, revision=drawn[one])
        if one in chart and chart[one] not in CREW:
            under[one] = {"lead": chart[one], "revision": row["revision"]}
    # A profile that never had such a team has no section for one; once there, it stays, empty or not.
    if under or "crew_teams" in want:
        want["crew_teams"] = {"version": 1, "under": under}


def allowed(profile, one):
    """Whether somebody may have the offline sample. The original crew may from the start."""
    return one in CREW or one in leads(profile) and profile["agent_policy"].get("rules", {}).get(one, {}).get(SAMPLE) is True


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times, identities and revisions are read, and checked."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    what, name, *to = effect.split(" ")
    board, policy = want["workbench"], want["agent_policy"]

    def event(action, number):
        events = board.setdefault("events", [])
        events.append({"action": action, "id": number, "time": outpost.moment(found["workbench"]["events"][len(events)]["time"], since)})

    if what == "hire":
        lead, = to
        members = want["custom_crew"].setdefault("members", [])
        want["custom_crew"].setdefault("version", 1)
        assert lead in CREW and name not in [row["name"] for row in members], effect
        one = mark(found["custom_crew"]["members"][len(members)]["id"])
        assert one not in [row["id"] for row in members], "Two sub-agents have one identity."
        # A staff file's first revision is its identity. No permission comes with it.
        members.append({"id": one, "name": name, "lead": lead, "active": True, "revision": one})
    elif what == "move":
        chart, one = leads(want), who(want, name)
        lead = who(want, *to)
        assert one in chart and (lead in CREW or lead in chart) and chart[one] != lead, effect
        chart[one] = lead
        assert one != lead and top({key: value for key, value in chart.items() if key != one}, lead) != one, "Nobody reports to their own team."
        rewrite(want, chart, (one,), found)
    elif what == "allow":
        one = who(want, name)
        assert not to and one in leads(want) and one not in policy.get("rules", {}), effect
        policy.setdefault("rules", {})[one] = {key: key == SAMPLE for key in CONTROLS}
        log = policy.setdefault("audit", [])
        log.append({"agent": one, "permission": SAMPLE, "enabled": True, "utc": outpost.moment(found["agent_policy"]["audit"][len(log)]["utc"], since)})
    elif what == "queue":
        one, number = who(want, *to), len(board.get("tasks", [])) + 1
        assert allowed(want, one) and name == TITLES[number - 1], effect
        board.setdefault("paused", False)
        board["next"] = number + 1
        event("queued", number)
        board.setdefault("tasks", []).append({"id": number, "title": name, "crew": one, "recipe": "fixture", "note": "", "after": 0,
                                              "memory_ref": {}, "state": "queued", "result": {}})
    elif what == "hand":
        one, number = who(want, *to), TITLES.index(name) + 1
        task = board["tasks"][number - 1]
        assert task["state"] == "queued" and leads(want).get(one) == task["crew"] and allowed(want, one), effect
        # The owner changes and the last one is written down. Nothing runs.
        task["handed"] = [*task.get("handed", []), task["crew"]]
        task["crew"] = one
        event("handed down", number)
    elif what == "run":
        assert not to and [task["title"] for task in board["tasks"]] == [name] and board["tasks"][0]["state"] == "queued", effect
        assert allowed(want, board["tasks"][0]["crew"]), effect
        # packaged_work_expect.py's own run, whose finished line is the second there and the last here.
        events = board["events"]
        board["events"] = events[:1]
        want = work.after("run", want, {**found, "workbench": {**found["workbench"], "events": [None, found["workbench"]["events"][len(events)]]}}, since)
        want["workbench"]["events"] = [*events, want["workbench"]["events"][1]]
    elif what == "fire":
        chart, one = leads(want), who(want, name)
        assert not to and one in chart and not any(task["state"] == "running" for task in board["tasks"]), effect
        above, team = chart.pop(one), [other for other, lead in chart.items() if lead == one]
        assert team, "The journey fires somebody who leads a team."
        chart.update(dict.fromkeys(team, above))
        staff(want, name)["active"] = False
        rewrite(want, chart, (one, *team), found)
        # The permission goes with the place on staff, as the change log says, and so does the work still queued.
        # What others did stays.
        if policy["rules"].pop(one)[SAMPLE]:
            log = policy["audit"]
            log.append({"agent": one, "permission": SAMPLE, "enabled": False, "utc": outpost.moment(found["agent_policy"]["audit"][len(log)]["utc"], since)})
        for task in board["tasks"]:
            if task["crew"] == one and task["state"] == "queued":
                task["state"] = "cancelled"
                event("cancelled", task["id"])
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    return want


def figures(profile, crew):
    """What a group has on the task board. The journey has no model task, so nothing is measured."""
    tasks = profile["workbench"].get("tasks", [])
    assert all(task["recipe"] == "fixture" for task in tasks), tasks
    return {"tasks": {state: sum(task["crew"] in crew and task["state"] == state for task in tasks) for state in STATES},
            "handed_to_others": sum(task["crew"] not in crew and any(owner in crew for owner in task.get("handed", [])) for task in tasks),
            "completed_model_tasks": {"completed": 0, "with_usage": 0, "without_usage": 0, "providers": {}}}


def report(profile):
    """The whole text of the team report this profile must give."""
    chart = leads(profile)
    names = {row["id"]: f"{row['name']} · {row['id'][-8:]}" for row in profile["custom_crew"]["members"]}

    def everybody(head):
        return [head, *(one for below in chart if chart[below] == head for one in everybody(below))]

    teams = [{"lead": names.get(head, head), "reports_to": names.get(chart[head], chart[head]) if head in chart else "",
              "lead_work": figures(profile, [head]),
              "members": [{"name": names[one], "work": figures(profile, [one])} for one in chart if chart[one] == head],
              "people": len(everybody(head)), "whole_team": figures(profile, everybody(head))}
             for head in [*CREW, *(one for one in chart if one in chart.values())]]
    owners = {owner for task in profile["workbench"]["tasks"] for owner in [task["crew"], *task.get("handed", [])]}
    return json.dumps({"version": 1, "scope": "whole local task board", "teams": teams,
                       "in_no_team": figures(profile, owners - set(CREW) - set(chart)), "coverage": COVERAGE, "expenses": EXPENSES},
                      indent=2, sort_keys=True, ensure_ascii=False)


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    finch, wren = staff(end, "finch"), staff(end, "wren")
    assert (finch["active"], wren["active"], leads(end), end["crew_teams"]) == (False, True, {wren["id"]: "Moss"}, {"version": 1, "under": {}}), end["custom_crew"]
    assert [(task["title"], task["crew"], task["state"], task.get("handed")) for task in end["workbench"]["tasks"]] == [
        ("dusk", wren["id"], "done", ["June", finch["id"]]), ("dawn", finch["id"], "cancelled", None)], end["workbench"]
    assert list(end["agent_policy"]["rules"]) == [wren["id"]], end["agent_policy"]
    said = json.loads(report(end))
    counted = {team["lead"]: (team["people"], team["whole_team"]["tasks"]["done"], team["lead_work"]["handed_to_others"]) for team in said["teams"]}
    assert counted == {"June": (1, 0, 1), "Kit": (1, 0, 0), "Moss": (2, 1, 0)}, counted
    assert (said["in_no_team"]["tasks"]["cancelled"], said["in_no_team"]["handed_to_others"]) == (1, 1), said
    assert not [title for title in TITLES if title in report(end)], "The report holds the title of a task."
    return {"hired": 2, "fired": 1, "moves": 2, "handed_down": 2, "finished": 1, "cancelled": 1, "teams": len(said["teams"]), "reports": 1}
