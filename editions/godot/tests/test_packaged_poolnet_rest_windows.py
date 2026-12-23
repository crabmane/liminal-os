import ctypes
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_poolnet_rest_windows as windows

rest, expect, clock = windows.rest, windows.expect, windows.clock


def reading(all_=10.0, rss=300.0, own=150.0, shown=30.0):
    return {"all": all_, "rss": rss, "own": own, "shown": shown}


class Stopped(Exception):
    pass


class Process:
    pid = 4242

    def __init__(self):
        self.ended = None
        self.killed = False

    def poll(self):
        return self.ended

    def kill(self):
        self.killed, self.ended = True, 1

    def wait(self, timeout=None):
        return self.ended


class Desk:
    """A desk that only writes down what is asked of it, in order."""

    def __init__(self, told, changes_at=None, fails_at=None):
        self.told, self.changes_at, self.fails_at = told, changes_at, fails_at
        self.process, self.kept, self.at = None, b"kept", ""

    def start(self):
        self.process = Process()
        self.told.append("start")

    def alive(self):
        pass

    def checked(self, check, *args):
        try:
            return check(*args)
        except OSError as wrong:
            self.need(False, f"OSError: {wrong}")

    def settled(self):
        return b"changed" if self.at == self.changes_at else self.kept

    def need(self, good, message):
        if not good:
            self.told.append("failed: " + message)
            raise Stopped(f"{self.at}: {message}")

    def shot(self, name):
        self.told.append("shot " + name)

    def take(self, number, step):
        self.at = f"step {number}, {step['name']}"
        if step["name"] == self.fails_at:
            self.need(False, "Did not save.")
        self.told.append("take " + step["name"])

    def close(self):
        self.told.append("close")
        self.process.ended = 0


def meter(told, values=None, breaks_at=None):
    class Meter:
        def __init__(self, pid):
            told.append(f"open {pid}")
            self.read_so_far = 0

        def read(self):
            self.read_so_far += 1
            if self.read_so_far == breaks_at:
                raise OSError(5, "Windows would not say how much processor time the app has used.")
            told.append("read")
            return reading(float(self.read_so_far)) if values is None else values.pop(0)

        def close(self):
            told.append("shut")
    return Meter


class PackagedPoolnetRestWindows(unittest.TestCase):
    def setUp(self):
        still = mock.patch.object(windows.time, "sleep")
        self.slept = still.start()
        self.addCleanup(still.stop)

    def test_every_key_on_the_route_is_one_the_windows_driver_can_press(self):
        steps = rest.route()
        presses = [press for step in steps for press in clock.Sanctuary.presses(expect, step)]
        self.assertEqual(len(presses), 31)
        self.assertEqual(sum(step["times"] for step in steps), 31)

    def test_the_two_halves_of_a_windows_time_are_one_number_of_ticks(self):
        self.assertEqual(windows.count(types.SimpleNamespace(dwHighDateTime=0, dwLowDateTime=20_000_000)), 20_000_000)
        self.assertEqual(windows.count(types.SimpleNamespace(dwHighDateTime=2, dwLowDateTime=5)), 2 * 2 ** 32 + 5)
        self.assertEqual(windows.TICKS, 10 ** 7)

    def test_processor_time_is_the_kernels_and_the_apps_own_together_in_seconds(self):
        def times(handle, made, ended, kernel, user):
            self.assertEqual(handle, "handle")
            made._obj.dwLowDateTime = ended._obj.dwLowDateTime = 999  # When the process began and ended: not time used.
            kernel._obj.dwLowDateTime = 15_000_000
            user._obj.dwHighDateTime, user._obj.dwLowDateTime = 1, 5_000_000
            return 1
        with mock.patch.object(windows, "GetProcessTimes", times, create=True):
            self.assertEqual(windows.spent("handle"), (15_000_000 + 2 ** 32 + 5_000_000) / 10 ** 7)
        with mock.patch.object(windows, "GetProcessTimes", lambda *_: 0, create=True), \
                mock.patch.object(windows.ctypes, "get_last_error", lambda: 5, create=True):
            with self.assertRaisesRegex(OSError, "would not say how much processor time the app has used"):
                windows.spent("handle")

    def test_memory_is_the_working_set_and_the_private_bytes_in_mib(self):
        # On a 64-bit system Windows lays the counters out as two 4-byte numbers and nine 8-byte ones.
        self.assertEqual((ctypes.sizeof(windows.COUNTERS), ctypes.sizeof(windows.FILETIME)), (80, 8))
        self.assertEqual([name for name, _kind in windows.COUNTERS._fields_][:4], ["cb", "PageFaultCount", "PeakWorkingSetSize", "WorkingSetSize"])
        self.assertEqual(windows.COUNTERS._fields_[-1][0], "PrivateUsage")
        def info(handle, counters, size):
            self.assertEqual((handle, size, counters._obj.cb), ("handle", 80, 80))
            counters._obj.PeakWorkingSetSize = 900 * 2 ** 20
            counters._obj.WorkingSetSize = 300 * 2 ** 20 + 2 ** 19
            counters._obj.PagefileUsage = 700 * 2 ** 20
            counters._obj.PrivateUsage = 150 * 2 ** 20
            return 1
        with mock.patch.object(windows, "GetProcessMemoryInfo", info, create=True):
            self.assertEqual(windows.memory("handle"), (300.5, 150.0))
        with mock.patch.object(windows, "GetProcessMemoryInfo", lambda *_: 0, create=True), \
                mock.patch.object(windows.ctypes, "get_last_error", lambda: 5, create=True):
            with self.assertRaisesRegex(OSError, "would not say how much memory the app holds"):
                windows.memory("handle")

    def test_the_process_is_opened_for_reading_only(self):
        asked = []
        with mock.patch.object(windows, "OpenProcess", lambda *given: asked.append(given) or 77, create=True):
            self.assertEqual(windows.opened(4242), 77)
        # PROCESS_QUERY_INFORMATION and PROCESS_VM_READ, not inherited: nothing that could change the app.
        self.assertEqual(asked, [(0x0410, False, 4242)])
        with mock.patch.object(windows, "OpenProcess", lambda *_: None, create=True), \
                mock.patch.object(windows.ctypes, "get_last_error", lambda: 5, create=True):
            with self.assertRaisesRegex(OSError, "would not open the app's process for reading"):
                windows.opened(4242)

    def test_a_reading_is_the_time_used_over_the_time_that_really_passed(self):
        # Half a second of processor time over a window that took 2.5 s instead of 2: a fifth of one core.
        with mock.patch.object(windows, "spent", side_effect=[1.0, 1.5]) as spent, \
                mock.patch.object(windows, "memory", return_value=(301.5, 140.25)), \
                mock.patch.object(windows.time, "time", side_effect=[5000.0, 5002.5]), \
                mock.patch.object(windows.time, "monotonic", side_effect=[100.0, 102.5]):
            found = windows.read("handle")
        self.assertEqual(found, {"all": 20.0, "rss": 301.5, "own": 140.25, "between": (5000.0, 5002.5)})
        self.assertEqual(spent.call_args_list, [mock.call("handle")] * 2)
        self.slept.assert_called_once_with(windows.WINDOW)
        self.assertEqual(windows.WINDOW, 2.0)

    def test_the_mall_is_read_first_and_each_state_right_after_the_step_that_leads_to_it(self):
        told, steps = [], rest.route()
        found = windows.measure(Desk(told), steps, meter(told))
        self.assertEqual(tuple(found), rest.STATES)
        self.assertTrue(all(len(rows) == rest.READINGS == 3 for rows in found.values()))
        # Fifteen readings in the order they were taken, three a state.
        self.assertEqual([row["all"] for rows in found.values() for row in rows], [float(number) for number in range(1, 16)])
        want = ["start", "open 4242", "read", "read", "read", "shot rest mall"]
        for step in steps:
            want.append("take " + step["name"])
            if step["name"] in rest.AFTER:
                want += ["read", "read", "read", "shot rest " + rest.AFTER[step["name"]]]
        self.assertEqual(told, want + ["shut", "close"])
        # Each state is left alone for a second before its first reading.
        self.assertEqual(self.slept.call_args_list, [mock.call(rest.STILL)] * 5)

    def test_a_state_that_writes_the_profile_while_held_still_stops_the_run(self):
        told = []
        desk = Desk(told, changes_at="reading counting")
        with self.assertRaisesRegex(Stopped, "reading counting: The saved profile changed while the state was held still"):
            windows.measure(desk, rest.route(), meter(told))
        self.assertEqual(told[-2:], ["failed: The saved profile changed while the state was held still.", "shut"])
        self.assertNotIn("close", told)
        self.assertTrue(desk.process.killed)

    def test_a_step_that_fails_stops_the_run_with_the_handle_shut_and_the_app_ended(self):
        told = []
        desk = Desk(told, fails_at="save the volume")
        with self.assertRaisesRegex(Stopped, "save the volume: Did not save"):
            windows.measure(desk, rest.route(), meter(told))
        self.assertEqual(told[-1], "shut")
        self.assertNotIn("take start a focus session", told)
        self.assertTrue(desk.process.killed)

    def test_a_reading_windows_refuses_is_told_with_the_state_it_was_for(self):
        told = []
        desk = Desk(told)
        with self.assertRaisesRegex(Stopped, "reading directory: OSError: .*would not say how much processor time"):
            windows.measure(desk, rest.route(), meter(told, breaks_at=4))
        self.assertEqual(told[-1], "shut")
        self.assertTrue(desk.process.killed)

    def test_a_process_windows_will_not_open_stops_the_run_before_any_key(self):
        told = []
        desk = Desk(told)

        def shut_out(_pid):
            raise OSError(5, "Windows would not open the app's process for reading.")
        with self.assertRaisesRegex(Stopped, "would not open the app's process"):
            windows.measure(desk, rest.route(), shut_out)
        self.assertEqual(told[0], "start")
        self.assertFalse(any(line.startswith("take ") for line in told))
        self.assertTrue(desk.process.killed)

    def test_the_table_gives_the_middle_the_lowest_and_the_highest(self):
        found = windows.table({"mall": [reading(30, 310, 150), reading(20, 300, 140), reading(25, 305, 160)]})
        self.assertEqual(found, {"mall": {"all": [25.0, 20.0, 30.0], "rss": [305.0, 300.0, 310.0], "own": [150.0, 140.0, 160.0], "shown": [30.0, 30.0, 30.0]}})

    def test_the_pictures_of_a_reading_are_those_between_its_two_ends(self):
        readings = {"mall": [{"all": 1.0, "rss": 2.0, "own": 3.0, "between": (100.0, 102.0)}, {"all": 1.0, "rss": 2.0, "own": 3.0, "between": (102.0, 104.0)}]}
        handed = [(99.9, 42), (100.0, 42), (100.5, 43), (101.0, 42), (102.0, 42), (103.0, 55), (103.5, 42), (104.0, 42)]
        found = windows.with_frames(readings, handed)
        self.assertEqual(found, {"mall": [{"all": 1.0, "rss": 2.0, "own": 3.0, "shown": 1.0}, {"all": 1.0, "rss": 2.0, "own": 3.0, "shown": 1.5}]})
        self.assertEqual(windows.table(found)["mall"]["shown"], [1.2, 1.0, 1.5])

    def test_drawing_is_judged_as_on_linux_and_a_count_that_saw_nothing_fails(self):
        def found(**rooms):
            given = {"mall": 60.0, "directory": 60.0, "sanctuary": 1.0, "counting": 2.0, "writing": 2.0, **rooms}
            return windows.table({state: [reading(100.0 if state in ("mall", "directory") else 5.0, shown=shown)] * 3 for state, shown in given.items()})
        self.assertEqual(windows.problems(found()), [])
        self.assertEqual(windows.problems(found(sanctuary=0.0, writing=29.9)), [])
        for room in rest.AT_REST:
            self.assertEqual(windows.problems(found(**{room: 30.0})),
                             [f"{room} at rest had its window drawn 30.0 times a second, which is not under half of the mall's 60.0"])
        self.assertEqual(windows.problems(found(mall=0.0)), ["the mall's window was drawn 0.0 times a second, so nothing was compared with it"])
        self.assertEqual(windows.problems(found(counting=0.0)), ["no picture was counted while a clock ran on screen, so the count saw nothing"])
        busy = found()
        busy["writing"]["all"][0] = 90.0
        self.assertEqual(len(windows.problems(busy)), 1)

    def test_the_linux_rule_judges_the_windows_table(self):
        def found(**rooms):
            given = {"mall": 120.0, "directory": 125.0, "sanctuary": 7.0, "counting": 9.0, "writing": 8.0, **rooms}
            return windows.table({state: [reading(middle + shift) for shift in (4, 0, -3)] for state, middle in given.items()})
        self.assertEqual(tuple(found()), rest.STATES)
        self.assertEqual(rest.problems(found()), [])
        self.assertEqual(rest.problems(found(sanctuary=59.9)), [])
        for room in ("sanctuary", "counting", "writing"):
            self.assertEqual(rest.problems(found(**{room: 60.0})),
                             [f"{room} at rest used 60.0 percent of one core, which is not under half of the mall's 120.0"])
        self.assertEqual(rest.problems(found(mall=0.0)), ["the mall used no processor time, so nothing was compared with it"])

    def test_the_printed_lines_name_every_state_with_its_four_numbers(self):
        printed = list(windows.lines(windows.table({"mall": [reading(30, 310, 150), reading(20, 300, 140), reading(25, 305, 160)],
                                                    "sanctuary": [reading(3), reading(2), reading(4)]})))
        self.assertEqual(len(printed), 4)
        self.assertTrue(printed[0].startswith("PACKAGED_POOLNET_REST_WINDOWS, "))
        self.assertEqual(printed[1].split(), ["state", "processor", "working", "set", "MiB", "private", "MiB", "pictures", "a", "second"])
        self.assertEqual(" ".join(printed[2].split()), "mall 25.0 (20.0 to 30.0) 305.0 (300.0 to 310.0) 150.0 (140.0 to 160.0) 30.0 (30.0 to 30.0)")
        self.assertEqual(" ".join(printed[3].split()), "sanctuary 3.0 (2.0 to 4.0) 300.0 (300.0 to 300.0) 150.0 (150.0 to 150.0) 30.0 (30.0 to 30.0)")

    def test_anything_but_a_disposable_windows_desktop_and_one_app_is_refused(self):
        with tempfile.NamedTemporaryFile() as app:
            self.assertIsNone(windows.refusal("nt", "1", [app.name]))
            for system, switch, arguments in (("posix", "1", [app.name]), ("nt", None, [app.name]), ("nt", "0", [app.name]),
                                              ("nt", "1", []), ("nt", "1", [app.name, "poolnet"]), ("nt", "1", [app.name + ".missing"])):
                self.assertIn("LIMINAL_DISPOSABLE_DESKTOP=1", windows.refusal(system, switch, arguments), (system, switch, arguments))
        with mock.patch.object(sys, "argv", ["packaged_poolnet_rest_windows.py"]), self.assertRaises(SystemExit):
            windows.main()


if __name__ == "__main__":
    unittest.main()
