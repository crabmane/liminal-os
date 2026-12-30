import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Mall } = require('../../src/core/shift.js');
const { sealReceipt, readReceiptFile, ReceiptInbox, listSealedReceipts } = require('../../src/core/sealed-receipt.js');
const T = 1_767_000_000_000, DB = 'mall.db', P = { $: 'p.id' }, Q = { $: 'q.id' }, S = { $: 's' }, nobody = '00000000-0000-4000-8000-0000000000ff';
const setup = [['claim', ['single'], 'p'], ['claim', ['two'], 'q'], ['run', [P], 'r'], ['seal', [{ $: 'r.id' }, true], 's']];
// The code is kept in halves: no line of a case may look like a key.
const look = (project = P, more = {}) => ['preview', [project, S, { approved: true, ...more }], 'v'], take = (project = P, more = {}) => ['import', [project, { $: 'v' }, { approved: true, ...more }]];
export default {
  open(dir, now) { const mall = new Mall(dir, { now }); return { dir, mall, inbox: new ReceiptInbox(now), close: () => mall.close() }; },
  call({ dir, mall, inbox }, op, a) {
    if (op === 'claim') return mall.claim(a[0]);
    if (op === 'run') { const { id, project, status } = mall.run(a[0], true); return { id, project, status }; }
    if (op === 'seal') { const { file, code } = sealReceipt(mall, { receiptId: a[0], approved: a[1] }); return { file: file.toString('hex'), code: [code.slice(0, 22), code.slice(22)] }; }
    if (op === 'preview') { const { approved, file, code, flip, cut, first = '', last = '' } = a[2], b = Buffer.from(file ?? a[1].file, 'hex'); if (flip !== undefined) b[flip] ^= 1; return inbox.preview(mall, a[0], { file: cut === undefined ? b : b.subarray(0, cut), code: code ?? first + a[1].code.join('').slice(first.length, 43 - last.length) + last, approved }); }
    if (op === 'import') { const { approved, token, fingerprint } = a[2]; return inbox.import(mall, a[0], { token: token ?? a[1].token, fingerprint: fingerprint ?? a[1].fingerprint, approved }); }
    if (op === 'discard') return inbox.discard(mall, a[0], a[1]);
    if (op === 'clear') return inbox.clear();
    if (op === 'list') return listSealedReceipts(mall, a[0]);
    if (op === 'put') return fs.writeFileSync(path.join(dir, a[0]), Buffer.alloc(a[1], 7));
    if (op === 'read') return readReceiptFile(path.join(dir, a[0])).length;
    if (op === 'link') return fs.symlinkSync(path.join(dir, a[0]), path.join(dir, a[1]));
    if (op === 'twin') return fs.linkSync(path.join(dir, a[0]), path.join(dir, a[1]));
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'sealed, looked at and brought in', now: T, steps: [...setup, ['list', [Q]], look(Q), take(Q), ['list', [Q]], ['list', [P]], look(Q), take(Q), look(P), take(P), ['list', [Q]], ['@db', [DB]], ['@reopen'], ['list', [Q]]] },
    { name: 'exports that are refused', now: T, steps: [...setup, ['seal', [{ $: 'r.id' }, false]], ['seal', [{ $: 'r.id' }, 'yes']], ...[0, -1, 1.5, '1', null, 99].map((n) => ['seal', [n, true]])] },
    { name: 'files and codes that do not open', now: T, steps: [...setup, look(P, { approved: false }), look(nobody), ...[0, 18, 30, 46, 60].map((flip) => look(P, { flip })), ...[0, 46, 47].map((cut) => look(P, { cut })), look(P, { file: '4c' }), look(P, { file: '4c'.repeat(2049) }), look(P, { first: 'B' }), look(P, { last: 'F' }), look(P, { last: '=' }), look(P, { first: '+' }), look(P, { code: 'A'.repeat(20) }), look(P, { code: '' }), look(P, { code: 'A'.repeat(20) + ' ' }), look()] },
    { name: 'previews that wait', now: T, steps: [...setup, look(), take(P, { approved: false }), take(P, { fingerprint: 'x' }), take(P, { token: 'x' }), take(Q), take(nobody), ['discard', [Q, { $: 'v.token' }]], ['discard', [P, { $: 'v.token' }]], take(), look(), ['@clock', [T + 5 * 60000 - 1]], ['discard', [P, 'x']], ['@clock', [T + 5 * 60000]], take(), ...Array.from({ length: 9 }, () => look()), ['clear'], look(), take()] },
    { name: 'summaries that were changed', now: T, steps: [...setup, look(), take(), ['@sql', [DB, 'UPDATE sealed_receipts SET fingerprint=\'0\'']], ['list', [P]], look(), take(), ['@sql', [DB, 'UPDATE sealed_receipts SET summary=\'{}\'']], ['list', [P]], ['@sql', [DB, 'UPDATE sealed_receipts SET summary=\'{\'']], ['list', [P]], ['list', [nobody]]] },
    { name: 'the world is full of them', now: T, steps: [...setup, look(), take(), ['@sql', [DB, "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<499) INSERT INTO sealed_receipts SELECT 'x'||i,project,fingerprint,summary FROM n,sealed_receipts"]], ['seal', [{ $: 'r.id' }, true], 's'], look(), take()] },
    { name: 'files that were chosen', now: T, steps: [['put', ['a', 1]], ['put', ['b', 2048]], ['put', ['c', 2049]], ['put', ['d', 0]], ['@write', ['e/x', '']], ['link', ['a', 'l']], ...['a', 'b', 'c', 'd', 'e', 'l', 'gone'].map((n) => ['read', [n]]), ['twin', ['a', 't']], ['read', ['a']]] },
    { name: 'evidence that counts', now: T, steps: [...setup, ...['[]', '[{"exists":true},{"exists":false}]', '[{"exists":1}]', '{}', 'null'].flatMap((v) => [['@sql', [DB, `UPDATE receipts SET payload=json_set(payload,'$.before',json('${v}'))`]], ['seal', [{ $: 'r.id' }, true]]]), ['@sql', [DB, "UPDATE receipts SET payload=json_set(payload,'$.before',json('[]'),'$.status','odd')"]], ['seal', [{ $: 'r.id' }, true]]] },
  ],
};
