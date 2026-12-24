import ctypes.wintypes
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_clipboard as clipboard
import packaged_keys_macos
import packaged_keys_windows
import paste_elsewhere as other

TEXT = json.dumps({"title": "Zoë “ñ” 潮", "rows": [1, 2]}, ensure_ascii=False, indent="\t")


class Pretend(other.Editor):
    """An editor that does with the file what the test says."""
    name = "Pretend"

    def __init__(self, writes, early=None, shows=True):
        super().__init__(None)
        self.writes, self.early, self.shows, self.told = writes, early, shows, []

    def open(self, path):
        self.path = path
        self.told.append(("open", path.read_bytes()))
        if self.early is not None:
            path.write_bytes(self.early)

    def window(self, path):
        return "window" if self.shows else None

    def keys(self, window, what):
        self.told.append(what)
        if what == "save" and self.writes is not None:
            self.path.write_bytes(self.writes)

    def close(self, window):
        self.told.append("close")

    def end(self):
        self.told.append("end")


class PasteElsewhere(unittest.TestCase):
    def paste(self, editor):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(other.time, "sleep"), \
                mock.patch.object(other, "OPENING", 0.05), mock.patch.object(other, "SAVING", 0.05):
            return editor.paste(folder)

    def test_an_empty_file_is_opened_pasted_into_saved_and_read(self):
        editor = Pretend(TEXT.encode())
        self.assertEqual(self.paste(editor), TEXT)
        self.assertEqual(editor.told, [("open", b""), "paste", "save", "close", "end"])

    def test_what_did_not_happen_is_a_fault_of_the_rehearsal_and_the_editor_is_ended(self):
        for editor, words in ((Pretend(None), "saved nothing"), (Pretend(b""), "saved nothing"), (Pretend(TEXT.encode(), shows=False), "no window"),
                              (Pretend(TEXT.encode(), early=b"kept from before"), "before anything was pasted")):
            with self.assertRaisesRegex(other.NotPasted, words):
                self.paste(editor)
            self.assertEqual(editor.told[-1], "end")

    def test_a_file_with_only_its_first_mark_is_not_a_save(self):
        editor = Pretend(b"\xef\xbb\xbf")
        editor.blank = b"\xef\xbb\xbf"
        with self.assertRaisesRegex(other.NotPasted, "saved nothing"):
            self.paste(editor)

    def copied(self, texts, keeps, **how):
        """One use of `copied`, with a clipboard that says these texts in turn. Returns what the editor was told and how often it was asked inside."""
        editor = Pretend(None, **how)
        desk = SimpleNamespace(name="pretend", keeps=keeps, empty=lambda: editor.told.append("empty"), text=lambda: texts.pop(0) if len(texts) > 1 else texts[0])
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(other.time, "sleep"), mock.patch.object(other, "OPENING", 0.05), \
                mock.patch.object(other, "SAVING", 0.05), mock.patch.dict(other.EDITORS, {"pretend": lambda given: editor}):
            try:
                with other.copied(desk, folder, TEXT) as name:
                    self.assertEqual(name, "Pretend")
                    editor.told.append("the app runs")
            finally:
                self.last = editor.told
        return editor.told

    def test_a_file_with_the_text_is_opened_chosen_whole_and_copied(self):
        there = [("open", TEXT.encode()), "all", "copy"]
        self.assertEqual(self.copied([None, None, TEXT.replace("\n", "\r\n")], keeps=True), ["empty", *there, "close", "the app runs", "end"])
        # On a bare X server the text goes with the program, so it is ended only after the app.
        self.assertEqual(self.copied([None, TEXT], keeps=False), ["empty", *there, "the app runs", "end"])

    def test_a_clipboard_that_was_not_filled_or_did_not_last_is_told_before_the_app_starts(self):
        for texts, keeps, how, words in ((["old"], True, {}, "held text before"), ([None], True, {}, "After Pretend's Copy"), ([None, TEXT[:-1]], False, {}, "After Pretend's Copy"),
                                         ([None, TEXT + "\n"], True, {}, "After Pretend's Copy"), ([None, TEXT, None], True, {}, "With Pretend closed"),
                                         ([None, TEXT], True, {"shows": False}, "no window"), ([None, TEXT], True, {"early": b"less"}, None)):
            if words is None:  # An editor that had already changed the file when it was read is caught by the clipboard or by the file.
                words = "only to copy from"
            with self.assertRaisesRegex(other.NotPasted, words):
                self.copied(texts, keeps, **how)
            self.assertNotIn("the app runs", self.last)
            if texts != ["old"]:
                self.assertEqual(self.last[-1], "end")

    def test_notepads_file_has_its_mark_before_the_text(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "x"
            other.Notepad(None).make(path, "é")
            self.assertEqual(path.read_bytes(), "\ufeffé".encode())
            other.Notepad(None).make(path)
            self.assertEqual(path.read_bytes(), "\ufeff".encode())

    def test_the_mark_and_the_line_ends_are_the_editors_and_every_letter_is_the_apps(self):
        for raw in (TEXT.encode(), TEXT.encode("utf-8-sig"), TEXT.replace("\n", "\r\n").encode(), (TEXT + "\n").encode()):
            self.assertTrue(other.same(other.plain(raw), TEXT), raw[:20])
            self.assertTrue(other.same(other.plain(raw), TEXT.replace("\n", "\r\n")), raw[:20])
        for wrong in (TEXT[:-1], TEXT + "\n\n", TEXT + TEXT, "\n" + TEXT, TEXT.replace("ë", "e"), TEXT.replace("“", '"'), TEXT.replace("\t", "    "), TEXT.replace("\n", ""), ""):
            self.assertFalse(other.same(wrong, TEXT), wrong[:30])
        with self.assertRaises(UnicodeDecodeError):
            other.plain("Zoë".encode("latin-1"))

    def test_each_desk_has_an_editor_and_it_says_when_the_paste_comes(self):
        self.assertEqual({desk.name for desk in clipboard.DESKS.values()}, set(other.EDITORS))
        self.assertEqual(other.EDITORS, {"linux": other.Leaf, "windows": other.Notepad, "macos": other.TextEdit})
        self.assertEqual({desk.name: bool(desk.keeps) for desk in clipboard.DESKS.values()}, {"linux": False, "windows": True, "macos": True})
        source = Path(clipboard.__file__).read_text(encoding="utf-8")
        closes = source.index("            close(process, window)\n            if not placed():")
        self.assertLess(source.index("if not desk.keeps:\n                paste(world, text, process)"), closes)
        self.assertLess(closes, source.index("if desk.keeps:\n                paste(world, text)"))
        self.assertIn("check(world, got, profile)", source)

    def test_linux_presses_the_editors_keys_in_its_own_window(self):
        asked = []
        editor = other.Leaf(SimpleNamespace(tool=lambda *words: asked.append(words)))
        with mock.patch.object(other.time, "sleep"):
            for what in ("paste", "save", "all", "copy", "close"):
                editor.keys("77", what)
        self.assertEqual(asked, [words for letter in "vsacq" for words in (("windowfocus", "--sync", "77"), ("key", "--clearmodifiers", f"ctrl+{letter}"))])
        with mock.patch.object(other.shutil, "which", return_value=None), self.assertRaisesRegex(other.NotPasted, "not on the path"):
            editor.open(Path("x"))
        editor.process = SimpleNamespace(poll=lambda: 1, returncode=1)
        with self.assertRaisesRegex(other.NotPasted, "ended by itself with 1"):
            editor.window(None)

    def test_windows_finds_notepad_by_the_files_name_and_holds_control_around_the_letter(self):
        sent, titles = [], [(1, "LIMINAL OS Godot"), (2, "Program Manager"), (3, "liminal-paste.txt - Notepad")]
        keys = SimpleNamespace(windows_of=lambda pid: titles if pid is None else [], MODIFIERS=packaged_keys_windows.MODIFIERS,
                               held_now=lambda: [], send=lambda events: sent.append(events) or True)
        given = []
        editor = other.Notepad(SimpleNamespace(keys=keys, attend=lambda process, window: given.append(window)))
        self.assertEqual(editor.window(None), 3)
        titles.pop()
        self.assertIsNone(editor.window(None))
        for what in ("paste", "save", "all", "copy"):
            editor.keys(3, what)
        self.assertEqual(sent, [[(0x11, False), (ord(letter), False), (ord(letter), True), (0x11, True)] for letter in "VSAC"])
        self.assertEqual(given, [3, 3, 3, 3])
        keys.held_now = lambda: ["Alt"]
        with self.assertRaisesRegex(other.NotPasted, "Held"):
            editor.keys(3, "paste")
        keys.held_now, keys.send = (lambda: []), (lambda events: False)
        with self.assertRaisesRegex(other.NotPasted, "refused"):
            editor.keys(3, "paste")
        self.assertEqual(editor.blank, "\ufeff".encode())  # The mark alone: Notepad then keeps the file as UTF-8.

    def test_windows_lists_one_process_or_all_and_only_what_is_visible(self):
        owners = {10: 5, 11: 6, 12: 5}

        def owner(window, number):
            number._obj.value = owners[window]

        keys = packaged_keys_windows
        parts = {"wintypes": ctypes.wintypes, "VISITOR": lambda visit: visit, "EnumWindows": lambda visit, _: [visit(window, 0) for window in owners],
                 "GetWindowThreadProcessId": owner, "IsWindowVisible": lambda window: window != 12, "window_text": str}
        with mock.patch.multiple(keys, create=True, **parts):
            self.assertEqual(keys.windows_of(5), [(10, "10")])
            self.assertEqual(keys.windows_of(None), [(10, "10"), (11, "11")])

    def test_a_mac_uses_textedit_only_where_it_was_not_open_and_sends_keys_only_to_it(self):
        answers, pressed, ran = ["", "812"], [], []
        keys = SimpleNamespace(osascript=lambda *lines: (0, answers[0], "") if answers[0] else (1, "", "none"), windows_of=lambda pid: ("liminal-paste.txt", ""))
        desk = SimpleNamespace(keys=keys, attend=lambda process, window: pressed.append(process.pid), send=lambda process, command: pressed.append((process.pid, command)))
        editor = other.TextEdit(desk)
        editor.run = lambda *command: ran.append(command)
        self.assertIsNone(editor.window(None))
        editor.open(Path("/x/liminal-paste.txt"))
        self.assertEqual(ran, [("/usr/bin/open", "-F", "-a", "TextEdit", "/x/liminal-paste.txt")])
        answers.pop(0)
        self.assertEqual(editor.window(None), 812)
        editor.keys(812, "paste")
        editor.keys(812, "save")
        # On Apple's list of key places, V is 9, S is 1, A is 0 and C is 8.
        self.assertEqual(pressed, [812, (812, "key code 9 using {command down}"), 812, (812, "key code 1 using {command down}")])
        self.assertEqual((editor.KEYS["all"], editor.KEYS["copy"]), ("key code 0 using {command down}", "key code 8 using {command down}"))
        self.assertEqual(editor.KEYS["close"], packaged_keys_macos.QUIT)
        with self.assertRaisesRegex(other.NotPasted, "already open"):
            editor.open(Path("/x/liminal-paste.txt"))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / other.NAME
            editor.make(path)
            self.assertEqual((path.read_bytes(), ran[-1][:3]), (b"", ("/usr/bin/xattr", "-w", "com.apple.TextEncoding")))
            self.assertTrue(ran[-1][3].startswith("utf-8;"))
            editor.make(path, "é")
            self.assertEqual(path.read_bytes(), "é".encode())


if __name__ == "__main__":
    unittest.main()
