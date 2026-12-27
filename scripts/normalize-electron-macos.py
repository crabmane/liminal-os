#!/usr/bin/env python3
"""Normalize container metadata in a locally produced ditto app ZIP.

Keep every app and AppleDouble member (including symlink target bytes and
signed code). Never edit a signed payload or install/extract the archive.
Native ditto extraction, architecture and codesign checks remain mandatory.
"""
import argparse
import hashlib
import os
from pathlib import Path
import posixpath
import shutil
import stat
import struct
import tempfile
import unicodedata
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

STAMP = (1980, 1, 1, 0, 0, 0)
BUNDLE = 'LIMINAL OS.app'
MAX_BYTES = 1024**3
MAX_MEMBERS = 10000
# Extended timestamp only. Preserve other fields (including records that
# may contain additional attributes) instead of guessing their semantics.
TIME_EXTRAS = {0x5455}


def extra_without_times(raw):
    out = bytearray()
    while raw:
        if len(raw) < 4:
            raise ValueError('Truncated ZIP extra field')
        tag, size = struct.unpack_from('<HH', raw)
        if size > len(raw) - 4:
            raise ValueError('Truncated ZIP extra field')
        if tag == 0x0001:
            raise ValueError("ZIP64 extras are outside this bounded app archive contract")
        if tag not in TIME_EXTRAS:
            out.extend(raw[:size+4])
        raw = raw[size+4:]
    return bytes(out)


def kind(info):
    mode = info.external_attr >> 16
    if info.is_dir():
        if stat.S_IFMT(mode) not in (0, stat.S_IFDIR) or info.file_size:
            raise ValueError('Invalid directory member')
        return 'directory'
    if stat.S_ISLNK(mode):
        return 'symlink'
    if stat.S_IFMT(mode) not in (0, stat.S_IFREG):
        raise ValueError('Unsupported special member')
    return 'file'


def folded(name):
    return unicodedata.normalize('NFC', name.rstrip('/')).casefold()


def local_extra(archive, info, raw=False):
    # zipfile exposes central directory extras. A local header may carry a
    # different attribute, which must not silently disappear during rewrite.
    stream = archive.fp
    stream.seek(info.header_offset)
    header = stream.read(30)
    if len(header) != 30 or header[:4] != b"PK\x03\x04":
        raise ValueError("Invalid ZIP local header")
    namesize, extrasize = struct.unpack_from("<HH", header, 26)
    if len(stream.read(namesize)) != namesize:
        raise ValueError("Truncated ZIP local name")
    extra = stream.read(extrasize)
    if len(extra) != extrasize:
        raise ValueError("Truncated ZIP local extra")
    return extra if raw else extra_without_times(extra)


def validate_entries(archive):
    infos = archive.infolist()
    if not 0 < len(infos) <= MAX_MEMBERS or sum(i.file_size for i in infos) > MAX_BYTES:
        raise ValueError('Unexpected archive bounds')
    seen = set()
    links = {}
    for info in infos:
        name = info.filename
        parts = name.rstrip('/').split('/')
        if (info.orig_filename != name or not name.isprintable() or '\\' in name or ':' in name
                or any(part in ('', '.', '..') for part in parts)
                or folded(name) in seen or info.flag_bits & 1
                or info.compress_type not in (ZIP_DEFLATED, ZIP_STORED)):
            raise ValueError('Unsafe or unsupported ZIP member')
        if parts[0] != BUNDLE and not (parts[0] == '__MACOSX' and (len(parts) == 1 or parts[1] in (BUNDLE, '._'+BUNDLE))):
            raise ValueError('Unexpected member outside the app')
        seen.add(folded(name))
        k = kind(info)
        if k == 'symlink':
            if parts[0] != BUNDLE or not 0 < info.file_size <= 4096:
                raise ValueError('Invalid symlink member')
            target = archive.read(info).decode('utf-8', 'strict')
            landed = posixpath.normpath(posixpath.join(posixpath.dirname(name), target))
            if (not target.isprintable() or target.startswith('/') or '\\' in target or ':' in target
                    or not landed.startswith(BUNDLE + '/')):
                raise ValueError('Symlink points outside the app')
            links[folded(name)] = target
        local_extra(archive, info)
        extra_without_times(info.extra)
    # Resolve symlink chains component-by-component, including ".." after a
    # link expansion. A lexical normpath alone can miss an escaping chain.
    for link_name, target in links.items():
        path = link_name.split("/")[:-1]
        pending = target.split("/")
        expansions = 0
        while pending:
            part = pending.pop(0)
            if part in ("", "."):
                continue
            if part == "..":
                if len(path) <= 1:
                    raise ValueError("Symlink chain escapes the app")
                path.pop()
                continue
            path.append(part)
            nested = links.get(folded("/".join(path)))
            if nested is not None:
                expansions += 1
                if expansions > 64 or len(pending) > 4096:
                    raise ValueError("Symlink chain is cyclic or excessive")
                path.pop()
                pending = nested.split("/") + pending
    for info in infos:
        parts = info.filename.rstrip('/').split('/')
        if any(folded('/'.join(parts[:i])) in links for i in range(1, len(parts))):
            raise ValueError('Member would be written through a symlink')
    executable = BUNDLE + '/Contents/MacOS/Electron'
    expected = {i.filename: i for i in infos}
    if (executable not in expected or kind(expected[executable]) != 'file'
            or not expected[executable].external_attr >> 16 & 0o111
            or BUNDLE + '/Contents/Info.plist' not in expected):
        raise ValueError('Missing executable or app metadata')
    return sorted(infos, key=lambda i: i.filename)


def metadata(info):
    return (info.filename, info.create_system, info.external_attr, info.internal_attr,
            info.compress_type, kind(info), info.file_size, info.comment, extra_without_times(info.extra))


def stream_digest(stream):
    digest = hashlib.sha256()
    for block in iter(lambda: stream.read(1024*1024), b""):
        digest.update(block)
    return digest.hexdigest()


def describe(archive, entries):
    out = []
    for item in entries:
        with archive.open(item) as stream:
            digest = stream_digest(stream)
        out.append((metadata(item), local_extra(archive, item), digest))
    return out


class SeparateExtras(ZipInfo):
    """Keep distinct local and central extras through stdlib header writes."""
    def __init__(self, filename, local):
        super().__init__(filename, STAMP)
        self._local_extras = local

    def FileHeader(self, zip64=None):
        central = self.extra
        try:
            self.extra = self._local_extras
            return super().FileHeader(zip64)
        finally:
            self.extra = central


def normalize(source, destination):
    source, destination = Path(source), Path(destination)
    if source.resolve() == destination.resolve() or destination.exists() or destination.is_symlink():
        raise ValueError('Choose a new output file')
    if not stat.S_ISREG(source.lstat().st_mode) or source.stat().st_size > MAX_BYTES:
        raise ValueError('Expected one bounded regular ZIP')
    with tempfile.TemporaryDirectory(prefix='.electron-macos-', dir=destination.parent) as folder:
        pending = Path(folder) / 'normalized.zip'
        with ZipFile(source) as original:
            entries = validate_entries(original)
            before = describe(original, entries)
            with ZipFile(pending, 'w', compression=ZIP_DEFLATED, compresslevel=6) as archive:
                archive.comment = original.comment
                for item in entries:
                    target = SeparateExtras(item.filename, local_extra(original, item))
                    target.create_system = item.create_system
                    target.external_attr = item.external_attr
                    target.internal_attr = item.internal_attr
                    target.compress_type = item.compress_type
                    target.comment = item.comment
                    target.extra = extra_without_times(item.extra)
                    with original.open(item) as src, archive.open(target, 'w') as dst:
                        shutil.copyfileobj(src, dst, 1024*1024)
            with ZipFile(pending) as rewritten:
                after = describe(rewritten, validate_entries(rewritten))
                if (before != after or rewritten.comment != original.comment
                        or any(i.date_time != STAMP or extra_without_times(i.extra) != i.extra
                               or local_extra(rewritten, i, raw=True) != local_extra(rewritten, i) for i in rewritten.infolist())):
                    raise ValueError('Normalized ZIP did not preserve every member')
        # Link rather than replacing: refuse another process creating destination.
        os.link(pending, destination)
    with destination.open('rb') as stream:
        digest = stream_digest(stream)
    return {'members': len(before), 'sha256': digest}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    print(normalize(args.source, args.output))
