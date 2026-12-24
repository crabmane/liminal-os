"""mac_shown.py and mac_shown.c, checked without a Mac: the library is built against a made-up Objective-C runtime."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mac_shown

HEADER = """
#include <stddef.h>
typedef struct thing *id; typedef struct thing *Class; typedef const char *SEL;
typedef void (*IMP)(void); typedef struct method { const char *owner, *name; IMP does; } *Method;
Class objc_getClass(const char *); SEL sel_registerName(const char *);
Method class_getInstanceMethod(Class, SEL); IMP method_getImplementation(Method); IMP method_setImplementation(Method, IMP);
"""
# Two classes with one call each. Every third drawable is refused, as macOS does when it has none to give.
RUNTIME = """
#include <objc/runtime.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static int done[2];
static void flush(id self, SEL name) { done[0] += self == (id)7 && !strcmp(name, "flushBuffer"); }
static id drawable(id self, SEL name) { return ++done[1] % 3 && self == (id)8 && !strcmp(name, "nextDrawable") ? (id)9 : NULL; }
static struct method all[] = {{"NSOpenGLContext", "flushBuffer", (IMP)flush}, {"CAMetalLayer", "nextDrawable", (IMP)drawable}};
Class objc_getClass(const char *name) {
    for (int i = 0; i < 2; i++) if (!strcmp(all[i].owner, name) && !(getenv("WITHOUT") && !strcmp(getenv("WITHOUT"), name))) return (Class)&all[i];
    return NULL;
}
SEL sel_registerName(const char *name) { return name; }
Method class_getInstanceMethod(Class owner, SEL name) { Method m = (Method)owner; return strcmp(m->name, name) ? NULL : m; }
IMP method_getImplementation(Method m) { return m->does; }
IMP method_setImplementation(Method m, IMP to) { IMP was = m->does; m->does = to; return was; }
int main(void) {
    int got = 0;
    for (int i = 0; i < 5; i++) ((void (*)(id, SEL))all[0].does)((id)7, "flushBuffer");
    for (int i = 0; i < 6; i++) got += ((id(*)(id, SEL))all[1].does)((id)8, "nextDrawable") == (id)9;
    printf("%d %d %d\\n", done[0], done[1], got);
}
"""


class Library(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.folder = Path(folder.name)
        (cls.folder / "objc").mkdir()
        (cls.folder / "objc" / "runtime.h").write_text(HEADER, encoding="utf-8")
        (cls.folder / "runtime.c").write_text(RUNTIME, encoding="utf-8")
        cls.program = cls.folder / "program"
        subprocess.run(["cc", "-Wall", "-Wextra", "-Werror", "-I", str(cls.folder), "-o", str(cls.program), str(mac_shown.HERE / "mac_shown.c"), str(cls.folder / "runtime.c")], check=True)

    def ran(self, **env):
        """What the program did itself, and what was counted."""
        path, more = mac_shown.Shown(self.folder).file("numbers")
        env = {**os.environ, "LIMINAL_SHOWN": more["LIMINAL_SHOWN"], **env}
        done = subprocess.run([str(self.program)], env=env, capture_output=True, text=True, check=True)
        return done.stdout.split(), mac_shown.counts(path)

    def test_each_picture_is_counted_once_and_still_handed_over(self):
        # Two of the six drawables were refused: those are no pictures.
        self.assertEqual(self.ran(), (["5", "6", "4"], {"gl": 5, "metal": 4}))

    def test_a_mac_without_one_of_the_two_is_counted_by_the_other(self):
        self.assertEqual(self.ran(WITHOUT="NSOpenGLContext"), (["5", "6", "4"], {"gl": 0, "metal": 4}))
        self.assertEqual(self.ran(WITHOUT="CAMetalLayer"), (["5", "6", "4"], {"gl": 5, "metal": 0}))

    def test_without_its_file_it_changes_nothing(self):
        self.assertEqual(self.ran(LIMINAL_SHOWN=str(self.folder / "missing")), (["5", "6", "4"], {"gl": 0, "metal": 0}))
        self.assertFalse((self.folder / "missing").exists())


class Shown(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.shown = mac_shown.Shown(Path(folder.name))

    def known(self, said="30 7", counted=(30, 7), code=0):
        def run(command, env, **_):
            self.assertEqual((command, env["KEPT"], env["DYLD_INSERT_LIBRARIES"]), ([str(self.shown.program)], "yes", str(self.shown.library)))
            Path(env["LIMINAL_SHOWN"]).write_bytes(mac_shown.NUMBERS.pack(*counted))
            return subprocess.CompletedProcess(command, code, said, "stopped")
        with mock.patch.object(mac_shown.subprocess, "run", run):
            return self.shown.problem({"KEPT": "yes"})

    def test_the_known_pictures_must_be_counted_exactly(self):
        self.assertEqual(self.known(), ("", {"handed over": {"gl": 30, "metal": 7}, "counted": {"gl": 30, "metal": 7}}))
        self.assertEqual(self.known("30 0", (30, 0))[0], "")
        for said, counted, code, words in (("30 7", (29, 7), 0, "29"), ("30 7", (30, 0), 0, "were counted"), ("0 0", (0, 0), 0, "in neither way"),
                                           ("", (0, 0), 0, "stopped"), ("30 7", (30, 7), -9, "stopped: -9")):
            self.assertIn(words, self.known(said, counted, code)[0], (said, counted, code))

    def test_both_programs_are_built_from_the_files_beside_it_and_a_refusal_is_told(self):
        built = []

        def run(command, **_):
            built.append(command)
            return subprocess.CompletedProcess(command, 0, "", "")
        with mock.patch.object(mac_shown.subprocess, "run", run):
            self.shown.build()
        self.assertEqual([[word for word in command if word.endswith((".c", ".m", "dylib", "known"))] for command in built], [
            [str(self.shown.library), str(mac_shown.HERE / "mac_shown.c")],
            [str(self.shown.program), str(mac_shown.HERE / "mac_shown_known.m")]])
        for command in built:
            self.assertTrue(all(Path(word).is_file() for word in command if word.endswith((".c", ".m"))))
        with mock.patch.object(mac_shown.subprocess, "run", return_value=subprocess.CompletedProcess([], 1, "", "no such framework")):
            with self.assertRaisesRegex(AssertionError, "no such framework"):
                self.shown.build()

    def test_a_new_file_starts_at_nothing(self):
        path, _more = self.shown.file("app")
        path.write_bytes(mac_shown.NUMBERS.pack(2 ** 40, 3))
        self.assertEqual(mac_shown.counts(path), {"gl": 2 ** 40, "metal": 3})
        self.assertEqual(mac_shown.counts(self.shown.file("app")[0]), {"gl": 0, "metal": 0})

    def test_only_the_way_the_app_hands_its_pictures_over_is_kept(self):
        def readings(*pairs):
            return {state: [{"all": 1.0, "gl": gl, "metal": metal}] for state, (gl, metal) in zip(("mall", "counting"), pairs)}
        kept = {"mall": [{"all": 1.0, "shown": 60.0}], "counting": [{"all": 1.0, "shown": 1.0}]}
        # Apple's own OpenGL may take drawables too; a picture is not counted twice for that.
        self.assertEqual(mac_shown.one_way(readings((60.0, 58.0), (1.0, 5.0))), (kept, "gl"))
        self.assertEqual(mac_shown.one_way(readings((0.0, 60.0), (0.0, 1.0))), (kept, "metal"))
        self.assertEqual(mac_shown.one_way(readings((60.0, 9.0), (0.0, 9.0)))[0]["counting"], [{"all": 1.0, "shown": 0.0}])


if __name__ == "__main__":
    unittest.main()
