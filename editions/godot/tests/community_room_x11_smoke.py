"""Draw approved community rooms on a real X11 display and check what can be seen and clicked.

The furnished example a person can fill in, at three sizes, then the smallest map, the largest and
one with thick walls, and twelve maps made by dice, which keep to the format and nothing else. In
each: the whole room is in view above its name, one frame is cheap, nothing moves by itself, a click
leads to every place a way leads to and to no other, whoever stands there can be seen, and the
arrow keys, Enter on the exit or a door and Escape do what they say. Each of the eight pieces, a
notice and a door, open and shut, shows where the map has it and looks like no other, a door in the
back wall stands in it, and no colour makes floor and wall alike or glaring. Tall walls
stand only at the back, the exit stays plain among as many lamps as fit, and a name of piled letters
is not drawn over the room. It says nothing about beauty, other window systems or a hands-on look.
No model, no network, no shell and no user file.

Usage: community_room_x11_smoke.py [godot] [folder]. With a folder, one picture of each size is left there.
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
        raise SystemExit("Godot and xvfb-run are needed. Usage: community_room_x11_smoke.py [godot] [folder]")
    with tempfile.TemporaryDirectory(prefix="liminal-room-") as tmp:
        out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(tmp)
        out.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, "HOME": tmp, **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        stage = subprocess.run([display, "-a", "-s", "-screen 0 1280x860x24", str(Path(found).resolve()), "--path", str(PROJECT),
                                "--display-driver", "x11", "--audio-driver", "Dummy", "--script", "res://tests/community_room_x11_stage.gd",
                                "--", "--community-room-stage", str(out)], env=env, capture_output=True, text=True, timeout=120)
        logs = stage.stdout.splitlines() + stage.stderr.splitlines()
        assert stage.returncode == 0 and any(line.startswith("COMMUNITY_ROOM_STAGE_OK:") for line in logs), stage.stdout + stage.stderr
        assert not any("SCRIPT ERROR" in line for line in logs), stage.stderr
        assert len(list(out.glob("room *.png"))) == 3
    print("GODOT_COMMUNITY_ROOM_X11_OK")


if __name__ == "__main__":
    main()
