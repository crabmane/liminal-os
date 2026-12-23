'use strict';
// R5: the optional case "The missing Platform 13". Under test: the route is the world design's,
// the three leads finish in any order, progress is kept in the colony save across a restart,
// both endings can be chosen and changed, and the case touches nothing in the harness.
// Agents here are scripted test fixtures.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { Colony } = require('../src/core/colony');
const { CrewLife } = require('../src/core/crew-life');
const { Casebook, caseActions, ROUTE, PLACES, LEADS, ENDINGS } = require('../src/core/casebook');
const { tempDir } = require('./tempdir');

function save(t) {
  const dir = tempDir('casebook-');
  const colony = new Colony(dir), book = new Casebook(colony.db);
  t.after(() => { if (colony.db.isOpen) colony.close(); });
  return { dir, colony, book };
}
const act = (book, at, pick) => book.step({ do: 'act', at, ...(pick ? { pick } : {}) });
const open = (book) => { act(book, 'hypernet'); return act(book, 'nexus'); };
// Plays one step of a lead with the right answer.
const advance = (book, id) => {
  const lead = LEADS.find(l => l.id === id), s = lead.steps[book.view().leads.find(l => l.id === id).step];
  return act(book, s.at, s.answer ?? undefined);
};
const solve = (book, id) => { let v; for (const _ of LEADS.find(l => l.id === id).steps) v = advance(book, id); return v; };
const orders = [['where', 'when', 'how'], ['where', 'how', 'when'], ['when', 'where', 'how'], ['when', 'how', 'where'], ['how', 'where', 'when'], ['how', 'when', 'where']];

test('the case follows the world design: start 12 then 01, three leads, the last train 08 to 12, one move per district', () => {
  const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/dream-colony/WORLD_DESIGN.md'), 'utf8').match(/~~~json\s*(\{[\s\S]*?\})\s*~~~/)[1]);
  const design = JSON.stringify(doc).match(/"clues":(\[\[.*?\]\]),"start":(\[.*?\]),"lastTrain":(\[.*?\])/);
  assert.deepEqual(ROUTE, { clues: JSON.parse(design[1]), start: JSON.parse(design[2]), lastTrain: JSON.parse(design[3]) });
  const moves = [...ROUTE.start, ...ROUTE.clues.flat(), ROUTE.lastTrain[0]];
  assert.deepEqual([...moves].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'every district has exactly one move in the case');
  assert.deepEqual(Object.values(PLACES).map(p => Number(p[0])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(LEADS.map(l => [l.name, l.item[0]]), [['Where', 'Map fragment'], ['When', 'Time stamp'], ['How', 'Punched ticket']]);
  assert.deepEqual(Object.keys(ENDINGS), ['market', 'garden']);
});

test('the ticket comes first: taken at 12, placed at 01, and only then do three leads open', (t) => {
  const { book } = save(t);
  let v = book.view();
  assert.deepEqual([v.title, v.fiction, v.ticket, v.final, v.ending, v.mark, v.shelved], ['The missing Platform 13', true, 'booth', 'locked', null, null, false]);
  assert.deepEqual(v.now.map(m => [m.n, m.label]), [['12', 'Take the ticket from the booth']]);
  assert.ok(v.leads.every(l => !l.open && !l.next && l.step === 0) && v.items.length === 0 && v.scene.length === 0);
  assert.match(v.safety, /reads no files, changes no clocks, shows no fake errors and runs no code/);
  assert.throws(() => act(book, 'nexus'), /Nothing in the case waits at The Nexus right now/);
  assert.throws(() => act(book, 'residential'), /Nothing in the case waits at Residential District/);
  v = act(book, 'hypernet');
  assert.match(v.said, /dated tomorrow\. It is always dated tomorrow/);
  assert.deepEqual([v.ticket, v.mark, v.now.map(m => m.n)], ['taken', null, ['01']]);
  v = act(book, 'nexus');
  assert.match(v.said, /blank strip between Botanical and Hypernet turns silver.*Where, When and How, in any order/);
  assert.deepEqual([v.ticket, v.mark], ['placed', 'silver']);
  assert.deepEqual(v.now.map(m => [m.lead, m.n]), [['where', '07'], ['when', '02'], ['how', '03']], 'three leads, each at its first district');
  assert.deepEqual(v.leads.map(l => l.route), [['07', '09', '11', '04'], ['02', '06', '05'], ['03', '10']]);
  assert.throws(() => act(book, 'botanical'), /Nothing in the case waits at Botanical District/, 'the last train is locked until the leads are solved');
});

test('the three leads finish in any order, and the last train opens only with all three things in the casebook', (t) => {
  for (const order of orders) {
    const { book } = save(t);
    open(book);
    const got = [];
    for (const id of order) {
      assert.equal(book.view().final, 'locked');
      assert.throws(() => act(book, 'botanical'), /Nothing in the case waits/);
      const v = solve(book, id);
      got.push(LEADS.find(l => l.id === id).item[0]);
      assert.match(v.said, new RegExp('In the casebook: ' + got.at(-1).toLowerCase()));
      assert.deepEqual(v.items.map(i => i.name).sort(), [...got].sort(), order.join(' > '));
    }
    let v = book.view();
    assert.deepEqual([v.final, v.now.map(m => [m.n, m.label])], ['ready', [['08', 'Replay closing time']]]);
    assert.deepEqual(v.items.map(i => i.note), ['A platform fits behind the retaining wall between 08 and 12.', '00:13, and a stop of 47 seconds.', '“Board where it rains indoors.”']);
    assert.throws(() => book.step({ do: 'end', choice: 'market' }), /Replay closing time first/);
    v = act(book, 'botanical');
    assert.deepEqual([v.final, v.scene.length, v.endings.map(e => e.id), v.ending], ['seen', 6, ['market', 'garden'], null]);
    assert.match(v.scene[2], /47 seconds of story time\. None of yours: nothing is timed and nothing waits/);
    assert.equal(v.scene[5], '“You’re here. We’ve been waiting thirteen years.”');
    assert.deepEqual(v.now.map(m => m.label), ['Replay closing time again'], 'the scene can be replayed');
  }
});

test('leads can be worked a step at a time, side by side; a wrong pick changes nothing', (t) => {
  const { book } = save(t);
  open(book);
  advance(book, 'where'); advance(book, 'how'); advance(book, 'when');
  let v = book.view();
  assert.deepEqual(v.leads.map(l => [l.id, l.step, l.next.n]), [['where', 1, '09'], ['when', 1, '06'], ['how', 1, '10']]);
  const poster = v.now.find(m => m.at === 'midnight');
  assert.deepEqual(poster.options.map(o => o.id), ['comet', 'train', 'dolphin']);
  assert.ok(!JSON.stringify(v).includes('"answer"'), 'the view never carries an answer');
  const before = JSON.stringify(book.row());
  v = act(book, 'midnight', 'comet');
  assert.equal(v.said, 'Not that one. Nothing is lost; look again.');
  assert.equal(JSON.stringify(book.row()), before);
  assert.throws(() => act(book, 'midnight'), /Pick one of the choices shown/);
  assert.throws(() => act(book, 'midnight', 'window'), /Pick one of the choices shown/);
  assert.throws(() => act(book, 'residential'), /Nothing in the case waits at Residential District/, 'a step already taken is not offered twice');
  v = act(book, 'midnight', 'train');
  assert.match(v.said, /LAST TRAIN HOME/);
  assert.deepEqual(v.leads[0].found.length, 2);
  for (const bad of [null, 'act', [], {}, { do: 'act' }, { do: 'act', at: 'moon' }, { do: 'act', at: 'constructor' }, { do: 'run', at: 'mall' }, { do: 'end', choice: 'market' }, { do: 'end', choice: 'toString' }])
    assert.throws(() => book.step(bad), /Say what to do|Name a district|not part of the case|Replay closing time first|Choose the night market/);
  assert.equal(JSON.stringify(book.row()), JSON.stringify({ ...JSON.parse(before), lead_where: 2 }));
});

test('progress is kept in the colony save and comes back after a restart', (t) => {
  const { dir, colony, book } = save(t);
  open(book);
  solve(book, 'how'); advance(book, 'where'); advance(book, 'where');
  const before = book.view();
  colony.close();
  const again = new Colony(dir), book2 = new Casebook(again.db);
  t.after(() => { if (again.db.isOpen) again.close(); });
  assert.deepEqual(book2.view(), before);
  assert.deepEqual(book2.view().leads.map(l => [l.id, l.step, l.solved]), [['where', 2, false], ['when', 0, false], ['how', 2, true]]);
  solve(book2, 'when'); advance(book2, 'where'); advance(book2, 'where');
  act(book2, 'botanical');
  book2.step({ do: 'end', choice: 'garden' });
  again.close();
  const third = new Colony(dir), book3 = new Casebook(third.db);
  t.after(() => { if (third.db.isOpen) third.close(); });
  assert.deepEqual([book3.view().final, book3.view().ending, book3.view().mark], ['seen', 'garden', 'garden']);
  assert.ok(!fs.existsSync(path.join(dir, 'harness')), 'the case made no harness folder: it is saved apart from project history');
});

test('either ending can be chosen and changed; the case can be put away, reopened and started over', (t) => {
  const { book } = save(t);
  open(book);
  for (const id of ['where', 'when', 'how']) solve(book, id);
  act(book, 'botanical');
  let v = book.step({ do: 'end', choice: 'market' });
  assert.match(v.said, /night market where residents trade stories\. The direct train still runs 08 to 12/);
  assert.deepEqual([v.ending, v.mark], ['market', 'market']);
  v = book.step({ do: 'end', choice: 'garden' });
  assert.match(v.said, /off the public map, a quiet garden reached with the ticket\. The direct train still runs 08 to 12/);
  assert.deepEqual([v.ending, v.mark], ['garden', 'garden']);
  v = book.step({ do: 'shelve' });
  assert.deepEqual([v.shelved, v.now, v.mark, v.ending, v.final], [true, [], null, 'garden', 'seen']);
  assert.throws(() => act(book, 'botanical'), /put away\. Reopen it/);
  assert.throws(() => book.step({ do: 'end', choice: 'market' }), /put away/);
  v = book.step({ do: 'reopen' });
  assert.deepEqual([v.shelved, v.mark, v.now.map(m => m.n)], [false, 'garden', ['08']]);
  v = book.step({ do: 'reset' });
  assert.deepEqual([v.ticket, v.final, v.ending, v.mark, v.items, v.now.map(m => m.n)], ['booth', 'locked', null, null, [], ['12']]);
});

test('the case touches nothing in the harness: tasks, approvals and events are as they were, and work runs on', async (t) => {
  const dir = tempDir('casebook-harness-');
  fs.mkdirSync(path.join(dir, 'harness'));
  const h = new Harness(path.join(dir, 'harness')), r = new Runner(h), colony = new Colony(dir);
  t.after(() => { if (h.db.isOpen) { r.close(); h.close(); } if (colony.db.isOpen) colony.close(); });
  const life = new CrewLife(colony.db), book = new Casebook(colony.db), desk = caseActions(h, book, life);
  assert.equal(desk.caseBook().voice, 'the station announcer', 'travelling alone');
  const project = h.createProject({ name: 'Garden' });
  const agent = (name, profession) => h.createAgent({ name, profession, provider: { kind: 'scripted', script: [{ say: 'Report: done' }] } });
  const june = agent('June', 'Archivist'), kit = agent('Kit', 'Engineer');
  r.start();
  const settle = async () => { for (let i = 0; i < 6; i++) { await r.idle(); await new Promise(res => setImmediate(res)); } };
  h.createTask({ agentId: june.id, projectId: project.id, title: 'File the directories', goal: 'File them.' });
  await settle();
  const snap = () => JSON.stringify({ tasks: h.tasks().map(x => [x.id, x.status, x.agentId]), approvals: h.approvals().length, events: h.events.list({ limit: 1000 }).length, agents: h.agents().map(a => [a.id, a.state]) });
  const before = snap();

  assert.match(desk.caseBook().booth, /a card miniature of the mall, an alternate copy\. It has one more platform/);
  desk.caseStep({ do: 'act', at: 'hypernet' }); desk.caseStep({ do: 'act', at: 'nexus' });
  for (const l of LEADS) for (const s of l.steps) desk.caseStep({ do: 'act', at: s.at, ...(s.answer ? { pick: s.answer } : {}) });
  const v = desk.caseStep({ do: 'act', at: 'botanical' });
  assert.equal(v.voice, 'June', 'the first agent');
  assert.equal(v.scene[4], 'A woman in a paper crown lowers her sign. She has June’s voice.');
  desk.caseStep({ do: 'end', choice: 'market' });
  assert.equal(snap(), before, 'no task, approval, event or agent state came from the case');
  // A new task still runs at once while the case sits at its ending.
  const next = h.createTask({ agentId: kit.id, projectId: project.id, title: 'Next', goal: 'Next' });
  await settle();
  assert.equal(h.task(next.id).status, 'done');
  // A pair who built the miniature at home find a copy of it at the station.
  life.offer({ a: june.id, b: kit.id });
  assert.match(desk.caseBook().booth, /a copy of the miniature (June and Kit|Kit and June) built at home/);
});

test('the casebook loads no module, reads no clock and can start nothing', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/core/casebook.js'), 'utf8');
  for (const word of [/\brequire\s*\(/, /\bimport\b/, /\bprocess\b/, /\bDate\b/, /\beval\b/, /\bFunction\b/, /\bfetch\b/, /\bsetTimeout\b|\bsetInterval\b/, /\bglobalThis\b/, /child_process|node:/])
    assert.ok(!word.test(src), 'casebook.js must not use ' + word);
});

test('the story file and every state of the case are what the fixture shared with the Godot edition says', () => {
  // editions/godot/tests/casebook_smoke.gd holds the Godot port to the same two files.
  const shared = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../editions/godot', name), 'utf8'));
  const story = shared('data/platform13.json'), plain = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(story.places, plain(PLACES));
  assert.deepEqual(story.endings, plain(ENDINGS));
  assert.deepEqual(story.leads, plain(LEADS).map(({ id, name, item, steps }) => ({ id, name, item, steps })));
  const { inputs, said, states } = shared('tests/fixtures/casebook-parity.json');
  const names = ['ticket', 'lead_where', 'lead_when', 'lead_how', 'rode', 'ending', 'shelved'];
  const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(':memory:'), book = new Casebook(db);
  const put = (row) => book.save(Object.fromEntries(names.map((name, i) => [name, row[i]])));
  assert.equal(states.length, 130);
  for (const { row, now, gives } of states) {
    put(row);
    assert.deepEqual(book.open(book.row()).map((m) => [m.at, m.lead, m.label, m.prompt, m.options && m.options.map((o) => o.id)]),
      now.map(([at, lead, label, prompt, options]) => [at, lead, said[label], said[prompt], options]));
    inputs.forEach((input, i) => {
      put(row);
      let words;
      try { words = book.step(input).said; } catch (error) { words = error.message; }
      assert.deepEqual([words, names.map((name) => book.row()[name])], [said[gives[i][0]], states[gives[i][1]].row]);
    });
  }
  db.close();
});
