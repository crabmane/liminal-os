"""Ingest one document, cite it three ways and read the report in ABYSSAL through the desktop.

Every step is a separate desktop process that presses its own buttons. One profile rides the
two real twelve-second trains to ABYSSAL and opens the evidence archive from the World
Directory. It is pointed at one document after files it must refuse, saves it as a source,
restarts, has the archive refuse imports, searches and citations that do not hold, then saves
an exact quote, an inference from a line and an open question. After further restarts the
source is changed and put back, one citation is removed and one added. Between steps the saved
profile is compared: a citation stores the claim, a line number and a hash of the source
revision but none of the source text; the report keeps confirmed, inferred and unknown claims
apart and reports a changed or missing source as unknown; the document on disk is never
changed. Last, saved citations this build cannot read must be shown as unreadable, list
nothing and be left exactly as saved.
Two fresh profiles then do the import, three citations and the saved report on documents that
were not composed for this test: an attributed excerpt, and a whole published file that nobody
on this project wrote, kept byte for byte and pinned by its SHA-256. For the published file
the searches, the refusals and the claims are derived here from its bytes.
The native file chooser cannot be driven headless, so the document's path is handed to the
read confirmation screen. The clipboard copy is not exercised here: the headless desktop has
none, and clipboard_x11_smoke.py presses that button on a private X11 display.
No model, no network, no shell and no user file.
"""
import copy
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
NOTE = "Harbor ledger"
LINES = ["Harbor ledger, night shift", "", "12 lanterns were issued to the night crew.",
         "Only 9 lanterns came back at dawn.", "SOURCE_MARKER_28 the east gate was left unlatched.", "Weather was clear."]
DOCUMENT = "\n".join(LINES)
QUOTE = "12 lanterns were issued to the night crew"
INFER = "Three lanterns went missing during the night."
OPEN = "Who signed the ledger is not recorded."
LATER = "The gate latch was not inspected."
# NOAA NCEI's readme for the GHCN-Daily by-year files, exactly as served on 2026-12-22 by
# https://www.ncei.noaa.gov/pub/data/ghcn/daily/by_year/readme-by_year.txt. It is a work of the
# United States government (17 U.S.C. 105). The digest pins those bytes, trailing spaces and all.
PUBLISHED = PROJECT / "tests" / "fixtures" / "published" / "ghcn-daily-by-year-readme.txt"
PUBLISHED_SHA256 = "645e3d8a7573f734e595187d24287551ad5a58b6f4719a444b1a0d1a1d0af1a5"
PUBLISHED_NOTE = "NOAA NCEI GHCN-Daily by-year readme"
PUBLISHED_QUOTE = "11 character station identification code"
PUBLISHED_INFER = "A full date takes eight characters."
PUBLISHED_UNKNOWN = "Which units does DATA VALUE use?"
NOT_A_QUOTE = "Confirmed in source requires the claim to be an exact quote on that line."
NO_SUCH_LINE = "Choose an existing nonempty source line."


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
        result = subprocess.run(stage_script + list(stage), env=env, capture_output=True, text=True, timeout=30)
        logs = result.stdout.splitlines() + result.stderr.splitlines()
        passed = result.returncode == 0 and f"ABYSSAL_DESKTOP_OK:{stage[0]}" in logs
        return passed and not any(line.startswith("SCRIPT ERROR") for line in logs), logs, result.stdout + result.stderr

    def desktop(env, *stage):
        passed, _, output = run(env, *stage)
        assert passed, output

    def without(stored, *sections):
        return {key: value for key, value in stored.items() if key not in sections}

    with tempfile.TemporaryDirectory(prefix="liminal-abyssal-desktop-") as tmp:
        home = Path(tmp) / "home"
        home.mkdir()
        env = dict(os.environ)
        env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        desktop(env, "prepare")
        profile, = home.rglob("colony-v1.json")
        lock = profile.with_name(profile.name + ".writer")

        def read():
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()
            return json.loads(profile.read_bytes())

        def unchanged(*stage):
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            desktop(env, *stage)
            assert profile.read_bytes() == before and profile.stat().st_mtime_ns == stamp, f"{stage[0]} changed the profile"
            assert not lock.exists() and not profile.with_suffix(".json.tmp").exists()

        def ride(stored, destination):
            you = stored["multiverse"]["visitors"]["you"]
            assert you["ride"]["to"] == destination, you
            time.sleep(max(0.0, you["ride"]["arrives"] + 0.75 - time.time()))

        prepared = read()
        assert prepared["abyssal"] == {} and prepared["notes"] == {}, (prepared["abyssal"], prepared["notes"])
        ride(prepared, "eternal-transit")
        desktop(env, "transfer")
        ride(read(), "abyssal")

        # In ABYSSAL: one document, beside files the reader must refuse. None of them is changed.
        folder = Path(tmp) / "evidence"
        folder.mkdir()
        files = {"ledger.md": DOCUMENT.encode(), "big.md": b"# filler\n" * 1000, ".hidden.md": b"hidden",
                 "ledger.gd": b"extends Node", "blank.txt": b"  \n", "binary.txt": b"abc\x00def"}
        for name, data in files.items():
            (folder / name).write_bytes(data)
        stamps = {name: (folder / name).stat().st_mtime_ns for name in files}
        desktop(env, "ingest", str(folder / "ledger.md"))
        ingested = read()
        assert ingested["notes"] == {NOTE: DOCUMENT} and ingested["abyssal"] == {}, (ingested["notes"], ingested["abyssal"])
        assert ingested["multiverse"]["visitors"]["you"] == {"world": "abyssal", "ride": {}}
        assert without(ingested, "notes", "multiverse") == without(prepared, "notes", "multiverse")
        assert sorted(path.name for path in folder.iterdir()) == sorted(files)
        for name, data in files.items():
            assert (folder / name).read_bytes() == data and (folder / name).stat().st_mtime_ns == stamps[name], name
        assert str(folder) not in profile.read_text(), "the profile kept the document's path"

        # After a restart: refused imports, searches and citations, and two previews backed out, save nothing.
        unchanged("refused")

        # Three citations. Each holds the claim, a line number and a hash of the source revision.
        digest = hashlib.sha256(json.dumps(["abyssal-archive-revision-v1", NOTE, DOCUMENT], separators=(",", ":")).encode()).hexdigest()

        def citation(number, claim, assessment, line):
            return {"id": number, "note": NOTE, "claim": claim, "assessment": assessment, "line": line, "digest": digest}

        def citations(stored, next_id, *expected):
            record = copy.deepcopy(stored["abyssal"])
            for row in record["rows"]:
                utc = row.pop("utc")
                assert len(utc) == 20 and utc.endswith("Z"), utc
            assert record == {"next_id": next_id, "rows": list(expected)}, record

        first = citation(1, QUOTE, "confirmed_in_source", 3)
        second = citation(2, INFER, "inferred", 4)
        third = citation(3, OPEN, "unknown", 0)
        desktop(env, "cite")
        cited = read()
        citations(cited, 4, first, second, third)
        assert without(cited, "abyssal") == without(ingested, "abyssal")
        saved = json.dumps(cited["abyssal"])
        assert "SOURCE_MARKER_28" not in saved and "came back at dawn" not in saved and LINES[2] not in saved

        # After a restart the source is edited in the shared Archive. The citations are not touched.
        desktop(env, "changed")
        changed = read()
        assert changed["abyssal"] == cited["abyssal"]
        assert changed["notes"] == {NOTE: DOCUMENT.replace("12 lanterns", "14 lanterns")}, changed["notes"]
        assert without(changed, "notes") == without(cited, "notes")

        # After a restart the source text is put back exactly; the profile is as it was after citing.
        desktop(env, "restored")
        assert read() == cited

        # After a restart: one citation removed, one added under a new number.
        desktop(env, "remove")
        removed = read()
        citations(removed, 5, first, third, citation(4, LATER, "unknown", 0))
        assert without(removed, "abyssal") == without(cited, "abyssal")

        # After a last restart the citations and the report read back as left.
        unchanged("reopened")
        good = profile.read_bytes()

        # The source note gone from the profile: its citations are reported as unknown, nothing is saved.
        profile.write_text(json.dumps({**removed, "notes": {}}))
        unchanged("missing")

        # Saved citations this build cannot read, the way another build or a hand edit could leave them.
        problems = []

        def unreadable(change, what):
            record = copy.deepcopy(removed["abyssal"])
            record = change(record) or record
            profile.write_text(json.dumps({**removed, "abyssal": record}))
            before, stamp = profile.read_bytes(), profile.stat().st_mtime_ns
            passed, logs, output = run(env, "guarded")
            seen = [json.loads(line.split(":", 1)[1]) for line in logs if line.startswith("ABYSSAL_DESKTOP_SEEN:")]
            if not passed or len(seen) != 1:
                problems.append(f"{what}: the desktop stage failed. {output}")
                return
            found = []
            if seen[0]["listed"]:
                found.append("was listed")
            if not seen[0]["notice"]:
                found.append("was shown without saying that it could not be read")
            if not seen[0]["refused"]:
                found.append("let a new citation be saved")
            if profile.read_bytes() != before or profile.stat().st_mtime_ns != stamp:
                found.append("was replaced")
            if found:
                problems.append(f"{what} {' and '.join(found)} {seen[0]}")

        def later_shape(record):
            return {"version": 2, **record}

        def no_counter(record):
            del record["next_id"]

        def rows_by_number(record):
            record["rows"] = {str(row["id"]): row for row in record["rows"]}

        def unknown_assessment(record):
            record["rows"][0]["assessment"] = "proven"

        def out_of_order(record):
            record["rows"].reverse()

        def quote_without_line(record):
            record["rows"][0]["line"] = 0

        def not_a_hash(record):
            record["rows"][0]["digest"] = "z" * 64

        unreadable(later_shape, "A citation record carrying a field this build does not keep")
        unreadable(no_counter, "A citation record with no next number")
        unreadable(rows_by_number, "A citation record whose citations are not a list")
        unreadable(unknown_assessment, "A citation with an assessment this build does not know")
        unreadable(out_of_order, "A citation record whose numbers are out of order")
        unreadable(quote_without_line, "A quoted citation with no source line")
        unreadable(not_a_hash, "A citation whose source hash is not a hash")
        assert not problems, "; ".join(problems)

        # The readable record, put back, opens as before.
        profile.write_bytes(good)
        unchanged("reopened")
        assert (folder / "ledger.md").read_bytes() == files["ledger.md"] and (folder / "ledger.md").stat().st_mtime_ns == stamps["ledger.md"]
        source = PROJECT / "tests" / "fixtures" / "noaa-tsunami-excerpt.md"
        public = home.parent / "public-profile"
        public.mkdir()
        env.update({key: str(public) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        original_source = source.read_bytes()
        source_stamp = source.stat().st_mtime_ns
        desktop(env, "public-cite", str(source))
        public_profile, = public.rglob("colony-v1.json")
        original = public_profile.read_bytes()
        profile_stamp = public_profile.stat().st_mtime_ns
        assert original_source.decode() == json.loads(original)["notes"]["NOAA National Ocean Service"]
        assert not list(public.rglob("abyssal-report-*")), "citation approval created an export"
        passed, logs, output = run(env, "public-export")
        assert passed, output
        payload, = [json.loads(line.partition(":")[2]) for line in logs if line.startswith("ABYSSAL_PUBLIC_EXPORT:")]
        reports = sorted(public.rglob("citation-report.json"))
        assert len(reports) == 2 and reports[0].parent != reports[1].parent
        assert all(report.read_bytes() == payload.encode() for report in reports)
        assert all(report.parent.parent == public_profile.parent for report in reports)
        assert not list(public.rglob("report.tmp"))
        assert source.read_bytes() == original_source and source.stat().st_mtime_ns == source_stamp
        assert public_profile.read_bytes() == original and public_profile.stat().st_mtime_ns == profile_stamp
        assert "undersea volcanic eruptions" not in payload and str(source) not in payload
        claims = json.loads(payload)["claims"]
        assert [claims[k][0]["source_line"] for k in ("confirmed_in_source", "inferred", "unknown")] == [2, 2, 0]

        # The published file. Everything asked of the archive below is worked out from its bytes.
        raw = PUBLISHED.read_bytes()
        assert hashlib.sha256(raw).hexdigest() == PUBLISHED_SHA256, "the published fixture is not the file that was retrieved"
        text = raw.decode("utf-8")
        lines = text.split("\n")

        def only_line(piece):
            found = [number for number, line in enumerate(lines, 1) if piece in line]
            assert len(found) == 1, piece
            return found[0]

        def listed(fragment):
            # A search lists each matching line, cut sixty characters either side of the match.
            rows = []
            for number, line in enumerate(lines, 1):
                at = line.lower().find(fragment.lower())
                if at >= 0:
                    rows.append(f"Line {number}: {line[max(0, at - 60):at + len(fragment) + 60]}")
            assert 0 < len(rows) <= 10, fragment
            return "\n".join(rows)

        quoted, inferred = only_line(PUBLISHED_QUOTE), only_line("YYYYMMDD")
        blank = lines.index("") + 1
        # A sentence that runs over a line break is in the document but is a quote of neither line.
        spans = "These files are updated daily"
        assert spans in text.replace("\n", "") and not any(spans in line for line in lines)
        many = listed("character")
        assert many.count("\n") == 7 and not many.endswith(lines[only_line("OBS-TIME =") - 1]), "the search no longer shows a cut line"
        plan = {"source": str(PUBLISHED), "note": PUBLISHED_NOTE,
                "finds": [[piece, listed(piece)] for piece in ("station identification", "character")],
                "refusals": [[PUBLISHED_QUOTE, 2, inferred, NOT_A_QUOTE], [spans, 2, 1, NOT_A_QUOTE], [spans, 2, 2, NOT_A_QUOTE],
                             [PUBLISHED_INFER, 1, 0, "An inference needs a supporting line number."],
                             [PUBLISHED_UNKNOWN, 0, blank, NO_SUCH_LINE], [PUBLISHED_UNKNOWN, 0, len(lines) + 1, NO_SUCH_LINE]],
                "claims": [[PUBLISHED_QUOTE, 2, quoted, lines[quoted - 1]], [PUBLISHED_INFER, 1, inferred, lines[inferred - 1]],
                           [PUBLISHED_UNKNOWN, 0, 0, ""]]}
        plan_file = home.parent / "published-plan.json"
        plan_file.write_text(json.dumps(plan), encoding="utf-8")
        published = home.parent / "published-profile"
        published.mkdir()
        env.update({key: str(published) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
        fixture_stamp = PUBLISHED.stat().st_mtime_ns
        desktop(env, "published-cite", str(plan_file))
        published_profile, = published.rglob("colony-v1.json")
        saved = published_profile.read_bytes()
        saved_stamp = published_profile.stat().st_mtime_ns
        assert json.loads(saved)["notes"] == {PUBLISHED_NOTE: text}, "the saved source is not the published text"
        assert not list(published.rglob("abyssal-report-*")), "citation approval created an export"
        passed, logs, output = run(env, "published-export", str(plan_file))
        assert passed, output
        payload, = [json.loads(line.partition(":")[2]) for line in logs if line.startswith("ABYSSAL_PUBLIC_EXPORT:")]
        reports = sorted(published.rglob("citation-report.json"))
        assert len(reports) == 2 and reports[0].parent != reports[1].parent
        assert all(report.read_bytes() == payload.encode() for report in reports)
        assert all(report.parent.parent == published_profile.parent for report in reports)
        assert not list(published.rglob("report.tmp"))
        assert PUBLISHED.read_bytes() == raw and PUBLISHED.stat().st_mtime_ns == fixture_stamp
        assert published_profile.read_bytes() == saved and published_profile.stat().st_mtime_ns == saved_stamp
        # The report names the claims and where they point. It carries no source text beyond the quote and no path.
        assert "HOMR station history database" not in payload and str(PUBLISHED) not in payload and str(plan_file) not in payload
        revision = json.dumps(["abyssal-archive-revision-v1", PUBLISHED_NOTE, text], ensure_ascii=False, separators=(",", ":"))
        digest = hashlib.sha256(revision.encode("utf-8")).hexdigest()
        rows = [json.loads(payload)["claims"][group] for group in ("confirmed_in_source", "inferred", "unknown")]
        assert [len(group) for group in rows] == [1, 1, 1]
        assert [group[0]["source_line"] for group in rows] == [quoted, inferred, 0] == [7, 8, 0]
        assert all(group[0]["note"] == PUBLISHED_NOTE and group[0]["source_revision_sha256"] == digest for group in rows)
    print("GODOT_ABYSSAL_DESKTOP_OK")


if __name__ == "__main__":
    main()
