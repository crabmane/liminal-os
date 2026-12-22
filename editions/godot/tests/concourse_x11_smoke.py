"""Draw the proposed Service Concourse on a real X11 display and check what can be seen and clicked.

At the smallest size the desktop allows, near the default size and in a large window: every floor
cell is in view, the four signs have their exact words, lie apart and cover no floor, and a line
leads from each to what it names; every piece of the kit can be seen where the data puts it; the
walker can be seen on every cell; nothing moves by itself; a click on a sign reads it, on a cell
walks there and on the railway void does nothing. It says nothing about beauty, other window
systems or a hands-on look.
No model, no network, no shell and no user file.

Usage: concourse_x11_smoke.py [godot] [folder]. With a folder, one picture of each size is left there.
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
        raise SystemExit("Godot and xvfb-run are needed. Usage: concourse_x11_smoke.py [godot] [folder]")
    with tempfile.TemporaryDirectory(prefix="liminal-concourse-") as tmp:
        out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(tmp)
        out.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, "HOME": tmp, **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        stage = subprocess.run([display, "-a", "-s", "-screen 0 1280x860x24", str(Path(found).resolve()), "--path", str(PROJECT),
                                "--display-driver", "x11", "--audio-driver", "Dummy", "--script", "res://tests/concourse_x11_stage.gd",
                                "--", "--concourse-stage", str(out)], env=env, capture_output=True, text=True, timeout=120)
        logs = stage.stdout.splitlines() + stage.stderr.splitlines()
        assert stage.returncode == 0 and "CONCOURSE_STAGE_OK:3 sizes" in logs, stage.stdout + stage.stderr
        assert not any("SCRIPT ERROR" in line for line in logs), stage.stderr
        assert len(list(out.glob("concourse *.png"))) == 3
    print("GODOT_CONCOURSE_X11_OK")


if __name__ == "__main__":
    main()
