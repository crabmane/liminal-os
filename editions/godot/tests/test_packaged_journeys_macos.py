import contextlib
import io
import json
from pathlib import Path
import re
import socket
import sys
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_journeys_macos as mac
import packaged_keys_macos as keys
import packaged_keys_windows as windows
import packaged_work_expect as work
import packaged_work_windows as journeys
import test_packaged_work_windows as made_up

WHERE = Path("Library/Application Support").joinpath(*made_up.FOLDER)
LETTERS = {place: chr(code + 32) for code, place in mac.PLACES.items() if 0x41 <= code <= 0x5A}


class Process:
    pid = 4321

    def __init__(self):
        self.code = None

    def poll(self):
        return self.code

    def wait(self, timeout=None):
        return self.code

    def kill(self):
        self.code = -9


class Events:
    """System Events and one made-up app that keeps what is typed when Return is pressed. `fault` names what goes wrong."""

    def __init__(self, fault=""):
        self.fault, self.front, self.pressed, self.typed, self.starts = fault, Process.pid, [], "", 0
        self.process = self.home = None
        self.waited = []  # How long each question for the app's windows was given.

    def launch(self, _command, env, stdout, **_):
        self.starts += 1
        self.home, self.process, self.typed = Path(env["HOME"]), Process(), ""
        assert env["CFFIXED_USER_HOME"] == env["HOME"], env["HOME"]
        lease = self.home / WHERE / (work.PROFILE + ".writer")
        lease.mkdir(parents=True, exist_ok=True)
        (lease / "owner").write_text("4321", encoding="utf-8")
        stdout.write(b"ERROR: made up\n" if self.fault == "error" else b"started\n")
        return self.process

    def __call__(self, *lines, patience=30):
        text = "\n".join(lines)
        if "set frontmost" in text:
            self.front = 1 if self.fault == "covered" else Process.pid
            return 0, "", ""
        if "get name of every window" in text:
            self.waited.append(patience)
            if self.fault == "mute" or self.fault == "deaf" and len(self.waited) < 3:
                return 124, "", f"osascript gave no answer in {patience} seconds."
            if 'process "Finder"' in text:
                self.waited.pop()
                return 0, "", ""
            if self.fault == "barred" or self.fault == "shy" and self.starts == 2:
                return 1, "", "execution error: osascript is not allowed assistive access. (-1728)"
            return 0, "LIMINAL OS Godot", ""
        if "set frontProcess" in text:
            return 0, f"{self.front} app", ""
        for line in lines:
            guard = re.search(r"is not (\d+) then error \"(.+)\"", line)
            if guard and self.front != int(guard[1]):
                return 1, "", "execution error: " + guard[2] + " (-2700)"
            if line.startswith("key code "):
                if self.fault == "refused":
                    return 1, "", "osascript is not allowed to send keystrokes."
                self.key(line)
        return 0, str(self.front), ""

    def key(self, line):
        self.pressed.append(line)
        place = int(line.split()[2])
        if line == keys.QUIT:
            lease = self.home / WHERE / (work.PROFILE + ".writer")
            (lease / "owner").unlink()
            lease.rmdir()
            self.process.code = 0
        elif place in LETTERS:
            self.typed += LETTERS[place]
            if self.fault in ("moves", "covered") and self.typed == "a":
                self.front, self.fault = 1, "" if self.fault == "moves" else self.fault
        elif place == 48 and self.fault == "leaves":
            self.front = 1
        elif place == 97 and self.fault == "asks":
            self.front, self.fault = 1, ""
        elif place == 36 and self.fault == "swallows":
            self.front, self.fault = 1, ""
        elif place == 36:
            profile = self.home / WHERE / work.PROFILE
            if self.starts == 1:
                value = {"name": self.typed, "count": 0}
            else:
                value = json.loads(profile.read_bytes())
                value["count"] += 1
            profile.write_bytes(json.dumps(value).encode())
            if self.fault == "strays":
                (self.home / "Documents").mkdir()
                (self.home / "Documents" / work.PROFILE).write_bytes(b"{}")


def carried(fault="", drawn=((None, 1100, 740),)):
    events, said = Events(fault), io.StringIO()
    mac.Mac.agreed = False
    table = {"tiny": (made_up.RULE, 2, lambda _desk, end: {"count": end["count"]}, mac.Desk, ("first", "restart", ""))}
    with contextlib.redirect_stdout(said), mock.patch.object(keys, "osascript", events), mock.patch.object(keys, "held_now", lambda: []), \
            mock.patch.object(keys, "screen", lambda _path: False), mock.patch.object(keys, "drawn", lambda _pid: list(drawn)), mock.patch.object(mac.subprocess, "Popen", events.launch):
        line = journeys.carry("LiminalOS", "tiny", mac.Mac(), table)
    return line, events, said.getvalue()


class Keys(unittest.TestCase):
    def test_every_key_of_every_journey_has_its_place_on_a_mac(self):
        for word, (rule, _saves, _told, kind, _parts) in mac.JOURNEYS.items():
            for step in rule.FIXTURE["first"] + rule.FIXTURE["restart"]:
                for events in kind.presses(rule, step):
                    self.assertRegex(mac.command(events), r"^key code \d+( using \{(shift|command) down\})?$", (word, step["name"]))

    def test_named_keys_are_those_the_lights_rehearsal_presses(self):
        for name in keys.KEYS:
            self.assertEqual(mac.command(windows.presses(name)), keys.press(name), name)
        self.assertEqual(mac.command(windows.presses("shift+Tab")), keys.press("shift+Tab"))

    def test_letters_and_digits_are_in_their_places(self):
        # In the order of Apple's own list of virtual key codes; a full stop stands for a key no journey uses.
        for place, name in enumerate("asdfhgzxcv.bqweryt123465.97.80.ou.ip.lj.k....nm"):
            if name != ".":
                code = ord(name.upper())
                self.assertEqual(mac.command([(code, False), (code, True)]), f"key code {place}")
        for code, place in ((0xBC, 43), (0xBD, 27), (0xBE, 47), (0xBF, 44), (0xDC, 42)):  # Comma, minus, full stop, slash and backslash, on that same list.
            self.assertEqual(mac.command([(code, False), (code, True)]), f"key code {place}")
        self.assertEqual(len(set(mac.PLACES.values())), len(mac.PLACES))

    def test_end_asks_for_the_end_of_the_line_and_the_leaving_key_holds_control(self):
        self.assertEqual(mac.command(windows.presses("End")), "key code 124 using {command down}")
        self.assertEqual(mac.command(mac.traveler.LEAVE), "key code 46 using {control down}")
        self.assertEqual(mac.command(mac.rooms.PASTE), "key code 9 using {command down}")

    def test_a_key_without_a_place_is_refused(self):
        for events in ([(0x70, False), (0x70, True)], [(0x12, False), (0x41, False), (0x41, True), (0x12, True)], [(0x10, False), (0x23, False), (0x23, True), (0x10, True)]):
            with self.assertRaises(ValueError):
                mac.command(events)

    def test_the_app_is_looked_for_before_every_press_and_after_the_last(self):
        lines = mac.script(7, ["key code 48", "key code 36"], 0.1)
        self.assertEqual([line.split(" (")[0] if "(" in line else line for line in lines],
                         ['tell application "System Events"', "if", "key code 48", "delay 0.1", "if", "key code 36", "delay 0.1",
                          "return unix id of first process whose frontmost is true", "end tell"])
        self.assertTrue(lines[1].endswith('is not 7 then error "LIMINAL_NOT_FRONT 0"') and lines[4].endswith('is not 7 then error "LIMINAL_NOT_FRONT 1"'))
        with self.assertRaises(ValueError):
            mac.script("1 then", ["key code 48"], 0.1)


class Table(unittest.TestCase):
    def test_every_windows_journey_is_here_with_its_own_rule(self):
        self.assertEqual(list(mac.JOURNEYS), ["chosen", "several", "folder", "wide", "full", "sought", "brought", "rooms", "work", "somnia", "afterhours", "crew", "staff", "poolnet", "ride",
                                               "traveler", "handoff", "busy", "silent", "evidence", "story", "lab", "factions", "case", "guides",
                                               "nights", "flows", "life", "wings", "teams", "costs", "pasted"])
        for module in (journeys, mac.clock, mac.traveler, mac.handoff, mac.busy, mac.silent, mac.evidence, mac.chosen, mac.several, mac.folder, mac.wide, mac.full, mac.sought, mac.brought, mac.rooms, mac.story, mac.lab, mac.factions, mac.case, mac.guides, mac.nights, mac.flows, mac.life, mac.wings, mac.teams, mac.costs, mac.pasted):
            for word, (rule, saves, told, *_own) in module.JOURNEYS.items():
                self.assertEqual(mac.JOURNEYS[word][:3], (rule, saves, told), word)

    def test_the_hosted_check_runs_every_unit_test_file(self):
        """Four files of journeys were once run only by hand."""
        workflows = Path(__file__).resolve().parents[3] / ".github" / "workflows"
        named = "\n".join(path.read_text(encoding="utf-8") for path in workflows.glob("*.yml"))
        self.assertEqual([path.name for path in sorted(Path(__file__).resolve().parent.glob("test_*.py")) if f" {path.name}\n" not in named], [])

    def test_a_desk_keeps_its_own_way_with_a_step_and_has_a_macs_keys_and_folders(self):
        for word, (_rule, _saves, _told, kind, _parts) in mac.JOURNEYS.items():
            order = kind.__mro__
            self.assertLess(order.index(mac.Desk), order.index(journeys.Desk), word)
            self.assertEqual((kind.system, kind.folders, kind.beside), ("MACOS", mac.Desk.folders, mac.Desk.beside), word)
        self.assertIs(mac.JOURNEYS["work"][3], mac.Desk)
        self.assertTrue(issubclass(mac.JOURNEYS["evidence"][3], mac.evidence.Archive))

    def test_only_the_journeys_with_a_model_get_a_stand_in(self):
        with_one = [word for word, row in mac.JOURNEYS.items() if issubclass(row[3], mac.traveler.Quarters)]
        self.assertEqual(with_one, ["traveler", "handoff", "busy", "silent"])
        for word in ("work", *with_one):
            kind, stand_in = mac.JOURNEYS[word][3], mock.Mock()
            with mock.patch.object(mac, "StandIn", return_value=stand_in), mac.model(kind):
                calls = [call[0] for call in stand_in.method_calls]
                self.assertEqual(calls, {"work": [], "silent": ["alone"]}.get(word, ["start"]), word)
                self.assertTrue(word == "work" or kind.model is stand_in)
            self.assertEqual(stand_in.stop.called, word != "work")

    def test_it_only_starts_on_a_disposable_mac_whose_clock_is_utc(self):
        app = [__file__]
        self.assertIsNone(mac.refusal("darwin", "1", app, 0, mac.JOURNEYS))
        self.assertIsNone(mac.refusal("darwin", "1", [*app, "ride", "work"], 0, mac.JOURNEYS))
        for system, switch, arguments, offset in (("linux", "1", app, 0), ("darwin", None, app, 0), ("darwin", "1", [], 0), ("darwin", "1", ["missing"], 0),
                                                  ("darwin", "1", [*app, "copy"], 0), ("darwin", "1", [*app, "work", "work"], 0), ("darwin", "1", app, -21600)):
            self.assertTrue(mac.refusal(system, switch, arguments, offset, mac.JOURNEYS), (system, switch, arguments, offset))


class Patience(unittest.TestCase):
    def test_a_starting_app_can_be_asked_for_several_times(self):
        """Two questions of half a minute once used up the minute an app had."""
        self.assertEqual(mac.Desk.opening, 90)
        self.assertGreaterEqual(mac.Desk.opening // mac.ANSWER, 9)
        for word, row in mac.JOURNEYS.items():
            self.assertEqual(row[3].opening, mac.Desk.opening, word)

    def test_a_question_is_given_up_on_after_the_time_it_was_given(self):
        given = []

        def run(_command, timeout, **_):
            given.append(timeout)
            raise keys.subprocess.TimeoutExpired("osascript", timeout)
        with mock.patch.object(keys.subprocess, "run", run):
            self.assertEqual(keys.windows_of(7, 10), (None, "osascript gave no answer in 10 seconds."))
            self.assertEqual(keys.windows_of(7), (None, "osascript gave no answer in 30 seconds."))
        self.assertEqual(given, [10, 30])


class Carried(unittest.TestCase):
    def setUp(self):
        quick = {"gap": 0, "quiet": 0, "patience": 0.3, "settle": 0, "opening": 0.5, "closing": 0.1, "turn": 0, "absent": 0.3}
        for name, value in quick.items():
            for kind in (journeys.Desk, mac.Desk) if name in vars(mac.Desk) else (journeys.Desk,):
                patch = mock.patch.object(kind, name, value)
                patch.start()
                self.addCleanup(patch.stop)

    def test_a_starting_app_is_asked_for_again_when_the_desktop_does_not_answer(self):
        clean, deaf = carried(), carried("deaf")
        self.assertEqual((deaf[0]["keys"], deaf[1].pressed), (clean[0]["keys"], clean[1].pressed))
        self.assertEqual((clean[1].waited, deaf[1].waited), ([mac.ANSWER] * 3, [mac.ANSWER] * 5))

    def test_an_app_whose_window_is_never_told_of_stops_the_run_with_the_reason(self):
        with self.assertRaisesRegex(AssertionError, r"showed no window .* Lease: True\. The desktop said: 'osascript gave no answer in 10 seconds\.'"):
            carried("mute")

    def test_a_window_macos_will_not_name_is_found_by_what_draws_it(self):
        clean, shy = carried(), carried("shy")
        self.assertEqual((shy[0]["keys"], shy[1].pressed), (clean[0]["keys"], clean[1].pressed))
        self.assertEqual((clean[2].count("PACKAGED_JOURNEYS_WINDOWS "), clean[2].count("WINDOW_REFUSED")), (1, 0))
        self.assertEqual(shy[2].count("PACKAGED_JOURNEYS_WINDOW_REFUSED "), 1)
        self.assertIn('"of_another_app": [0, "", ""]', shy[2])
        self.assertEqual(carried("shy", drawn=((None, 30, 22), ("LIMINAL OS Godot", 1100, 740)))[0]["keys"], clean[0]["keys"])

    def test_what_draws_the_windows_is_not_believed_for_less(self):
        # Refused from the first start; no window drawn; only a small one; a large one under another title.
        for fault, drawn in (("barred", ((None, 1100, 740),)), ("shy", ()), ("shy", ((None, 1100, 22),)), ("shy", ((None, 22, 740),)), ("shy", (("Problem Reporter", 1100, 740),))):
            with self.subTest((fault, drawn)), self.assertRaisesRegex(AssertionError, "showed no window .* not allowed assistive access"):
                carried(fault, drawn)

    def test_once_believed_it_must_still_show_the_apps_own_window(self):
        self.addCleanup(setattr, mac.Mac, "agreed", False)
        for named, drawn, good in (((1, "", "is not allowed assistive access"), [("LIMINAL OS Godot", 1100, 740)], True),
                                   ((1, "", "is not allowed assistive access"), [("Problem Reporter", 1100, 740)], False),
                                   ((0, "LIMINAL OS Godot", ""), [], True), ((0, "Problem Reporter", ""), [("LIMINAL OS Godot", 1100, 740)], False)):
            mac.Mac.agreed = True
            with mock.patch.object(keys, "osascript", lambda *_lines, patience, named=named: named), \
                    mock.patch.object(keys, "drawn", return_value=drawn), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(mac.Mac().window(Process()), Process.pid if good else None, (named, drawn))

    def test_an_app_that_only_went_unanswered_is_not_taken_from_what_draws_it(self):
        mac.Mac.agreed = True
        self.addCleanup(setattr, mac.Mac, "agreed", False)
        with mock.patch.object(keys, "osascript", lambda *_lines, patience: (124, "", "osascript gave no answer in 10 seconds.")), mock.patch.object(keys, "drawn") as drawn:
            self.assertIsNone(mac.Mac().window(Process()))
        drawn.assert_not_called()

    def test_a_clean_journey_is_carried_to_its_last_line(self):
        line, events, said = carried()
        self.assertEqual((line["saves"], line["starts"], line["count"]), (2, 3, 1))
        self.assertEqual(line["keys"], sum(press != keys.QUIT for press in events.pressed))
        self.assertIn("GODOT_PACKAGED_TINY_MACOS_OK ", said)

    def test_a_window_in_front_for_a_moment_costs_no_key_and_sends_none_twice(self):
        clean, moved = carried(), carried("moves")
        self.assertEqual((moved[0]["keys"], moved[1].pressed), (clean[0]["keys"], clean[1].pressed))

    def test_a_question_of_the_systems_own_is_told_and_the_app_brought_back(self):
        clean, asked = carried(), carried("asks")
        self.assertEqual((asked[0]["keys"], asked[1].pressed), (clean[0]["keys"], clean[1].pressed))
        self.assertEqual((clean[2].count("PACKAGED_JOURNEY_INTERRUPTED"), asked[2].count("PACKAGED_JOURNEY_INTERRUPTED tiny, ")), (0, 1))

    def test_a_press_that_such_a_question_swallows_is_found_out(self):
        with self.assertRaises(AssertionError):
            carried("swallows")

    def test_a_desktop_that_keeps_taking_the_keyboard_stops_the_run(self):
        with mock.patch.object(mac, "INTERRUPTIONS", 0), self.assertRaisesRegex(AssertionError, "no longer in front: 1"):
            carried("leaves")

    def test_the_stand_in_model_looks_no_name_up(self):
        with mock.patch.object(socket, "getfqdn", side_effect=AssertionError("looked up")), mac.StandIn(address=("127.0.0.1", 0)) as model:
            self.assertEqual(model.server.server_name, "127.0.0.1")
            self.assertEqual(model.server.server_port, model.server.socket.getsockname()[1])

    def test_what_goes_wrong_is_told(self):
        for fault, words in (("covered", "did not take the keyboard"), ("refused", "not allowed to send keystrokes"),
                             ("strays", "outside its data folder"), ("error", "reported errors")):
            with self.subTest(fault), self.assertRaises(AssertionError) as wrong:
                carried(fault)
            self.assertIn(words, str(wrong.exception))

    def test_one_failed_journey_does_not_keep_the_others_from_running(self):
        ran = []

        def carry(_app, word, _desktop, _table):
            ran.append(word)
            assert word != "somnia", "made up"
        said = io.StringIO()
        with mock.patch.object(mac.journeys, "carry", carry), mock.patch.object(mac, "refusal", return_value=None), \
                mock.patch.object(mac, "model", lambda _kind: contextlib.nullcontext()), mock.patch.object(sys, "argv", ["", "app", "work", "somnia", "ride"]), \
                contextlib.redirect_stdout(said), self.assertRaises(SystemExit) as stopped:
            mac.main()
        self.assertEqual((ran, str(stopped.exception)), (["work", "somnia", "ride"], "These journeys failed: somnia"))
        self.assertIn("PACKAGED_JOURNEY_FAILED somnia: made up", said.getvalue())

    def test_a_long_step_goes_out_in_parts(self):
        desk = object.__new__(mac.Desk)
        sent = []
        desk.rule, desk.window, desk.keys, desk.sent, desk.starts, desk.at = None, 7, 0, [], 1, ""
        desk.process = types.SimpleNamespace(poll=lambda: None)
        desk.desktop = mock.Mock(held=lambda: [], press=lambda _window, commands, _gap: (sent.append(len(commands)), (7, len(commands), ""))[1])
        desk.send({"name": "type", "key": "type", "text": "a" * 95, "times": 95})
        self.assertEqual((sent, desk.keys), ([40, 40, 15], 95))


class Choosing(unittest.TestCase):
    """The four desks that work a chooser, with a made-up app that opens a sheet when asked and closes it at the last key."""

    def desk(self, word, shows="LIMINAL OS Godot | AXSheet", closes=True, swallows=0):
        rest, desk = "LIMINAL OS Godot | ", object.__new__(mac.JOURNEYS[word][3])
        desk.rule = types.SimpleNamespace(remove=lambda *_: None)
        desk.window, desk.keys, desk.sent, desk.starts, desk.at, desk.word, desk.shots = 7, 0, [], 1, "", word, 0
        desk.chooser, desk.chosen, desk.cancelled, desk.files, desk.kept = None, 0, 0, Path("/tmp/files"), None
        desk.showing = desk.closed = desk.again = 0.2
        desk.swallows = swallows
        desk.process = types.SimpleNamespace(poll=lambda: None)
        desk.now, desk.pressed = rest, []

        def press(_window, commands, _gap):
            desk.pressed += commands
            if desk.chooser is None:
                desk.now = shows
            elif closes and commands[-1] in ("key code 53", "key code 36") and len(commands) == 1:
                desk.now, desk.swallows = desk.now if desk.swallows > 0 else rest, desk.swallows - 1
            return 7, len(commands), ""
        desk.desktop = mock.Mock(held=lambda: [], press=press, windows=lambda _window: desk.now, with_app=lambda _process: True, front=lambda: (7, "app"))
        desk.need = lambda good, message: self.assertTrue(good, message)
        return desk

    def send(self, desk, *steps):
        with mock.patch.object(mac.chosen.time, "sleep"):
            for step in steps:
                desk.send({"times": 1, "name": step["key"], **step})

    def test_a_path_goes_in_by_go_to_the_folder_and_escape_sends_the_chooser_away(self):
        for word in ("chosen", "several", "folder", "wide", "full", "sought", "brought", "rooms"):
            desk = self.desk(word)
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "harbor.py"}, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "cancel"})
            self.assertEqual(desk.pressed, ["key code 36", mac.GO_TO, 'keystroke "/tmp/files/harbor.py"', "key code 36", "key code 36", "key code 36", "key code 53"], word)
            self.assertEqual((desk.chosen, desk.cancelled, desk.chooser), (1, 1, None), word)

    def test_a_chooser_that_never_opens_or_never_closes_stops_the_run(self):
        with self.assertRaisesRegex(AssertionError, "showed no file chooser"):
            self.send(self.desk("chosen", shows="LIMINAL OS Godot | "), {"key": "Return", "asks": "DEAD SIGNAL"})
        with self.assertRaisesRegex(AssertionError, "did not close"):
            self.send(self.desk("chosen", closes=False), {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "cancel"})

    def test_a_chooser_whose_last_key_was_swallowed_gets_one_more(self):
        for swallowed, passes in ((1, True), (2, False)):
            desk = self.desk("chosen", swallows=swallowed)
            steps = {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "harbor.py"}
            if passes:
                self.send(desk, *steps)
                self.assertEqual((desk.pressed[-3:], desk.chosen), (["key code 36"] * 3, 1))
            else:
                with self.assertRaisesRegex(AssertionError, "did not close"):
                    self.send(desk, *steps)

    def test_a_chooser_gets_its_next_keys_only_once_the_app_is_back_in_front(self):
        desk, away = self.desk("chosen"), []
        press = desk.desktop.press

        def taken(window, commands, gap):
            self.assertFalse(away)
            front, pressed, said = press(window, commands, gap)
            if commands[0] == mac.GO_TO:
                away.append(1)
            return 1 if away else front, pressed, said
        desk.desktop.press, desk.desktop.with_app, desk.desktop.bring = taken, lambda _process: not away, lambda *_: away.clear()
        with contextlib.redirect_stdout(io.StringIO()) as said:
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "harbor.py"})
        self.assertEqual((desk.chosen, said.getvalue().count("INTERRUPTED chosen, in the chooser")), (1, 1))

    def test_chooser_guard_after_go_to_resumes_only_unsent_path_and_return(self):
        desk = self.desk("chosen")
        press = desk.desktop.press
        sent, away = [], []
        def interrupted(window, commands, gap):
            self.assertFalse(away)
            sent.append(list(commands))
            if commands[0] == mac.GO_TO:
                desk.pressed += commands[:1]
                away.append(1)
                return None, 1, "261:282: execution error: LIMINAL_NOT_FRONT 1 (-2700)"
            return press(window, commands, gap)
        desk.desktop.press = interrupted
        desk.desktop.with_app = lambda _: not away
        desk.desktop.bring = lambda *_: away.clear()
        with contextlib.redirect_stdout(io.StringIO()):
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "gone.txt"})
        path = 'keystroke "/tmp/files/gone.txt"'
        self.assertEqual(sent[2], [path, "key code 36"])
        self.assertEqual(desk.pressed.count(mac.GO_TO), 1)
        self.assertEqual(desk.pressed.count(path), 1)
        self.assertEqual((desk.chosen, desk.interrupted), (1, 1))

    def test_chooser_unknown_failure_or_closed_dialog_never_replays_keys(self):
        for exact in (False, True):
            desk = self.desk("chosen")
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"})
            invoked = []
            def fault(_window, commands, _gap):
                invoked.append(commands)
                if exact:
                    desk.now = desk.alone
                return None, 1, "execution error: LIMINAL_NOT_FRONT 1 (-2700)" if exact else "unknown failure"
            desk.desktop.press = fault
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(AssertionError, "chooser did not get|no longer has an open chooser"):
                self.send(desk, {"key": "choose", "file": "gone.txt"})
            self.assertEqual(len(invoked), 1)

    def test_a_path_that_would_end_the_script_is_refused(self):
        desk = self.desk("chosen")
        with self.assertRaisesRegex(AssertionError, "cannot be typed"):
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": 'a" & "b'})

    def test_windows_are_read_by_name_with_the_sheets_they_have_open(self):
        answers = {"get name of every window of ": (0, "LIMINAL OS Godot", ""), "get role of every sheet of every window of ": (0, "AXSheet", "")}

        def ask(line, **_):
            found = re.fullmatch(r'tell application "System Events" to (get .+ of )\(first process whose unix id is 7\)', line)
            return answers[found[1]]
        with mock.patch.object(keys, "osascript", ask):
            self.assertEqual(mac.Mac().windows(7), "LIMINAL OS Godot | AXSheet")
            for asked in answers:
                desktop = mac.Mac()
                with mock.patch.dict(answers, {asked: (1, "", "not allowed")}):
                    self.assertIsNone(desktop.windows(7), asked)
                self.assertEqual(desktop.why, "not allowed", asked)

    def test_a_question_the_mac_does_not_answer_stops_the_run_with_its_reason(self):
        desk = self.desk("chosen")
        desk.now, desk.desktop.why = None, "not allowed"
        with self.assertRaisesRegex(AssertionError, "did not say what windows the app has: not allowed"):
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"})
        self.assertEqual(desk.pressed, [])


if __name__ == "__main__":
    unittest.main()
