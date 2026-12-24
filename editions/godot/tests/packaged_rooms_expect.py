"""Two community rooms with fixtures/packaged-rooms.json, and what the profile must hold after each step that saves.

Shared by packaged_rooms_source_smoke.py, which runs the journey on the source scene, and by
packaged_rooms_linux.py and packaged_rooms_windows.py, which run it on the packaged apps.

The two rooms are the application's own examples, whose doors lead to each other. The second one
is updated from a chosen file to a version that requires the first, and an older version is then
refused. After the restart the first room is walked to its door and through it. It cannot be
removed while the second requires it, which must save nothing. The second is copied out as text,
removed, and taken in again from the system's clipboard, and must come back with nothing lost and
nothing added. At the end both are removed, in the order the catalog allows.
"""
import copy
import json
from pathlib import Path

import packaged_chosen_expect as chosen
from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-rooms.json").read_text(encoding="utf-8"))
GLASS, KIOSK = "community-rain-glass", "community-night-kiosk"
FILE = "kiosk.json"


def room(id, title, version, description, accent, dependencies, rows, doors, notice):
    return {"schema": 1,
            "manifest": {"schema": 1, "id": id, "title": title, "version": version, "description": description, "accent": accent, "dependencies": dependencies},
            "layout": {"schema": 3, "id": id, "version": version, "rows": rows, "doors": doors, "notices": {"a": notice}}}


FIRST = room(GLASS, "Rain Glass Pavilion", 1, "A quiet glass walkway beyond a closed food court.", "#79AAB1", {},
             ["############", "#PK1KL..WWW#", "#S....R.WWW#", "#..TB.R..aP#", "#..B..R....#", "#P....R.CC.#", "##.######..#", "#L..B......E", "############"],
             {"1": KIOSK}, "Rain is collected here. Please do not ask from where.")
SECOND = room(KIOSK, "Night Kiosk", 1, "A small shop that keeps its lamp on.", "#B58AC9", {},
              ["#########", "#1.K.L.P#", "#..R....#", "#B.R.TB.#", "#..R..a.#", "#S......E", "#########"],
              {"1": GLASS}, "Back in five minutes. This sign is older than the shop.")
UPDATED = room(KIOSK, "Night Kiosk", 2, "A small shop that has moved its lamp.", "#B58AC9", {GLASS: 1},
               ["#########", "#1a.L.P.#", "#..R....#", "#B.R.TB.#", "#..R....#", "#S......E", "#########"],
               {"1": GLASS}, "Open again. The lamp was in the way.")
FILES = {FILE: json.dumps(UPDATED, indent=2)}


def put(folder):
    return chosen.put(folder, FILES)


remove = chosen.remove


def installed(want, found, bundle):
    """The catalog with this room in it. Only the spelling of its map is read from what was found."""
    id = bundle["manifest"]["id"]
    kept = found["world_layouts"].get(id)
    assert isinstance(kept, str) and json.loads(kept) == bundle["layout"], f"Not the map that was reviewed: {kept}"
    want["world_packages"][id] = {**bundle["manifest"], "accent": bundle["manifest"]["accent"].lower()}
    want["world_layouts"][id] = kept


def removed(want, id):
    del want["world_packages"][id], want["world_layouts"][id]


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    versions = {id: row["version"] for id, row in want["world_packages"].items()}
    needs, bundle, gone = {"glass": ({}, FIRST, None), "kiosk": ({GLASS: 1}, SECOND, None), "update": ({GLASS: 1, KIOSK: 1}, UPDATED, None),
                           "out": ({GLASS: 1, KIOSK: 2}, None, KIOSK), "back": ({GLASS: 1}, UPDATED, None),
                           "again": ({GLASS: 1, KIOSK: 2}, None, KIOSK), "empty": ({GLASS: 1}, None, GLASS)}.get(effect, (None, None, None))
    assert needs is not None, f"The fixture names a saving this file does not know: {effect}"
    assert versions == needs and (before is None) == (effect == "glass"), (effect, versions)
    if bundle:
        installed(want, found, bundle)
    else:
        removed(want, gone)
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["world_packages"] == {} and end["world_layouts"] == {}, "A removed room left something behind."
    kept = json.dumps(end, ensure_ascii=False)
    words = [GLASS, KIOSK, FIRST["manifest"]["title"], UPDATED["layout"]["notices"]["a"], FILE, "/files", "\\files"]
    assert not [word for word in words if word in kept], f"The profile kept something of a removed room, or a path: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    return {"rooms": 2, "copied": sum("copies" in step for step in steps), "pasted": sum(step["key"] == "ctrl+v" for step in steps),
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
