#!/usr/bin/env python3
"""DEAD SIGNAL takes files from one chosen folder and, one press per folder, from the folders below it.

A folder is built with source files and with everything a listing must leave alone: links to a
file and to a folder outside it, a link to nothing, a named pipe, other kinds of file, hidden
names, and a file and a folder whose names hold a backslash and spell a way out. It has folders
below it, one of them named like a source file. The real desktop scene then lists it, steps into
its subfolders by name, opens files from the lists and counts three of them twice over, one
engine process per stage. A chain of nine folders shows where stepping stops, and folders swapped
for links to the outside show that a step and a read each check again. One press also lists a
chosen folder with every folder below it, by name: the same folders, the same things left alone,
and each limit of that press seen from both sides of its edge.
One more press looks for a typed word in every file that listing names: those files are read,
only names, counts and line numbers come back, and a word that may not be used opens nothing.
The typed characters may be looked for anywhere in a line, as a whole word, or as a pattern in
which a ? is one character and a * any run of them, and a backslash typed just before a ?, a *
or another backslash looks for that character itself.

What was opened is not taken from the app. The kernel is asked, through inotify watches on the
folder, on the folders inside it and on the folders its links point into, which names were opened
or read while each stage ran. A stage must account for every name opened in every watched
folder. The saved report is compared with counts made here from the same text, and the saved
profile is searched for the folder's path.

The system's folder chooser has no window headless, so its answer is given for it.
"""
import ctypes
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
CHECK_SET = "dead-signal-defensive-v1"
KINDS = ("headings", "todos", "fixmes", "long_lines", "assignment_lines")
OPENED, READ, OVERFLOWED = 0x20, 0x1, 0x4000

APP = "extends Node\n# TODO FOLDER_MARKER_15 wire the door\nvar speed = 4\n"
NOTES = "# Notes\nFIXME later\n"
README = "Read me first.\n"
SPACED = "# FOLDER_MARKER_15 spaced\n"
INNER = "# FOLDER_MARKER_15 inner\n"
LEAF = "# FOLDER_MARKER_15 leaf\n"
PKG = "# FOLDER_MARKER_15 pkg\nvar kept = 1\n"
# Folders nothing may ever open: outside the chosen folder, hidden, past the depth limit or named with a backslash.
SILENT = {"outside", "far", "fardeep", "hidden", "secret", "slashdir", "d9", "past", "fifth", "firstout", "late"}
SOURCES = {"README.TXT": README.encode(), "app.gd": APP.encode(), "big.py": b"# pad\n" * 11000, "empty.md": b"",
           "my notes.md": SPACED.encode(), "notes.md": NOTES.encode(), "tool.py": b"limit = 3\n", "zero.txt": b"ok\x00ok\n"}
OTHERS = ("data.json", "image.png", "Makefile", "notes.md.bak", ".env", ".hidden.gd")


def checks(credential_like=(), runs_commands=(), plain_http=(), tls_off=()):
    found = {"credential_like": credential_like, "runs_commands": runs_commands,
             "plain_http": plain_http, "tls_off": tls_off}
    return {name: {"count": len(lines), "lines": list(lines)} for name, lines in found.items()}


def counted(text):
    found = {kind: [] for kind in KINDS}
    lines = text.split("\n")
    for number, line in enumerate(lines, 1):
        line = line.removesuffix("\r")
        found["headings"] += [number] * bool(re.match(r"#{1,6}[ \t]+\S", line.strip()))
        found["todos"] += [number] * len(re.findall(r"\btodo\b", line, re.I))
        found["fixmes"] += [number] * len(re.findall(r"\bfixme\b", line, re.I))
        found["long_lines"] += [number] * (len(line) > 100)
        found["assignment_lines"] += [number] * bool(re.match(r"(export[ \t]+)?[A-Za-z_]\w*[ \t]*=", line.strip(), re.A))
    return {"line_count": len(lines), **{kind: len(where) for kind, where in found.items()},
            "lines": {kind: sorted(set(where))[:40] for kind, where in found.items()}}


def part(label, text):
    return {**counted(text), "source_label": label, "source_sha256": hashlib.sha256(text.encode()).hexdigest(),
            "check_set": CHECK_SET, "checks": checks()}


def whole(parts):
    return {"files": parts, **{key: sum(part[key] for part in parts) for key in ("line_count", *KINDS)}}


class Watch:
    """Which names the kernel saw opened or read in each watched folder. "" is the folder itself."""

    def __init__(self, folders):
        self.libc = ctypes.CDLL(None, use_errno=True)
        self.queue = self.libc.inotify_init1(os.O_NONBLOCK)
        assert self.queue >= 0, os.strerror(ctypes.get_errno())
        self.folders = {}
        for name, folder in folders.items():
            watch = self.libc.inotify_add_watch(self.queue, os.fsencode(folder), OPENED | READ)
            assert watch >= 0, (name, os.strerror(ctypes.get_errno()))
            self.folders[watch] = name

    def seen(self):
        found = {name: {"opened": set(), "read": set()} for name in self.folders.values()}
        while True:
            try:
                events = os.read(self.queue, 1 << 16)
            except BlockingIOError:
                return found
            at = 0
            while at < len(events):
                watch, mask, _, size = struct.unpack_from("iIII", events, at)
                name = events[at + 16:at + 16 + size].rstrip(b"\0").decode()
                at += 16 + size
                assert not mask & OVERFLOWED, "The kernel dropped events, so this run shows nothing."
                if mask & OPENED:
                    found[self.folders[watch]]["opened"].add(name)
                if mask & READ:
                    found[self.folders[watch]]["read"].add(name)


def tree(folder):
    """Every name under a folder with its kind, size, time and link target, without opening a file."""
    rows = []
    for path in sorted(folder.rglob("*")):
        about = path.lstat()
        rows.append((str(path.relative_to(folder)), about.st_mode, about.st_size, about.st_mtime_ns,
                     os.readlink(path) if path.is_symlink() else ""))
    return rows


def main():
    if sys.platform != "linux":
        raise SystemExit("This folder rehearsal requires Linux XDG isolation and inotify.")
    godot = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not godot:
        raise SystemExit("Godot was not found.")
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script", "res://tests/dead_signal_folder_stage.gd",
                    "--", "--dead-signal-folder-stage"]
    with tempfile.TemporaryDirectory(prefix="liminal-dead-signal-folder-") as temp:
        home, work = Path(temp) / "home", Path(temp) / "work"
        site, outside = work / "field site", work / "outside"
        home.mkdir()
        (outside / "dir" / "deep").mkdir(parents=True)
        (outside / "secret.gd").write_text("# FOLDER_MARKER_15 outside\n")
        (outside / "dir" / "far.gd").write_text("# FOLDER_MARKER_15 far\n")
        (outside / "dir" / "deep" / "y.gd").write_text("# FOLDER_MARKER_15 far y\n")
        site.mkdir()
        for name, body in SOURCES.items():
            (site / name).write_bytes(body)
        for name in OTHERS:
            (site / name).write_bytes(b"# FOLDER_MARKER_15 other\n")
        (site / "sub" / "deeper").mkdir(parents=True)
        (site / "sub" / "inner.gd").write_text(INNER)
        (site / "sub" / "deeper" / "leaf.md").write_text(LEAF)
        (site / "sub" / "out.gd").symlink_to(outside / "secret.gd")
        (site / "sub" / "data.json").write_bytes(b"{}\n")
        (site / "sub" / ".secret").mkdir()
        (site / "sub" / ".secret" / "inner.gd").write_text("# FOLDER_MARKER_15 secret\n")
        (site / "pkg.gd").mkdir()
        (site / "pkg.gd" / "inner.gd").write_text(PKG)
        # One file and one folder whose whole names hold backslashes. The engine reads a backslash in a
        # path as a slash, so opened by these names they would be the file and the folder outside.
        slashdir = site / "sub\\..\\..\\outside"
        slashdir.mkdir()
        (slashdir / "inner.gd").write_text("# FOLDER_MARKER_15 slash folder\n")
        (site / "sub\\..\\..\\outside\\secret.gd").write_text("# FOLDER_MARKER_15 slash file\n")
        (site / "link.gd").symlink_to(outside / "secret.gd")
        (site / "linkdir").symlink_to(outside / "dir", target_is_directory=True)
        (site / "dangling.md").symlink_to(site / "nowhere.md")
        os.mkfifo(site / "pipe.gd")
        hidden = work / ".cache"
        hidden.mkdir()
        (hidden / "inner.gd").write_text("# FOLDER_MARKER_15 hidden\n")
        for name, sources, others in (("crowded", 0, 2001), ("crowd", 0, 1998), ("many", 64, 0), ("more", 65, 0), ("most", 67, 0)):
            (work / name).mkdir()
            for number in range(sources):
                (work / name / f"s{number:02d}.gd").write_bytes(b"")
            for number in range(others):
                (work / name / f"n{number:04d}.dat").write_bytes(b"")
        for name in ("a.gd", "b.gd"):
            (work / "crowd" / name).write_bytes(b"")
        (work / "bare" / "sub").mkdir(parents=True)
        (work / "bare" / "link.gd").symlink_to(outside / "secret.gd")
        (work / "bare" / "data.json").write_bytes(b"{}\n")
        (work / "gone" / "in").mkdir(parents=True)
        (work / "gone" / "only.gd").write_text("extends Node\n")
        (work / "gone" / "in" / "x.gd").write_text("extends Node\n")
        for name, count in (("wide24", 24), ("wide25", 25), ("wide27", 27)):
            (work / name).mkdir()
            (work / name / "top.gd").write_bytes(b"")
            for number in range(count):
                (work / name / f"w{number:02d}").mkdir()
        # Nine folders, one inside the next, each with one file.
        chain = work / "chain"
        chain.mkdir()
        (chain / "top.gd").write_text("# FOLDER_MARKER_15 top\n")
        links = [chain]
        for number in range(1, 10):
            links.append(links[-1] / f"d{number}")
            links[-1].mkdir()
            (links[-1] / f"f{number}.gd").write_text(f"# FOLDER_MARKER_15 f{number}\n")
        turn = work / "turn"
        (turn / "in" / "deep").mkdir(parents=True)
        (turn / "side").mkdir()
        for name in ("top.gd", "in/x.gd", "in/deep/y.gd", "side/s.gd"):
            (turn / name).write_text("extends Node\n")
        # For the whole-folder listing, each of its limits with a folder on either side of the edge:
        # 64 folders and 65, then 256 file names, 257 and a fifth folder of 64 that is never reached.
        for name, last in (("f64", 12), ("f65", 13)):
            (work / name).mkdir()
            (work / name / "top.gd").write_bytes(b"")
            for parent, count in (("a", 24), ("b", 24), ("c", last)):
                for number in range(count):
                    (work / name / parent / f"x{number:02d}").mkdir(parents=True)
        past = work / "f65" / "c" / "x12"
        (past / "past.gd").write_text("# FOLDER_MARKER_15 past\n")
        for name, top, folders in (("f256", False, 4), ("f257", True, 4), ("f300", False, 5)):
            (work / name).mkdir()
            if top:
                (work / name / "top.gd").write_bytes(b"")
            for folder in range(1, folders + 1):
                (work / name / f"p{folder}").mkdir()
                for number in range(64):
                    (work / name / f"p{folder}" / f"s{number:02d}.gd").write_bytes(b"")
        # One subfolder too crowded to list beside one that lists, which holds a link to a folder outside.
        mixed = work / "mixed"
        (mixed / "big").mkdir(parents=True)
        (mixed / "ok").mkdir()
        for number in range(2001):
            (mixed / "big" / f"n{number:04d}.dat").write_bytes(b"")
        (mixed / "top.gd").write_bytes(b"")
        (mixed / "ok" / "x.gd").write_bytes(b"")
        (mixed / "ok" / "away").symlink_to(outside / "dir", target_is_directory=True)
        # A folder to search: one word on more lines than a row shows, in both cases, inside a longer
        # word, with Windows line ends one folder down, in a file over the limit, in one that is not
        # text, in a file of another kind and in a hidden one.
        seek = work / "seek"
        (seek / "low").mkdir(parents=True)
        (seek / "long.gd").write_text("".join(f"# needle {number}\n" for number in range(1, 13)))
        (seek / "Mixed.md").write_text("Needle first\nnothing\nNEEDLE and needle again\n")
        (seek / "part.txt").write_text("needless to say\n")
        (seek / "quiet.md").write_text("nothing here\n")
        (seek / "huge.txt").write_text("needle\n" * 9500)
        (seek / "nul.md").write_bytes(b"needle\x00needle\n")
        (seek / ".needle.gd").write_text("# needle hidden\n")
        (seek / "low" / "deep.py").write_bytes(b"x = 1\r\n# the needle is low\r\n")
        (seek / "low" / "skip.json").write_text('{"needle": 1}\n')
        # Lines that hold "art" as a word, inside a longer word, beside other scripts and marks, and far along a long line.
        word = work / "word"
        (word / "low").mkdir(parents=True)
        (word / "edges.md").write_text("art\nThe art.\nstart art_2 arts art9 9art\nart-house (art)\nART\n")
        (word / "later.txt").write_text("cart art\nartful, smart: art!\npartial\nart's own\npartly " + "z" * 150 + " art " + "y" * 150 + "\n")
        (word / "scripts.md").write_text("\u00e9art art\u00e9\nart\u4e2d\n\u4e2d art \u4e2d\ncafe\u0301 art\nart\u0301\nart\u2019s\n", encoding="utf-8")
        (word / "low" / "code.py").write_text("y = f(x)\nz = of(x)\nopen('a.md')\nopen('a.mdx')\n")
        # Lines a pattern of ? and * matches or just misses: one character short or over, pieces in the
        # other order, spaces and a CRLF line end after the last word, a typed ? and *, and a long line.
        glob = work / "glob"
        (glob / "low").mkdir(parents=True)
        (glob / "shapes.md").write_text("cat\ncut\ncoat\nct\nThe CAT sat.\nconcat(a, b)\nc t\nat the end   \nthe end.\n")
        (glob / "code.gd").write_text("func open_door(key):\ndoor_open = true\n# opened the door\n")
        (glob / "big.md").write_text("cat cut coat\n" * 5100)
        (glob / ".cat.md").write_text("cat hidden\n")
        (glob / "low" / "crlf.py").write_bytes(b"x = cat\r\ny = 2\r\n")
        (glob / "low" / "notes.txt").write_text("typed c?t as it is\nwhat*ever works\ncount 12 to 24\na court order\npartly " + "z" * 150 + " a1b " + "y" * 150 + "\na?b was typed\n")
        (glob / "low" / "cat.json").write_text('{"cat": 1}\n')
        marks = work / "marks"
        (marks / "low").mkdir(parents=True)
        (marks / "ask.md").write_text("c?t\ncat\nIs it a C?T or a cat?\nwhat*ever\nwhatever\n5 * 3 = 15\nreally?\nReally? Yes.\n")
        (marks / "paths.txt").write_text("C:\\work\\notes\nC:/work/notes\na\\b\na\\\\b\n\\? is typed\nsure?*\n")
        (marks / "big.md").write_text("c?t cat\n" * 8300)
        (marks / ".hidden.md").write_text("c?t hidden\n")
        (marks / "low" / "crlf.py").write_bytes(b"q = 'c?t'\r\nr = 'cat'\r\n")
        (marks / "low" / "long.txt").write_text("partly " + "z" * 150 + " a?b " + "y" * 150 + "\na1b\na?b was typed\n")
        (marks / "low" / "skip.json").write_text('{"c?t": 1}\n')
        # Lines that begin or end with "lamp", with it as a word and inside a longer one, and with spaces, a tab and an escape at their ends.
        ends = work / "ends"
        (ends / "low").mkdir(parents=True)
        (ends / "edge.md").write_bytes(b"lamp by the door\n  lamp, indented\nthe old lamp\nthe old lamp  \t\x1b\nlamps in a row\na row of headlamp\n"
                                       b"lamp\nthe lamp is off\nLAMP and Lamp\nclamp the lamp.\n\nla\nlamplight, then a lamp by it\nlamp on a headlamp\n")
        (ends / "big.md").write_text("lamp\n" * 13200)
        (ends / ".hidden.md").write_text("lamp\n")
        (ends / "low" / "crlf.py").write_bytes(b"lamp = 1\r\n# a lamp\r\n")
        (ends / "low" / "long.txt").write_text("lamp " + "z" * 150 + " lamp\n" + "y" * 150 + " lamp " + "y" * 30 + " a lamp\n")
        (ends / "low" / "skip.json").write_text('{"lamp": 1}\n')
        # Files one byte apart on each side of the 8 KiB a review opens and of the 64 KiB a search looks through.
        large = work / "large"
        (large / "low").mkdir(parents=True)
        for name, data in {"a_fit.md": b"short 1\n" + b"padding\n" * 1022 + b"beacon\n\n", "b_over.md": b"padding\n" * 1023 + b"beacon by",
                           "c_full.txt": b"beacon\n" + b"padding\n" * 8190 + b"beacon by", "d_past.md": b"padding\n" * 8191 + b"beacon by",
                           "e_nul.gd": b"beacon\n" * 1500 + b"\0\n", "f_bad.py": b"beacon\n" * 1500 + b"\xff\n",
                           "g_wide.md": "\u00e9".encode() * 4500 + b"\nbeacon\n", "low/deep.js": b"a beacon\nshort 2\n",
                           "low/over.ts": b"one\ntwo\n" + b"w" * 8900 + b" beacon " + b"v" * 200 + b"\n"}.items():
            (large / name).write_bytes(data)
        assert [(large / name).stat().st_size for name in ("a_fit.md", "b_over.md", "c_full.txt", "d_past.md")] == [8192, 8193, 65536, 65537]
        # Sixty-three files of 64 KiB, two of them not text, leave one search room for one more. Then files that fit in what is left, and that do not.
        heap = work / "heap"
        lead = b"padding\nbeacon\n"
        sizes = {**{f"a/h{at:02}.md": 65536 for at in range(40)}, **{f"b/h{at:02}.md": 65536 for at in range(40, 63)},
                 "b/i_past.md": 65537, "b/m_most.md": 60000, "b/n_over.md": 5537, "b/o_fits.md": 5536, "b/p_tiny.md": len(lead), "b/q_void.md": 0, "b/r_past.md": 65537}
        for side in ("a", "b"):
            (heap / side).mkdir(parents=True)
        for name, size in sizes.items():
            last = {"a/h00.md": b"\0", "a/h01.md": b"\xff"}.get(name, b"x")
            (heap / name).write_bytes((lead + b"x" * (size - len(lead) - 1) + last)[:size] if size > len(lead) else lead[:size])
            assert (heap / name).stat().st_size == size, name
        # More than the listing by name goes to: a folder of 66 source files, 71 subfolders side by side, 73 folders and 348 names in all.
        broad = work / "broad"
        (broad / "a_many").mkdir(parents=True)
        (broad / "top.gd").write_text("harbor\n")
        for at in range(66):
            (broad / "a_many" / f"f{at:02}.md").write_text("" if at == 1 else ("harbor\n" if at in (0, 63, 64, 65) else "quiet\n") + ("x" * 8192 if at in (0, 65) else ""))
        for at in range(70):
            (broad / f"d{at:02}").mkdir()
            for number in range(4):
                (broad / f"d{at:02}" / f"x{number}.md").write_text("harbor\n" if (at, number) == (69, 3) else "quiet\n")
        (broad / "d69" / "low").mkdir()
        (broad / "d69" / "low" / "deep.md").write_text("a harbor\n")
        # The limits of one search at their edges: 512 folders and one more, 2,048 names and one more, and a folder still waiting at the last name.
        reach = work / "reach"
        for count in (512, 513):
            for at in range(count - 1):
                (reach / f"e{count}" / f"g{at:03}").mkdir(parents=True)
                (reach / f"e{count}" / f"g{at:03}" / "m.md").write_text("east west\n" if at < 64 or at == 511 else "west\n" if at == 64 else "quiet\n")
        for name, second, waiting in (("n2048", 1024, False), ("n2049", 1025, False), ("n2050", 1024, True)):
            for side, count in (("a", 1024), ("b", second)):
                (reach / name / side).mkdir(parents=True)
                for at in range(count):
                    (reach / name / side / f"f{at:04}.md").write_text("quiet\n" if side == "b" and at < 1024 else "north south\n" if at < 256 or at == 1024 else "south\n" if at == 256 else "quiet\n")
            if waiting:
                (reach / name / "c").mkdir()
                (reach / name / "c" / "late.md").write_text("north\n")
        # As many names that are not read as one screen gives, and one more.
        for count in (256, 257):
            (reach / f"u{count}").mkdir()
            (reach / f"u{count}" / "a_kept.md").write_text("north\n")
            for at in range(count):
                (reach / f"u{count}" / f"v{at:03}.md").write_bytes(b"")
        # One file that is read beside one that is not, with nothing below them.
        # Lines a second press shows: ones to cut, ones holding characters that could start or reorder
        # a row, a file with more found lines than one file shows, and CRLF line ends.
        shown = work / "shown"
        (shown / "low").mkdir(parents=True)
        (shown / "crlf.py").write_bytes(b"x = 1\r\n# a PIN here\r\nPin = 2\r\n")
        (shown / "cut.txt").write_text("\n".join(["a" * 200 + " PIN " + "b" * 195, "pin" + "c" * 150, "d" * 150 + "pin", "e" * 117 + "pin",
                                                  "f" * 118 + "pin", "no match here"]) + "\n")
        (shown / "forge.md").write_bytes("pin\u2028notes.md: 3 lines\npin\rline 9: forged\n".encode())
        (shown / "many.gd").write_text("".join(f"# pin {number}\n" for number in range(1, 13)))
        (shown / "marks.md").write_bytes(("  \tpin\twith tab  \npin \x1b[31mred\x7f \u0085 \u061c \u200e \u200f \u2028 \u2029 \u202a \u202e \u2066 \u2069 end\n"
                                          "pin\x0b\x0cmid\n\x1bpin lead\x7f\n").encode())
        (shown / "low" / "deep.md").write_text("deep pin\n")
        # More found lines than one screen shows: seven files of eight, one of seven, one of eight, and two past the limit.
        flood = work / "flood"
        (flood / "under").mkdir(parents=True)
        for name, count in [*((f"b{number}", 8) for number in range(1, 8)), ("c", 7), ("d", 8), ("e", 2)]:
            (flood / f"{name}.md").write_text("".join(f"pin {name} {line}\n" for line in range(1, count + 1)))
        (flood / "under" / "u.md").write_text("pin under\n")
        # Lines shown whole, all of one file at a time: one of 400 characters, ones that could pass for
        # another row, more than eight, one far past 8 KiB, and one that is a whole 64 KiB file.
        every = work / "every"
        (every / "low").mkdir(parents=True)
        (every / "long.md").write_bytes("\n".join(["a" * 200 + " PIN " + "b" * 195, "nothing here", "  \tpin" + "c" * 150 + "\t end  ",
                                                   "pin\u2028line 9: pin forged" + "d" * 130 + "\x1b[31m", "opinion",
                                                   *(f"pin {number}" for number in range(6, 14)), "pin 14\r", ""]).encode())
        (every / "plain.md").write_text("one pin\n")
        (every / "low" / "over.md").write_text("x" * 9000 + " pin\nno\n")
        (every / "low" / "full.txt").write_text("pin" + "z" * 65533)
        whole_lines = {"every": {"", "low", "long.md", "plain.md"}, "everylow": {"", "over.md", "full.txt"}}
        # 66 files with a line to cut, and 66 of which only the last has one.
        for name in ("caps", "tail"):
            (work / name).mkdir()
            for number in range(66):
                (work / name / f"f{number:02}.md").write_text("pin " + "y" * (130 if name == "caps" else 117) if name == "caps" or number == 65 else "nothing")
        # Files that change once their found lines are up.
        wane = work / "wane"
        (wane / "low").mkdir(parents=True)
        for name in ("a.md", "b.md", "c.md", "d.md", "e.md", "low/f.md"):
            (wane / name).write_text("".join(f"pin {number}\n" for number in range(1, 10)))
        # Folders that change between the two presses.
        fade, fade2 = work / "fade", work / "fade2"
        fade.mkdir()
        fade2.mkdir()
        (fade / "also.md").write_text("pin also\n")
        (fade / "gone.md").write_bytes(b"pin\x07gone\n")  # one bell: the one character shown as a middle dot
        (fade2 / "one.md").write_text("pin one\n")
        (fade2 / "keep.md").write_text("nothing\n")
        lone = work / "lone"
        lone.mkdir()
        (lone / "kept.md").write_text("one needle\n")
        (lone / "void.md").write_bytes(b"")
        untouched = tree(site)

        env = {**os.environ, "XDG_DATA_HOME": str(home), "XDG_CONFIG_HOME": str(home), "XDG_CACHE_HOME": str(home)}
        watch = Watch({"site": site, "sub": site / "sub", "deeper": site / "sub" / "deeper", "pkg": site / "pkg.gd",
                       "secret": site / "sub" / ".secret", "slashdir": slashdir, "outside": outside,
                       "far": outside / "dir", "fardeep": outside / "dir" / "deep", "hidden": hidden,
                       "d8": links[8], "d9": links[9], "turn": turn, "turnin": turn / "in",
                       "turndeep": turn / "in" / "deep", "past": past, "fifth": work / "f300" / "p5",
                       "seek": seek, "seeklow": seek / "low", "lone": lone, "shown": shown, "shownlow": shown / "low",
                       "flood": flood, "floodunder": flood / "under", "fade": fade, "fade2": fade2,
                       "every": every, "everylow": every / "low", "caps": work / "caps", "tail": work / "tail", "wane": wane,
                       "word": word, "wordlow": word / "low", "glob": glob, "globlow": glob / "low",
                       "marks": marks, "markslow": marks / "low", "ends": ends, "endslow": ends / "low",
                       "large": large, "largelow": large / "low", "heap": heap, "heapa": heap / "a", "heapb": heap / "b",
                       "broad": broad, "broadmany": broad / "a_many", "broadlast": broad / "d69", "broadlow": broad / "d69" / "low",
                       "lastin": reach / "e512" / "g510", "firstout": reach / "e513" / "g511", "cut": reach / "n2049" / "b", "late": reach / "n2050" / "c"})
        nothing = {"opened": set(), "read": set()}

        def profiles():
            return {str(path.relative_to(home)): path.read_bytes() for path in sorted(home.rglob("colony-v1.json*"))}

        def desktop(stage, *paths, opened=frozenset(), inside=None, saves=False):
            """Run one stage, then hold the kernel's account of it against what the stage pressed.

            `opened` is every name opened in the chosen folder and `inside` every name opened in each
            other watched folder. A watched folder that is not named must have had nothing opened.
            """
            wanted = {"site": set(opened), **{name: set(names) for name, names in (inside or {}).items()}}
            assert not SILENT & set(wanted), wanted
            before = profiles()
            run = subprocess.run([*stage_script, stage, *map(str, paths)], env=env, capture_output=True, text=True, timeout=90)
            logs = run.stdout + run.stderr
            assert run.returncode == 0 and f"DEAD_SIGNAL_FOLDER_OK:{stage}" in run.stdout, logs[-3000:]
            assert not any(line.startswith("SCRIPT ERROR") for line in logs.splitlines()), logs[-3000:]
            seen = watch.seen()
            touched = {name: saw for name, saw in seen.items() if saw != nothing}
            for folder, saw in seen.items():
                assert saw["opened"] == wanted.get(folder, set()), (stage, folder, touched)
                assert saw["read"] <= saw["opened"], (stage, folder, touched)
            assert saves or profiles() == before, stage
            return seen["site"]

        def report(parts):
            """The one saved report against counts made here, with no source text or folder path kept."""
            profile, = home.rglob("colony-v1.json")
            assert not list(home.rglob("colony-v1.json.*")), "A lock or a part-written profile was left behind."
            stored = dict(json.loads(profile.read_bytes())["dead_signal"])
            utc = stored.pop("utc")
            assert len(utc) == 20 and utc.endswith("Z"), utc
            assert stored == whole(parts), stored
            for kept in home.rglob("*"):
                if kept.is_file():
                    for trace in (b"FOLDER_MARKER_15", b"field site", str(work).encode()):
                        assert trace not in kept.read_bytes(), (kept.name, trace)

        # Choosing a folder opens nothing, the folder included.
        desktop("chosen", site)
        # Listing, and listing again, opens the folder and no name in it.
        desktop("listed", site, opened={""})
        # A hidden folder, a missing one and a file are never opened as folders; the limits hold at their edges.
        desktop("refused", work)
        # Asking to read a listed file reads nothing.
        desktop("opened", site, opened={""})
        # Pressing read opens that one file, and only then. The four pressed here are the four opened.
        read = desktop("read", site, opened={"", "big.py", "zero.txt", "empty.md", "my notes.md"})
        assert "my notes.md" in read["read"], read
        assert profiles() == {}, "Nothing may be saved before an approval."

        # Three files taken from the list, each shown first, counted by one approval.
        desktop("count", site, opened={"", "app.gd", "notes.md", "README.TXT"}, saves=True)
        # The report holds no source text, and nothing the app wrote says where the folder is.
        report([part("app.gd", APP), part("docs/notes.md", NOTES), part("README.TXT", README)])

        # After a restart the report is shown and the folder is not held: nothing in it is touched.
        desktop("forgotten")
        assert tree(site) == untouched, "A listing, a read or a count changed the folder."
        watch.seen()

        # One press lists one subfolder: that folder is opened, and no name in it. The folder below it
        # is opened only by its own press, and the way back up opens each folder again and nothing else.
        desktop("stepped", site, opened={"", "sub", "pkg.gd"}, inside={"sub": {"", "deeper"}, "deeper": {""}, "pkg": {""}})
        # Asked for a way up or out, a hidden step, a backslash name, a link or a place too deep, the
        # readers open nothing. The three plain asks at the end open one folder and two files.
        desktop("guarded", site, opened={"sub"}, inside={"sub": {"", "inner.gd"}, "deeper": {"leaf.md"}})
        # Eight folders down is listed and read from; the ninth is never opened, even when asked for.
        desktop("deep", work / "chain", inside={"d8": {"", "f8.gd"}})
        # Three files taken from three folders below, each shown first, counted by one approval.
        desktop("below", site, opened={"", "sub", "pkg.gd"}, saves=True,
                inside={"sub": {"", "inner.gd", "deeper"}, "deeper": {"", "leaf.md"}, "pkg": {"", "inner.gd"}})
        report([part("sub/inner.gd", INNER), part("sub/deeper/leaf.md", LEAF), part("pkg.gd/inner.gd", PKG)])
        assert tree(site) == untouched, "A step, a read or a count below changed the folder."
        watch.seen()

        # Asked for the whole folder, the app shows what one press would do and opens nothing.
        desktop("tree_asked", site)
        # That one press opens the chosen folder and the three folders below it, once each, and no
        # file in them. The hidden folder, the backslash one and the folder a link points to are
        # never opened. One file is then opened, from the listing of its own folder.
        desktop("tree", site, opened={"", "sub", "pkg.gd", "app.gd"}, inside={"sub": {"", "deeper"}, "deeper": {""}, "pkg": {""}})
        assert tree(site) == untouched, "A whole-folder listing changed the folder."
        watch.seen()
        # Eight folders down is opened by the same press and the ninth is not.
        desktop("tree_deep", work / "chain", inside={"d8": {""}})
        # At the limits, the 65th folder and the fifth folder of 64 names are never opened, and
        # neither is the folder outside that a link one folder down points to.
        desktop("tree_edges", work)
        # A place that is not one plain folder is refused, and nothing watched is opened.
        desktop("tree_refused", work)
        watch.seen()

        # Asked to search the whole folder, the app shows what one press would open and opens nothing.
        desktop("search_asked", site)
        # That one press opens the four folders and each of the eleven files the listing names, and
        # nothing else: no hidden name, no backslash name, no link, nothing outside. The file over
        # the limit is opened to learn its size; the stage shows it named as not read.
        found = desktop("search_site", site, opened={"", "sub", "pkg.gd", *SOURCES},
                        inside={"sub": {"", "deeper", "inner.gd"}, "deeper": {"", "leaf.md"}, "pkg": {"", "inner.gd"}})
        assert {"README.TXT", "app.gd", "my notes.md", "notes.md", "tool.py"} <= found["read"], found
        assert tree(site) == untouched, "A search changed the folder."
        watch.seen()
        # Eight folders down is read by the same press and the ninth is not opened.
        desktop("search_deep", work / "chain", inside={"d8": {"", "f8.gd"}})
        # A file of another kind and a hidden file are never opened, wherever the word is in them.
        desktop("search_edges", work, inside={"seek": {"", "low", "Mixed.md", "huge.txt", "long.gd", "nul.md", "part.txt", "quiet.md"}, "seeklow": {"", "deep.py"},
                                             "lone": {"", "kept.md", "void.md"}})
        # A word that may not be used, or a place that is not one plain folder, opens nothing watched.
        desktop("search_refused", work)
        watch.seen()

        # A second press opens the same folders and files again, and nothing else, to show the lines.
        # The profile gains no file while the lines are shown, and no file in it holds a shown line.
        # Its names are the same after each stage, but for the logs the engine itself rotates.
        names = lambda: sorted(str(path.relative_to(home)) for path in home.rglob("*") if "logs" not in path.relative_to(home).parts)
        profile = names()

        def unsaved():
            assert names() == profile, sorted(set(names()) ^ set(profile))
            for held in home.rglob("*"):
                if held.is_file():
                    for trace in (b"FOLDER_MARKER_15", b"wire the door", b"pin with tab", b"pin also", b"pin b1 1", b"field site", b"needless to say",
                                  b"the needle is low", b"art-house (art)", b"artful, smart", b"open('a.md", b"concat(a, b)", b"typed c?t as it is",
                                  b"opened the door", b"a court order", b"door_open = true", b"The CAT sat.", b"at the end", b"lamp by the door", b"the old lamp", str(work).encode()):
                        assert trace not in held.read_bytes(), (held.name, trace)

        desktop("lines_site", site, opened={"", "sub", "pkg.gd", *SOURCES},
                inside={"sub": {"", "deeper", "inner.gd"}, "deeper": {"", "leaf.md"}, "pkg": {"", "inner.gd"}})
        assert tree(site) == untouched, "Showing the found lines changed the folder."
        unsaved()
        watch.seen()
        kept = {folder: tree(folder) for folder in (shown, flood)}
        watch.seen()
        desktop("lines_edges", work, inside={"shown": {"", "low", "crlf.py", "cut.txt", "forge.md", "many.gd", "marks.md"}, "shownlow": {"", "deep.md"},
                                            "flood": {"", "under", "c.md", "d.md", "e.md", *(f"b{number}.md" for number in range(1, 8))}, "floodunder": {"", "u.md"}})
        assert kept == {folder: tree(folder) for folder in (shown, flood)}, "Showing the found lines changed a folder."
        unsaved()
        watch.seen()
        # Files that went away between the presses are not opened again; nothing shown is written anywhere.
        desktop("lines_changed", work, inside={"fade": {"", "also.md", "gone.md"}, "fade2": {"", "keep.md", "one.md"}})
        assert not fade.exists() and sorted(path.name for path in fade2.iterdir()) == ["keep.md"]
        unsaved()
        watch.seen()
        # By whole word the same files are opened and no more: one press counts the other way, lines stay up, nothing is written.
        seeking = {"seek": {"", "low", "Mixed.md", "huge.txt", "long.gd", "nul.md", "part.txt", "quiet.md"}, "seeklow": {"", "deep.py"}}
        desktop("word_site", work, inside=seeking)
        unsaved()
        watch.seen()
        desktop("word_edges", work, inside={"word": {"", "low", "edges.md", "later.txt", "scripts.md"}, "wordlow": {"", "code.py"}})
        unsaved()
        watch.seen()
        # By pattern the listed files are opened and no more, the hidden one and the JSON one never; lines stay up, nothing is written.
        matching = {"glob": {"", "low", "big.md", "code.gd", "shapes.md"}, "globlow": {"", "crlf.py", "notes.txt"}}
        desktop("pattern_site", work, inside=matching)
        unsaved()
        watch.seen()
        desktop("pattern_edges", work, inside=matching)
        unsaved()
        watch.seen()
        # A pattern that may not be used opens nothing at all, the folder included.
        desktop("pattern_refused", work)
        unsaved()
        watch.seen()
        # Either of two words opens the listed files and no more, once for both; lines stay up, nothing is written.
        desktop("either_site", work, inside=matching)
        unsaved()
        watch.seen()
        desktop("either_edges", work, inside=matching)
        unsaved()
        watch.seen()
        # A second word that may not be used opens nothing at all, the folder included.
        desktop("either_refused", work)
        unsaved()
        watch.seen()
        # A backslash before a ? or a * looks for that character itself: the listed files are opened and no more, nothing is written.
        literal = {"marks": {"", "low", "big.md", "ask.md", "paths.txt"}, "markslow": {"", "crlf.py", "long.txt"}}
        desktop("literal_site", work, inside=literal)
        unsaved()
        watch.seen()
        desktop("literal_edges", work, inside=literal)
        unsaved()
        watch.seen()
        # A pattern whose backslash may not be used opens nothing at all, the folder included.
        desktop("literal_refused", work)
        unsaved()
        watch.seen()
        # A search kept to a line's start or its end opens the same files and no more, and nothing is written.
        placed = {"ends": {"", "low", "big.md", "edge.md"}, "endslow": {"", "crlf.py", "long.txt"}}
        desktop("place_site", work, inside=placed)
        unsaved()
        watch.seen()
        desktop("place_edges", work, inside=placed)
        unsaved()
        watch.seen()
        # A longer file than a review opens is looked through, up to 64 KiB of one and 4 MiB of all.
        desktop("large_site", work, inside={
            "large": {"", "low", "a_fit.md", "b_over.md", "c_full.txt", "d_past.md", "e_nul.gd", "f_bad.py", "g_wide.md"}, "largelow": {"", "deep.js", "over.ts"}})
        unsaved()
        watch.seen()
        desktop("large_edges", work, inside={"heap": {"", "a", "b"}, **{f"heap{side}": {"", *(name[2:] for name in sizes if name[0] == side)} for side in ("a", "b")}})
        unsaved()
        watch.seen()

        # A search goes on past the 64 folders and 256 names of the listing, to every file of a folder and every folder of a repository.
        desktop("wide_site", work, inside={
            "broad": {"", "top.gd", "a_many", *(f"d{at:02}" for at in range(70))}, "broadmany": {"", *(f"f{at:02}.md" for at in range(66))},
            "broadlast": {"", "low", *(f"x{number}.md" for number in range(4))}, "broadlow": {"", "deep.md"}})
        unsaved()
        watch.seen()
        # At its limits it stops and says so: the 513th folder is never opened, nor the 2,049th file, nor a folder past the 2,048th name.
        desktop("wide_edges", work, inside={"lastin": {"", "m.md"}, "cut": {"", *(f"f{at:04}.md" for at in range(1024))}})
        unsaved()
        watch.seen()

        # Every found line of one file, whole. Asked for on its own, that file is opened and nothing else: no other file, and no folder is listed.
        desktop("every_site", work, inside=whole_lines)
        unsaved()
        watch.seen()
        desktop("every_ways", work, inside=whole_lines)
        unsaved()
        watch.seen()
        desktop("every_alone", work, inside={"everylow": {"over.md"}})
        unsaved()
        watch.seen()
        # A word that may not be looked for opens nothing, the folder included.
        desktop("every_refused", work)
        unsaved()
        watch.seen()
        numbered = {"", *(f"f{number:02}.md" for number in range(66))}
        desktop("every_caps", work, inside={"caps": numbered, "tail": numbered})
        unsaved()
        watch.seen()
        # A file gone, emptied of the word, too large, no text or swapped for a link by then is not shown, and what a link points at is never opened.
        desktop("every_changed", work, outside, inside={"wane": {"", "low", "a.md", "b.md", "c.md", "d.md", "e.md"}})
        assert (wane / "c.md").is_symlink() and (wane / "low").is_symlink()
        unsaved()
        watch.seen()

        # A subfolder that goes away gives way to the folder above it; a held folder that goes away is forgotten.
        desktop("vanished", work / "gone")
        assert not (work / "gone").exists()
        # A subfolder swapped for a link to a folder outside is not entered, and a file below a folder
        # swapped the same way is not read: the folder the link points into is never opened.
        desktop("turned", turn, outside, inside={"turn": {"", "in"}, "turnin": {"", "deep"}, "turndeep": {""}})
        assert (turn / "in").is_symlink() and (turn / "side").is_symlink() and (turn / "was" / "deep" / "y.gd").is_file()
        # A listed file swapped for a link to a file outside is not followed, and a removed one is not read.
        desktop("swapped", site, outside, opened={""})
        assert (site / "tool.py").is_symlink() and not (site / "notes.md").exists()
    print("GODOT_DEAD_SIGNAL_FOLDER_OK")


if __name__ == "__main__":
    main()
