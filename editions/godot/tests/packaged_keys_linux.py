"""Drive the packaged Linux app with real X11 keys and watch what it saves.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-keys.json to the focused window: F6, Shift+Tab, Enter, Enter, Tab and
Enter to choose a fixed light, Tab and Enter to turn the strong keyboard focus on. Up to the
first choice the app must have written no profile; after each choice the profile file on
disk must hold exactly that choice. The window is then asked to close, the app must exit by
itself and release its writer lease, and a second start on the same folder must leave the
profile byte for byte until the keys choose another light.

The keyboard focus cannot be read from outside the app. packaged_keys_source_smoke.py checks
the same fixture on the source scene, where it can. The wait before the first key is a fixed
pause after the window and the writer lease appear; nothing here reads the screen. Linux x64
only. No pointer, screen reader, installer or signature is exercised.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each start and each step, for a person reading the run. The
test does not look at the pictures. When a step fails and convert is on the path too, the
last pictures are printed small, as base64 lines marked PACKAGED_KEYS_PICTURE, so they can be
read from the job log alone.
"""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-keys.json").read_text(encoding="utf-8"))
PROFILE = "colony-v1.json"
TITLE = "LIMINAL OS Godot"
SHOTS = os.environ.get("LIMINAL_KEYS_SHOTS", "")
SETTLE = 3.0


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    app = str(Path(sys.argv[1]).resolve())
    counts = {"keys": 0, "saves": 0, "shots": 0}

    def shot(name):
        if not SHOTS or not shutil.which("import"):
            return
        counts["shots"] += 1
        word = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
        subprocess.run(["import", "-window", "root", str(Path(SHOTS) / f"{counts['shots']:02d}-{word}.png")],
                       capture_output=True, timeout=30, check=False)

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-keys-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1")
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        log = Path(tmp) / "app.log"

        def listing():
            return sorted(str(path.relative_to(home)) for path in home.rglob("*"))

        def pictures():
            # The last pictures, small and in few colors, as text in the log.
            if not SHOTS or not shutil.which("convert"):
                return
            for picture in sorted(Path(SHOTS).glob("*.png"))[-6:]:
                small = Path(tmp) / ("small-" + picture.name)
                made = subprocess.run(["convert", str(picture), "-resize", "800x500", "-colors", "24", "-strip", "png8:" + str(small)],
                                      capture_output=True, timeout=60, check=False)
                if made.returncode != 0 or not small.is_file():
                    print(f"PACKAGED_KEYS_PICTURE {picture.name} unavailable")
                    continue
                text = base64.b64encode(small.read_bytes()).decode("ascii")
                for index in range(0, len(text), 3000):
                    print(f"PACKAGED_KEYS_PICTURE {picture.name} {index // 3000:04d} {text[index:index + 3000]}")
            sys.stdout.flush()

        def tool(*args):
            result = subprocess.run(["xdotool", *args], capture_output=True, text=True, timeout=30)
            assert result.returncode == 0, f"xdotool {args} failed: {result.stdout}{result.stderr}"
            return result.stdout

        def profile_bytes():
            files = list(home.rglob(PROFILE))
            assert len(files) <= 1, files
            return files[0].read_bytes() if files else None

        def watched(raw):
            if raw is None:
                return None
            whole = json.loads(raw.decode("utf-8"))
            return {field: whole.get(field) for field in FIXTURE["watched"]}

        def leases():
            return [path for path in home.rglob("owner") if path.parent.name == PROFILE + ".writer"]

        def fail(message, process):
            text = log.read_text(encoding="utf-8", errors="replace") if log.exists() else ""
            shot("failed")
            pictures()
            raise AssertionError(f"{message}\nrunning={process.poll() is None}\n{listing()}\n{text[-3000:]}")

        def start():
            out = log.open("ab")
            process = subprocess.Popen([app, "--display-driver", "x11", "--audio-driver", "Dummy"], env=env, stdout=out, stderr=subprocess.STDOUT)
            out.close()
            window = ""
            deadline = time.monotonic() + 60
            while time.monotonic() < deadline and process.poll() is None:
                found = subprocess.run(["xdotool", "search", "--onlyvisible", "--pid", str(process.pid), "--name", TITLE],
                                       capture_output=True, text=True, timeout=30).stdout.split()
                if found and leases():
                    window = found[0]
                    break
                time.sleep(0.2)
            if not window:
                fail("The packaged app showed no window or took no writer lease.", process)
            tool("windowfocus", "--sync", window)
            time.sleep(SETTLE)
            shot("started")
            return process, window

        def journey(process, steps, before):
            for step in steps:
                tool("key", "--clearmodifiers", "--delay", "120", *([step["key"]] * step["times"]))
                counts["keys"] += step["times"]
                want = step["saved"]
                if want == watched(before):
                    # Nothing may be saved by this step: the file stays as it was, or stays absent.
                    time.sleep(0.8)
                    if profile_bytes() != before:
                        fail(f"{step['name']} changed the saved profile: {watched(profile_bytes())}", process)
                else:
                    deadline = time.monotonic() + 15
                    while time.monotonic() < deadline and watched(profile_bytes()) != want:
                        time.sleep(0.2)
                    if watched(profile_bytes()) != want:
                        fail(f"{step['name']} did not save {want}: found {watched(profile_bytes())}", process)
                    before = profile_bytes()
                    counts["saves"] += 1
                if process.poll() is not None:
                    fail(f"The app ended during {step['name']}.", process)
                shot(step["name"])
            return before

        def close(process, window):
            # Ask the window to close, as its close button would; the app must end by itself.
            tool("windowquit", window)
            try:
                code = process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                process.kill()
                fail("The app did not exit after its window was asked to close.", process)
            assert code == 0 and not leases(), f"exit {code}, leases {leases()}, {listing()}"

        process, window = start()
        try:
            assert profile_bytes() is None, f"A first start wrote a profile: {listing()}"
            kept = journey(process, FIXTURE["first"], None)
            close(process, window)
        finally:
            if process.poll() is None:
                process.kill()
        assert profile_bytes() == kept and watched(kept) == FIXTURE["first"][-1]["saved"]

        process, window = start()
        try:
            assert profile_bytes() == kept, "A second start changed the saved profile before any key."
            last = journey(process, FIXTURE["restart"], kept)
            close(process, window)
        finally:
            if process.poll() is None:
                process.kill()
        assert profile_bytes() == last and watched(last) == FIXTURE["restart"][-1]["saved"]
        text = log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, text[-3000:]
    print("GODOT_PACKAGED_KEYS_OK " + json.dumps({"keys": counts["keys"], "saves": counts["saves"], "starts": 2, **FIXTURE["restart"][-1]["saved"]}))


if __name__ == "__main__":
    main()
