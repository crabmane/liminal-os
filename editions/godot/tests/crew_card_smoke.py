"""A traveler hired in the Electron edition is taken into this edition by hand, under the same ID.

The Electron command line hires two agents in a disposable world and writes who is on staff to a
file (`agent export`): an ID, a name and a profession for each, and nothing else. This rehearsal
opens Crew Quarters from the World Directory in a fresh engine process for every stage, chooses
that file and reads it only after a second press. It checks what is refused before anything is
shown (another extension, a hidden file, a path that is not absolute, a missing file, a file over
the limit, bytes that are not text, another format or edition, extra or missing fields, too many
identities, an ID, a name or a profession this edition cannot hold), that every way out saves
nothing, that one approval adds one traveler under the ID Electron gave it and saves only the ID
and the name, that the traveler arrives with every permission closed, that an ID this profile
already holds records under is refused, that the reviewed identity is the one added even when the
file changes afterwards, that the traveler is still there after a restart, is renamed and boards a
train under the same ID, and that a full roster refuses one more. The Electron world is not
written to by any of it.
The native file chooser cannot be driven in a headless engine process, so the stage answers its
signal with a path. No model, no network, no shell, and no file of the person's.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
REPO = PROJECT.parents[1]
PANEL = "Crew Quarters · Local Identities"
FILE = "Crew Quarters · Electron Crew File"
REVIEW = "Crew Quarters · Review Identity"
READ, NO_READ, NO_ADD, TO_FILE = "Read this crew file", "Back without reading", "Back without adding", "Back to the crew file"
NOT_JSON = "Choose an Electron crew file (.json)."
NOT_A_CHOICE = "Choose one non-hidden file with a supported text extension."
UNOPENED = "This file could not be opened."
TOO_LARGE = "This file is larger than the 8 KiB review limit."
NOT_TEXT = "Choose a small UTF-8 text file."
NOT_UTF8 = "Choose a nonempty UTF-8 text file."
REFUSED = "Not a supported Electron crew file."
NOBODY = "This crew file names nobody."
TOO_MANY = "This crew file names more than 16 identities. Export fewer from Electron with --agent."
BAD_ROW = "This crew file contains an invalid entry."
BAD_ID = "This crew file contains an identity whose ID cannot be used here."
BAD_NAME = "This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."
BAD_PROFESSION = "This crew file contains a profession this edition cannot show."
LIST_INFO = "Choose one identity to review. Nothing is added until you approve it on the next screen."
REVIEW_INFO = ("Approving adds one local traveler at the mall under the ID this identity has in Electron. It carries no model "
               "access, permissions, memory or task history, and nothing is sent to Electron.")
ADDED = "Traveler added under its Electron ID. No permissions granted."
HELD = "This profile already holds records under that ID, so it was not added."
FULL = "The custom crew limit was reached."
PROVIDERS = ["ollama", "offline_fixture", "local_model", "local_worker", "claude", "openai"]


def local(electron_id):
    """An Electron agent ID as this edition writes a crew ID: the same 32 hexadecimal digits."""
    return "crew-" + electron_id.replace("-", "")


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    godot = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    if not godot:
        raise SystemExit("Godot executable not found. Pass it as the first argument.")
    if not shutil.which("node"):
        raise SystemExit("Node.js not found. The Electron command line writes the crew file.")
    stage_script = [godot, "--headless", "--path", str(PROJECT), "--script", "res://tests/crew_card_stage.gd",
                    "--", "--crew-card-stage"]
    with tempfile.TemporaryDirectory(prefix="liminal-crew-card-") as home, \
            tempfile.TemporaryDirectory(prefix="liminal-crew-card-full-") as full_home, \
            tempfile.TemporaryDirectory(prefix="liminal-crew-files-") as folder:
        home, full_home, folder = Path(home), Path(full_home), Path(folder)
        world = folder / "electron"
        files = folder / "files"
        files.mkdir()

        def godot_env(where):
            env = os.environ.copy()
            env.update({"XDG_DATA_HOME": str(where), "XDG_CONFIG_HOME": str(where), "XDG_CACHE_HOME": str(where)})
            return env

        cli_env = dict(os.environ, XDG_DATA_HOME=str(folder / "xdg"), XDG_CONFIG_HOME=str(folder / "xdg"),
                       XDG_CACHE_HOME=str(folder / "xdg"))

        def cli(*args, ok=True):
            done = subprocess.run(["node", str(REPO / "src/harness/cli.js"), *args, "--dir", str(world)], cwd=REPO,
                                  env=cli_env, capture_output=True, text=True, timeout=60)
            assert (done.returncode == 0) == ok, done.stdout + done.stderr
            return done.stdout + done.stderr

        def staff():
            """Who the Electron world says is on staff: (ID, the rest of the line)."""
            return [tuple(line.split("  ", 1)) for line in cli("agent", "list").splitlines() if line.strip()]

        def profile(where=home):
            found = list(where.rglob("colony-v1.json"))
            assert len(found) <= 1, found
            return found[0] if found else None

        def saved():
            path = profile()
            return json.loads(path.read_text(encoding="utf-8")) if path else {}

        def run(stage, plan, where=home):
            """One engine process. Returns what its screens showed."""
            plan_file = where / "plan.json"
            plan_file.write_text(json.dumps(plan), encoding="utf-8")
            done = subprocess.run(stage_script + [stage, str(plan_file)], env=godot_env(where), capture_output=True,
                                  text=True, timeout=90)
            output = done.stdout + done.stderr
            assert not any(line.startswith("SCRIPT ERROR") for line in output.splitlines()), output
            seen = [line for line in done.stdout.splitlines() if line.startswith("CREW_CARD_SEEN:")]
            assert done.returncode == 0 and len(seen) == 1, output
            assert not list(where.rglob("*.writer")) and not list(where.rglob("*.json.tmp")), list(where.rglob("*"))
            return json.loads(seen[0].split(":", 1)[1])

        def electron_bytes():
            return {str(path.relative_to(world)): path.read_bytes() for path in sorted(world.rglob("*")) if path.is_file()}

        # The Electron edition: nobody to export, then two hires and the files a person would carry over.
        turns = folder / "turns.json"
        turns.write_text('[{"say":"hi"}]', encoding="utf-8")
        crew, one = files / "crew.json", files / "ada.json"
        assert "no agent on staff" in cli("agent", "export", "--out", str(crew), ok=False).lower() and not crew.exists()
        cli("agent", "add", "--name", "Ada", "--profession", "Cartographer", "--provider", "scripted", "--script", str(turns))
        cli("agent", "add", "--name", "Bo Li", "--provider", "scripted", "--script", str(turns))
        cli("agent", "export", "--out", str(crew))
        cli("agent", "export", "--out", str(one), "--agent", "ada")
        (ada_id, ada_line), (bo_id, bo_line) = staff()
        assert ada_line.startswith("Ada (Cartographer)") and bo_line.startswith("Bo Li (Engineer)"), (ada_line, bo_line)
        card = json.loads(crew.read_text(encoding="utf-8"))
        assert list(card) == ["format", "edition", "exportedAt", "identities"], list(card)
        assert card["identities"] == [{"id": ada_id, "name": "Ada", "profession": "Cartographer"},
                                      {"id": bo_id, "name": "Bo Li", "profession": "Engineer"}], card
        assert json.loads(one.read_text(encoding="utf-8"))["identities"] == card["identities"][:1]
        ada, bo = local(ada_id), local(bo_id)
        assert len(ada) == 37 and ada != bo, (ada, bo)
        electron = electron_bytes()
        assert electron, "The Electron world wrote no file."
        text = crew.read_text(encoding="utf-8")

        # Files that are refused before anything is shown.
        def changed(name, edit):
            """The real card with one thing changed, saved under this name."""
            data = json.loads(text)
            edit(data)
            path = files / name
            path.write_text(json.dumps(data, indent=2), encoding="utf-8")
            return str(path)

        def row(name, edit):
            def first(data):
                edit(data["identities"][0])
            return changed(name, first)

        def literal(name, content):
            path = files / name
            path.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
            return str(path)

        many = [dict(card["identities"][0], id="%08x-0000-4000-8000-000000000000" % n) for n in range(17)]
        refusals = [
            (literal("crew.txt", text), NOT_JSON),
            (literal(".crew.json", text), NOT_A_CHOICE),
            ("files/crew.json", NOT_A_CHOICE),
            (str(files / "missing.json"), UNOPENED),
            (literal("large.json", text + " " * (8193 - len(text.encode("utf-8")))), TOO_LARGE),
            (literal("nul.json", text.encode("utf-8") + b"\x00"), NOT_TEXT),
            (literal("latin1.json", text.replace("Ada", "Ad\u00e9").encode("latin-1")), NOT_UTF8),
            (literal("blank.json", " \n"), NOT_UTF8),
            (literal("bom.json", b"\xef\xbb\xbf" + text.encode("utf-8")), NOT_UTF8),
            (literal("words.json", "Ada, Bo Li"), REFUSED),
            (literal("list.json", json.dumps(card["identities"])), REFUSED),
            (changed("format.json", lambda d: d.update(format="liminal-identity/2")), REFUSED),
            (changed("edition.json", lambda d: d.update(edition="godot")), REFUSED),
            (changed("extra.json", lambda d: d.update(permissions={ada_id: {"ollama": True}})), REFUSED),
            (changed("undated.json", lambda d: d.pop("exportedAt")), REFUSED),
            (changed("stamp.json", lambda d: d.update(exportedAt="yesterday")), REFUSED),
            (changed("stamp-number.json", lambda d: d.update(exportedAt=1)), REFUSED),
            (changed("unlisted.json", lambda d: d.update(identities={"0": d["identities"][0]})), REFUSED),
            (changed("nobody.json", lambda d: d.update(identities=[])), NOBODY),
            (changed("many.json", lambda d: d.update(identities=many)), TOO_MANY),
            (changed("row-text.json", lambda d: d.update(identities=["Ada"])), BAD_ROW),
            (row("row-extra.json", lambda r: r.update(provider="ollama")), BAD_ROW),
            (row("row-short.json", lambda r: r.pop("profession")), BAD_ROW),
            (row("row-name-number.json", lambda r: r.update(name=7)), BAD_ROW),
            (row("row-id-number.json", lambda r: r.update(id=7)), BAD_ROW),
            (row("id-upper.json", lambda r: r.update(id=ada_id.upper())), BAD_ID),
            (row("id-local.json", lambda r: r.update(id=ada)), BAD_ID),
            (row("id-grouping.json", lambda r: r.update(id=ada_id.replace("-", "", 1) + "-")), BAD_ID),
            (row("id-letters.json", lambda r: r.update(id="g" + ada_id[1:])), BAD_ID),
            (row("id-twice.json", lambda r: r.update(id=bo_id)), BAD_ID),
            (row("name-empty.json", lambda r: r.update(name="")), BAD_NAME),
            (row("name-long.json", lambda r: r.update(name="A" * 65)), BAD_NAME),
            (row("name-bytes.json", lambda r: r.update(name="\u00e9" * 33)), BAD_NAME),
            (row("name-lines.json", lambda r: r.update(name="Ada\nJune")), BAD_NAME),
            (row("name-padded.json", lambda r: r.update(name=" Ada")), BAD_NAME),
            (row("name-direction.json", lambda r: r.update(name="Ada\u202e")), BAD_NAME),
            (row("profession-long.json", lambda r: r.update(profession="C" * 41)), BAD_PROFESSION),
            (row("profession-lines.json", lambda r: r.update(profession="Lead\nJune")), BAD_PROFESSION),
            (row("profession-empty.json", lambda r: r.update(profession="")), BAD_PROFESSION),
        ]
        assert not profile(), "The profile exists before the desktop first ran."
        seen = run("refused", [path for path, _ in refusals])
        assert seen["roster"] == [], seen["roster"]
        for (path, why), shown in zip(refusals, seen["seen"], strict=True):
            assert shown == {"title": FILE, "status": why, "reviews": []}, (path, why, shown)
        assert not profile(), "A refused crew file wrote a profile."

        # The list, and every way out of the three screens.
        reviews = ["Review Ada (Cartographer)", "Review Bo Li (Engineer)"]
        listed = run("listed", {"path": str(crew)})
        assert listed["asked"] == {"title": FILE, "labels": ["Read this selected file?\n" + str(crew)], "buttons": [READ, NO_READ]}, listed
        assert (listed["title"], listed["info"], listed["labels"], listed["buttons"], listed["roster"]) == (
            FILE, LIST_INFO, [], reviews + [NO_ADD], []), listed
        backed = run("backed", {"path": str(crew), "review": reviews[0]})
        assert backed == {"titles": [PANEL, PANEL, REVIEW, FILE, PANEL], "offered": reviews, "roster": []}, backed
        assert not profile(), "Reading a crew file or backing out of it wrote a profile."

        # One approval, one traveler: Ada, under the ID Electron gave her.
        closed = {"on_roster": True, "world": "mall", "gates": {provider: False for provider in PROVIDERS}, "unreadable": False}

        def facts(found, label):
            assert not any(found.pop("rules").values()), found
            assert found == dict(closed, label=label), found

        adopted = run("adopt", {"path": str(crew), "review": reviews[0], "add": "Add Ada as a local traveler", "id": ada})
        assert adopted["review"] == {"title": REVIEW, "info": REVIEW_INFO, "buttons": ["Add Ada as a local traveler", TO_FILE], "labels": [
            "Name: Ada\nProfession in Electron: Cartographer (shown here, not saved)\nElectron ID: %s\nID in this edition: %s" % (ada_id, ada)]}, adopted["review"]
        assert adopted["after"] == {"title": PANEL, "status": ADDED}, adopted["after"]
        assert adopted["again"] == [["Ada (Cartographer) is already on this roster as Ada."], reviews[1:]], adopted["again"]
        assert adopted["roster"] == [{"id": ada, "name": "Ada"}], adopted["roster"]
        facts(adopted["facts"], "Ada")
        kept = saved()
        assert kept["custom_crew"] == {"version": 1, "members": [{"id": ada, "name": "Ada"}]}, kept["custom_crew"]
        on_disk = profile().read_text(encoding="utf-8")
        assert on_disk.count(ada) == 1 and ada_id not in on_disk and "Cartographer" not in on_disk and bo not in on_disk, "More than the ID and the name was saved."
        assert ada not in json.dumps(kept.get("agent_policy", {})), kept.get("agent_policy")

        # A restart: still there; renamed and aboard a train under the same ID.
        rode = run("kept", {"id": ada, "name": "Ada", "renamed": "Ada Lovelace", "stop": "eternal-transit"})
        assert rode["before"] == {"roster": [{"id": ada, "name": "Ada"}], "label": "Ada"}, rode["before"]
        assert rode["renamed"] == "Name updated. The identity and journeys are unchanged." and rode["boarded"] == "Journey saved.", rode
        assert rode["roster"] == [{"id": ada, "name": "Ada Lovelace"}] and rode["last_rider"] == ada, rode
        assert rode["ride"].get("to") == "eternal-transit", rode["ride"]
        aboard = rode["facts"]
        assert not any(aboard["rules"].values()) and aboard["gates"] == closed["gates"] and aboard["label"] == "Ada Lovelace", aboard
        again = run("listed", {"path": str(one)})
        assert (again["labels"], again["buttons"]) == (["Ada (Cartographer) is already on this roster as Ada Lovelace."], [NO_ADD]), again

        # Bo Li's ID already has switches saved under it in this profile: refused, and nothing opens.
        path = profile()
        before = path.read_bytes()
        planted = json.loads(before)
        policy = planted.get("agent_policy") or {}
        planted["agent_policy"] = {"rules": dict(policy.get("rules", {}), **{bo: {provider: True for provider in PROVIDERS}}),
                                   "audit": policy.get("audit", [])}
        path.write_text(json.dumps(planted), encoding="utf-8")
        held_bytes = path.read_bytes()
        add_bo = {"path": str(crew), "review": reviews[1], "add": "Add Bo Li as a local traveler", "id": bo}
        held = run("adopt", add_bo)
        assert held["after"] == {"title": REVIEW, "status": HELD} and held["again"] == [], held
        assert held["roster"] == [{"id": ada, "name": "Ada Lovelace"}], held["roster"]
        assert held["facts"]["on_roster"] is False and held["facts"]["gates"] == closed["gates"] and held["facts"]["unreadable"] is False, held["facts"]
        assert path.read_bytes() == held_bytes, "A refused identity changed the profile."
        path.write_bytes(before)

        # With that record gone, Bo Li is added as reviewed, although the file changed after it was read.
        swapped = json.loads(text)
        swapped["identities"] = [{"id": bo_id, "name": "Mallory", "profession": "Engineer"}]
        added = run("adopt", dict(add_bo, swap=json.dumps(swapped)))
        assert added["after"] == {"title": PANEL, "status": ADDED}, added["after"]
        assert added["again"] == [["Mallory (Engineer) is already on this roster as Bo Li."], []], added["again"]
        assert added["roster"] == [{"id": ada, "name": "Ada Lovelace"}, {"id": bo, "name": "Bo Li"}], added["roster"]
        facts(added["facts"], "Bo Li")
        assert saved()["custom_crew"]["members"] == added["roster"] and "Mallory" not in profile().read_text(encoding="utf-8")

        # A full roster takes nobody else.
        full = run("full", {"path": str(one), "review": reviews[0], "add": "Add Ada as a local traveler", "id": ada, "fill": 16}, full_home)
        assert full == {"filled": 16, "title": REVIEW, "status": FULL, "count": 16, "has": False}, full

        # The Electron world was only read by its own command line, and names the same two IDs.
        assert electron_bytes() == electron, "The Electron world changed."
        assert [ident for ident, _ in staff()] == [ada_id, bo_id]
        assert [member["id"] for member in saved()["custom_crew"]["members"]] == [local(ada_id), local(bo_id)]
    print("GODOT_CREW_CARD_OK")


if __name__ == "__main__":
    main()
