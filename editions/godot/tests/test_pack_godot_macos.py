from pathlib import Path
import stat
import tempfile
import unittest
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from pack_godot_macos import package
from pack_godot_preview import STAMP

APP = "LIMINAL OS.app/"


def member(name, mode, when=(2026, 12, 19, 10, 0, 0), compression=ZIP_DEFLATED, extra=b""):
    info = ZipInfo(name, when)
    info.create_system = 3
    info.external_attr = mode << 16
    info.compress_type = compression
    info.extra = extra
    return info


class PackMacTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.output = self.root / "result.zip"

    def archive(self, name, rows, comment=b""):
        path = self.root / name
        with ZipFile(path, "w") as archive:
            archive.comment = comment
            for info, data in rows:
                archive.writestr(info, data)
        return path

    def rows(self, when=(2026, 12, 19, 10, 0, 0), extra=b""):
        return [(member(APP, stat.S_IFDIR | 0o755, when, ZIP_STORED), b""),
                (member(APP + "Contents/MacOS/LiminalOS", stat.S_IFREG | 0o755, when, extra=extra), b"launcher fixture" * 64),
                (member(APP + "Contents/Info.plist", stat.S_IFREG | 0o644, when, ZIP_STORED), b"<plist/>"),
                (member(APP + "Contents/Frameworks/Current", stat.S_IFLNK | 0o777, when, ZIP_STORED), b"../MacOS")]

    def test_two_exports_at_different_times_give_one_archive(self):
        early = self.archive("early.zip", self.rows())
        # A later export: other times, a comment and extra data that holds a time.
        late = self.archive("late.zip", self.rows((2027, 1, 2, 3, 4, 6), b"UT\x05\x00\x01\x00\x00\x00\x00"), b"exported later")
        self.assertNotEqual(early.read_bytes(), late.read_bytes())
        digest, counted = package(early, self.output)
        first = self.output.read_bytes()
        self.assertEqual(digest, package(late, self.output)[0])
        self.assertEqual(first, self.output.read_bytes())
        self.assertEqual(counted, {"members": 4, "directories": 1, "links": 1, "executable files": 1, "members that had extra data": 0})

    def test_shuffled_exports_normalize_to_one_archive(self):
        rows = self.rows()
        left = self.archive("left.zip", rows)
        right = self.archive("right.zip", list(reversed(rows)))
        self.assertNotEqual(left.read_bytes(), right.read_bytes())
        digest, _ = package(left, self.output)
        normalized = self.output.read_bytes()
        self.assertEqual(digest, package(right, self.output)[0])
        self.assertEqual(normalized, self.output.read_bytes())

    def test_members_keep_permissions_links_and_bytes(self):
        rows = sorted(self.rows(), key=lambda row: row[0].filename)
        package(self.archive("source.zip", list(reversed(rows))), self.output)
        with ZipFile(self.output) as archive:
            self.assertEqual(archive.comment, b"")
            self.assertEqual([info.filename for info in archive.infolist()], [info.filename for info, _ in rows])
            for info, (original, data) in zip(archive.infolist(), rows):
                self.assertEqual(info.date_time, STAMP)
                self.assertEqual((info.external_attr, info.create_system, info.compress_type, info.extra), (original.external_attr, 3, original.compress_type, b""))
                self.assertEqual(archive.read(info), data)
            link = archive.getinfo(APP + "Contents/Frameworks/Current")
            self.assertTrue(stat.S_ISLNK(link.external_attr >> 16))
            self.assertEqual(stat.S_IMODE(archive.getinfo(APP + "Contents/MacOS/LiminalOS").external_attr >> 16), 0o755)

    def test_refuses_names_and_links_that_leave_the_app_and_keeps_the_old_output(self):
        self.output.write_bytes(b"old")
        bad = {"up": (member(APP + "../outside", stat.S_IFREG | 0o644), b"x"),
               "absolute": (member("/" + APP + "file", stat.S_IFREG | 0o644), b"x"),
               "second root": (member("Other.app/file", stat.S_IFREG | 0o644), b"x"),
               "loose file": (member("README", stat.S_IFREG | 0o644), b"x"),
               "link out": (member(APP + "Contents/escape", stat.S_IFLNK | 0o777, compression=ZIP_STORED), b"../../outside"),
               "link absolute": (member(APP + "Contents/root", stat.S_IFLNK | 0o777, compression=ZIP_STORED), b"/etc"),
               "directory with data": (member(APP + "Contents/Full/", stat.S_IFDIR | 0o755, compression=ZIP_STORED), b"x")}
        for label, row in bad.items():
            with self.subTest(label), self.assertRaises(ValueError):
                package(self.archive(label.replace(" ", "-") + ".zip", self.rows() + [row]), self.output)
        with self.assertRaises(ValueError):
            package(self.archive("empty.zip", []), self.output)
        with self.assertRaises(ValueError):
            package(self.output, self.output)
        self.assertEqual(self.output.read_bytes(), b"old")


if __name__ == "__main__":
    unittest.main()
