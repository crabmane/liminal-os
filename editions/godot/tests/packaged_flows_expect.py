"""What the profile must hold after each step of fixtures/packaged-flows.json, worked out here.

Shared by packaged_flows_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names what is done on the page of the
workflows, as `save` with the letters typed after the recipe's name, `revise` with a recipe and the
kind of step added to it, `run` with a recipe and a sample, `approve` or `decline` with a run, or
`clear` with `checks` or `recipes`; `after` returns the whole profile expected then. Only the parts
of the workflows and of the sample checks may change. A run keeps what was run, the check it made
and the decision, never what a step came to. The one file saved beside the profile must be the
draft of the approved run, which `report` gives.
"""
import copy
import json
from pathlib import Path

import packaged_guides_expect as guides
import packaged_nights_expect as nights
from packaged_work_expect import EMPTY

KIND = "workflow-draft-report/workflow-1-handoff-draft.md"
FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-flows.json").read_text(encoding="utf-8"))
PART = "guide_flows"
START = {"last": 0, "recipes": [], "runs": []}
NAME = "Documentation handoff"
TEMPLATE = [{"id": "check-links", "kind": "check", "after": []}, {"id": "verify-patch", "kind": "verify", "after": ["check-links"]},
            {"id": "review-scope", "kind": "inspect", "after": ["check-links"]}, {"id": "owner-review", "kind": "review", "after": ["verify-patch", "review-scope"]},
            {"id": "handoff-draft", "kind": "draft", "after": ["owner-review"]}, {"id": "outbox", "kind": "collect", "after": ["handoff-draft"]}]


def ordered(steps):
    """The steps as they are saved: each after all it waits for."""
    by, order = {row["id"]: row for row in steps}, []

    def visit(name):
        for earlier in by[name]["after"]:
            visit(earlier)
        if by[name] not in order:
            order.append(by[name])
    for row in steps:
        visit(row["id"])
    return order


def waits(row):
    """Whether a run waits for the review: exactly one guide fits, and nothing was decided."""
    return row["decision"] is None and len(guides.FITS[row["sample"]]) == 1


def step(now, checks, effect):
    """The workflows and the sample checks after a step that saves; any other step is an error in the journey."""
    now, checks = copy.deepcopy(now), copy.deepcopy(checks)
    what, *rest = effect.split(" ")
    if what == "save":
        now["recipes"].append({"parent": None, "name": NAME + rest[0], "steps": copy.deepcopy(TEMPLATE)})
    elif what == "revise":
        number, kind = int(rest[0]), rest[1]
        new = copy.deepcopy(now["recipes"][number - 1])
        assert kind == "inspect" and all(row["id"] != kind for row in new["steps"]), effect
        new["steps"].append({"id": kind, "kind": kind, "after": ["check-links"]})
        next(row for row in new["steps"] if row["kind"] == "review")["after"].append(kind)
        now["recipes"].append({"parent": number, "name": new["name"], "steps": ordered(new["steps"])})
    elif what == "run":
        recipe, sample = int(rest[0]), rest[1]
        assert 1 <= recipe <= len(now["recipes"]), effect
        checks = guides.step(checks, f"run {sample}")
        now["last"] = int(now["last"]) + 1
        now["runs"].append({"id": now["last"], "recipe": recipe, "sample": sample, "digest": nights.digest(sample), "check": len(checks["checks"]), "decision": None})
    elif what in ("approve", "decline"):
        [row] = [row for row in now["runs"] if row["id"] == int(rest[0]) and waits(row)]
        row["decision"] = {"approve": "approved", "decline": "declined"}[what]
    else:
        assert what == "clear" and rest in (["checks"], ["recipes"]), effect
        if rest == ["checks"]:
            checks = guides.step(checks, "clear")
        else:
            assert now["recipes"], effect
            now["recipes"] = []
        now["runs"] = []
    return now, checks


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    now, checks = step(want.get(PART, START), want.get(guides.PART, guides.START), effect)
    want[PART] = now
    if checks != want.get(guides.PART, guides.START):
        want[guides.PART] = checks
    return want


def report(_profile=None):
    """The whole text of the saved draft: of run 1, whose sample has one link and is check 1."""
    return "\n".join(["# Documentation handoff", "", "Draft for human review. No changes were applied.", "", "- Verified receipt #1",
                      "- Broken documentation links before: 1", "- Links verified in the proposed copy: 1", "- Review approval recorded in workflow #1", ""])


def told(end):
    """What the last line says: no recipe, run or check left, numbers not used twice, and no other part touched."""
    assert end[PART] == {"last": 3, "recipes": [], "runs": []} and end[guides.PART] == guides.START, (end[PART], end[guides.PART])
    assert {key: value for key, value in end.items() if key not in (PART, guides.PART)} == EMPTY, sorted(end)
    return {"recipes": 2, "runs": 3, "drafts": 1}
