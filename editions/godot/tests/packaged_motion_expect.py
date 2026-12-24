"""What the profile must hold after each step of fixtures/packaged-motion.json, worked out here.

Shared by packaged_motion_source_smoke.py, which runs the journey on the source scene, and
packaged_motion_windows.py, which runs it on the packaged app. The app saves nothing by
following the computer. A person who wants motion on a computer that is set to reduce it is
known by `full_motion`, a part no new profile has; a person who wants less motion on any
computer by `reduce_motion`, which every profile has. So the first press of each run saves
one or the other, by what the app had heard from the computer.
"""
import copy
import json
from pathlib import Path

from packaged_work_expect import EMPTY

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-motion.json").read_text(encoding="utf-8"))
ASKED = {"first": True, "restart": False}  # Whether the computer is set to reduce motion in each run.
EFFECTS = {"full motion": ("full_motion", True), "follow": ("full_motion", False),
           "less motion": ("reduce_motion", True), "motion again": ("reduce_motion", False)}


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    part, value = EFFECTS[effect]
    want[part] = value
    return want


def told(end):
    return {"full_motion": end["full_motion"], "reduce_motion": end["reduce_motion"]}
