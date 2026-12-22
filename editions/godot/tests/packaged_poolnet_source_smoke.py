"""Check the POOLNET keyboard journey's fixture against the source desktop scene.

fixtures/packaged-poolnet.json lists one keyboard journey: F6, Tab to the POOLNET door and
Enter; Tab to the ventilation volume, Right to raise it from the 30 it starts at, Tab to its Save button and Enter; Tab
to the start button and Enter; Enter into the writing room, a few letters, Escape to Save and
Enter; back, Tab to ending the session early and Enter. Then, after a restart, the same way
to a higher volume, a second session and a longer draft. The packaged rehearsal
(packaged_poolnet_linux.py) sends those keys to the real package through X11, where it can
see only the saved profile. Here the same keys go to the source scene, one engine process for
each list. Each step must leave the keyboard focus where the fixture says, and the watched
part of the profile file as the fixture says, with every clock reading taken during this run.
A probe on a profile of its own prints the focus order on each screen the fixture counts Tab
presses on, so a changed screen shows its new counts. No pointer, no model, no network, no
shell and no user file. No sound is played.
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
sys.path.insert(0, str(PROJECT / "tests"))
import packaged_poolnet_expect as expect


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    stage_script = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/packaged_poolnet_stage.gd", "--", "--packaged-poolnet-stage"]
    began = int(time.time())

    def run(home, stage):
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=120)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        for line in logs:
            if line.startswith("PACKAGED_POOLNET_"):
                print(line)
        passed = result.returncode == 0 and f"PACKAGED_POOLNET_STAGE_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
        return [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("PACKAGED_POOLNET_SEEN:")]

    def on_disk(home):
        files = list(home.rglob("colony-v1.json"))
        assert len(files) <= 1, files
        return expect.watched(json.loads(files[0].read_text(encoding="utf-8"))) if files else None

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-poolnet-source-") as tmp:
        # The probe starts one session on a profile of its own. Its output is printed so a failed count can be read off.
        probe = Path(tmp) / "probe"
        probe.mkdir()
        run(probe, "probe")

        home = Path(tmp) / "home"
        home.mkdir()
        before = None
        saves = 0
        for name in ("first", "restart"):
            steps = expect.FIXTURE[name]
            assert on_disk(home) == before, "The saved profile changed between two starts."
            seen = run(home, name)
            assert [step["name"] for step in seen] == [step["name"] for step in steps], seen
            for step, got in zip(steps, seen):
                assert got["focus"] == step["focus"], (step, got)
                assert expect.shaped(got["saved"], began, int(time.time())) == expect.want(step), (step, got)
                if "saves" in step:
                    assert got["saved"] != before and expect.follows(before, got["saved"]), (step, before, got)
                    saves += 1
                else:
                    assert got["saved"] == before, (step, before, got)
                before = got["saved"]
            assert on_disk(home) == before, on_disk(home)
        # The journey is not empty: nothing is saved before the first Save, a session is started
        # and ended, and after the restart the volume and the draft grow from what was saved.
        states = expect.FIXTURE["states"]
        assert saves == 7 and expect.want(expect.FIXTURE["first"][0]) is None
        # The volume starts at 30 until one is saved: twelve steps up make 42, three more after the restart 45.
        assert states["ended"]["poolnet_audio"] == {"level": 42} and states["longer"]["poolnet_audio"] == {"level": 45}
        assert states["ended"]["poolnet_desk"]["draft"] == "tide pool" and states["longer"]["poolnet_desk"]["draft"] == "tide pool dusk"
        assert before["poolnet"]["active"] and len(before["poolnet"]["history"]) == 1
    print("GODOT_PACKAGED_POOLNET_SOURCE_OK")


if __name__ == "__main__":
    main()
