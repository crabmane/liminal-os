import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_ride_expect as expect

LOW, HIGH = 1_800_000_000.0, 1_800_000_090.0
T, M = "eternal-transit", "mall"


def row(name, world, at, rider="you"):
    return {"rider": rider, "name": name, "world": world, "at": at}


def part(you, log, others=None):
    visitors = {"you": you, "june": {"world": M, "ride": {}}, "kit": {"world": M, "ride": {}}, "moss": {"world": M, "ride": {}}}
    visitors.update(others or {})
    return {"multiverse": {"schema": 1, "visitors": visitors, "log": [dict(entry) for entry in log], "sites": {}}}


def riding(world, to, started):
    return {"world": world, "ride": {"to": to, "started": started, "arrives": started + 12.0}}


def at(world):
    return {"world": world, "ride": {}}


ABOARD = part(riding(M, T, LOW + 5.25), [row("departed", M, LOW + 5.25)])
STAYED = part(at(M), [row("departed", M, LOW + 5.25), row("cancelled", M, LOW + 8.5)])
ARRIVED = part(at(T), [row("departed", M, LOW + 5.25), row("arrived", T, LOW + 17.75)])


class PackagedRideExpect(unittest.TestCase):
    def test_the_fixture_is_one_journey_a_keyboard_can_make(self):
        fixture = expect.FIXTURE
        self.assertEqual(expect.WATCHED, ["multiverse"])
        last, real = "none", None
        for name in ("first", "restart"):
            self.assertTrue(fixture[name])
            for step in fixture[name]:
                self.assertTrue(step["name"] and step["focus"], step)
                self.assertIn(step["saved"], fixture["states"], step)
                self.assertNotEqual("wait" in step, "key" in step, step)
                if "key" in step:
                    self.assertIn(step["key"], expect.NAMED_KEYS, step)
                    self.assertGreaterEqual(step["times"], 1, step)
                    self.assertEqual(len(expect.keys(step)), step["times"])
                else:
                    self.assertEqual((expect.keys(step), step.get("saves")), ([], "multiverse"), step)
                # A step names the part it saves exactly when the expected state changes with it.
                self.assertEqual("saves" in step, step["saved"] != last, step)
                if "saves" in step:
                    # Each saved state, given clock readings, follows from the one before it.
                    filled = self._with_readings(fixture["states"][step["saved"]], real)
                    self.assertTrue(expect.follows(real, filled), step)
                    self.assertEqual(expect.shaped(filled, LOW, HIGH), fixture["states"][step["saved"]], step)
                    real = filled
                last = step["saved"]
        self.assertEqual(fixture["first"][0]["saved"], "none")
        self.assertEqual(fixture["restart"][0]["saved"], fixture["first"][-1]["saved"])
        self.assertEqual(last, "home")

    def _with_readings(self, state, before):
        # Give a fixture state real readings: old rows keep theirs, a new row is 3 s after the
        # last one, or 12.5 s after its departure for an arrival.
        out = copy.deepcopy(state)
        old = (before or {}).get("multiverse", {}).get("log", [])
        log = out["multiverse"]["log"]
        for index, entry in enumerate(log):
            if index < len(old):
                entry["at"] = old[index]["at"]
            elif entry["name"] == "arrived":
                entry["at"] = log[index - 1]["at"] + 12.5
            else:
                entry["at"] = (log[index - 1]["at"] if index else LOW) + 3.0
        ride = out["multiverse"]["visitors"]["you"]["ride"]
        if ride:
            ride["started"], ride["arrives"] = log[-1]["at"], log[-1]["at"] + 12.0
        return out

    def test_keys_are_none_for_a_step_that_waits(self):
        self.assertEqual(expect.keys({"wait": "arrival"}), [])
        self.assertEqual(expect.keys({"key": "Tab", "times": 2}), ["Tab", "Tab"])

    def test_watched_keeps_only_the_travel_record(self):
        self.assertIsNone(expect.watched(None))
        self.assertEqual(expect.watched({"multiverse": {}, "lighting": "Dusk"}), {"multiverse": {}})

    def test_shaped_replaces_readings_taken_during_the_run(self):
        self.assertIsNone(expect.shaped(None, LOW, HIGH))
        self.assertEqual(expect.shaped({"multiverse": {}}, LOW, HIGH), {"multiverse": {}})
        shaped = expect.shaped(ABOARD, LOW, HIGH)
        self.assertEqual(shaped["multiverse"]["visitors"]["you"]["ride"], {"to": T, "started": "time", "arrives": "due"})
        self.assertEqual(shaped["multiverse"]["log"], [row("departed", M, "time")])
        self.assertEqual(ABOARD["multiverse"]["log"][0]["at"], LOW + 5.25)
        for good in (STAYED, ARRIVED):
            self.assertEqual([entry["at"] for entry in expect.shaped(good, LOW, HIGH)["multiverse"]["log"]], ["time", "time"])

    def test_shaped_refuses_what_no_honest_run_saves(self):
        def broken(change, base=ABOARD):
            wrong = copy.deepcopy(base)
            change(wrong["multiverse"])
            with self.assertRaises(AssertionError):
                expect.shaped(wrong, LOW, HIGH)
        broken(lambda travel: travel["log"][0].update(at=LOW - 3600))
        broken(lambda travel: travel["log"][0].update(at=HIGH + 60))
        broken(lambda travel: travel["log"][0].update(at="soon"))
        broken(lambda travel: travel["visitors"]["you"]["ride"].update(arrives=LOW + 5.25 + 30))
        broken(lambda travel: travel["visitors"]["you"]["ride"].update(started=LOW + 6, arrives=LOW + 18))
        broken(lambda travel: travel["visitors"]["you"].update(ride={}))
        broken(lambda travel: travel["log"].clear())
        broken(lambda travel: travel["log"].append(row("departed", M, LOW + 6)))
        # An arrival before the ride was due, one far too late, and a cancellation after it was due.
        broken(lambda travel: travel["log"][1].update(at=LOW + 5.25 + 6), ARRIVED)
        broken(lambda travel: travel["log"][1].update(at=LOW + 5.25 + 40), ARRIVED)
        broken(lambda travel: travel["log"][1].update(at=LOW + 5.25 + 12.5), STAYED)
        # A log that goes back in time, and an ending with no departure.
        broken(lambda travel: travel["log"][1].update(at=LOW + 4), STAYED)
        broken(lambda travel: travel["log"].pop(0), STAYED)

    def test_follows_allows_exactly_one_move_of_one_rider(self):
        self.assertTrue(expect.follows(None, ABOARD))
        self.assertTrue(expect.follows(ABOARD, STAYED))
        self.assertTrue(expect.follows(ABOARD, ARRIVED))
        self.assertFalse(expect.follows(None, STAYED))
        self.assertFalse(expect.follows(ABOARD, ABOARD))
        self.assertFalse(expect.follows(STAYED, ABOARD))

        def after(change, base=STAYED):
            wrong = copy.deepcopy(base)
            change(wrong["multiverse"])
            return wrong
        # A cancellation that moves the rider, keeps the ride, or rewrites the departure.
        self.assertFalse(expect.follows(ABOARD, after(lambda travel: travel["visitors"]["you"].update(world=T))))
        self.assertFalse(expect.follows(ABOARD, after(lambda travel: travel["visitors"].update(you=ABOARD["multiverse"]["visitors"]["you"]))))
        self.assertFalse(expect.follows(ABOARD, after(lambda travel: travel["log"][0].update(at=LOW + 5.5))))
        # An arrival somewhere the ride was not going, a moved bystander, a lost one, and a changed journal.
        self.assertFalse(expect.follows(ABOARD, after(lambda travel: travel["visitors"]["you"].update(world="somnia"), ARRIVED)))
        self.assertFalse(expect.follows(ABOARD, after(lambda travel: travel["visitors"]["kit"].update(world=T))))
        self.assertFalse(expect.follows(ABOARD, after(lambda travel: travel["visitors"].pop("moss"))))
        self.assertFalse(expect.follows(ABOARD, after(lambda travel: travel["sites"].update({"observatory": "x"}))))
        # A boarding from somewhere else, and one whose ride did not start at its log row.
        self.assertFalse(expect.follows(None, after(lambda travel: travel["visitors"]["you"].update(world=T), ABOARD)))
        self.assertFalse(expect.follows(None, after(lambda travel: travel["visitors"]["you"]["ride"].update(started=LOW + 9), ABOARD)))
        # Two rows at once.
        self.assertFalse(expect.follows(None, STAYED))

    def test_only_names_the_one_part_that_changed(self):
        was = {"multiverse": {}, "lighting": "Local"}
        self.assertTrue(expect.only(was, {"multiverse": {"schema": 1}, "lighting": "Local"}, "multiverse"))
        self.assertFalse(expect.only(was, {"multiverse": {"schema": 1}, "lighting": "Dusk"}, "multiverse"))
        self.assertFalse(expect.only(was, dict(was), "multiverse"))


if __name__ == "__main__":
    unittest.main()
