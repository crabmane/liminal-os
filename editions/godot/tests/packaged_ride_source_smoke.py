"""Check fixtures/packaged-ride.json against the real desktop scene.

packaged_ride_linux.py boards, cancels and rides a train in the packaged app with real X11
keys, where it can see only what the app saves. This runs the same keys through
packaged_ride_stage.gd on the source scene, where the keyboard focus can be read: one engine
process for the first start and one for the restart, on one profile folder. After each step
the focus must be the control the fixture names and the saved travel record must be the one
the fixture names, with every clock reading taken during this run and each change one
boarding, cancellation or arrival. A step that saves may change nothing else in the profile,
and a step that does not must leave the file as it was. Two steps send no key and wait for
the app to save an arrival by itself, no sooner than twelve seconds after boarding. A third
process, on a profile of its own, prints the focus order on each screen as
PACKAGED_RIDE_PROBE, so a failed count can be read off. Headless source scene, Linux only; no
packaged app, no screen reader, no pointer.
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
import packaged_ride_expect as expect


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    stage_script = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/packaged_ride_stage.gd", "--", "--packaged-ride-stage"]
    began = time.time()

    def run(home, stage):
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True, text=True, timeout=180)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        seen = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("PACKAGED_RIDE_SEEN:")]
        for line in logs:
            if line.startswith("PACKAGED_RIDE_PROBE:"):
                print(line)
        for step in seen:
            print("PACKAGED_RIDE_SEEN " + json.dumps({field: step[field] for field in ("name", "focus", "title", "status")}))
        passed = result.returncode == 0 and f"PACKAGED_RIDE_STAGE_OK:{stage}" in logs
        assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), (result.stdout + result.stderr)[-6000:]
        return seen

    def on_disk(home):
        files = list(home.rglob("colony-v1.json"))
        assert len(files) <= 1, files
        return json.loads(files[0].read_text(encoding="utf-8")) if files else None

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-ride-source-") as tmp:
        # The probe boards one train on a profile of its own.
        probe = Path(tmp) / "probe"
        probe.mkdir()
        run(probe, "probe")

        home = Path(tmp) / "home"
        home.mkdir()
        whole = None
        saves = 0
        for name in ("first", "restart"):
            steps = expect.FIXTURE[name]
            assert on_disk(home) == whole, "The saved profile changed between two starts."
            seen = run(home, name)
            assert [step["name"] for step in seen] == [step["name"] for step in steps], seen
            for step, got in zip(steps, seen):
                now = None if got["raw"] is None else json.loads(got["raw"])
                part, before = expect.watched(now), expect.watched(whole)
                assert got["focus"] == step["focus"], (step, got["focus"])
                assert expect.shaped(part, began, time.time()) == expect.want(step), (step, part)
                if "saves" in step:
                    assert expect.follows(before, part), (step, before, part)
                    assert whole is None or expect.only(whole, now, step["saves"]), (step, sorted(set(whole) | set(now)))
                    saves += 1
                else:
                    assert now == whole, (step, before, part)
                whole = now
            assert on_disk(home) == whole, "The profile changed after the last step."
        # The journey is not empty: nothing is saved before the first boarding, and it ends at
        # home after four boardings, two cancellations and two arrivals.
        assert saves == 8 and expect.want(expect.FIXTURE["first"][0]) is None
        log = [row["name"] for row in whole["multiverse"]["log"]]
        assert log == ["departed", "cancelled", "departed", "arrived", "departed", "cancelled", "departed", "arrived"], log
        assert whole["multiverse"]["visitors"]["you"] == {"world": "mall", "ride": {}}
    print("GODOT_PACKAGED_RIDE_SOURCE_OK")


if __name__ == "__main__":
    main()
