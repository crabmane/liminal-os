import json
import os
from pathlib import Path
import struct
import sys
import unittest
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_keys_windows as keys

FIXTURE = json.loads((Path(__file__).resolve().parent / "fixtures" / "packaged-keys.json").read_text(encoding="utf-8"))


def chunks(data):
    """The chunks of a PNG file as (kind, body), with every length and checksum checked."""
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    at, found = 8, []
    while at < len(data):
        size, kind = struct.unpack(">I4s", data[at:at + 8])
        body = data[at + 8:at + 8 + size]
        assert len(body) == size
        assert struct.unpack(">I", data[at + 8 + size:at + 12 + size])[0] == zlib.crc32(kind + body)
        found.append((kind, body))
        at += 12 + size
    return found


class PackagedKeysWindows(unittest.TestCase):
    def test_every_key_of_the_fixture_can_be_pressed(self):
        for step in FIXTURE["first"] + FIXTURE["restart"]:
            events = keys.presses(step["key"])
            # Every key that goes down comes up again, and the named key is pressed inside its modifiers.
            self.assertEqual(sorted(code for code, up in events if not up), sorted(code for code, up in events if up), step["key"])
            self.assertEqual(len(events) % 2, 0)

    def test_a_plain_key_is_one_press_and_one_release(self):
        self.assertEqual(keys.presses("F6"), [(0x75, False), (0x75, True)])
        self.assertEqual(keys.presses("Return"), [(0x0D, False), (0x0D, True)])
        self.assertEqual(keys.presses("Tab"), [(0x09, False), (0x09, True)])

    def test_shift_is_held_around_the_key_and_let_go_after(self):
        self.assertEqual(keys.presses("shift+Tab"), [(0x10, False), (0x09, False), (0x09, True), (0x10, True)])

    def test_arrow_keys_are_the_ones_beside_the_letters(self):
        for name, code in (("Left", 0x25), ("Up", 0x26), ("Right", 0x27), ("Down", 0x28)):
            self.assertEqual(keys.presses(name), [(code, False), (code, True)])
            self.assertIn(code, keys.EXTENDED)
        for name in ("F6", "Tab", "Return"):
            self.assertNotIn(keys.KEYS[name], keys.EXTENDED)

    def test_a_key_or_modifier_it_does_not_know_is_refused(self):
        for name in ("F13", "alt+F6", "ctrl+shift+Tab", "shift+", "", "tab"):
            with self.assertRaises(ValueError, msg=name):
                keys.presses(name)

    def test_rgb_turns_each_pixel_round_and_keeps_the_rows(self):
        # Two rows of three pixels, as Windows gives them: blue, green, red, unused.
        frame = bytes([1, 2, 3, 0, 4, 5, 6, 0, 7, 8, 9, 0,
                       11, 12, 13, 0, 14, 15, 16, 0, 17, 18, 19, 0])
        self.assertEqual(keys.rgb(frame, 3, 2), (3, 2, bytes([3, 2, 1, 6, 5, 4, 9, 8, 7, 13, 12, 11, 16, 15, 14, 19, 18, 17])))

    def test_rgb_can_keep_every_second_pixel_each_way(self):
        frame = bytes(value for pixel in range(15) for value in (pixel, 100 + pixel, 200 + pixel, 0))  # 5 wide, 3 tall
        wide, tall, data = keys.rgb(frame, 5, 3, every=2)
        self.assertEqual((wide, tall), (3, 2))
        self.assertEqual(data, bytes(value for pixel in (0, 2, 4, 10, 12, 14) for value in (200 + pixel, 100 + pixel, pixel)))

    def test_coarse_keeps_the_top_three_bits_of_each_color(self):
        self.assertEqual(keys.rgb(bytes([0xFF, 0x1F, 0x21, 0]), 1, 1, coarse=True), (1, 1, bytes([0x20, 0x00, 0xE0])))

    def test_png_holds_the_size_and_the_rows(self):
        data = bytes(range(18))  # 3 wide, 2 tall
        found = chunks(keys.png(3, 2, data))
        self.assertEqual([kind for kind, _ in found], [b"IHDR", b"IDAT", b"IEND"])
        self.assertEqual(struct.unpack(">IIBBBBB", found[0][1]), (3, 2, 8, 2, 0, 0, 0))
        self.assertEqual(zlib.decompress(found[1][1]), b"\x00" + data[:9] + b"\x00" + data[9:])

    def test_png_refuses_bytes_that_do_not_fit_the_size(self):
        with self.assertRaises(AssertionError):
            keys.png(3, 2, bytes(17))

    def test_it_only_starts_on_a_windows_desktop_named_disposable(self):
        self.assertIsNone(keys.refusal("nt", "1", [__file__]))
        for system, switch, arguments in (("posix", "1", [__file__]), ("nt", None, [__file__]), ("nt", "0", [__file__]),
                                          ("nt", "", [__file__]), ("nt", "1", []), ("nt", "1", [__file__, __file__]),
                                          ("nt", "1", [__file__ + ".missing"])):
            self.assertIn("disposable Windows desktop", keys.refusal(system, switch, arguments), (system, switch, arguments))

    def test_main_stops_before_anything_starts_when_refused(self):
        argv, switch = sys.argv, os.environ.pop("LIMINAL_DISPOSABLE_DESKTOP", None)
        try:
            sys.argv = ["packaged_keys_windows.py", __file__]
            with self.assertRaises(SystemExit) as stopped:
                keys.main()
            self.assertIn("disposable Windows desktop", str(stopped.exception))
        finally:
            sys.argv = argv
            if switch is not None:
                os.environ["LIMINAL_DISPOSABLE_DESKTOP"] = switch


if __name__ == "__main__":
    unittest.main()
