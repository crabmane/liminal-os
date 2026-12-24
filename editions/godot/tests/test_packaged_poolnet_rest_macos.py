"""packaged_poolnet_rest_macos.py, checked without a Mac."""
import ctypes
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_poolnet_rest_macos as macos

rest, same = macos.rest, macos.same


class Library:
    """A macOS that counts in ticks of 125/3 nanoseconds, as Apple silicon does."""

    def __init__(self, used=((24_000_000, 12_000_000),), refuses=(), base=(125, 3)):
        self.used, self.refuses, self.base, self.asked = list(used), refuses, base, []

    def mach_timebase_info(self, found):
        found._obj.numer, found._obj.denom = self.base
        return int("base" in self.refuses)

    def proc_pid_rusage(self, pid, flavor, found):
        self.asked.append((pid, flavor))
        if "usage" in self.refuses:
            return -1
        user, system = self.used.pop(0) if len(self.used) > 1 else self.used[0]
        found._obj.ri_user_time, found._obj.ri_system_time = user, system
        found._obj.ri_wired_size, found._obj.ri_resident_size, found._obj.ri_phys_footprint = 7, 300 * 2 ** 20, 150 * 2 ** 20 + 2 ** 19
        return 0


class PackagedPoolnetRestMacos(unittest.TestCase):
    def test_macos_fills_a_block_of_the_size_it_expects(self):
        self.assertEqual(ctypes.sizeof(macos.USAGE), 16 + 10 * 8)
        self.assertEqual([getattr(macos.USAGE, name).offset for name in ("ri_user_time", "ri_system_time", "ri_resident_size", "ri_phys_footprint")], [16, 24, 64, 72])
        self.assertEqual(ctypes.sizeof(macos.TIMEBASE), 8)

    def test_processor_time_is_the_kernels_and_the_apps_own_in_the_machines_ticks(self):
        library = Library()
        self.assertAlmostEqual(macos.Meter(77, library).spent(), 1.5)
        self.assertEqual(library.asked, [(77, 0)] * 2)
        self.assertAlmostEqual(macos.Meter(77, Library(((10 ** 9, 5 * 10 ** 8),), base=(1, 1))).spent(), 1.5)

    def test_a_reading_is_the_time_used_over_the_time_that_really_passed(self):
        # 24 million ticks are one second. The first pair is asked for when the meter opens.
        library = Library(((0, 0), (24_000_000, 0), (30_000_000, 6_000_000), (99, 99)))
        with mock.patch.object(macos.time, "sleep") as slept, mock.patch.object(macos.time, "monotonic", side_effect=[100.0, 102.5]):
            found = macos.Meter(77, library).read()
        slept.assert_called_once_with(same.WINDOW)
        self.assertAlmostEqual(found["all"], 20.0)
        self.assertEqual((found["rss"], found["own"]), (300.0, 150.5))
        self.assertEqual(tuple(found), same.WHAT)

    def test_pictures_are_those_handed_over_in_the_window(self):
        with tempfile.TemporaryDirectory() as folder:
            pictures = Path(folder) / "app"
            pictures.write_bytes(macos.mac_shown.NUMBERS.pack(100, 7))

            def slept(_seconds):
                pictures.write_bytes(macos.mac_shown.NUMBERS.pack(250, 12))
            with mock.patch.object(macos.time, "sleep", slept), mock.patch.object(macos.time, "monotonic", side_effect=[100.0, 102.5]):
                found = macos.Meter(77, Library(), pictures).read()
        self.assertEqual((found["gl"], found["metal"]), (60.0, 2.0))
        self.assertEqual(tuple(found), (*same.WHAT, *macos.mac_shown.WAYS))

    def test_a_refusal_is_told(self):
        for refuses, words in (("base", "how long its ticks are"), ("usage", "what the app has used")):
            with self.assertRaisesRegex(OSError, words):
                macos.Meter(77, Library(refuses=(refuses,)))
        with self.assertRaisesRegex(OSError, "how long its ticks are"):
            macos.Meter(77, Library(base=(1, 0)))

    def test_a_count_in_the_wrong_unit_is_found_before_the_app_starts(self):
        def told(spent):
            meter = mock.Mock()
            meter.spent.side_effect = [3.0, 3.0 + spent]
            return macos.miscounted(meter, mock.Mock(side_effect=[1.0, 1.2, 1.5, 1.5]))
        for good in (0.5, 0.46, 0.54):
            self.assertEqual(told(good), "", good)
        # Ticks taken for nanoseconds, a count that stands still, and one that is twice too high.
        for wrong in (0.5 * 3 / 125, 0.0, 1.0, 0.44):
            self.assertIn("macOS counted", told(wrong), wrong)

    def test_the_states_the_table_and_the_rule_are_the_other_systems(self):
        def rows(middle):
            return [{"all": middle + shift, "rss": 300.0, "own": 150.0, "shown": 2 * middle + shift} for shift in (2, 0, -1)]
        given = {"mall": 40.0, "directory": 41.0, "sanctuary": 3.0, "counting": 4.0, "writing": 3.5}
        found = same.table({state: rows(middle) for state, middle in given.items()})
        self.assertEqual((tuple(found), same.problems(found)), (rest.STATES, []))
        printed = list(macos.lines(found))
        self.assertEqual(len(printed), 2 + len(rest.STATES))
        self.assertIn("40.0 (39.0 to 42.0)", printed[2])
        self.assertIn("80.0 (79.0 to 82.0)", printed[2])
        self.assertIn("footprint", printed[1])
        self.assertIn("pictures a second", printed[1])
        self.assertEqual(len(rest.problems(same.table({state: rows(40.0) for state in rest.STATES}))), 3)

    def test_every_key_on_the_route_is_one_a_mac_has(self):
        kind = macos.mac.on_mac(same.clock.Sanctuary)
        pressed = [macos.mac.command(events) for step in rest.route() for events in kind.presses(macos.expect, step)]
        self.assertEqual(len(pressed), 31)
        self.assertEqual(kind.system, "MACOS")

    def test_it_starts_only_on_a_desktop_named_disposable(self):
        with mock.patch.object(macos.sys, "argv", ["packaged_poolnet_rest_macos.py", __file__]), mock.patch.object(macos, "Meter") as meter:
            with self.assertRaisesRegex(SystemExit, "disposable macOS desktop"):
                macos.main()
        meter.assert_not_called()

    def test_the_whole_run_measures_judges_and_clears_up(self):
        found = {}

        class Desk:
            keys, saves = 31, 2

            def __init__(self, _app, folder, word, rule, _desktop):
                self.env = {"HOME": "made for the run"}
                found.update(folder=folder, word=word, rule=rule, env=self.env)

            def logged(self):
                return found["log"]

            presses = staticmethod(lambda _rule, _step: [])
        for rooms, drawn, log, known, wrong in (
                (3.0, 1.0, "", "", None), (30.0, 1.0, "", "", "not under half"), (3.0, 40.0, "", "", "window drawn 40.0 times"),
                (3.0, 0.0, "", "", "the count saw nothing"), (3.0, 1.0, "ERROR: x", "", "reported errors"), (3.0, 1.0, "", "29 were counted", "29 were counted")):
            found.clear()
            found["log"] = log
            given = {state: [{"all": 40.0 if state in ("mall", "directory") else rooms, "rss": 1.0, "own": 1.0,
                              "gl": 60.0 if state in ("mall", "directory") else drawn, "metal": 0.0}] * 3 for state in rest.STATES}
            with mock.patch.object(macos.mac.base, "refusal", return_value=None), mock.patch.object(macos.mac, "on_mac", return_value=Desk), \
                    mock.patch.object(macos, "Meter") as meter, mock.patch.object(macos, "miscounted", return_value=""), mock.patch.object(same, "measure", side_effect=lambda _desk, _steps, meter: (meter(5), given)[1]), \
                    mock.patch.object(macos.mac_shown.Shown, "build"), mock.patch.object(macos.mac_shown.Shown, "problem", return_value=(known, {})), \
                    mock.patch("builtins.print") as printed, mock.patch.object(macos.sys, "argv", ["x", __file__]):
                if wrong:
                    with self.assertRaisesRegex(AssertionError, wrong):
                        macos.main()
                else:
                    macos.main()
                    self.assertTrue(printed.call_args[0][0].startswith("GODOT_PACKAGED_POOLNET_REST_MACOS_OK "))
            if known:
                self.assertNotIn("folder", found)  # The app was never started.
                continue
            self.assertFalse(found["folder"].exists())
            self.assertEqual((found["word"], found["rule"]), ("poolnet-rest", macos.expect))
            self.assertEqual((found["env"]["HOME"], found["env"]["LIMINAL_SHOWN"]), ("made for the run", str(found["folder"] / "count" / "app")))
            self.assertIn("DYLD_INSERT_LIBRARIES", found["env"])
            self.assertEqual(meter.call_args, mock.call(5, pictures=found["folder"] / "count" / "app"))


if __name__ == "__main__":
    unittest.main()
