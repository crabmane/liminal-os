"""What the profile must hold after each step of fixtures/packaged-guides.json, worked out here.

Shared by packaged_guides_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names what is done on the page of the
sample guide checks, as `run` with a sample, `choose` with a check and a guide, or `clear`;
`after` returns the whole profile expected then. Only the checks' own part may change: which
sample was checked and which guide was chosen, never what a check found. The one file saved beside
the profile must be the patch of the chosen guide, which `report` gives.
"""
import copy
import json
from pathlib import Path

from packaged_work_expect import EMPTY

KIND = "guide-patch-report/closing-shift.patch"
FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-guides.json").read_text(encoding="utf-8"))
PART = "guide_checks"
START = {"checks": []}
# Each sample and the guides that fit it: a choice can be made only where there are several.
FITS = {"single": ["docs/getting-started.md"], "two": ["docs/getting-started.md", "docs/quick-start.md"], "varied": ["docs/orientation.md"]}


def step(part, effect):
    """The checks after a step that saves; any other step is an error in the journey."""
    what, *rest = effect.split(" ")
    if what == "clear":
        assert not rest and part["checks"], effect
        return copy.deepcopy(START)
    new = {"id": len(part["checks"]) + 1, "sample": rest[0], "parent": None, "choice": None}
    if what == "choose":
        number, guide = int(rest[0]), rest[1]
        asked = part["checks"][number - 1]
        assert asked["parent"] is None and guide in FITS[asked["sample"]] and len(FITS[asked["sample"]]) > 1, effect
        assert all(row["parent"] != number for row in part["checks"]), effect
        new.update(sample=asked["sample"], parent=number, choice=guide)
    else:
        assert what == "run" and rest[0] in FITS, effect
    return {"checks": [*part["checks"], new]}


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    want[PART] = step(want.get(PART, START), effect)
    return want


def report(_profile=None):
    """The whole text of the saved patch, which Git must be able to apply to the sample's README."""
    chosen = FITS["two"][1]
    lines = ["diff --git a/README.md b/README.md", "--- a/README.md", "+++ b/README.md", "@@ -3,2 +3,2 @@", " The service desk opens at 11.",
             "-[Opening checklist](docs/start.md)", f"+[Opening checklist]({chosen})"]
    return "\n".join(lines) + "\n"


def told(end):
    """What the last line says: no check left, and no other part touched."""
    assert end[PART] == START, end[PART]
    assert {key: value for key, value in end.items() if key != PART} == EMPTY, sorted(end)
    return {"samples": len(FITS), "patches": 1}
