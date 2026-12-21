import base64
import hashlib
import struct
import unittest

from macos_signed_list import in_name_order, ordered

AD_HOC = 0x10002  # ad hoc, hardened runtime: what the editor's own sealing sets
IDENTITY = 0x10000
NAMES = ["Resources/LIMINAL OS Godot.pck", "Resources/PrivacyInfo.xcprivacy", "Resources/icon.icns"]


def _data(indent, value):
    return f"{indent}<data>\n{indent}{base64.b64encode(value).decode('ascii')}\n{indent}</data>\n"


def listing(names):
    """A signed list as the editor writes it, with the files in the given order."""
    text = ('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" '
            '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>files</key>\n\t<dict>\n')
    for name in names:
        text += f"\t\t<key>{name}</key>\n" + _data("\t\t", hashlib.sha1(name.encode()).digest())
    text += "\t</dict>\n\t<key>files2</key>\n\t<dict>\n"
    for name in names:
        text += (f"\t\t<key>{name}</key>\n\t\t<dict>\n\t\t\t<key>hash</key>\n" + _data("\t\t\t", hashlib.sha1(name.encode()).digest())
                 + "\t\t\t<key>hash2</key>\n" + _data("\t\t\t", hashlib.sha256(name.encode()).digest()) + "\t\t</dict>\n")
    text += ("\t</dict>\n\t<key>rules</key>\n\t<dict>\n\t\t<key>^Resources/</key>\n\t\t<true/>\n\t\t<key>^.*</key>\n\t\t<true/>\n\t</dict>\n"
             "</dict>\n</plist>\n\n")
    return text.encode("utf-8")


def _directory(hash_type, sealed_list, flags):
    name, size = {1: ("sha1", 20), 2: ("sha256", 32)}[hash_type]
    header, identifier, special, pages = 88, b"org.example.app\0", 7, 2
    hashes = header + len(identifier) + special * size
    blob = bytearray(hashes + pages * size)
    struct.pack_into(">IIIIIIIIIBBBB", blob, 0, 0xFADE0C02, len(blob), 0x20500, flags, hashes, header, special, pages, 8192, size, hash_type, 0, 12)
    blob[header:header + len(identifier)] = identifier
    for slot, content in ((1, b"info"), (2, b"requirements"), (3, sealed_list)):
        blob[hashes - slot * size:hashes - (slot - 1) * size] = hashlib.new(name, content).digest()
    for page in range(pages):
        blob[hashes + page * size:hashes + (page + 1) * size] = hashlib.new(name, bytes([page])).digest()
    return bytes(blob)


def program(sealed_list, processor, flags=AD_HOC):
    """One processor's program: header, a segment command, the seal command, code, then the seal."""
    blobs = [(0, _directory(1, sealed_list, flags)), (2, struct.pack(">II", 0xFADE0C01, 12) + b"reqs"),
             (0x1000, _directory(2, sealed_list, flags)), (0x10000, struct.pack(">II", 0xFADE0B01, 8))]
    index, body, at = b"", b"", 12 + 8 * len(blobs)
    for kind, blob in blobs:
        index += struct.pack(">II", kind, at)
        body += blob
        at += len(blob)
    seal = struct.pack(">III", 0xFADE0CC0, at, len(blobs)) + index + body
    code = bytes([processor & 0xFF]) * 300
    segment = struct.pack("<II", 0x19, 24) + bytes(16)
    commands = segment + struct.pack("<IIII", 0x1D, 16, 32 + len(segment) + 16 + len(code), len(seal))
    return struct.pack("<IiiIIIII", 0xFEEDFACF, processor, 3, 2, 2, len(commands), 0, 0) + commands + code + seal


def executable(sealed_list, flags=AD_HOC):
    """Programs for two processors in one file, each sealed to the given list."""
    programs = [program(sealed_list, 0x01000007, flags), program(sealed_list, 0x0100000C, flags)]
    table, at, body = b"", 64, b""
    for each in programs:
        table += struct.pack(">iiIII", 0x01000007, 3, at, len(each), 4)
        body += each
        at += len(each)
    return (struct.pack(">II", 0xCAFEBABE, len(programs)) + table).ljust(64, b"\0") + body


class SignedListTest(unittest.TestCase):
    def test_entries_move_whole_and_nothing_else_changes(self):
        shuffled = listing([NAMES[2], NAMES[0], NAMES[1]])
        result = ordered(shuffled)
        self.assertEqual(result, listing(NAMES))
        self.assertEqual(ordered(result), result)
        self.assertEqual(sorted(shuffled.split(b"\n")), sorted(result.split(b"\n")))
        # The rules section also has keys at that depth; it stays as it came.
        self.assertIn(b"\t\t<key>^Resources/</key>\n\t\t<true/>\n\t\t<key>^.*</key>\n", result)

    def test_two_machines_listing_orders_give_one_app(self):
        results = []
        for order in ([NAMES[2], NAMES[0], NAMES[1]], [NAMES[1], NAMES[2], NAMES[0]]):
            came = listing(order)
            results.append(in_name_order(came, executable(came)))
        self.assertEqual(results[0], results[1])
        self.assertEqual(results[0][2], "put in name order")
        self.assertEqual(results[0][0], listing(NAMES))
        self.assertEqual(results[0][1], executable(listing(NAMES)))

    def test_only_the_four_records_of_the_list_change(self):
        came = listing(list(reversed(NAMES)))
        before = executable(came)
        new, after, _ = in_name_order(came, before)
        self.assertEqual(len(after), len(before))
        self.assertEqual(sum(1 for one, other in zip(before, after) if one != other) <= 2 * (20 + 32), True)
        for name in ("sha1", "sha256"):
            self.assertEqual(after.count(hashlib.new(name, new).digest()), 2)
            self.assertEqual(after.count(hashlib.new(name, came).digest()), 0)
            self.assertEqual(before.count(hashlib.new(name, came).digest()), 2)
            self.assertEqual(after.count(hashlib.new(name, b"info").digest()), 2)

    def test_a_list_in_name_order_is_returned_untouched(self):
        came = listing(NAMES)
        sealed = executable(came)
        self.assertEqual(in_name_order(came, sealed), (came, sealed, "already in name order"))
        # The executable is not even read then.
        self.assertEqual(in_name_order(came, b"not a program"), (came, b"not a program", "already in name order"))

    def test_one_program_alone_works(self):
        came = listing(list(reversed(NAMES)))
        new, after, done = in_name_order(came, program(came, 0x0100000C))
        self.assertEqual((new, after, done), (listing(NAMES), program(listing(NAMES), 0x0100000C), "put in name order"))

    def test_an_identity_seal_is_left_as_it_came(self):
        came = listing(list(reversed(NAMES)))
        sealed = executable(came, IDENTITY)
        self.assertEqual(in_name_order(came, sealed), (came, sealed, "left as it came: the app is sealed with an identity"))

    def test_refuses_an_executable_that_does_not_record_this_list(self):
        came = listing(list(reversed(NAMES)))
        with self.assertRaisesRegex(ValueError, "does not record the signed list"):
            in_name_order(came, executable(listing([NAMES[1], NAMES[0], NAMES[2]])))

    def test_refuses_what_it_cannot_read(self):
        came = listing(list(reversed(NAMES)))
        sealed = executable(came)
        thin = program(came, 0x0100000C)
        bad = {"not a program": b"#!/bin/sh\n" * 20,
               "cut short": sealed[:len(sealed) - 40],
               "no seal command": thin.replace(struct.pack("<II", 0x1D, 16), struct.pack("<II", 0x19, 16)),
               "seal is not a table": thin.replace(struct.pack(">I", 0xFADE0CC0), struct.pack(">I", 0xFADE0CC1)),
               "unexpected hash": thin.replace(struct.pack(">BB", 20, 1), struct.pack(">BB", 20, 3))}
        for label, data in bad.items():
            with self.subTest(label), self.assertRaises(ValueError):
                in_name_order(came, data)

    def test_refuses_a_list_it_does_not_recognise(self):
        came = listing(NAMES)
        twice = listing([NAMES[0], NAMES[0]])
        bad = {"no files2 section": came.replace(b"\t<key>files2</key>\n", b"\t<key>other</key>\n"),
               "a file named twice": twice,
               "a section that does not start with a file": came.replace(b"\t<key>files</key>\n\t<dict>\n", b"\t<key>files</key>\n\t<dict>\n\t\t<true/>\n"),
               "a section that does not end": came.replace(b"\t</dict>\n", b"")}
        for label, data in bad.items():
            with self.subTest(label), self.assertRaises(ValueError):
                ordered(data)


if __name__ == "__main__":
    unittest.main()
