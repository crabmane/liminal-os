"""Check the packaged work journey's fixture against the source desktop scene.

fixtures/packaged-work.json lists one keyboard journey in two parts, with a restart between
them. First: queue an offline sample in Command Mode, approve and run it, link it to Research
in AFTERHOURS, hand it to Engineering, then let two made-up days pass at the SOMNIA outpost.
After the restart: acknowledge the handoff, save the operations report, let a third day pass.
packaged_work_linux.py sends the same keys to the packaged app through X11, where only the
data folder can be read. Here every step must also leave the keyboard focus, the screen's
title and the status line where the fixture says.

When a screen has changed, run with --count: each Tab stretch is pressed until the focus the
fixture names is reached, and the presses needed are printed. Nothing is checked then.
No pointer, model, network, shell or user file is involved.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

from packaged_work_expect import FIXTURE, PROFILE, after, check_beside, differences

PROJECT = Path(__file__).resolve().parents[1]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    count = "--count" in sys.argv[1:]
    named = [word for word in sys.argv[1:] if word != "--count"]
    found = shutil.which(named[0] if named else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    engine = [str(Path(found).resolve()), "--headless", "--path", str(PROJECT), "--script", "res://tests/packaged_work_stage.gd", "--", "--packaged-work-stage"]
    presses = saves = 0
    with tempfile.TemporaryDirectory(prefix="liminal-packaged-work-source-") as tmp:
        home = Path(tmp)
        env = dict(os.environ, TZ="UTC", **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        now, reported = None, False
        for part in ("first", "restart"):
            since = time.time()
            result = subprocess.run(engine + [("count:" if count else "") + part], env=env, capture_output=True, text=True, timeout=60)
            logs = result.stdout.splitlines() + result.stderr.splitlines()
            passed = result.returncode == 0 and "PACKAGED_WORK_STAGE_OK:" + ("count:" if count else "") + part in logs
            assert passed and not any(line.startswith("SCRIPT ERROR") for line in logs), result.stdout + result.stderr
            steps = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("PACKAGED_WORK_SEEN:")]
            if count:
                print("\n".join(f"{part}: {step['name']}: {step['times']} | {step['focus']} | {step['title']} | {step['status']}" for step in steps))
                continue
            assert [step["name"] for step in steps] == [step["name"] for step in FIXTURE[part]]
            for step, got in zip(FIXTURE[part], steps):
                presses += step["times"]
                for field in ("focus", "title", "status"):
                    assert got[field] == step[field], (step, got)
                saved = got["saved"]
                if "saves" not in step:
                    assert saved == now, (step["name"], differences(now or {}, saved or {}))
                    reported = reported or "reports" in step
                else:
                    try:
                        want = after(step["saves"], now, saved, since)
                    except (AssertionError, LookupError, TypeError) as wrong:
                        raise AssertionError((part, step["name"], repr(wrong), differences(now or {}, saved or {}))) from wrong
                    assert saved == want, (step["name"], differences(want, saved))
                    now, saves = saved, saves + 1
                assert got["reports"] == int(reported), (step["name"], got["reports"])
            profile, = home.rglob(PROFILE)
            assert json.loads(profile.read_bytes()) == now
            check_beside(home, reported, part)
    if not count:
        assert saves == 8 and reported
        print("GODOT_PACKAGED_WORK_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, "day": int(now["somnia_life"]["day"])}))


if __name__ == "__main__":
    main()
