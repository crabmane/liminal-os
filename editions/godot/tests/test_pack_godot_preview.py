import os
from pathlib import Path
import stat
import tempfile
import unittest
from zipfile import ZipFile

from pack_godot_preview import STAMP, package, release_package
from distribution_notices import notice_bytes, verify_notices
from export_twice_compare import verify_editor_only_boundary


class PackTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / "export"
        self.source.mkdir()
        self.launcher = self.source / "LiminalOS.x86_64"
        self.launcher.write_bytes(b"launcher fixture")
        (self.source / "LiminalOS.pck").write_bytes(b"data fixture")
        self.output = self.root / "result.zip"

    def test_output_ignores_source_timestamps_and_modes(self):
        original = package(self.source, self.launcher.name, self.output)
        self.launcher.chmod(0o600)
        os.utime(self.launcher, (1_700_000_000, 1_700_000_000))
        self.assertEqual(original, package(self.source, self.launcher.name, self.output))
        with ZipFile(self.output) as archive:
            self.assertEqual(archive.namelist(), ["LiminalOS.pck", self.launcher.name])
            self.assertEqual(archive.read(self.launcher.name), self.launcher.read_bytes())
            for member in archive.infolist():
                self.assertEqual(member.date_time, STAMP)
                expected = 0o755 if member.filename == self.launcher.name else 0o644
                self.assertEqual(stat.S_IMODE(member.external_attr >> 16), expected)

    def test_release_pack_includes_notices_and_preserves_original_bytes(self):
        digest = release_package(self.source, self.launcher.name, self.output)
        self.assertEqual(digest, release_package(self.source, self.launcher.name, self.output))
        with ZipFile(self.output) as archive:
            verify_notices(archive)
            self.assertEqual(archive.read(self.launcher.name), self.launcher.read_bytes())
            self.assertEqual(archive.read("LiminalOS.pck"), b"data fixture")
            self.assertEqual(set(archive.namelist()), {self.launcher.name, "LiminalOS.pck", *notice_bytes()})
        old = self.output.read_bytes()
        (self.source / "godot-license.txt").write_bytes(b"collision")
        with self.assertRaisesRegex(ValueError, "conflicting notice"):
            release_package(self.source, self.launcher.name, self.output)
        self.assertEqual(old, self.output.read_bytes())

    def test_rejects_nested_entries_and_preserves_output(self):
        self.output.write_bytes(b"old")
        (self.source / "nested").mkdir()
        with self.assertRaises(ValueError):
            package(self.source, self.launcher.name, self.output)
        self.assertEqual(self.output.read_bytes(), b"old")

    def test_rejects_symlink_and_missing_launcher(self):
        self.launcher.unlink()
        with self.assertRaises(ValueError):
            package(self.source, self.launcher.name, self.output)
        if hasattr(os, "symlink"):
            self.launcher.symlink_to("LiminalOS.pck")
            with self.assertRaises(ValueError):
                package(self.source, self.launcher.name, self.output)
        self.assertFalse(self.output.exists())


    def test_every_preset_excludes_only_editor_hook_directory(self):
        project = Path(__file__).resolve().parents[1]
        filters = [line.split('"')[1].split(",")
                   for line in (project / "export_presets.cfg").read_text().splitlines()
                   if line.startswith("exclude_filter=")]
        self.assertEqual(len(filters), 4)
        for entries in filters:
            self.assertEqual([x for x in entries if x.startswith("addons/")],
                             ["addons/sealed_export/*"])
            self.assertIn("tests/dream_radio.gd", entries)

    def test_actual_export_resource_boundary_checker_is_fail_closed(self):
        def write(names):
            with ZipFile(self.output, "w") as archive:
                for name, data in names:
                    archive.writestr(name, data)
        sealed = [(".godot/extension_list.cfg", b"\n"), ("src/station.gdc", b"fixture")]
        write(sealed)
        verify_editor_only_boundary(self.output)
        for path in ("addons/sealed_export/seal.gdc", "addons/sealed_export/plugin.cfg",
                     "addons/sealed_export", "ADDONS/SEALED_EXPORT/plugin.gd.remap"):
            with self.subTest(path=path):
                write(sealed + [(path, b"unexpected editor source")])
                with self.assertRaisesRegex(ValueError, "Editor-only"):
                    verify_editor_only_boundary(self.output)
        for entries in (sealed[1:], [(".godot/extension_list.cfg", b"res://unwanted.gdextension\n")]):
            write(entries)
            with self.assertRaisesRegex(ValueError, "empty native extension list"):
                verify_editor_only_boundary(self.output)


if __name__ == "__main__":
    unittest.main()
