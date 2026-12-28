"""Launch the ARM64 desktop, manage shortcuts or summarize local reports. Low power is the default."""

import argparse
import json
import os
from pathlib import Path
import platform
import stat
import subprocess
import sys
import tempfile
import time

SAMPLES = 60
INTERVAL = 5
DESKTOP_ID = 'io.github.crabmane.LiminalOS.Pi.desktop'
# Launch heuristics for --auto, independent of firmware throttling limits.
MIN_AVAILABLE_MIB = 2048
MAX_START_C = 65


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


def process_snapshot(root, proc=Path('/proc')):
    """Find the launcher and its current descendants using Linux procfs.

    Keep only numeric counters in memory. The launch script execs Electron
    in place. Its children can include renderers, workers and external tools.
    """
    counters, children = {}, {}
    try:
        for index, entry in enumerate(proc.iterdir()):
            if index >= 4096:
                return {}  # Don't report a truncated process list.
            if not entry.name.isdecimal():
                continue
            try:
                if entry.stat().st_uid != os.getuid():
                    continue
                # The comm field can contain spaces, ')' and non-UTF8 bytes.
                fields = (entry / 'stat').read_bytes().rsplit(b') ', 1)[1].split()
                pid = int(entry.name)
                parent = int(fields[1])
                # stat fields 14/15, 22 and 24, with state (field 3) at index 0.
                ticks = int(fields[11]) + int(fields[12])
                started, pages = int(fields[19]), int(fields[21])
                if fields[0] == b'Z' or min(ticks, started, pages) < 0:
                    continue
            except (OSError, IndexError, ValueError):
                continue  # A process may have exited while we were reading.
            counters[pid] = (started, ticks, pages)
            children.setdefault(parent, []).append(pid)
    except OSError:
        return {}

    found, pending = {}, [root]
    while pending:
        pid = pending.pop()
        if pid in counters and pid not in found:
            found[pid] = counters[pid]
            pending.extend(children.get(pid, ()))
    return found


def process_metrics(current, previous, elapsed):
    """Sum resident pages and compare CPU counters only for surviving processes."""
    if not current:
        return {}
    pages = sum(row[2] for row in current.values())
    result = {'tree_processes': len(current),
              'tree_rss_MiB': round(pages * os.sysconf('SC_PAGE_SIZE') / 1048576, 2)}
    deltas = [ticks - previous[pid][1] for pid, (start, ticks, _) in current.items()
              if pid in previous and previous[pid][0] == start and ticks >= previous[pid][1]]
    if deltas and elapsed > 0:
        result['tree_cpu_pct'] = round(100 * sum(deltas) / os.sysconf('SC_CLK_TCK') / elapsed, 2)
    return result


def auto_profile(readings):
    """Make one decision at launch. Leave preferences and running work alone."""
    available = readings.get('MemAvailable_MiB')
    temp = readings.get('zone0_C')
    if available is None or available < MIN_AVAILABLE_MIB:
        return 'low', 'available memory is unknown or below the startup target'
    if read('/sys/class/thermal/thermal_zone0/type') not in ('cpu-thermal', 'cpu_thermal', 'soc-thermal'):
        return 'low', 'thermal zone 0 is not a recognized processor sensor'
    if temp is None or not 0 < temp < MAX_START_C:
        return 'low', 'processor temperature is unknown or outside the startup range'
    return 'standard', 'both readings meet the startup targets'


def entry_paths():
    def base(key, default):
        path = Path(os.getenv(key) or '')
        return path if path.is_absolute() else Path.home() / default

    return {
        'menu': base('XDG_DATA_HOME', '.local/share') / 'applications' / DESKTOP_ID,
        'autostart': base('XDG_CONFIG_HOME', '.config') / 'autostart' / DESKTOP_ID,
    }


def desktop_entry(folder, profile, software):
    """XDG desktop entry. No shell, inherited arguments or diagnostic flags."""
    if not folder.is_absolute() or not str(folder).isprintable():
        raise ValueError('Choose an absolute package path without control characters.')
    # XDG unescapes the value before parsing quoted Exec arguments. Escape
    # backslashes for both passes, and double literal percent field markers.
    def value(path):
        return str(path).replace('\\', '\\\\')

    script = str(folder / 'liminal_pi.py')
    quoted = ''.join('\\' + c if c in '\\"$`' else c for c in script)
    argument = value(quoted).replace('%', '%%')
    flags = {'low': '', 'standard': ' --standard', 'auto': ' --auto'}[profile]
    if software:
        flags += ' --software'
    return (
        '[Desktop Entry]\nType=Application\nName=LIMINAL OS\n'
        'Comment=Open the 2D station and local agent workspace\n'
        'Categories=Utility;\nTerminal=false\n'
        f'Icon={value(folder / "resources/app/src/desktop/icon.png")}\n'
        f'TryExec={value(folder / "liminal-os")}\n'
        f'Exec=/usr/bin/python3 -I "{argument}"{flags}\n'
    ).encode('utf-8')


def entry_state(path, folder):
    """Only recognize exact entries for this copy. Never follow entry links."""
    if path.parent.is_symlink():
        raise ValueError(f'Refusing a linked shortcut directory at {path.parent}')
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as stream:
            if os.path.samestat(info, os.fstat(fd)):
                data = stream.read(65536)
                for profile in ('low', 'standard', 'auto'):
                    for software in (False, True):
                        if data == desktop_entry(folder, profile, software):
                            return profile, software
    raise ValueError(f'Unrecognized or edited shortcut at {path}. Check it manually. Nothing changed.')


def shortcut(folder, name, action, profile, software):
    path = entry_paths()[name]
    existing = entry_state(path, folder)
    if action == 'off' and existing:
        path.unlink()
        existing = None
    if action == 'on' and existing != (profile, software):
        if existing:
            raise ValueError(f'Turn --{name} off first to change its launch options.')
        data = desktop_entry(folder, profile, software)
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        # Publish a complete, private file without replacing anything at the
        # destination, even if another setup is racing to create it.
        with tempfile.NamedTemporaryFile(dir=path.parent) as tmp:
            tmp.write(data)
            tmp.flush()
            os.link(tmp.name, path)
        existing = profile, software
    label = 'off' if not existing else 'on (' + existing[0] + (', software' if existing[1] else '') + ')'
    print(f'{name}: {label}  {path}')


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


def run(folder, software, report, standard=False, auto_readings=None):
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
               automatic=auto_readings is not None, software_requested=env.get('LIMINAL_GPU') == 'off')
        with subprocess.Popen(command, cwd=folder, env=env) as app:
            # Bound SD card writes even if the station is left on for days.
            previous, last = {}, start
            for index in range(SAMPLES):
                # Include the readings behind an automatic decision as the first sample.
                readings = auto_readings if index == 0 and auto_readings is not None else sample()
                current = process_snapshot(app.pid)
                now = time.monotonic()
                record(**readings, **process_metrics(current, previous, now - last))
                previous, last = current, now
                try:
                    app.wait(timeout=INTERVAL)
                    break
                except subprocess.TimeoutExpired:
                    pass
            code = app.wait()
            record(exit_code=code)
            return code


# Only read the small, local JSONL reports produced by this launcher.
REPORT_LIMIT = 64 * 1024
MEASUREMENTS = (
    ('tree_rss_MiB', 'Peak tree RSS (MiB)', max),
    ('tree_cpu_pct', 'Mean tree CPU (%)', lambda values: sum(values) / len(values)),
    ('MemAvailable_MiB', 'Min available RAM (MiB)', min),
    ('zone0_C', 'Peak zone 0 (C)', max),
)


def read_report(path):
    """Accept complete old and new reports, including samples with no sensors."""
    invalid = ValueError('Expected a complete LIMINAL Pi report with ordered, finite readings.')
    if not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError('Choose a regular report file without links.')
    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as stream:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise invalid
        data = stream.read(REPORT_LIMIT + 1)
    if len(data) > REPORT_LIMIT:
        raise ValueError('Report exceeds 64 KiB.')
    lines = data.splitlines()
    if not 3 <= len(lines) <= SAMPLES + 2:
        raise invalid
    try:
        rows = [json.loads(line) for line in lines]
    except (ValueError, RecursionError):
        raise invalid from None
    last = 0
    for row in rows:
        if not isinstance(row, dict):
            raise invalid
        seconds = row.get('seconds')
        if type(seconds) not in (int, float) or not last <= seconds <= 1e12:
            raise invalid
        last = seconds
    header, *samples, footer = rows
    if header.keys() - {'seconds', 'low_power', 'software_requested', 'automatic', 'page_bytes'}:
        raise invalid
    if footer.keys() != {'seconds', 'exit_code'}:
        raise invalid
    for key in ('low_power', 'software_requested'):
        if type(header.get(key)) is not bool:
            raise invalid
    if type(header.get('automatic', False)) is not bool:
        raise invalid
    if type(header.get('page_bytes')) is not int or not 0 < header['page_bytes'] <= 1048576:
        raise invalid
    if type(footer.get('exit_code')) is not int or not -255 <= footer['exit_code'] <= 255:
        raise invalid
    allowed = {'seconds', 'MemTotal_MiB', 'tree_processes'} | {key for key, _, _ in MEASUREMENTS}
    for row in samples:
        if row.keys() - allowed or any(type(v) not in (int, float) or not 0 <= v <= 1e12
                                       for v in row.values()):
            raise invalid
    return header, samples, footer


def summarize(paths):
    reports = [read_report(Path(path)) for path in paths]
    labels = 'AB'[:len(reports)]
    for label, (header, rows, footer) in zip(labels, reports):
        mode = 'low power' if header['low_power'] else 'standard'
        if header.get('automatic'):
            mode += ' (auto)'
        gpu = 'software requested' if header['software_requested'] else 'no software request'
        print(f"{label}  {mode}, {gpu}, {header['page_bytes']} byte pages")
        print(f"   {len(rows)} samples through {rows[-1]['seconds']:g}s, "
              f"exit {footer['exit_code']} at {footer['seconds']:g}s")

    compare = len(reports) == 2
    if compare:
        (a, left, end_a), (b, right, end_b) = reports
        if end_a['exit_code'] or end_b['exit_code']:
            print('No differences shown. At least one launcher exited unsuccessfully.')
            compare = False
        elif a['page_bytes'] != b['page_bytes'] or a['software_requested'] != b['software_requested']:
            print('No differences shown. Page sizes or software rendering requests differ.')
            compare = False
        elif len(left) < 2 or len(left) != len(right) or any(
                abs(x['seconds'] - y['seconds']) > 1 for x, y in zip(left, right)):
            print('No differences shown. Use equal sample counts and timing (at least two samples).')
            compare = False

    print(f"{'Measurement':<25}" + ''.join(f'{label:>14}' for label in labels)
          + ('         B - A' if compare else ''))
    for key, title, aggregate in MEASUREMENTS:
        result = []
        cells = []
        for _, rows, _ in reports:
            values = [r[key] for r in rows if key in r]
            value = aggregate(values) if values else None
            result.append(value)
            cells.append(f'{value:.2f} ({len(values)})' if values else 'n/a')
        if compare:
            paired = [key in x for x in left] == [key in y for y in right]
            cells.append(f'{result[1] - result[0]:+.2f}' if paired and None not in result else 'n/a')
        print(f'{title:<25}' + ''.join(f'{cell:>14}' for cell in cells))
    print('Counts in parentheses. RSS can count shared pages twice. CPU 100% = one core.')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--check', action='store_true', help='check prerequisites and exit')
    action.add_argument('--menu', choices=['on', 'off'], help='add or remove the app menu shortcut')
    action.add_argument('--autostart', choices=['on', 'off'], help='open the app at desktop sign-in or turn this off')
    action.add_argument('--status', action='store_true', help='show both shortcuts without starting the app')
    action.add_argument('--summarize', nargs='+', metavar='REPORT',
                        help='summarize one local report or compare two, without launching')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--standard', action='store_true', help='use saved display choices')
    mode.add_argument('--auto', action='store_true', help='choose low power or saved settings once at launch')
    parser.add_argument('--software', action='store_true', help='request software rendering for this run')
    parser.add_argument('--report', action='store_true', help='record up to five minutes of system readings and the exit code')
    args = parser.parse_args(argv)
    if args.summarize:
        if len(args.summarize) > 2 or args.standard or args.auto or args.software or args.report:
            parser.error('Use --summarize with one or two reports and no launch options.')
        try:
            summarize(args.summarize)
        except OSError:
            print('Could not read the selected report.', file=sys.stderr)
            return 1
        except ValueError as error:
            print(error, file=sys.stderr)
            return 1
        return 0
    setup = args.menu or args.autostart
    if args.report and (setup or args.status or args.check):
        parser.error('--report is only for an interactive launch')
    if (args.status or setup == 'off') and (args.software or args.auto or args.standard):
        parser.error('Only specify a display mode when launching or enabling a shortcut')
    folder = Path(__file__).resolve().parent
    if args.status or setup:
        if platform.system() != 'Linux' or os.geteuid() == 0:
            parser.error('Manage shortcuts as your normal Linux desktop user.')
        # Removal and inspection must also work over SSH and with a broken app.
        if setup == 'on':
            errors = check(folder)
            if not os.access('/usr/bin/python3', os.X_OK):
                errors.append('Shortcuts need /usr/bin/python3.')
            if errors:
                print(*errors, sep='\n', file=sys.stderr)
                return 2
        profile = 'auto' if args.auto else 'standard' if args.standard else 'low'
        failed = False
        for name in ('menu', 'autostart'):
            if args.status or getattr(args, name):
                try:
                    shortcut(folder, name, setup, profile, args.software)
                except (OSError, ValueError) as error:
                    print(error, file=sys.stderr)
                    failed = True
        return int(failed)

    readings = sample()
    print(read('/proc/device-tree/model') or platform.machine(), readings)
    if hasattr(os, 'sysconf') and os.sysconf('SC_PAGE_SIZE') != 4096:
        print('Non-4K pages detected. For blank windows see PORTABLE-READ-ME.md.')
    errors = check(folder)
    if errors:
        print(*errors, sep='\n', file=sys.stderr)
        return 2
    if args.auto:
        profile, reason = auto_profile(readings)
        print(f'Automatic display choice: {profile} ({reason}).')
        args.standard = profile == 'standard'
    print('ARM64 desktop preflight passed.', flush=True)
    if args.check:
        return 0
    try:
        return run(folder, args.software, args.report, args.standard, readings if args.auto else None)
    except OSError as error:
        print('Could not launch or write the report:', error, file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
