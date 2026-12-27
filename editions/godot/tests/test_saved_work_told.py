"""Accessibility assertions for saved-work pages and train announcements, checked without the app."""
import copy
import hashlib
from itertools import permutations
import json
import unittest

import saved_work_told as told
from screen_reader_bus import TEXT_FIELD
from screen_reader_x11_smoke import TRAINS, train_announcements_match

TOUR = {stop["screen"]: stop for stop in told.FIXTURE["tour"]}
PROFILE = told.FIXTURE["profile"]
BUTTON, LABEL, SWITCH = 43, 29, 7


def row(name, role=LABEL, **more):
    return {"role": role, "name": name, "more": "", "text": "", "can_focus": role != LABEL, "focused": False, "on": False, "lines": False, **more}


def good(stop):
    """What an app tells that tells everything the stop asks for."""
    rows = [row(stop["title"])] + [row(text) for text in stop.get("told", [])] + [row(f"1. {text}, and more") for text in stop.get("within", [])]
    rows += [row(text, more=told.QUOTED) for text in stop.get("quoted", [])]
    rows += [row(name, TEXT_FIELD, text=text) for name, text in stop.get("boxes", {}).items()]
    rows += [row(name, TEXT_FIELD, text=" ".join(texts)) for name, texts in stop.get("inside", {}).items()]
    return rows + [row(name, SWITCH, on=on) for name, on in stop.get("switches", {}).items()] + [row("Back to World Directory", BUTTON)]


class Fixture(unittest.TestCase):
    def test_every_stop_is_whole_and_asks_for_something(self):
        self.assertEqual(len(TOUR), len(told.FIXTURE["tour"]))
        for stop in TOUR.values():
            self.assertTrue(stop["press"] and stop["title"], stop)
            self.assertLessEqual(set(stop), {"screen", "press", "title", "told", "within", "quoted", "boxes", "inside", "switches"})
            self.assertTrue(set(stop) - {"screen", "press", "title"}, stop)

    def test_the_tour_asks_for_every_kind_of_saved_work(self):
        asked = json.dumps(told.FIXTURE["tour"], ensure_ascii=False)
        work = PROFILE["workbench"]["tasks"]
        saved = [*PROFILE["notes"], PROFILE["notes"]["lamp"], json.dumps(PROFILE["notes"]["ledger"])[1:-1], *(task["title"] for task in work),
                 json.dumps(work[0]["result"]["answer"])[1:-1], PROFILE["crew_chat"]["June"][0]["prompt"], PROFILE["crew_chat"]["June"][0]["answer"],
                 PROFILE["custom_crew"]["members"][0]["name"], PROFILE["multiverse"]["sites"]["east-garden"], PROFILE["afterhours"]["briefs"]["engineering"],
                 *(entry["claim"] for entry in PROFILE["abyssal"]["rows"]), PROFILE["poolnet_desk"]["draft"], PROFILE["rail_desks"]["you"]["notes"],
                 *(entry["body"] for entry in PROFILE["crossroads"]["universes"][0]["entries"][0]["canon"])]
        for text in saved:
            self.assertIn(text, asked)

    def test_the_memory_is_of_the_note_as_it_stands(self):
        (who, (entry,)), = PROFILE["crew_memory"].items()
        proof = json.dumps([who, entry["title"], entry["kind"], PROFILE["notes"][entry["title"]]], separators=(",", ":"))
        self.assertEqual(entry["proof"], hashlib.sha256(proof.encode()).hexdigest())


class Faults(unittest.TestCase):
    def one(self, screen, change, says):
        stop, rows = TOUR[screen], good(TOUR[screen])
        self.assertEqual(told.faults(stop, rows), [])
        found = told.faults(stop, change(copy.deepcopy(rows)))
        self.assertTrue(any(says in what for what in found), found)

    def test_an_app_that_tells_everything_has_no_fault(self):
        for stop in TOUR.values():
            self.assertEqual(told.faults(stop, good(stop)), [], stop["screen"])

    def test_each_thing_asked_for_is_missed_when_it_is_gone(self):
        for stop in TOUR.values():
            rows = good(stop)
            for index in range(len(rows) - 1):
                self.assertTrue(told.faults(stop, rows[:index] + rows[index + 1:]), (stop["screen"], rows[index]))

    def test_line_breaks_do_not_matter_outside_a_box(self):
        stop = TOUR["a finished task"]
        rows = good(stop)
        self.assertEqual(told.faults(stop, [{**one, "name": one["name"].replace(" ", "\n ")} for one in rows]), [])

    def test_line_breaks_matter_in_a_box(self):
        self.one("a saved note of five lines", lambda rows: [{**one, "text": one["text"].replace("\n", " ")} for one in rows], "the box 'Write a local note'")

    def test_an_answer_told_as_the_applications_own_word_is_a_fault(self):
        self.one("a saved chat", lambda rows: [{**one, "more": ""} for one in rows], "not told as a quote: hello")

    def test_a_box_told_under_another_name_is_a_fault(self):
        self.one("a department", lambda rows: [{**one, "name": ""} if one["role"] == TEXT_FIELD else one for one in rows], "the boxes told: ['']")

    def test_a_label_does_not_stand_in_for_a_box(self):
        self.one("a quiet draft", lambda rows: [{**one, "role": LABEL} for one in rows], "the box 'Local writing draft'")

    def test_a_switch_told_the_other_way_is_a_fault(self):
        self.one("saved permissions", lambda rows: [{**one, "on": not one["on"]} for one in rows], "is not told as on")

    def test_two_switches_of_one_name_are_a_fault(self):
        name = next(iter(TOUR["saved permissions"]["switches"]))
        self.one("saved permissions", lambda rows: rows + [row(name, SWITCH, on=True)], "2 things here take the keyboard under one name")

    def test_a_button_without_a_name_is_a_fault_and_a_scroll_bar_is_not(self):
        self.one("citations", lambda rows: rows + [row("…", BUTTON)], "without a name")
        self.assertEqual(told.faults(TOUR["citations"], good(TOUR["citations"]) + [row("", told.SCROLL_BAR)] * 2), [])


class TrainAnnouncements(unittest.TestCase):
    def test_both_actual_arrival_orders_keep_exact_messages(self):
        # The actual failed Intel-independent X11 export sequence and its
        # reverse both contain the two exact intended messages.
        expected = TRAINS["after two trains at once"]
        self.assertEqual(expected, ["Nexus station", "Arrived at The Nexus. June arrived at ETERNAL TRANSIT."])
        actual = ["Arrived at The Nexus. June arrived at ETERNAL TRANSIT.", "Nexus station"]
        self.assertTrue(train_announcements_match(actual, expected))
        self.assertTrue(train_announcements_match(list(reversed(actual)), expected))
        for screen, messages in TRAINS.items():
            for spoken in permutations(messages):
                self.assertTrue(train_announcements_match(spoken, messages), screen)

    def test_missing_duplicate_extra_wrong_or_intermediate_stops_refuse(self):
        for screen, messages in TRAINS.items():
            for invalid in (
                [],
                messages[:-1],
                messages + [messages[0]],
                messages + ["Arrived at Intermediate Station"],
                [messages[0] + " ", *messages[1:]],
                [messages[0].lower(), *messages[1:]],
                ["Wrong arrival", *messages[1:]],
            ):
                self.assertFalse(train_announcements_match(invalid, messages), (screen, invalid))
        self.assertFalse(train_announcements_match(["Nexus station"] * 2, TRAINS["after two trains at once"]))
        self.assertFalse(train_announcements_match(["01  The Nexus", TRAINS["after two trains at once"][1]], TRAINS["after two trains at once"]))


if __name__ == "__main__":
    unittest.main()
