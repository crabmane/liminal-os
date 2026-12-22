"""Open POOLNET in the packaged Linux app with real X11 keys, use it, and watch what it saves.

The argument is the packaged app's own executable. Run inside a disposable X11 server
(xvfb-run) with xdotool on the path. The app is started as shipped, in a window, with a data
folder made for the run; nothing names a script. xdotool sends the keys of
fixtures/packaged-poolnet.json to the focused window: F6, Tab to the POOLNET door and Enter;
Tab to the ventilation volume, Right twelve times (30 to 42), Tab to its Save button and Enter; Tab to
the start button and Enter; Enter into the writing room, the letters of a short draft, Escape
to Save and Enter; back, Tab to ending the session early and Enter. Up to the first Save the
app must have written no profile. A step the fixture gives no "saves" must leave the profile
file byte for byte. A step that saves must change the named part of the profile and nothing
else, to exactly what the fixture says, with every clock reading taken during this run and
the ended session the same one that was started. The first Save creates the file, so there is
nothing to compare its other parts with. The window is then asked to close, the app
must exit by itself and release its writer lease, and a second start on the same folder must
leave the profile byte for byte until the keys raise the saved volume by three, start a
second session and add a word to the end of the saved draft. A volume of 45 and a draft that
begins with the first run's words show the second start read what the first one saved.

The keyboard focus cannot be read from outside the app. packaged_poolnet_source_smoke.py
checks the same fixture on the source scene, where it can. Nothing here reads the screen, and
no sound is played or listened for: the Play button is never pressed. Linux only. No pointer,
screen reader, installer or signature is exercised.

The key listener, the close request and the reasons for sending each key by its keycode are
those of packaged_keys_linux.py, and the listener's ear on the app's inner windows is that of
packaged_work_linux.py; this imports both. Each press the X server delivers to the app's
windows must be the fixture's key, in order, with no Shift, Control, Alt or Super held;
that holds for Escape too, which alone is given to xdotool by name because its keycode, 9,
would be read as the 9 key;
otherwise the step fails as "not delivered as named", which is a fault of the rehearsal and
not of the app. When a step fails, the delivered keys of every step are printed as
PACKAGED_POOLNET_DELIVERED lines: + is a press, - a release, then keycode/modifiers.

When LIMINAL_KEYS_SHOTS names a folder and ImageMagick's import is on the path, a picture of
the screen is kept there after each start and each step, for a person reading the run. The
test does not look at the pictures. When a step fails and convert is on the path too, the
last pictures are printed small, as base64 lines marked PACKAGED_POOLNET_PICTURE.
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
from packaged_keys_linux import HELD, PROFILE, SETTLE, TITLE, Listener
from packaged_work_linux import Ear
import packaged_poolnet_expect as expect

SHOTS = os.environ.get("LIMINAL_KEYS_SHOTS", "")


def main():
    if sys.platform != "linux" or not os.environ.get("DISPLAY") or len(sys.argv) != 2 or not Path(sys.argv[1]).is_file():
        raise SystemExit("Run on Linux inside a disposable X11 server and give the packaged app's executable.")
    if not shutil.which("xdotool"):
        raise SystemExit("xdotool not found.")
    app = str(Path(sys.argv[1]).resolve())
    counts = {"keys": 0, "saves": 0, "shots": 0}
    delivered = []
    ears = {}
    began = int(time.time())

    def shot(name):
        if not SHOTS or not shutil.which("import"):
            return
        counts["shots"] += 1
        word = "".join(letter if letter.isalnum() else "-" for letter in name.lower())
        subprocess.run(["import", "-window", "root", str(Path(SHOTS) / f"poolnet-{counts['shots']:02d}-{word}.png")],
                       capture_output=True, timeout=30, check=False)

    with tempfile.TemporaryDirectory(prefix="liminal-packaged-poolnet-") as tmp:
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
            for picture in sorted(Path(SHOTS).glob("poolnet-*.png"))[-6:]:
                small = Path(tmp) / ("small-" + picture.name)
                made = subprocess.run(["convert", str(picture), "-resize", "800x500", "-colors", "24", "-strip", "png8:" + str(small)],
                                      capture_output=True, timeout=60, check=False)
                if made.returncode != 0 or not small.is_file():
                    print(f"PACKAGED_POOLNET_PICTURE {picture.name} unavailable")
                    continue
                text = base64.b64encode(small.read_bytes()).decode("ascii")
                for index in range(0, len(text), 3000):
                    print(f"PACKAGED_POOLNET_PICTURE {picture.name} {index // 3000:04d} {text[index:index + 3000]}")
            sys.stdout.flush()

        def tool(*args):
            result = subprocess.run(["xdotool", *args], capture_output=True, text=True, timeout=60)
            assert result.returncode == 0, f"xdotool {args} failed: {result.stdout}{result.stderr}"
            return result.stdout

        def profile_bytes():
            files = list(home.rglob(PROFILE))
            assert len(files) <= 1, files
            return files[0].read_bytes() if files else None

        def whole(raw):
            # The whole profile; None where there is no file or it is caught half written.
            if raw is None:
                return None
            try:
                parsed = json.loads(raw.decode("utf-8"))
            except ValueError:
                return None
            return parsed if isinstance(parsed, dict) else None

        def leases():
            return [path for path in home.rglob("owner") if path.parent.name == PROFILE + ".writer"]

        def told(seen):
            return " ".join(f"{'+' if pressed else '-'}{code}/{state:#x}" for pressed, code, state in seen) or "none"

        def fail(message, process):
            text = log.read_text(encoding="utf-8", errors="replace") if log.exists() else ""
            shot("failed")
            for name, seen in delivered:
                print(f"PACKAGED_POOLNET_DELIVERED {name}: {told(seen)}")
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
            # While the writing room's page is edited the engine gives the keyboard to a small
            # window of its own inside the app's window, so the listener hears that one too.
            ears["now"] = Ear(window)
            time.sleep(SETTLE)
            shot("started")
            return process

        def matches(raw, step):
            # None when the file holds what the step should leave; otherwise what is wrong with it.
            part = expect.watched(whole(raw))
            try:
                found = expect.shaped(part, began, int(time.time()))
            except AssertionError as problem:
                return str(problem)
            return None if found == expect.want(step) else f"found {part}"

        def journey(process, steps, before):
            for step in steps:
                # Each key by its keycode, so xdotool adds no modifier of its own. The listener checks either way.
                names = expect.keys(step)
                codes = [ears["now"].code(name) for name in names]
                assert all(codes), f"{step['name']}: this keyboard has no key for one of {names}."
                # Escape goes by its name: its keycode is 9, and xdotool reads a bare digit as that digit's key.
                tool("key", "--clearmodifiers", "--delay", "120", *[name if code < 10 else str(code) for name, code in zip(names, codes)])
                counts["keys"] += len(codes)
                seen = ears["now"].read()
                delivered.append((step["name"], seen))
                # Every press, in order, must be the key the fixture names with nothing held.
                arrived = [(key, state & HELD) for pressed, key, state in seen if pressed]
                if arrived != [(code, 0) for code in codes]:
                    fail(f"{step['name']}: not delivered as named. The X server gave the app's window {len(arrived)} presses for {len(codes)} keys ({' '.join(names)}); see PACKAGED_POOLNET_DELIVERED.", process)
                if "saves" not in step:
                    # Nothing may be saved by this step: the file stays as it was, or stays absent.
                    time.sleep(0.8)
                    if profile_bytes() != before:
                        fail(f"{step['name']} changed the saved profile: {expect.watched(whole(profile_bytes()))}", process)
                    if matches(before, step):
                        fail(f"{step['name']}: the fixture expects {step['saved']} on disk here: {matches(before, step)}", process)
                else:
                    deadline = time.monotonic() + 15
                    while time.monotonic() < deadline and (profile_bytes() == before or matches(profile_bytes(), step)):
                        time.sleep(0.2)
                    after = profile_bytes()
                    if after == before or matches(after, step):
                        fail(f"{step['name']} did not save {step['saved']}: {matches(after, step) or 'nothing was written'}", process)
                    was, now = whole(before), whole(after)
                    if was is not None and not expect.only(was, now, step["saves"]):
                        fail(f"{step['name']} changed more than {step['saves']}: {sorted(field for field in set(was) | set(now) if was.get(field) != now.get(field))}", process)
                    if not expect.follows(expect.watched(was), expect.watched(now)):
                        fail(f"{step['name']} did not start or end exactly one session: {expect.watched(was)} then {expect.watched(now)}", process)
                    before = after
                    counts["saves"] += 1
                if process.poll() is not None:
                    fail(f"The app ended during {step['name']}.", process)
                shot(step["name"])
            return before

        def close(process):
            # Ask the window to close, as its close button would; the app must end by itself.
            listener = ears.pop("now")
            listener.ask_to_close()
            listener.close()
            try:
                code = process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                process.kill()
                fail("The app did not exit after its window was asked to close.", process)
            assert code == 0 and not leases(), f"exit {code}, leases {leases()}, {listing()}"

        # A bare X server has no window manager to name the close request before the app
        # starts, so this client names it first and stays connected until the run ends.
        ears["desk"] = Listener(None)
        process = start()
        try:
            assert profile_bytes() is None, f"A first start wrote a profile: {listing()}"
            kept = journey(process, expect.FIXTURE["first"], None)
            close(process)
        finally:
            if process.poll() is None:
                process.kill()
        assert profile_bytes() == kept, "Closing the app changed the saved profile."

        process = start()
        try:
            assert profile_bytes() == kept, "A second start changed the saved profile before any key."
            last = journey(process, expect.FIXTURE["restart"], kept)
            close(process)
        finally:
            if process.poll() is None:
                process.kill()
        assert profile_bytes() == last, "Closing the app changed the saved profile."
        ears.pop("desk").close()
        text = log.read_text(encoding="utf-8", errors="replace")
        assert "ERROR:" not in text, text[-3000:]
        end = expect.watched(whole(last))
    print("GODOT_PACKAGED_POOLNET_OK " + json.dumps({
        "keys": counts["keys"], "saves": counts["saves"], "starts": 2, "level": end["poolnet_audio"]["level"],
        "draft": end["poolnet_desk"]["draft"], "ended_sessions": len(end["poolnet"]["history"]),
        "session_running": bool(end["poolnet"]["active"]),
        "first_session_seconds": end["poolnet"]["history"][0]["elapsed_seconds"]}))


if __name__ == "__main__":
    main()
