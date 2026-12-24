"""Which display the contrast check runs on, what keeps its profiles apart, and the files it makes."""
import os
from pathlib import Path
import re
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import contrast_x11_smoke as contrast
import wayland_session

HERE = Path(__file__).resolve().parent


class Displays(unittest.TestCase):
    def test_each_system_is_measured_on_its_own_display(self):
        self.assertEqual({system: contrast.asked([], system)[0] for system in ("linux", "win32", "darwin")},
                         {"linux": "X11", "win32": "Windows", "darwin": "macOS"})
        self.assertEqual(contrast.asked(["--wayland", "gd", "kept"], "linux"), ("Wayland", "gd", "kept"))
        self.assertEqual(contrast.asked(["gd"], "win32"), ("Windows", "gd", None))
        self.assertEqual(contrast.asked([], "linux"), ("X11", "godot", None))

    def test_what_cannot_be_measured_is_refused(self):
        for words, system in ((["--wayland"], "win32"), (["--wayland"], "darwin"), ([], "freebsd14"),
                              (["a", "b", "c"], "linux"), (["gd", "--wayland"], "linux")):
            with self.assertRaises(SystemExit, msg=(words, system)):
                contrast.asked(words, system)

    def test_a_run_keeps_its_work_out_of_the_persons_own(self):
        home = Path("a") / "home"
        for kind, names in (("X11", {"XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"}), ("Wayland", {"XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"}),
                            ("Windows", {"APPDATA", "LOCALAPPDATA"}), ("macOS", {"HOME", "CFFIXED_USER_HOME"})):
            given = contrast.profile(kind, home)
            self.assertEqual((set(given), set(given.values())), (names, {str(home)}), kind)

    def test_only_a_persons_screen_may_leave_less_than_the_whole_window(self):
        for kind in ("X11", "Wayland"):
            self.assertTrue(contrast.right_size(kind, [1060, 680]))
            for window in ([1059, 680], [1060, 681], [1280, 800]):
                self.assertFalse(contrast.right_size(kind, window), (kind, window))
        for kind in ("Windows", "macOS"):
            for window in ([1060, 680], [1008, 680], [960, 600]):
                self.assertTrue(contrast.right_size(kind, window), (kind, window))
            for window in ([1061, 680], [1060, 681], [959, 680], [1060, 599]):
                self.assertFalse(contrast.right_size(kind, window), (kind, window))

    def test_a_desktop_run_is_given_no_other_display(self):
        with mock.patch.dict(os.environ, {"DISPLAY": ":7", "WAYLAND_DISPLAY": "wayland-7", "XAUTHORITY": "cookie", "KEEP": "me"}):
            with contrast.display("Windows", Path("unused")) as there:
                self.assertEqual(there["KEEP"], "me")
                self.assertFalse({"DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY"} & set(there))

    def test_a_wayland_window_keeps_its_own_size(self):
        told = []

        class Desktop:
            def tell(self, *words):
                told.append(words)

        import contextlib

        @contextlib.contextmanager
        def session(xwayland):
            self.assertFalse(xwayland)
            with mock.patch.dict(os.environ, {"WAYLAND_DISPLAY": "wayland-made-here"}):
                yield Desktop()

        with mock.patch.object(wayland_session, "session", session), mock.patch.object(wayland_session, "refusal", lambda *_: None):
            with contrast.display("Wayland", Path("unused")) as there:
                self.assertEqual((there["WAYLAND_DISPLAY"], there["LIBGL_ALWAYS_SOFTWARE"]), ("wayland-made-here", "1"))
        self.assertEqual(told, [('for_window [title=".*"] floating enable',)])
        with mock.patch.object(wayland_session, "refusal", lambda *_: "no sway"), self.assertRaisesRegex(SystemExit, "no sway"):
            with contrast.display("Wayland", Path("unused")):
                pass

    def test_the_chosen_files_have_the_same_bytes_on_every_system(self):
        # The screens name these sizes. A line end written the Windows way would change them.
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(os, "linesep", "\r\n"):
            made = contrast.chosen_files(Path(tmp) / "chosen")
            files = [path for path in made.rglob("*") if path.is_file() and path.suffix != ".png"]
            self.assertEqual(len(files), 8)
            self.assertFalse([path.name for path in files if b"\r" in path.read_bytes()])
            self.assertEqual([(made / name).stat().st_size for name in ("almanac.txt", "yearbook.txt")], [39500, 280000])
        source = (HERE / "contrast_x11_smoke.py").read_text(encoding="utf-8")
        body = source[source.index("def chosen_files"):source.index("def luminance")]
        self.assertEqual(len(re.findall(r"\.write_text\(", body)), len(re.findall(r'encoding="utf-8", newline="\\n"\)', body)))

    def test_the_stage_is_told_which_display_it_must_be_on(self):
        stage = (HERE / "contrast_x11_stage.gd").read_text(encoding="utf-8")
        self.assertIn('if DisplayServer.get_name() != display or display == "headless":', stage)
        driver = (HERE / "contrast_x11_smoke.py").read_text(encoding="utf-8")
        self.assertIn('"--display", kind', driver)
        self.assertIn('"--display-driver", kind.lower()', driver)


if __name__ == "__main__":
    unittest.main()
