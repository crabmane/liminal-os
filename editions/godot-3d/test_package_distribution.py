import hashlib
from pathlib import Path
import stat
import tempfile
import struct
import unittest
from zipfile import ZipFile, ZipInfo
from package_distribution import name, normalize, version, verify_preview

class DistributionTests(unittest.TestCase):
    def test_names(self):
        v=version()
        self.assertEqual(name("linux-x64",v),f"LIMINAL-OS-Godot-3D-{v}-linux-x64.zip")
        self.assertEqual(name("macos-universal",v),f"LIMINAL-OS-Godot-3D-{v}-macos-universal.zip")
        self.assertEqual(name("windows-x64",v),f"LIMINAL-OS-Godot-3D-{v}-windows-x64.zip")
        for target, invalid in [("../linux",v),("linux-x64","0.1.0\n"),("linux-x64","../0.1.0")]:
            with self.assertRaises(ValueError): name(target,invalid)

    def test_flat_zip_repro_permissions_and_no_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); src=root/"source"; src.mkdir()
            launcher=src/"Archive01.x86_64"; launcher.write_bytes(b"fixture")
            first, second=root/"first.zip",root/"second.zip"
            self.assertEqual(normalize("linux-x64",src,first),normalize("linux-x64",src,second))
            self.assertEqual(first.read_bytes(),second.read_bytes())
            with ZipFile(first) as archive:
                self.assertEqual(archive.namelist(),[launcher.name])
                self.assertEqual(stat.S_IMODE(archive.getinfo(launcher.name).external_attr>>16),0o755)
            (src/"linked").symlink_to(launcher)
            with self.assertRaises(ValueError): normalize("linux-x64",src,root/"refused.zip")

    def test_architecture_checked(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); src=root/"source"; src.mkdir()
            header=bytearray(64);header[:6]=b"\x7fELF\x02\x01"
            struct.pack_into("<H",header,18,0x3e)
            (src/"Archive01.x86_64").write_bytes(header)
            archive=root/"valid.zip";normalize("linux-x64",src,archive)
            verify_preview(archive,"linux-x64",version())
            struct.pack_into("<H",header,18,0xb7)
            (src/"Archive01.x86_64").write_bytes(header)
            broken=root/"wrong.zip";normalize("linux-x64",src,broken)
            with self.assertRaises(ValueError): verify_preview(broken,"linux-x64",version())

    def test_macos_repack_and_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); src=root/"source"; src.mkdir(); original=src/"Archive01.zip"
            binary="Archive01.app/Contents/MacOS/Archive01"
            with ZipFile(original,"w") as archive:
                info=ZipInfo(binary);info.create_system=3;info.external_attr=(stat.S_IFREG|0o755)<<16
                archive.writestr(info,b"fixture")
            first,second=root/"one.zip",root/"two.zip"
            self.assertEqual(normalize("macos-universal",src,first),normalize("macos-universal",src,second))
            self.assertEqual(first.read_bytes(),second.read_bytes())
            with ZipFile(original,"a") as archive: archive.writestr("Archive01.app/../bad",b"no")
            with self.assertRaises(ValueError): normalize("macos-universal",src,root/"refused.zip")

if __name__=="__main__": unittest.main()
