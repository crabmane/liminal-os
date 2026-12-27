"""Which display the contrast check runs on, what keeps its profiles apart, and the files it makes."""
import configparser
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

    def test_a_window_of_another_shape_shows_the_same_texts(self):
        row = {"text": "Night", "kind": "Button", "state": "", "screen": contrast.FIRST}
        rows = [row, dict(row, text="19:52:07  ·  DUSK", kind="Label"), dict(row, text="Elsewhere", screen="discord status")]
        good = {"window": [1000, 680], "frame": [1000, 641], "rows": rows[:2]}
        contrast.same_texts([1000, 680], good, rows)
        # The clock goes on between two runs. It has to be there, and nothing else may change with it.
        contrast.same_texts([1000, 680], dict(good, rows=[row, dict(rows[1], text="19:58:16  ·  NIGHT")]), rows)
        for text in ("19:58  ·  DUSK", "19:52:07", "19:52:07  ·  DUSK now", "Opened 19:52:07  ·  DUSK"):
            with self.assertRaises(AssertionError, msg=text):
                contrast.same_texts([1000, 680], dict(good, rows=[row, dict(rows[1], text=text)]), rows)
        for change in ({"window": [1060, 680]}, {"frame": [1000, 680]}, {"frame": [1001, 641]}, {"frame": [1000, 681]}, {"rows": rows[:1]},
                       {"rows": []}, {"rows": rows[:1] + [dict(rows[1], state="focus")]}):
            with self.assertRaises(AssertionError, msg=change):
                contrast.same_texts([1000, 680], dict(good, **change), rows)
        with self.assertRaises(AssertionError):
            contrast.same_texts([1000, 680], dict(good, rows=[]), rows[2:])
        # Each shape leaves bars, one kind each, beside the application's own 1184 by 760.
        wide = [across * 760 > down * 1184 for across, down in contrast.SHAPES]
        self.assertEqual(sorted(wide), [False, True])

    def test_the_signs_of_the_mall_floor_are_judged_in_other_window_sizes(self):
        good = {"text": "", "kind": "painted", "state": "", "screen": "mall floor", "px": 10.41, "ink": [1.0, 0.8118, 0.5529, 1.0],
                "pixels": 550, "reach": 1.0, "off": 0.0, "behind": [["101328", 550]]}
        rows = [dict(good, text=name) for name in contrast.ROOMS]
        contrast.signs_read([1027, 680], {"window": [1027, 680], "rows": rows})
        # The foot of a letter on the sign's edge, as the hosted Windows desktop showed it.
        touching = dict(rows[0], behind=[["101328", 544], ["6f5c49", 6]])
        self.assertEqual(contrast.fall_short(rows), [])
        self.assertEqual([line[:23] for line in contrast.fall_short([touching] + rows[1:])], ["4.41 to 1, needs 4.5: '"])
        self.assertEqual(contrast.fall_short([dict(touching, state="disabled")]), [])
        for window, those in (([1027, 680], [touching] + rows[1:]), ([1027, 680], rows[1:]), ([1027, 680], []), ([1060, 680], rows),
                              ([1027, 680], [dict(rows[0], screen="room atrium")] + rows[1:]), ([1027, 680], [dict(rows[0], kind="Label")] + rows[1:])):
            with self.assertRaises(AssertionError, msg=(window, those[:1])):
                contrast.signs_read([1027, 680], {"window": window, "rows": those})
        self.assertIn(contrast.SMALLEST, contrast.FLOORS)
        self.assertIn([1027, 680], contrast.FLOORS)

    def test_the_stage_looks_for_each_text_in_the_frame_and_not_in_the_window(self):
        stage = (HERE / "contrast_x11_stage.gd").read_text(encoding="utf-8")
        self.assertIn("frame_size = image.get_size()\n\tbars = root.get_final_transform().origin\n", stage)
        self.assertIn("return Transform2D(0.0, -bars) * place", stage)
        # The window's own size is only written down. Every place goes through the one function above.
        self.assertEqual(len(re.findall(r"root\.size", stage)), 3)
        self.assertEqual(len(re.findall(r"(?<!_in_frame\()\b(?:root\.get_final_transform|\w+\.get_viewport_transform)\(\)", stage)), 2)
        self.assertEqual(len(re.findall(r"_in_frame\(", stage)), 4)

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

    def test_exact_reviewed_diagnostic_civilization_and_editor_exclusions_in_runtime_packs(self):
        presets = configparser.ConfigParser(interpolation=None)
        presets.read(HERE.parent / "export_presets.cfg", encoding="utf-8")
        actual = {presets[section]["name"]: presets[section]["exclude_filter"]
                  for section in presets.sections() if re.fullmatch(r"preset\.\d+", section)}
        # Preserve the diagnostic exclusion plus the explicit civilization
        # rehearsal allowlist and fixed editor-only addon directory. Exact equality still rejects omitted or extra
        # test exclusions (including broad globs); not an existence-only test.
        expected = (
            "tests/local_ai_inventory_smoke.gd", "tests/local_ai_inventory_smoke.gd.uid",
            "tests/local_ai_catalog_bytes_smoke.gd", "tests/local_ai_catalog_bytes_smoke.gd.uid",
            "tests/local_ai_catalog_smoke.gd", "tests/local_ai_catalog_smoke.gd.uid",
            "tests/local_ai_review_smoke.gd", "tests/local_ai_review_smoke.gd.uid",
            "tests/local_ai_estimator_smoke.gd", "tests/local_ai_estimator_smoke.gd.uid",
            "tests/pi_lightweight_smoke.gd", "tests/pi_lightweight_smoke.gd.uid", "tests/pi_lightweight_smoke.py",
            "tests/contrast_diagnostic_smoke.gd",
            "tests/dream_radio.gd", "tests/dream_radio.gd.uid", "tests/dream_radio_invalid_smoke.py",
            "tests/time_history_link_smoke.py", "tests/portable_counts_link_smoke.py",
            "tests/portable_counts_smoke.gd", "tests/portable_counts_smoke.gd.uid",
            "tests/portable_counts_smoke.py", "tests/city_directory_smoke.gd",
            "tests/city_directory_smoke.gd.uid", "tests/city_directory_smoke.py",
            "tests/calculator_desktop_smoke.py", "tests/calculator_desktop_smoke.gd",
            "tests/calculator_desktop_smoke.gd.uid", "tests/calculator_oracle.mjs",
            "tests/time_tracker_history_fixture.cjs", "tests/time_tracker_history_smoke.gd",
            "tests/time_tracker_history_smoke.gd.uid", "tests/time_tracker_history_smoke.py",
            "addons/sealed_export/*",
        )
        self.assertEqual(actual, {f'"{name}"': '"' + ",".join(expected) + '"'
                                  for name in ("macOS", "Linux x64", "Windows x64", "Linux ARM64")})
        self.assertTrue((HERE / "contrast_diagnostic_smoke.gd").is_file())

    def test_the_stage_is_told_which_display_it_must_be_on(self):
        stage = (HERE / "contrast_x11_stage.gd").read_text(encoding="utf-8")
        self.assertIn('if DisplayServer.get_name() != display or display == "headless":', stage)
        driver = (HERE / "contrast_x11_smoke.py").read_text(encoding="utf-8")
        self.assertIn('"--display", kind', driver)
        self.assertIn('"--display-driver", kind.lower()', driver)


if __name__ == "__main__":
    unittest.main()
