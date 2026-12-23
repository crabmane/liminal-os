"""What the profile must hold after each step of fixtures/packaged-life.json, worked out here.

Shared by packaged_life_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names what is chosen in the crew's
story: `offer` and two of the crew, `choose` and two of the crew with a part and what it becomes,
or `forget` and two of the crew; `after` returns the whole profile expected then. Only the story's
own part may change: the task board, the crew and the colony, whose clock is never started here,
stay as they are.
"""
import copy
import json
from pathlib import Path

from packaged_work_expect import EMPTY

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-life.json").read_text(encoding="utf-8"))
PART = "crew_life"
STARTERS = ("june", "kit", "moss")
BECOMES = {"scene": ("watched", "skipped"), "decoration": ("placed", "stored"), "bench": ("held", "skipped")}


def step(bonds, effect):
    """The friendships after a choice that changes them; any other choice is an error in the journey."""
    what, a, b, *rest = effect.split(" ")
    assert a in STARTERS and b in STARTERS and a < b, effect
    held = [row for row in bonds if (row["a"], row["b"]) == (a, b)]
    if what == "offer":
        assert not held and not rest, effect
        return [*bonds, {"a": a, "b": b, "scene": "offered", "decoration": "offered", "bench": "offered"}]
    assert len(held) == 1, effect
    if what == "forget":
        assert not rest, effect
        return [row for row in bonds if row is not held[0]]
    assert what == "choose" and len(rest) == 2, effect
    part, to = rest
    assert to in BECOMES[part] and held[0][part] != to, effect
    return [{**row, part: to} if row is held[0] else row for row in bonds]


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    want[PART] = {"bonds": step(want.get(PART, {"bonds": []})["bonds"], effect)}
    return want


def told(end):
    """What the last line says: every friendship forgotten, and no other part touched."""
    assert end[PART] == {"bonds": []}, end[PART]
    assert {key: value for key, value in end.items() if key != PART} == EMPTY, sorted(end)
    offered = [step["saves"].split(" ")[1:] for part in ("first", "restart") for step in FIXTURE[part] if step.get("saves", "").startswith("offer ")]
    return {"friendships": len(offered), "kept": 0}
