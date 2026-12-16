"""Verify that independent Godot processes cannot write one profile concurrently."""
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time

godot = sys.argv[1] if len(sys.argv) > 1 else "godot"
project = pathlib.Path(__file__).resolve().parents[1]
base = [godot, "--headless", "--path", str(project), "--script"]
with tempfile.TemporaryDirectory(prefix="liminal-lease-") as location:
    root = pathlib.Path(location)
    env = {**os.environ, "XDG_DATA_HOME": str(root), "XDG_CONFIG_HOME": str(root),
           "XDG_CACHE_HOME": str(root)}
    fixture = base + ["res://tests/lease_owner_smoke.gd", "--", "--profile-lease-fixture"]
    status = base + ["res://src/runtime_status.gd", "--", "--runtime-status"]
    with subprocess.Popen(fixture + ["--writer"], env=env, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True) as first:
        try:
            deadline = time.monotonic() + 2
            while time.monotonic() < deadline and not list(root.rglob("colony-v1.json")):
                time.sleep(.025)
            contender = subprocess.run(fixture + ["--contender"], env=env, capture_output=True,
                                       text=True, timeout=10, check=True)
            assert "LEASE_CONTENDER_BLOCKED" in contender.stdout, contender.stdout + contender.stderr
            before = subprocess.check_output(status, env=env, text=True, timeout=10)
            snap = json.loads(before.splitlines()[-1])
            assert snap["version"] == 1 and snap["writer_lease_present"] and snap["profile_mode"] == "read-only"
            assert snap["queued"] == 1 and "PRIVATE_" not in before
        finally:
            output, _ = first.communicate(timeout=10)
            assert first.returncode == 0 and "LEASE_OWNER_READY" in output
    after = subprocess.check_output(status, env=env, text=True, timeout=10)
    assert json.loads(after.splitlines()[-1])["writer_lease_present"] is False
    profile = next(root.rglob("colony-v1.json"))
    assert json.loads(profile.read_text())["notes"]["PRIVATE_NOTE_MARKER"] == "PRIVATE_BODY_MARKER"
    # A killed synthetic writer leaves a conservative lock; no new process guesses ownership.
    with subprocess.Popen(fixture + ["--writer"], env=env, stdout=subprocess.DEVNULL,
                          stderr=subprocess.STDOUT) as interrupted:
        lock = profile.with_name("colony-v1.json.writer") / "owner"
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline and not (lock.is_file() and lock.stat().st_size == 48):
            time.sleep(.025)
        try:
            assert lock.is_file() and lock.stat().st_size == 48
        finally:
            interrupted.kill()
            interrupted.wait(timeout=10)
    blocked = subprocess.run(fixture + ["--contender"], env=env, capture_output=True,
                             text=True, timeout=10, check=True)
    assert "LEASE_CONTENDER_BLOCKED" in blocked.stdout and lock.exists()
    print("GODOT_PROFILE_LEASE_OK")
