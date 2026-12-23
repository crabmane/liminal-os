"""Read a published document longer than 8 KiB into ABYSSAL through the desktop and cite it.

The chosen-file reader of the evidence archive takes a file as large as an Archive note may
be: 32 KiB, counted in bytes. This rehearsal first holds that boundary on a fresh profile: a
file of exactly 32,768 bytes is read, shown whole and saved, one of 32,769 bytes is refused
and nothing of it is saved, and the two older readers still refuse a 9,000-byte file.

A second fresh profile then reads a whole published file that nobody on this project wrote,
kept byte for byte and pinned by its SHA-256. It is 20,377 bytes, so an 8 KiB reader could
not have opened it. Everything asked of the archive is derived here from those bytes: searches
that reach lines past the 8 KiB and 16 KiB marks, a search with exactly ten matching lines, and
searches with more, which list the first ten and say that more lines match; citations that
must be refused; then an exact quote from past the 16 KiB mark, an inference from a line past
the 8 KiB mark and an open question. The saved note must equal the file's text exactly, and the
saved report must point at those lines and at that revision, with the file and the profile left
as they were.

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
# NOAA NCEI's readme for the USCRN daily01 product, exactly as served on 2026-12-22 by
# https://www.ncei.noaa.gov/pub/data/uscrn/products/daily01/readme.txt. It is a work of the
# United States government (17 U.S.C. 105). The digest pins those bytes, tabs and trailing spaces and all.
DOCUMENT = PROJECT / "tests" / "fixtures" / "published" / "uscrn-daily01-readme.txt"
DOCUMENT_SHA256 = "299ef4a35c4b64de7e4faf90ea878d785bbfb07ae9357532dd44e7dc88402ab5"
NOTE = "NOAA NCEI USCRN daily01 readme"
QUOTE = "Leading zeros are omitted."
INFER = "A file's name carries the day of the month as two digits."
UNKNOWN = "Which stations had corrected surface temperatures on 2013-01-07?"
NOT_A_QUOTE = "Confirmed in source requires the claim to be an exact quote on that line."
NO_SUCH_LINE = "Choose an existing nonempty source line."
MORE = "More lines match. Only the first 10 are listed; add words to narrow the search."
OLD_LIMIT, NOTE_LIMIT = 8192, 32768


def sized(size):
    """Short lines, each with one two-byte letter, padded to exactly `size` bytes."""
    out, number = b"", 0
    while True:
        number += 1
        row = f"Zeile {number:04d} geprüft\n".encode("utf-8")
        if len(out) + len(row) >= size:
            break
        out += row
    out += b"x" * (size - len(out))
    assert len(out) == size and len(out.decode("utf-8")) < size
    return out


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    found = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not found:
        raise SystemExit("Godot executable not found.")
    godot = str(Path(found).resolve())
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script",
                    "res://tests/abyssal_desktop_stage.gd", "--", "--abyssal-desktop-stage"]

    def run(env, *stage):
        result = subprocess.run(stage_script + list(stage), env=env, capture_output=True, text=True, timeout=60)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"ABYSSAL_DESKTOP_OK:{stage[0]}" in logs
        passed = passed and not any(line.startswith("SCRIPT ERROR") for line in logs)
        assert passed, result.stdout + result.stderr
        return logs

    raw = DOCUMENT.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == DOCUMENT_SHA256, "the published fixture is not the file that was retrieved"
    assert 2 * OLD_LIMIT < len(raw) <= NOTE_LIMIT, len(raw)
    text = raw.decode("utf-8")
    lines = text.split("\n")
    starts, at = [], 0
    for line in lines:
        starts.append(at)
        at += len(line.encode("utf-8")) + 1

    def only_line(piece):
        found = [number for number, line in enumerate(lines, 1) if piece in line]
        assert len(found) == 1, piece
        return found[0]

    def matching(fragment):
        return [number for number, line in enumerate(lines, 1) if fragment.lower() in line.lower()]

    def listed(fragment):
        # A search lists the first ten matching lines, each cut sixty characters either side
        # of the match, and says so when more lines match.
        rows = []
        for number in matching(fragment)[:10]:
            line = lines[number - 1]
            at = line.lower().find(fragment.lower())
            rows.append(f"Line {number}: {line[max(0, at - 60):at + len(fragment) + 60]}")
        return "\n".join(rows + ([MORE] if len(matching(fragment)) > 10 else []))

    quoted, inferred = only_line(QUOTE), only_line("DD = 2-digit local day of month")
    assert starts[quoted - 1] >= 2 * OLD_LIMIT, "the quoted line is no longer past the 16 KiB mark"
    assert OLD_LIMIT <= starts[inferred - 1] < 2 * OLD_LIMIT, "the inferred line is no longer between the 8 and 16 KiB marks"
    # A sentence that runs over a line break is in the document but is a quote of neither line.
    spans = "the lowest possible integer for a given column format"
    first = only_line("the lowest possible integer for a")
    assert spans in " ".join(text.split()) and not any(spans in " ".join(line.split()) for line in lines)
    # A line of spaces only, past the 8 KiB mark: it exists but holds nothing to cite.
    spaces = next(number for number, line in enumerate(lines, 1) if line and not line.strip() and starts[number - 1] >= OLD_LIMIT)
    # Where the searches land: past both marks, on both sides of them, on exactly ten lines and on more.
    assert matching("Leading zeros") == [quoted]
    both = matching("Asheville")
    assert len(both) == 2 and starts[both[0] - 1] < OLD_LIMIT and starts[both[1] - 1] >= 2 * OLD_LIMIT
    assert len(matching("directory")) == 10 and len(matching("contain")) == 11 and len(matching("See Note")) > 20
    assert MORE not in listed("directory") and listed("contain").endswith("\n" + MORE)
    eleventh = matching("See Note")[10]
    assert f"Line {eleventh}:" not in listed("See Note") and listed("See Note").count("\n") == 10
    assert lines[-1].strip() and QUOTE not in lines[-1], "the document no longer ends on a line of text"
    plan = {"source": str(DOCUMENT), "note": NOTE,
            "finds": [[piece, listed(piece)] for piece in ("Leading zeros", "Asheville", "directory", "contain", "See Note")],
            "refusals": [[QUOTE, 2, quoted - 1, NOT_A_QUOTE], [spans, 2, first, NOT_A_QUOTE], [spans, 2, first + 1, NOT_A_QUOTE],
                         [QUOTE, 2, len(lines), NOT_A_QUOTE],
                         [INFER, 1, 0, "An inference needs a supporting line number."],
                         [UNKNOWN, 0, spaces, NO_SUCH_LINE], [UNKNOWN, 0, len(lines) + 1, NO_SUCH_LINE]],
            "claims": [[QUOTE, 2, quoted, lines[quoted - 1]], [INFER, 1, inferred, lines[inferred - 1]], [UNKNOWN, 0, 0, ""]]}

    with tempfile.TemporaryDirectory(prefix="liminal-abyssal-long-") as tmp:
        env = dict(os.environ)

        def fresh(name):
            home = Path(tmp) / name
            home.mkdir()
            env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
            return home

        # The size boundary, on its own profile. None of the three files is changed.
        folder = Path(tmp) / "sizes"
        folder.mkdir()
        exact = sized(NOTE_LIMIT)
        files = {"exact.txt": exact, "over.txt": exact + b"x", "nine.md": b"# filler\n" * 1000}
        assert len(files["over.txt"].decode("utf-8")) < NOTE_LIMIT < len(files["over.txt"])
        for name, content in files.items():
            (folder / name).write_bytes(content)
        stamps = {name: (folder / name).stat().st_mtime_ns for name in files}
        home = fresh("limit-profile")
        run(env, "limit", str(folder))
        profile, = home.rglob("colony-v1.json")
        assert json.loads(profile.read_bytes())["notes"] == {"Limit": exact.decode("utf-8")}, "the largest file was not saved whole"
        for name, content in files.items():
            assert (folder / name).read_bytes() == content and (folder / name).stat().st_mtime_ns == stamps[name], name

        # The published document, on another fresh profile.
        plan_file = Path(tmp) / "long-plan.json"
        plan_file.write_text(json.dumps(plan), encoding="utf-8")
        home = fresh("document-profile")
        fixture_stamp = DOCUMENT.stat().st_mtime_ns
        run(env, "published-cite", str(plan_file))
        profile, = home.rglob("colony-v1.json")
        saved, saved_stamp = profile.read_bytes(), profile.stat().st_mtime_ns
        assert json.loads(saved)["notes"] == {NOTE: text}, "the saved source is not the published text"
        assert not list(home.rglob("abyssal-report-*")), "citation approval created an export"
        logs = run(env, "published-export", str(plan_file))
        payload, = [json.loads(line.partition(":")[2]) for line in logs if line.startswith("ABYSSAL_PUBLIC_EXPORT:")]
        reports = sorted(home.rglob("citation-report.json"))
        assert len(reports) == 2 and reports[0].parent != reports[1].parent
        assert all(report.read_bytes() == payload.encode() for report in reports)
        assert all(report.parent.parent == profile.parent for report in reports)
        assert not list(home.rglob("report.tmp"))
        assert DOCUMENT.read_bytes() == raw and DOCUMENT.stat().st_mtime_ns == fixture_stamp
        assert profile.read_bytes() == saved and profile.stat().st_mtime_ns == saved_stamp
        # The report names the claims and where they point. It carries no source text beyond the quote and no path.
        assert "Asheville" not in payload and "local day of month" not in payload
        assert str(DOCUMENT) not in payload and str(plan_file) not in payload
        revision = json.dumps(["abyssal-archive-revision-v1", NOTE, text], ensure_ascii=False, separators=(",", ":"))
        digest = hashlib.sha256(revision.encode("utf-8")).hexdigest()
        rows = [json.loads(payload)["claims"][group] for group in ("confirmed_in_source", "inferred", "unknown")]
        assert [len(group) for group in rows] == [1, 1, 1]
        assert [group[0]["source_line"] for group in rows] == [quoted, inferred, 0] == [394, 228, 0]
        assert all(group[0]["note"] == NOTE and group[0]["source_revision_sha256"] == digest for group in rows)
    print("GODOT_ABYSSAL_LONG_DOCUMENT_OK")


if __name__ == "__main__":
    main()
