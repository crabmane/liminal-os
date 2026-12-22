import contextlib
import io
import json
from pathlib import Path
import sys
import time
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_clock_windows as clocked
import packaged_keys_windows as keys
import packaged_work_windows as journeys
from test_packaged_work_windows import Pretend

# A journey for a made-up app, in the shape of the POOLNET and ride fixtures: each step names what must
# be on disk after it. Type a name and save it; after a restart count once by key, and once more by waiting.
TINY = {"first": [{"name": "open", "key": "F6", "times": 1, "saved": None},
                  {"name": "name it", "type": "a b", "saved": None},
                  {"name": "to the end", "key": "End", "times": 1, "saved": None},
                  {"name": "save", "key": "Return", "times": 1, "saved": {"count": 0}, "saves": "count"},
                  {"name": "look", "key": "shift+Tab", "times": 2, "saved": {"count": 0}}],
        "restart": [{"name": "count", "key": "Return", "times": 1, "saved": {"count": 1}, "saves": "count"},
                    {"name": "arrive", "wait": "arrival", "saved": {"count": 2}, "saves": "count"}]}
SPANS = []
LANDED = clocked.Platform.landed  # The train's own reading of a save, which the made-up app's profile cannot be given.


def tiny_keys(step):
    if "wait" in step:
        return []
    if "type" in step:
        return ["space" if letter == " " else letter for letter in step["type"]]
    return [step["key"]] * step["times"]


def tiny_shaped(part, low, high):
    SPANS.append((low, high))
    assert low <= high
    return part


def tiny_follows(before, after):
    return after["count"] == (0 if before is None else before["count"] + 1)


RULE = types.SimpleNamespace(
    FIXTURE=TINY, RIDE_SECONDS=0.3, keys=tiny_keys, shaped=tiny_shaped, follows=tiny_follows,
    want=lambda step: step["saved"],
    watched=lambda whole: None if whole is None else {"count": whole.get("count")},
    only=lambda before, after, part: {k: v for k, v in before.items() if k != part} == {k: v for k, v in after.items() if k != part} and before.get(part) != after.get(part))


class Timed(Pretend):
    """The made-up app, which also counts once by itself a moment after its second start's key."""

    def __init__(self, fault=""):
        super().__init__(fault)
        self.due = None

    def save(self):
        super().save()
        if self.starts == 2:
            if self.fault == "meddle":
                self.write(dict(json.loads(self.profile().read_bytes()), name="other"))
            self.due = None if self.fault in ("never", "twice") else time.monotonic() + 0.15

    def read(self, path):
        if self.due is not None and time.monotonic() >= self.due:
            self.due = None
            before = json.loads(self.profile().read_bytes())
            self.write(dict(before, count=before["count"] + (5 if self.fault == "leap" else 1)))
        return super().read(path)


def carried(fault="", kind=clocked.Platform):
    table = {"tiny": (RULE, 3, lambda _desk, end: {"count": end["count"]}, kind, ("first", "restart"))}
    desktop, said = Timed(fault), io.StringIO()
    with contextlib.redirect_stdout(said):
        line = journeys.carry("app.exe", "tiny", desktop, table)
    return line, desktop, said.getvalue()


class PackagedClockWindows(unittest.TestCase):
    def setUp(self):
        quick = {"gap": 0, "quiet": 0, "patience": 0.3, "settle": 0, "opening": 0.5, "closing": 0.1, "turn": 0, "absent": 0.3}
        patches = [mock.patch.object(journeys.Desk, name, value) for name, value in quick.items()]
        patches.append(mock.patch.object(clocked.Clocked, "still", 0.05))
        patches.append(mock.patch.object(clocked.Platform, "landed", lambda self, _found: None))
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)
        SPANS.clear()

    def stopped(self, fault, kind=clocked.Platform):
        with self.assertRaises(AssertionError) as wrong:
            carried(fault, kind)
        return str(wrong.exception)

    def test_every_key_of_both_journeys_can_be_pressed(self):
        for word, presses in (("poolnet", 80), ("ride", 17)):
            rule, _saves, _told, kind, parts = clocked.JOURNEYS[word]
            self.assertEqual(parts, ("first", "restart"))
            count = 0
            for step in rule.FIXTURE["first"] + rule.FIXTURE["restart"]:
                for events in kind.presses(rule, step):
                    count += 1
                    self.assertEqual(sorted(code for code, up in events if not up), sorted(code for code, up in events if up), step)
            self.assertEqual(count, presses, word)

    def test_each_journey_expects_as_many_saves_as_its_fixture_names(self):
        for word, (rule, saves, *_rest) in clocked.JOURNEYS.items():
            self.assertEqual(saves, sum("saves" in step for part in ("first", "restart") for step in rule.FIXTURE[part]), word)

    def test_a_name_from_the_rules_is_one_press(self):
        self.assertEqual(clocked.stroke("t"), [(0x54, False), (0x54, True)])
        self.assertEqual(clocked.stroke("space"), [(0x20, False), (0x20, True)])
        self.assertEqual(clocked.stroke("End"), [(0x23, False), (0x23, True)])
        self.assertEqual(clocked.stroke("Escape"), [(0x1B, False), (0x1B, True)])
        self.assertEqual(clocked.stroke("shift+Tab"), [(0x10, False), (0x09, False), (0x09, True), (0x10, True)])
        for name in ("T", "7", " ", "Home", "", "alt+Tab"):
            with self.assertRaises(ValueError, msg=name):
                clocked.stroke(name)

    def test_end_is_the_key_beside_the_letters(self):
        self.assertIn(keys.KEYS["End"], keys.EXTENDED)

    def test_a_waiting_step_presses_nothing(self):
        self.assertEqual(clocked.Platform.presses(RULE, TINY["restart"][1]), [])
        self.assertEqual(journeys.named(TINY["restart"][1]), "no key, waiting for the arrival")
        self.assertEqual(journeys.named(TINY["first"][1]), "typed 'a b'")

    def test_only_its_own_journeys_are_taken_and_the_clock_may_be_anywhere(self):
        self.assertIsNone(journeys.refusal("nt", "1", [__file__, "ride", "poolnet"], 0, clocked.JOURNEYS))
        self.assertIn("any of: poolnet ride.", journeys.refusal("nt", "1", [__file__, "work"], 0, clocked.JOURNEYS))
        with mock.patch.object(journeys, "main") as started:
            clocked.main()
        started.assert_called_once_with(clocked.JOURNEYS, 0)

    def test_a_clean_journey_with_an_arrival_is_carried_to_its_last_line(self):
        line, desktop, said = carried()
        self.assertEqual(line, {"keys": 9, "saves": 3, "starts": 2, "count": 2, "caches": ["driver-cache"]})
        self.assertEqual(said.strip(), "GODOT_PACKAGED_TINY_WINDOWS_OK " + json.dumps(line))
        self.assertEqual(desktop.starts, 2)
        self.assertEqual(desktop.typed, "")
        self.assertEqual(desktop.pressed[1:4], [[(0x41, False), (0x41, True)], [(0x20, False), (0x20, True)], [(0x42, False), (0x42, True)]])
        self.assertTrue(SPANS and all(isinstance(low, float) and isinstance(high, float) for low, high in SPANS))

    def test_poolnet_is_given_its_readings_in_whole_seconds(self):
        self.assertEqual(carried(kind=clocked.Sanctuary)[0]["saves"], 3)
        self.assertTrue(SPANS and all(isinstance(low, int) and isinstance(high, int) for low, high in SPANS))

    def test_what_the_app_gets_wrong_stops_the_journey_at_its_step(self):
        for fault, step, said in (
                ("extra", "run 1, step 5, look", "The saved profile changed: {'count': 1}"),
                ("gone", "run 1, step 5, look", "The saved profile changed: None"),
                ("silent", "run 1, step 4, save", "Did not save {'count': 0}: nothing was written."),
                ("twice", "run 2, step 1, count", "Did not save {'count': 1}: found {'count': 2}."),
                ("meddle", "run 2, step 1, count", "Changed more than count: ['count', 'name']"),
                ("never", "run 2, step 2, arrive", "Did not save {'count': 2}: nothing was written."),
                ("leap", "run 2, step 2, arrive", "Did not save {'count': 2}: found {'count': 6}."),
                ("dies", "run 1, step 1, open", "The app ended by itself."),
                ("parting", "run 1, closing", "Closing the app changed the saved profile.")):
            message = self.stopped(fault)
            self.assertTrue(message.startswith(f"tiny, {step}: "), (fault, message))
            self.assertIn(said, message, fault)

    def test_a_late_step_says_how_long_after_the_boarding_it_was(self):
        desk_class = clocked.Platform
        with mock.patch.object(desk_class, "landed", lambda self, _found: setattr(self, "boarded", time.monotonic())):
            message = self.stopped("never")
        self.assertRegex(message, r"This was \d+\.\d s after the last boarding, and a ride is due after 0\.3 s\.")
        self.assertNotIn("after the last boarding", self.stopped("never", clocked.Sanctuary))

    def test_a_fixture_that_disagrees_with_the_disk_is_told_at_a_step_that_saves_nothing(self):
        wrong = {"first": [dict(TINY["first"][0], saved={"count": 4})], "restart": []}
        with mock.patch.object(RULE, "FIXTURE", wrong):
            message = self.stopped("")
        self.assertIn("tiny, run 1, step 1, open: The fixture expects {'count': 4} on disk here: found None", message)

    def test_a_waiting_step_is_given_twice_the_ride_and_a_pressed_one_the_usual_patience(self):
        desk = clocked.Platform.__new__(clocked.Platform)
        desk.rule, desk.patience = RULE, 7
        self.assertEqual(desk.limit({"wait": "arrival"}), 2 * RULE.RIDE_SECONDS)
        self.assertEqual(desk.limit({"key": "Return", "times": 1}), 7)
        pool = clocked.Sanctuary.__new__(clocked.Sanctuary)
        pool.rule, pool.patience = RULE, 7
        self.assertEqual(pool.limit({"wait": "arrival"}), 7)

    def test_the_boarding_is_read_from_the_travel_log(self):
        desk = types.SimpleNamespace(boarded=None)
        LANDED(desk, {"multiverse": {"log": [{"name": "departed"}, {"name": "cancelled"}]}})
        self.assertIsNone(desk.boarded)
        LANDED(desk, {"multiverse": {"log": [{"name": "cancelled"}, {"name": "departed"}]}})
        self.assertIsNotNone(desk.boarded)

    def test_the_last_lines_tell_what_the_linux_runs_tell(self):
        end = {"poolnet": {"active": {"started_at": 9}, "history": [{"elapsed_seconds": 4}]}, "poolnet_desk": {"draft": "tide pool dusk"},
               "poolnet_audio": {"level": 45}}
        self.assertEqual(clocked.told_poolnet(None, end), {"level": 45, "draft": "tide pool dusk", "ended_sessions": 1,
                                                           "session_running": True, "first_session_seconds": 4})
        rows = [{"name": name} for name in ("departed", "cancelled", "departed", "arrived")]
        self.assertEqual(clocked.told_ride(None, {"multiverse": {"log": rows, "visitors": {"you": {"world": "mall", "ride": {}}}}}),
                         {"boardings": 2, "cancellations": 1, "arrivals": 1, "you": "mall"})


if __name__ == "__main__":
    unittest.main()
