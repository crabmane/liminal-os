"""packaged_afterhours_expect.py and its fixture, checked without the app."""
import copy
import time
import unittest

import packaged_afterhours_expect as expect
import packaged_work_expect as work


def stamp(at=None):
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() if at is None else at))


def handed():
    """A profile as the first twenty-nine steps leave it: June's sample run, linked in
    Research and waiting in Engineering."""
    profile = copy.deepcopy(work.EMPTY)
    result = {"kind": "sample", "at": stamp()}
    profile["workbench"] = {"next": 2, "paused": False,
                            "events": [{"action": "queued", "id": 1, "time": stamp()}, {"action": "completed", "id": 1, "time": stamp()}],
                            "tasks": [{"id": 1, "title": "dusk", "crew": "June", "recipe": "fixture", "note": "", "after": 0,
                                       "memory_ref": {}, "state": "done", "result": result}]}
    profile["afterhours"] = {"assignments": {}, "briefs": {}, "links": [1], "handoffs": {"1": {
        "title": "dusk", "source": "research", "destination": "engineering", "state": "pending", "received_utc": "",
        "revision": expect.digest([1, "dusk", "fixture", "June", result])}}}
    return profile


def go(profile, *effects):
    """The profile after each of `effects` in turn, with the times an app would have written now."""
    since = time.time() - 5
    for effect in effects:
        found = copy.deepcopy(profile)
        found["workbench"]["events"].append({"time": stamp()})
        if effect == "receive":
            found["afterhours"]["handoffs"]["1"]["received_utc"] = stamp()
        if effect == "run follow up":
            found["workbench"]["tasks"][1]["result"] = {"at": stamp()}
        profile = expect.after(effect, profile, found, since)
    return profile


class Fixture(unittest.TestCase):
    def steps(self):
        return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]

    def test_it_starts_with_the_work_rehearsals_handoff(self):
        self.assertEqual(expect.FIXTURE["first"][:29], work.FIXTURE["first"][:29])
        self.assertEqual([step["saves"] for step in expect.FIXTURE["first"][:29] if "saves" in step], ["queue", "run", "link", "hand over"])

    def test_its_savings_are_the_journey_in_order(self):
        self.assertEqual([step["saves"] for step in self.steps() if "saves" in step], [
            "queue", "run", "link", "hand over", "move June creative", "withdraw", "hand over from creative", "receive",
            "follow up", "run follow up"])
        self.assertEqual([step["saves"] for step in expect.FIXTURE["restart"] if "saves" in step][0], "withdraw")

    def test_every_key_is_one_the_rehearsal_can_send(self):
        for step in self.steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "type"), step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])
            if step["key"] == "type":
                self.assertTrue(step["text"].isascii() and step["text"].islower() and step["text"].isalpha(), step["name"])
                self.assertEqual(len(step["text"]), step["times"], step["name"])

    def test_opening_a_list_and_moving_in_it_save_nothing(self):
        for step in self.steps():
            if step["key"] == "Down" or step["focus"].startswith("Department for "):
                self.assertNotIn("saves", step, step["name"])

    def test_the_blocked_place_is_visited_in_both_runs_and_saves_nothing(self):
        for part in ("first", "restart"):
            there = [step for step in expect.FIXTURE[part] if step["name"] == "back to where a receipt would be"]
            self.assertEqual(len(there), 1, part)
            self.assertEqual((there[0]["focus"], there[0]["title"]), ("Save department brief", "AFTERHOURS · Engineering"))
            self.assertNotIn("saves", there[0])
        pressed, = [step for step in self.steps() if step["name"] == "press what is there"]
        self.assertEqual(pressed["status"], "Department brief saved locally.")
        self.assertNotIn("saves", pressed)

    def test_no_step_enters_the_briefs_text_box(self):
        for step in self.steps():
            self.assertNotEqual(step["focus"], "TextEdit", step["name"])


class After(unittest.TestCase):
    def test_a_move_changes_the_crew_members_place_and_nothing_else(self):
        before = handed()
        want = go(before, "move June creative")
        self.assertEqual(want["afterhours"]["assignments"], {"June": "creative"})
        changed = work.differences(before, want)
        self.assertEqual(list(changed), ["afterhours"])
        self.assertEqual(want["afterhours"]["handoffs"], before["afterhours"]["handoffs"])
        self.assertEqual(want["afterhours"]["links"], [1])

    def test_a_move_to_the_same_place_or_an_unknown_one_is_refused(self):
        for effect in ("move June research", "move June attic", "move Juno creative"):
            with self.assertRaises((AssertionError, KeyError)):
                expect.after(effect, handed(), handed(), time.time())

    def test_a_moved_source_blocks_the_receipt(self):
        self.assertTrue(expect.counts(handed()))
        moved = go(handed(), "move June creative")
        self.assertFalse(expect.counts(moved))
        with self.assertRaises(AssertionError):
            go(moved, "receive")

    def test_a_receipt_is_given_once(self):
        received = go(handed(), "receive")
        self.assertEqual(received["afterhours"]["handoffs"]["1"]["state"], "received")
        with self.assertRaises(AssertionError):
            go(received, "receive")

    def test_a_withdrawal_removes_the_handoff_and_keeps_the_link(self):
        moved = go(handed(), "move June creative")
        want = go(moved, "withdraw")
        self.assertEqual(want["afterhours"]["handoffs"], {})
        self.assertEqual((want["afterhours"]["links"], want["afterhours"]["assignments"]), ([1], {"June": "creative"}))
        self.assertEqual(want["workbench"], moved["workbench"])

    def test_a_received_handoff_cannot_be_withdrawn(self):
        with self.assertRaises(AssertionError):
            go(go(handed(), "receive"), "withdraw")

    def test_the_second_handoff_is_sent_from_where_the_crew_member_is(self):
        withdrawn = go(handed(), "move June creative", "withdraw")
        want = go(withdrawn, "hand over from creative")
        row = want["afterhours"]["handoffs"]["1"]
        self.assertEqual((row["source"], row["destination"], row["state"], row["received_utc"]), ("creative", "engineering", "pending", ""))
        self.assertEqual(row["revision"], handed()["afterhours"]["handoffs"]["1"]["revision"])
        self.assertTrue(expect.counts(want))
        for effect in ("hand over from research", "hand over from engineering", "hand over from attic"):
            with self.assertRaises(AssertionError):
                go(withdrawn, effect)

    def test_a_task_is_not_handed_over_twice(self):
        with self.assertRaises(AssertionError):
            go(handed(), "hand over from research")

    def test_a_follow_up_needs_a_receipt_and_is_kits(self):
        with self.assertRaises(AssertionError):
            go(handed(), "follow up")
        before = go(handed(), "move June creative", "withdraw", "hand over from creative", "receive")
        want = go(before, "follow up")
        second = want["workbench"]["tasks"][1]
        self.assertEqual((second["title"], second["crew"], second["after"], second["state"], second["result"], second["note"]),
                         ("Arcade follow-up for #1", "Kit", 1, "queued", {}, ""))
        self.assertEqual((want["workbench"]["next"], want["afterhours"]["links"], want["afterhours"]["handoffs"]["1"]["followup"]), (3, [1, 2], 2))
        self.assertEqual(want["workbench"]["tasks"][0], before["workbench"]["tasks"][0])
        with self.assertRaises(AssertionError):
            go(want, "follow up")

    def test_a_follow_up_is_refused_once_its_source_moved_again(self):
        received = go(handed(), "receive")
        with self.assertRaises(AssertionError):
            go(go(received, "move June operations"), "follow up")

    def test_the_whole_journey_ends_with_both_tasks_done(self):
        end = go(handed(), "move June creative", "withdraw", "hand over from creative", "receive", "follow up", "run follow up")
        self.assertEqual([task["state"] for task in end["workbench"]["tasks"]], ["done", "done"])
        self.assertEqual([event["action"] for event in end["workbench"]["events"]], ["queued", "completed", "queued", "completed"])
        self.assertEqual(end["afterhours"]["handoffs"]["1"]["state"], "received")

    def test_a_time_from_before_the_step_is_refused(self):
        before = go(handed(), "receive")
        found = copy.deepcopy(before)
        found["workbench"]["events"].append({"action": "queued", "id": 2, "time": stamp(time.time() - 3600)})
        with self.assertRaises(AssertionError):
            expect.after("follow up", before, found, time.time() - 5)

    def test_an_unknown_saving_is_refused(self):
        with self.assertRaises(AssertionError):
            expect.after("brief engineering", handed(), handed(), time.time())


if __name__ == "__main__":
    unittest.main()
