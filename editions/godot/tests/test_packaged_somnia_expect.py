"""packaged_somnia_expect.py and its fixture, checked without the app."""
import copy
import time
import unittest

import packaged_somnia_expect as expect
import packaged_work_expect as work


def stamp(at=None):
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() if at is None else at))


def finished():
    """A profile as the first sixteen steps leave it: June's sample queued and run just now."""
    profile = copy.deepcopy(work.EMPTY)
    profile["workbench"] = {"next": 2, "paused": False, "events": [{"action": "queued", "id": 1, "time": stamp()}],
                            "tasks": [{"id": 1, "title": "dusk", "crew": "June", "recipe": "fixture", "note": "", "after": 0,
                                       "memory_ref": {}, "state": "queued", "result": {}}]}
    profile["workbench"]["events"].append({"action": "completed", "id": 1, "time": stamp()})
    profile["workbench"]["tasks"][0].update(state="done", result={"kind": "sample", "at": stamp()})
    return profile


class Rooms(unittest.TestCase):
    def test_a_seed_gives_six_rooms_on_a_three_by_two_floor(self):
        for seed in ("somnia", "mint", "pale"):
            rooms = expect.outpost(seed)
            self.assertEqual(len({room["id"] for room in rooms}), 6)
            self.assertEqual([room["choice"].rsplit(" · ", 1)[1] for room in rooms],
                             ["Bay 1-1", "Bay 2-1", "Bay 3-1", "Bay 1-2", "Bay 2-2", "Bay 3-2"])
            self.assertLessEqual({"housing", "commons"}, {room["type"] for room in rooms})

    def test_the_default_outpost_has_the_rooms_the_work_rehearsal_expects(self):
        self.assertEqual(sorted(room["type"] for room in expect.outpost("somnia")), sorted(work.outpost_rooms()))

    def test_two_seeds_share_no_room(self):
        self.assertFalse({room["id"] for room in expect.outpost("mint")} & {room["id"] for room in expect.outpost("pale")})


class Fixture(unittest.TestCase):
    def steps(self):
        return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]

    def test_it_starts_with_the_work_rehearsals_finished_task(self):
        self.assertEqual(expect.FIXTURE["first"][:16], work.FIXTURE["first"][:16])
        self.assertEqual([step.get("saves") for step in expect.FIXTURE["first"][:16] if "saves" in step], ["queue", "run"])

    def test_every_key_is_one_the_rehearsal_can_send(self):
        for step in self.steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "type"), step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])
            if step["key"] == "type":
                self.assertTrue(step["text"].isascii() and step["text"].islower() and step["text"].isalpha(), step["name"])
                self.assertEqual(len(step["text"]), step["times"], step["name"])

    def test_the_rooms_it_chooses_are_the_rooms_of_its_seed(self):
        seed, chosen = "somnia", {}
        for step in expect.FIXTURE["first"]:
            kind, _, rest = step.get("saves", "").partition(" ")
            if kind == "seed":
                seed = rest
            if step["focus"].startswith("rooms: ") and step["focus"] != "rooms: No room":
                shown = step["focus"].removeprefix("rooms: ")
            if kind == "assign":
                crew, number = rest.split()
                chosen[crew] = (shown, expect.outpost(seed)[int(number) - 1]["choice"])
        self.assertEqual(sorted(chosen), ["june", "kit"])
        for shown, worked_out in chosen.values():
            self.assertEqual(shown, worked_out)

    def test_opening_a_list_and_moving_in_it_save_nothing(self):
        for step in self.steps():
            if step["key"] == "Down" or "rooms" in step["name"]:
                self.assertNotIn("saves", step, step["name"])


class After(unittest.TestCase):
    def test_a_seed_clears_the_plans_and_leaves_the_tasks(self):
        before = finished()
        before["somnia"] = {"version": 1, "seed": "mint", "assignments": {"june": expect.outpost("mint")[0]["id"]}}
        want = expect.after("seed pale", before, None, time.time())
        self.assertEqual(want["somnia"], {"version": 1, "seed": "pale", "assignments": {}})
        self.assertEqual(want["workbench"], before["workbench"])
        with self.assertRaises(AssertionError):
            expect.after("seed mint", before, None, time.time())

    def test_a_plan_names_a_room_of_the_saved_seed(self):
        before = finished()
        before["somnia"] = {"version": 1, "seed": "mint", "assignments": {}}
        want = expect.after("assign kit 2", before, None, time.time())
        self.assertEqual(want["somnia"]["assignments"], {"kit": expect.outpost("mint")[1]["id"]})
        self.assertNotIn(want["somnia"]["assignments"]["kit"], [room["id"] for room in expect.outpost("somnia")])

    def test_a_follow_up_is_kits_and_holds_nothing_of_junes(self):
        since = time.time() - 5
        before = finished()
        found = copy.deepcopy(before)
        found["workbench"]["events"].append({"action": "queued", "id": 2, "time": stamp()})
        want = expect.after("follow up", before, found, since)
        second = want["workbench"]["tasks"][1]
        self.assertEqual((second["crew"], second["after"], second["state"], second["result"], second["note"]), ("Kit", 1, "queued", {}, ""))
        self.assertEqual(want["workbench"]["next"], 3)
        self.assertEqual(want["workbench"]["tasks"][0], before["workbench"]["tasks"][0])

    def test_a_time_from_before_the_step_is_refused(self):
        before = finished()
        found = copy.deepcopy(before)
        found["workbench"]["events"].append({"action": "queued", "id": 2, "time": stamp(time.time() - 3600)})
        with self.assertRaises(AssertionError):
            expect.after("follow up", before, found, time.time() - 5)

    def test_the_follow_up_runs_only_after_it_was_queued(self):
        with self.assertRaises((AssertionError, ValueError)):
            expect.after("run follow up", finished(), finished(), time.time() - 5)

    def test_an_unknown_saving_is_refused(self):
        with self.assertRaises(AssertionError):
            expect.after("observe east-garden", finished(), finished(), time.time())


if __name__ == "__main__":
    unittest.main()
