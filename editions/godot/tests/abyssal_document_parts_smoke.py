"""Read a published document longer than one Archive note into ABYSSAL in parts and cite it.

One Archive note holds at most 32 KiB, so the chosen-file reader refuses a longer file. A
second button on the same confirmation screen reads a file of up to 256 KiB once, cuts it at
line ends into parts of at most 32 KiB each, and holds the parts in memory. Each part is then
reviewed and saved as its own note, through the two screens a single file goes through.

A fresh profile first reads a whole published file that nobody on this project wrote, kept
byte for byte and pinned by its SHA-256. It is 38,016 bytes, so the single reader refuses it.
Read in parts it becomes two. What each screen must say and what each part must hold is
derived here from those bytes, and where the cut falls is also written down below. The copy
that was read is replaced on disk before anything is saved, so the notes can only come from
what was read; joined in order they must equal the published text exactly. A second process on
the same profile finds nothing held, searches each note under that note's own line numbers,
has two citations refused, saves three and shows the report, which must point at each note,
line and revision.

A second fresh profile holds the limits on files this test makes: the largest file that is
taken and the first size that is not, a line that fills one part and a line that is one byte
too long, two-byte letters, a missing last line end, carriage returns, a part of blank lines
only, a file short enough to be one note, a file of long lines that makes fifteen parts, the
names and contents the reader refuses, a second file taking the place of the one held, and a
saved note that later changed, which the Archive then stops counting as saved. A third fills
a profile until one more note does not fit, and a part then cannot be saved.

Every step is a separate desktop process that presses the screens' own buttons. The native file
chooser cannot be driven headless, so each path is handed to the read confirmation screen.
No model, no network, no shell and no user file.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
# NOAA NCEI's status file for GHCN-Daily, exactly as served on 2026-12-22 by
# https://www.ncei.noaa.gov/pub/data/ghcn/daily/status.txt. It is a work of the United States
# government (17 U.S.C. 105). The digest pins those bytes.
DOCUMENT = PROJECT / "tests" / "fixtures" / "published" / "ghcn-daily-status.txt"
DOCUMENT_SHA256 = "ee21341a0a7e903b06feca4deb8ad775b1a49a0b8f31ba812fa075867f60f307"
LATER = "NOAA GHCN-Daily status, later lines"
QUOTE = "A new GHCN-Daily system has now been deployed."
INFER = "The status file carries a date in October 2026."
UNKNOWN = "Which stations were given new identifiers in May 2008?"
NOT_A_QUOTE = "Confirmed in source requires the claim to be an exact quote on that line."
NO_SUCH_LINE = "Choose an existing nonempty source line."
MORE = "More lines match. Only the first 10 are listed; add words to narrow the search."
OVER_ALL = "This file is larger than the 256 KiB limit for a file read in parts."
LONG_LINE = "A line of this file is longer than 32 KiB, so the file cannot be cut at line ends."
UNSUPPORTED = "Choose one non-hidden file with a supported text extension."
PART_LIMIT, PARTS_LIMIT = 32768, 8


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def cut(raw):
    """What a reader that fills each part with whole lines makes of these bytes.

    Each part is (first line, last line, text). The checks at the end do not depend on how the
    parts were found: none is over the limit, none could have taken the next line, and joined
    they are the text.
    """
    text = raw.decode("utf-8")
    rows = text.split("\n")
    rows = [row + "\n" for row in rows[:-1]] + ([rows[-1]] if rows[-1] else [])
    parts, held, first = [], [], 1
    for number, row in enumerate(rows, 1):
        if held and len("".join(held + [row]).encode("utf-8")) > PART_LIMIT:
            parts.append((first, number - 1, "".join(held)))
            held, first = [], number
        held.append(row)
    parts.append((first, len(rows), "".join(held)))
    assert "".join(part[2] for part in parts) == text
    assert all(len(part[2].encode("utf-8")) <= PART_LIMIT for part in parts)
    for part, after in zip(parts, parts[1:]):
        assert len((part[2] + after[2].split("\n")[0] + "\n").encode("utf-8")) > PART_LIMIT
    return parts


def shape(parts):
    return [(first, last, len(text.encode("utf-8"))) for first, last, text in parts]


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/abyssal_document_parts_stage.gd", "--", "--abyssal-parts-stage"]

    def run(env, *stage):
        result = subprocess.run(stage_script + list(stage), env=env, capture_output=True, text=True, timeout=180)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"ABYSSAL_PARTS_OK:{stage[0]}" in logs
        assert passed and not any("SCRIPT ERROR" in line for line in logs), result.stdout + result.stderr
        return logs

    raw = DOCUMENT.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == DOCUMENT_SHA256, "the published fixture is not the file that was retrieved"
    assert PART_LIMIT < len(raw) <= PART_LIMIT * PARTS_LIMIT, len(raw)
    fixture_stamp = DOCUMENT.stat().st_mtime_ns
    text = raw.decode("utf-8")
    name = DOCUMENT.name
    parts = cut(raw)
    # Where the cut falls in the published file, written down and not only worked out.
    assert shape(parts) == [(1, 747, 32756), (748, 880, 5260)], shape(parts)
    count = len(parts)
    titles = [f"Imported {name}, part 1 of {count}", LATER]

    def described(index):
        first, last, body = parts[index]
        return {"button": f"Review part {index + 1} of {count} (lines {first} to {last})",
                "label": f"Part {index + 1} of {count} of {name}: lines {first} to {last} of the file. "
                         f"Line 1 of this note is line {first} of the file.",
                "title": f"Imported {name}, part {index + 1} of {count}",
                "save_as": titles[index],
                "saved": f"Part {index + 1} of {count}, lines {first} to {last}, is saved as: ",
                "sha256": digest(body), "bytes": len(body.encode("utf-8"))}

    def matching(body, fragment):
        return [number for number, line in enumerate(body.split("\n"), 1) if fragment.lower() in line.lower()]

    def listed(body, fragment):
        # A search lists the first ten matching lines, each cut sixty characters either side
        # of the match, and says so when more lines match.
        lines, rows = body.split("\n"), []
        if not matching(body, fragment):
            return "No matches."
        for number in matching(body, fragment)[:10]:
            line = lines[number - 1]
            at = line.lower().find(fragment.lower())
            rows.append(f"Line {number}: {line[max(0, at - 60):at + len(fragment) + 60]}")
        return "\n".join(rows + ([MORE] if len(matching(body, fragment)) > 10 else []))

    early, late = parts[0][2], parts[1][2]
    offset = parts[1][0] - 1
    file_lines = text.split("\n")
    quoted_in_file, = [number for number, line in enumerate(file_lines, 1) if QUOTE in line]
    quoted = quoted_in_file - offset
    assert quoted_in_file == 851 and quoted == 104, quoted_in_file
    # The same number in the earlier note is some other line, and the later note is shorter
    # than the quoted line's number in the file.
    assert early.split("\n")[quoted - 1].strip() and QUOTE not in early
    assert quoted_in_file > parts[1][1] - offset
    assert matching(early, "PRCP") == [17, 437, 566, 582] and matching(late, "PRCP") == [805 - offset]
    assert len(matching(early, "source")) > 10 and not matching(early, "first") and matching(late, "first") == [852 - offset]
    assert file_lines[3] == "October 1, 2026"

    with tempfile.TemporaryDirectory() as temp:
        temp = Path(temp)

        def fresh(label):
            home = temp / label
            env = os.environ.copy()
            env.update({"XDG_DATA_HOME": str(home / "data"), "XDG_CONFIG_HOME": str(home / "config"),
                        "XDG_CACHE_HOME": str(home / "cache")})
            return home, env

        # The published file, read in parts from a copy that is replaced before anything is saved.
        home, env = fresh("published")
        chosen = temp / "chosen"
        chosen.mkdir()
        copy = chosen / name
        copy.write_bytes(raw)
        other = "This copy was replaced after it was read.\n"
        plan_file = temp / "published.json"
        plan_file.write_text(json.dumps({
            "source": str(copy), "other": other,
            "summary": f"{name}: {len(raw)} bytes and {parts[-1][1]} lines, in {count} parts cut at line ends.",
            "parts": [described(index) for index in range(count)]}), encoding="utf-8")
        run(env, "published", str(plan_file))
        profile, = home.rglob("colony-v1.json")
        notes = json.loads(profile.read_bytes())["notes"]
        assert notes == {titles[0]: early, titles[1]: late}, "the saved notes are not the parts that were read"
        assert notes[titles[0]] + notes[titles[1]] == text, "the notes joined are not the published text"
        assert copy.read_text(encoding="utf-8") == other, "the copy on disk was not replaced"
        assert DOCUMENT.read_bytes() == raw and DOCUMENT.stat().st_mtime_ns == fixture_stamp

        # Another run: nothing is held, and each note is searched and cited under its own lines.
        cite_file = temp / "cite.json"
        claims = [[titles[1], QUOTE, 2, quoted, file_lines[quoted_in_file - 1]],
                  [titles[0], INFER, 1, 4, file_lines[3]],
                  [titles[1], UNKNOWN, 0, 0, ""]]
        cite_file.write_text(json.dumps({
            "notes": sorted(titles),
            "finds": [[titles[0], "PRCP", listed(early, "PRCP")], [titles[1], "PRCP", listed(late, "PRCP")],
                      [titles[0], "source", listed(early, "source")], [titles[1], "first", listed(late, "first")],
                      [titles[0], "first", listed(early, "first")]],
            "refusals": [[titles[0], QUOTE, 2, quoted, NOT_A_QUOTE], [titles[1], INFER, 1, quoted_in_file, NO_SUCH_LINE]],
            "claims": claims}), encoding="utf-8")
        logs = run(env, "cite", str(cite_file))
        report, = [json.loads(line.partition(":")[2]) for line in logs if line.startswith("ABYSSAL_PARTS_REPORT:")]
        groups = report["claims"]
        rows = {row["claim"]: row for group in groups.values() for row in group}
        assert [len(groups[key]) for key in ("confirmed_in_source", "inferred", "unknown")] == [1, 1, 1], groups
        for title, claim, _kind, line, _shown in claims:
            revision = json.dumps(["abyssal-archive-revision-v1", title, notes[title]], ensure_ascii=False, separators=(",", ":"))
            row = rows[claim]
            assert (row["note"], row["source_line"], row["status"]) == (title, line, "current"), row
            assert row["source_revision_sha256"] == digest(revision), claim
        assert json.loads(profile.read_bytes())["notes"] == notes
        assert DOCUMENT.read_bytes() == raw and DOCUMENT.stat().st_mtime_ns == fixture_stamp

        # The limits, on files made here.
        home, env = fresh("limits")
        folder = temp / "made"
        folder.mkdir()

        def numbered(lines, end="\n", width=64):
            return "".join(f"line {number:04d} ".ljust(width - len(end), ".") + end for number in range(1, lines + 1))

        largest = numbered(4096)
        files = {
            "max.txt": largest.encode(),
            "over.txt": (largest + "x").encode(),
            "exact.txt": ("head\n" + "x" * (PART_LIMIT - 1) + "\ntail\n").encode(),
            "longline.txt": ("head\n" + "x" * PART_LIMIT + "\ntail\n").encode(),
            "wide.txt": "".join(f"{number:03d} " + "é" * 98 + "\n" for number in range(1, 401)).encode("utf-8"),
            "nonl.txt": numbered(600)[:-1].encode(),
            "crlf.txt": numbered(700, "\r\n").encode(),
            "blank.txt": ("\n" * PART_LIMIT + "tail\n").encode(),
            "small.txt": numbered(141)[:9000].encode(),
            "tall.txt": (("x" * (PART_LIMIT // 2) + "\n") * 15).encode(),
            ".hidden.txt": b"hidden\n",
            "notes.rtf": b"not a supported kind\n",
            "nul.txt": b"zero\x00byte\n",
            "latin.txt": b"caf\xe9\n",
            "empty.txt": b"  \n\n",
        }
        assert len(files["max.txt"]) == PART_LIMIT * PARTS_LIMIT and len(files["over.txt"]) == PART_LIMIT * PARTS_LIMIT + 1
        assert len(files["small.txt"]) == 9000
        cuts = {key: cut(files[key]) for key in ("max.txt", "exact.txt", "wide.txt", "nonl.txt", "crlf.txt", "blank.txt", "small.txt", "tall.txt")}
        assert shape(cuts["max.txt"]) == [(512 * index + 1, 512 * index + 512, PART_LIMIT) for index in range(8)]
        assert shape(cuts["exact.txt"]) == [(1, 1, 5), (2, 2, PART_LIMIT), (3, 3, 5)]
        assert shape(cuts["wide.txt"]) == [(1, 163, 32763), (164, 326, 32763), (327, 400, 14874)]
        assert shape(cuts["nonl.txt"]) == [(1, 512, PART_LIMIT), (513, 600, 5631)]
        assert shape(cuts["crlf.txt"]) == [(1, 512, PART_LIMIT), (513, 700, 12032)]
        assert shape(cuts["blank.txt"]) == [(1, PART_LIMIT, PART_LIMIT), (PART_LIMIT + 1, PART_LIMIT + 1, 5)]
        assert shape(cuts["small.txt"]) == [(1, 141, 9000)]
        # No two of these lines fit one part, so a file under the size limit can make fifteen parts.
        # It cannot make sixteen: a part ends only when the next line does not fit, so any two parts
        # in a row hold more than one part's limit together, and eight such pairs pass the size limit.
        assert len(files["tall.txt"]) == 245775 and shape(cuts["tall.txt"]) == [(number, number, PART_LIMIT // 2 + 1) for number in range(1, 16)]
        for key, content in files.items():
            (folder / key).write_bytes(content)
        stamps = {key: (folder / key).stat().st_mtime_ns for key in files}
        (folder / "plan.json").write_text(json.dumps({
            "cuts": {key: [[first, last, len(body.encode("utf-8")), digest(body)] for first, last, body in found]
                     for key, found in cuts.items()},
            "refused": {"over.txt": OVER_ALL, "longline.txt": LONG_LINE, ".hidden.txt": UNSUPPORTED,
                        "notes.rtf": UNSUPPORTED, "nul.txt": "Choose a small UTF-8 text file.",
                        "latin.txt": "Choose a nonempty UTF-8 text file.", "empty.txt": "Choose a nonempty UTF-8 text file.",
                        "missing.txt": "This file could not be opened."},
            "unchanged": "This file is larger than the 8 KiB review limit."}), encoding="utf-8")
        run(env, "limits", str(folder))
        profile, = home.rglob("colony-v1.json")
        notes = json.loads(profile.read_bytes())["notes"]

        def saved(key, replaced=None):
            found = cuts[key]
            return [notes[(replaced or {}).get(index, f"Imported {key}, part {index} of {len(found)}")]
                    for index in range(1, len(found) + 1)]

        assert len(notes) == 14, sorted(notes)
        assert "".join(saved("wide.txt")).encode("utf-8") == files["wide.txt"], "a letter of two bytes was cut or lost"
        assert notes["Imported max.txt, part 3 of 8"] == "changed elsewhere\n"
        assert "".join(saved("max.txt", {3: "max.txt, part 3 again"})).encode() == files["max.txt"], "the largest file was not saved whole"
        # The text box a part is shown in keeps no carriage returns, so a file with Windows line
        # ends is saved with plain ones. Nothing else of it changes.
        assert "".join(saved("crlf.txt")).encode() == files["crlf.txt"].replace(b"\r\n", b"\n")
        assert not any("small" in title or "blank" in title for title in notes)
        for key, content in files.items():
            assert (folder / key).read_bytes() == content and (folder / key).stat().st_mtime_ns == stamps[key], key

        # A profile with no room left: the part is not saved, and the screen says so.
        home, env = fresh("full")
        two = temp / "two.txt"
        two.write_bytes(numbered(600).encode())
        logs = run(env, "full", str(two))
        filled, = [int(line.partition(":")[2]) for line in logs if line.startswith("ABYSSAL_PARTS_FULL:")]
        profile, = home.rglob("colony-v1.json")
        assert profile.stat().st_size <= 1048576
        notes = json.loads(profile.read_bytes())["notes"]
        assert len(notes) == filled and all(title.startswith("fill ") for title in notes), sorted(notes)[:3]
        assert profile.stat().st_size + PART_LIMIT > 1048576, "the profile was not full"

    print("GODOT_ABYSSAL_DOCUMENT_PARTS_OK")


if __name__ == "__main__":
    main()
