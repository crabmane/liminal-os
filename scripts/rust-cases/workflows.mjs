import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Mall } = require('../../src/core/shift.js');
const { Workflows } = require('../../src/core/workflows.js');
const DB = 'mall.db', P = { $: 'p.id' }, Q = { $: 'q.id' }, nobody = '00000000-0000-4000-8000-0000000000ff';
const start = [['claim', ['single'], 'p'], ['claim', ['two'], 'q'], ['save', [{ name: ' Links ', criterion: 'Every link opens ' }], 'one']];
const draft = (notes, more) => ['releaseDraft', [P, { notes, receiptId: 1, approved: true, ...more }]];
const many = (table, row, n) => ['@sql', [DB, `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<${n}) INSERT INTO ${table} SELECT ${row} FROM n`]];
export default {
  open(dir, now) { const mall = new Mall(dir, { now }); const flows = new Workflows(mall); return { mall, flows, close: () => mall.close() }; },
  call({ mall, flows }, op, a) {
    if (['claim', 'run', 'pause', 'summary'].includes(op)) return mall[op](...a);
    if (['list', 'recipe', 'save', 'note', 'search', 'dryRun', 'execute', 'releaseDraft', 'releaseRead', 'replay'].includes(op)) return flows[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a fresh mall', steps: [['claim', ['single'], 'p'], ['list', [P]], ['list', [nobody]], ['list', ['x']], ['@db', [DB]]] },
    { name: 'recipes and their versions', steps: [...start, ['save', [{ name: 'Links again', criterion: 'x', previous: 1 }]], ['save', [{ name: 'Third', criterion: 'y', previous: 2 }]], ['save', [{ name: 'Fresh', criterion: 'y', previous: null }]],
      ...[{}, { name: 'a' }, { name: '', criterion: 'b' }, { name: ' ', criterion: 'b' }, { name: 'x'.repeat(91), criterion: 'b' }, { name: 'x'.repeat(90), criterion: 'y'.repeat(250) }, { name: 'a', criterion: 'y'.repeat(251) }, { name: 'a\u0000', criterion: 'b' }, { name: 5, criterion: 'b' }, { name: '🌃'.repeat(45), criterion: 'a\nb' },
        { name: 'a', criterion: 'b', previous: 0 }, { name: 'a', criterion: 'b', previous: '1' }, { name: 'a', criterion: 'b', previous: 99 }].map((v) => ['save', [v]]), ...[1, 0, 1.5, '1', null, 77].map((v) => ['recipe', [v]]), ['list', [P]], ['@reopen'], ['list', [Q]], ['@db', [DB]]] },
    { name: 'a hundred and twenty versions', steps: [...start, many('wf_recipes', "NULL,'n'||i,'c',1,NULL,5", 118), ['save', [{ name: 'last', criterion: 'c' }]], ['save', [{ name: 'over', criterion: 'c' }]], ['list', [P]]] },
    { name: 'notes and their search', steps: [...start, ...['First NOTE', ' second note ', '100% _wild_', 'É accent', '', '  ', 'a\u0000', 'x'.repeat(4001), 7].map((v) => ['note', [P, v]]), ['note', [Q, 'other shop']], ['note', [nobody, 'x']], ['note', [null, 'x']],
      ...['note', ' NOTE ', '%', '_wild', 'é', 'É', 'gone', '', 'x'.repeat(121), null].map((v) => ['search', [P, v]]), ['search', [Q, 'shop']], ['search', ['bad', 'shop']], ['list', [P]], many('project_notes', "NULL,(SELECT id FROM projects WHERE mode='single'),'n'||i,5", 115), ['note', [P, 'last']], ['note', [P, 'over']], ['search', [P, 'n1']]] },
    { name: 'a run, planned and replayed', steps: [...start, ['dryRun', [P, 1]], ['dryRun', [P, 9]], ['dryRun', [nobody, 1]], ['execute', [P, { id: 1 }]], ['execute', [P, { id: 1, approved: 'yes' }]], ['execute', [P, { id: 0, approved: true }]], ['execute', [nobody, { id: 1, approved: true }]],
      ['execute', [P, { id: 1, approved: true }]], ['execute', [Q, { id: 1, approved: true }]], ['replay', [P, 1]], ['replay', [P, 2]], ['replay', [Q, 2]], ['replay', [P, 0]], ['replay', [nobody, 1]], ['pause', [true]], ['execute', [P, { id: 1, approved: true }]], ['replay', [P, 1]], ['list', [P]], ['@db', [DB]]] },
    { name: 'a release draft', steps: [...start, ['run', [P, true]], ['run', [Q, true]], ['releaseDraft', [P, { notes: 'x', receiptId: 1 }]], draft('x', { receiptId: 2 }), ['releaseDraft', [Q, { notes: 'x', receiptId: 2, approved: true }]], draft('x', { receiptId: 9 }), draft('x', { receiptId: null }), ['releaseDraft', [nobody, { notes: 'x', receiptId: 1, approved: true }]],
      draft(''), draft(' \n '), draft(5), draft('x'.repeat(4001)), draft(Array(31).fill('a').join('\n')), draft(Array(30).fill('a').join('\r\n')), draft('x'.repeat(241)), draft('x'.repeat(240)),
      draft('- Fixed <b>the</b> links & more\r\n*  starred\n-\n-tight\n\n - - twice\n  \u00a0- spaced'),
      draft(['It is FULLY tested', 'fullyx no', 'xfully no', 'É fully', 'éfully', 'We guarantee it', 'guaranteed', 'for all users', 'all  users', 'zero bugs!', 'production ready', 'production-ready', 'production\u2028ready', 'productionready', 'production🌃ready', 'production–ready', 'certified_', 'Fastest.', 'every', 'everyone', '50% faster', '50%x', '5x faster', '5x fasters', 'a5x faster', '1.5x faster', 'See HTTPS://x.y', 'http:/x', 'ſ http://', 'K certified'].join('\n')),
      ['releaseRead', [P, 1]], ['releaseRead', [Q, 1]], ['releaseRead', [P, 0]], ['releaseRead', [P, 88]], ['releaseRead', [nobody, 1]], ['list', [P]], ['summary'], ['@db', [DB]]] },
    { name: 'sixty drafts and no more', steps: [...start, ['run', [P, true]], many('release_drafts', "NULL,(SELECT id FROM projects WHERE mode='single'),1,'m','[]',5", 59), draft('last'), draft('over'), ['pause', [true]], draft('stopped')] },
  ],
};
