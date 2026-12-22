"""Let made-up days pass at the SOMNIA outpost and prove that no real work moves with them.

One disposable profile holds real project work: a finished offline sample linked to a
department, a second one queued behind it, and two planned rooms. Every step is a separate
desktop process that opens the made-up outpost life and presses its buttons.

The driver works out each day itself: the rooms' order from the seed and the day, what they
use and make, and which go without. The whole page, buttons included, and the saved record
must match it. One step uses real key and pointer events and watches the page for a second
after each, so a day or a task that came later on its own would show.
Each day may change its own section of the profile, and add no file; the task board, the
collaboration board and the AFTERHOURS report read in the same process stay as they were.
Then a real task is run, and the made-up day stays as it was. A listener on the model
address must hear nothing. Another outpost does not inherit the routine and replaces it only
when asked. A record this build cannot read whole is refused and left as saved.
No model, no network beyond a loopback listener, no shell and no user file.
"""
import copy
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
SEED, OTHER = "glass tide", "night shift"  # Between them, all eight kinds of room.
SUPPLIES = {"tea": "Moon tea", "oil": "Lamp oil", "thread": "Fog thread"}
USES = {"housing": "tea", "commons": "tea", "archive": "oil", "lab": "oil", "studio": "thread"}
MAKES = {"greenhouse": "tea", "workshop": "oil", "lookout": "thread"}
LINES = {"housing": "The beds are aired and the kettle is filled.",
         "commons": "Cups are set out under the slow clouds.",
         "archive": "Last night's dreams are read by lamplight and shelved.",
         "greenhouse": "The moon tea is watered and picked.",
         "lab": "A lamp is lit beside every sleeping instrument.",
         "studio": "Another hand's width of the long tapestry is woven.",
         "workshop": "Lamp oil is pressed and strained.",
         "lookout": "Fog is combed from the railings and wound into thread."}
GATHER = [f"[Gather {name.lower()} and let a day pass]" for name in SUPPLIES.values()]
BACK = "[Back to Field Station]"
REPLACE = "[Replace it with this outpost's first day]"
READ_ONLY = "Read-only: this window read the routine when it started; another window may have changed it since."
INFO = ("A story about this outpost, not a record of work. No crew member, task, clock or model is behind it, "
        "and nothing here counts toward your projects. A day passes only when you ask.")


def fresh(seed):
    return {"version": 1, "seed": seed, "day": 0, "gathered": "", "stock": dict.fromkeys(SUPPLIES, 3), "quiet": []}


def order(seed, day, types):
    def rank(kind):
        text = json.dumps(["somnia-life-v1", seed, day, kind], separators=(",", ":"), ensure_ascii=False)
        return hashlib.sha256(text.encode()).hexdigest()
    return sorted(types, key=rank)


def after(life, gather, types):
    life = copy.deepcopy(life)
    stock = life["stock"]
    life.update(day=life["day"] + 1, gathered=gather, quiet=[])
    stock[gather] = min(12, stock[gather] + 3)
    for kind in order(life["seed"], life["day"], types):
        if kind in MAKES:
            stock[MAKES[kind]] = min(12, stock[MAKES[kind]] + 2)
        elif stock[USES[kind]]:
            stock[USES[kind]] -= 1
        else:
            life["quiet"].append(kind)
    return life


def screen(life, rooms):
    lines = [f"Day {life['day']}" if life["day"] else "Before the first day"]
    lines += [f"{name}: {life['stock'][key]} of 12" for key, name in SUPPLIES.items()] + GATHER
    if life["day"]:
        lines.append(f"Gathered that morning: {SUPPLIES[life['gathered']].lower()}.")
        lines += [f"{rooms[kind]} · " + (f"Quiet today: no {SUPPLIES[USES[kind]].lower()}." if kind in life["quiet"] else LINES[kind])
                  for kind in order(life["seed"], life["day"], rooms)]
    return lines + [BACK]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script"]

    # Binding the fixed model address fails safely if an actual daemon is already running.
    with socket.create_server(("127.0.0.1", 11434)) as models, tempfile.TemporaryDirectory(prefix="liminal-somnia-life-") as tmp:
        models.setblocking(False)
        env = dict(os.environ, **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})

        def desktop(*stage):
            result = subprocess.run(engine + ["res://tests/somnia_life_stage.gd", "--", "--somnia-life-stage", *stage],
                                    env=env, capture_output=True, text=True, timeout=40)
            logs = result.stdout.splitlines() + result.stderr.splitlines()
            assert result.returncode == 0 and "SOMNIA_LIFE_OK:" + stage[0] in logs, result.stdout + result.stderr
            assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr
            seen, = [line for line in logs if line.startswith("SOMNIA_LIFE_SEEN:")]
            seen = json.loads(seen.split(":", 1)[1])
            assert seen["info"] == INFO, seen["info"]
            return seen

        def read():
            return json.loads(profile.read_bytes())

        def files():
            """Everything beside the profile, except the engine's own logs."""
            return sorted(str(path) for path in profile.parent.rglob("*") if path.relative_to(profile.parent).parts[0] != "logs")

        def step(section, *stage):
            """Run one stage; only this section of the profile may change, and no file may appear."""
            before, beside = read(), files()
            seen, now = desktop(*stage), read()
            assert files() == beside, set(files()) ^ set(beside)
            assert now.pop(section) != before.pop(section), stage
            assert now == before, stage
            return seen

        def unchanged(*stage):
            before, stamp, beside = profile.read_bytes(), profile.stat().st_mtime_ns, files()
            seen = desktop(*stage)
            assert files() == beside, set(files()) ^ set(beside)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage[0]} changed the profile"
            return seen

        # A new profile: the first day is offered and looking saves nothing.
        assert desktop("look")["lines"] == screen(fresh("somnia"), {})
        assert not list(Path(tmp).rglob("colony-v1.json"))

        seen = desktop("project")
        profile, = Path(tmp).rglob("colony-v1.json")
        rooms = {room["type"]: room["title"] for room in seen["layout"]["rooms"]}
        assert seen["layout"]["seed"] == SEED and len(rooms) == 6 and len(seen["project"]["pairs"]) == 1, seen
        assert read()["somnia_life"] == {} and seen["lines"] == screen(fresh(SEED), rooms)
        project = seen["project"]

        # Days pass, each in its own process. This outpost makes no lamp oil, so while only
        # thread is gathered the thread fills up and the Archive has quiet days.
        life, quiet, full = fresh(SEED), 0, False
        for supply in ("thread", "thread", "thread", "thread", "thread", "oil", "tea"):
            life = after(life, supply, rooms)
            full = full or 12 in life["stock"].values()
            quiet += len(life["quiet"])
            seen = step("somnia_life", "day", SUPPLIES[supply].lower())
            assert read()["somnia_life"] == life, (read()["somnia_life"], life)
            assert seen["lines"] == screen(life, rooms), seen["lines"]
            assert seen["project"] == project, "A made-up day changed what a project screen says"
        assert quiet and full, "The days did not reach an empty and a full supply"
        # Two more by key and by pointer, with the page watched for a second after each.
        life = after(after(life, "oil", rooms), "tea", rooms)
        seen = step("somnia_life", "input")
        assert read()["somnia_life"] == life, (read()["somnia_life"], life)
        assert seen["lines"] == screen(life, rooms) and seen["project"] == project, seen
        assert unchanged("look")["lines"] == screen(life, rooms)

        # A window that cannot write says so and offers no day.
        assert unchanged("read_only")["lines"] == [READ_ONLY, *(line + " (off)" if line in GATHER else line for line in screen(life, rooms))]

        # A real task runs. The made-up day does not move with it.
        seen = step("workbench", "work")
        assert seen["project"] != project and seen["lines"] == screen(life, rooms)
        project = seen["project"]

        # Another outpost: the routine is named as the other one's, and replaced only when asked.
        seen = step("somnia", "move", OTHER)
        assert seen["lines"] == [f"The saved routine belongs to the outpost “{SEED}”, day {life['day']}. Starting one here replaces it.", REPLACE, BACK]
        kinds = set(rooms)
        rooms = {room["type"]: room["title"] for room in seen["layout"]["rooms"]}
        assert seen["layout"]["seed"] == OTHER and read()["somnia_life"] == life and kinds | set(rooms) == set(LINES)
        assert step("somnia_life", "replace")["lines"] == screen(fresh(OTHER), rooms)
        life = after(fresh(OTHER), "oil", rooms)
        assert step("somnia_life", "day", "lamp oil")["lines"] == screen(life, rooms) and read()["somnia_life"] == life

        # A nearly full supply takes no more than it can hold. No room here makes this one.
        stored = read()
        stored["somnia_life"]["stock"]["thread"] = life["stock"]["thread"] = 11
        profile.write_text(json.dumps(stored))
        life = after(life, "thread", rooms)
        assert step("somnia_life", "day", "fog thread")["lines"] == screen(life, rooms) and read()["somnia_life"] == life

        # The last day this build counts.
        good = profile.read_bytes()
        stored = json.loads(good)
        stored["somnia_life"]["day"] = 9999
        profile.write_text(json.dumps(stored))
        assert unchanged("full")["lines"] == screen({**life, "day": 9999}, rooms)

        # Records another build or a hand edit could leave: refused whole, and left as saved
        # even when a day or a new start is asked for directly.
        makers = [kind for kind in rooms if kind in MAKES]
        for change in ({"version": 2}, {"mood": 5}, {"day": 1.5}, {"day": 0}, {"day": 10000}, {"gathered": "coal"}, {"seed": "a\nb"},
                       {"stock": {"tea": 3, "oil": 3}}, {"stock": {**life["stock"], "tea": 13}}, {"stock": {**life["stock"], "tea": "3"}},
                       {"quiet": ["housing", "housing"]}, {"quiet": makers[:1] or ["harbor"]}, {"quiet": "housing"}):
            stored = json.loads(good)
            stored["somnia_life"].update(change)
            profile.write_text(json.dumps(stored))
            assert unchanged("refused")["lines"] == ["The saved outpost life uses a format this build cannot read. Nothing was changed.", BACK], change
        profile.write_text(json.dumps({**json.loads(good), "lighting": "Noon"}))
        assert unchanged("broken")["lines"] == ["Local profile contains an invalid lighting setting. The app will not write it.", BACK]
        # A seed the planner keeps with a space at its edge gives a day that can be read back.
        edge = " " + SEED
        profile.write_text(json.dumps({**json.loads(good), "somnia": {"version": 1, "seed": edge, "assignments": {}}, "somnia_life": {}}))
        seen = step("somnia_life", "day", "moon tea")
        assert seen["lines"] == screen(after(fresh(edge), "tea", (edged := {room["type"]: room["title"] for room in seen["layout"]["rooms"]})), edged), seen["lines"]

        profile.write_bytes(good)
        assert unchanged("look")["lines"] == screen(life, rooms)

        try:
            models.accept()
        except BlockingIOError:
            pass
        else:
            raise AssertionError("Something called the model address")
    print("GODOT_SOMNIA_LIFE_OK " + json.dumps({"days": 11, "quiet_rooms": quiet, "stock": life["stock"]}))


if __name__ == "__main__":
    main()
