"""Launch the portable ARM64 edition in a low-power 2D session."""

import argparse
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile
import time

SAMPLES = 60
INTERVAL = 5


def read(path):
    try:
        return Path(path).read_text().strip().rstrip('\0')
    except (OSError, UnicodeError):
        return ''


def sample():
    """System-wide measurements. Missing sensors stay absent."""
    result = {}
    for line in read('/proc/meminfo').splitlines():
        fields = line.split()
        if (len(fields) >= 3 and fields[0] in ('MemAvailable:', 'MemTotal:')
                and fields[1].isdigit() and fields[2] == 'kB'):
            result[fields[0][:-1] + '_MiB'] = int(fields[1]) // 1024
    temp = read('/sys/class/thermal/thermal_zone0/temp')
    if temp.isdigit():
        result['zone0_C'] = int(temp) / 1000
    return result


def check(folder):
    errors = []
    if platform.system() != 'Linux' or platform.machine() not in ('aarch64', 'arm64'):
        errors.append('Use 64-bit ARM Linux.')
    if getattr(os, 'geteuid', lambda: None)() == 0:
        errors.append('Run as your desktop user without sudo.')
    if not (os.getenv('DISPLAY') or os.getenv('WAYLAND_DISPLAY')):
        errors.append('Open a terminal in the desktop session.')
    for name in ('liminal-os', 'electron'):
        path = folder / name
        if not path.is_file() or not os.access(path, os.X_OK):
            errors.append('Missing or non-executable ' + name + '. Extract the portable tar.gz with tar.')
    if not (folder / 'resources/app/src/desktop/main.js').is_file():
        errors.append('Missing LIMINAL OS app. Run this script inside the unpacked ARM64 build.')
    try:
        with (folder / 'electron').open('rb') as stream:
            header = stream.read(20)
        if header[:6] != b'\x7fELF\x02\x01' or header[18:20] != b'\xb7\x00':
            errors.append('Expected an ARM64 Electron binary.')
    except OSError:
        errors.append('Cannot read Electron binary.')
    return errors


def run(folder, software, report, standard=False):
    env = os.environ.copy()
    env.pop('ELECTRON_RUN_AS_NODE', None)
    env['LIMINAL_LOW_POWER'] = '0' if standard else '1'
    if software:
        env['LIMINAL_GPU'] = 'off'
    command = [str(folder / 'liminal-os')]
    # The bundled launcher resolves its own path. Normal use needs no monitor.
    if not report:
        os.execve(command[0], command, env)

    start = time.monotonic()
    with tempfile.NamedTemporaryFile(mode='w', prefix='liminal-pi-', suffix='.jsonl',
                                     dir=Path.home(), delete=False) as log:
        print('Local report:', log.name, flush=True)

        def record(**values):
            print(json.dumps(dict(seconds=round(time.monotonic() - start, 2), **values)),
                  file=log, flush=True)

        record(page_bytes=os.sysconf('SC_PAGE_SIZE'), low_power=not standard,
               software_requested=env.get('LIMINAL_GPU') == 'off')
        with subprocess.Popen(command, cwd=folder, env=env) as app:
            # Bound SD card writes even if the station is left on for days.
            for _ in range(SAMPLES):
                record(**sample())
                try:
                    app.wait(timeout=INTERVAL)
                    break
                except subprocess.TimeoutExpired:
                    pass
            code = app.wait()
            record(exit_code=code)
            return code


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='check prerequisites and exit')
    parser.add_argument('--standard', action='store_true', help='use saved display choices')
    parser.add_argument('--software', action='store_true', help='request software rendering for this run')
    parser.add_argument('--report', action='store_true', help='record up to five minutes of system readings and the exit code')
    args = parser.parse_args()
    folder = Path(__file__).resolve().parent
    print(read('/proc/device-tree/model') or platform.machine(), sample())
    if hasattr(os, 'sysconf') and os.sysconf('SC_PAGE_SIZE') != 4096:
        print('Non-4K pages detected. For blank windows see PORTABLE-READ-ME.md.')
    errors = check(folder)
    if errors:
        print(*errors, sep='\n', file=sys.stderr)
        return 2
    print('ARM64 desktop preflight passed.', flush=True)
    if args.check:
        return 0
    try:
        return run(folder, args.software, args.report, args.standard)
    except OSError as error:
        print('Could not launch or write the report:', error, file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
