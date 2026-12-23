import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import second_machine_compare as compare


# This machine's own environment, so the tests also start on Windows, without the first machine's description.
WITHOUT_FIRST = {name: value for name, value in os.environ.items() if name != "FIRST_MACHINE" and not name.startswith("GIT_")}


def write(path, members, level=9):
    with ZipFile(path, "w") as archive:
        for name, data, method in members:
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.compress_type = method
            info.external_attr = 0o644 << 16
            archive.writestr(info, data, compresslevel=level if method == ZIP_DEFLATED else None)


class SecondMachineCompare(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_describe_is_one_line_of_plain_facts(self):
        printed = subprocess.run([sys.executable, str(Path(compare.__file__)), "--describe"], capture_output=True, text=True, check=True).stdout
        self.assertEqual(printed.count("\n"), 1)
        facts = json.loads(printed)
        self.assertEqual(sorted(facts), ["compression library", "processor", "python", "system", "temporary folder"])
        self.assertIn(" on ", facts["temporary folder"])
        self.assertTrue(all(isinstance(value, str) and value for value in facts.values()))

    def test_each_system_is_named_plainly(self):
        nowhere = self.dir / "no-such-file"
        (self.dir / "os-release").write_text('NAME="Ubuntu"\nPRETTY_NAME="Ubuntu 24.04.3 LTS"\n', encoding="utf-8")
        self.assertEqual(compare.system_name(self.dir / "os-release"), "Ubuntu 24.04.3 LTS")
        with mock.patch.object(compare.platform, "system", return_value="Darwin"), \
                mock.patch.object(compare.platform, "mac_ver", return_value=("15.6.1", ("", "", ""), "x86_64")):
            self.assertEqual(compare.system_name(nowhere), "macOS 15.6.1")
        with mock.patch.object(compare.platform, "system", return_value="Windows"), \
                mock.patch.object(compare.platform, "release", return_value="2025Server"), \
                mock.patch.object(compare.platform, "version", return_value="10.0.26100"):
            self.assertEqual(compare.system_name(nowhere), "Windows 2025Server 10.0.26100")
        with mock.patch.object(compare.platform, "system", return_value="Plan9"), \
                mock.patch.object(compare.platform, "platform", return_value="Plan9-4"):
            self.assertEqual(compare.system_name(nowhere), "Plan9-4")

    def test_the_copy_holds_the_committed_bytes_whatever_the_checkout_would_write(self):
        repo = self.dir / "repo"
        (repo / "project").mkdir(parents=True)
        (repo / "project" / "script.gd").write_bytes(b"extends Node\nvar a = 1\n")
        (repo / "project" / "note.txt").write_bytes(b"one\r\ntwo\r\n")

        def git(*args):
            # Only ever this test's own repository, and never the settings of a git command that started the tests.
            self.assertTrue(repo.resolve().is_relative_to(self.dir.resolve()))
            return subprocess.run(["git", "-C", str(repo), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *args],
                                  capture_output=True, text=True, check=True, env=WITHOUT_FIRST).stdout

        git("init", "-q")
        git("config", "core.autocrlf", "false")
        git("add", ".")
        git("commit", "-q", "-m", "two files")
        # From here on a checkout, and git archive with it, would write the script with Windows line endings.
        git("config", "core.autocrlf", "true")
        as_checked_out = subprocess.run(["git", "-C", str(repo), "archive", "--format=tar", "HEAD", "project"], capture_output=True, check=True, env=WITHOUT_FIRST).stdout
        self.assertIn(b"extends Node\r\nvar a = 1\r\n", as_checked_out)
        compare.committed(repo, "project", self.dir / "copy")
        self.assertEqual((self.dir / "copy" / "project" / "script.gd").read_bytes(), b"extends Node\nvar a = 1\n")
        self.assertEqual((self.dir / "copy" / "project" / "note.txt").read_bytes(), b"one\r\ntwo\r\n")

    def test_the_working_folder_copy_keeps_what_the_checkout_wrote(self):
        repo = self.dir / "repo"
        (repo / "project" / "src").mkdir(parents=True)
        (repo / "project" / "src" / "script.gd").write_bytes(b"extends Node\nvar a = 1\n")
        (repo / "other").mkdir()
        (repo / "other" / "elsewhere.txt").write_bytes(b"not in the project\n")

        def git(*args):
            # Only ever this test's own repository, and never the settings of a git command that started the tests.
            self.assertTrue(repo.resolve().is_relative_to(self.dir.resolve()))
            return subprocess.run(["git", "-C", str(repo), "-c", "user.name=test", "-c", "user.email=test@example.invalid", *args],
                                  capture_output=True, text=True, check=True, env=WITHOUT_FIRST).stdout

        git("init", "-q")
        git("config", "core.autocrlf", "false")
        git("add", ".")
        git("commit", "-q", "-m", "one script")
        # What a Windows checkout does to the script, and what an earlier step may leave beside it.
        (repo / "project" / "src" / "script.gd").write_bytes(b"extends Node\r\nvar a = 1\r\n")
        (repo / "project" / "left-behind.tmp").write_bytes(b"not tracked\n")

        self.assertEqual(compare.checked_out(repo, "project", self.dir / "working"), 1)
        self.assertEqual((self.dir / "working" / "project" / "src" / "script.gd").read_bytes(), b"extends Node\r\nvar a = 1\r\n")
        self.assertEqual(sorted(path.name for path in (self.dir / "working").rglob("*") if path.is_file()), ["script.gd"])
        # The committed copy of the same repository still holds the commit's own bytes.
        compare.committed(repo, "project", self.dir / "copy")
        self.assertEqual((self.dir / "copy" / "project" / "src" / "script.gd").read_bytes(), b"extends Node\nvar a = 1\n")
        with self.assertRaises(AssertionError):
            compare.checked_out(repo, "no-such-folder", self.dir / "nothing")

    def test_only_the_two_known_words_may_follow_the_two_arguments(self):
        editor = self.dir / "editor"
        editor.write_bytes(b"")
        for words in (["--something-else"], ["--working-folder", "--working-folder"], ["--own-machine", "--own-machine"],
                      ["--working-folder", "--something-else"], ["--own-machine", "extra"]):
            result = subprocess.run([sys.executable, str(Path(compare.__file__)), str(editor), str(self.dir), *words],
                                    capture_output=True, text=True, env=WITHOUT_FIRST)
            self.assertNotEqual(result.returncode, 0, words)
            self.assertIn("Give the editor and the folder", result.stderr, words)
            self.assertIn("--working-folder", result.stderr)
            self.assertIn("--own-machine", result.stderr)
        # With the word itself the arguments are taken, and the run stops at the next thing it needs.
        result = subprocess.run([sys.executable, str(Path(compare.__file__)), str(editor), str(self.dir), "--working-folder"],
                                capture_output=True, text=True, env=WITHOUT_FIRST)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("FIRST_MACHINE", result.stderr)

    def test_the_project_folder_keeps_line_endings_as_committed_where_a_checkout_would_rewrite_them(self):
        def git(repo, *args):
            return subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@example.invalid", *args],
                                  capture_output=True, text=True, check=True, env=WITHOUT_FIRST).stdout
        rule = (compare.PROJECT / ".gitattributes").read_bytes()
        self.assertNotIn(b"\r", rule)
        # Without the rule this checkout rewrites the file, as a Windows one does; with it the committed bytes come back.
        for name, files, expected in (("without", {}, b"one\r\ntwo\r\n"), ("with", {".gitattributes": rule}, b"one\ntwo\n")):
            repo = self.dir / name
            repo.mkdir()
            self.assertTrue(repo.resolve().is_relative_to(self.dir.resolve()))
            git(repo, "init", "-q")
            git(repo, "config", "core.autocrlf", "true")
            (repo / "src").mkdir()
            (repo / "src" / "station.gd").write_bytes(b"one\ntwo\n")
            (repo / "icon.png").write_bytes(b"\x89PNG\r\n\x1a\n\x00\x00")
            for other, data in files.items():
                (repo / other).write_bytes(data)
            git(repo, "add", "-A")
            git(repo, "commit", "-q", "-m", "one")
            (repo / "src" / "station.gd").unlink()
            (repo / "icon.png").unlink()
            git(repo, "checkout", "--", "src/station.gd", "icon.png")
            self.assertEqual((repo / "src" / "station.gd").read_bytes(), expected, name)
            self.assertEqual((repo / "icon.png").read_bytes(), b"\x89PNG\r\n\x1a\n\x00\x00", name)
            counted = compare.other_endings(git(repo, "ls-files", "--eol"))
            self.assertEqual(counted["with other line endings in this checkout"], 0 if files else 1, name)

    def test_a_folder_git_calls_clean_is_named_and_the_advice_brings_the_committed_files_back(self):
        def git(*args):
            return subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@example.invalid", *args],
                                  capture_output=True, text=True, check=True, env=WITHOUT_FIRST).stdout
        repo = self.dir / "clean"
        source = repo / "editions" / "godot" / "src"
        source.mkdir(parents=True)
        self.assertTrue(repo.resolve().is_relative_to(self.dir.resolve()))
        git("init", "-q")
        (repo / "editions" / "godot" / ".gitattributes").write_bytes((compare.PROJECT / ".gitattributes").read_bytes())
        for name in ("station.gd", "kept.gd"):
            (source / name).write_bytes(b"one\ntwo\n")
        git("add", "-A")
        git("commit", "-q", "-m", "one")
        # A program saves one script with Windows line endings, and it is staged.
        (source / "station.gd").write_bytes(b"one\r\ntwo\r\n")
        git("add", "-A")
        self.assertEqual(git("status", "--porcelain"), "")
        git("checkout", "--", "editions/godot")
        self.assertEqual((source / "station.gd").read_bytes(), b"one\r\ntwo\r\n")
        named = compare.rewritten(git("ls-files", "--eol", "editions/godot"))
        self.assertEqual(named, ["editions/godot/src/station.gd"])

        # The comparison says so before it exports anything, and only when that folder is to be exported.
        first = {"FIRST_MACHINE": json.dumps({"system": "Another system"})}
        for words, told in (([], False), (["--working-folder"], True)):
            shown = io.StringIO()
            with mock.patch.object(compare, "REPO", repo), mock.patch.dict(os.environ, first), \
                    mock.patch.object(sys, "argv", ["compare", sys.executable, str(self.dir), *words]), \
                    contextlib.redirect_stdout(shown), self.assertRaises(AssertionError):
                compare.main()
            self.assertIn('"with other line endings in this checkout": 1', shown.getvalue())
            self.assertEqual(compare.advice(named) in shown.getvalue(), told, words)

        (source / "station.gd").unlink()
        self.assertTrue(compare.advice(named).endswith("and run: git checkout -- editions/godot"))
        git("checkout", "--", "editions/godot")
        self.assertEqual((source / "station.gd").read_bytes(), b"one\ntwo\n")
        self.assertEqual(compare.rewritten(git("ls-files", "--eol", "editions/godot")), [])

    def test_the_advice_lists_twenty_files_and_counts_the_rest(self):
        names = [f"editions/godot/src/part {number:02}.gd" for number in range(1, 23)]
        listing = "".join(f"i/lf    w/crlf  attr/text=auto eol=lf \t{name}\n" for name in names)
        self.assertEqual(compare.rewritten(listing), names)
        for count, last in ((0, None), (1, None), (20, None), (21, "  and 1 more"), (22, "  and 2 more")):
            said = compare.advice(names[:count]).splitlines()
            if not count:
                self.assertEqual(said, [])
                continue
            self.assertEqual(said[0], f"Files here with other line endings than the commit: {count}")
            self.assertEqual(said[1:1 + min(count, 20)], ["  " + name for name in names[:min(count, 20)]])
            self.assertEqual([line for line in said if line.startswith("  and ")], [last] if last else [])
            self.assertIn("keep a copy of anything you changed in them, delete them,", said[-2])

    def test_files_checked_out_with_other_line_endings_are_counted(self):
        listing = ("i/lf    w/lf    attr/                 \teditions/godot/project.godot\n"
                   "i/lf    w/crlf  attr/                 \teditions/godot/src/station.gd\n"
                   "i/crlf  w/crlf  attr/                 \teditions/godot/notes.txt\n"
                   "i/-text w/-text attr/                 \teditions/godot/icon.png\n"
                   "i/none  w/none  attr/                 \teditions/godot/empty\n"
                   "i/lf    w/mixed attr/                 \teditions/godot/src/odd.gd\n"
                   "not a listing line\n")
        self.assertEqual(compare.other_endings(listing), {"files": 6, "with other line endings in this checkout": 2})
        self.assertEqual(compare.rewritten(listing), ["editions/godot/src/station.gd", "editions/godot/src/odd.gd"])
        self.assertEqual(compare.other_endings(""), {"files": 0, "with other line endings in this checkout": 0})

    def test_a_download_must_be_the_pinned_one(self):
        import hashlib
        (self.dir / "editor.zip").write_bytes(b"the editor")
        (self.dir / "templates.tpz").write_bytes(b"the templates")
        right = [str(self.dir / "editor.zip"), hashlib.sha512(b"the editor").hexdigest(),
                 str(self.dir / "templates.tpz"), hashlib.sha512(b"the templates").hexdigest()]
        script = [sys.executable, str(Path(compare.__file__)), "--pinned"]
        passed = subprocess.run(script + right, capture_output=True, text=True, env=WITHOUT_FIRST)
        self.assertEqual(passed.returncode, 0, passed.stderr)
        self.assertEqual(passed.stdout.splitlines(), ["editor.zip: the pinned download", "templates.tpz: the pinned download"])
        other = right[:3] + [hashlib.sha512(b"other templates").hexdigest()]
        failed = subprocess.run(script + other, capture_output=True, text=True, env=WITHOUT_FIRST)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("templates.tpz is not the pinned download.", failed.stderr)
        # A download with no checksum beside it is not taken as checked.
        odd = subprocess.run(script + right[:3], capture_output=True, text=True, env=WITHOUT_FIRST)
        self.assertNotEqual(odd.returncode, 0)

    def test_changed_file_is_named(self):
        write(self.dir / "a.zip", [("app.bin", b"one" * 400, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)])
        write(self.dir / "b.zip", [("app.bin", b"two" * 400, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)])
        self.assertEqual(compare.difference(self.dir / "a.zip", self.dir / "b.zip"), "the files inside differ: app.bin")

    def test_other_order_is_said(self):
        write(self.dir / "a.zip", [("one", b"1", ZIP_STORED), ("two", b"2", ZIP_STORED)])
        write(self.dir / "b.zip", [("two", b"2", ZIP_STORED), ("one", b"1", ZIP_STORED)])
        self.assertEqual(compare.difference(self.dir / "a.zip", self.dir / "b.zip"), "the same members in another order")

    def test_same_files_compressed_differently_is_said(self):
        text = b"".join(bytes([value % 7, value % 11, value % 13]) for value in range(9000))
        write(self.dir / "a.zip", [("app.bin", text, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)], level=9)
        write(self.dir / "b.zip", [("app.bin", text, ZIP_DEFLATED), ("notes.txt", b"same", ZIP_STORED)], level=1)
        self.assertEqual(compare.difference(self.dir / "a.zip", self.dir / "b.zip"),
                         "the files inside are the same; 1 of 2 members were compressed to another length")

    def test_signed_list_order_and_text_lines_are_shown(self):
        def resources(names):
            body = "".join(f"<key>{name}</key><dict><key>hash2</key><data>AAAA</data></dict>" for name in names)
            return ("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<plist version=\"1.0\">\n<dict>\n<key>files2</key>\n<dict>\n"
                    + body.replace("</dict><key>", "</dict>\n<key>") + "\n</dict>\n</dict>\n</plist>\n").encode("utf-8")
        seal = "Some.app/Contents/_CodeSignature/CodeResources"
        write(self.dir / "a.zip", [("Some.app/Contents/MacOS/Some", b"\xfe\xed" * 9, ZIP_STORED), (seal, resources(["Resources/a.icns", "Resources/b.pck"]), ZIP_STORED)])
        write(self.dir / "b.zip", [("Some.app/Contents/MacOS/Some", b"\xfe\xee" * 9, ZIP_STORED), (seal, resources(["Resources/b.pck", "Resources/a.icns"]), ZIP_STORED)])
        self.assertEqual(compare.signed_list(self.dir / "a.zip"), ["Resources/a.icns", "Resources/b.pck"])
        self.assertEqual(compare.signed_list(self.dir / "b.zip"), ["Resources/b.pck", "Resources/a.icns"])
        lines = compare.text_differences(self.dir / "a.zip", self.dir / "b.zip")
        self.assertTrue(lines and all(line.startswith(f"SECOND_MACHINE_DIFF {seal}: ") for line in lines))
        self.assertTrue(any("Resources/a.icns" in line for line in lines))
        self.assertEqual(compare.text_differences(self.dir / "a.zip", self.dir / "a.zip"), [])

    def test_needs_the_first_machine(self):
        result = subprocess.run([sys.executable, str(Path(compare.__file__)), sys.executable, str(self.dir)], capture_output=True, text=True,
                                env=WITHOUT_FIRST)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("FIRST_MACHINE does not hold", result.stderr)

    def own_machine(self, *words, first=None):
        """Run the comparison as on a person's own computer, with everything after the first listing left out."""
        shown = io.StringIO()
        asked = []

        def ran(args, **_):
            asked.append(args)
            stop = args[:1] == [str(Path(sys.executable).resolve())]
            return subprocess.CompletedProcess(args, 1 if stop else 0, "0123abcd\n" if "rev-parse" in args else "", "")
        environment = {**WITHOUT_FIRST, **({"FIRST_MACHINE": first} if first is not None else {})}
        with mock.patch.dict(os.environ, environment, clear=True), mock.patch.object(compare.subprocess, "run", ran), \
                mock.patch.object(compare, "committed", lambda *_: None), \
                mock.patch.object(sys, "argv", ["compare", sys.executable, str(self.dir), *words]), \
                contextlib.redirect_stdout(shown), self.assertRaises(AssertionError) as stopped:
            compare.main()
        return shown.getvalue(), str(stopped.exception), asked

    def test_a_person_needs_no_word_about_the_first_machine(self):
        for name in compare.ARCHIVES:
            (self.dir / name).write_bytes(b"")
        same = json.dumps(compare.describe())
        for words in (["--own-machine"], ["--own-machine", "--working-folder"], ["--working-folder", "--own-machine"]):
            for first in (None, "", "not JSON", same):
                shown, stopped, asked = self.own_machine(*words, first=first)
                # It gets as far as starting the editor, with the commit named first.
                self.assertIn("--import", stopped)
                self.assertIn("SECOND_MACHINE_COMMIT:0123abcd is checked out here", shown)
                self.assertIn("the machine that made the downloaded archives", shown)
                self.assertIn("Leave every other export of this project until this has ended", shown)
                self.assertEqual(asked[0], ["git", "-C", str(compare.REPO), "rev-parse", "HEAD"])

    def test_a_person_is_told_which_archive_is_missing(self):
        for name in compare.ARCHIVES[1:]:
            (self.dir / name).write_bytes(b"")
        shown, stopped, asked = self.own_machine("--own-machine")
        self.assertIn(f"does not hold ['{compare.ARCHIVES[0]}']", stopped)
        self.assertEqual((shown, asked), ("", []))

    def test_the_hosted_runs_do_not_take_the_word_for_it(self):
        workflow = (compare.REPO / ".github" / "workflows" / "godot.yml").read_text(encoding="utf-8")
        self.assertIn("second_machine_compare.py", workflow)
        self.assertNotIn("--own-machine", workflow)

    def test_a_mac_preset_names_the_texture_formats_it_needs(self):
        """An editor's own default is the format of its processor, so an ARM editor refused the macOS preset, which has an Intel half."""
        editions = Path(compare.__file__).resolve().parents[2]
        with_mac = [presets.parent for presets in sorted(editions.glob("*/export_presets.cfg"))
                    if 'platform="macOS"' in presets.read_text(encoding="utf-8")]
        self.assertEqual([project.name for project in with_mac], ["godot", "godot-3d"])
        for project in with_mac:
            settings = (project / "project.godot").read_text(encoding="utf-8").split("[rendering]\n")[1].split("\n[")[0].splitlines()
            self.assertIn("textures/vram_compression/import_s3tc_bptc=true", settings, project.name)

    def test_same_system_is_refused(self):
        result = subprocess.run([sys.executable, str(Path(compare.__file__)), sys.executable, str(self.dir)], capture_output=True, text=True,
                                env={**WITHOUT_FIRST, "FIRST_MACHINE": json.dumps(compare.describe())})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("shows nothing about a second machine", result.stderr)


if __name__ == "__main__":
    unittest.main()
