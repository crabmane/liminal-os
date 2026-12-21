"""Use the mall floor, the colony map and the World Directory with the pointer only.

Every step is a separate desktop process that sends mouse events to the window: motion, the
left button and the wheel, at the middle of the button, sign or tile aimed at. The engine finds
the control under the pointer itself, and every click is made only where the window shows the
control and reports it under the pointer. Each step also checks that the top bar, the side panel
and the status line fit the window. A new profile opens the floor from the top bar, clicks
the Atrium's sign and chooses a fixed light. After a restart a click beside the tiles moves
nothing, a click on a tile walks there, a click on each of the nine rooms' signs walks to the
room and opens it, and the floor button leads back to the colony map, where a click selects a
district. After a restart the top bar's World Directory button opens the directory, and each
shared tool and one world's own room are brought into view with the wheel where needed and
clicked; the room's own button leads back. After a restart a click boards the train; aboard,
a click on the floor button opens nothing.
Between steps the saved profile is compared: clicking around and opening screens saves
nothing, the chosen light changes only that setting and boarding changes only the travel record.
A separate disposable profile tests turning reduced motion on and off at the Atrium, reopening,
walking without stepping through intermediate tiles, and a ticking train countdown without
scenery motion. A third profile tests all reading-size presets and opens a world tool after
reopening at 150%. The keyboard is not used. No model, no network, no shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
DIRECTORY = "Multiverse World Directory"
ARCADE = "Arcade QA · offline fixture (not AI)"
CREW = "Crew Quarters · optional model chat"
# The Greenhouse opens the SOMNIA outpost planner and the Passage Gate the Community Catalog.
# A new profile has the default seed and no installed worlds, so the catalog shows no line of
# text; these two rooms are told apart by the screen's title.
PLANNER = "Active seed: somnia"
ROOMS = {"atrium": ("Atrium", "Lighting"), "outbox": ("Customer Service", "Latest saved receipt"),
         "residence": ("Residences", CREW), "passage": ("Passage Gate", ""),
         "arcade": ("Arcade QA", ARCADE), "archive": ("Archive", "Archive · stored in this Godot profile"),
         "shop": ("Storefront", ARCADE), "garden": ("Greenhouse", PLANNER), "transit": ("Transit", DIRECTORY)}
TITLES = {"garden": "SOMNIA · Outpost Planner", "passage": "HYPERNET · Community Catalog"}
TOOLS = ["Shared Command Mode", "Shared Crew Quarters", "Shared Archive"]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/mall_pointer_desktop_stage.gd", "--", "--mall-pointer-desktop-stage"]

    aim = {"clicks": 0, "hovered": 0, "asked_twice": 0}

    def run(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=120)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"MALL_POINTER_DESKTOP_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        counted, = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("MALL_POINTER_DESKTOP_AIM:")]
        for key in aim:
            aim[key] += counted[key]
        return logs

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in sections}

    def seen(logs):
        found = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("MALL_POINTER_DESKTOP_SEEN:")]
        assert len(found) == 1, found
        return found[0]

    with tempfile.TemporaryDirectory(prefix="liminal-mall-pointer-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        run(env, "prepare")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            logs = run(env, stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return logs

        # A new profile: the floor opened, the Atrium's sign and one light clicked.
        prepared = read()
        assert prepared["lighting"] == "Dusk", prepared["lighting"]

        # After a restart: the floor, every room's sign and the colony map. Nothing is saved by it.
        walk = seen(unchanged("walk"))

        # After a restart: the directory, the shared tools and one world's room. Nothing is saved by it.
        tools = seen(unchanged("tools"))

        # After a restart: the train boarded with a click. Only the journey is saved.
        run(env, "board")
        aboard = read()
        you = aboard["multiverse"]["visitors"]["you"]
        assert you["world"] == "mall" and you["ride"]["to"] == "eternal-transit", you
        assert without(aboard, "multiverse") == without(prepared, "multiverse")

        quiet_home = Path(tmp) / "quiet"
        quiet_home.mkdir()
        env.update({key: str(quiet_home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        run(env, "reduce")
        quiet, = quiet_home.rglob("colony-v1.json")
        reduced = json.loads(quiet.read_bytes())
        assert reduced["reduce_motion"] is True and reduced["lighting"] == "Local"
        run(env, "quiet-board")
        quiet_aboard = json.loads(quiet.read_bytes())
        assert quiet_aboard["multiverse"]["visitors"]["you"]["ride"]["to"] == "eternal-transit"
        assert without(quiet_aboard, "multiverse") == without(reduced, "multiverse")

        sized_home = Path(tmp) / "reading"
        sized_home.mkdir()
        env.update({key: str(sized_home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        run(env, "reading")
        sized, = sized_home.rglob("colony-v1.json")
        original = sized.read_bytes()
        assert json.loads(original)["reading_size"] == 150
        stamp = sized.stat().st_mtime_ns
        run(env, "reading-kept")
        assert sized.read_bytes() == original and sized.stat().st_mtime_ns == stamp

        effects_home = Path(tmp) / "effects"
        env.update({key: str(effects_home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        run(env, "effects")
        effects, = effects_home.rglob("colony-v1.json")
        original = effects.read_bytes()
        saved = json.loads(original)
        assert saved["low_effects"] is True and saved["reduce_motion"] is False
        stamp = effects.stat().st_mtime_ns
        run(env, "effects-kept")
        assert effects.read_bytes() == original and effects.stat().st_mtime_ns == stamp

        problems = []
        if not walk["stopped"]:
            problems.append("A click beside the tiles moved the walker")
        if not walk["walked"]:
            problems.append("A click on a tile did not walk the walker there")
        for room, (label, wanted) in ROOMS.items():
            if walk["rooms"].get(room) != wanted:
                problems.append(f"A click on the sign of {label} opened {walk['rooms'].get(room)!r}, not {wanted!r}")
            if room in TITLES and walk.get("titles", {}).get(room) != TITLES[room]:
                problems.append(f"A click on the sign of {label} showed the title {walk.get('titles', {}).get(room)!r}, not {TITLES[room]!r}")
        if not walk["mapped"]:
            problems.append("A click on the floor button did not lead back to the colony map")
        if not walk["chosen"]:
            problems.append("A click on a district of the colony map did not select it")
        if tools["reached"] != TOOLS:
            problems.append(f"Clicks in the World Directory reached {tools['reached']}, not {TOOLS}")
        if not tools["door"]:
            problems.append("A click on a world's own room in the World Directory did not open it")
        if not tools["back"]:
            problems.append("A click on the room's own button did not lead back to the World Directory")
        assert not problems, "; ".join(problems)
    # The window reported the control meant under the pointer at every click.
    assert aim["clicks"] > 0 and aim["clicks"] == aim["hovered"], aim
    print("GODOT_MALL_POINTER_DESKTOP_OK " + json.dumps({"wheel_turns": tools["turns"], **aim}, ensure_ascii=False))


if __name__ == "__main__":
    main()
