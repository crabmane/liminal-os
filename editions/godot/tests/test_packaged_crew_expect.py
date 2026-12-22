"""packaged_crew_expect.py and its fixture, checked without the app."""
import copy
import time
import unittest

import packaged_crew_expect as expect
import packaged_work_expect as work

WHO = "crew-" + "0123456789abcdef" * 2
ORDER = ["create", "allow", "queue", "run", "place research", "link", "hand over", "rename", "queue again", "receive", "refuse", "cancel"]


def stamp(at=None):
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() if at is None else at))


def app(effect, profile, who=WHO, at=None):
    """What an app would have on disk after `effect`: the profile before it, with the new
    identity or the new times written where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if profile is None else profile)
    if effect == "create":
        found["custom_crew"] = {"version": 1, "members": [{"id": who, "name": "anything"}]}
    elif effect in ("allow", "refuse"):
        found["agent_policy"].setdefault("audit", []).append({"utc": stamp(at)})
    elif effect == "receive":
        found["afterhours"]["handoffs"]["1"]["received_utc"] = stamp(at)
    else:
        board = found["workbench"]
        board.setdefault("events", []).append({"time": stamp(at)})
        if effect == "run":
            board["tasks"][0]["result"] = {"at": stamp(at)}
    return found


def go(*effects, profile=None):
    """The profile after each of `effects` in turn."""
    since = time.time() - 5
    for effect in effects:
        profile = expect.after(effect, profile, app(effect, profile), since)
    return profile


def upto(effect):
    return go(*ORDER[:ORDER.index(effect)])


class Fixture(unittest.TestCase):
    def steps(self):
        return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]

    def test_its_savings_are_the_journey_in_order(self):
        self.assertEqual([step["saves"] for step in self.steps() if "saves" in step], ORDER)
        self.assertEqual([step["saves"] for step in expect.FIXTURE["restart"] if "saves" in step][0], "rename")

    def test_every_key_is_one_the_rehearsals_can_send(self):
        for step in self.steps():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "End", "type"), step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])
            if step["key"] == "type":
                self.assertTrue(step["text"].isascii() and step["text"].islower() and step["text"].isalpha(), step["name"])
                self.assertEqual(len(step["text"]), step["times"], step["name"])

    def test_the_typed_words_are_the_rules_words(self):
        typed = [step["text"] for step in self.steps() if step["key"] == "type"]
        self.assertEqual(typed, [expect.NAME, expect.TITLES[0], expect.ADDED, expect.TITLES[1]])

    def test_no_step_names_the_travelers_identity(self):
        for step in self.steps():
            self.assertNotRegex(step["focus"], r"[0-9a-f]{8}", step["name"])

    def test_opening_a_list_and_moving_in_it_save_nothing(self):
        for step in self.steps():
            if step["key"] in ("Down", "End", "type") or step["focus"].startswith(("Department for ", "crew: ")):
                self.assertNotIn("saves", step, step["name"])

    def test_the_new_name_is_on_every_later_button(self):
        later = [step["focus"] for step in expect.FIXTURE["restart"] if "its own number" in step["focus"]]
        self.assertTrue(later and all(focus.startswith(("rowanoak · ", "crew: rowanoak · ")) for focus in later), later)
        self.assertEqual([step["focus"] for step in expect.FIXTURE["restart"] if step["name"] == "to the rename button"], ["Rename rowan"])

    def test_the_same_keys_reach_the_approval_and_then_the_cancel_button(self):
        first, = [step for step in expect.FIXTURE["first"] if step["name"] == "to the approval"]
        second, = [step for step in expect.FIXTURE["restart"] if step["name"] == "to where the approval would be"]
        self.assertEqual((first["key"], first["times"], first["focus"]), ("Tab", 8, "Approve exact input and run"))
        self.assertEqual((second["key"], second["times"], second["focus"]), ("Tab", 8, "Cancel queued task"))
        pressed, = [step for step in self.steps() if step["name"] == "press what is there"]
        self.assertEqual((pressed["saves"], pressed["status"]), ("cancel", "Queued task cancelled."))

    def test_no_step_enters_a_briefs_text_box(self):
        for step in self.steps():
            self.assertNotEqual(step["focus"], "TextEdit", step["name"])


class After(unittest.TestCase):
    def test_a_new_traveler_is_a_name_and_an_identity_and_nothing_else(self):
        made = go("create")
        self.assertEqual(made["custom_crew"], {"version": 1, "members": [{"id": WHO, "name": "rowan"}]})
        self.assertEqual(list(work.differences(work.EMPTY, made)), ["custom_crew"])
        self.assertFalse(expect.allowed(made))

    def test_an_identity_of_another_shape_is_refused(self):
        for who in ("crew-" + "g" * 32, "crew-" + "0" * 31, "June", "crew-" + "A" * 32, 7):
            with self.assertRaises((AssertionError, TypeError), msg=who):
                expect.after("create", None, app("create", None, who), time.time() - 5)

    def test_a_traveler_is_made_once_and_first(self):
        with self.assertRaises(AssertionError):
            expect.after("create", go("create"), app("create", None), time.time() - 5)
        twice = app("create", None)
        twice["custom_crew"]["members"].append({"id": "crew-" + "1" * 32, "name": "rowan"})
        with self.assertRaises(ValueError):
            expect.after("create", None, twice, time.time() - 5)

    def test_allowing_writes_every_switch_and_opens_the_sample_alone(self):
        before = go("create")
        want = go("allow", profile=before)
        rules = want["agent_policy"]["rules"]
        self.assertEqual(list(rules), [WHO])
        self.assertEqual([key for key, on in rules[WHO].items() if on], ["offline_fixture"])
        self.assertEqual(sorted(rules[WHO]), sorted(expect.CONTROLS))
        entry, = want["agent_policy"]["audit"]
        self.assertEqual((entry["agent"], entry["permission"], entry["enabled"]), (WHO, "offline_fixture", True))
        self.assertEqual(list(work.differences(before, want)), ["agent_policy"])
        self.assertTrue(expect.allowed(want))

    def test_a_switch_is_not_set_to_what_it_already_is(self):
        with self.assertRaises(AssertionError):
            go("allow", profile=go("create", "allow"))
        with self.assertRaises(AssertionError):
            go("refuse", profile=go("create"))

    def test_nothing_is_queued_or_run_without_the_permission(self):
        with self.assertRaises(AssertionError):
            go("queue", profile=go("create"))
        queued = go("create", "allow", "queue")
        refused = go("refuse", profile=queued)
        with self.assertRaises(AssertionError):
            go("run", profile=refused)
        with self.assertRaises(AssertionError):
            go("queue again", profile=refused)

    def test_the_task_is_the_travelers_by_identity(self):
        queued = upto("run")
        task, = queued["workbench"]["tasks"]
        self.assertEqual((task["crew"], task["title"], task["state"], task["recipe"], task["result"]), (WHO, "dusk", "queued", "fixture", {}))
        self.assertEqual(queued["workbench"]["next"], 2)
        done = go("run", profile=queued)
        self.assertEqual(done["workbench"]["tasks"][0]["state"], "done")
        self.assertNotIn(WHO, repr(done["workbench"]["tasks"][0]["result"]))
        self.assertNotIn("rowan", repr(done["workbench"]))

    def test_the_first_queue_is_not_asked_for_twice(self):
        with self.assertRaises(AssertionError):
            go("queue", profile=upto("run"))
        with self.assertRaises(AssertionError):
            go("queue again", profile=upto("queue"))

    def test_a_traveler_starts_in_no_department_and_is_placed_once(self):
        before = upto("place research")
        self.assertEqual(before["afterhours"], {})
        want = go("place research", profile=before)
        self.assertEqual(want["afterhours"], {"assignments": {WHO: "research"}, "briefs": {}, "handoffs": {}, "links": []})
        self.assertEqual(list(work.differences(before, want)), ["afterhours"])
        for effect in ("place research", "place creative"):
            with self.assertRaises(AssertionError):
                go(effect, profile=want)
        with self.assertRaises(AssertionError):
            go("place attic", profile=before)

    def test_a_task_is_linked_only_where_its_traveler_is(self):
        with self.assertRaises((AssertionError, KeyError)):
            go("link", profile=upto("place research"))
        elsewhere = upto("place research")
        elsewhere["afterhours"] = {"assignments": {WHO: "creative"}, "briefs": {}, "handoffs": {}, "links": []}
        with self.assertRaises(AssertionError):
            go("link", profile=elsewhere)
        self.assertEqual(upto("hand over")["afterhours"]["links"], [1])

    def test_only_a_finished_linked_task_is_handed_over_and_once(self):
        with self.assertRaises(AssertionError):
            go("hand over", profile=upto("link"))
        unfinished = upto("hand over")
        unfinished["workbench"]["tasks"][0].update(state="queued", result={})
        with self.assertRaises(AssertionError):
            go("hand over", profile=unfinished)
        want = upto("rename")
        row = want["afterhours"]["handoffs"]["1"]
        self.assertEqual((row["title"], row["source"], row["destination"], row["state"], row["received_utc"]),
                         ("dusk", "research", "engineering", "pending", ""))
        self.assertEqual(row["revision"], expect.digest([1, "dusk", "fixture", WHO, want["workbench"]["tasks"][0]["result"]]))
        with self.assertRaises(AssertionError):
            go("hand over", profile=want)

    def test_a_new_name_changes_one_word_of_the_roster_and_nothing_else(self):
        before = upto("rename")
        want = go("rename", profile=before)
        self.assertEqual(want["custom_crew"], {"version": 1, "members": [{"id": WHO, "name": "rowanoak"}]})
        self.assertEqual(list(work.differences(before, want)), ["custom_crew"])
        with self.assertRaises(AssertionError):
            go("rename", profile=want)

    def test_the_second_task_is_queued_under_the_same_identity(self):
        want = upto("receive")
        first, second = want["workbench"]["tasks"]
        self.assertEqual((second["id"], second["title"], second["crew"], second["state"], second["after"], second["result"]),
                         (2, "dawn", WHO, "queued", 0, {}))
        self.assertEqual((first["crew"], first["state"], want["workbench"]["next"]), (WHO, "done", 3))
        self.assertEqual([event["action"] for event in want["workbench"]["events"]], ["queued", "completed", "queued"])

    def test_the_handoff_signed_before_the_new_name_is_acknowledged_after_it(self):
        before = upto("receive")
        want = go("receive", profile=before)
        self.assertEqual(want["afterhours"]["handoffs"]["1"]["state"], "received")
        self.assertEqual(want["afterhours"]["handoffs"]["1"]["revision"], before["afterhours"]["handoffs"]["1"]["revision"])
        self.assertEqual(list(work.differences(before, want)), ["afterhours"])
        with self.assertRaises(AssertionError):
            go("receive", profile=want)

    def test_a_handoff_signed_over_the_name_is_refused(self):
        before = upto("receive")
        row = before["afterhours"]["handoffs"]["1"]
        row["revision"] = expect.digest([1, "dusk", "fixture", "rowan", before["workbench"]["tasks"][0]["result"]])
        with self.assertRaises(AssertionError):
            go("receive", profile=before)

    def test_taking_the_permission_away_closes_every_switch_and_keeps_the_log(self):
        before = upto("refuse")
        want = go("refuse", profile=before)
        self.assertEqual(set(want["agent_policy"]["rules"][WHO].values()), {False})
        self.assertEqual([entry["enabled"] for entry in want["agent_policy"]["audit"]], [True, False])
        self.assertEqual(list(work.differences(before, want)), ["agent_policy"])
        self.assertFalse(expect.allowed(want))

    def test_the_queued_task_is_cancelled_only_once_the_permission_is_gone(self):
        with self.assertRaises(AssertionError):
            go("cancel", profile=upto("refuse"))
        before = upto("cancel")
        want = go("cancel", profile=before)
        first, second = want["workbench"]["tasks"]
        self.assertEqual((second["state"], second["result"]), ("cancelled", {}))
        self.assertEqual(first, before["workbench"]["tasks"][0])
        self.assertEqual(want["workbench"]["events"][-1]["action"], "cancelled")
        self.assertEqual(want["workbench"]["events"][-1]["id"], 2)
        self.assertEqual(list(work.differences(before, want)), ["workbench"])
        with self.assertRaises(AssertionError):
            go("cancel", profile=want)

    def test_the_whole_journey_ends_as_told(self):
        end = go(*ORDER)
        self.assertEqual(expect.told(end), {"traveler": "rowanoak", "tasks": 2, "finished": 1, "cancelled": 1,
                                            "handoff": "research to engineering"})
        self.assertEqual(expect.traveler(end), WHO)

    def test_an_end_where_the_second_task_ran_is_not_told_as_good(self):
        end = go(*ORDER)
        end["workbench"]["tasks"][1].update(state="done", result={"kind": "sample"})
        with self.assertRaises(AssertionError):
            expect.told(end)

    def test_an_end_with_the_permission_still_on_is_not_told_as_good(self):
        end = go(*ORDER)
        end["agent_policy"]["rules"][WHO]["offline_fixture"] = True
        with self.assertRaises(AssertionError):
            expect.told(end)

    def test_a_time_from_before_the_step_is_refused(self):
        # A place, a link, a handoff and a name are saved with no time of their own.
        for effect in ("allow", "queue", "run", "queue again", "receive", "refuse", "cancel"):
            before = upto(effect)
            with self.assertRaises(AssertionError, msg=effect):
                expect.after(effect, before, app(effect, before, at=time.time() - 3600), time.time() - 5)

    def test_an_unknown_saving_is_refused(self):
        with self.assertRaises(AssertionError):
            expect.after("hire", go("create"), go("create"), time.time())


if __name__ == "__main__":
    unittest.main()
