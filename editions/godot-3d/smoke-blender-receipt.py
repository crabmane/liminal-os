"""Actual mounted Godot receipt bridge; optional current trusted Blender run.

The default CI input is the exact original Blender 4.3.2 captured receipt,
not a simulated successful Blender call. --blender executes the existing
trusted validator only against the original checked-in kit, also checks
actual failure produces no receipt. No scripts or data from pasted input.
"""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

PROJECT = Path(__file__).resolve().parent
REPO = PROJECT.parents[1]
KIT = REPO / "assets" / "city"
FIXTURE = REPO / "test" / "fixtures" / "city-blender-receipt.json"
PREFIX = "CITY_KIT_BLENDER_RECEIPT "

def blender_run(blender, folder, receipt):
    args = [str(blender), "-t", "2", "--background", "--factory-startup",
            "--disable-autoexec", "--python-exit-code", "1", "--python",
            str(KIT / "validate_blender.py"), "--", str(folder)]
    if receipt:
        args.append("--receipt")
    return subprocess.run(args, text=True, capture_output=True, timeout=90,
                          env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"))

def main():
    p = argparse.ArgumentParser()
    p.add_argument("godot")
    p.add_argument("--blender")
    args = p.parse_args()
    with tempfile.TemporaryDirectory(prefix="liminal-blender-receipt-") as tmp:
        base = Path(tmp)
        receipt = base / "actual-receipt.json"
        fixture = FIXTURE.read_bytes()
        if args.blender:
            source = blender_run(args.blender, KIT / "generated", True)
            assert source.returncode == 0, source.stdout + source.stderr
            rows = [line[len(PREFIX):] for line in source.stdout.splitlines() if line.startswith(PREFIX)]
            assert len(rows) == 1 and "CITY_KIT_BLENDER_OK" in source.stdout
            actual = (rows[0] + "\n").encode("ascii")
            assert actual == fixture, "Current original Blender receipt differs from reviewed checked-in evidence"
            receipt.write_bytes(actual)
            print("BLENDER_ORIGINAL_RECEIPT_ACTUAL_OK", flush=True)
            legacy = blender_run(args.blender, KIT / "generated", False)
            assert legacy.returncode == 0 and "CITY_KIT_BLENDER_OK" in legacy.stdout and PREFIX not in legacy.stdout
            broken = base / "invalid-kit"
            shutil.copytree(KIT / "generated", broken)
            asset = broken / "CITY_OfficeTower.glb"
            raw = asset.read_bytes()
            asset.write_bytes(raw[:-1] + bytes([raw[-1] ^ 1]))
            rejection = blender_run(args.blender, broken, True)
            assert rejection.returncode != 0 and PREFIX not in rejection.stdout, rejection.stdout + rejection.stderr
            asset.write_bytes(raw)
            (broken / "city-kit.blend").write_bytes(b"not a blend")
            rejection = blender_run(args.blender, broken, True)
            assert rejection.returncode != 0 and PREFIX not in rejection.stdout, rejection.stdout + rejection.stderr
            print("BLENDER_FAILED_CHECK_NO_RECEIPT_OK", flush=True)
        else:
            receipt.write_bytes(fixture)
            print("BLENDER_RECEIPT_CAPTURED_FIXTURE_ONLY", flush=True)

        def run(project, profile, *stage):
            for folder in ("data", "config", "cache"):
                (profile / folder).mkdir(parents=True, exist_ok=True)
            env = dict(os.environ, XDG_DATA_HOME=str(profile / "data"),
                       XDG_CONFIG_HOME=str(profile / "config"), XDG_CACHE_HOME=str(profile / "cache"))
            result = subprocess.run([args.godot, "--headless", "--path", str(project),
                "--script", "res://smoke_blender_receipt.gd", "--", str(receipt), *stage],
                env=env, text=True, capture_output=True, timeout=100)
            print(result.stdout, result.stderr, flush=True)
            assert result.returncode == 0 and "GODOT_3D_BLENDER_RECEIPT_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr
            assert not (profile / "data" / "liminal-os-3d-preview" / "city-layout-v1.json").exists()

        run(PROJECT, base / "normal-profile")
        run(PROJECT, base / "normal-profile")  # actual restart, no saved comparison
        # Same-size corruption after a real render cache was populated.
        changed = base / "tampered-project"
        shutil.copytree(PROJECT, changed, ignore=shutil.ignore_patterns(".godot", "build", "__pycache__"))
        (changed / ".blender-receipt-test-copy").write_text("Disposable only")
        run(changed, base / "tampered-profile", "cache-tamper")
        # Missing bundled bytes must produce Unavailable, never cached Match.
        (changed / "city_assets" / "CITY_OfficeTower.glb.raw").unlink()
        run(changed, base / "missing-profile", "unavailable")

if __name__ == "__main__":
    main()
