"""What the profile must hold after each step of fixtures/packaged-wings.json, worked out here.

Shared by packaged_wings_source_smoke.py, which runs the journey on the source scene, and by the
Linux, Windows and macOS runs of the packaged app. A step names what is done in one wing: `nook`,
the wing and a furnishing, `build`, the wing and a building, `demolish` and
the wing, `fill`, the wing, how far around it and a furnishing, `clear` or `undo`; `after` returns
the whole profile expected then. Only the wings' own three parts may change: opening the page
a building stands for touches no task, colony, workflow or setting.
"""
import copy
import json
from pathlib import Path

from packaged_work_expect import EMPTY

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-wings.json").read_text(encoding="utf-8"))
SEED = "after-hours"
NOOKS, BUILDINGS, BULK = "wing_nooks", "wing_buildings", "wing_bulk"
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


def block(wing, reach):
    """Every wing this near that stands and keeps a nook."""
    cx, cy = map(int, wing.split(","))
    near = [(x, y) for y in range(cy - reach, cy + reach + 1) for x in range(cx - reach, cx + reach + 1)]
    return ["%d,%d" % (x, y) for x, y in near if (x, y) != (0, 0) and (x >= 0 or y >= 1) and not (x in (-2, -1) and y in (1, 2))]


def bulk(nooks, last, effect):
    """The nooks after a change of many of them, and what can be undone then."""
    what, *rest = effect.split(" ")
    if what == "undo":
        assert last and not rest, effect
        changes = {wing: [now, was] for wing, (was, now) in last.items() if nooks.get(wing, "empty") == now}
    elif what == "clear":
        assert nooks and not rest, effect
        changes = {wing: [item, "empty"] for wing, item in nooks.items()}
    else:
        wing, reach, item = rest
        assert what == "fill" and reach in ("1", "2") and item in ITEMS, effect
        changes = {place: [nooks.get(place, "empty"), item] for place in block(wing, int(reach)) if nooks.get(place) != item}
        assert changes, effect
    left = {wing: item for wing, item in {**nooks, **{wing: now for wing, (_was, now) in changes.items()}}.items() if item != "empty"}
    return left, {} if what == "undo" else changes


def after(effect, before, _found, _since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    nooks = want[NOOKS]["seeds"].get(SEED, {}) if want[NOOKS] else {}
    if effect.split(" ")[0] in ("fill", "clear", "undo"):
        left, kept = bulk(nooks, want.get(BULK, {}).get("nooks"), effect)
        want[NOOKS] = {"version": 1, "seeds": {SEED: left} if left else {}}
        want[BULK] = {"seed": SEED, "nooks": kept} if kept else {}
    elif effect.startswith("nook "):
        _what, wing, item = effect.split(" ")
        assert item in ITEMS and nooks.get(wing) != item, effect
        want[NOOKS] = {"version": 1, "seeds": {SEED: {**nooks, wing: item}}}
    else:
        want[BUILDINGS] = {"seed": SEED, "wings": step(want.get(BUILDINGS, {"wings": {}})["wings"], effect)}
    return want


def told(end):
    """What the last line says: the ferns and the two buildings left standing, and no other part touched."""
    assert end[NOOKS] == {"version": 1, "seeds": {SEED: {wing: "plant" for wing in block("1,0", 2)}}} and end[BULK] == {}, end[NOOKS]
    assert end[BUILDINGS] == {"seed": SEED, "wings": {"2,0": "workflow_hall", "1,0": "commons"}}, end[BUILDINGS]
    assert {**{key: value for key, value in end.items() if key not in (BUILDINGS, BULK)}, NOOKS: {}} == EMPTY, sorted(end)
    built = [row["saves"] for part in ("first", "restart") for row in FIXTURE[part] if row.get("saves", "").startswith("build ")]
    return {"built": len(built), "standing": len(end[BUILDINGS]["wings"]), "ferns": len(end[NOOKS]["seeds"][SEED])}
