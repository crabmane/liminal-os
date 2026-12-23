import contextlib
import copy
import io
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_clipboard as clipboard
import packaged_clipboard_expect as expect

HERE = Path(__file__).resolve()
SYSTEMS = ("linux", "win32", "darwin")


class PackagedClipboard(unittest.TestCase):
    def test_the_fixture_gives_one_route_to_each_copy_button(self):
        walks = clipboard.routes(clipboard.PLAN)
        self.assertEqual([world for world, _ in walks], ["crossroads", "abyssal"])
        for world, steps in walks:
            self.assertEqual(steps[-1], {"name": "copy", "key": "Return", "times": 1, "copies": world})
            self.assertEqual(steps[0]["key"], "F6", world)

    def test_the_routes_use_three_keys_and_never_shift(self):
        for _, steps in clipboard.routes(clipboard.PLAN):
            self.assertEqual({step["key"] for step in steps}, {"F6", "Tab", "Return"})

    def test_every_key_of_the_routes_can_be_pressed_on_every_system(self):
        for system in SYSTEMS:
            for _, steps in clipboard.routes(clipboard.PLAN):
                for step in steps:
                    clipboard.pressable(system, step["key"])

    def test_a_key_a_system_does_not_know_is_refused_before_the_app_starts(self):
        for system, key in (("win32", "F13"), ("darwin", "F13"), ("win32", "alt+Tab"), ("darwin", "command+Tab"),
                            ("linux", "alt+Tab"), ("linux", "shift+"), ("linux", "")):
            with self.assertRaises(ValueError, msg=f"{system} {key!r}"):
                clipboard.pressable(system, key)

    def test_a_route_that_does_not_end_on_its_own_copy_is_refused(self):
        def changed(edit):
            plan = copy.deepcopy(clipboard.PLAN)
            edit(plan)
            return plan

        broken = {
            "copies the other world": lambda plan: plan["routes"]["crossroads"][-1].update(copies="abyssal"),
            "ends without a copy": lambda plan: plan["routes"]["abyssal"].pop(),
            "copies twice": lambda plan: plan["routes"]["abyssal"][0].update(copies="abyssal"),
            "copies with another key": lambda plan: plan["routes"]["crossroads"][-1].update(key="space"),
            "presses the copy twice": lambda plan: plan["routes"]["crossroads"][-1].update(times=2),
            "has no route": lambda plan: plan["routes"].pop("abyssal"),
            "names a world with no export": lambda plan: plan["packaged"].append("poolnet"),
            "names no world": lambda plan: plan["packaged"].clear(),
            "has a step with no count": lambda plan: plan["routes"]["crossroads"][1].pop("times"),
            "has a step pressed no times": lambda plan: plan["routes"]["crossroads"][1].update(times=0),
            "has a step with no key": lambda plan: plan["routes"]["abyssal"][1].update(key=""),
        }
        for name, edit in broken.items():
            with self.assertRaises(ValueError, msg=name):
                clipboard.routes(changed(edit))

    def test_real_keys_are_refused_unless_the_desktop_is_named_disposable(self):
        app = [str(HERE)]
        for system in ("win32", "darwin"):
            self.assertIsNone(clipboard.refusal(system, {"LIMINAL_DISPOSABLE_DESKTOP": "1"}, app))
            for environment in ({}, {"LIMINAL_DISPOSABLE_DESKTOP": "0"}, {"LIMINAL_DISPOSABLE_DESKTOP": "true"},
                                {"LIMINAL_DISPOSABLE_DESKTOP": ""}, {"DISPLAY": ":99"}):
                self.assertIn("LIMINAL_DISPOSABLE_DESKTOP=1", clipboard.refusal(system, environment, app), environment)

    def test_linux_needs_an_x_server_of_its_own_to_send_keys_to(self):
        app = [str(HERE)]
        self.assertIsNone(clipboard.refusal("linux", {"DISPLAY": ":99"}, app))
        for environment in ({}, {"DISPLAY": ""}, {"LIMINAL_DISPOSABLE_DESKTOP": "1"}, {"WAYLAND_DISPLAY": "wayland-0"}):
            self.assertIn("disposable X11 server", clipboard.refusal("linux", environment, app), environment)

    def test_the_app_must_be_one_file_that_exists(self):
        allowed = {"linux": {"DISPLAY": ":99"}, "win32": {"LIMINAL_DISPOSABLE_DESKTOP": "1"}, "darwin": {"LIMINAL_DISPOSABLE_DESKTOP": "1"}}
        for system in SYSTEMS:
            for arguments in ([], [str(HERE), str(HERE)], [str(HERE.parent)], [str(HERE) + ".missing"]):
                self.assertIsNotNone(clipboard.refusal(system, allowed[system], arguments), (system, arguments))

    def test_a_system_without_a_desk_is_refused(self):
        for system in ("freebsd14", "cygwin", "emscripten", ""):
            self.assertIn("no clipboard rehearsal", clipboard.refusal(system, {"DISPLAY": ":99", "LIMINAL_DISPOSABLE_DESKTOP": "1"}, [str(HERE)]))
        self.assertEqual(set(clipboard.DESKS), set(SYSTEMS))

    def test_a_mac_that_refuses_one_ask_is_asked_again(self):
        refused = "System Events got an error: osascript is not allowed assistive access. (-1728)"
        now = [0.0]
        desk = clipboard.MacDesk()
        process = SimpleNamespace(pid=4321)
        desk.refusals = desk.keys.Refusals(clock=lambda: now[0])
        answers = [(None, refused), (clipboard.TITLE, "")]
        with mock.patch.object(desk.keys, "windows_of", side_effect=lambda pid: answers.pop(0)), contextlib.redirect_stdout(io.StringIO()):
            self.assertIsNone(desk.window(process))
            self.assertEqual(desk.window(process), 4321)
        # A Mac that goes on refusing is still named as one, and well before the wait for the window is over.
        with mock.patch.object(desk.keys, "windows_of", return_value=(None, refused)):
            self.assertIsNone(desk.window(process))
            now[0] = desk.patience / 2
            with self.assertRaisesRegex(clipboard.Trouble, "has not allowed osascript"):
                desk.window(process)

    def test_an_empty_clipboard_is_none_and_no_letter_is_guessed(self):
        self.assertIsNone(clipboard.decoded(b""))
        self.assertIsNone(clipboard.decoded(None))
        self.assertEqual(clipboard.decoded("für Zoë, 潮".encode("utf-8")), "für Zoë, 潮")
        with self.assertRaises(UnicodeDecodeError):
            clipboard.decoded("für Zoë".encode("latin-1"))

    def test_a_save_under_way_is_seen_beside_the_profile(self):
        self.assertEqual(clipboard.half_written(["colony-v1.json", "logs", "colony-v1.json.writer"]), [])
        self.assertEqual(clipboard.half_written(["logs", "colony-v1.json.tmp", "colony-v1.json"]), ["colony-v1.json.tmp"])

    def test_the_placed_profile_is_the_one_the_expected_exports_are_rebuilt_from(self):
        profile = json.loads(clipboard.SAVED)
        wanted = expect.expected(profile)
        self.assertEqual(set(wanted), set(clipboard.WORLDS))
        note = {"verification": "This shows what the note says, not that the claim is true."}
        for world in clipboard.WORLDS:
            good = json.dumps(dict(wanted[world], **(note if world == "abyssal" else {})), ensure_ascii=False, indent="\t")
            self.assertEqual(clipboard.check(world, good, profile), wanted[world])
            # Windows hands text over with its own line ends; the export is still the same export.
            self.assertEqual(clipboard.check(world, good.replace("\n", "\r\n"), profile), wanted[world])
            for bad in ("", "   ", good[:-2], json.dumps({"version": 2}), json.dumps(wanted[world], ensure_ascii=True),
                        json.dumps([wanted[world]], ensure_ascii=False)):
                with self.assertRaises((AssertionError, ValueError), msg=(world, bad[:60])):
                    clipboard.check(world, bad, profile)
        other = {"crossroads": "abyssal", "abyssal": "crossroads"}
        for world in clipboard.WORLDS:
            with self.assertRaises(AssertionError, msg=world):
                clipboard.check(world, json.dumps(wanted[other[world]], ensure_ascii=False), profile)

if __name__ == "__main__":
    unittest.main()
