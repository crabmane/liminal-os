"""A traveler from the Electron edition, or from the 2D edition, signs in at the 3D Archive under
the same ID.

The Electron command line hires two agents in a disposable world and exports them. The 2D
edition's own screens make a traveler and export them. The real 3D scene then takes both files
in, with the keyboard, in a fresh engine process for each part: who a file names, what signing
one of them in would do, what is kept (the ID and the name, nothing else), who is still signed in
after a restart, a changed name under the same ID, one traveler in place of another, signing out,
and every way back that changes nothing. Files that are refused are put to the 2D edition's
reader as well, and the two must refuse the same ones. A kept card that cannot be read is left
byte for byte as it was. Neither of the other two editions is written to.

The native file chooser cannot be driven in a headless engine process, so the stage answers its
signal with a path. No model, no network, and no file of the person's.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
REPO = PROJECT.parents[1]
FLAT = REPO / "editions/godot"
ARCHIVE, CARD, CHOOSE, IN, OUT, CLOSE = ("Open Archive", "Traveler card", "Choose a crew file\u2026", "Sign in", "Sign out",
                                         "Close traveler card")
NOBODY = "Nobody is signed in. Choose a crew file written by the Electron or the 2D edition."
KEPT = "Saved: the ID and the name, nothing else.\n"
LEFT = "Signed out. No other edition was changed.\n"
UNREAD = "Cannot read the traveler card kept here. Signing in and out is off."
UNSAVED = "Could not save the traveler card. Nothing changed."
UNREMOVED = "Could not remove the traveler card. Nothing changed."
REFUSED = "Not a crew file from the Electron or the 2D edition."
NOT_JSON = "Choose a crew file (.json)."
HIDDEN = "Choose one non-hidden file."
UNOPENED = "This file could not be opened."
LINKED = "This is a link to another file. Choose the file itself."
TOO_LARGE = "This file is larger than the 8 KiB limit."
NOT_TEXT = "Choose a nonempty UTF-8 text file."
EMPTY = "This crew file names nobody."
TOO_MANY = "This crew file names more than 16 identities."
BAD_ROW = "This crew file contains an invalid entry."
BAD_ID = "This crew file contains an identity whose ID cannot be used here."
BAD_NAME = "This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."
BAD_PROFESSION = "This crew file contains a profession this edition cannot show."
WREN = "Wr\u00e9n O'Dell"


def main():
    if sys.platform != "linux":
        raise SystemExit("This source rehearsal requires Linux XDG isolation.")
    godot = shutil.which(sys.argv[1] if len(sys.argv) > 1 else "godot")
    if not godot:
        raise SystemExit("Godot executable not found. Pass it as the first argument.")
    if not shutil.which("node"):
        raise SystemExit("Node.js not found. The Electron command line writes the crew file.")
    with tempfile.TemporaryDirectory(prefix="liminal-3d-traveler-") as folder:
        folder = Path(folder)
        files, home, flat_home, world = (folder / name for name in ("files", "home", "flat", "electron"))
        for path in (files, home, flat_home):
            path.mkdir()
        store = home / "liminal-os-3d-preview"
        kept = store / "traveler-v1.json"

        def env(where):
            return dict(os.environ, XDG_DATA_HOME=str(where), XDG_CONFIG_HOME=str(where), XDG_CACHE_HOME=str(where))

        def engine(project, script, args, where, mark):
            done = subprocess.run([godot, "--headless", "--path", str(project), "--script", "res://" + script, "--", *args],
                                  env=env(where), capture_output=True, text=True, timeout=90)
            output = done.stdout + done.stderr
            assert not any(line.startswith("SCRIPT ERROR") for line in output.splitlines()), output
            seen = [line for line in done.stdout.splitlines() if line.startswith(mark)]
            assert done.returncode == 0 and len(seen) == 1, output
            return json.loads(seen[0].split(":", 1)[1])

        plan = folder / "plan.json"

        def play(*steps):
            """One start of the 3D edition. What it showed at the start and after each step."""
            plan.write_text(json.dumps(steps), encoding="utf-8")
            return engine(PROJECT, "smoke_traveler.gd", [str(plan)], home, "TRAVELER_SEEN:")

        def flat(script, flag, mark, stage, wanted):
            plan.write_text(json.dumps(wanted), encoding="utf-8")
            return engine(FLAT, "tests/" + script, [flag, stage, str(plan)], flat_home, mark)

        def cli(*args):
            done = subprocess.run(["node", str(REPO / "src/harness/cli.js"), *args, "--dir", str(world)], cwd=REPO,
                                  env=env(folder / "xdg"), capture_output=True, text=True, timeout=60)
            assert done.returncode == 0, done.stdout + done.stderr

        def tree(where):
            return {str(path.relative_to(where)): path.read_bytes() for path in sorted(where.rglob("*")) if path.is_file()}

        def card(who, name):
            """The whole kept file, to the byte."""
            return json.dumps({"format": "liminal-3d-traveler/1", "id": who, "name": name}, indent=2,
                              ensure_ascii=False).encode("utf-8")

        def shown(seen, **wanted):
            assert {key: seen[key] for key in wanted} == wanted, (wanted, seen)

        # The two other editions write the files a person would carry over.
        turns = folder / "turns.json"
        turns.write_text('[{"say":"hi"}]', encoding="utf-8")
        crew = files / "crew.json"
        cli("agent", "add", "--name", "Ada", "--profession", "Cartographer", "--provider", "scripted", "--script", str(turns))
        cli("agent", "add", "--name", "Bo Li", "--provider", "scripted", "--script", str(turns))
        cli("agent", "export", "--out", str(crew))
        export = ("crew_card_export_stage.gd", "--crew-card-export-stage", "CREW_CARD_EXPORT_SEEN:")
        wren_local = flat(*export, "made", {"names": [WREN]})["roster"][0]["id"]
        flat(*export, "saved", {"name": WREN})
        (from_flat,) = flat_home.rglob("crew-identity.json")
        text = crew.read_text(encoding="utf-8")
        ada, bo = (row["id"] for row in json.loads(text)["identities"])
        flat_card = json.loads(from_flat.read_text(encoding="utf-8"))
        wren = flat_card["identities"][0]["id"]
        assert "crew-" + wren.replace("-", "") == wren_local and len({ada, bo, wren}) == 3, (wren, wren_local)
        electron_before, flat_before = tree(world), tree(flat_home)

        # A first start: nobody is signed in, and looking at the card and at a file saves nothing.
        first = play("tab", "enter", "tab", "tab", "back", "back", "enter", {"cancel": True}, "enter", {"file": str(crew)},
                     "down", "tab", "tab", "tab", "tab", "escape", "enter", "escape", "back", "enter")
        shown(first[0], focus=ARCHIVE, card=False, notebook=False, visitor="")
        shown(first[1], focus=CARD, card=False)
        shown(first[2], focus=CHOOSE, card=True, notebook=False, status=NOBODY, buttons=[CHOOSE, CLOSE], names=[], visitor="")
        assert [seen["focus"] for seen in first[3:7]] == [CLOSE, CHOOSE, CLOSE, CHOOSE], "Tab leaves the open card."
        shown(first[8], focus=CHOOSE, status=NOBODY, buttons=[CHOOSE, CLOSE])
        listed = {"names": ["Ada (Cartographer)", "Bo Li (Engineer)"], "buttons": [IN, CHOOSE, CLOSE], "card": True, "visitor": ""}
        shown(first[10], focus="ItemList", chosen=[0], status="Sign in Ada?\nID " + ada, **listed)
        shown(first[11], focus="ItemList", chosen=[1], status="Sign in Bo Li?\nID " + bo, **listed)
        assert [seen["focus"] for seen in first[12:16]] == [IN, CHOOSE, CLOSE, "ItemList"], "Tab leaves the open card."
        shown(first[16], focus=CARD, card=False, visitor="")
        shown(first[17], focus=CHOOSE, status=NOBODY, names=[], buttons=[CHOOSE, CLOSE])
        shown(first[18], focus=CARD, card=False)
        shown(first[20], notebook=True, card=False)
        assert not store.exists() or not kept.exists(), "Looking at a crew file signed somebody in."

        # Files that are refused say why and leave the card as it was. The 2D edition refuses them too.
        def changed(name, edit, base=text):
            data = json.loads(base)
            edit(data)
            return literal(name, json.dumps(data, indent=2))

        def literal(name, content):
            path = files / name
            path.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))
            return str(path)

        def row(name, edit):
            return changed(name, lambda data: edit(data["identities"][0]))

        (files / "link.json").symlink_to(crew)
        many = [{"id": "%08x-0000-4000-8000-000000000000" % n, "name": "Ada", "profession": "Clerk"} for n in range(17)]
        raw = text.encode("utf-8")
        refusals = [
            (literal("crew.txt", text), NOT_JSON),
            (literal(".crew.json", text), HIDDEN),
            ("files/crew.json", HIDDEN),
            (str(files / "missing.json"), UNOPENED),
            (str(files / "link.json"), LINKED),
            (literal("large.json", raw + b" " * (8193 - len(raw))), TOO_LARGE),
            (literal("nul.json", raw + b"\x00"), NOT_TEXT),
            (literal("latin1.json", text.replace("Ada", "Ad\u00e9").encode("latin-1")), NOT_TEXT),
            (literal("blank.json", " \n"), NOT_TEXT),
            (literal("bom.json", b"\xef\xbb\xbf" + raw), NOT_TEXT),
            (literal("words.json", "Ada, Bo Li"), REFUSED),
            (literal("list.json", "[]"), REFUSED),
            (changed("format.json", lambda d: d.update(format="liminal-identity/2")), REFUSED),
            (changed("format-number.json", lambda d: d.update(format=1)), REFUSED),
            (changed("edition.json", lambda d: d.update(edition="browser")), REFUSED),
            (changed("extra.json", lambda d: d.update(permissions={ada: {"ollama": True}})), REFUSED),
            (changed("undated.json", lambda d: d.pop("exportedAt")), REFUSED),
            (changed("stamp.json", lambda d: d.update(exportedAt="yesterday, some time ago")), REFUSED),
            (changed("unlisted.json", lambda d: d.update(identities={"0": d["identities"][0]})), REFUSED),
            (changed("nobody.json", lambda d: d.update(identities=[])), EMPTY),
            (changed("many.json", lambda d: d.update(identities=many)), TOO_MANY),
            (changed("row-text.json", lambda d: d.update(identities=["Ada"])), BAD_ROW),
            (row("row-extra.json", lambda r: r.update(provider="ollama")), BAD_ROW),
            (row("row-short.json", lambda r: r.pop("profession")), BAD_ROW),
            (row("row-name-number.json", lambda r: r.update(name=7)), BAD_ROW),
            (row("row-id-number.json", lambda r: r.update(id=7)), BAD_ROW),
            (row("row-profession-number.json", lambda r: r.update(profession=7)), BAD_ROW),
            (row("id-upper.json", lambda r: r.update(id="A" + ada[1:])), BAD_ID),
            (row("id-local.json", lambda r: r.update(id="crew-" + ada.replace("-", ""))), BAD_ID),
            (row("id-grouping.json", lambda r: r.update(id=ada.replace("-", "", 1) + "-")), BAD_ID),
            (row("id-long.json", lambda r: r.update(id=ada + "0")), BAD_ID),
            (row("id-short.json", lambda r: r.update(id=ada[:-1])), BAD_ID),
            (literal("nul-inside.json", text.replace("Ada", "A\0a")), NOT_TEXT),
            (row("id-letters.json", lambda r: r.update(id="g" + ada[1:])), BAD_ID),
            (row("id-twice.json", lambda r: r.update(id=bo)), BAD_ID),
            (row("name-empty.json", lambda r: r.update(name="")), BAD_NAME),
            (row("name-long.json", lambda r: r.update(name="A" * 65)), BAD_NAME),
            (row("name-bytes.json", lambda r: r.update(name="\u00e9" * 33)), BAD_NAME),
            (row("name-lines.json", lambda r: r.update(name="Ada\nJune")), BAD_NAME),
            (row("name-delete.json", lambda r: r.update(name="Ada\x7fJune")), BAD_NAME),
            (row("name-separator.json", lambda r: r.update(name="Ada\u2028June")), BAD_NAME),
            (row("name-direction.json", lambda r: r.update(name="Ada\u202eJune")), BAD_NAME),
            (row("name-isolate.json", lambda r: r.update(name="Ada\u2066June")), BAD_NAME),
            (row("name-padded.json", lambda r: r.update(name=" Ada")), BAD_NAME),
            (row("profession-long.json", lambda r: r.update(profession="C" * 41)), BAD_PROFESSION),
            (row("profession-lines.json", lambda r: r.update(profession="Lead\nJune")), BAD_PROFESSION),
            (row("profession-empty.json", lambda r: r.update(profession="")), BAD_PROFESSION),
        ]
        steps = ["tab", "enter"]
        for path, _ in refusals:
            steps += ["enter", {"file": path}]
        told = play(*steps, {"walk": False}, "escape", {"walk": True})
        for (path, why), seen in zip(refusals, told[4::2]):
            shown(seen, status=why + "\n" + NOBODY, names=[], buttons=[CHOOSE, CLOSE], focus=CHOOSE, visitor="")
        judged = flat("crew_card_stage.gd", "--crew-card-stage", "CREW_CARD_SEEN:", "refused", [path for path, _ in refusals])
        for (path, _), seen in zip(refusals, judged["seen"], strict=True):
            assert seen["status"] and not seen["reviews"], ("The 2D edition takes what this one refuses.", path, seen)
        assert not kept.exists(), "A refused crew file signed somebody in."
        # Its own files carry no profession, and it takes one from Electron only.
        only_flat = json.dumps(flat_card)
        crossed = [(changed("flat-profession.json", lambda d: d["identities"][0].update(profession="Clerk"), only_flat), BAD_ROW),
                   (changed("flat-as-electron.json", lambda d: d.update(edition="electron"), only_flat), BAD_ROW)]
        # What just fits: a name of 64 bytes, a profession of 40 letters, 16 people, a file of 8 KiB.
        fits = json.loads(text)
        fits["identities"] = [dict(entry, name="\u00e9" * 32, profession="C" * 40) for entry in many[:16]]
        whole = json.dumps(fits, ensure_ascii=False)
        brim = literal("brim.json", whole + " " * (8192 - len(whole.encode("utf-8"))))
        last = play("tab", "enter", "enter", {"file": crossed[0][0]}, "enter", {"file": crossed[1][0]}, "enter", {"file": brim})
        shown(last[4], status=BAD_ROW + "\n" + NOBODY)
        shown(last[6], status=BAD_ROW + "\n" + NOBODY)
        shown(last[8], names=["\u00e9" * 32 + " (" + "C" * 40 + ")"] * 16, status="Sign in " + "\u00e9" * 32 + "?\nID " + many[0]["id"])

        # Bo Li signs in from the Electron file. The ID is the one Electron gave them.
        signed = play("tab", "enter", "enter", {"file": str(crew)}, "down", "tab", "enter", "tab", "tab", "tab", "enter")
        shown(signed[7], status=KEPT + "Bo Li is signed in.\nID " + bo, focus=CLOSE, names=[], buttons=[CHOOSE, OUT, CLOSE],
              visitor="Visitor: Bo Li")
        assert [seen["focus"] for seen in signed[8:11]] == [CHOOSE, OUT, CLOSE], "Tab leaves the open card."
        shown(signed[11], card=False, focus=CARD, visitor="Visitor: Bo Li")
        assert kept.read_bytes() == card(bo, "Bo Li"), kept.read_bytes()
        assert sorted(path.name for path in store.iterdir() if path.is_file()) == ["traveler-v1.json"], list(store.iterdir())

        # After a restart they are still there. The same file offers nothing new for them, and says
        # whose place Ada would take. Every way back leaves Bo Li signed in.
        again = play("tab", "enter", "enter", {"file": str(crew)}, "down", "tab", "tab", "tab", "tab", "enter", "tab", "enter",
                     {"file": str(files / "blank.json")}, "escape", {"walk": True})
        shown(again[0], visitor="Visitor: Bo Li", card=False, focus=ARCHIVE)
        shown(again[2], status="Bo Li is signed in.\nID " + bo, buttons=[CHOOSE, OUT, CLOSE], focus=CHOOSE)
        shown(again[4], chosen=[0], status="Sign in Ada? This takes the place of Bo Li.\nID " + ada, buttons=[IN, CHOOSE, OUT, CLOSE])
        shown(again[5], chosen=[1], status="Bo Li is signed in already.\nID " + bo, buttons=[CHOOSE, OUT, CLOSE])
        assert [seen["focus"] for seen in again[6:10]] == [CHOOSE, OUT, CLOSE, "ItemList"], "Tab leaves the open card."
        shown(again[10], focus="ItemList", chosen=[1], visitor="Visitor: Bo Li")
        shown(again[13], status=NOT_TEXT + "\nBo Li is signed in.\nID " + bo, names=[], buttons=[CHOOSE, OUT, CLOSE])
        assert kept.read_bytes() == card(bo, "Bo Li"), "Looking changed who is signed in."

        # The traveler made in the 2D edition takes their place, under the ID they have there; the
        # same ID with another name is the same traveler, renamed.
        renamed = changed("renamed.json", lambda d: d["identities"][0].update(name="Wren the Second"), only_flat)
        moved = play("tab", "enter", "enter", {"file": str(from_flat)}, "tab", "enter")
        shown(moved[4], names=[WREN], status="Sign in %s? This takes the place of Bo Li.\nID %s" % (WREN, wren), visitor="Visitor: Bo Li")
        shown(moved[6], status=KEPT + "%s is signed in.\nID %s" % (WREN, wren), visitor="Visitor: " + WREN)
        assert kept.read_bytes() == card(wren, WREN), kept.read_bytes()
        named = play("tab", "enter", "enter", {"file": renamed}, "tab", {"remove": renamed}, "enter")
        shown(named[4], names=["Wren the Second"], visitor="Visitor: " + WREN, buttons=[IN, CHOOSE, OUT, CLOSE],
              status="Signed in here as %s. Signing in changes the name to Wren the Second.\nID %s" % (WREN, wren))
        shown(named[7], visitor="Visitor: Wren the Second", status=KEPT + "Wren the Second is signed in.\nID " + wren)
        assert kept.read_bytes() == card(wren, "Wren the Second"), kept.read_bytes()

        # The card and the notebook are never open together, F at the desk opens nothing behind the
        # card, and an unsaved draft is still there afterwards.
        both = play("enter", "x", {"click": CARD}, {"at_desk": True}, "f", {"click": ARCHIVE}, "escape", "f")
        shown(both[2], notebook=True, card=False, note="x")
        shown(both[3], notebook=False, card=True, note="x", focus=CHOOSE)
        shown(both[5], notebook=False, card=True)
        shown(both[6], notebook=True, card=False, note="x", focus="TextEdit")
        shown(both[7], notebook=False, card=False, focus=ARCHIVE)
        shown(both[8], notebook=True, card=False, note="x")
        assert not (store / "archive-preview-v1.txt").exists(), "Opening the card saved the draft."

        # A save or a removal that cannot be done changes nothing, and says so.
        before = kept.read_bytes()
        pending = store / "traveler-v1.json.tmp"
        pending.mkdir()
        stuck = play("tab", "enter", "enter", {"file": str(crew)}, "tab", "enter")
        shown(stuck[6], status=UNSAVED, visitor="Visitor: Wren the Second", card=True, names=listed["names"])
        pending.rmdir()
        assert kept.read_bytes() == before, "A failed save changed the kept card."
        gone = play("tab", "enter", "tab", {"remove": str(kept)}, "enter")
        shown(gone[5], status=UNREMOVED, visitor="Visitor: Wren the Second")
        kept.mkdir()
        blocked = play("tab", "enter", "enter", {"file": str(crew)}, "tab", "enter")
        shown(blocked[6], status=UNSAVED, visitor="")
        assert not pending.exists(), "A failed save left its pending file."
        kept.rmdir()
        kept.write_bytes(before)

        # Signing out removes the kept card and nothing else.
        out = play("tab", "enter", "tab", "enter", "escape")
        shown(out[3], focus=OUT)
        shown(out[4], status=LEFT + NOBODY, visitor="", buttons=[CHOOSE, CLOSE], focus=CHOOSE)
        assert not kept.exists(), "The card is still kept after signing out."
        shown(play()[0], visitor="")

        # A kept card that cannot be read signs nobody in, and is left as it was.
        good = json.loads(before)
        spoiled = [b"", b"{", b"[]", b"\xff" + before, before + b" " * 1024,
                   *(json.dumps(edit).encode("utf-8") for edit in (
                       dict(good, format="liminal-3d-traveler/2"), dict(good, id=wren.upper()), dict(good, id=7),
                       dict(good, name="Ada\nJune"), dict(good, name=7), dict(good, world="mall"),
                       {"format": good["format"], "id": good["id"]}))]
        for content in spoiled:
            kept.write_bytes(content)
            unread = play("tab", "enter", "tab", "enter")
            shown(unread[0], visitor="", card=False)
            shown(unread[2], status=UNREAD, buttons=[CLOSE], focus=CLOSE, names=[], visitor="")
            shown(unread[3], focus=CLOSE)
            shown(unread[4], card=False, focus=CARD)
            assert kept.read_bytes() == content, "An unreadable card was changed."

        assert tree(world) == electron_before, "The Electron world was changed."
        after = tree(flat_home)
        moved = sorted(name for name in {*flat_before, *after} if flat_before.get(name) != after.get(name))
        assert all("/logs/" in name for name in moved), ("The 2D profile was changed.", moved)
    print("3D traveler rehearsal passed: %d crew files refused by both Godot editions, IDs from Electron and the 2D edition kept." % len(refusals))


if __name__ == "__main__":
    main()
