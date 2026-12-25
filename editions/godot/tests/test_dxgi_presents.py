"""dxgi_presents.py, checked without Windows: what it asks of Windows' two programs, and how it reads their table."""
import io
from pathlib import Path
import subprocess
import tempfile
import types
import unittest
from unittest import mock

import dxgi_presents as presents

HEAD = "Event Name, Type, Event ID, Version, Channel, Level, Opcode, Task, Keyword, PID, TID, Processor Number, Instance ID, Parent Instance ID, Activity ID, Related Activity ID, Clock-Time, Kernel(ms), User(ms), User Data"
FIRST = 134_425_000_000_000_000  # A moment as Windows writes it, late in 2026.


def line(number, pid="0x00001A2C", after=0, provider=presents.PROVIDER, data='"0x1F", 0, 1'):
    return (f"{provider}, win:Start, {number:>10}, 0, 16, 4, 1, 9, 0x8000000000000002, {pid}, 0x00000B10, 1, , , "
            f"{{00000000-0000-0000-0000-000000000000}}, , {FIRST + after}, 0, 0, {data}")


def told(*lines):
    return "\r\n".join([HEAD, *lines, ""])


class Reading(unittest.TestCase):
    def test_a_line_is_the_moment_and_the_number_of_one_process(self):
        table = told("EventTrace, Header, 0, 2, 0, 0, 0, 0, 0x0, 0x00001A2C, 0x1, 0, , , , , 134425000000000000, 0, 0, 65536", line(42), line(43, after=5_000_000),
                     line(42, pid="0x00000004"), line(42, provider="Microsoft-Windows-DxgKrnl"), line(42, after=20_000_000))
        found = presents.calls(table.encode(), 0x1A2C)
        self.assertEqual([number for _at, number in found], [42, 43, 42])
        self.assertAlmostEqual(found[0][0], FIRST / 10 ** 7 - 11_644_473_600, places=3)
        self.assertAlmostEqual(found[2][0] - found[0][0], 2.0, places=5)
        self.assertEqual(presents.kinds(found), {"42": 2, "43": 1})
        self.assertEqual(presents.calls(table.encode(), 6), [])

    def test_the_seconds_are_pythons_own(self):
        """Windows' first second of 1970 is Python's zero."""
        self.assertEqual(presents.calls(told(line(42).replace(str(FIRST), "116444736000000000")).encode(), 0x1A2C), [(0.0, 42)])

    def test_the_table_may_come_in_either_of_windows_ways_of_writing(self):
        table = told(line(42))
        for raw in (table.encode(), table.encode("utf-8-sig"), table.encode("utf-16")):
            self.assertEqual(len(presents.calls(raw, 0x1A2C)), 1)

    def test_a_table_without_what_is_read_from_it_is_refused(self):
        for raw in (b"", told().replace("Clock-Time", "Time").encode(), told().replace(" PID,", "").encode()):
            with self.assertRaisesRegex(ValueError, "no column"):
                presents.calls(raw, 1)

    def test_only_the_start_of_a_picture_counts_and_only_between_the_two_moments(self):
        found = [(9.99, 42), (10.0, 42), (10.1, 43), (11.0, 55), (11.5, 178), (12.0, 42)]
        self.assertEqual(presents.shown(found, 10.0, 12.0), 1.0)
        self.assertEqual(presents.shown([], 10.0, 12.0), 0.0)
        with self.assertRaises(AssertionError):
            presents.shown(found, 12.0, 12.0)


class Asking(unittest.TestCase):
    def setUp(self):
        self.folder = Path(tempfile.mkdtemp(prefix="liminal-presents-"))
        self.addCleanup(lambda: [path.unlink() for path in self.folder.iterdir()] and None or self.folder.rmdir())
        self.asked, self.answer = [], types.SimpleNamespace(returncode=0, stdout="", stderr="")

        def ran(words, **_how):
            self.asked.append(list(words))
            if words[0].endswith("tracerpt.exe"):
                Path(words[words.index("-o") + 1]).write_text(told(line(42)), encoding="utf-8")
            return self.answer
        patch = mock.patch.object(subprocess, "run", ran)
        patch.start()
        self.addCleanup(patch.stop)

    def test_a_trace_is_started_stopped_and_read_with_windows_own_programs(self):
        trace = presents.Trace(self.folder)
        trace.start()
        with self.assertRaises(AssertionError):
            trace.calls(0x1A2C)
        trace.stop()
        trace.stop()  # A second stop asks for nothing.
        self.assertEqual(len(trace.calls(0x1A2C)), 1)
        raw, table = str(self.folder / "liminal-frames.etl"), str(self.folder / "liminal-frames.csv")
        self.assertEqual([[Path(words[0].replace("\\", "/")).name, *words[1:]] for words in self.asked], [
            ["logman.exe", "start", "liminal-frames", "-p", "Microsoft-Windows-DXGI", "0x2", "0x5", "-o", raw, "-ets"],
            ["logman.exe", "stop", "liminal-frames", "-ets"],
            ["tracerpt.exe", raw, "-o", table, "-of", "CSV", "-y"]])

    def test_a_table_without_the_process_is_shown_to_whoever_reads_the_run(self):
        trace = presents.Trace(self.folder)
        for pid, told_so in ((0x1A2C, False), (7, True)):
            with mock.patch("sys.stdout", new_callable=io.StringIO) as said:
                self.assertEqual(len(trace.calls(pid)), 0 if told_so else 1)
            self.assertEqual("No line of process 7 in the table, which begins: [\"Event Name, Type," in said.getvalue(), told_so)
            self.assertEqual(bool(said.getvalue()), told_so)

    def test_a_program_that_refuses_is_told_in_its_own_words(self):
        self.answer = types.SimpleNamespace(returncode=5, stdout="Error:\r\nAccess is denied.\r\n", stderr="")
        trace = presents.Trace(self.folder)
        with self.assertRaisesRegex(OSError, "(?s)logman.exe did not do its work: .*Access is denied"):
            trace.start()
        self.assertFalse(trace.on)

    def test_the_programs_are_the_systems(self):
        with mock.patch.dict("os.environ", {"SystemRoot": "/win"}):
            self.assertEqual(presents.command("logman.exe"), str(Path("/win/System32/logman.exe")))


if __name__ == "__main__":
    unittest.main()
