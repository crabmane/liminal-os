import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import second_machine_compare as compare


def write(path, members, level=9):
    with ZipFile(path, "w") as archive:
        for name, data, method in members:
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.compress_type = method
            info.external_attr = 0o644 << 16
            archive.writestr(info, data, compresslevel=level if method == ZIP_DEFLATED else None)


class SecondMachineCompare(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_describe_is_one_line_of_plain_facts(self):
        printed = subprocess.run([sys.executable, str(Path(compare.__file__)), "--describe"], capture_output=True, text=True, check=True).stdout
        self.assertEqual(printed.count("\n"), 1)
        facts = json.loads(printed)
        self.assertEqual(sorted(facts), ["compression library", "processor", "python", "system", "temporary folder"])
        self.assertIn(" on ", facts["temporary folder"])
        self.assertTrue(all(isinstance(value, str) and value for value in facts.values()))

    def test_changed_file_is_named(self):
        write(self.dir / "a.zip", [("app.bin", b"one" * 400, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)])
        write(self.dir / "b.zip", [("app.bin", b"two" * 400, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)])
        self.assertEqual(compare.difference(self.dir / "a.zip", self.dir / "b.zip"), "the files inside differ: app.bin")

    def test_other_order_is_said(self):
        write(self.dir / "a.zip", [("one", b"1", ZIP_STORED), ("two", b"2", ZIP_STORED)])
        write(self.dir / "b.zip", [("two", b"2", ZIP_STORED), ("one", b"1", ZIP_STORED)])
        self.assertEqual(compare.difference(self.dir / "a.zip", self.dir / "b.zip"), "the same members in another order")

    def test_same_files_compressed_differently_is_said(self):
        text = b"".join(bytes([value % 7, value % 11, value % 13]) for value in range(9000))
        write(self.dir / "a.zip", [("app.bin", text, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)], level=9)
        write(self.dir / "b.zip", [("app.bin", text, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)], level=1)
        self.assertEqual(compare.difference(self.dir / "a.zip", self.dir / "b.zip"),
                         "the files inside are the same; 1 of 2 members were compressed to another length")

    def test_signed_list_order_and_text_lines_are_shown(self):
        def resources(names):
            body = "".join(f"<key>{name}</key><dict><key>hash2</key><data>AAAA</data></dict>" for name in names)
            return ("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<plist version=\"1.0\">\n<dict>\n<key>files2</key>\n<dict>\n"
                    + body.replace("</dict><key>", "</dict>\n<key>") + "\n</dict>\n</dict>\n</plist>\n").encode("utf-8")
        seal = "Some.app/Contents/_CodeSignature/CodeResources"
        write(self.dir / "a.zip", [("Some.app/Contents/MacOS/Some", b"\xfe\xed" * 9, ZIP_STORED), (seal, resources(["Resources/a.icns", "Resources/b.pck"]), ZIP_STORED)])
        write(self.dir / "b.zip", [("Some.app/Contents/MacOS/Some", b"\xfe\xee" * 9, ZIP_STORED), (seal, resources(["Resources/b.pck", "Resources/a.icns"]), ZIP_STORED)])
        self.assertEqual(compare.signed_list(self.dir / "a.zip"), ["Resources/a.icns", "Resources/b.pck"])
        self.assertEqual(compare.signed_list(self.dir / "b.zip"), ["Resources/b.pck", "Resources/a.icns"])
        lines = compare.text_differences(self.dir / "a.zip", self.dir / "b.zip")
        self.assertTrue(lines and all(line.startswith(f"SECOND_MACHINE_DIFF {seal}: ") for line in lines))
        self.assertTrue(any("Resources/a.icns" in line for line in lines))
        self.assertEqual(compare.text_differences(self.dir / "a.zip", self.dir / "a.zip"), [])

    def test_needs_the_first_machine(self):
        result = subprocess.run([sys.executable, str(Path(compare.__file__)), sys.executable, str(self.dir)], capture_output=True, text=True,
                                env={"PATH": "/usr/bin:/bin"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("FIRST_MACHINE does not hold", result.stderr)

    def test_same_system_is_refused(self):
        result = subprocess.run([sys.executable, str(Path(compare.__file__)), sys.executable, str(self.dir)], capture_output=True, text=True,
                                env={"PATH": "/usr/bin:/bin", "FIRST_MACHINE": json.dumps(compare.describe())})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("shows nothing about a second machine", result.stderr)


if __name__ == "__main__":
    unittest.main()
