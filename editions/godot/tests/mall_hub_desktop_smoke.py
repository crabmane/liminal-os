"""Walk the mall floor and open the shared tools by keyboard, from a profile that never travelled.

Every step is a separate desktop process that sends key events to the window: F6, Tab,
Shift+Tab, Enter and the arrow keys. A new profile reaches the floor from the top bar, and
Enter in the Atrium opens the comfort settings, where a fixed light is chosen. After a restart
the walker is stopped by a wall, opens nothing away from a room, and walks to each of the nine
rooms and opens it; walking to Transit is expected to open the World Directory, the way to the
station, and walking to Residences is expected to open Crew Quarters, where the crew are kept. After a restart, still never having travelled, F6 opens the World Directory, which
offers every world's own room at the mall, and Tab and Enter open the shared Command Mode, Crew
Quarters and Archive, where a note is saved. After a restart each world's own room is opened
from the directory at the mall by keyboard, and each leads back to it. After a restart one
observation is saved in the SOMNIA field journal at the mall, and after another it is shown as
saved. After a restart the traveler's carriage desk is opened from the directory at the mall by
keyboard and one notebook line is saved in it, and after another the line is shown as saved.
After a restart the train is boarded by keyboard, and aboard it and then at the station the
same rooms and the desk are offered and the same three tools open with the note still listed.
Between steps the saved profile is compared: walking and opening screens save nothing, and
none of this moves the traveler or adds to the journey log.
The pointer is not used. No model, no network, no shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
NOTE = "Hub note"
BODY = "Left at the mall: HUB_MARKER_17."
SEEN = "Seen from the mall: ROOM_MARKER_29."
KEPT = "Kept at the mall: DESK_MARKER_41."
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
                    "res://tests/mall_hub_desktop_stage.gd", "--", "--mall-hub-desktop-stage"]

    def run(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=90)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"MALL_HUB_DESKTOP_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        return logs

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in sections}

    with tempfile.TemporaryDirectory(prefix="liminal-mall-hub-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        run(env, "prepare")
        profile, = home.rglob("colony-v1.json")
        saved_focus = profile.read_bytes()
        assert json.loads(saved_focus)["strong_focus"] is True
        run(env, "focus-kept")
        assert profile.read_bytes() == saved_focus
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

        # A new profile: the floor reached by keyboard, and one setting chosen in the Atrium.
        prepared = read()
        assert prepared["lighting"] == "Dusk" and prepared["notes"] == {}, (prepared["lighting"], prepared["notes"])

        # After a restart: every room walked to and opened. Nothing is saved by it.
        seen = [json.loads(line.split(":", 1)[1]) for line in unchanged("walk") if line.startswith("MALL_HUB_DESKTOP_SEEN:")]
        assert len(seen) == 1, seen
        seen = seen[0]

        # After a restart: the shared tools from the World Directory, and one note saved.
        run(env, "tools")
        noted = read()
        assert noted["notes"] == {NOTE: BODY}, noted["notes"]
        assert without(noted, "notes") == without(prepared, "notes")

        # After a restart: every world's own room opened from the directory at the mall. Nothing is saved by it.
        unchanged("rooms")

        # After a restart: one observation saved in the SOMNIA field journal at the mall, and nothing else.
        run(env, "journal")
        observed = read()
        travel = observed["multiverse"]
        assert travel["sites"] == {"east-garden": SEEN}, travel["sites"]
        assert travel["visitors"]["you"] == {"world": "mall", "ride": {}} and travel["log"] == [], travel
        assert without(observed, "multiverse") == without(noted, "multiverse")

        # After a restart: the observation is shown as saved. Nothing is saved by looking.
        unchanged("kept")

        # After a restart: one notebook line saved in the carriage desk at the mall, and nothing else.
        run(env, "desk")
        desked = read()
        assert desked["rail_desks"] == {"you": {"mode": "Writing desk", "notes": KEPT, "task": 0}}, desked["rail_desks"]
        assert desked["multiverse"] == travel
        assert without(desked, "rail_desks") == without(observed, "rail_desks")

        # After a restart: the line is shown as saved. Nothing is saved by looking.
        unchanged("desk_kept")

        # After a restart: aboard the train, the same tools and the same note. Only the journey is saved.
        run(env, "aboard")
        aboard = read()
        you = aboard["multiverse"]["visitors"]["you"]
        assert you["world"] == "mall" and you["ride"]["to"] == "eternal-transit", you
        assert aboard["multiverse"]["sites"] == travel["sites"]
        assert without(aboard, "multiverse") == without(desked, "multiverse")
        time.sleep(max(0.0, you["ride"]["arrives"] + 0.75 - time.time()))

        # At the station: the same tools and the same note. Only the arrival is saved, once.
        run(env, "station")
        arrived = read()
        assert arrived["multiverse"]["visitors"]["you"] == {"world": "eternal-transit", "ride": {}}
        assert arrived["multiverse"]["sites"] == travel["sites"]
        assert without(arrived, "multiverse") == without(desked, "multiverse")
        unchanged("station")
        saved = profile.read_text()
        assert all(saved.count(marker) == 1 for marker in ("HUB_MARKER_17", "ROOM_MARKER_29", "DESK_MARKER_41"))

        problems = []
        if not seen["wall"]:
            problems.append("An arrow key into a wall moved the walker")
        if not seen["nothing"]:
            problems.append("Enter away from a room opened something")
        for room, (label, wanted) in ROOMS.items():
            if seen["rooms"].get(room) != wanted:
                problems.append(f"Walking to {label} and pressing Enter opened {seen['rooms'].get(room)!r}, not {wanted!r}")
            if room in TITLES and seen.get("titles", {}).get(room) != TITLES[room]:
                problems.append(f"Walking to {label} and pressing Enter showed the title {seen.get('titles', {}).get(room)!r}, not {TITLES[room]!r}")
        if seen["rooms"].get("transit") == DIRECTORY:
            if not seen["picker"]:
                problems.append("After walking to Transit the keyboard focus was not on the World Directory's traveler picker")
            if seen["reached"] != TOOLS:
                problems.append(f"From Transit, Tab and Enter reached {seen['reached']}, not {TOOLS}")
        assert not problems, "; ".join(problems)
    print("GODOT_MALL_HUB_DESKTOP_OK")


if __name__ == "__main__":
    main()
