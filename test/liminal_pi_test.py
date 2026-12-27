"""Linux launcher tests. No real display, device sensors or Electron required."""

import os
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import liminal_pi as pi


class PiLaunch(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='pi test ')
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.launcher = self.folder / 'liminal-os'
        self.launcher.write_text("""#!/bin/sh
test "$#" = 0 || exit 3
test "$LIMINAL_LOW_POWER" = 1 && test "$LIMINAL_GPU" = off || exit 4
test -z "$ELECTRON_RUN_AS_NODE" || exit 5
exit 7
""")
        self.launcher.chmod(0o755)
        self.binary = self.folder / 'electron'
        self.binary.write_bytes(b'\x7fELF\x02\x01' + bytes(12) + b'\xb7\x00')
        self.binary.chmod(0o755)
        main = self.folder / 'resources/app/src/desktop/main.js'
        main.parent.mkdir(parents=True)
        main.touch()
        for context in (patch.dict(os.environ, HOME=temp.name, WAYLAND_DISPLAY='wayland-0',
                                   DISPLAY='', ELECTRON_RUN_AS_NODE='1', TEST_SECRET='never-report'),
                        patch.object(os, 'geteuid', return_value=1000),
                        patch.object(pi.platform, 'machine', return_value='aarch64')):
            context.start()
            self.addCleanup(context.stop)

    def test_preflight(self):
        self.assertEqual(pi.check(self.folder), [])
        with patch.object(os, 'geteuid', return_value=0):
            self.assertTrue(pi.check(self.folder))
        with patch.dict(os.environ, WAYLAND_DISPLAY=''):
            self.assertTrue(pi.check(self.folder))
        with patch.object(pi.platform, 'machine', return_value='x86_64'):
            self.assertTrue(pi.check(self.folder))
        self.binary.write_bytes(self.binary.read_bytes()[:18] + b'\x3e\x00')
        self.assertTrue(pi.check(self.folder))
        self.launcher.chmod(0o644)
        self.assertEqual(len(pi.check(self.folder)), 2)

    def test_standard_launch_skips_logging(self):
        with patch.dict(os.environ, LIMINAL_LOW_POWER='1'), patch.object(os, 'execve', side_effect=SystemExit) as execute:
            with self.assertRaises(SystemExit):
                pi.run(self.folder, software=False, report=False, standard=True)
            command, args, env = execute.call_args.args
            self.assertEqual((command, args), (str(self.launcher), [str(self.launcher)]))
            self.assertEqual(env['LIMINAL_LOW_POWER'], '0')
        self.assertFalse(list(self.folder.glob('*.jsonl')))

    def test_private_report_and_exit_status(self):
        with patch.object(pi, 'read', side_effect=lambda file: 'MemAvailable: 2048 kB\n' if file.startswith('/proc') else '48100'):
            self.assertEqual(pi.run(self.folder, software=True, report=True), 7)
        log, = self.folder.glob('*.jsonl')
        self.assertEqual(log.stat().st_mode & 0o077, 0)
        self.assertNotIn('never-report', log.read_text())
        rows = [json.loads(line) for line in log.read_text().splitlines()]
        self.assertTrue(rows[0]['low_power'])
        self.assertEqual(rows[1]['MemAvailable_MiB'], 2)
        self.assertEqual(rows[1]['zone0_C'], 48.1)
        self.assertEqual(rows[-1]['exit_code'], 7)
        with patch.object(pi, 'read', return_value=''):
            self.assertEqual(pi.sample(), {})


if __name__ == '__main__':
    unittest.main()
