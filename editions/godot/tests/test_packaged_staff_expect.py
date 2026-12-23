"""packaged_staff_expect.py and its fixture, checked without the app."""
import copy
import time
import unittest
from unittest import mock

import packaged_staff_expect as expect
import packaged_work_expect as work

WHO = "crew-" + "0123456789abcdef" * 2
MARKS = {"fire": "crew-" + "1" * 32, "rehire": "crew-" + "2" * 32}
ORDER = ["hire", "allow", "queue", "run", "queue again", "board", "stay", "fire", "rehire", "queue round", "allow again", "queue last",
         "board again", "arrive"]
TIMED = ("allow", "queue", "run", "queue again", "board", "stay", "fire", "queue round", "allow again", "queue last", "board again", "arrive")
# When each saving happens in a made-up run, in seconds before now: the second boarding a ride's length
# before its arrival, and everything else well before that.
WHEN = {"board again": 12.5, "arrive": 0.2}
EARLIER = 25.0


def stamp(at=None):
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() if at is None else at))


def app(effect, profile, who=WHO, at=None, mark=None, due=expect.RIDE_SECONDS):
    """What an app would have on disk after `effect`: the profile before it, with the new
    identity, revision or times written where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if profile is None else profile)
    now = time.time() if at is None else at
    if effect == "hire":
        found["custom_crew"] = {"version": 1, "members": [{"id": who, "name": "anything"}]}
    elif effect in ("allow", "allow again"):
        found["agent_policy"].setdefault("audit", []).append({"utc": stamp(at)})
    elif effect in ("board", "board again"):
        found["multiverse"] = {"visitors": {who: {"ride": {"started": now, "arrives": now + due}}}}
    elif effect in ("stay", "arrive"):
        found["multiverse"]["log"].append({"at": now})
    else:
        if effect in MARKS:
            found["custom_crew"]["members"][0]["revision"] = MARKS[effect] if mark is None else mark
        if effect == "fire":
            found["agent_policy"].setdefault("audit", []).append({"utc": stamp(at)})
        if effect != "rehire":
            board = found["workbench"]
            board.setdefault("events", []).append({"time": stamp(at)})
            if effect == "run":
                board["tasks"][0]["result"] = {"at": stamp(at)}
    return found


def go(*effects, profile=None):
    """The profile after each of `effects` in turn."""
    now = time.time()
    for effect in effects:
        profile = expect.after(effect, profile, app(effect, profile, at=now - WHEN.get(effect, EARLIER)), now - 30)
    return profile


def upto(effect):
    return go(*ORDER[:ORDER.index(effect)])


class Fixture(unittest.TestCase):
    def steps(self):
        return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]

    def test_its_savings_are_the_journey_in_order(self):
        self.assertEqual([step["saves"] for step in self.steps() if "saves" in step], ORDER)
        self.assertEqual([step["saves"] for step in expect.FIXTURE["restart"] if "saves" in step][0], "rehire")

    def keyed(self):
        return [step for step in self.steps() if "wait" not in step]

    def test_every_key_is_one_the_rehearsals_can_send(self):
        for step in self.keyed():
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "type"), step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])
            if step["key"] == "type":
                self.assertTrue(step["text"].isascii() and step["text"].islower() and step["text"].isalpha(), step["name"])
                self.assertEqual(len(step["text"]), step["times"], step["name"])

    def test_the_typed_words_are_the_rules_words(self):
        typed = [step["text"] for step in self.keyed() if step["key"] == "type"]
        self.assertEqual(typed, [expect.NAME, *expect.TITLES])

    def test_no_step_names_the_sub_agents_identity(self):
        for step in self.steps():
            self.assertNotRegex(step["focus"], r"[0-9a-f]{8}", step["name"])

    def test_opening_a_list_and_moving_in_it_save_nothing(self):
        for step in self.keyed():
            if step["key"] in ("Down", "type") or step["focus"].startswith(("lead: ", "crew: ")):
                self.assertNotIn("saves", step, step["name"])

    def test_kit_is_chosen_as_the_lead_before_the_hiring(self):
        names = [step["name"] for step in expect.FIXTURE["first"]]
        chosen, = [step for step in expect.FIXTURE["first"] if step["name"] == "choose Kit"]
        self.assertEqual(chosen["focus"], "lead: Reports to " + expect.LEAD)
        self.assertLess(names.index("choose Kit"), names.index("hire the sub-agent"))

    def test_the_same_three_presses_reach_the_sub_agent_then_june_then_the_sub_agent(self):
        moves = [step for step in self.steps() if step["name"] == "three down the crew list"]
        self.assertEqual([(step["key"], step["times"], step["focus"]) for step in moves], [("Down", 3, "crew: June")] * 4)
        landed = [step["focus"] for step in self.steps() if step["name"] == "choose who is there"]
        there = "crew: wren · its own number"
        self.assertEqual(landed, [there, there, "crew: " + expect.FIRST, there])
        saved = [step["saves"] for step in self.steps() if step["name"] == "queue the task"]
        self.assertEqual(saved, list(expect.QUEUES))

    def test_the_firing_and_the_rehire_take_the_same_keys(self):
        def keys(part, last):
            rows = expect.FIXTURE[part]
            end = [step.get("saves") for step in rows].index(last)
            return [(step["key"], step["times"]) for step in rows[end - 8:end + 1]]
        self.assertEqual(keys("first", "fire"), keys("restart", "rehire"))
        buttons = [step["focus"] for step in self.steps() if step["name"] in ("back to the staff file's button", "back to the confirmation")]
        self.assertEqual(buttons, ["Fire sub-agent", "Confirm firing", "Rehire sub-agent", "Confirm rehire"])

    def test_the_ride_is_cancelled_three_presses_after_boarding(self):
        rows = expect.FIXTURE["first"]
        saves = [step.get("saves") for step in rows]
        between = rows[saves.index("board") + 1:saves.index("stay") + 1]
        self.assertEqual([(step["key"], step["times"]) for step in between], [("Tab", 1), ("Return", 1), ("Return", 1)])
        self.assertEqual(between[1]["focus"], "Confirm journey cancellation")

    def test_the_sub_agent_is_the_rider_from_each_choosing_to_the_end_of_its_run(self):
        for part in ("first", "restart"):
            rows = expect.FIXTURE[part]
            chosen = [step["name"] for step in rows].index("choose the sub-agent")
            self.assertEqual(rows[chosen]["focus"], "picker: wren")
            self.assertTrue(all(step["focus"] != "picker" for step in rows[chosen:]), part)
            # Before that, and so after the restart, the list of riders shows You.
            self.assertTrue(all(not step["focus"].startswith("picker:") for step in rows[:chosen]), part)

    def test_the_two_boardings_take_the_same_keys(self):
        def keys(part, last):
            rows = expect.FIXTURE[part]
            end = [step.get("saves") for step in rows].index(last)
            return [(step["key"], step["times"], step["focus"]) for step in rows[end - 5:end + 1]]
        self.assertEqual(keys("first", "board"), keys("restart", "board again"))
        self.assertEqual(keys("first", "board")[0], ("F6", 1, "picker"))

    def test_the_arrival_is_waited_for_with_no_key_and_ends_the_journey(self):
        waits = [step for step in self.steps() if "wait" in step]
        self.assertEqual(waits, [expect.FIXTURE["restart"][-1]])
        last, = waits
        self.assertEqual((last["wait"], last["saves"]), ("arrival", "arrive"))
        self.assertTrue("key" not in last and "times" not in last and "text" not in last, last)
        self.assertEqual(expect.FIXTURE["restart"][-2]["saves"], "board again")
        # The riders' list still shows the sub-agent, and the status line names who arrived and where.
        self.assertEqual(last["focus"], expect.FIXTURE["restart"][-2]["focus"])
        self.assertEqual(expect.FIXTURE["restart"][-2]["status"], "Journey saved.")
        self.assertEqual(last["status"], "%s arrived at ETERNAL TRANSIT." % expect.NAME)

    def test_no_step_enters_a_text_box_of_many_lines(self):
        for step in self.steps():
            self.assertNotEqual(step["focus"], "TextEdit", step["name"])


class After(unittest.TestCase):
    def test_a_hired_sub_agent_is_a_staff_file_and_nothing_else(self):
        hired = go("hire")
        self.assertEqual(hired["custom_crew"], {"version": 1, "members": [
            {"id": WHO, "name": "wren", "lead": "Kit", "active": True, "revision": WHO}]})
        self.assertEqual(list(work.differences(work.EMPTY, hired)), ["custom_crew"])
        self.assertFalse(expect.allowed(hired))

    def test_an_identity_of_another_shape_is_refused(self):
        for who in ("crew-" + "g" * 32, "crew-" + "0" * 31, "June", "crew-" + "A" * 32, 7):
            with self.assertRaises((AssertionError, TypeError), msg=who):
                expect.after("hire", None, app("hire", None, who), time.time() - 5)

    def test_a_sub_agent_is_hired_once_and_first(self):
        with self.assertRaises(AssertionError):
            expect.after("hire", go("hire"), app("hire", None), time.time() - 5)
        twice = app("hire", None)
        twice["custom_crew"]["members"].append({"id": "crew-" + "1" * 32, "name": "wren"})
        with self.assertRaises(ValueError):
            expect.after("hire", None, twice, time.time() - 5)

    def test_allowing_writes_every_switch_and_opens_the_sample_alone(self):
        before = go("hire")
        want = go("allow", profile=before)
        rules = want["agent_policy"]["rules"]
        self.assertEqual(list(rules), [WHO])
        self.assertEqual([key for key, on in rules[WHO].items() if on], ["offline_fixture"])
        self.assertEqual(sorted(rules[WHO]), sorted(expect.CONTROLS))
        entry, = want["agent_policy"]["audit"]
        self.assertEqual((entry["agent"], entry["permission"], entry["enabled"]), (WHO, "offline_fixture", True))
        self.assertEqual(list(work.differences(before, want)), ["agent_policy"])
        self.assertTrue(expect.allowed(want))

    def test_a_switch_is_turned_on_once_and_only_on_staff(self):
        with self.assertRaises(AssertionError):
            go("allow", profile=upto("queue"))
        with self.assertRaises(AssertionError):
            go("allow again", profile=upto("rehire"))
        with self.assertRaises(AssertionError):
            go("allow again", profile=upto("queue"))

    def test_nothing_is_queued_or_run_without_the_permission(self):
        with self.assertRaises(AssertionError):
            go("queue", profile=go("hire"))
        unallowed = upto("run")
        unallowed["agent_policy"]["rules"][WHO]["offline_fixture"] = False
        with self.assertRaises(AssertionError):
            go("run", profile=unallowed)
        with self.assertRaises(AssertionError):
            go("queue last", profile=upto("allow again"))

    def test_the_task_is_the_sub_agents_by_identity(self):
        queued = upto("run")
        task, = queued["workbench"]["tasks"]
        self.assertEqual((task["crew"], task["title"], task["state"], task["recipe"], task["result"]), (WHO, "dusk", "queued", "fixture", {}))
        done = go("run", profile=queued)
        self.assertEqual(done["workbench"]["tasks"][0]["state"], "done")
        self.assertNotIn("wren", repr(done["workbench"]))

    def test_each_queue_is_asked_for_in_its_turn(self):
        with self.assertRaises(AssertionError):
            go("queue", profile=upto("run"))
        with self.assertRaises(AssertionError):
            go("queue again", profile=upto("queue"))
        with self.assertRaises(AssertionError):
            go("queue last", profile=upto("queue again"))

    def test_boarding_writes_the_whole_travel_record(self):
        before = upto("board")
        want = go("board", profile=before)
        travel = want["multiverse"]
        self.assertEqual(sorted(travel), ["log", "schema", "sites", "visitors"])
        self.assertEqual(sorted(travel["visitors"]), sorted([WHO, "you", "june", "kit", "moss"]))
        self.assertTrue(all(travel["visitors"][rider] == {"world": "mall", "ride": {}} for rider in expect.RIDERS))
        ride = travel["visitors"][WHO]["ride"]
        self.assertEqual((travel["visitors"][WHO]["world"], ride["to"]), ("mall", "eternal-transit"))
        self.assertAlmostEqual(ride["arrives"] - ride["started"], 12.0, places=2)
        self.assertEqual(travel["log"], [{"rider": WHO, "name": "departed", "world": "mall", "at": ride["started"]}])
        self.assertEqual(list(work.differences(before, want)), ["multiverse"])

    def test_a_ride_due_at_another_time_or_started_outside_the_run_is_refused(self):
        before = upto("board")
        for found in (app("board", before, due=11.0), app("board", before, due=13.0), app("board", before, at=time.time() - 60),
                      app("board", before, at=time.time() + 60)):
            with self.assertRaises(AssertionError):
                expect.after("board", before, found, time.time() - 5)

    def test_a_ride_is_boarded_once_and_only_on_staff(self):
        with self.assertRaises(AssertionError):
            go("board", profile=upto("stay"))
        off = upto("board")
        off["custom_crew"]["members"][0]["active"] = False
        with self.assertRaises(AssertionError):
            go("board", profile=off)

    def test_a_cancelled_ride_leaves_the_rider_at_the_mall_and_two_lines(self):
        before = upto("stay")
        want = go("stay", profile=before)
        travel = want["multiverse"]
        self.assertEqual(travel["visitors"][WHO], {"world": "mall", "ride": {}})
        self.assertEqual([(line["rider"], line["name"], line["world"]) for line in travel["log"]], [(WHO, "departed", "mall"), (WHO, "cancelled", "mall")])
        self.assertEqual(list(work.differences(before, want)), ["multiverse"])
        with self.assertRaises(AssertionError):
            go("stay", profile=want)

    def test_a_ride_is_not_cancelled_once_the_train_is_due_or_before_it_left(self):
        before = upto("stay")
        left = before["multiverse"]["visitors"][WHO]["ride"]["started"]
        for at in (left + 12.0, left + 30.0, left - 0.5):
            with self.assertRaises(AssertionError, msg=at):
                expect.after("stay", before, app("stay", before, at=at), time.time() - 60)

    def test_the_second_boarding_adds_a_ride_and_one_line_to_the_record_it_found(self):
        before = upto("board again")
        want = go("board again", profile=before)
        travel, was = want["multiverse"], before["multiverse"]
        ride = travel["visitors"][WHO]["ride"]
        self.assertEqual((travel["visitors"][WHO]["world"], ride["to"]), ("mall", "eternal-transit"))
        self.assertAlmostEqual(ride["arrives"] - ride["started"], 12.0, places=2)
        self.assertEqual(travel["log"], was["log"] + [{"rider": WHO, "name": "departed", "world": "mall", "at": ride["started"]}])
        self.assertEqual({rider: place for rider, place in travel["visitors"].items() if rider != WHO},
                         {rider: place for rider, place in was["visitors"].items() if rider != WHO})
        self.assertEqual(list(work.differences(before, want)), ["multiverse"])

    def test_the_second_boarding_is_refused_out_of_its_turn(self):
        now = time.time()
        for early in ("stay", "fire", "rehire", "allow again"):
            # While the first ride is under way, off staff, and on staff again without the permission.
            before = upto(early)
            with self.assertRaises(AssertionError, msg=early):
                expect.after("board again", before, app("board again", before, at=now - 12.5), now - 30)
        with self.assertRaises(AssertionError):
            go("board again", profile=upto("arrive"))
        before = upto("board again")
        for found in (app("board again", before, due=11.0), app("board again", before, at=now - 26.0)):
            # Due at another time; boarded before the first ride's cancellation was saved.
            with self.assertRaises(AssertionError):
                expect.after("board again", before, found, now - 30)

    def test_an_arrival_moves_the_rider_to_the_tickets_stop_and_adds_one_line(self):
        before = upto("arrive")
        want = go("arrive", profile=before)
        travel, was = want["multiverse"], before["multiverse"]
        self.assertEqual(travel["visitors"][WHO], {"world": "eternal-transit", "ride": {}})
        self.assertEqual(travel["log"][:-1], was["log"])
        last = travel["log"][-1]
        self.assertEqual((last["rider"], last["name"], last["world"]), (WHO, "arrived", "eternal-transit"))
        self.assertTrue(all(travel["visitors"][rider] == {"world": "mall", "ride": {}} for rider in expect.RIDERS))
        self.assertEqual(list(work.differences(before, want)), ["multiverse"])
        self.assertEqual(want["workbench"], before["workbench"])
        with self.assertRaises(AssertionError):
            go("arrive", profile=want)

    def test_an_arrival_before_the_train_is_due_or_long_after_is_refused(self):
        before = upto("arrive")
        left = before["multiverse"]["visitors"][WHO]["ride"]["started"]
        now = time.time()
        for rode in (0.0, 6.0, 11.8, 22.5):
            with self.assertRaises(AssertionError, msg=rode):
                expect.after("arrive", before, app("arrive", before, at=left + rode), now - 60)
        for rode in (11.95, 12.0, 12.4):
            expect.after("arrive", before, app("arrive", before, at=left + rode), now - 60)
        # A ride boarded longer ago, so that a late arrival is still in the past: ten seconds late is the most.
        long_ago = copy.deepcopy(before)
        ride = long_ago["multiverse"]["visitors"][WHO]["ride"]
        ride.update(started=now - 40, arrives=now - 28)
        long_ago["multiverse"]["log"][-1]["at"] = now - 40
        for line in long_ago["multiverse"]["log"][:-1]:
            line["at"] = now - 50
        expect.after("arrive", long_ago, app("arrive", long_ago, at=now - 40 + 21.9), now - 60)
        with self.assertRaises(AssertionError):
            expect.after("arrive", long_ago, app("arrive", long_ago, at=now - 40 + 22.5), now - 60)

    def test_only_the_second_ride_arrives(self):
        nowhere = upto("board")
        with self.assertRaises((AssertionError, LookupError)):
            expect.after("arrive", nowhere, nowhere, time.time() - 60)
        # The first ride, a ride's length after it was boarded: it is cancelled in this journey, never ridden out.
        first = upto("stay")
        left = first["multiverse"]["visitors"][WHO]["ride"]["started"]
        with self.assertRaises(AssertionError):
            expect.after("arrive", first, app("arrive", first, at=left + 12.0), time.time() - 60)
        # At the mall after the rehire, before the second boarding.
        waiting = upto("board again")
        with self.assertRaises(AssertionError):
            expect.after("arrive", waiting, app("arrive", waiting), time.time() - 60)

    def test_a_firing_does_three_things_in_one_save_and_no_fourth(self):
        before = upto("fire")
        want = go("fire", profile=before)
        self.assertEqual(list(work.differences(before, want)), ["agent_policy", "custom_crew", "workbench"])
        self.assertEqual(want["custom_crew"]["members"], [{"id": WHO, "name": "wren", "lead": "Kit", "active": False, "revision": MARKS["fire"]}])
        self.assertEqual(want["agent_policy"]["rules"], {})
        *earlier, line = want["agent_policy"]["audit"]
        self.assertEqual(earlier, before["agent_policy"]["audit"])
        self.assertEqual({**line, "utc": ""}, {"agent": WHO, "permission": "offline_fixture", "enabled": False, "utc": ""})
        self.assertEqual([task["state"] for task in want["workbench"]["tasks"]], ["done", "cancelled"])
        self.assertEqual(want["workbench"]["tasks"][0], before["workbench"]["tasks"][0])
        self.assertEqual(want["workbench"]["tasks"][1]["result"], {})
        self.assertEqual((want["workbench"]["events"][-1]["action"], want["workbench"]["events"][-1]["id"]), ("cancelled", 2))
        self.assertEqual(len(want["workbench"]["events"]), len(before["workbench"]["events"]) + 1)
        self.assertFalse(expect.allowed(want))

    def test_a_revision_is_never_one_the_staff_file_has_carried(self):
        before = upto("fire")
        for mark in (WHO, "crew-" + "z" * 32, "", None):
            found = app("fire", before, mark=mark) if mark is not None else app("fire", before, mark=7)
            with self.assertRaises(AssertionError, msg=mark):
                expect.after("fire", before, found, time.time() - 5)
        fired = upto("rehire")
        for mark in (WHO, MARKS["fire"]):
            with self.assertRaises(AssertionError, msg=mark):
                expect.after("rehire", fired, app("rehire", fired, mark=mark), time.time() - 5)

    def test_a_staff_file_is_changed_only_the_way_it_stands(self):
        with self.assertRaises(AssertionError):
            go("rehire", profile=upto("fire"))
        with self.assertRaises(AssertionError):
            go("fire", profile=upto("rehire"))
        riding = upto("stay")
        with self.assertRaises(AssertionError):
            go("fire", profile=riding)
        # A task of theirs is running while another waits: the firing would cancel the one that waits.
        running = upto("fire")
        running["workbench"]["tasks"][0]["state"] = "running"
        with self.assertRaises(AssertionError):
            go("fire", profile=running)

    def test_a_staff_file_that_only_looks_ready_is_still_refused(self):
        # On staff with no permission left: everything a rehire checks afterwards would pass.
        on = upto("fire")
        del on["agent_policy"]["rules"][WHO]
        with self.assertRaises(AssertionError):
            go("rehire", profile=on)
        # On staff with nothing left to take back: the change log would have no line to add.
        closed = upto("fire")
        closed["agent_policy"]["rules"][WHO]["offline_fixture"] = False
        with self.assertRaises(AssertionError):
            go("fire", profile=closed)
        # Off staff with a permission and a queued task put back: everything a firing checks afterwards would pass.
        off = upto("rehire")
        off["agent_policy"]["rules"][WHO] = {key: key == "offline_fixture" for key in expect.CONTROLS}
        off["workbench"]["tasks"][1]["state"] = "queued"
        with self.assertRaises(AssertionError):
            go("fire", profile=off)

    def test_the_journey_fires_a_sub_agent_with_work_queued(self):
        idle = upto("fire")
        idle["workbench"]["tasks"][1]["state"] = "done"
        with self.assertRaises(AssertionError):
            go("fire", profile=idle)

    def test_a_rehire_gives_back_the_place_on_staff_and_nothing_else(self):
        before = upto("rehire")
        want = go("rehire", profile=before)
        self.assertEqual(list(work.differences(before, want)), ["custom_crew"])
        self.assertEqual(want["custom_crew"]["members"], [{"id": WHO, "name": "wren", "lead": "Kit", "active": True, "revision": MARKS["rehire"]}])
        self.assertFalse(expect.allowed(want))
        self.assertEqual(want["workbench"]["tasks"][1]["state"], "cancelled")
        returned = copy.deepcopy(before)
        returned["agent_policy"]["rules"][WHO] = {key: key == "offline_fixture" for key in expect.CONTROLS}
        with self.assertRaises(AssertionError):
            go("rehire", profile=returned)

    def test_after_the_rehire_the_list_comes_round_to_june(self):
        before = upto("queue round")
        want = go("queue round", profile=before)
        task = want["workbench"]["tasks"][2]
        self.assertEqual((task["id"], task["title"], task["crew"], task["state"]), (3, "moon", "June", "queued"))
        self.assertEqual(list(work.differences(before, want)), ["workbench"])
        allowed = copy.deepcopy(before)
        allowed["agent_policy"]["rules"][WHO] = {key: key == "offline_fixture" for key in expect.CONTROLS}
        with self.assertRaises(AssertionError):
            go("queue round", profile=allowed)

    def test_allowed_again_the_same_identity_is_given_work(self):
        again = upto("queue last")
        self.assertEqual([(line["agent"], line["enabled"]) for line in again["agent_policy"]["audit"]], [(WHO, True), (WHO, False), (WHO, True)])
        self.assertTrue(expect.allowed(again))
        end = go("queue last", profile=again)
        task = end["workbench"]["tasks"][3]
        self.assertEqual((task["id"], task["title"], task["crew"], task["state"]), (4, "tide", WHO, "queued"))
        self.assertEqual(end["workbench"]["next"], 5)

    def test_a_time_from_before_the_step_is_refused(self):
        for effect in TIMED:
            before = upto(effect)
            with self.assertRaises(AssertionError, msg=effect):
                expect.after(effect, before, app(effect, before, at=time.time() - 3600), time.time() - 5)

    def test_a_saving_the_rule_does_not_know_is_refused(self):
        with self.assertRaises(AssertionError):
            go("promote", profile=go("hire"))

    def test_the_finished_journey_is_told_in_a_few_words(self):
        end = go(*ORDER)
        self.assertEqual(expect.told(end), {"sub_agent": "wren", "lead": "Kit", "tasks": 4, "finished": 1, "cancelled": 1, "queued": 2,
                                            "rides_cancelled": 1, "rides_finished": 1, "at": "eternal-transit"})

    def test_a_build_from_before_a_firing_was_logged_is_held_to_its_own_silence(self):
        with mock.patch.object(expect, "LOGGED", False):
            before = upto("fire")
            self.assertEqual(go("fire", profile=before)["agent_policy"], {"rules": {}, "audit": before["agent_policy"]["audit"]})
            end = go(*ORDER)
            self.assertEqual([line["enabled"] for line in end["agent_policy"]["audit"]], [True, True])
            self.assertEqual(expect.told(end), expect.told(copy.deepcopy(end)))
        with self.assertRaises(AssertionError):
            expect.told(end)

    def test_another_end_is_not_told_as_good(self):
        def spoil(change):
            end = go(*ORDER)
            change(end)
            return end
        spoiled = [
            lambda end: end["custom_crew"]["members"][0].update(active=False),
            lambda end: end["custom_crew"]["members"][0].update(revision=WHO),
            lambda end: end["custom_crew"]["members"][0].update(lead="June"),
            lambda end: end["agent_policy"]["rules"].clear(),
            lambda end: end["agent_policy"]["audit"].append({"agent": WHO, "permission": "offline_fixture", "enabled": False, "utc": stamp()}),
            lambda end: end["agent_policy"]["audit"].pop(1),
            lambda end: end["workbench"]["tasks"][2].update(crew=WHO),
            lambda end: end["workbench"]["tasks"][1].update(state="queued"),
            lambda end: end["multiverse"]["log"].pop(),
            lambda end: end["multiverse"]["visitors"][WHO].update(world="mall"),
            lambda end: end["multiverse"]["visitors"][WHO].update(ride={"to": "mall"}),
            lambda end: end["multiverse"]["visitors"]["kit"].update(world="eternal-transit"),
            lambda end: end["multiverse"]["log"][-1].update(world="mall"),
            lambda end: end["multiverse"]["log"][-1].update(name="cancelled"),
        ]
        for number, change in enumerate(spoiled):
            with self.assertRaises(AssertionError, msg=number):
                expect.told(spoil(change))


if __name__ == "__main__":
    unittest.main()
