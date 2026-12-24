import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_work_expect as work
import packaged_work_windows as journeys

FOLDER = ("Godot", "app_userdata", "LIMINAL OS Godot")
# A journey of five steps for a made-up app: type a name and save it; after a restart, count once.
TINY = {"first": [{"name": "open", "key": "F6", "times": 1},
                  {"name": "name it", "key": "type", "times": 2, "text": "ab"},
                  {"name": "save", "key": "Return", "times": 1, "saves": "name"},
                  {"name": "look", "key": "shift+Tab", "times": 2}],
        "restart": [{"name": "count", "key": "Return", "times": 1, "saves": "count"}]}


def tiny_after(effect, before, _found, _since):
    if effect == "name":
        assert before is None
        return {"name": "ab", "count": 0}
    assert effect == "count"
    return dict(before, count=before["count"] + 1)


RULE = types.SimpleNamespace(FIXTURE=TINY, after=tiny_after)


class Process:
    pid = 4242

    def __init__(self):
        self.code = None

    def poll(self):
        return self.code

    def wait(self, timeout=None):
        if self.code is None:
            raise journeys.subprocess.TimeoutExpired("app", timeout)
        return self.code

    def kill(self):
        self.code = -9


class Pretend:
    """A desktop with one made-up app on it. `fault` names one thing the app or the desktop gets wrong."""

    def __init__(self, fault=""):
        self.fault, self.pressed, self.typed, self.starts = fault, [], "", 0
        self.front_is_app, self.absent = True, 0
        self.process = self.folder = self.cache = None

    def prepare(self):
        pass

    def profile(self):
        return self.folder / work.PROFILE

    def write(self, value):
        self.profile().write_bytes(json.dumps(value).encode())

    def launch(self, _app, env, log):
        self.starts += 1
        self.folder, self.cache = Path(env["APPDATA"]).joinpath(*FOLDER), Path(env["LOCALAPPDATA"])
        lease = self.folder / (work.PROFILE + ".writer")
        lease.mkdir(parents=True, exist_ok=True)
        (lease / "owner").write_text("4242", encoding="utf-8")
        with log.open("a", encoding="utf-8") as out:
            out.write("ERROR: made up\n" if self.fault == "error" else "started\n")
        (self.cache / "driver-cache").mkdir(exist_ok=True)
        if self.fault == "start" and self.starts == 2:
            self.write({"name": "ab", "count": 5})
        self.process, self.typed = Process(), ""
        if self.fault == "unseen":
            self.front_is_app = False
        return self.process

    def window(self, _process):
        return None if self.fault == "windowless" else 7

    def with_app(self, process):
        return self.front_is_app and process is self.process

    def bring(self, _window, _nudge):
        self.front_is_app = self.fault != "unseen"

    def front(self):
        return "LIMINAL OS Godot" if self.front_is_app else "Another window"

    def held(self):
        return ["Shift"] if self.fault == "held" else []

    def press(self, events):
        if self.fault == "refused":
            return False
        self.pressed.append(events)
        shifted = events[0][0] == 0x10
        key = next(code for code, up in events if not up and code != 0x10)
        if key == 0x75 and self.fault == "dies":
            self.process.code = 3
        elif 0x41 <= key <= 0x5A:
            self.typed += chr(key + 32)
        elif key == 0x09 and shifted:
            if self.fault == "extra":
                self.write({"name": "ab", "count": 1})
            elif self.fault == "gone":
                self.profile().unlink(missing_ok=True)
            elif self.fault == "blink":
                self.absent = 2
            elif self.fault == "leaves":
                self.front_is_app = False
        elif key == 0x0D:
            self.save()
        return True

    def save(self):
        if self.fault == "silent":
            return
        if self.starts == 1:
            self.write({"name": "zz" if self.fault == "other" else self.typed, "count": 0})
        else:
            before = json.loads(self.profile().read_bytes())
            self.write(dict(before, count=before["count"] + (2 if self.fault == "twice" else 1)))
        if self.fault == "stray":
            (self.folder / "notes.txt").write_text("left behind", encoding="utf-8")
        if self.fault == "cached":
            (self.cache / work.PROFILE).write_bytes(b"{}")

    def ask_to_close(self, _window):
        if self.fault == "deaf":
            return False
        if self.fault == "stays":
            return True
        if self.fault != "lease":
            lease = self.folder / (work.PROFILE + ".writer")
            (lease / "owner").unlink()
            lease.rmdir()
        if self.fault == "parting":
            self.write({"name": "ab", "count": 9})
        self.process.code = 1 if self.fault == "crash" else 0
        return True

    def read(self, path):
        if self.absent:
            self.absent -= 1
            return None
        try:
            return Path(path).read_bytes()
        except FileNotFoundError:
            return None

    def screen(self):
        return (2, 1, bytes(8))


def carried(fault=""):
    """What carrying the made-up journey prints, and the desktop it ran on."""
    desktop, said = Pretend(fault), io.StringIO()
    with contextlib.redirect_stdout(said):
        line = journeys.carry("app.exe", "tiny", desktop)
    return line, desktop, said.getvalue()


class PackagedWorkWindows(unittest.TestCase):
    def setUp(self):
        quick = {"gap": 0, "quiet": 0, "patience": 0.3, "settle": 0, "opening": 0.5, "closing": 0.1, "turn": 0, "absent": 0.3}
        patches = [mock.patch.object(journeys.Desk, name, value) for name, value in quick.items()]
        patches.append(mock.patch.dict(journeys.JOURNEYS, {"tiny": (RULE, 2, lambda _desk, end: {"count": end["count"]})}))
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)

    def stopped(self, fault):
        with self.assertRaises(AssertionError) as wrong:
            carried(fault)
        return str(wrong.exception)

    def test_every_key_of_the_five_journeys_can_be_pressed(self):
        for word in ("work", "somnia", "afterhours", "crew", "staff"):
            fixture = journeys.JOURNEYS[word][0].FIXTURE
            for step in fixture["first"] + fixture["restart"]:
                presses = journeys.strokes(step)
                # A step that only waits presses nothing.
                self.assertEqual(len(presses), step.get("times", 0), step)
                self.assertEqual("wait" in step, "key" not in step, step)
                for events in presses:
                    # Every key that goes down comes up again.
                    self.assertEqual(sorted(code for code, up in events if not up), sorted(code for code, up in events if up), step)

    def test_each_journey_expects_as_many_saves_as_its_fixture_names(self):
        for word in ("work", "somnia", "afterhours", "crew", "staff"):
            rule, saves, *_ = journeys.JOURNEYS[word]
            self.assertEqual(saves, sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part]), word)

    def test_a_waiting_step_presses_nothing_and_is_named_so(self):
        step = {"name": "arrive", "wait": "arrival", "saves": "arrive"}
        self.assertEqual(journeys.strokes(step), [])
        self.assertEqual(journeys.named(step), "no key, waiting for the arrival")

    def test_the_staff_desk_gives_an_arrival_twice_the_ride_and_a_key_the_usual_time(self):
        rule, saves, _told, kind, parts = journeys.JOURNEYS["staff"]
        self.assertEqual((saves, parts), (14, ("first", "restart", "")))
        desk = kind.__new__(kind)
        desk.rule = rule
        given = []
        with mock.patch.object(journeys.Desk, "take", lambda self, _number, _step: given.append(self.patience)):
            desk.take(1, {"name": "arrive", "wait": "arrival", "saves": "arrive"})
            desk.take(2, {"name": "board", "key": "Return", "times": 1, "saves": "board again"})
        self.assertEqual(given, [2 * rule.RIDE_SECONDS, journeys.Desk.patience])
        self.assertGreater(given[0], rule.RIDE_SECONDS + 5)

    def test_a_typed_letter_is_its_own_key_pressed_once(self):
        self.assertEqual(journeys.strokes({"key": "type", "times": 2, "text": "az"}),
                         [[(0x41, False), (0x41, True)], [(0x5A, False), (0x5A, True)]])

    def test_a_named_key_is_pressed_as_often_as_the_step_says(self):
        self.assertEqual(journeys.strokes({"key": "shift+Tab", "times": 2}),
                         [[(0x10, False), (0x09, False), (0x09, True), (0x10, True)]] * 2)
        self.assertEqual(journeys.strokes({"key": "Down", "times": 1}), [[(0x28, False), (0x28, True)]])

    def test_text_it_cannot_type_is_refused(self):
        for step in ({"key": "type", "times": 1, "text": "A"}, {"key": "type", "times": 1, "text": "7"},
                     {"key": "type", "times": 1, "text": " "}, {"key": "type", "times": 3, "text": "ab"}, {"key": "F13", "times": 1}):
            with self.assertRaises(ValueError, msg=step):
                journeys.strokes(step)

    def test_it_only_starts_on_a_windows_desktop_named_disposable(self):
        self.assertIsNone(journeys.refusal("nt", "1", [__file__], 0))
        self.assertIsNone(journeys.refusal("nt", "1", [__file__, "somnia", "work"], 0))
        for system, switch, arguments in (("posix", "1", [__file__]), ("nt", None, [__file__]), ("nt", "0", [__file__]), ("nt", "1", []),
                                          ("nt", "1", [__file__ + ".missing"]), ("nt", "1", [__file__, "poolnet"]),
                                          ("nt", "1", [__file__, "work", "work"])):
            self.assertIn("disposable Windows desktop", journeys.refusal(system, switch, arguments, 0), (system, switch, arguments))

    def test_a_desktop_whose_clock_is_not_utc_is_refused(self):
        for offset in (3600, -18000):
            self.assertIn("clock to UTC", journeys.refusal("nt", "1", [__file__], offset))

    def test_main_stops_before_anything_starts_when_refused(self):
        argv, switch = sys.argv, os.environ.pop("LIMINAL_DISPOSABLE_DESKTOP", None)
        try:
            sys.argv = ["packaged_work_windows.py", __file__]
            with self.assertRaises(SystemExit) as stopped:
                journeys.main()
            self.assertIn("disposable Windows desktop", str(stopped.exception))
        finally:
            sys.argv = argv
            if switch is not None:
                os.environ["LIMINAL_DISPOSABLE_DESKTOP"] = switch

    def test_the_engine_folder_is_named_by_the_caller(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp).joinpath(*FOLDER)
            (folder / "logs").mkdir(parents=True)
            (folder / "logs" / "godot.log").write_text("started", encoding="utf-8")
            (folder / work.PROFILE).write_text("{}", encoding="utf-8")
            work.check_beside(Path(tmp), False, "now", "Godot")
            # The Linux runs name godot, and are not shown a folder called Godot as the engine's own.
            with self.assertRaises(AssertionError):
                work.check_beside(Path(tmp), False, "now")
            report = folder / ("afterhours-report-" + "0" * 24)
            report.mkdir()
            (report / "operations-report.json").write_text(work.report(), encoding="utf-8")
            work.check_beside(Path(tmp), True, "now", "Godot")
            with self.assertRaises(AssertionError):
                work.check_beside(Path(tmp), False, "now", "Godot")

    def test_a_clean_journey_is_carried_to_its_last_line(self):
        line, desktop, said = carried()
        self.assertEqual(line, {"keys": 7, "saves": 2, "starts": 3, "count": 1, "caches": ["driver-cache"]})
        self.assertEqual(said.strip(), "GODOT_PACKAGED_TINY_WINDOWS_OK " + json.dumps(line))
        self.assertEqual(desktop.starts, 3)
        self.assertEqual(desktop.pressed, [[(0x75, False), (0x75, True)], [(0x41, False), (0x41, True)], [(0x42, False), (0x42, True)],
                                           [(0x0D, False), (0x0D, True)], *[[(0x10, False), (0x09, False), (0x09, True), (0x10, True)]] * 2,
                                           [(0x0D, False), (0x0D, True)]])
        self.assertFalse(desktop.folder.exists(), "The run's folders were left behind.")

    def test_a_profile_missing_for_a_moment_between_remove_and_rename_is_read_again(self):
        self.assertEqual(carried("blink")[0]["saves"], 2)

    def test_what_the_app_gets_wrong_stops_the_journey_at_its_step(self):
        for fault, step, said in (
                ("extra", "run 1, step 4, look", "The saved profile changed"),
                ("gone", "run 1, step 4, look", "The saved profile changed"),
                ("other", "run 1, step 3, save", "Something else was saved: {'name': {'expected': 'ab', 'found': 'zz'}}"),
                ("twice", "run 2, step 1, count", "Something else was saved: {'count': {'expected': 1, 'found': 2}}"),
                ("silent", "run 1, step 3, save", "Nothing was saved."),
                ("stray", "run 1, step 3, save", "files beside the profile: ['Godot/app_userdata/LIMINAL OS Godot/notes.txt']"),
                ("cached", "run 1, step 3, save", "the app's own files are in the folder for caches: ['colony-v1.json']"),
                ("dies", "run 1, step 1, open", "The app ended by itself."),
                ("start", "run 2, starting", "Starting the app changed the saved profile."),
                ("windowless", "run 1, starting", "showed no window or took no writer lease"),
                ("deaf", "run 1, closing", "The close request could not be sent."),
                ("stays", "run 1, closing", "did not exit cleanly after its window was asked to close: None"),
                ("crash", "run 1, closing", "did not exit cleanly after its window was asked to close: 1"),
                ("lease", "run 1, closing", "The closed app left its writer lease."),
                ("parting", "run 1, closing", "Closing the app changed the saved profile.")):
            message = self.stopped(fault)
            self.assertTrue(message.startswith(f"tiny, {step}: "), (fault, message))
            self.assertIn(said, message, fault)
            self.assertNotIn("Not sent as named", message, fault)

    def test_what_the_desktop_gets_wrong_is_told_as_the_rehearsals_fault(self):
        for fault, step, said in (
                ("unseen", "run 1, starting", "the app's window did not take the keyboard."),
                ("held", "run 1, step 1, open", "held on this desktop before the press: ['Shift']."),
                ("refused", "run 1, step 1, open", "Windows refused the key."),
                ("leaves", "run 1, step 4, look", "the keyboard left the app's windows.")):
            message = self.stopped(fault)
            self.assertTrue(message.startswith(f"tiny, {step}: Not sent as named, a fault of the rehearsal and not of the app: "), (fault, message))
            self.assertIn(said, message, fault)

    def test_no_picture_is_taken_while_a_ride_is_under_way_unless_something_failed(self):
        def visitors(ride):
            return json.dumps({"multiverse": {"visitors": {"june": {"world": "mall", "ride": {}}, "wren": {"world": "mall", "ride": ride}}}}).encode()
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(journeys, "SHOTS", tmp):
            desk = object.__new__(journeys.Desk)
            desk.word, desk.shots, desk.desktop = "tiny", 0, mock.Mock(screen=lambda: (1, 1, bytes(4)))
            for kept, name in ((None, "start"), (visitors({}), "queue"), (visitors({"to": "somnia"}), "board"), (visitors({"to": "somnia"}), "failed")):
                desk.kept = kept
                desk.shot(name)
            self.assertEqual(sorted(path.name for path in Path(tmp).iterdir()), ["tiny-01-start.png", "tiny-02-queue.png", "tiny-03-failed.png"])

    def test_an_error_in_the_apps_log_fails_a_journey_that_saved_everything(self):
        self.assertIn("the app reported errors: ERROR: made up", self.stopped("error"))

    def test_a_failure_prints_the_last_keys_and_a_picture_of_the_screen(self):
        desktop, said = Pretend("leaves"), io.StringIO()
        with contextlib.redirect_stdout(said), self.assertRaises(AssertionError) as wrong:
            journeys.carry("app.exe", "tiny", desktop)
        lines = said.getvalue().splitlines()
        self.assertIn("PACKAGED_WORK_SENT tiny, run 1, save: 1 x Return; keyboard then with 'LIMINAL OS Godot'", lines)
        self.assertIn("PACKAGED_WORK_SENT tiny, run 1, look: 2 x shift+Tab; keyboard then with 'Another window'", lines)
        self.assertTrue(lines[-1].startswith("PACKAGED_WORK_PICTURE tiny-failed.png 0000 "), lines[-1])
        self.assertIn("keyboard is with 'Another window'", str(wrong.exception))
        self.assertFalse(desktop.folder.exists(), "The run's folders were left behind.")


if __name__ == "__main__":
    unittest.main()
