"""Check the packaged keyboard journey's fixture against the source desktop scene.

fixtures/packaged-keys.json lists one keyboard journey: F6, Shift+Tab to the floor button,
Enter onto the floor, Enter into the Atrium's comfort settings, Tab to a fixed light and
Enter, Tab to the keyboard focus setting and Enter; then, after a restart, the same way to
another light. The packaged rehearsal (packaged_keys_linux.py) sends those keys to the real
package through X11, where it can see only the saved profile. Here the same keys go to the
source scene, one engine process for each list, and each step must leave the keyboard focus
and the profile file exactly where the fixture says. A probe on a profile of its own prints
the focus order around the two counted stretches, so a changed screen shows its new counts.
No pointer, no model, no network, no shell and no user file.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
FIXTURE = json.loads((PROJECT / "tests" / "fixtures" / "packaged-keys.json").read_text(encoding="utf-8"))


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    stage_script = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/packaged_keys_stage.gd", "--", "--packaged-keys-stage"]

    def run(home, stage):
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=120)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        for line in logs:
            if line.startswith("PACKAGED_KEYS_"):
                print(line)
        passed = result.returncode == 0 and f"PACKAGED_KEYS_STAGE_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        return [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("PACKAGED_KEYS_SEEN:")]

    def saved(home):
        files = list(home.rglob("colony-v1.json"))
        assert len(files) <= 1, files
        if not files:
            return None
        whole = json.loads(files[0].read_text(encoding="utf-8"))
        return {field: whole.get(field) for field in FIXTURE["watched"]}

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-keys-source-") as tmp:
        # The probe looks and saves nothing. Its output is printed so a failed count can be read off.
        probe = Path(tmp) / "probe"
        probe.mkdir()
        run(probe, "probe")
        assert saved(probe) is None

        home = Path(tmp) / "home"
        home.mkdir()
        for name in ("first", "restart"):
            steps = FIXTURE[name]
            seen = run(home, name)
            assert [step["name"] for step in seen] == [step["name"] for step in steps], seen
            for step, got in zip(steps, seen):
                assert got["focus"] == step["focus"] and got["saved"] == step["saved"], (step, got)
            assert saved(home) == steps[-1]["saved"], saved(home)
        # The journey is not empty: nothing is saved before the first choice, and each choice is.
        first, restart = FIXTURE["first"], FIXTURE["restart"]
        assert first[0]["saved"] is None and first[-1]["saved"] == {"lighting": "Dusk", "strong_focus": True}
        assert restart[0]["saved"] == first[-1]["saved"] and restart[-1]["saved"] == {"lighting": "Night", "strong_focus": True}
    print("GODOT_PACKAGED_KEYS_SOURCE_OK")


if __name__ == "__main__":
    main()
