"""What the profile must hold after each step of fixtures/packaged-silent.json, worked out here,
and the one request the app may send while it goes through them.

Shared by packaged_silent_source_smoke.py, which runs the journey on the source scene, and by
packaged_silent_linux.py and packaged_silent_windows.py, which run it on the packaged apps. A
step names what it saves, if anything; `after` returns the whole profile expected then, not
only the section that changed.

No model server is running at first. A task for June is approved: it must end as failed, with
the sentence that names Ollama, says that nothing was sent and says what to do. A chat message
to June is approved: only the attempt is counted, and no turn is saved. Then model_stand_in.py
is started, and the message is approved again from the box it was kept in, which no key fills a
second time; so the stand-in must be sent the first message's exact words.

The note, the task, the chat turn and the request are packaged_handoff_expect.py's.
"""
import calendar
import copy
import json
from pathlib import Path
import time

from model_stand_in import COUNTS, reply
import packaged_handoff_expect as handoff
from packaged_handoff_expect import CHAT, WHO, answered, counted  # noqa: F401 (answered is the callers' name)
import packaged_somnia_expect as outpost
from packaged_upgrade import exact

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-silent.json").read_text(encoding="utf-8"))
SAID = "Nothing answered at Ollama · local, so nothing was sent. Start it, then ask again."
SENDS = ("ask",)  # The two approvals before it reach nobody.
POSTS = handoff.POSTS[1:]


def failed(raw):
    """Whether the saved bytes have the task as failed, and not still as running."""
    try:
        return json.loads(raw)["workbench"]["tasks"][0]["state"] == "failed"
    except (TypeError, ValueError, LookupError):
        return False  # No file, one being replaced, or no task in it.


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet).
    `found` is the profile as saved now; only its new times are read, and checked."""
    if effect in ("note", "queue"):
        return handoff.after(effect, before, found, since)
    want = copy.deepcopy(before)
    if effect == "lose the task":
        task, = want["workbench"]["tasks"]
        assert task["state"] == "queued", task
        task.update(state="failed", result={"error": SAID})
        rows = want["workbench"]["events"]
        for action in ("model dispatch started", "failed"):
            rows.append({"action": action, "id": 1, "time": outpost.moment(found["workbench"]["events"][len(rows)]["time"], since)})
        counted(want, found, since)["attempts"] += 1
    elif effect in ("lose the message", "ask"):
        # Either way only the attempt is saved: no message, and no turn.
        assert not want["crew_chat"], want["crew_chat"]
        counted(want, found, since)["attempts"] += 1
    elif effect == "answer":
        want["crew_chat"] = {WHO: [{"prompt": CHAT, "model": handoff.MODEL, "provider": "ollama", "answer": reply(CHAT),
                                    "at": outpost.moment(found["crew_chat"][WHO][0]["at"], since)}]}
        cell = counted(want, found, since)
        assert cell["reported"] == 0, cell
        cell.update(reported=1, **COUNTS)
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


LONGEST = 8  # Seconds an approval may take to say that nothing answered: the app's own five, and room for a slow machine.


class Alone:
    """What this journey adds to a desk: an approval that nothing answers, and the model being started."""
    silence = 8  # Seconds given to a refused connection that leaves no trace on disk.
    fails = None  # What the step in hand loses for want of a model: "task", "message" or nothing.

    def send(self, step):
        self.fails = step.get("fails")
        if "late" in step:
            self.waiting = False
            self.model.start()
        else:
            super().send(step)

    def wait(self, done):
        super().wait(done)
        if self.fails == "task":
            super().wait(lambda: failed(self.saved()))
        elif self.fails:
            time.sleep(self.silence)  # That the message was lost is only on the screen; the attempt was saved before.


def tried(events):
    """How many seconds the app kept trying before it saved the task as failed, from its own two times. A person may not be left waiting."""
    start, end = (calendar.timegm(time.strptime(row["time"], "%Y-%m-%dT%H:%M:%S"))
                  for action in ("model dispatch started", "failed") for row in events if row["action"] == action)
    assert 0 <= end - start <= LONGEST, f"The app tried for {end - start} seconds."
    return end - start


def told(end, stand_in):
    """What the finished journey must have left and sent, and the few words printed about it."""
    assert stand_in.posts == POSTS and not stand_in.others, f"The app sent something else: {stand_in.posts} {stand_in.others}"
    task, = end["workbench"]["tasks"]
    assert (task["state"], task["result"]) == ("failed", {"error": SAID}), task
    assert [turn["prompt"] for turn in end["crew_chat"][WHO]] == [CHAT], end["crew_chat"]
    # Every approval is an attempt, whether anybody was there or not; only the answered one has token counts.
    spent = [cells["ollama"] for cells in end["model_usage"]["days"].values()]
    figures = {name: sum(cell[name] for cell in spent) for name in ("attempts", "reported", "input", "output")}
    assert figures == {"attempts": 3, "reported": 1, **COUNTS}, figures
    return {"approved": figures["attempts"], "reached": len(POSTS), "failed_tasks": 1, "answered": 1,
            "tried_seconds": tried(end["workbench"]["events"])}
