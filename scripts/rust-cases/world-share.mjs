import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Multiverse } = require('../../src/core/multiverse.js'), { previewShare, commitShare, listShares } = require('../../src/core/world-share.js');
const w = { $: 'w.id' }, p = { $: 'p.id' }, x = { $: 'x.id' }, V = { $: 'v.id' }, q = { $: 'q.id' }, U = '00000000-0000-4000-8000-0000000000aa', DB = '.multiverse/00000000-0000-4000-8000-000000000002/world-shares.db';
const scope = { sourceWorldId: 'default', receiptId: 1, destinationId: w, projectId: p }, yes = { sourceApproved: true, destinationApproved: true, fingerprint: { $: 's.fingerprint' } };
const start = [['mall', ['default', 'claim', 'single'], 'd'], ['mall', ['default', 'run', { $: 'd.id' }, true]], ['create', ['Wing A'], 'w'], ['mall', [w, 'claim', 'single'], 'p'], ['mall', [w, 'claim', 'single'], 'x'], ['create', ['Wing B'], 'v'], ['mall', [V, 'claim', 'two'], 'q']];
const preview = (o) => ['preview', [{ ...scope, ...o }]], commit = (o) => ['commit', [{ ...scope, ...yes, ...o }]], list = (a = w, b = p) => ['list', [a, b]], first = ['preview', [scope], 's'], sql = (s) => ['@sql', [DB, s]];
export default {
  open: (dir, now) => new Multiverse(dir, { now }),
  call(m, op, a) {
    if (op === 'mall') { const [id, call, ...rest] = a; return m.get(id)[call](...rest); }
    if (op === 'preview') { const s = a[0]; return previewShare(m, s.sourceWorldId, s.receiptId, s.destinationId, s.projectId); }
    if (op === 'commit') return commitShare(m, ...a);
    if (op === 'list') return listShares(m, ...a);
    return m[op](...a);
  },
  cases: [
    { name: 'a summary goes from one world to a project of another', steps: [...start, first, list(), commit({ sourceApproved: 1 }), commit({ destinationApproved: false }), commit({ sourceApproved: undefined }), ['commit'], commit(), commit(), list(), list(w, x), list('default', { $: 'd.id' }), ['mall', [w, 'summary']], ['@db', [DB]], ['@reopen'], list(), commit()] },
    { name: 'scopes that are refused', steps: [...start, first, commit({ projectId: x }), commit({ destinationId: V, projectId: q }), commit({ fingerprint: undefined }), commit({ fingerprint: 'x' }), commit({ fingerprint: 'A'.repeat(64) }), commit({ fingerprint: '0'.repeat(64) }), ...[{ receiptId: 2 }, { receiptId: 0 }, { receiptId: 1.5 }, { receiptId: '1' }, { destinationId: 'default' }, { sourceWorldId: '../x' }, { sourceWorldId: 5 }, { sourceWorldId: U }, { destinationId: U }, { projectId: 'default' }, { projectId: U }, { projectId: q }, { projectId: null }].map(preview), list(U), list(w, U),
      ['archive', [w]], commit(), preview(), list()] },
    { name: 'receipts of other kinds', steps: [...start, ['mall', ['default', 'run', { $: 'd.id' }, false]], preview({ receiptId: 2 }), ['@sql', ['mall.db', "UPDATE receipts SET status='done' WHERE id=2"]], preview({ receiptId: 2 }), ['mall', ['default', 'claim', 'three'], 'c'], ['mall', ['default', 'run', { $: 'c.id' }, true]], preview({ receiptId: 3 })] },
    { name: 'an existing summary is never replaced', steps: [...start, first, commit(), sql("UPDATE summaries SET summary='{}'"), commit(), list(), sql("UPDATE summaries SET fingerprint='x'"), commit()] },
    { name: 'at most five hundred', steps: [...start, first, commit(), sql("WITH RECURSIVE n(i) AS (SELECT 2 UNION ALL SELECT i+1 FROM n WHERE i<500) INSERT INTO summaries SELECT 'f'||i,'p','w',i,'{}' FROM n"), commit(), ['mall', ['default', 'run', { $: 'd.id' }, true]], ['preview', [{ ...scope, receiptId: 2 }], 't'], commit({ receiptId: 2, fingerprint: { $: 't.fingerprint' } })] },
    { name: 'damaged summaries', steps: [...start, first, commit(), ...['version=2', "version='1'", 'checkedAt=-1', 'checkedAt=1.5', 'status=done', 'sourceReceiptId=0', 'sourceWorldId=x', 'destinationWorldId=default', 'destinationProjectId=x'].flatMap((c) => { const [k, v] = c.split('='); return [sql(`CREATE TABLE kept AS SELECT * FROM summaries; UPDATE summaries SET summary=json_set(summary,'$.${k}',${/^[-'\d]/.test(v) ? v : `'${v}'`})`), list(), sql('DELETE FROM summaries; INSERT INTO summaries SELECT * FROM kept; DROP TABLE kept')]; }),
      ...["json_set(summary,'$.more',1)", "json_remove(summary,'$.before')", "json_set(summary,'$.before',json('null'))", "json_set(summary,'$.after',5)", "json_set(summary,'$.after.broken',2)", "json_set(summary,'$.after.checked',-1)", "json_set(summary,'$.after.checked',4096)", "json_set(summary,'$.after.more',1)", "json_set(summary,'$.after.broken','0')", "'null'", "'[]'", "'5'", "'{'", "''", 'summary'].flatMap((e) => [sql(`CREATE TABLE kept AS SELECT * FROM summaries; UPDATE summaries SET summary=${e}`), list(), sql('DELETE FROM summaries; INSERT INTO summaries SELECT * FROM kept; DROP TABLE kept')])] },
    { name: 'storage that was replaced', steps: [...start, first, ['@write', [DB, 'this is no database, only text that is long enough to be looked at']], list(), commit(), ['@remove', [DB]], ['@write', [DB + '/x', '']], list(), commit()] },
  ],
};
