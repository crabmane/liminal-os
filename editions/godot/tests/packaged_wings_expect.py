"""What the profile must hold after each step of fixtures/packaged-wings.json, worked out here.

Shared by packaged_wings_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names what is done in one wing: `nook`,
the wing and a furnishing, `build`, the wing and a building, or `demolish` and the wing; `after`
returns the whole profile expected then. Only the wings' own two parts may change: opening the page
a building stands for touches no task, colony, workflow or setting.
"""
import copy
import json
from pathlib import Path

from packaged_work_expect import EMPTY

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-wings.json").read_text(encoding="utf-8"))
SEED = "after-hours"
NOOKS, BUILDINGS = "wing_nooks", "wing_buildings"
ITEMS = ("sofa", "plant", "terminal", "lamp")
KINDS = ("command_office", "hr_department", "approval_desk", "server_room", "workflow_hall", "commons")


def step(standing, effect):
    """The buildings by their wing after one is put up or taken down; anything else is an error in the journey."""
    what, wing, *kind = effect.split(" ")
    if what == "demolish":
        assert wing in standing and not kind, effect
        return {place: there for place, there in standing.items() if place != wing}
    assert what == "build" and wing not in standing and len(kind) == 1 and kind[0] in KINDS, effect
    return {**standing, wing: kind[0]}


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    if effect.startswith("nook "):
        _what, wing, item = effect.split(" ")
        nooks = want[NOOKS]["seeds"][SEED] if want[NOOKS] else {}
        assert item in ITEMS and nooks.get(wing) != item, effect
        want[NOOKS] = {"version": 1, "seeds": {SEED: {**nooks, wing: item}}}
    else:
        want[BUILDINGS] = {"seed": SEED, "wings": step(want.get(BUILDINGS, {"wings": {}})["wings"], effect)}
    return want


def told(end):
    """What the last line says: the nook and the two buildings left standing, and no other part touched."""
    assert end[NOOKS] == {"version": 1, "seeds": {SEED: {"1,0": "plant"}}}, end[NOOKS]
    assert end[BUILDINGS] == {"seed": SEED, "wings": {"2,0": "workflow_hall", "1,0": "commons"}}, end[BUILDINGS]
    assert {**{key: value for key, value in end.items() if key != BUILDINGS}, NOOKS: {}} == EMPTY, sorted(end)
    built = [row["saves"] for part in ("first", "restart") for row in FIXTURE[part] if row.get("saves", "").startswith("build ")]
    return {"built": len(built), "standing": len(end[BUILDINGS]["wings"])}
