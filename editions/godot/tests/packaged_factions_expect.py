"""What the profile must hold after each step of fixtures/packaged-factions.json, worked out here.

Shared by packaged_factions_source_smoke.py, which runs the journey on the source scene, and by
the Linux, Windows and macOS runs of the packaged app. The colony's rules with factions are
written here a second time, from the Electron edition's (src/core/colony.js) and not from the
app's code; test_packaged_factions_expect.py holds this model to fixtures/factions-parity.json,
which is what Electron works out. How many ticks were owed depends on when a key was pressed, so
that number is taken from the colony found, and must fit its clock; everything else is worked
out from it. The task board, the crew and the rest of the profile may not change.
"""
import copy
import json
from pathlib import Path
import re
import time

import colony_desktop_smoke as plain
from colony_desktop_smoke import KEEP, NAMES, ORDER, ROLE_JOB, clamp, draw, fresh
from packaged_work_expect import EMPTY

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-factions.json").read_text(encoding="utf-8"))
COLONY, FACTIONS = "colony_sim", "colony_factions"
TICK = 30.0
FIRST = [{"id": "lantern", "name": "Lantern Guild", "motto": "We keep the lights on."},
         {"id": "tidewater", "name": "Tidewater Circle", "motto": "Slow water carves stone."},
         {"id": "choir", "name": "Static Choir", "motto": "Every signal is a song."}]
MOTTOS = {"ember": "glow"}


def pair(a, b):
    return "|".join(sorted((a, b)))


def stands(factions, a, b):
    return 0.0 if a == b else factions["relations"].get(pair(a, b), 0.0)


def bump(factions, a, b, by):
    if a != b:
        factions["relations"][pair(a, b)] = float(clamp(stands(factions, a, b) + by, -100, 100))


def step(colony, factions, working=(), drawn=None):
    """One tick of a colony with factions: duties and jobs, upkeep, company, then at most one event."""
    tick, crew, stock, of = colony["tick"], colony["crew"], colony["stock"], factions["members"]
    chance, roll, pick = drawn or (draw(tick, 0), draw(tick, 1), draw(tick, 2))
    names = {row["id"]: row["name"] for row in factions["list"]}
    said, together = [], []
    for i in ORDER:
        c = crew[i]
        if i in working:
            c["duty"], c["energy"], c["social"] = "work", c["energy"] - 3, c["social"] - 1
            continue
        c["duty"] = ("rest" if c["energy"] < (90 if c["duty"] == "rest" else 25) else "socialize" if c["social"] < 25
                     else "wander" if c["mood"] < 15 else "job")
        if c["duty"] == "rest":
            c["energy"] += 8
        elif c["duty"] == "socialize":
            c["social"], c["mood"] = c["social"] + 10, c["mood"] + 1
            together.append(i)
        elif c["duty"] == "wander":
            c["mood"], c["energy"] = c["mood"] + 4, c["energy"] - 1
        else:
            c["energy"], c["social"] = c["energy"] - 2, c["social"] - 1
            job = ROLE_JOB[i] if c["job"] == "auto" else c["job"]
            made = {"hydroponics": ("rations", 3), "generator": ("power", 4), "workshop": ("parts", 1)}.get(job)
            if made:
                stock[made[0]] += made[1]
            else:
                for o in ORDER:
                    crew[o]["mood"] += of[o] == of[i]
    for a, b in zip(together, together[1:]):
        bump(factions, of[a], of[b], 1)
    stock["rations"] -= 1.5
    stock["power"] -= 1.5 + sum(i in working for i in ORDER)
    for i in ORDER:
        c, others = crew[i], [of[o] for o in ORDER if o != i]
        strangers = [o for o in others if o != of[i]]
        c["mood"] += len(strangers) < len(others)
        if strangers:
            c["mood"] += clamp(sum(stands(factions, of[i], o) for o in strangers) / len(strangers) / 50, -1, 1)
        c["mood"] -= 3 * (stock["rations"] <= 0) + 2 * (stock["power"] <= 0)
        c["energy"] -= stock["power"] <= 0
        c["mood"] -= 2 * (c["energy"] < 15) + (c["social"] < 15)
        c["social"] -= 1
    if chance < 0.06:
        met = [key.split("|") for key in sorted(factions["relations"]) if set(key.split("|")) <= set(of.values())]
        sour = [two for two in met if stands(factions, *two) < 0]
        warm = [two for two in met if stands(factions, *two) >= 30]
        if roll < 0.25:
            stock["rations"], stock["parts"] = stock["rations"] + 15, stock["parts"] + 2
            said.append("A supply drop docked: rations and spare parts.")
        elif roll < 0.4:
            stock["power"] -= 10
            said.append("A power surge tripped the breakers.")
        elif roll < 0.55 and stock["parts"] >= 2:
            stock["parts"] -= 2
            said.append("A pump broke down; spare parts fixed it.")
        elif roll < 0.55:
            stock["power"] -= 15
            for i in ORDER:
                crew[i]["mood"] -= 3
            said.append("A pump broke down and there were no parts to fix it.")
        elif roll < 0.75:
            who = ORDER[int(pick * 3)]
            crew[who]["mood"] += 15
            said.append(NAMES[who] + " had a burst of inspiration.")
        elif warm or (sour and roll < 0.9):
            among, by, lift, did = (sour, -5, -4, "quarreled in the commons") if sour and roll < 0.9 else (warm, 5, 3, "shared a meal")
            two = among[int(pick * len(among))]
            bump(factions, *two, by)
            for i in ORDER:
                crew[i]["mood"] += lift * (of[i] in two)
            said.append(f"{names[two[0]]} and {names[two[1]]} {did}.")
    for i in ORDER:
        for need in ("energy", "mood", "social"):
            crew[i][need] = float(clamp(crew[i][need], 0, 100))
    for kind in stock:
        stock[kind] = float(clamp(stock[kind], 0, 999))
    colony["tick"] = tick + 1
    tell(colony, *said)


def tell(colony, *said):
    colony["events"] = (colony["events"] + [{"tick": colony["tick"], "text": text} for text in said])[-KEEP:]


def near(want, found):
    """`want` with the found number in place of each that differs by a rounding only."""
    if isinstance(want, dict) and isinstance(found, dict):
        return {key: near(value, found.get(key)) for key, value in want.items()}
    if isinstance(want, list) and isinstance(found, list) and len(want) == len(found):
        return [near(*two) for two in zip(want, found)]
    if type(want) in (int, float) and type(found) in (int, float) and abs(want - found) < 1e-6:
        return found
    return want


def settle(want, found):
    """Runs the ticks the app ran before this step. Their number must be the one its clock gives."""
    colony = want[COLONY]
    ticks = found[COLONY]["tick"] - colony["tick"]
    assert ticks == int(ticks) and 0 <= ticks <= 20, ticks
    at = colony["at"] + TICK * ticks
    assert abs(found[COLONY]["at"] - at) < 1e-3 and -1 < time.time() - at, (at, found[COLONY]["at"], time.time())
    for _ in range(int(ticks)):
        if want.get(FACTIONS):
            step(colony, want[FACTIONS])
        else:
            plain.step(colony)
    colony["at"] = found[COLONY]["at"]
    return int(ticks)


def after(effect, before, found, since):
    """The whole profile after `effect`, from the one before it (None: no file yet)."""
    want = copy.deepcopy(EMPTY if before is None else before)
    what, *of = effect.split()
    if what == "start":
        at = found[COLONY]["at"]
        assert since - 1 <= at <= time.time() + 1, (since, at)
        want[COLONY] = fresh(at)
        return near(want, found)
    if what == "form":
        settle(want, found)
        want[FACTIONS] = {"version": 1, "list": copy.deepcopy(FIRST), "members": {"june": "choir", "kit": "lantern", "moss": "tidewater"},
                          "relations": {"choir|lantern": -10.0, "choir|tidewater": 0.0, "lantern|tidewater": 10.0}}
        return near(want, found)
    settle(want, found)
    colony, factions = want[COLONY], want[FACTIONS]
    if what == "join":
        factions["members"][of[0]] = next(row["id"] for row in factions["list"] if of[1] in (row["id"], row["name"]))
    elif what == "feast":
        assert colony["stock"]["rations"] >= 10, colony["stock"]
        colony["stock"]["rations"] -= 10
        bump(factions, *of, 15)
        names = {row["id"]: row["name"] for row in factions["list"]}
        tell(colony, f"You hosted a truce feast for {names[min(of)]} and {names[max(of)]}.")
    elif what == "found":
        new = found[FACTIONS]["list"][-1]["id"]
        assert re.fullmatch("f-[0-9a-f]{8}", new), new
        for row in factions["list"]:
            factions["relations"][pair(new, row["id"])] = 0.0
        factions["list"].append({"id": new, "name": of[0], "motto": MOTTOS[of[0]]})
        tell(colony, f"A new faction formed: {of[0]}.")
    else:
        raise AssertionError(effect)
    return near(want, found)


def told(end):
    """What the last line says: the factions, who is in the new one, and no other part touched."""
    factions, colony = end[FACTIONS], end[COLONY]
    new = factions["list"][-1]
    assert new["name"] == "ember" and factions["members"]["june"] == new["id"] and colony["tick"] >= 1, end
    rest = {key: value for key, value in end.items() if key not in (COLONY, FACTIONS)}
    assert rest == {key: value for key, value in EMPTY.items() if key != COLONY}, sorted(rest)
    return {"factions": len(factions["list"]), "ticks": int(colony["tick"])}
