"""Start, tend and catch up the Greenhouse colony simulation by keyboard, across restarts.

Every step is a separate desktop process that sends key events to the window: F6, Tab,
Shift+Tab, Enter and the arrow keys. The colony's clock is set by each step, so the ticks
owed are known. A new profile walks to the Greenhouse, where the colony is shown as it would
start, and starts its clock. After a restart June is given Hydroponics. After a restart twelve
ticks later the Botanical District's own button opens the same colony, which shows twelve
ticks owed and saves nothing. After a restart the owed ticks are run from the floor, and
after another the colony is shown as it was left, saving nothing.
What is saved is compared with a second model of the same rules, written below in Python and
not derived from the app's code: same starting stock and needs, same duties, jobs, upkeep and
seeded events. Only the colony's own section of the profile may change.
The pointer is not used; the job and the district are chosen on their own controls.
No model, no network, no shell and no user file.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
T0 = 1800000000.0
HEADING = "Colony simulation \u00b7 a game, not real work"
IDLE = "No ticks are owed. One is owed every 30 seconds, and at most 120 are caught up after an absence."

# The second model. One tick: duties and jobs, upkeep, moods, then at most one seeded event.
ORDER = ["june", "kit", "moss"]
NAMES = {"june": "June", "kit": "Kit", "moss": "Moss"}
ROLE_JOB = {"june": "archive", "kit": "workshop", "moss": "generator"}
KEEP = 12

def fresh(at=0.0):
    return {"version": 1, "tick": 0, "at": at, "stock": {"rations": 40.0, "power": 40.0, "parts": 6.0},
            "crew": {i: {"energy": 80.0, "mood": 60.0, "social": 60.0, "duty": "job", "job": "auto"} for i in ORDER},
            "events": []}

def draw(tick, n):
    return int(hashlib.sha256(f"colony-sim-v1:{tick}:{n}".encode()).hexdigest()[:8], 16) / 4294967296.0

def clamp(v, lo, hi):
    return min(hi, max(lo, v))

def step(d, working=()):
    tick, crew, stock = d["tick"], d["crew"], d["stock"]
    said = []
    for i in ORDER:
        c = crew[i]
        if i in working:
            c["duty"] = "work"; c["energy"] -= 3; c["social"] -= 1
            continue
        if c["duty"] == "rest" and c["energy"] < 90: pass
        elif c["energy"] < 25: c["duty"] = "rest"
        elif c["social"] < 25: c["duty"] = "socialize"
        elif c["mood"] < 15: c["duty"] = "wander"
        else: c["duty"] = "job"
        if c["duty"] == "rest": c["energy"] += 8
        elif c["duty"] == "socialize": c["social"] += 10; c["mood"] += 1
        elif c["duty"] == "wander": c["mood"] += 4; c["energy"] -= 1
        else:
            c["energy"] -= 2; c["social"] -= 1
            job = ROLE_JOB[i] if c["job"] == "auto" else c["job"]
            if job == "hydroponics": stock["rations"] += 3
            elif job == "generator": stock["power"] += 4
            elif job == "workshop": stock["parts"] += 1
            else:
                for o in ORDER: crew[o]["mood"] += 1
    stock["rations"] -= 0.5 * len(ORDER)
    stock["power"] -= 0.5 * len(ORDER) + len([i for i in ORDER if i in working])
    for i in ORDER:
        c = crew[i]
        c["mood"] += 1
        if stock["rations"] <= 0: c["mood"] -= 3
        if stock["power"] <= 0: c["mood"] -= 2; c["energy"] -= 1
        if c["energy"] < 15: c["mood"] -= 2
        if c["social"] < 15: c["mood"] -= 1
        c["social"] -= 1
    if draw(tick, 0) < 0.06:
        roll = draw(tick, 1)
        if roll < 0.25:
            stock["rations"] += 15; stock["parts"] += 2; said.append("A supply drop docked: rations and spare parts.")
        elif roll < 0.4:
            stock["power"] -= 10; said.append("A power surge tripped the breakers.")
        elif roll < 0.55:
            if stock["parts"] >= 2:
                stock["parts"] -= 2; said.append("A pump broke down; spare parts fixed it.")
            else:
                stock["power"] -= 15
                for i in ORDER: crew[i]["mood"] -= 3
                said.append("A pump broke down and there were no parts to fix it.")
        elif roll < 0.75:
            who = ORDER[min(len(ORDER) - 1, int(draw(tick, 2) * len(ORDER)))]
            crew[who]["mood"] += 15; said.append(NAMES[who] + " had a burst of inspiration.")
    for i in ORDER:
        for n in ("energy", "mood", "social"): crew[i][n] = float(clamp(crew[i][n], 0, 100))
    for k in stock: stock[k] = float(clamp(stock[k], 0, 999))
    d["tick"] = tick + 1
    for text in said: d["events"].append({"tick": d["tick"], "text": text})
    d["events"] = d["events"][-KEEP:]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/colony_desktop_stage.gd", "--", "--colony-desktop-stage"]

    def run(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=90)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"COLONY_DESKTOP_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        seen = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("COLONY_DESKTOP_SEEN:")]
        assert len(seen) == 1, seen
        return seen[0]

    def without(stored):
        return {key: value for key, value in stored.items() if key != "colony_sim"}

    def shown(view, expected):
        """The colony on screen is the expected one: tick, stock, needs, duties and jobs."""
        assert view["started"] is True and view["tick"] == expected["tick"], view
        assert view["stock"] == expected["stock"], (view["stock"], expected["stock"])
        rows = {row["id"]: {key: row[key] for key in ("energy", "mood", "social", "duty", "job")} for row in view["crew"]}
        assert rows == expected["crew"], (rows, expected["crew"])
        assert view["events"] == expected["events"], (view["events"], expected["events"])

    with tempfile.TemporaryDirectory(prefix="liminal-colony-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})

        # A new profile: the Greenhouse reached by keyboard, and the colony's clock started.
        assert not list(home.rglob("colony-v1.json"))
        seen = run(env, "start")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            view = run(env, stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return view

        expected = fresh(T0)
        started = read()
        assert started["colony_sim"] == expected, started["colony_sim"]
        shown(seen["view"], expected)
        assert seen["view"]["owed"] == 0 and IDLE in seen["labels"], seen

        # After a restart: June is given Hydroponics. No tick is owed, so none is run.
        seen = run(env, "job")
        expected["crew"]["june"]["job"] = "hydroponics"
        tended = read()
        assert tended["colony_sim"] == expected, tended["colony_sim"]
        assert without(tended) == without(started)
        shown(seen["view"], expected)

        # After a restart twelve ticks later: the district's button shows what is owed. Nothing is saved.
        seen = unchanged("owed")
        assert seen["labels"][0] == HEADING and seen["view"]["owed"] == 12 and seen["view"]["dropped"] == 0, seen
        shown(seen["view"], expected)

        # After a restart: the owed ticks are run from the floor, and match the second model.
        seen = run(env, "run")
        for _ in range(12):
            step(expected)
        expected["at"] = T0 + 12 * 30
        caught_up = read()
        assert caught_up["colony_sim"] == expected, (caught_up["colony_sim"], expected)
        assert expected["stock"] == {"rations": 58.0, "power": 70.0, "parts": 18.0}, expected["stock"]
        assert without(caught_up) == without(started)
        shown(seen["view"], expected)
        assert seen["view"]["owed"] == 0, seen["view"]

        # After a restart: the colony as it was left. Nothing is saved.
        seen = unchanged("kept")
        shown(seen["view"], expected)
        assert seen["labels"][0] == HEADING and IDLE in seen["labels"], seen["labels"]
        assert "Tick 12 \u00b7 Rations 58 \u00b7 Power 70 \u00b7 Parts 18" in seen["labels"], seen["labels"]
    print("GODOT_COLONY_DESKTOP_OK")


if __name__ == "__main__":
    main()
