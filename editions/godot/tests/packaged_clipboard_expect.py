"""What the two reviewed exports must hold, rebuilt from a saved profile without the app's export code.

The profile is the one in fixtures/packaged-clipboard-profile.json: one CROSSROADS universe with
one approved entry, and one ABYSSAL citation of a saved note. The keyboard rehearsals compare the
text a Copy button hands over (read from the reviewed text box on source, from the clipboard on a
packaged app) with what this builds from the same file.
"""
import hashlib
import json

WORLDS = ("crossroads", "abyssal")
PROFILE = "colony-v1.json"


def expected(profile):
    universe, = profile["crossroads"]["universes"]
    entry, = universe["entries"]
    row, = profile["abyssal"]["rows"]
    assert row["assessment"] == "confirmed_in_source", row
    # A citation is "current" while the note it quotes is still the revision that was cited.
    revision = json.dumps(["abyssal-archive-revision-v1", row["note"], profile["notes"][row["note"]]],
                          ensure_ascii=False, separators=(",", ":"))
    assert hashlib.sha256(revision.encode("utf-8")).hexdigest() == row["digest"], "The cited note is not the cited revision."
    return {
        "crossroads": {"version": 2, "universe": {"id": universe["id"], "title": universe["title"]},
                       "characters": universe["characters"],
                       "canon": [dict(entry["canon"][-1], id=entry["id"], status="canon")]},
        "abyssal": {"version": 2, "claims": {"inferred": [], "unknown": [], "confirmed_in_source": [{
            "id": row["id"], "note": row["note"], "claim": row["claim"], "utc": row["utc"], "status": "current",
            "reviewed_assessment": "confirmed_in_source", "assessment": "confirmed_in_source",
            "source_line": row["line"], "source_revision_sha256": row["digest"]}]}},
    }


def check(world, text, profile):
    """Fail unless text is that world's reviewed export for this profile, with its letters intact."""
    assert isinstance(text, str) and text.strip(), (world, text)
    shown = json.loads(text)
    assert isinstance(shown, dict), (world, text)
    if world == "abyssal":
        assert "not that the claim is true" in shown.pop("verification", ""), text
    want = expected(profile)[world]
    assert shown == want, (world, shown, want)
    # Letters outside ASCII arrive as themselves: not escaped, not replaced.
    marks = {letter for letter in json.dumps(want, ensure_ascii=False) if ord(letter) > 127}
    assert marks and all(letter in text for letter in marks), (world, sorted(marks), text)
    return shown
