"""A traveler made in this edition is taken into an Electron world by hand, under the same ID.

Each stage is a fresh engine process on one disposable profile. Travelers are typed into the
field in Crew Quarters; the button beside a name shows the exact text of a crew file for that
one traveler, and only a second press writes it, to a new folder beside the profile. This
rehearsal checks what the review says and offers, that leaving it writes nothing, that the saved
file is exactly the reviewed text (a format line, the edition, a time, and one ID with one name),
that a second save makes a second folder and leaves the first alone, and that no export changes
the profile. It then runs the real Electron command line (`agent import`) on the saved files and
checks that the traveler is on staff there under the same 32 hexadecimal digits, with the
profession and provider chosen at that moment; that a second import of the same traveler, a file
naming a traveler whose name the Electron edition cannot hold, and a file from the Electron
edition itself are refused with nothing added; that Electron's own export of the arrival is read
by this edition as someone already on the roster; and that this edition's reader refuses the file
this edition wrote. A traveler renamed after the review, a sub-agent let go after the review, and
a profile this window may no longer write each stop the save.
A profile that stops being writable is set in memory, not by a second window. A headless engine
has no clipboard, so the copy button is pressed but not checked. No model, no network, no shell.
"""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
REPO = PROJECT.parents[1]
PANEL = "Crew Quarters · Local Identities"
REVIEW = "Crew Quarters · Export One Identity"
HEADING = "Review one crew file for the Electron edition"
ABOUT = ("This file carries the ID and the name of %s and nothing else: no permissions, memories, journeys or history. "
         "The Electron edition takes it in with agent import, where a profession and a provider are chosen. "
         "The two copies are not linked afterwards, and the file is not signed.")
SAVED = "Crew file saved locally. It names one traveler and grants nothing."
STALE = "The traveler changed. Review a fresh export."
NOT_WRITER = "Only the writer of a readable profile can export a traveler."
NOT_ON_ROSTER = "Only a traveler on this roster can be exported."
CREATED = "Local traveler created at the mall. No permissions granted."
TOOK = "Took in %s from the Godot edition as %s, using scripted (not AI). Same ID: %s. Identity only: no permissions, memory or history came with them."
ON_STAFF = "Error: This traveler is already on staff here as %s."
TOO_LONG = ('Error: "%s" is longer than the 40 characters an agent name can have here. '
            "Rename the traveler in the Godot edition and export again.")
FROM_ELECTRON = ("Error: This crew file was written by the Electron edition. Only a traveler made in the Godot edition "
                 "can be taken in this way.")
READER_REFUSED = "Not a supported Electron crew file."
CREW_ID = re.compile(r"crew-[0-9a-f]{32}")
STAMP = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z")
WREN, SABLE, ZOE, LONG = "Wren", "Sable Ito", "Zoë Åkesson", "Ottoline Featherstonehaugh-Cholmondeley III"
KESTREL = "Kestrel"


def electron(crew_id):
    """A crew ID of this edition as Electron writes an agent ID: the same 32 hexadecimal digits."""
    digits = crew_id[5:]
    return "-".join([digits[:8], digits[8:12], digits[12:16], digits[16:20], digits[20:]])


def export(name):
    return "Export %s for the Electron edition" % name


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    godot = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    if not godot:
        raise SystemExit("Godot executable not found. Pass it as the first argument.")
    if not shutil.which("node"):
        raise SystemExit("Node.js not found. The Electron command line takes the crew file in.")
    assert 40 < len(LONG) and len(LONG.encode("utf-8")) <= 64, LONG
    engine = [godot, "--headless", "--path", str(PROJECT), "--script"]
    with tempfile.TemporaryDirectory(prefix="liminal-crew-export-") as home, \
            tempfile.TemporaryDirectory(prefix="liminal-crew-export-files-") as folder:
        home, folder = Path(home), Path(folder)
        world = folder / "electron"
        godot_env = dict(os.environ, XDG_DATA_HOME=str(home), XDG_CONFIG_HOME=str(home), XDG_CACHE_HOME=str(home))
        cli_env = dict(os.environ, XDG_DATA_HOME=str(folder / "xdg"), XDG_CONFIG_HOME=str(folder / "xdg"),
                       XDG_CACHE_HOME=str(folder / "xdg"))
        turns = folder / "turns.json"
        turns.write_text('[{"say":"hi"}]', encoding="utf-8")

        def cli(*args, ok=True):
            done = subprocess.run(["node", str(REPO / "src/harness/cli.js"), *args, "--dir", str(world)], cwd=REPO,
                                  env=cli_env, capture_output=True, text=True, timeout=60)
            assert (done.returncode == 0) == ok, done.stdout + done.stderr
            return (done.stdout + done.stderr).strip()

        def take_in(path, *more, ok=True):
            return cli("agent", "import", "--from", str(path), "--provider", "scripted", "--script", str(turns), *more, ok=ok)

        def staff():
            """Who the Electron world says is on staff: (ID, the rest of the line)."""
            return [tuple(line.split("  ", 1)) for line in cli("agent", "list").splitlines() if line.strip()]

        def profile():
            found = list(home.rglob("colony-v1.json"))
            assert len(found) == 1, found
            return found[0]

        def crew():
            return json.loads(profile().read_text(encoding="utf-8"))["custom_crew"]["members"]

        def folders():
            return sorted(path for path in profile().parent.iterdir() if path.name.startswith("crew-identity-"))

        def run(stage, plan, script="crew_card_export_stage.gd", flag="--crew-card-export-stage", mark="CREW_CARD_EXPORT_SEEN:"):
            """One engine process. Returns what its screens showed."""
            plan_file = folder / "plan.json"
            plan_file.write_text(json.dumps(plan), encoding="utf-8")
            done = subprocess.run(engine + ["res://tests/" + script, "--", flag, stage, str(plan_file)], env=godot_env,
                                  capture_output=True, text=True, timeout=90)
            output = done.stdout + done.stderr
            assert not any(line.startswith("SCRIPT ERROR") for line in output.splitlines()), output
            seen = [line for line in done.stdout.splitlines() if line.startswith(mark)]
            assert done.returncode == 0 and len(seen) == 1, output
            assert not list(home.rglob("*.writer")) and not list(home.rglob("*.tmp")), list(home.rglob("*"))
            return json.loads(seen[0].split(":", 1)[1])

        def reader(stage, plan):
            """This edition's own reader of Electron crew files, as its rehearsal drives it."""
            return run(stage, plan, "crew_card_stage.gd", "--crew-card-stage", "CREW_CARD_SEEN:")

        def card(name, crew_id, text):
            """The reviewed text is one traveler and nothing else. Returns it parsed."""
            said = json.loads(text)
            assert list(said) == ["format", "edition", "exportedAt", "identities"], text
            assert said["format"] == "liminal-identity/1" and said["edition"] == "godot", said
            assert STAMP.fullmatch(said["exportedAt"]), said["exportedAt"]
            at = datetime.strptime(said["exportedAt"], "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc)
            assert abs((datetime.now(timezone.utc) - at).total_seconds()) < 300, said["exportedAt"]
            assert said["identities"] == [{"id": electron(crew_id), "name": name}] and list(said["identities"][0]) == ["id", "name"], said
            assert text == json.dumps(said, indent=2, ensure_ascii=False), text
            return said

        def review(name, crew_id, screen):
            assert screen["title"] == REVIEW and screen["status"] == "", screen
            assert screen["labels"][:2] == [HEADING, ABOUT % name] and len(screen["labels"]) == 3, screen["labels"]
            assert screen["buttons"] == ["Save crew file for " + name, "Back without saving"], screen["buttons"]
            card(name, crew_id, screen["labels"][2])
            return screen["labels"][2]

        def save(name, crew_id):
            """Review and save through the screens. Returns the saved file, checked against the review."""
            before, had = profile().read_bytes(), folders()
            seen = run("saved", {"name": name})
            text = review(name, crew_id, seen["review"])
            made = [path for path in folders() if path not in had]
            assert len(made) == 1 and re.fullmatch(r"crew-identity-[0-9a-f]{24}", made[0].name), made
            assert [path.name for path in made[0].iterdir()] == ["crew-identity.json"], list(made[0].iterdir())
            path = made[0] / "crew-identity.json"
            assert path.read_bytes() == text.encode("utf-8"), "The saved file is not the reviewed text."
            shown = {"title": REVIEW, "status": "", "labels": [SAVED, str(path)], "buttons": ["Copy file path", "Back to Local Identities"]}
            assert seen["saved"] == shown and seen["copied"] == shown and seen["after"] == PANEL, seen
            assert profile().read_bytes() == before, "An export changed the profile."
            return path

        # Four travelers are typed into Crew Quarters. Each gets an export button of their own.
        made = run("made", {"names": [WREN, SABLE, ZOE, LONG]})
        assert made["said"] == [CREATED] * 4, made["said"]
        ids = {row["name"]: row["id"] for row in made["roster"]}
        assert list(ids) == [WREN, SABLE, ZOE, LONG] and all(CREW_ID.fullmatch(value) for value in ids.values()), made["roster"]
        assert all(list(row) == ["id", "name"] for row in made["roster"]) and crew() == made["roster"], made["roster"]
        assert [caption for caption in made["buttons"] if caption.startswith("Export ")] == [export(name) for name in ids], made["buttons"]
        for name in ids:
            assert made["buttons"].index(export(name)) == made["buttons"].index("Rename " + name) + 1, made["buttons"]

        # The review shows the whole file and writes nothing; leaving it leaves nothing behind.
        before = profile().read_bytes()
        backed = run("backed", {"name": WREN})
        review(WREN, ids[WREN], backed["review"])
        assert backed["after"] == PANEL and backed["roster"] == made["roster"], backed
        assert folders() == [] and profile().read_bytes() == before, "A review that was left wrote something."

        # A second press saves exactly the reviewed text in a new folder; a second save makes another.
        first = save(WREN, ids[WREN])
        kept = first.read_bytes()
        second = save(WREN, ids[WREN])
        assert second.parent != first.parent and first.read_bytes() == kept and len(folders()) == 2, folders()

        # The Electron command line takes Wren in under the same ID, with what is chosen there.
        assert staff() == []
        wren = electron(ids[WREN])
        assert take_in(first) == TOOK % (WREN, "Engineer", wren)
        assert staff() == [(wren, "Wren (Engineer) scripted (not AI)")], staff()
        assert wren.replace("-", "") == ids[WREN][5:]
        assert first.read_bytes() == kept, "The import changed the crew file."

        # The same traveler again, from either saved copy, is refused and nobody is added.
        for copy in (first, second):
            assert take_in(copy, ok=False) == ON_STAFF % WREN
        assert staff() == [(wren, "Wren (Engineer) scripted (not AI)")], staff()

        # A name outside ASCII crosses intact, with the profession named at import.
        zoe = electron(ids[ZOE])
        assert take_in(save(ZOE, ids[ZOE]), "--profession", "Oracle") == TOOK % (ZOE, "Oracle", zoe)
        assert staff() == [(wren, "Wren (Engineer) scripted (not AI)"), (zoe, ZOE + " (Oracle) scripted (not AI)")], staff()

        # This edition holds a longer name than Electron does: the file is written, and Electron says why not.
        assert take_in(save(LONG, ids[LONG]), ok=False) == TOO_LONG % LONG
        assert [ident for ident, _ in staff()] == [wren, zoe]

        # Electron's own export of the arrival is not taken back in by Electron, and this edition
        # reads it as someone already on the roster. This edition's reader refuses its own file.
        back = folder / "back.json"
        cli("agent", "export", "--agent", WREN, "--out", str(back))
        assert json.loads(back.read_text(encoding="utf-8"))["identities"] == [{"id": wren, "name": WREN, "profession": "Engineer"}]
        assert take_in(back, ok=False) == FROM_ELECTRON
        listed = reader("listed", {"path": str(back)})
        assert (listed["labels"], listed["buttons"]) == (["Wren (Engineer) is already on this roster as Wren."], ["Back without adding"]), listed
        own = reader("refused", [str(first)])
        assert [(seen["status"], seen["reviews"]) for seen in own["seen"]] == [(READER_REFUSED, [])] and own["roster"] == made["roster"], own

        # Renamed after the review: the reviewed text no longer describes the traveler, so nothing is saved.
        had = folders()
        stale = run("stale", {"name": SABLE, "renamed": "Sable I."})
        assert (stale["after"]["title"], stale["after"]["status"]) == (REVIEW, STALE) and folders() == had, stale
        assert stale["after"]["buttons"] == ["Save crew file for " + SABLE, "Back without saving"], stale["after"]
        assert [row["name"] for row in stale["roster"]] == [WREN, "Sable I.", ZOE, LONG], stale["roster"]
        sable = electron(ids[SABLE])
        assert take_in(save("Sable I.", ids[SABLE])) == TOOK % ("Sable I.", "Engineer", sable)

        # A profile this window may no longer write: the review stays, and nothing is saved.
        had = folders()
        observer = run("observer", {"name": WREN})
        assert (observer["after"]["title"], observer["after"]["status"]) == (REVIEW, NOT_WRITER) and folders() == had, observer

        # A sub-agent on staff can be exported; once let go, neither the open review nor a new one writes a file.
        hired = run("hired", {"name": KESTREL})
        assert hired["said"] == "Hired. Local permissions are off." and export(KESTREL) in hired["buttons"], hired
        kestrel = hired["roster"][-1]
        assert kestrel["name"] == KESTREL and kestrel["active"] is True and CREW_ID.fullmatch(kestrel["id"]), kestrel
        had = folders()
        gone = run("dismissed", {"name": KESTREL})
        assert gone["said"] == "Sub-agent dismissed." and gone["roster"][-1]["active"] is False, gone
        assert gone["late"] == {"error": STALE} and gone["fresh"] == {"error": NOT_ON_ROSTER} and folders() == had, gone
        assert export(KESTREL) not in gone["buttons"] and "Rename " + KESTREL in gone["buttons"], gone["buttons"]
        assert [caption for caption in gone["buttons"] if caption.startswith("Export ")] == [export(name) for name in (WREN, "Sable I.", ZOE, LONG)]

        # Three travelers are on staff in the Electron world under the IDs this edition gave them, and
        # this edition's roster is as it was typed, renamed and staffed here: no export touched it.
        assert staff() == [(wren, "Wren (Engineer) scripted (not AI)"), (zoe, ZOE + " (Oracle) scripted (not AI)"),
                           (sable, "Sable I. (Engineer) scripted (not AI)")], staff()
        assert [(row["id"], row["name"]) for row in crew()] == [(ids[WREN], WREN), (ids[SABLE], "Sable I."), (ids[ZOE], ZOE),
                                                                (ids[LONG], LONG), (kestrel["id"], KESTREL)], crew()
    print("GODOT_CREW_CARD_EXPORT_OK")


if __name__ == "__main__":
    main()
