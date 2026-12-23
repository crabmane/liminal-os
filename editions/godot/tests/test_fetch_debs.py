"""The package download of the hosted checks, against a stand-in for apt-get that stalls, fails or answers."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parent / "fetch_debs.sh"
WORKFLOW = SCRIPT.parents[3] / ".github" / "workflows" / "godot.yml"

# Each run counts itself and leaves a file behind. DOES names what each run does, in order.
APT = '''#!/usr/bin/env bash
echo "$*" >> "$CALLS"
read -ra does <<< "$DOES"
case "${does[$(($(wc -l < "$CALLS") - 1))]}" in
  stall) echo half > stalled.deb; exec sleep 30 ;;
  fail) echo half > failed.deb; exit 100 ;;
  answer) for name in "${@:2}"; do echo whole > "$name.deb"; done ;;
esac
'''
DPKG = '''#!/usr/bin/env bash
mkdir -p "$3"
cp "$2" "$3/"
'''


class FetchDebs(unittest.TestCase):
    def fetch(self, does):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / "bin").mkdir()
            for name, text in (("apt-get", APT), ("dpkg-deb", DPKG)):
                (tmp / "bin" / name).write_text(text)
                (tmp / "bin" / name).chmod(0o755)
            (tmp / "calls").touch()
            result = subprocess.run([str(SCRIPT), str(tmp / "a folder"), "one", "two"], capture_output=True, text=True, timeout=25,
                                    env={**os.environ, "PATH": f"{tmp / 'bin'}:{os.environ['PATH']}", "CALLS": str(tmp / "calls"),
                                         "DOES": does, "FETCH_SECONDS": "1"})
            calls = (tmp / "calls").read_text().splitlines()
            unpacked = sorted(path.name for path in (tmp / "a folder" / "root").glob("*"))
            return result, calls, unpacked

    def test_one_answer_is_enough(self):
        result, calls, unpacked = self.fetch("answer")
        self.assertEqual((result.returncode, result.stderr), (0, ""))
        self.assertEqual(calls, ["download one two"])
        self.assertEqual(unpacked, ["one.deb", "two.deb"])

    def test_a_stalled_and_a_failed_download_start_again_from_nothing(self):
        result, calls, unpacked = self.fetch("stall fail answer")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(calls, ["download one two"] * 3)
        self.assertEqual(unpacked, ["one.deb", "two.deb"])
        self.assertEqual(result.stderr.splitlines(), [f"Attempt {count} of 3 did not finish downloading: one two" for count in (1, 2)])

    def test_three_that_do_not_finish_stop_the_job(self):
        result, calls, unpacked = self.fetch("fail stall fail answer")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(len(calls), 3)
        self.assertEqual(unpacked, [])
        self.assertIn("Attempt 3 of 3", result.stderr)

    def test_the_hosted_checks_download_packages_only_this_way(self):
        workflow = WORKFLOW.read_text(encoding="utf-8")
        self.assertNotIn("apt-get download", workflow)
        self.assertEqual(workflow.count('editions/godot/tests/fetch_debs.sh "$deps" '), 4)


if __name__ == "__main__":
    unittest.main()
