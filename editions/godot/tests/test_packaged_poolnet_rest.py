import ctypes.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_poolnet_rest as rest
import x11_drawn


def reading(app, drawing=0.0, rss=300.0, own=150.0):
    return {"app": app, "drawing": drawing, "rss": rss, "own": own}


def readings(mall=(20, 100), sanctuary=(6, 1), counting=(7, 2), writing=(6, 2)):
    """Three readings a state, the middle one as given and the others to either side of it."""
    given = {"mall": mall, "directory": (25, 110), "sanctuary": sanctuary, "counting": counting, "writing": writing}
    return {state: [reading(app + shift, drawing) for shift in (4, 0, -3)] for state, (app, drawing) in given.items()}


def counted(mall=30.0, sanctuary=0.0, counting=1.0, writing=0.5):
    """The same readings with what a display server saw drawn: whole windows a second, each in two rectangles."""
    given = {"mall": mall, "directory": 30.0, "sanctuary": sanctuary, "counting": counting, "writing": writing}
    return {state: [dict(row, shown=given[state] + shift, pieces=2 * (given[state] + shift)) for row, shift in zip(rows, (0.5, 0.0, 0.0))]
            for state, rows in readings().items()}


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

    def test_readings_that_counted_the_drawing_add_two_columns_and_the_others_keep_five(self):
        self.assertEqual(tuple(rest.table(readings())["mall"]), rest.WHAT)
        found = rest.table(counted())
        self.assertEqual(tuple(found["mall"]), rest.WHAT + rest.SHOWN)
        self.assertEqual(found["mall"]["shown"], [30.0, 30.0, 30.5])
        self.assertEqual(found["mall"]["pieces"], [60.0, 60.0, 61.0])
        self.assertEqual(found["mall"]["all"], [120.0, 117.0, 124.0])
        printed = list(rest.lines(found))
        self.assertEqual(len(printed), 2 + len(rest.STATES))
        self.assertIn("Window drawn: whole windows a second", printed[0])
        self.assertTrue(printed[1].endswith("in rectangles a second"), printed[1])
        self.assertEqual(printed[2].split()[-8:], ["30.0", "(30.0", "to", "30.5)", "60.0", "(60.0", "to", "61.0)"])
        # Without the count nothing about drawing is printed.
        self.assertNotIn("Window drawn", "".join(rest.lines(rest.table(readings()))))

    def test_readings_of_which_only_some_counted_the_drawing_are_refused(self):
        some = counted()
        del some["writing"][1]["shown"]
        with self.assertRaises(AssertionError) as refused:
            rest.table(some)
        self.assertIn("Some readings counted what was drawn and some did not", str(refused.exception))

    def test_rooms_at_rest_drawn_far_less_often_than_the_mall_have_nothing_against_them(self):
        self.assertEqual(rest.shown_problems(rest.table(counted())), [])
        # A room that was not drawn at all passes too, and the directory is never judged.
        self.assertEqual(rest.shown_problems(rest.table(counted(sanctuary=0.0, counting=0.0, writing=0.0))), [])

    def test_a_room_at_rest_drawn_half_as_often_as_the_mall_or_more_is_named(self):
        for state in rest.AT_REST:
            wrong = rest.shown_problems(rest.table(counted(**{state: 15.0})))
            self.assertEqual(wrong, [f"{state} at rest had its window drawn 15.0 times a second, which is not under half of the mall's 30.0"])
        self.assertEqual(len(rest.shown_problems(rest.table(counted(sanctuary=30.0, counting=31.0, writing=29.0)))), 3)
        self.assertEqual(rest.shown_problems(rest.table(counted(writing=14.9))), [])

    def test_a_mall_whose_window_was_not_drawn_is_a_problem_of_its_own(self):
        wrong = rest.shown_problems(rest.table(counted(mall=0.0, sanctuary=0.0, counting=0.0, writing=0.0)))
        self.assertEqual(wrong, ["the mall's window was drawn 0.0 times a second, so nothing was compared with it"])

    def test_the_counter_must_count_its_own_drawing_exactly(self):
        good = {"whole": True, "after": {"rectangles": 40, "windows": 35.0}, "still": {"rectangles": 0, "windows": 0.0}}
        self.assertEqual(rest.KNOWN, (400, 300, 30, 10))
        self.assertEqual(rest.counter_problem(good), "")
        for wrong in (dict(good, whole=False), dict(good, after={"rectangles": 39, "windows": 35.0}),
                      dict(good, after={"rectangles": 40, "windows": 40.0}), dict(good, still={"rectangles": 1, "windows": 1.0}),
                      dict(good, after={"rectangles": 0, "windows": 0.0})):
            self.assertIn("The counter drew", rest.counter_problem(wrong), wrong)

    def test_rectangles_add_up_to_whole_windows(self):
        self.assertEqual(x11_drawn.whole_windows([]), 0.0)
        self.assertEqual(x11_drawn.whole_windows([(1060, 680, 1060, 680)] * 3), 3.0)
        # Two halves, one above the other, are one window; a quarter is a quarter.
        self.assertEqual(x11_drawn.whole_windows([(1060, 340, 1060, 680), (1060, 340, 1060, 680), (530, 340, 1060, 680)]), 1.25)
        with self.assertRaises(AssertionError):
            x11_drawn.whole_windows([(10, 10, 0, 680)])

    def test_initial_damage_register_is_isolated_without_weakening_exact_whole_rule(self):
        # Deterministically model an interleaved painter. Without the grab
        # the initial queue has two full rectangles; while grabbed that
        # other client's queued paint is delivered only after ungrab.
        class FakeX:
            def __init__(self):
                self.grabbed = False
                self.events = []
            def XOpenDisplay(self, _): return 1
            def XGrabServer(self, _):
                self.grabbed = True
                self.events.append("grab")
            def XSync(self, _d, _discard): self.events.append("sync")
            def XUngrabServer(self, _):
                self.events.append("ungrab")
                self.grabbed = False
            def XCloseDisplay(self, _):
                self.events.append("close")
        class FakeDamage:
            def __init__(self, x): self.x = x
            def XDamageQueryExtension(self, *_): return 1
            def XDamageCreate(self, *_):
                self.x.events.append("create")
                return 1
        x = FakeX()
        def read(counter):
            x.events.append("read")
            return {"rectangles": 1, "windows": 1.0} if x.grabbed else {"rectangles": 2, "windows": 2.0}
        self.assertNotEqual({"rectangles": 2, "windows": 2.0}, {"rectangles": 1, "windows": 1.0})
        with mock.patch.object(x11_drawn, "libraries", return_value=(x, FakeDamage(x))), mock.patch.object(x11_drawn.Drawn, "geometry", return_value={"synthetic": True}), mock.patch.object(x11_drawn.Drawn, "read", read):
            counter = x11_drawn.Drawn(9)
            self.assertTrue(counter.whole)
            self.assertEqual(x.events, ["grab","sync","create","read","ungrab","sync"])
            self.assertFalse(x.grabbed)
            self.assertEqual(counter.read(), {"rectangles": 2, "windows": 2.0})
            counter.close()
            self.assertEqual(x.events[-2:], ["read","close"])
        for initial in ({"rectangles": 2, "windows": 2.0}, {"rectangles": 1, "windows": 0.5}):
            x = FakeX()
            with mock.patch.object(x11_drawn, "libraries", return_value=(x, FakeDamage(x))), mock.patch.object(x11_drawn.Drawn, "geometry", return_value={}), mock.patch.object(x11_drawn.Drawn, "read", return_value=initial):
                counter = x11_drawn.Drawn(9)
                self.assertFalse(counter.whole)
                counter.close()
                self.assertFalse(x.grabbed)
        x = FakeX()
        with mock.patch.object(x11_drawn, "libraries", return_value=(x, FakeDamage(x))), mock.patch.object(x11_drawn.Drawn, "geometry", return_value={}), mock.patch.object(x11_drawn.Drawn, "read", side_effect=RuntimeError("fixture error")):
            with self.assertRaisesRegex(RuntimeError, "fixture error"):
                x11_drawn.Drawn(9)
        self.assertEqual(x.events, ["grab","sync","create","ungrab","sync","close"])
        self.assertFalse(x.grabbed)

    def test_readiness_requires_stable_whole_geometry_and_exact_pid_before_retaining_counter(self):
        good = {"window": 9,"root": 1,"pid": 42,"x": 10,"y": 10,"width": 400,"height": 300,"border": 0,
                "screen_width": 1280,"screen_height": 800}
        class Clock:
            now = 0.0
            def clock(self): return self.now
            def sleep(self, seconds): self.now += seconds
        class Probe:
            def __init__(self, geometry, whole=True):
                self.initial_geometry = geometry
                self.whole = whole
                self.initial = {"rectangles": 1,"windows": 1.0 if whole else 0.5}
                self.closed = False
            def close(self): self.closed = True
        bad = [Probe(dict(good,pid=41)),Probe(dict(good,x=-1)),Probe(good,whole=False),Probe(dict(good,x=11))]
        stable = [Probe(good) for _ in range(5)]
        sequence = iter(bad+stable)
        clock, checked = Clock(), []
        def alive(): checked.append(clock.now)
        ready, history = x11_drawn.ready_drawn(9,42,alive,new=lambda _:next(sequence),clock=clock.clock,sleep=clock.sleep)
        self.assertEqual(ready.initial_geometry,good)
        self.assertTrue(all(p.closed for p in bad))
        self.assertTrue(ready.whole)
        self.assertFalse(ready.closed)
        self.assertGreaterEqual(len(checked),2*7)
        self.assertTrue(all(not x["eligible"] for x in history[:3]))
        ready.close()
        # Persistent clipping/foreign PID never produces a retained counter.
        for geometry in (dict(good,x=-1),dict(good,pid=43)):
            clock, probes = Clock(), []
            def new(_):
                probe = Probe(geometry)
                probes.append(probe)
                return probe
            with self.assertRaisesRegex(AssertionError, "never became stably and wholly visible"):
                x11_drawn.ready_drawn(9,42,lambda:None,new=new,clock=clock.clock,sleep=clock.sleep)
            self.assertTrue(all(p.closed for p in probes))
            self.assertLessEqual(len(probes),51)
            self.assertLessEqual(clock.now,5.01)

    def test_packaged_linux_gate_requires_real_readiness_fixture_after_dependencies_before_rest(self):
        workflow = (Path(__file__).resolve().parents[3] / ".github/workflows/godot.yml").read_text(encoding="utf-8")
        step_name = "      - name: Drive the packaged Linux app with real X11 keys, then copy from it\n"
        self.assertEqual(workflow.count(step_name), 1)
        step = workflow.split(step_name, 1)[1].split("      - name:", 1)[0]
        self.assertIn("        if: matrix.package == 'linux-x64' || matrix.package == 'linux-arm64'", step)
        self.assertIn("          set -euo pipefail", step)
        setup = '          bash editions/godot/tests/fetch_debs.sh "$deps" xdotool libxdo3 libxdamage1 libxfixes3 l3afpad $pictures'
        libraries = '          export LD_LIBRARY_PATH="$deps/root/usr/lib/$libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"'
        actual = '          timeout 120 xvfb-run -a -s "-screen 0 1280x800x24" python3 editions/godot/tests/x11_drawn.py --exercise-ready'
        rest_route = '          timeout 300 xvfb-run -a -s "-screen 0 1280x800x24" python3 editions/godot/tests/packaged_poolnet_rest.py "$launcher"'
        lines = step.splitlines()
        for required in (setup, libraries, actual, rest_route):
            self.assertEqual(lines.count(required), 1)
        self.assertEqual(sorted(lines.index(line) for line in (setup, libraries, actual, rest_route)),
                         [lines.index(line) for line in (setup, libraries, actual, rest_route)])
        self.assertEqual(lines.index(actual)+1, lines.index(rest_route))

    @unittest.skipUnless(sys.platform == "linux" and shutil.which("xvfb-run") and ctypes.util.find_library("Xdamage"),
                         "Needs Linux with xvfb-run and the X DAMAGE library.")
    def test_actual_live_paints_and_partial_coverage_cannot_pollute_initial_whole_report(self):
        env = {key: value for key, value in os.environ.items() if key != "DISPLAY"}
        done = subprocess.run(["xvfb-run","-a","-s","-screen 0 1280x800x24",sys.executable,"-B",x11_drawn.__file__,"--exercise-ready"],
                              capture_output=True,text=True,timeout=120,env=env)
        self.assertEqual(done.returncode,0,done.stdout+done.stderr)
        found = json.loads(done.stdout.strip().splitlines()[-1])
        self.assertEqual(found["legacy"],{"rectangles":2,"windows":2.0})
        self.assertNotEqual(found["covered"],{"rectangles":1,"windows":1.0})
        self.assertNotEqual(found["clipped"],{"rectangles":1,"windows":1.0})
        self.assertEqual(found["fixed_initial"],{"rectangles":1,"windows":1.0})
        self.assertGreaterEqual(found["live_windows"],2.0)
        self.assertTrue(any(not item["eligible"] for item in found["ready"]))

    @unittest.skipUnless(sys.platform == "linux" and shutil.which("xvfb-run") and ctypes.util.find_library("Xdamage"),
                         "Needs Linux with xvfb-run and the X DAMAGE library.")
    def test_on_a_real_display_server_the_counter_counts_a_drawing_it_knows(self):
        def paint(screen, *numbers):
            env = {key: value for key, value in os.environ.items() if key != "DISPLAY"}
            done = subprocess.run(["xvfb-run", "-a", "-s", f"-screen 0 {screen}x24", sys.executable, "-B", x11_drawn.__file__, "--paint",
                                   *(str(number) for number in numbers)], capture_output=True, text=True, timeout=120, env=env)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            return json.loads(done.stdout.strip().splitlines()[-1])

        known = paint("1280x800", *rest.KNOWN)
        self.assertEqual(rest.counter_problem(known), "", known)
        nothing = paint("1280x800", 640, 480, 0, 0)
        self.assertEqual(nothing, {"whole": True, "after": {"rectangles": 0, "windows": 0.0}, "still": {"rectangles": 0, "windows": 0.0}})
        # A window larger than its screen is not wholly in view, and the counter says so.
        self.assertFalse(paint("300x200", 400, 300, 3, 2)["whole"])

    def test_anything_but_linux_with_a_display_and_an_app_is_refused(self):
        with mock.patch.object(sys, "argv", ["packaged_poolnet_rest.py"]), self.assertRaises(SystemExit) as refused:
            rest.main()
        self.assertIn("Run on Linux inside a disposable X11 server", str(refused.exception))


if __name__ == "__main__":
    unittest.main()
