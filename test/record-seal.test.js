'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Harness } = require('../src/harness');
const { sealApi, FILE } = require('../src/desktop/seal-api');
const seals = require('../src/core/record-seal');
const { tempDir } = require('./tempdir');

const later = (ms) => new Promise((go) => setTimeout(go, ms));
function world(t, events = 0) {
  const root = tempDir('seal-'), h = new Harness(path.join(root, 'harness')), alarms = [];
  t.after(() => h.close());
  const w = { id: 'world', root, harness: h };
  const record = (n = 1) => { for (let i = 0; i < n; i++) h.events.append('check.run', { runId: `r${i}`, check: 'test', project: 'Garden', status: 'passed', by: 'user', exitCode: 0 }); };
  record(events);
  // The way someone would change history: another program writing straight into the database file.
  const behind = (sql, ...args) => { const db = new DatabaseSync(path.join(root, 'harness', 'harness.db')); try { db.prepare(sql).run(...args); } finally { db.close(); } };
  const open = (more = {}) => sealApi({ world: () => w, alarm: (id) => alarms.push(id), ...more });
  return { root, h, w, record, behind, open, alarms, file: path.join(root, FILE), newest: () => h.get('SELECT MAX(id) AS id FROM events').id };
}
const broken = (s) => s.broken && [s.broken.after, s.broken.upTo];

test('a whole record keeps its seal over later runs of the app, and new events join it', async (t) => {
  const { record, open, alarms, file, newest } = world(t, 1230);
  const first = await open().actions.sealState();
  assert.deepEqual([first.broken, first.damaged, first.waiting, first.sealedTo], [null, false, 0, newest()]);
  assert.equal(first.begunWith, newest(), 'the seal says from which event on it can vouch');
  assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).points.length >= 12);
  record(3);
  const next = open(), again = await next.actions.sealState();
  assert.deepEqual([again.sealedTo, again.waiting, again.broken, again.begunAt], [newest(), 0, null, first.begunAt]);
  assert.notEqual(again.code, first.code);
  assert.deepEqual(await next.actions.sealCompare(` ${first.code}\n`), { event: Number(first.code.split('.')[0]), same: true }, 'an older code still matches after more was recorded');
  assert.deepEqual(alarms, []);
});

for (const [what, change] of [
  ['one changed word', ({ behind }) => behind("UPDATE events SET data=replace(data,'passed','failed') WHERE id=250")],
  ['one changed time', ({ behind }) => behind('UPDATE events SET at=at+1 WHERE id=250')],
  ['one removed event', ({ behind }) => behind('DELETE FROM events WHERE id=250')],
  ['one event of another kind', ({ behind }) => behind("UPDATE events SET type='check.edited' WHERE id=250")],
]) test(`${what} in the middle is found and narrowed to its stretch`, async (t) => {
  const it = world(t, 700), s = await it.open().actions.sealState();
  assert.equal(s.broken, null);
  change(it);
  const found = it.open(), state = await found.actions.sealState();
  assert.deepEqual(broken(state), [200, 300]);
  assert.equal(state.code, null, 'no code is given out for a record that does not match');
  assert.deepEqual(it.alarms, ['world']);
  await found.actions.sealCheck();
  assert.deepEqual(it.alarms, ['world'], 'the same difference is told once');
});

test('removing the newest events or everything, and slipping an older event in, are found too', async (t) => {
  const tail = world(t, 450);
  await tail.open().actions.sealState();
  tail.behind('DELETE FROM events WHERE id>420');
  assert.deepEqual(broken(await tail.open().actions.sealState()), [400, tail.newest() + 30]);
  tail.behind('DELETE FROM events');
  assert.deepEqual(broken(await tail.open().actions.sealState()), [0, 100]);

  const extra = world(t, 150);
  extra.behind('DELETE FROM events WHERE id=50');
  await extra.open().actions.sealState();
  extra.behind("INSERT INTO events(id,at,type,data) VALUES(50,1,'check.run','{}')");
  assert.deepEqual(broken(await extra.open().actions.sealState())?.[0], 0);
  extra.behind('DELETE FROM events WHERE id=50');
  assert.equal(broken(await extra.open().actions.sealState()), null, 'putting the record back as it was makes it whole again');
  extra.behind("INSERT INTO events(id,at,type,data) VALUES(-5,1,'check.run','{}')");
  assert.notEqual(broken(await extra.open().actions.sealState()), null, 'an event numbered below the first one counts');
});

test('a record that does not match is never sealed over; a new seal keeps the old difference and the old file', async (t) => {
  const { w, record, behind, open, root, file, newest } = world(t, 300);
  const s = open({ wait: 5 });
  const { code } = await s.actions.sealState();
  await assert.rejects(s.actions.sealRestart(), /seal is whole/);
  behind("UPDATE events SET data='{}' WHERE id=20");
  const before = fs.readFileSync(file, 'utf8');
  assert.deepEqual(broken(await s.actions.sealCheck()), [0, 100]);
  record(5); s.hear(w); await later(40);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'nothing is sealed after a difference');
  const fresh = await s.actions.sealRestart();
  assert.deepEqual([fresh.broken, fresh.sealedTo, fresh.waiting], [null, newest(), 0]);
  assert.deepEqual(fresh.breaks.map((b) => [b.after, b.upTo]), [[0, 100]]);
  const kept = fs.readdirSync(root).filter((name) => name.startsWith('seal-until-'));
  assert.equal(kept.length, 1);
  assert.equal(fs.readFileSync(path.join(root, kept[0]), 'utf8'), before);
  assert.deepEqual((await open().actions.sealState()).breaks, fresh.breaks, 'a later run of the app still tells it');
  assert.equal((await s.actions.sealCompare(code)).same, false);
});

test('a seal file made to agree with a rewritten record is caught only by a code kept elsewhere', async (t) => {
  const { behind, open, file } = world(t, 120);
  const { code } = await open().actions.sealState();
  behind("UPDATE events SET data='{}' WHERE id=20");
  fs.rmSync(file);
  const s = open(), state = await s.actions.sealState();
  assert.equal(state.broken, null, 'the honest limit: with both rewritten the app alone cannot tell');
  assert.equal(state.begunWith, 120, 'but it says that it vouches only from here on');
  assert.deepEqual(await s.actions.sealCompare(code), { event: 120, same: false });
  assert.equal((await s.actions.sealCompare(`999999.${code.split('.')[1]}`)).same, false);
  for (const bad of ['', 'hello', '12', `x.${'0'.repeat(64)}`, `12.${'0'.repeat(63)}`, null, { a: 1 }]) await assert.rejects(s.actions.sealCompare(bad), /not a seal code/);
});

test('a damaged or edited seal file is said to be damaged, left alone, and replaced only when asked', async (t) => {
  const { w, record, open, alarms, file } = world(t, 250);
  await open().actions.sealState();
  const good = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const text of ['', '{', 'null', '[]', JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, head: [250, 'x'] }), JSON.stringify({ ...good, points: [[200, good.points[1][1]], good.points[0]] }),
    JSON.stringify({ ...good, points: [[900, good.head[1]]] }), JSON.stringify({ ...good, breaks: [{ foundAt: 'now' }] }), JSON.stringify({ ...good, head: null })]) {
    fs.writeFileSync(file, text); alarms.length = 0;
    const s = open({ wait: 5 }), state = await s.actions.sealState();
    assert.deepEqual([state.damaged, state.code], [true, null], text.slice(0, 40));
    record(); s.hear(w); await later(15); s.forget(w);
    assert.equal(fs.readFileSync(file, 'utf8'), text, 'the damaged file is left as it was found');
    assert.deepEqual(alarms, ['world']);
  }
  const s = open();
  await s.actions.sealState();
  const fresh = await s.actions.sealRestart();
  assert.deepEqual([fresh.damaged, fresh.broken, fresh.breaks.map((b) => [b.after, b.upTo])], [false, null, [[null, null]]]);
  // One changed hash in an otherwise well-formed file is a difference, not a damaged file.
  const edited = JSON.parse(fs.readFileSync(file, 'utf8'));
  edited.points[0][1] = '0'.repeat(64); fs.writeFileSync(file, JSON.stringify(edited));
  assert.notEqual(broken(await open().actions.sealState()), null);
});

test('events are sealed in batches a moment after they are recorded, and the last ones when the world closes', async (t) => {
  const { w, record, open, file, newest } = world(t, 10);
  const s = open({ wait: 10 }), sealedTo = () => JSON.parse(fs.readFileSync(file, 'utf8')).head[0];
  s.hear(w); await later(60);
  assert.equal(sealedTo(), newest(), 'the first events start the comparison without anyone opening the board');
  record(20); for (let i = 0; i < 20; i++) s.hear(w);
  assert.ok(sealedTo() < newest()); await later(60);
  assert.equal(sealedTo(), newest());
  record(4); s.hear(w); s.forget(w);
  assert.equal(sealedTo(), newest(), 'closing seals what is left at once');
  s.forget(w); s.forget(undefined);
  // A world closed before its record was compared is left for the next run: nothing is sealed unseen.
  const quick = open({ wait: 10000 }); record(2); quick.hear(w); quick.forget(w);
  assert.equal(sealedTo(), newest() - 2);
  assert.equal((await open().actions.sealState()).broken, null);
});

test('a world closed during a long comparison stops it, and a seal that cannot be saved says so', async (t) => {
  const { w, record, open, newest } = world(t, 1600);
  const s = open(), running = s.actions.sealState();
  s.forget(w);
  await assert.rejects(running, /world was closed/);
  const full = { ...fs, writeFileSync: () => { throw Object.assign(Error('no space'), { code: 'ENOSPC' }); } };
  const poor = open({ fs: full }), state = await poor.actions.sealState();
  assert.match(state.trouble, /could not be saved/);
  record();
  assert.equal((await poor.actions.sealState()).sealedTo, newest(), 'it goes on in memory');
});

test('the board writes every state in plain words', async () => {
  const { sealLines } = await import('../src/ui/station-panel.mjs');
  const base = { damaged: false, broken: null, checkedAt: 5, sealedAt: 5, sealedTo: 9, code: '9.x', waiting: 0 };
  assert.match(sealLines(base)[0], /^Whole when last compared.*Sealed up to event 9/);
  assert.match(sealLines({ ...base, waiting: 1 })[0], /1 newer event not sealed yet/);
  assert.match(sealLines({ ...base, code: null })[0], /Nothing has been recorded/);
  assert.match(sealLines({ ...base, checkedAt: null })[0], /not been compared/);
  assert.match(sealLines({ ...base, broken: { after: 200, upTo: 300, foundAt: 5 } })[0], /after event 200, up to event 300.*changed, removed or lost/);
  assert.match(sealLines({ ...base, damaged: true })[0], /cannot vouch/);
  assert.equal(seals.code(null), null);
});
