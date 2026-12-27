"""Validate the exact historical Godot artifact before any native extract."""
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import zipfile

ARTIFACT_ID = 17999359213
RUN_ID = 52167090305
RAW_SIZE = 160950935
RAW_SHA = "1d4e525d0653321fcf84760b1132777c0c0277cca2af8ccb8189fa71812b8ebe"
MANIFEST_SHA = "7ea0971a2ea6dd80f960532e46cad4401986f5922015d1befb082b44b2ebe194"
EXPECTED = {"SHA256SUMS.txt", *("LIMINAL-OS-Godot-" + name + ".zip" for name in
                             ("linux-arm64","linux-x64","macos","windows-x64"))}


def metadata_ok(value):
    return (type(value) is dict and type(value.get("id")) is int and value["id"] == ARTIFACT_ID
            and value.get("name") == "liminal-os-godot-unreviewed"
            and value.get("expired") is False and type(value.get("size_in_bytes")) is int and value["size_in_bytes"] == RAW_SIZE
            and value.get("digest") == "sha256:" + RAW_SHA
            and type(value.get("workflow_run")) is dict and type(value["workflow_run"].get("id")) is int and value["workflow_run"]["id"] == RUN_ID)


def unpack(raw, destination, expected_size=RAW_SIZE, expected_sha=RAW_SHA):
    # Verify actual bytes before trusting archive structure. Test-only callers
    # may supply their own exact synthetic fixture pins; CLI never does.
    raw = Path(raw)
    before = raw.lstat()
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size != expected_size:
        raise ValueError("archive-size")
    identity = lambda st: (st.st_dev,st.st_ino,st.st_size,st.st_mode,st.st_nlink,st.st_mtime_ns,st.st_ctime_ns)
    with os.fdopen(os.open(raw, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK),"rb") as f:
        if identity(before) != identity(os.fstat(f.fileno())):
            raise ValueError("archive-identity")
        sha = hashlib.file_digest(f,"sha256").hexdigest()
        if sha != expected_sha:
            raise ValueError("archive-sha")
        f.seek(0)
        with zipfile.ZipFile(f) as z:
            entries = z.infolist()
            if len(entries) != len(EXPECTED) or set(e.filename for e in entries) != EXPECTED:
                raise ValueError("archive-entries")
            if any(e.orig_filename != e.filename or e.is_dir() or e.flag_bits & 1 or e.file_size <= 0
                   or e.file_size > 512*1024*1024
                   or stat.S_IFMT(e.external_attr >> 16) not in (0,stat.S_IFREG) for e in entries):
                raise ValueError("archive-members")
            if sum(e.file_size for e in entries) > 512*1024*1024:
                raise ValueError("archive-bound")
            destination = Path(destination)
            destination.mkdir(mode=0o700)
            for member in entries:
                with z.open(member) as source,(destination / member.filename).open("xb") as out:
                    left = member.file_size
                    while left:
                        block = source.read(min(left,1024*1024))
                        if not block:
                            raise ValueError("archive-truncated")
                        out.write(block);left -= len(block)
                    if source.read(1):
                        raise ValueError("archive-oversize")
        f.seek(0)
        if hashlib.file_digest(f,"sha256").hexdigest() != expected_sha or identity(before) != identity(os.fstat(f.fileno())):
            raise ValueError("archive-changed")
    if identity(before) != identity(raw.lstat()):
        raise ValueError("archive-identity")


def main():
    try:
        if len(sys.argv) != 4:
            raise ValueError("metadata")
        p = Path(sys.argv[1]); info = p.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or not 0 < info.st_size <= 16384:
            raise ValueError("metadata")
        with os.fdopen(os.open(p,os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK),"rb") as f:
            raw = f.read(16385)
        if len(raw)>16384 or not metadata_ok(json.loads(raw)):
            raise ValueError("metadata")
        unpack(sys.argv[2],sys.argv[3])
    except Exception:
        print("Historical artifact pin or archive refused",file=sys.stderr)
        return 1
    print("Historical artifact raw pin and five exact archive entries verified")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
