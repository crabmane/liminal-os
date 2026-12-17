"""Exercise historical/current profile code in fresh processes, without a live profile."""
import io
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile

BASELINE = "5c2476960c12f51093e421d766f523bf90f7ac65"
PROJECT = Path(__file__).resolve().parents[1]
HELPER = Path(__file__).with_name("profile_rollforward_stage.gd")
FIXTURE = "profile-rollforward-fixture.json"


def run_stage(godot, project, data, stage):
    data.mkdir(exist_ok=True)
    env = {**os.environ, **{key: str(data) for key in
                            ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
    cmd = [godot, "--headless", "--path", str(project), "--script",
           f"res://tests/{HELPER.name}", "--", stage]
    output = subprocess.run(cmd, cwd=project, env=env, capture_output=True, text=True, timeout=30)
    logs = output.stdout.splitlines() + output.stderr.splitlines()
    if (output.returncode or f"PROFILE_ROLLFORWARD_OK:{stage}" not in logs
            or any(line.startswith(("SCRIPT ERROR", "ERROR:")) for line in logs)):
        raise RuntimeError(f"Godot profile stage {stage} failed:\n{output.stdout}{output.stderr}")


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    requested = sys.argv[1] if len(sys.argv) == 2 else "godot"
    executable = shutil.which(requested)
    if not executable:
        raise SystemExit(f"Godot executable not found: {requested}")
    godot = str(Path(executable).resolve())
    with tempfile.TemporaryDirectory(prefix="liminal-rollforward-") as directory:
        root = Path(directory)
        historical = root / "historical"
        historical.mkdir()
        archive = subprocess.check_output(
            ["git", "archive", f"{BASELINE}:editions/godot"], cwd=PROJECT.parents[1], timeout=30)
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
            tar.extractall(historical, filter="data")
        (historical / "tests").mkdir(exist_ok=True)
        (historical / "tests" / HELPER.name).write_bytes(HELPER.read_bytes())
        active = root / "active"
        run_stage(godot, historical, active, "seed")
        profiles = list(active.rglob(FIXTURE))
        if len(profiles) != 1:
            raise RuntimeError("Historical run did not write exactly one isolated fixture")
        profile, = profiles
        original = profile.read_bytes()
        backup = root / "pre-upgrade.json"
        backup.write_bytes(original)
        run_stage(godot, PROJECT, active, "upgrade")
        upgraded = profile.read_bytes()
        if upgraded == original:
            raise RuntimeError("Current runtime did not persist an upgrade")
        run_stage(godot, PROJECT, active, "inspect")
        # Preserve upgraded data and rehearse an explicit restore in a third directory.
        rollback = root / "rollback"
        restored = rollback / profile.relative_to(active)
        restored.parent.mkdir(parents=True)
        restored.write_bytes(backup.read_bytes())
        run_stage(godot, historical, rollback, "rollback")
        if (restored.read_bytes() != original or backup.read_bytes() != original
                or profile.read_bytes() != upgraded):
            raise RuntimeError("Rollback changed the wrong profile or altered backup bytes")
        print("PROFILE_ROLLFORWARD_REHEARSAL_OK")


if __name__ == "__main__":
    main()
