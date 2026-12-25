"""wayland_session.py and packaged_wayland_linux.py, checked without a desktop or the app."""
import contextlib
import io
import json
import os
from pathlib import Path
import socket
import struct
import sys
import tempfile
import threading
import time
from types import SimpleNamespace
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_clipboard as clipboard
import packaged_wayland_linux as run
import paste_elsewhere
import wayland_session as wayland


class Compositor:
    """The other end of a keyboard's line: it reads requests as the protocol writes them down, and answers as told."""

    def __init__(self, folder, offers=wayland.WANTED, refuse=None):
        self.path, self.offers, self.refuse = Path(folder) / "wayland-9", offers, refuse
        self.asked, self.keymap = [], None
        self.door = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.door.bind(str(self.path))
        self.door.listen(1)
        self.thread = threading.Thread(target=self.serve, daemon=True)
        self.thread.start()

    def serve(self):
        line, _ = self.door.accept()
        waiting = b""
        with line:
            while True:
                more, files, _, _ = socket.recv_fds(line, 65536, 4)
                if not more:
                    return
                for file in files:
                    with os.fdopen(file, "rb") as given:
                        given.seek(0)
                        self.keymap = given.read()
                waiting += more
                while len(waiting) >= 8:
                    thing, opcode, size = struct.unpack_from("=IHH", waiting)
                    if len(waiting) < size:
                        break
                    body, waiting = waiting[8:size], waiting[size:]
                    self.asked.append((thing, opcode, body))
                    if (thing, opcode) == (1, 1):
                        registry, = struct.unpack("=I", body)
                        for name, interface in enumerate(("wl_shm", *self.offers), 40):
                            # In two pieces, as a socket may well hand them over.
                            event = wayland.message(registry, 0, struct.pack("=I", name) + wayland.text(interface) + struct.pack("=I", 9))
                            line.sendall(event[:11])
                            time.sleep(0.02)
                            line.sendall(event[11:])
                    elif (thing, opcode) == (1, 0):
                        if self.refuse and len(self.asked) > 4:
                            line.sendall(wayland.message(1, 0, struct.pack("=II", 3, 1) + wayland.text(self.refuse)))
                        line.sendall(wayland.message(*struct.unpack("=I", body), 0, struct.pack("=I", 7)))


class Keyboard(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        layout = mock.patch.object(wayland, "layout", lambda: b"xkb_keymap {};\0")
        layout.start()
        self.addCleanup(layout.stop)

    def plugged(self, **told):
        other = Compositor(self.folder, **told)
        self.addCleanup(other.door.close)
        keyboard = wayland.Keyboard(other.path)
        self.addCleanup(keyboard.close)
        return other, keyboard

    def test_it_is_plugged_into_the_seat_with_its_layout(self):
        other, keyboard = self.plugged()
        binds = [body for thing, opcode, body in other.asked if (thing, opcode) == (2, 0)]
        self.assertEqual([(struct.unpack_from("=I", body)[0], body[8:].split(b"\0")[0].decode(), struct.unpack("=II", body[-8:])) for body in binds],
                         [(41, "wl_seat", (1, 4)), (42, "zwp_virtual_keyboard_manager_v1", (1, 5))])
        self.assertIn((5, 0, struct.pack("=II", 4, keyboard.keys)), other.asked)
        self.assertIn((keyboard.keys, 0, struct.pack("=II", 1, 15)), other.asked)  # Format 1 is xkb's text, with its closing zero.
        self.assertEqual(other.keymap, b"xkb_keymap {};\0")

    def strokes(self, other, keyboard, key):
        del other.asked[:]
        with mock.patch.object(wayland.time, "sleep"):
            keyboard.press(key)
        return [("key", *struct.unpack("=III", body)[1:]) if opcode == 1 else ("held", struct.unpack("=IIII", body)[0])
                for thing, opcode, body in other.asked if thing == keyboard.keys]

    def test_a_press_goes_down_and_up_with_what_is_held_around_it(self):
        other, keyboard = self.plugged()
        self.assertEqual(self.strokes(other, keyboard, "Tab"), [("key", 15, 1), ("key", 15, 0)])
        self.assertEqual(self.strokes(other, keyboard, "F6"), [("key", 64, 1), ("key", 64, 0)])
        self.assertEqual(self.strokes(other, keyboard, "ctrl+v"), [("key", 29, 1), ("held", 4), ("key", 47, 1), ("key", 47, 0), ("key", 29, 0), ("held", 0)])
        self.assertEqual(self.strokes(other, keyboard, "shift+Tab"), [("key", 42, 1), ("held", 1), ("key", 15, 1), ("key", 15, 0), ("key", 42, 0), ("held", 0)])

    def test_words_are_filled_up_to_four_bytes(self):
        self.assertEqual([wayland.text(words) for words in ("abc", "abcd")], [struct.pack("=I", 4) + b"abc\0", struct.pack("=I", 5) + b"abcd\0\0\0\0"])

    def test_a_desktop_without_what_it_needs_is_named(self):
        with self.assertRaisesRegex(wayland.Refused, "no zwp_virtual_keyboard_manager_v1"):
            self.plugged(offers=("wl_seat",))

    def test_a_refusal_is_told_in_the_desktops_own_words(self):
        with self.assertRaisesRegex(wayland.Refused, "refused a request: not allowed$"):
            self.plugged(refuse="not allowed")

    def test_every_key_of_the_journey_and_the_editor_is_there_and_no_other(self):
        keys = {step["key"] for _, steps in clipboard.routes(clipboard.PLAN) for step in steps}
        for key in keys | set(paste_elsewhere.Leaf.KEYS.values()):
            wayland.split(key)
        for key in ("x", "alt+Tab", "", "Tab+a", "tab"):
            with self.assertRaises(ValueError, msg=key):
                wayland.split(key)


def con(number, pid, name, shell="xdg_shell", focused=False):
    return {"id": number, "type": "con", "pid": pid, "name": name, "shell": shell, "focused": focused, "nodes": [], "floating_nodes": []}


class Desktop(wayland.Session):
    """A session whose sway is a list of windows and of what was asked."""

    def __init__(self, *windows, xwayland=False, stubborn=False):
        super().__init__(None, xwayland)
        self.there, self.asked, self.stubborn = list(windows), [], stubborn
        self.keyboard = SimpleNamespace(press=lambda key: self.asked.append(key))

    def tell(self, *words):
        if words == ("--type", "get_tree"):
            floating = {**con(90, 0, None), "type": "workspace", "floating_nodes": [{**one, "type": "floating_con"} for one in self.there[1:]], "nodes": self.there[:1]}
            return {"id": 1, "type": "root", "pid": 5, "nodes": [{"id": 2, "type": "output", "nodes": [floating]}]}
        self.asked.append(words[0])
        if words[0].endswith("focus") and not self.stubborn:
            for one in self.there:
                one["focused"] = f"con_id={one['id']}]" in words[0]
        return [{"success": True}]


class Windows(unittest.TestCase):
    def test_a_window_is_known_by_its_process_and_its_title(self):
        desktop = Desktop(con(7, 70, "LIMINAL OS Godot"), con(8, 80, "LIMINAL OS Godot"), con(9, 80, None))
        self.assertEqual([one["id"] for one in desktop.windows()], [7, 8, 9])
        self.assertEqual(desktop.window(80, "LIMINAL OS")["id"], 8)
        self.assertIsNone(desktop.window(80, "l3afpad"))
        self.assertIsNone(desktop.window(81, "LIMINAL OS"))

    def test_the_keyboard_is_given_until_the_window_has_it(self):
        desktop = Desktop(con(7, 70, "a", focused=True), con(8, 80, "b"))
        with mock.patch.object(wayland.time, "sleep"):
            desktop.attend(8)
            desktop.attend(8)
            self.assertEqual((desktop.asked, desktop.focused()["id"]), (["[con_id=8] focus"], 8))
            with self.assertRaisesRegex(wayland.Refused, r"it is with \(70, 'a'\)"):
                Desktop(con(7, 70, "a", focused=True), con(8, 80, "b"), stubborn=True).attend(8)

    def test_a_missing_tool_or_another_system_stops_it_first(self):
        self.assertIsNone(wayland.refusal("linux", lambda tool: "/usr/bin/" + tool))
        self.assertIn("Linux only", wayland.refusal("darwin", lambda tool: tool))
        for gone in wayland.TOOLS:
            self.assertEqual(wayland.refusal("linux", lambda tool, gone=gone: tool != gone), f"Not on the path: {gone}.")


FAKE_SWAY = """#!{python} -B
import os, pathlib, sys, time
room = pathlib.Path(os.environ["XDG_RUNTIME_DIR"])
config = pathlib.Path(sys.argv[sys.argv.index("--config") + 1]).read_text()
assert not {{"DISPLAY", "WAYLAND_DISPLAY", "SWAYSOCK"}} & set(os.environ), "started inside another desktop"
assert os.environ["WLR_BACKENDS"] == "headless" and oct(room.stat().st_mode)[-3:] == "700"
(room / "seen").write_text(config.split("\\n")[0])
{body}
"""


class Started(unittest.TestCase):
    def opened(self, xwayland, body):
        """A session with a stand-in sway on the path; the names of what it saw."""
        with tempfile.TemporaryDirectory() as tmp:
            sway = Path(tmp) / "sway"
            sway.write_text(FAKE_SWAY.format(python=sys.executable, body=body), encoding="utf-8")
            sway.chmod(0o755)
            env = {"PATH": f"{tmp}:{os.environ['PATH']}", "DISPLAY": ":5", "WAYLAND_DISPLAY": "wayland-0", "SWAYSOCK": "/a", "HOME": tmp}
            told = []

            def tell(session, *words):
                told.append(words)
                (session.room / "display").write_text(":31", encoding="utf-8")
            with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(wayland, "Keyboard") as keyboard, mock.patch.object(wayland.Session, "tell", tell):
                try:
                    with wayland.session(xwayland) as desktop:
                        seen = {"config": (desktop.room / "seen").read_text(encoding="utf-8"), "display": os.environ.get("DISPLAY"), "wayland": os.environ["WAYLAND_DISPLAY"],
                                "socket": Path(os.environ["SWAYSOCK"]).name, "asked": len(told), "room": desktop.room}
                        keyboard.assert_called_once_with(desktop.room / "wayland-3")
                        self.assertIs(desktop.keyboard, keyboard.return_value)
                finally:
                    self.assertEqual(dict(os.environ), env)  # What the environment named before is back, whatever happened.
                keyboard.return_value.close.assert_called_once_with()
            self.assertFalse(seen.pop("room").exists())
            return seen

    # The lock file is there before the socket it guards.
    UP = '(room / "sway-ipc.0.1.sock").touch(); (room / "wayland-3.lock").touch(); time.sleep(0.6); (room / "wayland-3").touch(); time.sleep(60)'

    def test_with_xwayland_the_x_display_is_the_sessions_own(self):
        self.assertEqual(self.opened(True, self.UP), {"config": "xwayland enable", "display": ":31", "wayland": "wayland-3", "socket": "sway-ipc.0.1.sock", "asked": 1})

    def test_without_it_there_is_no_x_display(self):
        self.assertEqual(self.opened(False, self.UP), {"config": "xwayland disable", "display": None, "wayland": "wayland-3", "socket": "sway-ipc.0.1.sock", "asked": 0})

    def test_a_desktop_that_ends_says_why(self):
        began = time.monotonic()
        with self.assertRaisesRegex(wayland.Refused, r"ended with 3\): no renderer"):
            self.opened(False, 'print("no renderer", flush=True); sys.exit(3)')
        self.assertLess(time.monotonic() - began, 10)  # At once, not when the wait for it is over.


class Desk(unittest.TestCase):
    app = SimpleNamespace(pid=80, poll=lambda: None)

    def desk(self, shell, xwayland, **told):
        return run.WaylandDesk(Desktop(con(7, 70, "a", focused=True), con(8, 80, "LIMINAL OS Godot", shell), xwayland=xwayland, **told))

    def test_the_app_is_started_as_shipped_where_there_is_an_x_server(self):
        self.assertEqual(self.desk("xwayland", True).command("app"), ["app", "--audio-driver", "Dummy"])
        self.assertEqual(self.desk("xdg_shell", False).command("app"), ["app", "--display-driver", "wayland", "--audio-driver", "Dummy"])

    def test_the_window_must_speak_what_the_session_is_for(self):
        self.assertEqual(self.desk("xwayland", True).window(self.app), 8)
        self.assertEqual(self.desk("xdg_shell", False).window(self.app), 8)
        self.assertIsNone(self.desk("xdg_shell", False).window(SimpleNamespace(pid=81)))
        for shell, xwayland in (("xdg_shell", True), ("xwayland", False)):
            with self.assertRaisesRegex(clipboard.Trouble, f"is {shell}, not"):
                self.desk(shell, xwayland).window(self.app)

    def test_the_keys_go_to_the_app_and_a_window_in_front_of_it_is_told(self):
        desk = self.desk("xdg_shell", False)
        with mock.patch.object(run.time, "sleep"), mock.patch.object(wayland.time, "sleep"):
            note = desk.press(self.app, 8, {"key": "Tab", "times": 3})
            self.assertEqual(desk.session.asked, ["[con_id=8] focus", "Tab", "Tab", "Tab"])
            self.assertIn("LIMINAL OS Godot", note)
            with self.assertRaisesRegex(clipboard.Trouble, "did not take the keyboard"):
                self.desk("xdg_shell", False, stubborn=True).press(self.app, 8, {"key": "Tab", "times": 1})
            thief = self.desk("xdg_shell", False)
            thief.session.keyboard.press = lambda _key: thief.session.tell("[con_id=7] focus")
            with self.assertRaisesRegex(clipboard.Trouble, "left the app's window for 'a'"):
                thief.press(self.app, 8, {"key": "Tab", "times": 1})
            with self.assertRaisesRegex(clipboard.Trouble, "ended before the press"):
                desk.press(SimpleNamespace(pid=80, poll=lambda: 1), 8, {"key": "Tab", "times": 1})
        desk.ask_to_close(self.app, 8)
        self.assertEqual(desk.session.asked[-1], "[con_id=8] kill")

    def test_the_clipboard_is_read_as_text_or_as_nothing(self):
        desk = self.desk("xdg_shell", False)

        def board(listed, given=b"", code=0, said=b"", refused=0):
            def paster(*words):
                if words == ("--list-types",):
                    return SimpleNamespace(returncode=code, stdout=listed, stderr=said)
                self.assertEqual(words, ("--no-newline", "--type", "text/plain;charset=utf-8"))
                return SimpleNamespace(returncode=refused, stdout=given, stderr=b"gone")
            desk.paster = paster
            return desk.text()
        both = b"text/plain\ntext/plain;charset=utf-8\n"
        self.assertEqual(board(both, "Lōkahi é\n".encode()), "Lōkahi é\n")
        self.assertIsNone(board(b"", code=1, said=b"Nothing is copied\n"))
        self.assertIsNone(board(both, b""))
        for told, why in (({"listed": b"", "code": 1, "said": b"no seat"}, "no seat"), ({"listed": b"text/plain\n"}, "holds no text/plain;charset"), ({"listed": both, "refused": 1}, "handed none over: gone")):
            with self.assertRaisesRegex(clipboard.Trouble, why):
                board(**told)

    def test_the_other_program_is_a_wayland_one_and_the_environment_is_left_alone(self):
        desk = self.desk("xwayland", True)
        leaf = desk.other()
        self.assertIsInstance(leaf, run.Leaf)
        started = []
        with mock.patch.dict(os.environ, {"GDK_BACKEND": "x11"}), mock.patch.object(paste_elsewhere.shutil, "which", return_value="/usr/bin/l3afpad"), \
                mock.patch.object(paste_elsewhere.subprocess, "Popen", side_effect=lambda command, **told: started.append((command, told["env"])) or self.app):
            leaf.open(Path("/tmp/x/liminal-paste.txt"))
            self.assertEqual(os.environ["GDK_BACKEND"], "x11")
        self.assertEqual((started[0][0], started[0][1]["GDK_BACKEND"], started[0][1]["HOME"]), (["l3afpad", "/tmp/x/liminal-paste.txt"], "wayland", "/tmp/x"))
        desk.session.there[1] = con(8, 80, "liminal-paste.txt", "xdg_shell")
        self.assertEqual(leaf.window(None), 8)
        desk.session.there[1]["shell"] = "xwayland"
        with self.assertRaisesRegex(paste_elsewhere.NotPasted, "not as a Wayland program"):
            leaf.window(None)
        with mock.patch.object(run.time, "sleep"), mock.patch.object(wayland.time, "sleep"):
            leaf.keys(8, "paste")
        self.assertEqual(desk.session.asked, ["[con_id=8] focus", "ctrl+v"])

    def test_the_clipboard_run_takes_this_desk_and_no_x_server(self):
        made = mock.Mock(side_effect=RuntimeError("made"))
        with mock.patch.object(sys, "argv", ["run", sys.executable]), mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(clipboard.sys, "platform", "linux"):
            with self.assertRaisesRegex(RuntimeError, "made"):
                clipboard.main(made)
            with self.assertRaisesRegex(SystemExit, "disposable X11 server"):
                clipboard.main()


APP = """#!{python} -B
import os, pathlib, sys, time
assert sys.argv[1:] == ["--audio-driver", "Dummy"], sys.argv
home = pathlib.Path(os.environ["XDG_DATA_HOME"])
lease = home / "app/colony-v1.json.writer"
lease.mkdir(parents=True)
(lease / "owner").touch()
print("WARNING: no X server, so Wayland", flush=True)
while not (home / "close").exists(): time.sleep(0.02)
{body}
"""


class Shipped(unittest.TestCase):
    def shipped(self, body):
        with tempfile.TemporaryDirectory() as tmp:
            app = Path(tmp) / "app"
            app.write_text(APP.format(python=sys.executable, body=body), encoding="utf-8")
            app.chmod(0o755)
            desktop = Desktop(con(7, 70, "a", focused=True))
            homes = []

            def environment(desk, home):
                homes.append(home)
                return dict(os.environ, XDG_DATA_HOME=str(home))

            def ask(desk, process, window):
                (homes[0] / "close").touch()
            with mock.patch.object(run.WaylandDesk, "environment", environment), mock.patch.object(run.WaylandDesk, "ask_to_close", ask), \
                    mock.patch.object(run.WaylandDesk, "window", lambda desk, process: 7), mock.patch.object(clipboard, "SETTLE", 0), mock.patch.dict(os.environ):
                os.environ.pop("DISPLAY", None)
                return run.by_itself(desktop, str(app))

    def test_it_opens_and_ends_by_itself_and_what_the_engine_said_is_shown(self):
        self.assertEqual(self.shipped('(lease / "owner").unlink()'), ["WARNING: no X server, so Wayland"])

    def test_a_bad_end_is_told(self):
        for body, why in (("pass", "left the writer leases"), ('(lease / "owner").unlink(); sys.exit(4)', "exited with 4"),
                          ('(lease / "owner").unlink(); (home / "app/colony-v1.json").touch()', "wrote a profile")):
            with self.assertRaisesRegex(AssertionError, why):
                self.shipped(body)

    def test_it_is_not_tried_where_there_is_an_x_server(self):
        with mock.patch.dict(os.environ, {"DISPLAY": ":1"}), self.assertRaisesRegex(AssertionError, "has an X server"):
            run.by_itself(Desktop(), "app")


class Whole(unittest.TestCase):
    def test_both_sessions_run_the_whole_check(self):
        done = []

        @contextlib.contextmanager
        def session(xwayland):
            done.append(("session", xwayland))
            yield Desktop(xwayland=xwayland)
        with mock.patch.object(wayland, "session", session), mock.patch.object(wayland, "refusal", return_value=None), mock.patch.object(sys, "argv", ["run", sys.executable]), \
                mock.patch.object(run, "by_itself", side_effect=lambda session, app: done.append("shipped") or []), \
                mock.patch.object(clipboard, "main", side_effect=lambda make: done.append(make().name)), contextlib.redirect_stdout(io.StringIO()) as out:
            run.main()
        self.assertEqual(done, [("session", True), "wayland, through Xwayland", ("session", False), "shipped", "wayland"])
        self.assertEqual(json.loads(out.getvalue().split("GODOT_PACKAGED_WAYLAND_OK ")[1]), {"sessions": ["xwayland", "xdg_shell"]})


if __name__ == "__main__":
    unittest.main()
