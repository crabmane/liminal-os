"""Linux launcher tests. No real display, device sensors or Electron required."""

from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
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
        self.script = self.folder / 'liminal_pi.py'
        self.script.touch()
        for context in (patch.dict(os.environ, HOME=temp.name, WAYLAND_DISPLAY='wayland-0',
                                   XDG_DATA_HOME='', XDG_CONFIG_HOME='', DISPLAY='',
                                   ELECTRON_RUN_AS_NODE='1', TEST_SECRET='never-report'),
                        patch.object(pi, '__file__', str(self.script)),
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

    def command(self, *args, code=0):
        output = StringIO()
        with redirect_stdout(output), redirect_stderr(output):
            try:
                result = pi.main(list(args))
            except SystemExit as exit_:
                result = exit_.code
        self.assertEqual(result, code, output.getvalue())
        return output.getvalue()

    def test_process_tree_counters_and_missing_data(self):
        proc = self.folder / 'proc'

        def stat(pid, parent, start, ticks, pages):
            folder = proc / str(pid)
            folder.mkdir(parents=True, exist_ok=True)
            data = [b'S', str(parent).encode()] + [b'0'] * 20
            data[11:13] = [str(ticks - 1).encode(), b'1']
            data[19], data[21] = str(start).encode(), str(pages).encode()
            (folder / 'stat').write_bytes(str(pid).encode() + b' (a ) test\\xff) ' + b' '.join(data))

        self.assertEqual(pi.process_snapshot(10, proc), {})
        stat(12, 11, 102, 60, 256)
        stat(10, 1, 100, 50, 512)
        stat(11, 10, 101, 40, 256)
        stat(13, 1, 99, 900, 1024)
        (proc / '14').mkdir()
        (proc / '14/stat').write_text('invalid')
        first = pi.process_snapshot(10, proc)
        self.assertEqual(first, {10: (100, 50, 512), 11: (101, 40, 256), 12: (102, 60, 256)})
        stat(10, 1, 100, 150, 512)
        stat(11, 10, 101, 190, 256)
        stat(12, 11, 202, 999, 256)  # reused PID
        second = pi.process_snapshot(10, proc)
        with patch.object(os, 'sysconf', side_effect={'SC_PAGE_SIZE': 16384, 'SC_CLK_TCK': 100}.get):
            self.assertEqual(pi.process_metrics(first, {}, 1), {'tree_processes': 3, 'tree_rss_MiB': 16})
            self.assertEqual(pi.process_metrics(second, first, 2)['tree_cpu_pct'], 125)
            self.assertEqual(pi.process_metrics(second, second, 2)['tree_cpu_pct'], 0)
            self.assertNotIn('tree_cpu_pct', pi.process_metrics(second, first, 0))
        self.assertEqual(pi.process_metrics({}, first, 1), {})
        self.assertEqual(pi.process_snapshot(99, proc), {})

    def test_report_measures_running_processes_and_stops_sampling(self):
        self.launcher.write_text('#!/bin/sh\nsleep 0.5\nexit 6\n')
        with patch.object(pi, 'SAMPLES', 2), patch.object(pi, 'INTERVAL', 0.05):
            self.command('--report', code=6)
        log, = self.folder.glob('*.jsonl')
        header, first, second, last = map(json.loads, log.read_text().splitlines())
        self.assertNotIn('tree_cpu_pct', first)
        self.assertGreaterEqual(second['tree_processes'], 1)
        self.assertGreater(second['tree_rss_MiB'], 0)
        self.assertGreaterEqual(second['tree_cpu_pct'], 0)
        self.assertEqual(last['exit_code'], 6)
        self.assertNotIn('sleep', log.read_text())
        self.assertIn('exit 6', self.command('--summarize', str(log)))

    def report_file(self, name, samples, exit_code=0, **options):
        path = self.folder / name
        header = dict(seconds=0, page_bytes=4096, low_power=True, software_requested=False)
        header.update(options)
        rows = [header, *samples, dict(seconds=12, exit_code=exit_code)]
        path.write_text(''.join(json.dumps(row) + '\n' for row in rows))
        return str(path)

    def test_offline_summary_legacy_report_and_no_sensor_data(self):
        path = self.report_file('old', [dict(seconds=0), dict(seconds=5, MemAvailable_MiB=3072)])
        with patch.object(pi, 'run') as run, patch.object(pi, 'sample') as sample, \
                patch.object(pi, 'check') as check, patch.dict(os.environ, WAYLAND_DISPLAY=''):
            summary = self.command('--summarize', path)
            self.assertIn('3072.00 (1)', summary)
            self.assertIn('2 samples through 5s, exit 0 at 12s', summary)
            self.assertEqual(summary.count('n/a'), 3)
            run.assert_not_called()
            sample.assert_not_called()
            check.assert_not_called()

    def test_comparison_deltas_require_matching_samples(self):
        samples = [dict(seconds=0, tree_rss_MiB=1, zone0_C=50),
                   dict(seconds=5, tree_rss_MiB=60, tree_cpu_pct=120),
                   dict(seconds=10, tree_rss_MiB=45, tree_cpu_pct=10)]
        a = self.report_file('a', samples, automatic=True)
        other = [dict(seconds=0, tree_rss_MiB=1),
                 dict(seconds=5, tree_rss_MiB=70, tree_cpu_pct=100, zone0_C=55),
                 dict(seconds=10, tree_rss_MiB=50, tree_cpu_pct=0)]
        b = self.report_file('b', other, low_power=False)
        out = self.command('--summarize', a, b)
        self.assertIn('low power (auto)', out)
        self.assertIn('standard', out)
        self.assertIn('B - A', out)
        self.assertIn('+10.00', out)
        self.assertIn('65.00 (2)', out)
        self.assertIn('-15.00', out)
        self.assertNotIn('+5.00', out)  # temperature was recorded at different times
        for rows, options in [(other[:1], {}), (other, {'exit_code': 1}),
                              (other, {'page_bytes': 16384}), (other, {'software_requested': True}),
                              ([other[0], dict(seconds=7), other[2]], {})]:
            b = self.report_file('b', rows, **options)
            out = self.command('--summarize', a, b)
            self.assertIn('No differences shown', out)
            self.assertNotIn('B - A', out)

    def test_rejects_invalid_reports_and_launch_flags(self):
        for args in [('--auto',), ('--standard',), ('--software',), ('--report',),
                     ('--status',), ('b', 'c')]:
            self.command('--summarize', 'a', *args, code=2)
        path = self.folder / 'invalid'
        for data in (b'not json', b'{}\n{}\n{}', b'\xff\n{}\n{}', b' ' * 65537):
            path.write_bytes(data)
            self.command('--summarize', str(path), code=1)
        for rows in ([dict(seconds=1, tree_rss_MiB=True)], [dict(seconds=2), dict(seconds=1)],
                     [dict(seconds=1, tree_cpu_pct=float('nan'))], [dict(seconds=0)] * 61,
                     [dict(seconds=0, zone0_C=float('inf'))], [dict(seconds=0, note='never-report')]):
            out = self.command('--summarize', self.report_file('invalid', rows), code=1)
            self.assertNotIn('never-report', out)
        path.unlink()
        self.command('--summarize', str(path), code=1)
        os.mkfifo(path)
        self.command('--summarize', str(path), code=1)
        path.unlink()
        path.symlink_to(self.report_file('good', [dict(seconds=0)]))
        self.command('--summarize', str(path), code=1)

    def test_auto_profiles_and_decision_report(self):
        good = {'MemAvailable_MiB': 2048, 'zone0_C': 64.9}
        with patch.object(pi, 'read', return_value='cpu-thermal'):
            self.assertEqual(pi.auto_profile(good)[0], 'standard')
            for readings in ({}, {'zone0_C': 30}, {'MemAvailable_MiB': 4096},
                             dict(good, MemAvailable_MiB=2047), dict(good, zone0_C=65),
                             dict(good, zone0_C=0)):
                self.assertEqual(pi.auto_profile(readings)[0], 'low')
            with patch.object(pi, 'sample', return_value=good), patch.object(pi, 'run') as run:
                self.assertIn('standard', self.command('--check', '--auto'))
                run.assert_not_called()
            for reading, expected in [(good, '0'), ({}, '1')]:
                with patch.object(pi, 'sample', return_value=reading) as sample, \
                        patch.object(os, 'execve', side_effect=SystemExit(0)) as execute:
                    self.command('--auto')
                    sample.assert_called_once_with()
                    self.assertEqual(execute.call_args.args[2]['LIMINAL_LOW_POWER'], expected)
            hot = dict(good, zone0_C=70)
            with patch.object(pi, 'sample', return_value=hot):
                self.command('--auto', '--report', '--software', code=7)
            log, = self.folder.glob('*.jsonl')
            header, first, *_ = map(json.loads, log.read_text().splitlines())
            self.assertTrue(header['automatic'] and header['low_power'])
            self.assertEqual(first['zone0_C'], 70)
        with patch.object(pi, 'read', return_value='unrelated'):
            self.assertEqual(pi.auto_profile(good)[0], 'low')

    def test_opt_in_shortcuts_and_offline_removal(self):
        paths = pi.entry_paths()
        menu, login = paths['menu'], paths['autostart']
        self.assertEqual(login.parent, self.folder / '.config/autostart')
        self.assertEqual(menu.parent, self.folder / '.local/share/applications')
        with patch.object(pi, 'run') as run:
            self.assertIn('autostart: off', self.command('--status'))
            self.assertFalse(login.parent.exists())
            self.command('--menu', 'on')
            self.assertFalse(login.exists())
            self.assertEqual(pi.entry_state(menu, self.folder), ('low', False))
            self.command('--autostart', 'on', '--auto', '--software')
            before = login.stat()
            self.command('--autostart', 'on', '--auto', '--software')
            self.assertEqual(before.st_ino, login.stat().st_ino)
            self.assertEqual(before.st_mode & 0o077, 0)
            self.assertIn('autostart: on (auto, software)', self.command('--status'))
            self.assertNotIn('never-report', login.read_text())
            self.command('--autostart', 'on', '--standard', code=1)
            self.assertEqual(pi.entry_state(login, self.folder), ('auto', True))
            self.binary.unlink()
            with patch.dict(os.environ, WAYLAND_DISPLAY=''):
                self.command('--autostart', 'off')
                self.command('--autostart', 'off')
                self.assertFalse(login.exists())
                self.assertTrue(menu.exists())
                self.command('--menu', 'off')
                self.assertFalse(menu.exists())
                self.command('--autostart', 'on', code=2)
            run.assert_not_called()

    def test_flags_and_user_boundaries(self):
        with patch.dict(os.environ, XDG_CONFIG_HOME='relative', XDG_DATA_HOME=str(self.folder / 'Apps')):
            self.assertEqual(pi.entry_paths()['autostart'].parent, self.folder / '.config/autostart')
            self.assertEqual(pi.entry_paths()['menu'].parent, self.folder / 'Apps/applications')
        with patch.object(os, 'geteuid', return_value=0):
            self.command('--menu', 'on', code=2)
        for invalid in (['--autostart', 'on', '--report'], ['--menu', 'on', '--autostart', 'on'],
                        ['--standard', '--auto'], ['--autostart', 'off', '--software'],
                        ['--check', '--menu', 'on'], ['--aut', 'on']):
            self.command(*invalid, code=2)
        for path in pi.entry_paths().values():
            self.assertFalse(path.exists())
        with self.assertRaises(ValueError):
            pi.desktop_entry(self.folder / 'a\nExec=other', 'low', False)

    def test_manual_edits_another_copy_and_links_are_preserved(self):
        path = pi.entry_paths()['autostart']
        self.command('--autostart', 'on')
        original = path.read_bytes()
        for changed in (original + b'Hidden=true\n', pi.desktop_entry(self.folder / 'other', 'low', False)):
            path.write_bytes(changed)
            self.command('--autostart', 'off', code=1)
            self.command('--autostart', 'on', code=1)
            self.assertEqual(path.read_bytes(), changed)
        path.unlink()
        target = self.folder / 'unrelated'
        target.write_bytes(original)
        path.symlink_to(target)
        self.command('--autostart', 'on', code=1)
        self.command('--autostart', 'off', code=1)
        self.assertTrue(path.is_symlink())
        self.assertEqual(target.read_bytes(), original)
        path.unlink()
        path.parent.rmdir()
        path.parent.symlink_to(self.folder, target_is_directory=True)
        self.command('--autostart', 'on', code=1)
        self.assertFalse((self.folder / path.name).exists())

    @unittest.skipUnless(shutil.which('desktop-file-validate') and shutil.which('gio'),
                         'optional Linux desktop validation tools')
    def test_desktop_launcher_resolves_only_the_chosen_arguments(self):
        folder = self.folder / 'West & "East" 90% %u $HOME \\ Wing'
        folder.mkdir()
        # Use an argument recorder in place of the app. No display or actual user files.
        script = folder / 'liminal_pi.py'
        script.write_text("""import json, pathlib, sys
temp = pathlib.Path(__file__).with_suffix('.tmp')
temp.write_text(json.dumps(sys.argv))
temp.rename(temp.with_suffix('.out'))
""")
        (folder / 'liminal-os').touch(mode=0o700)
        with patch.object(pi, '__file__', str(script)), patch.object(pi, 'check', return_value=[]):
            self.command('--menu', 'on', '--auto', '--software')
        path = pi.entry_paths()['menu']
        subprocess.run(['desktop-file-validate', path], check=True, timeout=10)
        subprocess.run(['gio', 'launch', path], check=True, capture_output=True, timeout=10)
        # GIO can return before the launched program has finished.
        output = script.with_suffix('.out')
        for _ in range(100):
            if output.exists():
                break
            time.sleep(0.05)
        self.assertEqual(json.loads(output.read_text()), [str(script), '--auto', '--software'])


if __name__ == '__main__':
    unittest.main()
