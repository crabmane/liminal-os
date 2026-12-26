"""Synthetic ZIP fixtures deliberately keep signed-looking bytes opaque."""
import importlib.util
from pathlib import Path
import stat
import struct
import tempfile
import unittest
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

spec = importlib.util.spec_from_file_location("normalizer", Path(__file__).parents[1] / "normalize-electron-macos.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
APP = mod.BUNDLE
CODE = APP + "/Contents/MacOS/Electron"
PLIST = APP + "/Contents/Info.plist"
LINK = APP + "/Contents/Frameworks/Example.framework/Versions/Current"
TARGET = APP + "/Contents/Frameworks/Example.framework/Versions/A/Example"
SIDE = "__MACOSX/" + APP + "/Contents/._Info.plist"
SIGNED = APP + "/Contents/_CodeSignature/CodeResources"
TIMES = struct.pack("<HHBI", 0x5455, 5, 1, 123)
OTHER = struct.pack("<HH3s", 0x4321, 3, b"abc")


def fixture(path, reverse=False, time=(2025, 1, 1, 12, 0, 0), extra=(), changes=None):
    rows = [
        (APP+"/", stat.S_IFDIR|0o755, b""),
        (CODE, stat.S_IFREG|0o755, b"opaque executable\x00"),
        (PLIST, stat.S_IFREG|0o644, b"opaque plist"),
        (SIGNED, stat.S_IFREG|0o644, b"opaque signed data"),
        (LINK, stat.S_IFLNK|0o777, b"A"),
        (TARGET, stat.S_IFREG|0o755, b"framework binary"),
        (SIDE, stat.S_IFREG|0o644, b"opaque AppleDouble\x00"),
    ]
    rows = [(n,m,(changes or {}).get(n,d)) for n,m,d in rows] + list(extra)
    with ZipFile(path, "w") as archive:
        archive.comment = b"preserve archive comment"
        for name, mode, data in reversed(rows) if reverse else rows:
            info = ZipInfo(name, time)
            info.create_system = 3
            info.external_attr = mode << 16 | (0x10 if name.endswith("/") else 0)
            info.internal_attr = 1
            info.compress_type = ZIP_STORED if name.endswith("/") else ZIP_DEFLATED
            info.extra = TIMES + OTHER
            info.comment = b"preserve member comment"
            archive.writestr(info, data)


class NormalizeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
    def tearDown(self):
        self.tmp.cleanup()
    def test_different_container_times_order_repeat_and_preserve_members(self):
        a,b,x,y = [self.root / name for name in ("a.zip","b.zip","x.zip","y.zip")]
        fixture(a)
        fixture(b,reverse=True,time=(2026,12,24,12,0,0))
        result = mod.normalize(a,x)
        other = mod.normalize(b,y)
        self.assertEqual(result, other)
        self.assertEqual(x.read_bytes(),y.read_bytes())
        with ZipFile(a) as original, ZipFile(x) as normalized:
            self.assertEqual(original.comment,normalized.comment)
            self.assertEqual(sorted(original.namelist()),normalized.namelist())
            for name in original.namelist():
                self.assertEqual(original.read(name),normalized.read(name))
                before, after = original.getinfo(name), normalized.getinfo(name)
                self.assertEqual(before.external_attr,after.external_attr)
                self.assertEqual(before.comment,after.comment)
                self.assertEqual(after.extra,OTHER)
                self.assertEqual(after.date_time,mod.STAMP)
    def test_changed_opaque_signed_or_appledouble_payload_stays_changed(self):
        a,x = self.root/"a.zip",self.root/"x.zip"
        fixture(a); mod.normalize(a,x)
        for i,name in enumerate((CODE,SIGNED,SIDE,LINK)):
            b,y = self.root/f"b{i}.zip",self.root/f"y{i}.zip"
            fixture(b,changes={name:b"B"})
            mod.normalize(b,y)
            self.assertNotEqual(x.read_bytes(),y.read_bytes())
            with ZipFile(y) as archive: self.assertEqual(archive.read(name),b"B")
    def test_rejects_external_duplicate_alias_special_and_symlink_parent(self):
        for i,row in enumerate([
            ("unrelated.txt",stat.S_IFREG|0o644,b"bad"),
            (APP+"/../bad",stat.S_IFREG|0o644,b"bad"),
            (PLIST.lower(),stat.S_IFREG|0o644,b"bad"),
            (APP+"/fifo",stat.S_IFIFO|0o600,b"bad"),
            (LINK+"/nested",stat.S_IFREG|0o644,b"bad"),
            (APP+"/absolute",stat.S_IFLNK|0o777,b"/private"),
            (APP+"/escape",stat.S_IFLNK|0o777,b"../outside"),
        ]):
            a,x=self.root/f"a{i}.zip",self.root/f"x{i}.zip"
            fixture(a,extra=[row])
            with self.assertRaises(ValueError): mod.normalize(a,x)
            self.assertFalse(x.exists())
    def test_symlink_chain_cannot_escape_or_cycle(self):
        for i, rows in enumerate((
            [(APP+"/Contents/alias",stat.S_IFLNK|0o777,b"../root"),
             (APP+"/Contents/chain",stat.S_IFLNK|0o777,b"alias/../../outside")],
            [(APP+"/a",stat.S_IFLNK|0o777,b"b"),
             (APP+"/b",stat.S_IFLNK|0o777,b"a")],
        )):
            a,x = self.root/f"chain{i}.zip",self.root/f"out{i}.zip"
            fixture(a,extra=rows)
            with self.assertRaises(ValueError): mod.normalize(a,x)
            self.assertFalse(x.exists())
    def test_no_overwrite_and_invalid_extra(self):
        a,x = self.root/"a.zip",self.root/"x.zip"
        fixture(a)
        x.write_bytes(b"existing")
        with self.assertRaises(ValueError): mod.normalize(a,x)
        self.assertEqual(x.read_bytes(),b"existing")
        with self.assertRaises(ValueError): mod.normalize(a,a)
        with self.assertRaises(ValueError): mod.extra_without_times(b"xx")
        with self.assertRaises(ValueError): mod.extra_without_times(struct.pack("<HH",1,50))
    def test_distinct_local_unknown_extra_preserved(self):
        a,x = self.root/"a.zip",self.root/"x.zip"
        fixture(a)
        with ZipFile(a) as zipped:
            info = zipped.getinfo(CODE)
            offset = info.header_offset + 30 + len(info.filename.encode("utf-8")) + len(TIMES) + 4
        with a.open("r+b") as stream:
            stream.seek(offset)
            stream.write(b"xyz")
        mod.normalize(a,x)
        with ZipFile(x) as normalized:
            info = normalized.getinfo(CODE)
            self.assertEqual(info.extra,OTHER)
            self.assertEqual(mod.local_extra(normalized,info),OTHER[:-3]+b"xyz")
    def test_rejects_corrupt_input_no_output(self):
        a,x = self.root/"a.zip",self.root/"x.zip"
        fixture(a)
        with a.open("r+b") as stream:
            stream.seek(0)
            stream.write(b"BAD!")
        with self.assertRaises(Exception): mod.normalize(a,x)
        self.assertFalse(x.exists())

if __name__ == "__main__":
    unittest.main()
