import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Mall } = require('../../src/core/shift.js');
const { StaffDesk } = require('../../src/core/staff.js');
const DB = 'staff.db', T = 1_767_000_000_000;
const P = { $: 'p.id' }, Q = { $: 'q.id' }, SAM = { $: 'sam' }, JO = { $: 'jo' };
const nobody = '00000000-0000-4000-8000-0000000000ff';
// A project with two receipts and two profiles, and another project with one of each.
const desk = [['claim', ['single'], 'p'], ['claim', ['two'], 'q'], ['run', [P], 'r'], ['run', [P], 's'], ['run', [Q], 'o'],
  ['create', [P, { label: 'Sam', role: 'Builder' }], 'sam'], ['create', [P, { label: 'Jo', role: 'Reviewer' }], 'jo'], ['create', [Q, { label: 'Sam', role: 'Researcher' }], 'far']];
const job = (more) => ({ staff: SAM, title: 'Verify docs', scope: 'Review patch only', receipt: { $: 'r.id' }, ...more });
const move = (session, expected, next, more) => ['transition', [P, { session: { $: session }, expected, next, note: 'checked receipt; no writes', ...more }]];
const line = (o) => JSON.stringify(o) + '\n';
const init = { type: 'system', subtype: 'init', session_id: 'private-provider-id', cwd: '/credential-dir' };
const claude = { approved: true, provider: 'claude', file: 'a.jsonl' }, codex = { approved: true, file: 'a.jsonl' };
const read = (text, chosen) => [['@write', ['a.jsonl', text]], ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, chosen]]];
export default {
  open(dir, now) {
    const mall = new Mall(dir, { now });
    const staff = new StaffDesk(dir, { now, project: (id) => mall.summary().projects.find((p) => p.id === id), receipt: (n) => mall.receipt(n), receipts: (id) => mall.summary().receipts.filter((r) => r.project === id) });
    return { dir, mall, staff, close() { staff.close(); mall.close(); } };
  },
  call({ dir, mall, staff }, op, a) {
    if (op === 'claim') return mall.claim(a[0]);
    if (op === 'run') { const { id, project, status } = mall.run(a[0], true); return { id, project, status }; }
    if (op === 'attachTrace') { const { file, ...chosen } = a[2]; return staff.attachTrace(a[0], a[1], file === undefined ? chosen : { ...chosen, pickedPath: path.join(dir, file) }); } // `file` is a name in the profile
    if (['create', 'assign', 'transition', 'summary'].includes(op)) return staff[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a fresh desk', now: T, steps: [['summary', [null]], ['summary', ['bogus']], ['summary', [nobody]], ['claim', ['single'], 'p'], ['summary', [P]], ['@db', [DB]]] },
    { name: 'profiles', now: T, steps: [...desk, ...[{ label: 'sam', role: 'Builder' }, { label: ' Jo ', role: 'Builder' }, { label: 'Jo', role: 'shell agent' }, { label: 'Test', role: 'Reviewer', cmd: 'anything' }, { label: '', role: 'Builder' }, { label: '  ', role: 'Builder' }, { label: 'x'.repeat(45), role: 'Builder' }, { label: 'a\nb', role: 'Builder' }, { label: 'a\u007f', role: 'Builder' }, { label: '\n', role: 'nobody' },
      { label: 5, role: 'Builder' }, { role: 'Builder' }, { label: 'Kim' }, { label: 'Kim', role: ['Builder'] }, null, [], 'x', { label: '🌃'.repeat(23), role: 'Builder' }, { label: '🌃'.repeat(22), role: 'Builder' }, { label: '  ' + 'y'.repeat(44) + ' ', role: 'Coordinator' }, { label: 'JOSÉ', role: 'Builder' }, { label: 'josé', role: 'Builder' }].map((v) => ['create', [P, v]]),
      ['create', [nobody, { label: 'A', role: 'Builder' }]], ['create', [null, { label: 'A', role: 'Builder' }]], ['create', ['x', { label: 'A', role: 'Builder' }]], ['summary', [P]], ['summary', [Q]], ['@db', [DB]]] },
    { name: 'twenty-four profiles and no more', now: T, steps: [['claim', ['single'], 'p'], ...Array.from({ length: 25 }, (_, i) => ['create', [P, { label: 'n' + i, role: 'Builder' }]])] },
    { name: 'work that is assigned or refused', now: T, steps: [...desk, ...[{}, { staff: { $: 'far' } }, { staff: nobody }, { staff: 'sam' }, { staff: null }, { receipt: { $: 'o.id' } }, { receipt: 99_999 }, { receipt: 0 }, { receipt: 1.5 }, { receipt: '1' }, { receipt: null }, { title: '' }, { title: 'x'.repeat(73) }, { scope: 'a\tb' }, { scope: 'x'.repeat(241) }, { more: 1 }, { title: ' ' + 'x'.repeat(72), scope: 'y'.repeat(240) }].map((m) => ['assign', [P, job(m)]]),
      ['assign', [P, null]], ['assign', [Q, job()]], ['assign', [nobody, job()]], ['summary', [P]]] },
    { name: 'thirty-two open sessions', now: T, steps: [...desk, ...Array.from({ length: 32 }, (_, i) => ['assign', [P, job()], 'n' + i]), ['assign', [P, job()]], move('n0', 1, 'active'), move('n0', 33, 'review'), move('n0', 34, 'done'), ['assign', [P, job()]], ['assign', [P, job()]]] },
    { name: 'a session from start to end', now: T, steps: [...desk, ['assign', [P, job()], 'one'], ['@clock', [T + 1000]], ['assign', [P, job({ staff: JO, title: 'Review dependencies', receipt: { $: 's.id' } })], 'two'], move('one', 1, 'done'), move('one', 1, 'review'), move('one', 1, 'queued'), move('one', 1, 'casino'), move('one', 1, null), move('one', 1, 'active', { receipt: { $: 'o.id' } }), move('one', 1, 'active', { receipt: 'x' }),
      move('one', 1, 'active', { staff: JO }), move('one', 1, 'handoff', { staff: { $: 'far' } }), move('one', 1, 'handoff'), move('one', 1, 'handoff', { staff: SAM }), move('one', 1, 'active', { note: ' ' }), move('one', 1, 'active', { note: 'x'.repeat(241) }), move('one', 1, 'active', { cmd: 'x' }), move('one', 0, 'active'), move('one', '1', 'active'), move('one', 2, 'active'), move('nobody', 1, 'active'),
      ['transition', [P, { session: nobody, expected: 1, next: 'active', note: 'n' }]], ['transition', [Q, { session: { $: 'one' }, expected: 1, next: 'active', note: 'n' }]], ['transition', [nobody, {}]], ['transition', [P, []]],
      move('one', 1, 'active', { staff: null }), ['@clock', [T + 2000]], move('one', 1, 'blocked'), move('one', 3, 'blocked'), move('one', 4, 'queued'), move('one', 5, 'blocked'), move('one', 6, 'active'), move('one', 7, 'review', { receipt: { $: 's.id' } }), move('one', 8, 'active', { receipt: null }), move('one', 9, 'review'), move('one', 10, 'handoff', { staff: JO, note: 'Apply reviewer checklist only', receipt: { $: 's.id' } }),
      move('two', 2, 'active'), move('two', 12, 'review'), move('two', 13, 'done'), move('two', 14, 'handoff', { staff: SAM }), move('two', 14, 'active'), ['@reopen'], ['summary', [P]], ['summary', [Q]], ['@db', [DB]]] },
    { name: 'counts from a transcript', now: T, steps: [...desk, ['assign', [P, job()], 'one'], ['assign', [P, job()], 'two'], ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, { ...claude, approved: 'yes' }]], ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, { file: 'a.jsonl' }]], ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, claude]],
      ['@write', ['a.jsonl', line(init)]], ['attachTrace', [Q, { session: { $: 'one' }, expected: 1 }, claude]], ['attachTrace', [P, { session: { $: 'one' }, expected: 2 }, claude]], ['attachTrace', [P, { session: 'x', expected: 1 }, claude]], ['attachTrace', [P, { session: { $: 'one' }, expected: 1, more: 1 }, claude]], ['attachTrace', [nobody, { session: { $: 'one' }, expected: 1 }, claude]],
      ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, codex]], ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, { ...claude, provider: 'gemini' }]], ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, { ...claude, provider: null }]],
      ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, claude], 'first'], move('one', 1, 'active'), ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, claude]], ...Array.from({ length: 12 }, () => ['attachTrace', [P, { session: { $: 'one' }, expected: 3 }, claude]]), ['@reopen'], ['summary', [P]]] },
    { name: 'what a transcript may hold', now: T, steps: [...desk, ['assign', [P, job()], 'one'],
      ...read(line(init) + '\r\n  \n' + line({ type: 'assistant', timestamp: '2026-01-31T10:20:30.5Z', text: 'secret' }) + line({ type: 'result', subtype: 'success', is_error: false, session_id: 's', timestamp: '2026-01-31T10:20:29Z' }) + line({ type: 'result', subtype: 'success', is_error: true, session_id: 's' }) + line({ type: 'result', subtype: 'other', is_error: false, session_id: 's', timestamp: '2026-02-30T10:20:29Z' })
        + line({ type: 'result', subtype: 'success', is_error: 'no', session_id: 's', timestamp: 5 }) + line({ type: 'future', timestamp: '2026-01-31T10:20:30Z' }) + '{"type":"user","half":"\\ud83c","big":1e999,"timestamp":"2026-01-31T10:20:30.1234Z"}', claude),
      ...read('\ufeff' + line({ type: 'thread.started', timestamp: '2024-02-29T23:59:59.999Z' }) + line({ type: 'item.completed' }) + line({ type: 'item.completed', timestamp: '2024-02-29T24:00:00Z' }) + line({ type: 'error', timestamp: '2024-02-29T23:59:60Z' }) + line({ type: 'toString' }), { ...codex, provider: 'codex' }),
      ...[['', codex], ['\n', codex], ['\n\n', codex], [line({ type: 'assistant' }), claude], [line({ type: 'system', subtype: 'init' }), claude], [line({ type: 'result', session_id: 's' }), claude], [line({ type: 'nothing' }), codex], ['{"type":"error"}\n{"type":', codex], ['7', codex], ['null', codex], ['[]', codex], ['{}', codex], ['{"type":5}', codex], ['{"type":"error"}\n\n{"kind":1}', codex],
        ['\n'.repeat(5000), codex], ['\n'.repeat(5001), codex], ['\n'.repeat(4999) + '{"type":"error"}', codex], ['\n'.repeat(5000) + '{"type":"error"}', codex]].flatMap((x) => read(...x)),
      ['@write', ['b.txt', 'x']], ['@write', ['c.JSONL', '{"type":"error"}']], ...['b.txt', 'gone.jsonl', 'c.JSONL', '.jsonl', 'a.jsonl.bak', '../nowhere/a.jsonl'].map((file) => ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, { ...codex, file }]]),
      ...['a.jsonl', '//host/a.jsonl', '', 5, null, '/a\u0000.jsonl'].map((pickedPath) => ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, { approved: true, pickedPath }]]), ['@write', ['dir.jsonl/x', '']], ['attachTrace', [P, { session: { $: 'one' }, expected: 1 }, { ...codex, file: 'dir.jsonl' }]]] },
    { name: 'long histories and many sessions', now: T, steps: [['claim', ['single'], 'p'], ['run', [P], 'r'], ['create', [P, { label: 'Sam', role: 'Builder' }], 'sam'], ['assign', [P, job()], 'one'],
      ['@sql', [DB, "WITH RECURSIVE n(i) AS (SELECT 2 UNION ALL SELECT i+1 FROM n WHERE i<62) INSERT INTO staff_history SELECT i,'00000000-0000-4000-8000-000000000003',i,'status',staff,'blocked',1,'note',NULL FROM n,staff_history WHERE staff_history.id=1"]], ['transition', [P, { session: { $: 'one' }, expected: 62, next: 'active', note: 'n' }]], ['summary', [P]]] },
    { name: 'a desk from before transcripts', now: T, steps: [...desk, ['assign', [P, job()], 'one'], ['@sql', [DB, 'DROP TABLE staff_trace_summaries']], ['@reopen'], ['summary', [P]], ['@db', [DB]]] },
  ],
};
