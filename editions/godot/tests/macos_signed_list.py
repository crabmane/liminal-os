"""Put the signed list of a macOS app's files in name order.

The editor seals the app ad hoc. The seal has two parts that matter here. The signed list,
Contents/_CodeSignature/CodeResources, names every file of the app with its hashes. The
executable holds, for each processor it supports, two code directories (one of SHA-1 hashes,
one of SHA-256), and each records the hash of the signed list in its third special slot.

The editor writes the entries of the signed list in the order the machine lists the app's
folder. That order is not the same on every machine, so two machines export the same files
and still produce two different lists, and with them two different executables.

in_name_order() puts the entries of the list's `files` and `files2` sections in name order,
without changing a character of any entry, and writes the new list's hashes into those slots.
Nothing else in the executable changes. It refuses to guess: before it writes a slot, the
slot must hold the hash of the list as it came. An app sealed with an identity is left as it
is, because a changed code directory would no longer match the identity's signature.
"""
import hashlib
import re
import struct

ENTRY = re.compile(r"^\t\t<key>(.*)</key>$")
HASHES = {1: ("sha1", 20), 2: ("sha256", 32)}
THIN = b"\xcf\xfa\xed\xfe"  # 64-bit Mach-O, little-endian
SEAL_COMMAND = 0x1D  # LC_CODE_SIGNATURE
SEAL = 0xFADE0CC0  # embedded signature: a table of blobs
DIRECTORY = 0xFADE0C02  # code directory
AD_HOC = 0x2
LIST_SLOT = 3


def ordered(listing):
    """The signed list with the entries of `files` and `files2` in name order."""
    lines = listing.decode("utf-8").split("\n")
    for section in ("files", "files2"):
        heads = [index for index, line in enumerate(lines) if line == f"\t<key>{section}</key>"]
        if len(heads) != 1 or lines[heads[0] + 1:heads[0] + 2] != ["\t<dict>"]:
            raise ValueError(f"The signed list has no plain '{section}' section.")
        start = heads[0] + 2
        ends = [index for index in range(start, len(lines)) if lines[index] == "\t</dict>"]
        if not ends:
            raise ValueError(f"The signed list's '{section}' section does not end.")
        entries = []
        for line in lines[start:ends[0]]:
            if ENTRY.match(line):
                entries.append([line])
            elif not entries:
                raise ValueError(f"The signed list's '{section}' section does not start with a file.")
            else:
                entries[-1].append(line)
        names = [ENTRY.match(entry[0]).group(1) for entry in entries]
        if len(set(names)) != len(names):
            raise ValueError(f"The signed list's '{section}' section names a file twice.")
        entries.sort(key=lambda entry: ENTRY.match(entry[0]).group(1))
        lines[start:ends[0]] = [line for entry in entries for line in entry]
    return "\n".join(lines).encode("utf-8")


def _need(data, at, length):
    if at < 0 or at + length > len(data):
        raise ValueError("The executable ends before its seal does.")


def _slices(data):
    """(start, length) of the program for each processor in the executable."""
    if data[:4] == THIN:
        return [(0, len(data))]
    wide = {b"\xca\xfe\xba\xbe": False, b"\xca\xfe\xba\xbf": True}.get(data[:4])
    if wide is None:
        raise ValueError("The executable is not a 64-bit Mach-O program or a set of them.")
    _need(data, 0, 8)
    count = struct.unpack_from(">I", data, 4)[0]
    if not 0 < count <= 8:
        raise ValueError("The executable names an unexpected number of processors.")
    size = 32 if wide else 20
    _need(data, 8, count * size)
    slices = [struct.unpack_from(">QQ" if wide else ">II", data, 8 + index * size + 8) for index in range(count)]
    for start, length in slices:
        _need(data, start, length)
    return slices


def _slots(data, start, length):
    """Where one program's code directories record the signed list: (position, hash, size, ad hoc)."""
    _need(data, start, 32)
    if data[start:start + 4] != THIN:
        raise ValueError("A program in the executable is not 64-bit Mach-O.")
    commands, commands_size = struct.unpack_from("<II", data, start + 16)
    at, end = start + 32, start + 32 + commands_size
    if end > start + length:
        raise ValueError("The executable's load commands run past the program.")
    seals = []
    for _ in range(commands):
        if at + 8 > end:
            raise ValueError("The executable's load commands are cut short.")
        command, size = struct.unpack_from("<II", data, at)
        if size < 8 or at + size > end:
            raise ValueError("A load command in the executable has an impossible size.")
        if command == SEAL_COMMAND:
            if size < 16:
                raise ValueError("The executable's seal command is cut short.")
            seals.append(struct.unpack_from("<II", data, at + 8))
        at += size
    if len(seals) != 1:
        raise ValueError(f"A program in the executable has {len(seals)} seals, not one.")
    offset, size = seals[0]
    if size < 12 or offset + size > length:
        raise ValueError("The executable's seal lies outside the program.")
    table = start + offset
    magic, total, count = struct.unpack_from(">III", data, table)
    if magic != SEAL or total > size or count > 64 or 12 + count * 8 > total:
        raise ValueError("The executable's seal is not a table of blobs.")
    slots = []
    for index in range(count):
        where = struct.unpack_from(">I", data, table + 12 + index * 8 + 4)[0]
        if where + 8 > total:
            raise ValueError("A blob of the executable's seal lies outside it.")
        blob = table + where
        kind, blob_size = struct.unpack_from(">II", data, blob)
        if kind != DIRECTORY:
            continue
        if blob_size < 48 or where + blob_size > total:
            raise ValueError("A code directory in the executable's seal is cut short.")
        flags, hashes, _, special = struct.unpack_from(">IIII", data, blob + 12)
        hash_size, hash_type = struct.unpack_from(">BB", data, blob + 36)
        if hash_type not in HASHES or HASHES[hash_type][1] != hash_size:
            raise ValueError("A code directory in the executable's seal uses an unexpected hash.")
        position = hashes - LIST_SLOT * hash_size
        if special < LIST_SLOT or position < 48 or hashes > blob_size:
            raise ValueError("A code directory in the executable's seal has no place for the signed list.")
        slots.append((blob + position, HASHES[hash_type][0], hash_size, bool(flags & AD_HOC)))
    if not slots:
        raise ValueError("The executable's seal holds no code directory.")
    return slots


def in_name_order(listing, executable):
    """The signed list in name order, the executable that records it, and what was done."""
    new = ordered(listing)
    if new == listing:
        return listing, executable, "already in name order"
    slots = [slot for start, length in _slices(executable) for slot in _slots(executable, start, length)]
    if not all(ad_hoc for _, _, _, ad_hoc in slots):
        return listing, executable, "left as it came: the app is sealed with an identity"
    sealed = bytearray(executable)
    for position, name, size, _ in slots:
        if bytes(sealed[position:position + size]) != hashlib.new(name, listing).digest():
            raise ValueError("The executable's seal does not record the signed list it came with.")
        sealed[position:position + size] = hashlib.new(name, new).digest()
    return new, bytes(sealed), "put in name order"
