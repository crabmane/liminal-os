import contextlib
import io
import json
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_keys_macos as keys

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-keys.json").read_text(encoding="utf-8"))

REFUSED = "40:44: execution error: System Events got an error: osascript is not allowed assistive access. (-1728)"


class PackagedKeysMacOS(unittest.TestCase):
    def test_every_key_of_the_fixture_can_be_pressed(self):
        for step in FIXTURE["first"] + FIXTURE["restart"]:
            self.assertTrue(keys.press(step["key"]).startswith("key code "), step["key"])

    def test_a_plain_key_is_one_key_code_with_nothing_held(self):
        self.assertEqual(keys.press("F6"), "key code 97")
        self.assertEqual(keys.press("Return"), "key code 36")
        self.assertEqual(keys.press("Tab"), "key code 48")

    def test_shift_is_held_only_where_the_fixture_names_it(self):
        self.assertEqual(keys.press("shift+Tab"), "key code 48 using {shift down}")
        for step in FIXTURE["first"] + FIXTURE["restart"]:
            self.assertEqual("using" in keys.press(step["key"]), step["key"].startswith("shift+"), step["key"])

    def test_no_two_names_share_a_key(self):
        self.assertEqual(len(set(keys.KEYS.values())), len(keys.KEYS))
        self.assertNotIn(12, keys.KEYS.values())  # The Q of Command+Q is not a key of the journey.

    def test_a_key_or_modifier_it_does_not_know_is_refused(self):
        for name in ("F13", "alt+F6", "command+Tab", "ctrl+shift+Tab", "shift+", "", "tab"):
            with self.assertRaises(ValueError, msg=name):
                keys.press(name)

    def test_a_key_is_only_pressed_while_the_app_is_in_front(self):
        lines = keys.guarded(4321, keys.press("shift+Tab"))
        self.assertEqual(lines[0], 'tell application "System Events"')
        self.assertEqual(lines[-1], "end tell")
        # The check comes before the key, names this process and stops the script.
        self.assertEqual(lines[1], 'if (unix id of first process whose frontmost is true) is not 4321 then error "LIMINAL_NOT_FRONT"')
        self.assertEqual(lines[2:-1], ["key code 48 using {shift down}"])

    def test_the_guard_takes_only_a_whole_number_for_the_process(self):
        with self.assertRaises(ValueError):
            keys.guarded('1 then keystroke "x"\nif 1 is not 1', keys.QUIT)

    def test_quitting_is_command_and_the_q_key(self):
        self.assertEqual(keys.QUIT, "key code 12 using {command down}")

    def test_held_names_the_modifier_keys_that_are_down(self):
        self.assertEqual(keys.held(0), [])
        self.assertEqual(keys.held(0x100), [])  # Bits that are not modifier keys.
        self.assertEqual(keys.held(0x20000), ["Shift"])
        self.assertEqual(keys.held(0x20000 | 0x40000 | 0x80000 | 0x100000), ["Shift", "Control", "Option", "Command"])

    def test_only_refusals_on_end_say_that_the_mac_does_not_allow_it(self):
        now = [100.0]
        refusals = keys.Refusals(patience=20.0, clock=lambda: now[0])
        said = io.StringIO()
        with contextlib.redirect_stdout(said):
            self.assertFalse(refusals.last(REFUSED))  # One refusal decides nothing.
            now[0] = 119.9
            self.assertFalse(refusals.last(REFUSED))
            self.assertFalse(refusals.last(""))  # It answered, so the count starts again.
            now[0] = 130.0
            self.assertFalse(refusals.last(REFUSED))
            now[0] = 149.9
            self.assertFalse(refusals.last(REFUSED))
            now[0] = 150.0
            self.assertTrue(refusals.last(REFUSED))
        # A refusal that passed is named in the log, never kept quiet.
        self.assertEqual(said.getvalue(), "SYSTEM_EVENTS_REFUSED 2 asks in 19.9 s, then no longer\n")

    def test_another_complaint_is_not_a_refusal(self):
        now = [0.0]
        refusals = keys.Refusals(patience=1.0, clock=lambda: now[0])
        for now[0] in (0.0, 5.0, 50.0):
            self.assertFalse(refusals.last("osascript gave no answer in 30 seconds."))

    @unittest.skipIf(Path("/usr/bin/sips").exists(), "This machine has the picture tool.")
    def test_a_missing_picture_tool_gives_no_picture_and_no_error(self):
        self.assertFalse(keys.shrink(__file__, __file__ + ".missing.jpg"))
        self.assertFalse(Path(__file__ + ".missing.jpg").exists())

    def test_it_only_starts_on_a_macos_desktop_named_disposable(self):
        self.assertIsNone(keys.refusal("darwin", "1", [__file__]))
        for system, switch, arguments in (("linux", "1", [__file__]), ("win32", "1", [__file__]), ("darwin", None, [__file__]),
                                          ("darwin", "0", [__file__]), ("darwin", "", [__file__]), ("darwin", "1", []),
                                          ("darwin", "1", [__file__, __file__]), ("darwin", "1", [__file__ + ".missing"])):
            self.assertIn("disposable macOS desktop", keys.refusal(system, switch, arguments), (system, switch, arguments))

    def test_main_stops_before_anything_starts_when_refused(self):
        argv, switch = sys.argv, os.environ.pop("LIMINAL_DISPOSABLE_DESKTOP", None)
        try:
            sys.argv = ["packaged_keys_macos.py", __file__]
            with self.assertRaises(SystemExit) as stopped:
                keys.main()
            self.assertIn("disposable macOS desktop", str(stopped.exception))
        finally:
            sys.argv = argv
            if switch is not None:
                os.environ["LIMINAL_DISPOSABLE_DESKTOP"] = switch


if __name__ == "__main__":
    unittest.main()
