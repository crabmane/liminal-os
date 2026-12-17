"""Reopen and recover a disposable transit profile using independent Godot processes."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]


def run_stage(executable, env, stage):
    cmd = [str(Path(executable).resolve()), "--headless", "--path", str(PROJECT),
           "--script", "res://tests/transit_restart_stage.gd", "--", stage]
    result = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=30)
    logs = result.stdout.splitlines() + result.stderr.splitlines()
    if (result.returncode or f"TRANSIT_RESTART_OK:{stage}" not in logs
            or any(line.startswith(("SCRIPT ERROR", "ERROR:")) for line in logs)):
        raise RuntimeError(f"Transit stage {stage} failed:\n{result.stdout}{result.stderr}")


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    executable = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not executable:
        raise SystemExit("Godot executable not found.")
    with tempfile.TemporaryDirectory(prefix="liminal-transit-") as data:
        env = {**os.environ, **{key: data for key in
                               ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        departed = None
        settled = None
        for stage in ("depart", "arrive", "reopen", "checkpoint"):
            run_stage(executable, env, stage)
            profiles = list(Path(data).rglob("transit-restart-fixture.json"))
            if len(profiles) != 1:
                raise RuntimeError("Expected exactly one disposable transit profile.")
            raw = profiles[0].read_bytes()
            snapshot = json.loads(raw)
            if stage == "depart":
                departed = snapshot
            elif stage == "arrive":
                if (snapshot.pop("multiverse") == departed.pop("multiverse")
                        or snapshot != departed):
                    raise RuntimeError("Arrival should change only the travel ledger.")
                settled = raw
            elif raw != settled:
                raise RuntimeError("Reopening a settled arrival must not rewrite the profile.")
        original, = Path(data).rglob("transit-restart-fixture.json")
        checkpoint, = Path(data).rglob("recovery-*/profile.json")
        checked_bytes = checkpoint.read_bytes()
        recovered = json.loads(checked_bytes)
        expected = json.loads(original.read_bytes())
        expected["workbench"]["paused"] = True
        expected["worker_handoff"] = {}
        assert recovered == expected, "Recovery copy altered other saved state"
        with tempfile.TemporaryDirectory(prefix="liminal-transit-restored-") as isolated:
            destination = Path(isolated) / original.relative_to(data)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(checkpoint, destination)
            restored_env = {**env, **{key: isolated for key in
                                     ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
            run_stage(executable, restored_env, "restored")
            assert destination.read_bytes() == checked_bytes, "Restore inspection rewrote the copy"
        assert original.read_bytes() == settled, "Recovery changed the running profile"
        assert checkpoint.read_bytes() == checked_bytes, "Recovery changed the checkpoint"
    print("TRANSIT_RESTART_REHEARSAL_OK")
    print("CREW_RECOVERY_CONTINUITY_OK")


if __name__ == "__main__":
    main()
