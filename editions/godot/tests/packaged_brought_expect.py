"""What is written and what is brought in with fixtures/packaged-brought.json, and what the profile
must hold after each step that saves.

Shared by packaged_brought_source_smoke.py, which runs the journey on the source scene, and by
packaged_brought_linux.py and packaged_brought_windows.py, which run it on the packaged apps.

Two texts are written by keyboard: an observation at one of SOMNIA's sites, which gets another line
after the restart, and a brief for one of AFTERHOURS' departments. Two files are chosen: crew.json, a
crew file as the Electron edition writes it, and lamp.json, a community room. Each is first given
to the wrong page, which must refuse it with nothing saved. Of the two people in the crew file
one is taken in, by name and ID only. The room's file is deleted after its review and before the
approval, so what is installed must be the text that was reviewed.
"""
import copy
import json
from pathlib import Path

import packaged_chosen_expect as chosen
from packaged_staff_expect import HOME, RIDERS
from packaged_upgrade import exact
import packaged_work_expect as work

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-brought.json").read_text(encoding="utf-8"))
CREW, ROOM = "crew.json", "lamp.json"
SITE, OBSERVED, LATER = "quiet-stack", "fog\nlamps", "dawn\nfog\nlamps"
DEPARTMENT, BRIEF = "research", "check\nsources"
PEOPLE = [{"id": "3f1c2b7a-5d44-4e6b-9a10-c0ffee156001", "name": "Wren", "profession": "Sound engineer"},
          {"id": "8a02d9e1-0b3c-4f57-8c21-5eab1e0d4412", "name": "Odo Vale", "profession": "Night archivist"}]
TAKEN = PEOPLE[1]
PLACE = "community-lamp-pier"
MANIFEST = {"schema": 1, "id": PLACE, "title": "Lamp Pier", "version": 1, "description": "A short pier with one lamp.", "accent": "#E0B080", "dependencies": {}}
NOTICE = "The lamp is for late boats."
LAYOUT = {"schema": 3, "id": PLACE, "version": 1, "rows": ["#######", "#Sa.LB#", "#.....E", "#######"], "doors": {}, "notices": {"a": NOTICE}}
FILES = {
    CREW: json.dumps({"format": "liminal-identity/1", "edition": "electron", "exportedAt": "2026-12-20T18:30:00.000Z", "identities": PEOPLE}, indent=2),
    ROOM: json.dumps({"schema": 1, "manifest": MANIFEST, "layout": LAYOUT}, indent=2),
}


def put(folder):
    return chosen.put(folder, FILES)


remove = chosen.remove


def here(person):
    """The ID this edition gives somebody from the Electron edition."""
    return "crew-" + person["id"].replace("-", "")


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet). `found` is the
    profile as saved now; only the spelling of the room's map is read from it, and what it says is checked."""
    want = copy.deepcopy(work.EMPTY if before is None else before)
    if effect == "observation":
        assert before is None, "The observation is the first thing saved."
        want["multiverse"] = {"schema": 1, "visitors": {rider: copy.deepcopy(HOME) for rider in RIDERS}, "log": [], "sites": {SITE: OBSERVED}}
    elif effect == "brief":
        assert want["multiverse"] and want["afterhours"] == {}, want["afterhours"]
        want["afterhours"] = {"assignments": {}, "briefs": {DEPARTMENT: BRIEF}, "handoffs": {}, "links": []}
    elif effect == "traveler":
        assert want["afterhours"] and want["custom_crew"] == {}, want["custom_crew"]
        want["custom_crew"] = {"version": 1, "members": [{"id": here(TAKEN), "name": TAKEN["name"]}]}
    elif effect == "room":
        assert want["custom_crew"] and want["world_packages"] == {}, want["world_packages"]
        kept = found["world_layouts"].get(PLACE)
        assert isinstance(kept, str) and json.loads(kept) == LAYOUT, f"Not the map that was reviewed: {kept}"
        want["world_packages"] = {PLACE: {**MANIFEST, "accent": MANIFEST["accent"].lower()}}
        want["world_layouts"] = {PLACE: kept}
    elif effect == "later":
        assert want["world_layouts"] and want["multiverse"]["sites"] == {SITE: OBSERVED}, want["multiverse"]
        want["multiverse"]["sites"][SITE] = LATER
        want["multiverse"]["visitors"][here(TAKEN)] = copy.deepcopy(HOME)  # The travel record is written again, now with everyone on the roster.
    else:
        raise AssertionError(f"The fixture names a saving this file does not know: {effect}")
    # Python takes 1 for true; the app does not.
    assert found != want or exact(found) == exact(want), "A true or false was saved as a number."
    return want


def told(end):
    """What the finished journey must have left, and the few words printed about it."""
    assert end["multiverse"]["sites"] == {SITE: LATER} and end["afterhours"]["briefs"] == {DEPARTMENT: BRIEF}, "What was written is not what is kept."
    assert end["agent_policy"] == {} and end["crew_memory"] == {}, "Somebody taken in from a file got a permission or a memory."
    kept = json.dumps(end, ensure_ascii=False)
    words = [PEOPLE[0]["name"], here(PEOPLE[0]), *(row["profession"] for row in PEOPLE), *(row["id"] for row in PEOPLE), "liminal-identity", "exportedAt", CREW, ROOM, "/files", "\\files"]
    assert not [word for word in words if word in kept], f"The profile kept more of a chosen file than was approved, or a path: {kept}"
    steps = [step for part in ("first", "restart") for step in FIXTURE[part]]
    return {"written": 2, "taken_in": len(end["custom_crew"]["members"]), "rooms": len(end["world_layouts"]), "refused": 2,
            "chosen": sum(step["key"] == "choose" for step in steps), "cancelled": sum(step["key"] == "cancel" for step in steps)}
