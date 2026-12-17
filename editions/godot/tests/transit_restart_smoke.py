"""Reopen the same disposable transit profile in three independent Godot processes."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]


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
        for stage in ("depart", "arrive", "reopen"):
            cmd = [str(Path(executable).resolve()), "--headless", "--path", str(PROJECT),
                   "--script", "res://tests/transit_restart_stage.gd", "--", stage]
            result = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=30)
            logs = result.stdout.splitlines() + result.stderr.splitlines()
            if (result.returncode or f"TRANSIT_RESTART_OK:{stage}" not in logs
                    or any(line.startswith(("SCRIPT ERROR", "ERROR:")) for line in logs)):
                raise RuntimeError(f"Transit stage {stage} failed:\n{result.stdout}{result.stderr}")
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
    print("TRANSIT_RESTART_REHEARSAL_OK")


if __name__ == "__main__":
    main()
