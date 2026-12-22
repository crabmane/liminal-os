"""Press the two real copy buttons with a real pointer and read the real clipboard back.

The headless desktop has no clipboard, so the other rehearsals stop at the reviewed export.
This one starts its own X server (Xvfb) behind a one-time access cookie, so it never touches
the display, pointer or clipboard of whoever runs it. One disposable profile is seeded through
the real screens at the mall: one approved CROSSROADS canon entry and one quoted ABYSSAL
citation. Then each stage is a new desktop process on the real X11 display driver:

- crossroads-copy and abyssal-copy open the reviewed export and wait. The clipboard has no
  owner. This driver, a second X client, moves the X pointer onto the copy button and clicks
  it through the XTEST extension. The status line must confirm the copy, and the CLIPBOARD
  selection, read over this driver's own X connection while the app is still open, must hold
  exactly the bytes shown for review, which must be the export rebuilt here from the saved
  profile. Copying must leave the profile byte for byte as it was.
- crossroads-stale and abyssal-stale change the saved record while its review is on screen
  (the one direct store call in the stage script), then click the same way. The app must
  refuse, and the clipboard must still have no owner.

Limits: Linux X11 from source on a software-rendered virtual display with no window manager
and no clipboard manager, so the driver gives the app's window keyboard focus before each
click, and the copy is there only while the app runs. No Wayland, Windows, macOS or packaged
build, no paste into another application, and no screen reader.
No model, no network, no shell and no user file.
"""
import ctypes
import ctypes.util
import json
import os
from pathlib import Path
import select
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
COAST = "Lantern Coast"
BELL = "The Tide Bell"
FIRST = "The bell rings twice before a storm — für Zoë, 潮."
NOTE = "Harbor ledger"
CLAIM = "12 lanterns were issued to the night crew — naïve count, 灯"
SOURCE = f"Harbor ledger, night shift\n\n{CLAIM}.\nOnly 9 lanterns came back at dawn."
JUNE = {"id": 1, "name": "June"}
CANON = {"revision": 1, "title": BELL, "body": FIRST, "characters": [1]}
COPIED = {"crossroads": "Reviewed canon copied to your clipboard.", "abyssal": "Citation report copied."}
REFUSED = {"crossroads": "Canon changed. Preview the export again.", "abyssal": "Citations changed. Review a fresh report."}
SELECTION_NOTIFY = 31


class SelectionEvent(ctypes.Structure):
    _fields_ = [("type", ctypes.c_int), ("serial", ctypes.c_ulong), ("send_event", ctypes.c_int),
                ("display", ctypes.c_void_p), ("requestor", ctypes.c_ulong), ("selection", ctypes.c_ulong),
                ("target", ctypes.c_ulong), ("property", ctypes.c_ulong), ("time", ctypes.c_ulong)]


class SecondClient:
    """An X client of its own: it clicks through XTEST and reads the CLIPBOARD selection."""

    def __init__(self):
        pointer, word, number, text = ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_char_p
        x11 = ctypes.CDLL(ctypes.util.find_library("X11") or "libX11.so.6")
        xtst = ctypes.CDLL(ctypes.util.find_library("Xtst") or "libXtst.so.6")
        for library, name, result, arguments in (
                (x11, "XOpenDisplay", pointer, [text]),
                (x11, "XDefaultRootWindow", word, [pointer]),
                (x11, "XCreateSimpleWindow", word, [pointer, word] + [number] * 2 + [ctypes.c_uint] * 3 + [word] * 2),
                (x11, "XInternAtom", word, [pointer, text, number]),
                (x11, "XGetSelectionOwner", word, [pointer, word]),
                (x11, "XConvertSelection", number, [pointer] + [word] * 5),
                (x11, "XPending", number, [pointer]),
                (x11, "XNextEvent", number, [pointer, pointer]),
                (x11, "XGetWindowProperty", number, [pointer, word, word, ctypes.c_long, ctypes.c_long, number, word]
                 + [ctypes.POINTER(kind) for kind in (word, number, word, word, pointer)]),
                (x11, "XFree", number, [pointer]),
                (x11, "XSync", number, [pointer, number]),
                (x11, "XQueryPointer", number, [pointer, word] + [ctypes.POINTER(word)] * 2
                 + [ctypes.POINTER(number)] * 4 + [ctypes.POINTER(ctypes.c_uint)]),
                (x11, "XSetInputFocus", number, [pointer, word, number, word]),
                (xtst, "XTestQueryExtension", number, [pointer] + [ctypes.POINTER(number)] * 4),
                (xtst, "XTestFakeMotionEvent", number, [pointer, number, number, number, word]),
                (xtst, "XTestFakeButtonEvent", number, [pointer, ctypes.c_uint, number, word])):
            function = getattr(library, name)
            function.restype, function.argtypes = result, arguments
            setattr(self, name, function)
        self.display = self.XOpenDisplay(None)
        if not self.display:
            return
        unused = [ctypes.c_int() for _ in range(4)]
        assert self.XTestQueryExtension(self.display, *unused), "the private X server has no XTEST extension"
        self.window = self.XCreateSimpleWindow(self.display, self.XDefaultRootWindow(self.display), 0, 0, 1, 1, 0, 0, 0)
        self.atoms = {name: self.XInternAtom(self.display, name.encode(), 0)
                      for name in ("CLIPBOARD", "UTF8_STRING", "INCR", "LIMINAL_REHEARSAL")}

    def owner(self):
        self.XSync(self.display, 0)
        return self.XGetSelectionOwner(self.display, self.atoms["CLIPBOARD"])

    def click(self, x, y):
        """Move the pointer there and press and release its left button, as a person would.

        The private display has no window manager, so nothing has given the app's window the
        keyboard focus a window manager gives a window when it opens. The app then takes focus
        itself on the press, and the focus change makes it drop that half-finished click. So
        the window under the pointer is focused first, the one thing done here in a window
        manager's place.
        """
        self.XTestFakeMotionEvent(self.display, -1, x, y, 0)
        self.XSync(self.display, 0)
        time.sleep(0.3)
        root, under, mask = ctypes.c_ulong(), ctypes.c_ulong(), ctypes.c_uint()
        places = [ctypes.c_int() for _ in range(4)]
        assert self.XQueryPointer(self.display, self.XDefaultRootWindow(self.display), root, under, *places, mask)
        assert (places[0].value, places[1].value) == (x, y) and under.value, "the pointer is not over a window"
        self.XSetInputFocus(self.display, under.value, 1, 0)
        self.XSync(self.display, 0)
        time.sleep(0.3)
        for down in (1, 0):
            self.XTestFakeButtonEvent(self.display, 1, down, 0)
            self.XSync(self.display, 0)
            time.sleep(0.1)

    def clipboard(self):
        """The bytes the CLIPBOARD owner hands to another client that asks for UTF-8 text."""
        atoms = self.atoms
        self.XConvertSelection(self.display, atoms["CLIPBOARD"], atoms["UTF8_STRING"], atoms["LIMINAL_REHEARSAL"], self.window, 0)
        self.XSync(self.display, 0)
        event = ctypes.create_string_buffer(192)
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if not self.XPending(self.display):
                time.sleep(0.02)
                continue
            self.XNextEvent(self.display, event)
            answer = SelectionEvent.from_buffer(event)
            if answer.type != SELECTION_NOTIFY:
                continue
            assert answer.property == atoms["LIMINAL_REHEARSAL"], "the clipboard owner refused to hand over UTF-8 text"
            kind, width, count, left = ctypes.c_ulong(), ctypes.c_int(), ctypes.c_ulong(), ctypes.c_ulong()
            data = ctypes.c_void_p()
            status = self.XGetWindowProperty(self.display, self.window, answer.property, 0, 1 << 24, 1, 0,
                                             *(ctypes.byref(value) for value in (kind, width, count, left, data)))
            assert status == 0 and kind.value == atoms["UTF8_STRING"] and width.value == 8 and left.value == 0, \
                "the clipboard was not handed over as one piece of UTF-8 text"
            copied = ctypes.string_at(data, count.value)
            self.XFree(data)
            return copied
        raise AssertionError("the clipboard owner did not answer within five seconds")


def private_display(folder):
    """Start an X server that only holders of a fresh cookie can reach. Returns it and its name."""
    xvfb = shutil.which("Xvfb")
    if not xvfb:
        raise SystemExit("Xvfb not found. This rehearsal only ever runs on its own virtual display.")
    cookie = folder / "xauthority"
    field = lambda data: len(data).to_bytes(2, "big") + data
    cookie.write_bytes((65535).to_bytes(2, "big") + field(b"") + field(b"") + field(b"MIT-MAGIC-COOKIE-1") + field(os.urandom(16)))
    cookie.chmod(0o600)
    reader, writer = os.pipe()
    server = subprocess.Popen([xvfb, "-displayfd", str(writer), "-screen", "0", "1280x800x24", "-nolisten", "tcp", "-auth", str(cookie)],
                              pass_fds=[writer], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    os.close(writer)
    try:
        # The server writes the number and the line end separately, and dies if the pipe closes between.
        number = b""
        while not number.endswith(b"\n"):
            if not select.select([reader], [], [], 20)[0]:
                raise SystemExit("The private X server did not start within twenty seconds.")
            part = os.read(reader, 16)
            if not part:
                raise SystemExit("The private X server did not start.")
            number += part
        number = number.strip()
        if not number.isdigit():
            raise SystemExit("The private X server did not start.")
    except BaseException:
        server.kill()
        raise
    finally:
        os.close(reader)
    return server, ":" + number.decode(), cookie


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation and X11.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = [str(Path(found).resolve()), "--path", str(PROJECT), "--audio-driver", "Dummy"]
    stage_script = ["--script", "res://tests/clipboard_x11_stage.gd", "--", "--clipboard-x11-stage"]

    with tempfile.TemporaryDirectory(prefix="liminal-clipboard-x11-") as tmp:
        tmp = Path(tmp)
        home, link, empty = tmp / "home", tmp / "link", tmp / "no-cookie"
        home.mkdir()
        link.mkdir()
        empty.touch()
        env = {key: value for key, value in os.environ.items() if key not in ("WAYLAND_DISPLAY", "DISPLAY", "XAUTHORITY")}
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})

        def finished(stage, result_code, output):
            logs = output.splitlines()
            assert result_code == 0 and f"CLIPBOARD_X11_OK:{stage}" in logs, output
            assert not any(line.startswith("SCRIPT ERROR") for line in logs), output

        # Seeded through the real screens, with no display at all.
        seeded = subprocess.run(godot + ["--headless"] + stage_script + ["seed", str(link)], env=env,
                                capture_output=True, text=True, timeout=60)
        finished("seed", seeded.returncode, seeded.stdout + seeded.stderr)
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        stored = read()
        world = {"id": 1, "title": COAST, "characters": [JUNE], "entries": [{"id": 1, "draft": {}, "canon": [CANON]}]}
        assert stored["crossroads"] == {"version": 1, "universes": [world]}, stored["crossroads"]
        assert stored["notes"][NOTE] == SOURCE, stored["notes"]
        cited, = stored["abyssal"]["rows"]
        assert (cited["id"], cited["note"], cited["claim"], cited["assessment"], cited["line"]) == (1, NOTE, CLAIM, "confirmed_in_source", 3), cited

        # What each export must be, rebuilt from the saved profile without the app's export code.
        expected = {
            "crossroads": {"version": 2, "universe": {"id": 1, "title": COAST}, "characters": [JUNE],
                           "canon": [dict(CANON, id=1, status="canon")]},
            "abyssal": {"version": 2, "claims": {"inferred": [], "unknown": [], "confirmed_in_source": [{
                "id": 1, "note": NOTE, "claim": CLAIM, "utc": cited["utc"], "status": "current",
                "reviewed_assessment": "confirmed_in_source", "assessment": "confirmed_in_source",
                "source_line": 3, "source_revision_sha256": cited["digest"]}]}}}

        server, display, cookie = private_display(tmp)
        try:
            # The display really is private: no cookie, no connection. Xlib's complaint is not kept.
            os.environ.update({"DISPLAY": display, "XAUTHORITY": str(empty)})
            sys.stderr.flush()
            errors, nowhere = os.dup(2), os.open(os.devnull, os.O_WRONLY)
            try:
                os.dup2(nowhere, 2)
                assert not SecondClient().display, "the private X server let in a client without the cookie"
            finally:
                os.dup2(errors, 2)
                os.close(errors)
                os.close(nowhere)
            os.environ["XAUTHORITY"] = str(cookie)
            client = SecondClient()
            assert client.display, "could not reach the private X server"
            desktop_env = dict(env, DISPLAY=display, XAUTHORITY=str(cookie), LIBGL_ALWAYS_SOFTWARE="1")

            def waited(name, app, log, seconds):
                deadline = time.monotonic() + seconds
                message = link / name
                while not message.exists():
                    assert app.poll() is None and time.monotonic() < deadline, f"no {name}:\n{log.read_text()}"
                    time.sleep(0.05)
                return json.loads(message.read_text(encoding="utf-8"))

            def rehearse(world_name, stale):
                step = world_name + ("-stale" if stale else "-copy")
                log = tmp / (step + ".log")
                with log.open("w") as out:
                    app = subprocess.Popen(godot + ["--display-driver", "x11"] + stage_script + [step, str(link)],
                                           env=desktop_env, stdout=out, stderr=subprocess.STDOUT)
                try:
                    target = waited(step + "-target.json", app, log, 90)
                    assert client.owner() == 0, "something owned the clipboard before the copy button was clicked"
                    client.click(target["x"], target["y"])
                    pressed = waited(step + "-pressed.json", app, log, 30)
                    copied = None
                    if stale:
                        assert pressed["status"] == REFUSED[world_name], pressed
                        time.sleep(0.5)
                        assert client.owner() == 0, "a refused copy still took the clipboard"
                    else:
                        assert pressed["status"] == COPIED[world_name], pressed
                        assert client.owner() != 0, "the copy button was pressed but nothing owns the clipboard"
                        copied = client.clipboard()
                        assert copied == target["shown"].encode("utf-8"), "the clipboard does not hold the bytes shown for review"
                    (link / (step + "-read")).touch()
                    app.wait(timeout=30)
                finally:
                    if app.poll() is None:
                        app.kill()
                        app.wait()
                finished(step, app.returncode, log.read_text())
                assert client.owner() == 0, "the clipboard still has an owner after the app closed"
                return copied

            for world_name in ("crossroads", "abyssal"):
                before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
                copied = json.loads(rehearse(world_name, False))
                assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"copying from {world_name} changed the profile"
                assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
                if world_name == "abyssal":
                    assert "not that the claim is true" in copied.pop("verification"), "the report lost its warning"
                assert copied == expected[world_name], copied

            # The record changes under an open review: the click is refused and copies nothing.
            rehearse("crossroads", True)
            changed = read()
            assert changed["crossroads"]["universes"] == [dict(world, characters=[JUNE, {"id": 2, "name": "Wren"}])], changed["crossroads"]
            assert {key: value for key, value in changed.items() if key != "crossroads"} == \
                {key: value for key, value in stored.items() if key != "crossroads"}
            rehearse("abyssal", True)
            emptied = read()
            assert emptied["abyssal"]["rows"] == [] and emptied["notes"] == stored["notes"], emptied["abyssal"]
            assert emptied["crossroads"] == changed["crossroads"]
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
    print("GODOT_CLIPBOARD_X11_OK")


if __name__ == "__main__":
    main()
