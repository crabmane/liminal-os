"""A fictional universe with fixtures/packaged-story.json, and what the profile must hold after each step that saves.

Shared by packaged_story_source_smoke.py, which runs the journey on the source scene, and by
packaged_story_linux.py and packaged_story_windows.py, which run it on the packaged apps.

In CROSSROADS a universe gets two characters, and a second one of the same name is refused. One
entry is drafted for one of them, reviewed and approved as canon. After the restart its canon is
branched, the branch's entry is written again for both characters and approved there, and the two
universes are compared. The new version is then brought home, as the original's second revision:
the first one stays, and only the character it was shared with may still look it up.
"""
import copy
import json
from pathlib import Path

from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-story.json").read_text(encoding="utf-8"))
HOME, BRANCH = "tidewater", "ebb"
CAST = ["oren", "mira"]
ENTRY, FIRST, SECOND = "bell", "rings\ntwice", "never\nrings\ntwice"
ALL = ("universe", "oren", "mira", "draft", "canon", "branch", "redraft", "recanon", "home")


def revision(number, body, known_to):
    return {"revision": number, "title": ENTRY, "body": body, "characters": known_to}


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    assert effect in ALL, f"The fixture names a saving this file does not know: {effect}"
    done = ALL.index(effect)
    assert (before is None) == (done == 0) and (done == 0 or want["crossroads"] == worlds(done)), (effect, want["crossroads"])
    want["crossroads"] = worlds(done + 1)
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def worlds(steps):
    """The notebook after the first so many savings."""
    past = set(ALL[:steps])
    home = {"id": 1, "title": HOME, "characters": [{"id": id, "name": name} for id, name in enumerate(CAST, 1) if name in past], "entries": []}
    first, second = revision(1, FIRST, [1]), revision(2, SECOND, [1, 2])
    if "draft" in past:
        home["entries"] = [{"id": 1, "draft": {} if "canon" in past else first, "canon": [first] if "canon" in past else []}]
    if "home" in past:
        home["entries"][0]["canon"].append(second)
    if "branch" not in past:
        return copy.deepcopy({"version": 1, "universes": [home]})
    agreed = 2 if "home" in past else 1  # The revision, here and there, at which the two last said the same.
    branch = {"id": 2, "title": BRANCH, "characters": home["characters"],
              "entries": [{"id": 1, "draft": second if "redraft" in past and "recanon" not in past else {}, "canon": [first, second] if "recanon" in past else [first]}],
              "origin": {"universe": 1, "entries": [{"entry": 1, "at": agreed, "home": 1, "home_at": agreed}]}}
    return copy.deepcopy({"version": 1, "universes": [home, branch]})


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    home, branch = end["crossroads"]["universes"]
    assert [row["body"] for row in home["entries"][0]["canon"]] == [FIRST, SECOND] == [row["body"] for row in branch["entries"][0]["canon"]], "The original or the branch lost a revision."
    assert {**end, "crossroads": {}} == work.EMPTY, "A story changed something outside its notebook."
    return {"universes": 2, "characters": len(home["characters"]), "revisions": sum(len(world["entries"][0]["canon"]) for world in (home, branch)), "refused": 1}
