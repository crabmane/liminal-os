import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_poolnet_expect as expect

LOW, HIGH = 1_800_000_000, 1_800_000_060
ROW = {"started_at": LOW + 5, "duration_seconds": 1500, "ended_at": LOW + 12, "elapsed_seconds": 7, "outcome": "stopped"}


def part(active=None, history=()):
    return {"poolnet": {"version": 1, "active": dict(active or {}), "history": [dict(row) for row in history]},
            "poolnet_desk": {}, "poolnet_audio": {"level": 12}}


class PackagedPoolnetExpect(unittest.TestCase):
    def test_the_fixture_is_one_journey_a_keyboard_can_make(self):
        fixture = expect.FIXTURE
        self.assertEqual(expect.WATCHED, ["poolnet", "poolnet_desk", "poolnet_audio"])
        last = "none"
        for name in ("first", "restart"):
            self.assertTrue(fixture[name])
            for step in fixture[name]:
                self.assertTrue(step["name"] and step["focus"], step)
                self.assertIn(step["saved"], fixture["states"], step)
                self.assertNotEqual("type" in step, "key" in step, step)
                if "type" in step:
                    self.assertTrue(step["type"] and set(step["type"]) <= set(expect.LETTERS), step)
                    self.assertNotIn("times", step)
                else:
                    self.assertIn(step["key"], expect.NAMED_KEYS, step)
                    self.assertGreaterEqual(step["times"], 1, step)
                self.assertEqual(len(expect.keys(step)), len(step["type"]) if "type" in step else step["times"])
                # A step names a part it saves exactly when the expected state changes with it,
                # and the named part is the only one that changes.
                was, now = fixture["states"][last], fixture["states"][step["saved"]]
                self.assertEqual("saves" in step, step["saved"] != last, step)
                if "saves" in step:
                    self.assertIn(step["saves"], expect.WATCHED)
                    changed = [field for field in expect.WATCHED if (was or {}).get(field, {}) != now[field]]
                    self.assertEqual(changed, [step["saves"]], step)
                last = step["saved"]
        self.assertEqual(fixture["first"][0]["saved"], "none")
        self.assertEqual(fixture["restart"][0]["saved"], fixture["first"][-1]["saved"])
        self.assertEqual(last, "longer")

    def test_keys_spells_a_typed_step_letter_by_letter(self):
        self.assertEqual(expect.keys({"type": "a b"}), ["a", "space", "b"])
        self.assertEqual(expect.keys({"key": "Tab", "times": 3}), ["Tab", "Tab", "Tab"])

    def test_watched_keeps_only_the_watched_parts(self):
        self.assertIsNone(expect.watched(None))
        self.assertEqual(expect.watched({"poolnet": {}, "lighting": "Dusk", "poolnet_audio": {"level": 3}}),
                         {"poolnet": {}, "poolnet_desk": None, "poolnet_audio": {"level": 3}})

    def test_shaped_replaces_readings_taken_during_the_run(self):
        self.assertIsNone(expect.shaped(None, LOW, HIGH))
        plain = {"poolnet": {}, "poolnet_desk": {}, "poolnet_audio": {"level": 12}}
        self.assertEqual(expect.shaped(plain, LOW, HIGH), plain)
        seen = part({"started_at": LOW + 20.0, "duration_seconds": 1500.0}, [ROW])
        untouched = copy.deepcopy(seen)
        shaped = expect.shaped(seen, LOW, HIGH)
        self.assertEqual(seen, untouched)
        self.assertEqual(shaped["poolnet"]["active"], {"started_at": "time", "duration_seconds": 1500})
        self.assertEqual(shaped["poolnet"]["history"], [{"started_at": "time", "duration_seconds": 1500, "ended_at": "time",
                                                         "elapsed_seconds": "elapsed", "outcome": "stopped"}])
        self.assertEqual(shaped, expect.FIXTURE["states"]["second"] | {"poolnet_desk": {}, "poolnet_audio": {"level": 12}})

    def test_shaped_refuses_readings_that_do_not_belong_to_the_run(self):
        for wrong in (part({"started_at": LOW - 2, "duration_seconds": 1500}),
                      part({"started_at": HIGH + 2, "duration_seconds": 1500}),
                      part({"started_at": LOW + 0.5, "duration_seconds": 1500}),
                      part({"started_at": True, "duration_seconds": 1500}),
                      part({"duration_seconds": 1500}),
                      part(history=[ROW | {"elapsed_seconds": 8}]),
                      part(history=[ROW | {"ended_at": LOW + 4, "elapsed_seconds": -1}]),
                      part(history=[ROW | {"ended_at": HIGH + 2, "elapsed_seconds": HIGH + 2 - LOW - 5}]),
                      part(history=[{field: value for field, value in ROW.items() if field != "ended_at"}])):
            with self.assertRaises(AssertionError, msg=wrong):
                expect.shaped(wrong, LOW, HIGH)

    def test_follows_allows_one_session_started_or_ended(self):
        running = {"started_at": LOW + 5, "duration_seconds": 1500}
        later = {"started_at": LOW + 30, "duration_seconds": 1500}
        self.assertTrue(expect.follows(None, part()))
        self.assertTrue(expect.follows({"poolnet": {}}, part(running)))
        self.assertTrue(expect.follows(part(running), part(running)))
        self.assertTrue(expect.follows(part(running), part(history=[ROW])))
        self.assertTrue(expect.follows(part(history=[ROW]), part(later, [ROW])))
        # A different session ended, an earlier row changed, a row lost, two sessions at once.
        self.assertFalse(expect.follows(part(later), part(history=[ROW])))
        self.assertFalse(expect.follows(part(running), part(history=[ROW | {"duration_seconds": 60}])))
        self.assertFalse(expect.follows(part(later, [ROW]), part(history=[ROW | {"started_at": LOW + 30}, ROW | {"outcome": "completed"}])))
        self.assertFalse(expect.follows(part(history=[ROW]), part(later)))
        self.assertFalse(expect.follows(part(running), part(later)))
        self.assertFalse(expect.follows(part(running), part(history=[ROW, ROW])))

    def test_only_allows_a_change_to_the_named_part_alone(self):
        was = {"lighting": "Local", "poolnet": {}, "poolnet_audio": {}}
        self.assertTrue(expect.only(was, was | {"poolnet_audio": {"level": 12}}, "poolnet_audio"))
        self.assertFalse(expect.only(was, was, "poolnet_audio"))
        self.assertFalse(expect.only(was, was | {"poolnet_audio": {"level": 12}, "lighting": "Dusk"}, "poolnet_audio"))
        self.assertFalse(expect.only(was, was | {"poolnet_audio": {"level": 12}, "extra": 1}, "poolnet_audio"))
        self.assertFalse(expect.only(was, {"lighting": "Local", "poolnet_audio": {"level": 12}}, "poolnet_audio"))


if __name__ == "__main__":
    unittest.main()
