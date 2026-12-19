"""Ride and cancel ETERNAL TRANSIT through the desktop, closing and reopening the app.

Every step is a separate desktop process that opens the World Directory and presses its
own buttons. Rides take their real twelve seconds; no clock value is injected. One profile
boards with dispatch paused and a task queued, is reopened mid-ride, stays closed past the
arrival time and is reopened again: the arrival is settled once, only the travel record
changes, and the task and the pause are untouched. A second profile boards, is reopened,
keeps and then cancels the journey, and stays at the departure stop after the old arrival
time. No model, no network, no shell and no user file.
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
RIDE_SECONDS = 12


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    stage_script = engine + ["res://tests/transit_desktop_stage.gd", "--", "--transit-desktop-stage"]
    worker = engine + ["res://src/worker_once.gd", "--", "--worker-once"]

    def last_line(command, env, code=0):
        result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=30)
        assert result.returncode == code, result.stdout + result.stderr
        assert not result.stderr, result.stderr
        return result.stdout.strip().splitlines()[-1]

    def desktop(env, stage, during_ride=False):
        """Run one desktop stage. A stage that must happen mid-ride reports False if it came too late."""
        result = subprocess.run(stage_script + [stage], env=env, capture_output=True,
                                text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        if during_ride and result.returncode == 3 and "TRANSIT_DESKTOP_LATE" in logs:
            return False
        assert result.returncode == 0 and f"TRANSIT_DESKTOP_OK:{stage}" in logs, result.stdout + result.stderr
        assert not any(line.startswith("SCRIPT ERROR") for line in logs), result.stderr
        return True

    def observe(env, *args):
        return json.loads(last_line(engine + ["res://src/runtime_status.gd", "--", *args], env))

    def journal(stored):
        return [(row["rider"], row["name"], row["world"]) for row in stored["multiverse"]["log"]]

    def others(stored):
        return {key: value for key, value in stored.items() if key != "multiverse"}

    def rehearse(root, case, attempt):
        home = root / f"{case}-{attempt}"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        paused = case == "ride"
        desktop(env, "board-paused" if paused else "board")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            return json.loads(profile.read_bytes())

        def unchanged(action):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            value = action()
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, case
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists(), case
            return value

        boarded = read()
        ride = boarded["multiverse"]["visitors"]["you"]["ride"]
        assert boarded["multiverse"]["visitors"]["you"]["world"] == "mall" and ride["to"] == "eternal-transit", ride
        assert ride["arrives"] - ride["started"] == RIDE_SECONDS, ride
        assert journal(boarded) == [("you", "departed", "mall")], journal(boarded)
        task, = boarded["workbench"]["tasks"]
        assert task["state"] == "queued" and boarded["workbench"]["paused"] is paused, boarded["workbench"]

        if case == "ride":
            # Reopened mid-ride: the countdown runs in the open desktop and nothing is saved.
            stamp = profile.stat().st_mtime_ns
            if not desktop(env, "midway", during_ride=True):
                return False
            assert read() == boarded and profile.stat().st_mtime_ns == stamp and not lock.exists()
            # With the app closed, neither a worker nor a read-only observer moves the train.
            assert "Dispatch is paused" in unchanged(lambda: last_line(worker, env, 1))
            time.sleep(max(0.0, ride["arrives"] + 0.75 - time.time()))
            summary = unchanged(lambda: observe(env, "--core-summary"))
            assert summary["dispatch_paused"] is True and summary["tasks"]["queued"] == 1, summary
            assert "Dispatch is paused" in unchanged(lambda: last_line(worker, env, 1))
            # Reopened after the missed arrival time: the desktop settles the arrival once.
            desktop(env, "arrived")
            arrived = read()
            you = arrived["multiverse"]["visitors"]["you"]
            assert you == {"world": "eternal-transit", "ride": {}}, you
            assert journal(arrived) == [("you", "departed", "mall"), ("you", "arrived", "eternal-transit")]
            assert arrived["multiverse"]["log"][1]["at"] >= ride["arrives"], arrived["multiverse"]["log"]
            # Arriving changed the travel record only: the queued task and the pause are as they were.
            assert others(arrived) == others(boarded), "Arrival changed something besides the travel record"
            assert {key: value for key, value in arrived["multiverse"].items() if key not in ("visitors", "log")} == {
                key: value for key, value in boarded["multiverse"].items() if key not in ("visitors", "log")}
            unchanged(lambda: desktop(env, "arrived"))
            return True

        # Reopened mid-ride: keep the journey once, then cancel it.
        if not desktop(env, "cancel", during_ride=True):
            return False
        cancelled = read()
        assert cancelled["multiverse"]["visitors"]["you"] == {"world": "mall", "ride": {}}
        assert journal(cancelled) == [("you", "departed", "mall"), ("you", "cancelled", "mall")]
        assert others(cancelled) == others(boarded), "Cancelling changed something besides the travel record"
        assert not lock.exists()
        # Past the old arrival time nothing arrives, with the app closed or reopened.
        time.sleep(max(0.0, ride["arrives"] + 0.75 - time.time()))
        assert "No approved worker job" in unchanged(lambda: last_line(worker, env, 1))
        unchanged(lambda: desktop(env, "stayed"))
        return True

    with tempfile.TemporaryDirectory(prefix="liminal-transit-desktop-") as tmp:
        root = Path(tmp)
        for case in ("ride", "cancel"):
            # A stage that has to run during the twelve-second ride starts over on a fresh
            # profile if a slow runner reached it too late. Nothing else is retried.
            for attempt in range(1, 4):
                if rehearse(root, case, attempt):
                    break
            else:
                raise SystemExit(f"The {case} rehearsal never reached its mid-ride stage in time.")
    print("GODOT_TRANSIT_DESKTOP_REHEARSAL_OK")


if __name__ == "__main__":
    main()
