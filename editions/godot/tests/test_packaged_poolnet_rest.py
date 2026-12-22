from pathlib import Path
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_poolnet_rest as rest


def reading(app, drawing=0.0, rss=300.0, own=150.0):
    return {"app": app, "drawing": drawing, "rss": rss, "own": own}


def readings(mall=(20, 100), sanctuary=(6, 1), counting=(7, 2), writing=(6, 2)):
    """Three readings a state, the middle one as given and the others to either side of it."""
    given = {"mall": mall, "directory": (25, 110), "sanctuary": sanctuary, "counting": counting, "writing": writing}
    return {state: [reading(app + shift, drawing) for shift in (4, 0, -3)] for state, (app, drawing) in given.items()}


class PackagedPoolnetRest(unittest.TestCase):
    def test_the_route_is_the_fixtures_own_first_keys_and_ends_in_the_writing_room(self):
        steps = rest.route()
        self.assertEqual(steps, rest.expect.FIXTURE["first"][:len(steps)])
        self.assertEqual(steps[-1]["name"], "open the writing room")
        self.assertEqual([rest.AFTER[step["name"]] for step in steps if step["name"] in rest.AFTER], list(rest.STATES[1:]))
        # A session is started on the way, and nothing is typed.
        self.assertEqual([step["name"] for step in steps if "saves" in step], ["save the volume", "start a focus session"])
        self.assertTrue(all("type" not in step for step in steps))

    def test_the_table_gives_the_middle_the_lowest_and_the_highest(self):
        found = rest.table({"mall": [reading(30, 90, 310, 150), reading(20, 100, 300, 140), reading(25, 80, 305, 160)]})
        self.assertEqual(found["mall"], {"all": [120.0, 105.0, 120.0], "app": [25.0, 20.0, 30.0], "drawing": [90.0, 80.0, 100.0],
                                         "rss": [305.0, 300.0, 310.0], "own": [150.0, 140.0, 160.0]})

    def test_rooms_at_rest_well_under_the_mall_have_nothing_against_them(self):
        found = rest.table(readings())
        self.assertEqual(tuple(found), rest.STATES)
        self.assertEqual(rest.problems(found), [])

    def test_a_room_at_rest_that_costs_half_the_mall_or_more_is_named(self):
        self.assertEqual(rest.AT_REST, ("sanctuary", "counting", "writing"))
        for state in ("sanctuary", "counting", "writing"):
            wrong = rest.problems(rest.table(readings(**{state: (20, 40)})))
            self.assertEqual(len(wrong), 1, state)
            self.assertIn(f"{state} at rest used 60.0 percent of one core, which is not under half of the mall's 120.0", wrong[0])
        # Just under half passes, and the directory is never judged.
        self.assertEqual(rest.problems(rest.table(readings(sanctuary=(19.9, 40)))), [])

    def test_a_mall_that_used_nothing_is_a_problem_of_its_own(self):
        wrong = rest.problems(rest.table(readings(mall=(0, 0))))
        self.assertEqual(wrong, ["the mall used no processor time, so nothing was compared with it"])

    def test_the_printed_lines_hold_every_state_once(self):
        printed = list(rest.lines(rest.table(readings())))
        self.assertEqual(len(printed), 2 + len(rest.STATES))
        for state, line in zip(rest.STATES, printed[2:]):
            self.assertTrue(line.startswith(state), line)
        self.assertIn("120.0 (117.0 to 124.0)", printed[2])

    def test_anything_but_linux_with_a_display_and_an_app_is_refused(self):
        with mock.patch.object(sys, "argv", ["packaged_poolnet_rest.py"]), self.assertRaises(SystemExit) as refused:
            rest.main()
        self.assertIn("Run on Linux inside a disposable X11 server", str(refused.exception))


if __name__ == "__main__":
    unittest.main()
