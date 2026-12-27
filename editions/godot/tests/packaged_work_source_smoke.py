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
                # The real, non-focusable visible caption is tied to the
                # same fixed controls verified by the native Mac camera.
                hint = {"picker": "Traveler", "Shared Command Mode": "Shared Command Mode",
                        "Queue a new task": "Queue a new task", "LineEdit": "Task title",
                        "Queue task": "Queue task"}.get(step["focus"])
                if hint and step["title"] == "Multiverse World Directory":
                    assert got["hint"] == "Keyboard focus: " + hint, (step, got)
                if step["title"] in ("AFTERHOURS · Operations Floor", "SOMNIA · Field Station"):
                    assert got["hint"] == "", (step, got)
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
        with tempfile.TemporaryDirectory(prefix="liminal-work-lost-f6-") as tmp:
            env = dict(os.environ, TZ="UTC", **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
            fault = subprocess.run(engine + ["lost-f6"], env=env, capture_output=True, text=True, timeout=60)
            assert fault.returncode == 0 and "PACKAGED_WORK_STAGE_OK:lost-f6" in fault.stdout and not any(line.startswith("SCRIPT ERROR") for line in (fault.stdout+fault.stderr).splitlines()), fault.stdout+fault.stderr
            states = [json.loads(line.split(":",1)[1]) for line in fault.stdout.splitlines() if line.startswith("PACKAGED_WORK_SEEN:")]
            assert len(states) == 9 and states[0]["times"] == 0 and states[-1]["title"] == "Crew Quarters · Local Identities" and states[-1]["saved"] is None
            assert not list(Path(tmp).rglob(PROFILE))
            print("GODOT_PACKAGED_WORK_LOST_F6_REPRO_OK")
        with tempfile.TemporaryDirectory(prefix="liminal-work-compact-") as tmp:
            env = dict(os.environ, TZ="UTC", **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
            compact = subprocess.run(engine + ["compact"], env=env, capture_output=True, text=True, timeout=60)
            assert compact.returncode == 0 and "PACKAGED_WORK_STAGE_OK:compact" in compact.stdout and not any(line.startswith("SCRIPT ERROR") for line in (compact.stdout+compact.stderr).splitlines()), compact.stdout+compact.stderr
            states = [json.loads(line.split(":",1)[1]) for line in compact.stdout.splitlines() if line.startswith("PACKAGED_WORK_SEEN:")]
            assert len(states)==8 and states[-1]["focus"]=="Queue task" and states[-1]["hint"]=="Keyboard focus: Queue task"
            assert not list(Path(tmp).rglob(PROFILE))
            print("GODOT_PACKAGED_WORK_COMPACT_FOCUS_OK")
        with tempfile.TemporaryDirectory(prefix="liminal-work-nexus-preview-") as tmp:
            env = dict(os.environ, TZ="UTC", **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
            nexus = subprocess.run(engine + ["nexus"], env=env, capture_output=True, text=True, timeout=60)
            assert nexus.returncode == 0 and "PACKAGED_WORK_STAGE_OK:nexus" in nexus.stdout and not any(line.startswith("SCRIPT ERROR") for line in (nexus.stdout+nexus.stderr).splitlines()), nexus.stdout+nexus.stderr
            assert not list(Path(tmp).rglob(PROFILE))
            print("GODOT_PACKAGED_WORK_NEXUS_PREVIEW_OK")
        print("GODOT_PACKAGED_WORK_SOURCE_OK " + json.dumps({"presses": presses, "saves": saves, "day": int(now["somnia_life"]["day"])}))


if __name__ == "__main__":
    main()
