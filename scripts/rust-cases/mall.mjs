import { createRequire } from 'node:module';
const { Mall } = createRequire(import.meta.url)('../../src/core/shift.js');
const T = 1_767_000_000_000, DAY = 86_400_000, MIN = 60_000;
const id = { $: 'p.id' };
const README = '{0}/README.md';
void README;
// Midnight-ish two days before the clocks change in Chicago (8 March 2026, 2:00 becomes 3:00).
const SPRING = Date.parse('2026-03-06T08:30:00Z');
export default {
  open: (dir, now) => new Mall(dir, { now }),
  call(m, op, a) {
    if (op === 'schedule') return m.schedule(a[0], a[1]);
    if (['claim', 'run', 'project', 'receipt', 'pause', 'summary', 'events', 'jobs', 'cancelJob', 'cancelSeries', 'tick', 'snapshot', 'isPaused'].includes(op)) return m[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a fresh profile', steps: [['summary'], ['isPaused'], ['@db', ['mall.db']], ['@files'], ['tick']] },
    ...['single', 'two', 'varied'].map((mode) => ({ name: 'the ' + mode + ' sample, checked twice', steps: [
      ['claim', [mode], 'p'], ['@files'], ['snapshot', [id]], ['run', [id, true], 'r'], ['run', [id, true]], ['receipt', [{ $: 'r.id' }]], ['summary'], ['@reopen'], ['summary'], ['@db', ['mall.db']]] })),
    { name: 'a waiting choice', steps: [['claim', ['two'], 'p'], ['run', [id, true], 'r'], ['run', [id, true, 1, '../README.md']], ['run', [id, true, 1, null]], ['run', [id, true, null, 'docs/quick-start.md']],
      ['run', [id, true, 1, 'docs/quick-start.md'], 'c'], ['run', [id, true, 1, 'docs/quick-start.md']], ['run', [id, true, 1, 'docs/getting-started.md']], ['run', [id, true, 2, 'docs/quick-start.md']], ['run', [id, true, 9, 'x']], ['summary']] },
    { name: 'a sample that changed or broke', steps: [['claim', ['two'], 'p'], ['run', [id, true]],
      ['@move', ['00000000-0000-4000-8000-000000000001/docs/getting-started.md', '00000000-0000-4000-8000-000000000001/docs/orientation.md']],
      ['run', [id, true, 1, 'docs/quick-start.md']], ['run', [id, true]],
      ['@write', ['00000000-0000-4000-8000-000000000001/README.md', 'Two\n[a](docs/x.md) [b](docs/y.md)\n']], ['run', [id, true]],
      ['@write', ['00000000-0000-4000-8000-000000000001/README.md', '🌃 [a](docs/x.md) é ![i](docs/z.md)\nlast\n']], ['run', [id, true]],
      ['@write', ['00000000-0000-4000-8000-000000000001/README.md', 'no newline']], ['run', [id, true]],
      ['@write', ['00000000-0000-4000-8000-000000000001/README.md', 'cr\r\n']], ['run', [id, true]],
      ['@write', ['00000000-0000-4000-8000-000000000001/README.md', 'x'.repeat(16385)]], ['run', [id, true]],
      ['@write', ['00000000-0000-4000-8000-000000000001/README.md', '\ufeff# BOM\n[a](docs/x.md)\n']], ['run', [id, true]]] },
    { name: 'what is refused', steps: [['claim', ['mansion']], ['project', ['../../etc']], ['project', ['00000000-0000-4000-8000-0000000000ff']], ['run', ['nope', true]], ['run', ['nope', false]],
      ['receipt', [0]], ['receipt', [7]], ['cancelJob', [0]], ['cancelSeries', [-1]], ['cancelJob', [4]], ['cancelSeries', [4]]] },
    { name: 'twelve samples and no more', steps: [...Array.from({ length: 13 }, () => ['claim', ['single']]), ['summary']] },
    { name: 'the stop switch', steps: [['claim', ['single'], 'p'], ['pause', [true]], ['pause', [true]], ['run', [id, true]], ['schedule', [id, { approved: true, due: T + DAY }]], ['@reopen'], ['isPaused'], ['pause', [false]], ['run', [id, true]], ['events']] },
    { name: 'one Night Shift', now: T, steps: [['claim', ['single'], 'p'], ['schedule', [id, { approved: false, due: T + DAY }]], ['schedule', [id, { approved: true, due: T + 4999 }]], ['schedule', [id, { approved: true, due: T + 7 * DAY + 1 }]],
      ['schedule', [id, { approved: true, due: T + 1000.5 }]], ['schedule', [id, { approved: true }]],
      ['schedule', [id, { approved: true, due: T + MIN }]], ['schedule', [id, { approved: true, due: T + MIN }]], ['jobs'], ['tick'], ['@clock', [T + MIN]], ['tick'], ['tick'], ['jobs'], ['schedule', [id, { approved: true, due: T + 2 * MIN }]],
      ['@clock', [T + 30 * MIN]], ['tick'], ['jobs'], ['events'], ['@db', ['mall.db']]] },
    { name: 'Night Shift on a sample that changed, or while stopped', now: T, steps: [['claim', ['single'], 'p'], ['claim', ['varied'], 'q'], ['schedule', [id, { approved: true, due: T + MIN }]], ['schedule', [{ $: 'q.id' }, { approved: true, due: T + MIN }]],
      ['@write', ['00000000-0000-4000-8000-000000000001/README.md', 'changed\n']], ['pause', [true]], ['@clock', [T + MIN]], ['tick'], ['pause', [false]], ['tick'], ['tick'], ['tick'], ['summary']] },
    { name: 'a series over a clock change', now: SPRING, steps: [['claim', ['single'], 'p'], ['schedule', [id, { approved: true, due: SPRING + 10 * MIN, nights: 8 }]], ['schedule', [id, { approved: true, due: SPRING + 10 * MIN, nights: 0 }]],
      ['schedule', [id, { approved: true, due: SPRING + 3 * DAY, nights: 6 }]], ['schedule', [id, { approved: true, due: SPRING, nights: 4 }]], ['schedule', [id, { approved: true, due: SPRING + 10 * MIN, nights: 4 }], 's'],
      ['schedule', [id, { approved: true, due: SPRING + 10 * MIN, nights: 4 }]], ['schedule', [id, { approved: true, due: SPRING + 10 * MIN, nights: 3 }]], ['schedule', [id, { approved: true, due: SPRING + 10 * MIN }]], ['jobs'],
      ['schedule', [id, { approved: true, due: SPRING + 20 * MIN, nights: 7 }]], ['schedule', [id, { approved: true, due: SPRING + 30 * MIN, nights: 2 }]], ['cancelJob', [2]], ['cancelJob', [2]], ['@clock', [SPRING + 10 * MIN]], ['tick'], ['cancelSeries', [1]], ['cancelSeries', [1]], ['jobs'], ['events']] },
    { name: 'a series into the hour that does not exist', now: Date.parse('2026-03-07T08:00:00Z'), steps: [['claim', ['single'], 'p'], ['schedule', [id, { approved: true, due: Date.parse('2026-03-07T08:30:00Z'), nights: 3 }]], ['jobs']] },
    { name: 'a series into the hour that comes twice', now: Date.parse('2026-10-31T06:00:00Z'), steps: [['claim', ['single'], 'p'], ['schedule', [id, { approved: true, due: Date.parse('2026-10-31T06:30:00Z'), nights: 3 }]], ['jobs']] },
    { name: 'a profile from before nightly series', steps: [['claim', ['single'], 'p'], ['@sql', ['mall.db', 'ALTER TABLE night_jobs DROP COLUMN series']], ['@reopen'], ['jobs'], ['@db', ['mall.db']]] },
  ],
};
