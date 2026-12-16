import hashlib
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile, ZipInfo

from verify_godot_release import EXPECTED, MANIFEST, verify


class ReleaseVerificationTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.manifest = self.root / MANIFEST
        self.lines = []
        for name in sorted(EXPECTED):
            with ZipFile(self.root / name, "w") as archive:
                archive.writestr(ZipInfo("fixture.txt"), name.encode("ascii"))
            digest = hashlib.sha256((self.root / name).read_bytes()).hexdigest()
            self.lines.append(f"{digest}  {name}\n")
        self.manifest.write_text("".join(self.lines), encoding="ascii")

    def test_valid_exports(self):
        (self.root / "staging").mkdir()
        verify(self.root)

    def test_missing_archive(self):
        (self.root / min(EXPECTED)).unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            verify(self.root)

    def test_extra_archive(self):
        (self.root / "unapproved.zip").write_bytes(b"extra")
        with self.assertRaisesRegex(ValueError, "extra"):
            verify(self.root)

    def test_checksum_mismatch(self):
        (self.root / min(EXPECTED)).write_bytes(b"modified")
        with self.assertRaisesRegex(ValueError, "mismatch"):
            verify(self.root)

    def test_duplicate_missing_unexpected_and_malformed_entries(self):
        for lines in [self.lines + [self.lines[0]], self.lines[:-1],
                      self.lines + ["a" * 64 + "  unrelated.zip\n"],
                      self.lines + ["a" * 64 + "  ../escaping.zip\n"],
                      self.lines + ["invalid checksum\n"]]:
            with self.subTest(last=lines[-1]):
                self.manifest.write_text("".join(lines), encoding="ascii")
                with self.assertRaises(ValueError):
                    verify(self.root)

    def test_oversized_checksum_text(self):
        self.manifest.write_bytes(b"a" * 4097)
        with self.assertRaisesRegex(ValueError, "4 KiB"):
            verify(self.root)

    def test_symlinked_archive_and_directory(self):
        archive = self.root / min(EXPECTED)
        destination = self.root / "renamed"
        archive.rename(destination)
        try:
            archive.symlink_to(destination)
            alias = self.root / "alias"
            alias.symlink_to(self.root, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest("Symlinks are unavailable")
        for directory in (self.root, alias):
            with self.assertRaisesRegex(ValueError, "[Ss]ymlink"):
                verify(directory)

    def test_checksum_is_not_regular(self):
        self.manifest.unlink()
        self.manifest.mkdir()
        with self.assertRaisesRegex(ValueError, "Not a regular file"):
            verify(self.root)


if __name__ == "__main__":
    unittest.main()
