import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
const { ColonyResearch } = createRequire(import.meta.url)('../../src/core/colony-research.js');
const act = (id, action, reportId, save) => ['change', [{ id, action, reportId }], ...(save ? [save] : [])], crew = (action, reportId) => ['of', ['crew', action, reportId]], sql = (s) => ['@sql', ['colony.db', s]];
export default {
  open(dir) { const db = new DatabaseSync(path.join(dir, 'colony.db')); return { db, lab: new ColonyResearch(db), close: () => db.close() }; },
  // `of` answers with the ids alone, so a long story stays short.
  call(x, op, a) { return op === 'of' ? x.lab.change({ id: a[0], action: a[1], reportId: a[2] ?? undefined }).map((p) => [p.id, p.report?.id ?? null, p.kept?.id ?? null]) : x.lab[op](...a); },
  cases: [
    { name: 'nothing run yet', steps: [['overview'], ['@db', ['colony.db']]] },
    ...['memory', 'automation', 'transit', 'crew'].map((id) => ({ name: 'the ' + id + ' program', steps: [act(id, 'run')] })),
    { name: 'a result is adopted, discarded and taken back', steps: [['of', ['crew', 'run'], 'a'], ['of', ['crew', 'run'], 'b'], crew('adopt', { $: 'a.3.1' }), crew('adopt', { $: 'b.3.1' }), crew('discard', { $: 'a.3.1' }), crew('discard', { $: 'b.3.1' }), crew('discard', { $: 'b.3.1' }), crew('adopt', { $: 'b.3.1' }), ['@reopen'], crew('rollback', { $: 'a.3.1' }), crew('rollback', { $: 'b.3.1' }), crew('rollback', { $: 'b.3.1' }), ['of', ['memory', 'run'], 'm'], ['of', ['memory', 'adopt', { $: 'm.0.1' }]], ['of', ['memory', 'run']], ['@db', ['colony.db']]] },
    { name: 'steps that are refused', steps: [...[{}, { id: 5 }, { id: 'nope', action: 'run' }, { id: 'constructor', action: 'run' }, { id: 'crew' }, { id: 'crew', action: 'delete' }, { id: 'crew', action: 5 }, { id: 'crew', action: 'adopt' }, { id: 'crew', action: 'adopt', reportId: null }].map((o) => ['change', [o]]), ['change'], ['of', ['transit', 'run']], act('transit', 'adopt', 'x'), act('transit', 'rollback', 'x')] },
    { name: 'damaged results', steps: [sql("INSERT INTO colony_research VALUES('crew','','null',1),('transit','5','{\"id\":\"k\"}',1),('extra','{',NULL,1)"), ['overview'], crew('adopt'), crew('rollback'), ['of', ['transit', 'adopt']], ['of', ['transit', 'rollback', 'k']], sql("UPDATE colony_research SET report='{' WHERE program='crew'"), ['overview'], act('memory', 'run')] },
  ],
};
