"""Walk the Passage Gate's generated wings and furnish a nook by keyboard, across restarts.

Every step is a separate desktop process that sends key events to the window: F6, Tab,
Shift+Tab, Enter and the arrow keys. A new profile walks to the Passage Gate, where the
passage hub is shown and drawn, walks one wing east and saves a fern in its nook. After a
restart the walk goes east twice, south, back to the hub, north of it and into the Crew
Neighborhood's slot, and saves nothing. After a restart the Backrooms Sandbox's own button
opens the same wings and the fern is replaced with a reading lamp. After a restart the lamp
is cleared from the floor, and after another the nook is shown as it was left, saving nothing.
Each wing on screen is compared with a second model of the Electron edition's generator,
written below in Python from src/ui/expedition.mjs and not derived from the Godot code: same
open tiles, same district, same count. Only the wings' own section of the profile may change.
The pointer is not used; the furnishing and the district are chosen on their own controls.
No model, no network, no shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
HEADING = "Generated wings \u00b7 the open station past the gate"
SEED = "after-hours"
ITEMS = {"empty": "Empty", "sofa": "Settee", "plant": "Fern", "terminal": "CRT terminal", "lamp": "Reading lamp"}

# The second model: the wing the Electron edition draws for a seed and a place.
MASK = 0xFFFFFFFF
SIZE = 7
DISTRICTS = [("corridor", "Commercial Corridor"), ("tower", "Office Tower"), ("subway", "Subway Station"),
             ("servers", "Server Annex"), ("pool", "Swimming Pool"), ("glasshouse", "Glasshouse Wing"),
             ("store", "Abandoned Department Store"), ("apartments", "Apartments"), ("plaza", "Plaza"),
             ("brutalist", "Brutalist Research Facility")]


def imul(a, b):
    return (a * b) & MASK


def fnv(text):
    n = 0x811C9DC5
    for ch in text:
        n = imul(n ^ ord(ch), 0x01000193)
    return n


def sample(n):
    n &= MASK
    n = imul(n ^ (n >> 16), 0x7FEB352D)
    n = imul(n ^ (n >> 15), 0x846CA68B)
    return n ^ (n >> 16)


def wing(cx, cy, seed=SEED, world="local"):
    base = fnv(json.dumps([world, seed, cx, cy], separators=(",", ":")))

    def wanted(x, y):
        if x == 3 or y == 3:
            return True
        return 0 < x < SIZE - 1 and 0 < y < SIZE - 1 and sample(base + imul(x + y * SIZE, 0x9E3779B1)) % 10 > 2

    grid = [[False] * SIZE for _ in range(SIZE)]
    grid[3][3] = True
    queue = [(3, 3)]
    for x, y in queue:
        for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)):
            a, b = x + dx, y + dy
            if 0 <= a < SIZE and 0 <= b < SIZE and not grid[b][a] and wanted(a, b):
                grid[b][a] = True
                queue.append((a, b))
    pick = sample(base ^ 0x5BD1E995)
    district = ("hidden", "Hidden Zone") if max(abs(cx), abs(cy)) >= 5 and pick % 31 == 0 else DISTRICTS[pick % len(DISTRICTS)]
    rows = ["".join("1" if cell else "0" for cell in row) for row in grid]
    return {"rows": rows, "open": sum(row.count("1") for row in rows), "district": district[0], "name": district[1]}


def exists(cx, cy):
    return abs(cx) <= 4096 and abs(cy) <= 4096 and (cx >= 0 or cy >= 1)


def place(cx, cy):
    if (cx, cy) == (0, 0):
        return "Passage hub"
    parts = []
    if cx:
        parts.append(f"{abs(cx)} {'east' if cx > 0 else 'west'}")
    if cy:
        parts.append(f"{abs(cy)} {'south' if cy > 0 else 'north'}")
    return "Wing " + ", ".join(parts)


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/wings_desktop_stage.gd", "--", "--wings-desktop-stage"]

    def run(env, stage, steps):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=120)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"WINGS_DESKTOP_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        seen = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("WINGS_DESKTOP_SEEN:")]
        assert [step["step"] for step in seen] == steps, [step["step"] for step in seen]
        return {step["step"]: step for step in seen}

    def shown(step, cx, cy, item, furnished):
        """The wing on screen is the one the second model draws there, with this nook."""
        view, labels = step["view"], step["labels"]
        assert labels[0] == HEADING and (view["cx"], view["cy"]) == (cx, cy), step
        want = wing(cx, cy)
        assert view["rows"] == want["rows"] and view["district"] == want["district"] and view["open"] == want["open"], (view, want)
        assert f"{place(cx, cy)} \u00b7 {want['name']} \u00b7 {want['open']} of 49 tiles open, with a gate on each side" in labels, labels
        assert step["decks"] == 1 and view["walks"] == [way for way, (dx, dy) in
            (("north", (0, -1)), ("east", (1, 0)), ("south", (0, 1)), ("west", (-1, 0))) if exists(cx + dx, cy + dy)], step
        assert f"Furnished nooks \u00b7 {furnished} in this seed, {furnished} of 256 in this world" in labels, labels
        assert view["furnished"] == furnished and view["total"] == furnished, view
        if (cx, cy) == (0, 0):
            assert view["hub"] is True and step["chosen"] == "" and "The passage hub keeps no nook." in labels, step
        else:
            assert view["item"] == item and step["chosen"] == ITEMS[item] and f"Nook \u00b7 {ITEMS[item]}" in labels, step

    def without(stored):
        return {key: value for key, value in stored.items() if key != "wing_nooks"}

    with tempfile.TemporaryDirectory(prefix="liminal-wings-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})

        # A new profile: the Passage Gate reached by keyboard, one wing walked, one nook saved.
        assert not list(home.rglob("colony-v1.json"))
        seen = run(env, "furnish", ["hub", "east", "saved"])
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(stage, steps):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            views = run(env, stage, steps)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return views

        shown(seen["hub"], 0, 0, "empty", 0)
        shown(seen["east"], 1, 0, "empty", 0)
        shown(seen["saved"], 1, 0, "plant", 1)
        furnished = read()
        assert furnished["wing_nooks"] == {"version": 1, "seeds": {SEED: {"1,0": "plant"}}}, furnished["wing_nooks"]
        # Two different decks were on screen, so the picture is not one fixed drawing.
        assert seen["hub"]["view"]["rows"] != seen["east"]["view"]["rows"]

        # After a restart: a long walk that saves nothing, and shows the fern where it was left.
        seen = unchanged("walk", ["hub", "east", "east twice", "south-east", "hub again", "north", "neighborhood"])
        shown(seen["hub"], 0, 0, "empty", 1)
        shown(seen["east"], 1, 0, "plant", 1)
        shown(seen["east twice"], 2, 0, "empty", 1)
        shown(seen["south-east"], 2, 1, "empty", 1)
        shown(seen["hub again"], 0, 0, "empty", 1)
        shown(seen["north"], 0, -1, "empty", 1)
        lost = seen["neighborhood"]
        assert lost["view"]["hood"] is True and "rows" not in lost["view"] and lost["decks"] == 0 and lost["chosen"] == "", lost
        assert lost["labels"][0] == HEADING and "Wing 1 west, 1 south \u00b7 Crew Neighborhood" in lost["labels"], lost["labels"]

        # After a restart: the district's own button opens the same wings; the fern becomes a lamp.
        seen = run(env, "district", ["hub", "saved"])
        shown(seen["hub"], 0, 0, "empty", 1)
        shown(seen["saved"], 1, 0, "lamp", 1)
        relit = read()
        assert relit["wing_nooks"] == {"version": 1, "seeds": {SEED: {"1,0": "lamp"}}}, relit["wing_nooks"]
        assert without(relit) == without(furnished)

        # After a restart: the lamp is cleared from the floor.
        seen = run(env, "clear", ["east", "saved"])
        shown(seen["east"], 1, 0, "lamp", 1)
        shown(seen["saved"], 1, 0, "empty", 0)
        cleared = read()
        assert cleared["wing_nooks"] == {"version": 1, "seeds": {}}, cleared["wing_nooks"]
        assert without(cleared) == without(furnished)

        # After a restart: the nook as it was left. Nothing is saved.
        seen = unchanged("kept", ["east"])
        shown(seen["east"], 1, 0, "empty", 0)
    print("GODOT_WINGS_DESKTOP_OK")


if __name__ == "__main__":
    main()
