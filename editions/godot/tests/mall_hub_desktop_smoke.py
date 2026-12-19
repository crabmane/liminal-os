"""Walk the mall floor and open the shared tools by keyboard, from a profile that never travelled.

Every step is a separate desktop process that sends key events to the window: F6, Tab,
Shift+Tab, Enter and the arrow keys. A new profile reaches the floor from the top bar, and
Enter in the Atrium opens the comfort settings, where a fixed light is chosen. After a restart
the walker is stopped by a wall, opens nothing away from a room, and walks to each of the nine
rooms and opens it; walking to Transit opens the World Directory, the way to the station.
After a restart, still never having travelled, F6 opens the World Directory, which offers no
world's own room at the mall, and Tab and Enter open the shared Command Mode, Crew Quarters
and Archive, where a note is saved. After a restart the train is boarded by keyboard, and
aboard it and then at the station the same three tools open with the note still listed.
Between steps the saved profile is compared: walking and opening screens save nothing.
The pointer is not used. No model, no network, no shell and no user file.

With --packaged the first argument is a packaged app's own executable instead of the editor:
the same steps then run inside the exported app on whatever system this is, each in its own
process, against a data folder made for the run. That is a first start with no profile, a
saved change and restarts of the packaged app. It is not an installer, a signature check or a
person using the app.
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
STAGE = ["--script", "res://tests/mall_hub_desktop_stage.gd", "--", "--mall-hub-desktop-stage"]


def main():
    args = [arg for arg in sys.argv[1:] if arg != "--packaged"]
    packaged = len(args) != len(sys.argv) - 1
    if packaged:
        # The exported app carries the project and this stage script; it is started as shipped.
        if len(args) != 1 or not Path(args[0]).is_file():
            raise SystemExit("Give the packaged app's executable.")
        stage_script = [str(Path(args[0]).resolve()), "--headless"] + STAGE
    else:
        if sys.platform != "linux":
            raise SystemExit("This source rehearsal requires Linux XDG isolation.")
        found = shutil.which(args[0] if len(args) == 1 else "godot")
        if not found:
            raise SystemExit("Godot executable not found.")
        stage_script = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT)] + STAGE

    def run(env, stage):
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, encoding="utf-8",
                                errors="replace", timeout=120)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        # A packaged app may not write to a pipe on every system: there the exit status decides.
        passed = result.returncode == 0 and (packaged or f"MALL_HUB_DESKTOP_OK:{stage}" in logs)
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), (
            f"{stage} exited with {result.returncode}\n{result.stdout}{result.stderr}")

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in sections}

    with tempfile.TemporaryDirectory(prefix="liminal-mall-hub-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        # Linux and macOS take the data folder from the XDG variables, Windows from APPDATA.
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "APPDATA", "LOCALAPPDATA")})
        run(env, "prepare")
        profiles = list(home.rglob("colony-v1.json"))
        assert len(profiles) == 1, f"The app did not keep its profile in the folder made for this run: {profiles}"
        profile = profiles[0]
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            run(env, stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()

        # A new profile: the floor reached by keyboard, and one setting chosen in the Atrium.
        prepared = read()
        assert prepared["lighting"] == "Dusk" and prepared["notes"] == {}, (prepared["lighting"], prepared["notes"])

        # After a restart: every room walked to and opened. Nothing is saved by it.
        unchanged("walk")

        # After a restart: the shared tools from the World Directory, and one note saved.
        run(env, "tools")
        noted = read()
        assert noted["notes"] == {NOTE: BODY}, noted["notes"]
        assert without(noted, "notes") == without(prepared, "notes")

        # After a restart: aboard the train, the same tools and the same note. Only the journey is saved.
        run(env, "aboard")
        aboard = read()
        you = aboard["multiverse"]["visitors"]["you"]
        assert you["world"] == "mall" and you["ride"]["to"] == "eternal-transit", you
        assert without(aboard, "multiverse") == without(noted, "multiverse")
        time.sleep(max(0.0, you["ride"]["arrives"] + 0.75 - time.time()))

        # At the station: the same tools and the same note. Only the arrival is saved, once.
        run(env, "station")
        arrived = read()
        assert arrived["multiverse"]["visitors"]["you"] == {"world": "eternal-transit", "ride": {}}
        assert without(arrived, "multiverse") == without(noted, "multiverse")
        unchanged("station")
        assert profile.read_text(encoding="utf-8").count("HUB_MARKER_17") == 1

    print("GODOT_PACKAGED_MALL_HUB_OK" if packaged else "GODOT_MALL_HUB_DESKTOP_OK")


if __name__ == "__main__":
    main()
