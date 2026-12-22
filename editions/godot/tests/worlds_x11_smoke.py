"""Draw the seven painted worlds on a real X11 display and check what they show.

At the smallest size the desktop allows, near the default size and in a large window: every world
has a picture of its own with its exact name whole on a plate, each room stands whole in the
window, nothing moves except what is outside the window of a train on a ride, low effects take
away SOMNIA's clouds and nothing else, SOMNIA lists every room of the outpost by its whole name in
its place, the four green screens of AFTERHOURS are plain and alike, and DEAD SIGNAL has the six
lines on its terminal and the lights on its racks. It says nothing about beauty, other window systems or a hands-on look.
No model, no network, no shell and no user file.

Usage: worlds_x11_smoke.py [godot] [folder]. With a folder, one picture of each size is left there.
"""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]


def main():
    if sys.platform != "linux":
        raise SystemExit("This check needs Linux and Xvfb.")
    found = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    display = shutil.which("xvfb-run")
    if not found or not display:
        raise SystemExit("Godot and xvfb-run are needed. Usage: worlds_x11_smoke.py [godot] [folder]")
    with tempfile.TemporaryDirectory(prefix="liminal-worlds-") as tmp:
        out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(tmp)
        out.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, "HOME": tmp, **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        stage = subprocess.run([display, "-a", "-s", "-screen 0 1280x860x24", str(Path(found).resolve()), "--path", str(PROJECT),
                                "--display-driver", "x11", "--audio-driver", "Dummy", "--script", "res://tests/worlds_x11_stage.gd",
                                "--", "--worlds-stage", str(out)], env=env, capture_output=True, text=True, timeout=120)
        logs = stage.stdout.splitlines() + stage.stderr.splitlines()
        assert stage.returncode == 0 and "WORLDS_STAGE_OK:3 sizes" in logs, stage.stdout + stage.stderr
        assert not any("SCRIPT ERROR" in line for line in logs), stage.stderr
        assert len(list(out.glob("*.png"))) == 21
    print("GODOT_WORLDS_X11_OK")


if __name__ == "__main__":
    main()
