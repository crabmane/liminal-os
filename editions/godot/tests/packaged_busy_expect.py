"""What the profile must hold after each step of fixtures/packaged-busy.json, worked out here,
and the exact requests the app may send while it goes through them.

Shared by packaged_busy_source_smoke.py, which runs the journey on the source scene, and by
packaged_busy_linux.py and packaged_busy_windows.py, which run it on the packaged apps. A step
names what it saves, if anything; `after` returns the whole profile expected then, not only
the section that changed.

A sub-agent is hired and allowed chats and tasks with a model. Firing them is asked for twice
while a request of theirs is out, once for a task and once for a chat message, and the app must
refuse both: those two steps save nothing, so the caller requires the profile byte for byte as
it was, with the sub-agent on staff, their permissions on and the request still counted as an
attempt without an answer. The app refuses both in the same words, because it looks for an open
request before it looks at the board, and it shows the page where that request can be cancelled.
The task's answer then comes and is saved as any other. The chat message is cancelled, and its
answer, which comes later all the same, must change nothing. Only then are they fired, which
takes their permissions and leaves the finished task.

The hiring is packaged_staff_expect.py's, the permissions, the task and the attempts are
packaged_traveler_expect.py's, and the model is model_stand_in.py.
"""
import copy
import json
from pathlib import Path

from model_stand_in import COUNTS, reply
from packaged_staff_expect import LEAD, NAME, mark, member
import packaged_somnia_expect as outpost
import packaged_staff_expect as staff
from packaged_traveler_expect import CHATS, PROMPTS, TITLES, answered, body  # noqa: F401 (answered is the callers' name)
import packaged_traveler_expect as traveler
from packaged_upgrade import exact

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-busy.json").read_text(encoding="utf-8"))
CHAT, PROMPT, TITLE = CHATS[0], PROMPTS[1], TITLES[0]
ANSWERS = ("finish",)  # What the app saves by itself when an answer comes.
SENDS = ("dispatch", "ask")
POSTS = [("/api/chat", [], body(prompt)) for prompt in (PROMPT, CHAT)]
SHARED = ("allow ollama", "allow local_model", "queue", "dispatch", "finish", "ask")


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times and random numbers are read, and checked."""
    if effect == "hire":
        want = staff.after(effect, before, found, since)
    elif effect in SHARED:
        assert member(before)["active"], "Nothing is allowed, queued or sent for a sub-agent off staff."
        want = traveler.worked_out(effect, before, found, since)
    elif effect == "fire":
        want = copy.deepcopy(before)
        row = member(want)
        assert row["active"] and not any(task["state"] in ("queued", "running") for task in want["workbench"]["tasks"]), want["workbench"]
        drawn = mark(member(found)["revision"])
        assert drawn not in (row["id"], row["revision"]), "A new revision is one the staff file has not carried."
        row.update(active=False, revision=drawn)
        # The permissions go with the place on staff, and the change log has a line for each that was on.
        gone, log = want["agent_policy"]["rules"].pop(row["id"]), want["agent_policy"]["audit"]
        for key in staff.CONTROLS:
            if gone[key]:
                log.append({"agent": row["id"], "permission": key, "enabled": False,
                            "utc": outpost.moment(found["agent_policy"]["audit"][len(log)]["utc"], since)})
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


class Late:
    """The two steps this journey adds to a desk: a refusal, and an answer nobody waits for any more."""

    def send(self, step):
        if "late" not in step:
            super().send(step)
            return
        self.waiting = False
        over = len(self.model.over)
        self.model.answer()
        self.wait(lambda: len(self.model.over) > over)
        self.need(len(self.model.over) == over + 1, "The stand-in had no late answer to give, a fault of the rehearsal and not of the app.")

    def take(self, number, step):
        if "refused" in step:
            self.need(len(self.model.posts) == len(self.model.over) + 1, "No request was out when the firing was asked for.")
        super().take(number, step)
        if "refused" in step:
            self.shot(step["name"])
            self.need(len(self.model.posts) == len(self.model.over) + 1, "The request ended while the firing was asked for.")


def told(end, stand_in):
    """What the finished journey must have left and sent, and the few words printed about it."""
    row = member(end)
    assert stand_in.posts == POSTS and not stand_in.others, f"The app sent something else: {stand_in.posts} {stand_in.others}"
    assert (row["name"], row["lead"], row["active"]) == (NAME, LEAD, False) and end["agent_policy"]["rules"] == {}, (row, end["agent_policy"])
    task, = end["workbench"]["tasks"]
    assert (task["crew"], task["title"], task["state"], task["result"]["answer"]) == (row["id"], TITLE, "done", reply(PROMPT)), task
    assert end["crew_chat"] == {}, end["crew_chat"]
    # Both requests were counted when they went out; the cancelled one never got its token counts.
    spent = [cells["ollama"] for cells in end["model_usage"]["days"].values()]
    figures = {name: sum(cell[name] for cell in spent) for name in ("attempts", "reported", "input", "output")}
    assert figures == {"attempts": 2, "reported": 1, **COUNTS}, figures
    refusals = [step["refused"] for part in ("first", "restart") for step in FIXTURE[part] if "refused" in step]
    return {"sub_agent": NAME, "requests": len(POSTS), "refused": refusals, "finished": 1, "cancelled": 1, "fired": 1}
