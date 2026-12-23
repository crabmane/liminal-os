"""A small D-Bus client that also stands in for the desktop's side of the accessibility protocol.

A screen reader's desktop answers three questions of an application: is anybody listening, on which
bus, and where should it register. This answers them on a private bus, keeps what the application
asked to have spoken, and reads the tree the application offers (AT-SPI). It is not a screen reader
and speaks nothing. Only the standard library is used, so nothing has to be installed for it.
"""
import os
import select
import socket
import struct
import time

ROOT = "/org/a11y/atspi/accessible/root"
ACCESSIBLE = "org.a11y.atspi.Accessible"
TEXT = "org.a11y.atspi.Text"
TEXT_FIELD = 79
PROPERTIES = "org.freedesktop.DBus.Properties"
NUMBERS = {"y": ("B", 1), "b": ("I", 4), "n": ("h", 2), "q": ("H", 2), "i": ("i", 4), "u": ("I", 4), "x": ("q", 8), "t": ("Q", 8), "d": ("d", 8)}


class Gone(Exception):
    """What was asked about has left the screen."""


def split(signature):
    """The complete types of a signature, one after another."""
    kinds, at = [], 0
    while at < len(signature):
        start = at
        while signature[at] == "a":
            at += 1
        depth = 0
        while True:
            depth += {"(": 1, "{": 1, ")": -1, "}": -1}.get(signature[at], 0)
            at += 1
            if depth == 0:
                break
        kinds.append(signature[start:at])
    return kinds


def align(kind):
    return {"s": 4, "o": 4, "g": 1, "v": 1, "a": 4, "(": 8, "{": 8}.get(kind[0]) or NUMBERS[kind[0]][1]


def pack(out, kind, value):
    out.extend(bytes(-len(out) % align(kind)))
    if kind in NUMBERS:
        out.extend(struct.pack("<" + NUMBERS[kind][0], value))
    elif kind in "so":
        text = value.encode()
        out.extend(struct.pack("<I", len(text)) + text + b"\0")
    elif kind == "g":
        out.extend(bytes([len(value)]) + value.encode() + b"\0")
    elif kind == "v":
        pack(out, "g", value[0])
        pack(out, value[0], value[1])
    elif kind[0] == "a":
        mark = len(out)
        out.extend(bytes(4))
        out.extend(bytes(-len(out) % align(kind[1:])))
        start = len(out)
        for item in value:
            pack(out, kind[1:], item)
        out[mark:mark + 4] = struct.pack("<I", len(out) - start)
    else:
        for part, item in zip(split(kind[1:-1]), value, strict=True):
            pack(out, part, item)


def unpack(data, at, kind):
    at += -at % align(kind)
    if kind in NUMBERS:
        code, size = NUMBERS[kind]
        return struct.unpack_from("<" + code, data, at)[0], at + size
    if kind in "sog":
        size, at = (data[at], at + 1) if kind == "g" else (struct.unpack_from("<I", data, at)[0], at + 4)
        return data[at:at + size].decode(), at + size + 1
    if kind == "v":
        inner, at = unpack(data, at, "g")
        return unpack(data, at, inner)
    items = []
    if kind[0] == "a":
        size = struct.unpack_from("<I", data, at)[0]
        at += 4
        at += -at % align(kind[1:])
        end = at + size
        while at < end:
            item, at = unpack(data, at, kind[1:])
            items.append(item)
        return items, at
    for part in split(kind[1:-1]):
        item, at = unpack(data, at, part)
        items.append(item)
    return items, at


class Desktop:
    names = ("org.a11y.Bus", "org.a11y.atspi.Registry")  # What it answers as on the bus.

    def __init__(self):
        self.address = os.environ["DBUS_SESSION_BUS_ADDRESS"]
        where = dict(part.split("=", 1) for part in self.address.split(";")[0].removeprefix("unix:").split(","))
        self.link = socket.socket(socket.AF_UNIX)
        self.link.connect(where["path"] if "path" in where else "\0" + where["abstract"])
        self.link.sendall(b"\0AUTH EXTERNAL " + str(os.getuid()).encode().hex().encode() + b"\r\n")
        assert self.link.recv(1024).startswith(b"OK "), "the private bus refused this check"
        self.link.sendall(b"BEGIN\r\n")
        self.data, self.serial = b"", 0
        self.apps, self.spoken, self.focus = [], [], None
        self.name = self.bus("Hello")
        for name in self.names:
            assert self.bus("RequestName", "su", name, 4) == 1, "another desktop already answers on this bus"
        self.bus("AddMatch", "s", "type='signal',interface='org.a11y.atspi.Event.Object',member='Announcement'")

    def follow(self):
        """From now on, keep in `focus` which thing the application last said took the keyboard."""
        self.bus("AddMatch", "s", "type='signal',interface='org.a11y.atspi.Event.Object',member='StateChanged',arg0='focused'")

    def bus(self, member, signature="", *values):
        return self.call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", member, signature, *values)

    def send(self, kind, fields, signature, values):
        self.serial += 1
        body = bytearray()
        for part, value in zip(split(signature), values, strict=True):
            pack(body, part, value)
        if signature:
            fields = [*fields, (8, ("g", signature))]
        head = bytearray(struct.pack("<cBBBII", b"l", kind, 0, 1, len(body), self.serial))
        pack(head, "a(yv)", fields)
        head.extend(bytes(-len(head) % 8))
        self.link.sendall(bytes(head) + bytes(body))
        return self.serial

    def take(self, wait):
        """The next message as (kind, fields, values), or None when none came in time."""
        until = time.monotonic() + wait
        while True:
            if len(self.data) >= 16:
                assert self.data[:1] == b"l", "a message in the other byte order"
                size, _serial, fields = struct.unpack_from("<III", self.data, 4)
                start = 16 + fields + -fields % 8
                if len(self.data) >= start + size:
                    head = {key: value for key, value in unpack(self.data, 12, "a(yv)")[0]}
                    head["serial"] = _serial
                    body, at, values = self.data[start:start + size], 0, []
                    for part in split(head.get(8, "")):
                        value, at = unpack(body, at, part)
                        values.append(value)
                    kind, self.data = self.data[1], self.data[start + size:]
                    return kind, head, values
            left = until - time.monotonic()
            if left < 0 or not select.select([self.link], [], [], left)[0]:
                return None
            more = self.link.recv(65536)
            assert more, "the private bus closed"
            self.data += more

    def listen(self, wait=0.0):
        """Answer what the application asks and keep what it says, for a while."""
        until = time.monotonic() + wait
        while (message := self.take(max(0.0, until - time.monotonic()))) is not None:
            self.answer(*message)

    def answer(self, kind, head, values):
        if kind == 4 and head.get(3) == "Announcement":
            self.spoken.append(values[3])
        if kind == 4 and head.get(3) == "StateChanged" and values[0] == "focused" and values[1]:
            self.focus = (head[7], head[1])
        if kind != 1:
            return
        signature, result = {
            "GetAddress": ("s", [self.address]),
            "Get": ("v", [("b", True)]),
            "GetAll": ("a{sv}", [[("IsEnabled", ("b", True)), ("ScreenReaderEnabled", ("b", True))]]),
            "Embed": ("(so)", [(self.name, ROOT)]),
            "GetRegisteredEvents": ("a(ss)", [[("", "object:announcement")]]),
        }.get(head[3], ("", []))
        if head[3] == "Embed":
            self.apps.append((values[0][0] or head[7], values[0][1]))
        self.send(2, [(5, ("u", head["serial"])), (6, ("s", head[7]))], signature, result)

    def call(self, name, path, interface, member, signature="", *values):
        serial = self.send(1, [(1, ("o", path)), (2, ("s", interface)), (3, ("s", member)), (6, ("s", name))], signature, values)
        until = time.monotonic() + 10
        while (message := self.take(until - time.monotonic())) is not None:
            kind, head, result = message
            if head.get(5) == serial and kind in (2, 3):
                if str(head.get(4)).endswith(".UnknownObject"):
                    raise Gone(path)
                assert kind == 2, f"{member} on {path}: {head.get(4)} {result}"
                return result[0] if len(result) == 1 else result
            self.answer(kind, head, result)
        raise AssertionError(f"no answer to {member} within 10 seconds")

    def tree(self):
        """Everything the application offers a screen reader: role number, name, description,
        states, and what stands in a text field.

        It is read node by node, so it is read again from the top when a part leaves while it is read.
        """
        assert len(self.apps) == 1, f"{len(self.apps)} applications registered"
        for _ in range(5):
            try:
                return self.branch(*self.apps[0])
            except Gone:
                self.listen(.1)
        raise AssertionError("the application's tree does not hold still")

    def one(self, name, path):
        """One thing the application offers. `on` is a switch or box that is set, `lines` a text field of several lines."""
        low, high = self.call(name, path, ACCESSIBLE, "GetState")
        row = {"role": self.call(name, path, ACCESSIBLE, "GetRole"),
               "name": self.call(name, path, PROPERTIES, "Get", "ss", ACCESSIBLE, "Name"),
               "more": self.call(name, path, PROPERTIES, "Get", "ss", ACCESSIBLE, "Description"),
               "text": "",
               "can_focus": bool(low >> 11 & 1), "focused": bool(low >> 12 & 1),
               "on": bool(low >> 4 & 1 or low >> 20 & 1), "lines": bool(low >> 17 & 1)}
        if row["role"] == TEXT_FIELD:
            count = self.call(name, path, PROPERTIES, "Get", "ss", TEXT, "CharacterCount")
            row["text"] = self.call(name, path, TEXT, "GetText", "ii", 0, count)
        return row

    def branch(self, name, path):
        rows = [self.one(name, path)]
        for child_name, child_path in self.call(name, path, ACCESSIBLE, "GetChildren"):
            rows += self.branch(child_name, child_path)
        return rows
