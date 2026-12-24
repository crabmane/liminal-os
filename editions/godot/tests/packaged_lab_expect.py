"""What the profile must hold after each step of fixtures/packaged-lab.json, worked out here.

Shared by packaged_lab_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names the program and what is done with
it; `after` returns the whole profile expected then. A new result's name cannot be known
beforehand: it must be sixteen hexadecimal digits that no result had before it, and is then taken
as found. Only the lab's own part may change, so the task board, the crew and the colony, whose
clock is never started here, stay as they are.
"""
import copy
import json
from pathlib import Path
import re

from packaged_work_expect import EMPTY

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-lab.json").read_text(encoding="utf-8"))
PART = "research_lab"
VERSION = 1


def names(profile):
    """Every result's name in this profile."""
    return {made["id"] for row in profile.get(PART, {}).values() for made in row.values()}


def after(effect, before, found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    what, program = effect.rsplit(" ", 1)
    row = want.setdefault(PART, {}).setdefault(program, {})
    if what == "run":
        name = found[PART][program]["report"]["id"]
        assert re.fullmatch("[0-9a-f]{16}", name) and name not in names(want), name
        row["report"] = {"id": name, "version": VERSION}
    elif what == "keep":
        row["kept"] = dict(row["report"])
    elif what in ("discard", "roll back"):
        del row["report" if what == "discard" else "kept"]
        if not row:
            del want[PART][program]
    else:
        raise AssertionError(effect)
    return want


def told(end):
    """What the last line says: one result left that was run and not kept, and no other part touched."""
    lab = end[PART]
    assert list(lab) == ["memory"] and list(lab["memory"]) == ["report"], lab
    assert {key: value for key, value in end.items() if key != PART} == EMPTY, sorted(end)
    return {"results": 1, "kept": 0}
