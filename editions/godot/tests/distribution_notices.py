"""Attach repository and pinned upstream notices to a normalized Godot ZIP.

The normalized payload is never rewritten. In particular the macOS app's
members and ad hoc seal are preserved. Notices are siblings of the app.
"""
import hashlib
import os
from pathlib import Path
import shutil
import stat
import tempfile
from zipfile import ZIP_STORED, ZipFile, ZipInfo

REPO = Path(__file__).resolve().parents[3]
STAMP = (1980, 1, 1, 0, 0, 0)
PINS = {
    "GODOT-LICENSE.txt": "b0435e3b3e4e55238f05f4b306f30524a1b2e20147810d436eaa554fa6855c80",
    "GODOT-COPYRIGHT.txt": "6acd88cfabbcdca0e435cb90b2f90145e06bdd84231b63a420a9ee3585f1a07a",
}


def notice_bytes():
    paths = {"LIMINAL-LICENSE.txt": REPO / "LICENSE"}
    paths.update({name: REPO / "editions/godot-3d/notices" / name for name in PINS})
    result = {}
    for name, path in sorted(paths.items()):
        if not stat.S_ISREG(path.lstat().st_mode) or not 0 < path.stat().st_size < 1024 * 1024:
            raise ValueError("Notice is not a bounded regular file: " + name)
        data = path.read_bytes()
        if name in PINS and hashlib.sha256(data).hexdigest() != PINS[name]:
            raise ValueError("Pinned license notice was altered: " + name)
        result[name] = data
    return result


def verify_notices(archive, expected=None):
    expected = notice_bytes() if expected is None else expected
    for name, data in expected.items():
        matches = [info for info in archive.infolist() if info.filename.casefold() == name.casefold()]
        if len(matches) != 1 or matches[0].filename != name:
            raise ValueError("Missing, duplicate or ambiguous license notice: " + name)
        info = matches[0]
        if (not stat.S_ISREG(info.external_attr >> 16)
                or stat.S_IMODE(info.external_attr >> 16) != 0o644
                or info.file_size != len(data) or archive.read(info) != data):
            raise ValueError("Altered packaged license notice: " + name)


def attach_notices(base, target):
    """Append unchanged root-level notices and verify identical repeated output.

    The base comes from an existing validated packer and is not untrusted
    input. A failure leaves a pre-existing target untouched.
    """
    expected = notice_bytes()
    with tempfile.TemporaryDirectory(prefix=".godot-notices-", dir=target.parent) as folder:
        outputs = [Path(folder) / name for name in ("first.zip", "second.zip")]
        for output in outputs:
            shutil.copyfile(base, output)
            with ZipFile(output, "a") as archive:
                if ({name.casefold() for name in archive.namelist()}
                        & {name.casefold() for name in expected}):
                    raise ValueError("Export already contains a conflicting notice")
                for name, data in expected.items():
                    info = ZipInfo(name, STAMP)
                    info.create_system = 3
                    info.external_attr = (stat.S_IFREG | 0o644) << 16
                    info.compress_type = ZIP_STORED
                    archive.writestr(info, data)
                verify_notices(archive, expected)
        digests = []
        for output in outputs:
            with output.open("rb") as stream:
                digests.append(hashlib.file_digest(stream, "sha256").hexdigest())
        if digests[0] != digests[1]:
            raise ValueError("Repeated notice-bearing archive bytes differ")
        os.replace(outputs[0], target)
        return digests[0]
