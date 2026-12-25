import hashlib
import stat
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile, ZipInfo
from verify_distribution_native import bounded_members, copy_exact, native_target


class NativeDistributionTests(unittest.TestCase):
    def test_platform(self):
        for system, machine, expected in [
            ("Darwin", "arm64", "macos-universal"),
            ("Darwin", "x86_64", "macos-universal"),
            ("Windows", "AMD64", "windows-x64"),
            ("Linux", "x86_64", "linux-x64"),
        ]:
            self.assertEqual(native_target(system, machine), expected)
        for system, machine in [("Linux", "aarch64"), ("Windows", "ARM64"), ("FreeBSD", "x86_64")]:
            with self.assertRaises(ValueError):
                native_target(system, machine)

    def test_expected_digest_and_no_link(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source.zip"
            source.write_bytes(b"fixture")
            digest = hashlib.sha256(b"fixture").hexdigest()
            dest = root / "copy.zip"
            self.assertEqual(copy_exact(source, dest, digest), 7)
            self.assertEqual(dest.read_bytes(), source.read_bytes())
            with self.assertRaises(ValueError):
                copy_exact(source, root / "wrong.zip", "0"*64)
            with self.assertRaises(ValueError):
                copy_exact(source, root / "malformed.zip", "not a checksum")
            if hasattr(Path, "symlink_to"):
                try:
                    (root / "link.zip").symlink_to(source)
                except OSError:
                    return
                with self.assertRaises(ValueError):
                    copy_exact(root / "link.zip", root / "linked-copy.zip", digest)

    def test_adversarial_members(self):
        fixtures = [
            [("../a", 0o644)],
            [("a\\b", 0o644)],
            [("C:/a", 0o644)],
            [("AUX.txt", 0o644)],
            [("a.", 0o644)],
            [("Same", 0o644), ("same", 0o644)],
            [("Root/a", 0o644), ("root/b", 0o644)],
            [("dir", 0o644), ("dir/b", 0o644)],
            [("a", 0o4755)],
        ]
        with tempfile.TemporaryDirectory() as tmp:
            for index, fixture in enumerate(fixtures):
                with self.subTest(fixture=fixture):
                    path = Path(tmp) / f"{index}.zip"
                    with ZipFile(path, "w") as archive:
                        for name, mode in fixture:
                            info = ZipInfo(name)
                            info.create_system = 3
                            info.external_attr = (stat.S_IFREG | mode) << 16
                            archive.writestr(info, b"fixture")
                    with ZipFile(path) as archive, self.assertRaises(ValueError):
                        bounded_members(archive)


if __name__ == "__main__":
    unittest.main()
