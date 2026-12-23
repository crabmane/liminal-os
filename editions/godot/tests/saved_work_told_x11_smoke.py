"""Ask the running Godot desktop what it tells a screen reader on the pages that hold saved work.

The desktop starts on a profile full of saved work, fixtures/saved-work.json, on a real X11
display beside a private message bus on which this check answers as an accessibility desktop
(tests/screen_reader_bus.py). On each page of the fixture's tour it reads everything the
application offers and compares it twice: with what the page itself has on it (every caption,
every text, what stands in the boxes), and with what saved_work_told.py names there from the
profile. Things that take the keyboard must have a name, and no two on one page the same.
Looking must leave the profile byte for byte.

The buttons are pressed by the stage; packaged_told_linux.py makes the same tour with real
keys in the packaged app. It does not run a screen reader, so it says nothing about how any of
them reads this aloud. No model, no network, no shell and no user file.

Usage: saved_work_told_x11_smoke.py [godot]
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from saved_work_told import FIXTURE, faults
from screen_reader_bus import Desktop
from screen_reader_x11_smoke import PROJECT, words


def inside(godot, out):
    desktop = Desktop()
    tour = {stop["screen"]: stop for stop in FIXTURE["tour"]}
    told, wrong, until = {}, [], time.monotonic() + 120
    with (out / "stage.log").open("w", encoding="utf-8") as log:
        app = subprocess.Popen([godot, "--path", str(PROJECT), "--display-driver", "x11", "--audio-driver", "Dummy",
                                "--script", "res://tests/saved_work_told_stage.gd", "--", "--screen-reader-stage", str(out)], stdout=log, stderr=subprocess.STDOUT)
        try:
            while app.poll() is None and time.monotonic() < until:
                desktop.listen(.01)
                if not (out / "ask").exists():
                    continue
                seen = json.loads((out / "ask").read_text(encoding="utf-8"))
                stop = tour[seen["screen"]]
                settled = time.monotonic() + 2
                while (found := words(seen, rows := desktop.tree()) + faults(stop, rows)) and time.monotonic() < settled:
                    desktop.listen(.05)
                told[seen["screen"]] = len(rows)
                wrong += [f"{seen['screen']}: {what}" for what in found]
                (out / "ask").unlink()
            code = app.wait(timeout=10)
        finally:
            app.kill()
            app.wait()
    text = (out / "stage.log").read_text(encoding="utf-8")
    assert not wrong, "\n".join(wrong + [text[-6000:]])
    assert code == 0 and "SAVED_WORK_STAGE_OK" in text and "SCRIPT ERROR" not in text, text
    assert list(told) == list(tour), told
    print(f"GODOT_SAVED_WORK_TOLD_OK:{len(told)} pages, {sum(told.values())} things told")


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--inside":
        inside(sys.argv[2], Path(sys.argv[3]))
        return
    if sys.platform != "linux":
        raise SystemExit("This check needs Linux and Xvfb.")
    found = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    if not found or not all(shutil.which(tool) for tool in ("xvfb-run", "dbus-run-session")):
        raise SystemExit("Godot, xvfb-run and dbus-run-session are needed. Usage: saved_work_told_x11_smoke.py [godot]")
    with tempfile.TemporaryDirectory(prefix="liminal-saved-told-") as tmp:
        env = {**os.environ, "HOME": tmp, **{key: tmp for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}}
        saved = Path(tmp, "godot", "app_userdata", "LIMINAL OS Godot", "colony-v1.json")
        saved.parent.mkdir(parents=True)
        saved.write_text(json.dumps(FIXTURE["profile"], ensure_ascii=False), encoding="utf-8")
        run = subprocess.run(["xvfb-run", "-a", "-s", "-screen 0 1280x860x24", "dbus-run-session", "--", sys.executable, str(Path(__file__).resolve()),
                              "--inside", str(Path(found).resolve()), tmp], env=env, capture_output=True, text=True, timeout=200)
    assert run.returncode == 0, run.stdout + run.stderr
    print(run.stdout.strip().splitlines()[-1])


if __name__ == "__main__":
    main()
