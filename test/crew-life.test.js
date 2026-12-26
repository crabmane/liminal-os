'use strict';
// R4: crew life. The story around the agents (friendships, home scenes, decorations) lives in
// the colony save and never touches the harness. Agents here are scripted test fixtures.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { Colony } = require('../src/core/colony');
const { CrewLife, crewActions, scene, MAX_BONDS } = require('../src/core/crew-life');
const { tempDir } = require('./tempdir');

function world(t) {
  const dir = tempDir('crew-life-');
  fs.mkdirSync(path.join(dir, 'harness'));
  const h = new Harness(path.join(dir, 'harness')), r = new Runner(h), colony = new Colony(dir), life = new CrewLife(colony.db, { now: () => 5 });
  t.after(() => { if (h.db.isOpen) { r.close(); h.close(); } if (colony.db.isOpen) colony.close(); });
  const project = h.createProject({ name: 'Garden' });
  const agent = (name, profession, say = 'ok') => h.createAgent({ name, profession, provider: { kind: 'scripted', script: [{ say }] } });
  return { dir, h, r, colony, life, project, agent };
}
const settle = async (r) => { for (let i = 0; i < 6; i++) { await r.idle(); await new Promise(res => setImmediate(res)); } };
// June finishes a task and Moss reviews it through the "Review finished work" workflow.
async function reviewed(w) {
  const june = w.agent('June', 'Archivist', 'Report: filed the directories'), kit = w.agent('Kit', 'Engineer'), moss = w.agent('Moss', 'Sentinel', 'PASS: reads well');
  w.r.start();
  const flow = w.h.automation.fromTemplate({ templateId: 'review-on-done', projectId: w.project.id, agentId: moss.id });
  w.h.automation.update(flow.id, { enabled: true, reviewToken:flow.reviewToken });
  w.h.createTask({ agentId: june.id, projectId: w.project.id, title: 'File the directories', goal: 'File them.' });
  await settle(w.r);
  return { june, kit, moss };
}

test('June and Kit build the miniature with one more platform; every pair has a scene, a decoration and a bench', () => {
  const june = { id: 'a2', name: 'June' }, kit = { id: 'a1', name: 'Kit' }, moss = { id: 'a3', name: 'Moss' }, ada = { id: 'a4', name: 'Ada' }, bo = { id: 'a5', name: 'Bo' };
  const mini = scene(june, kit);
  assert.equal(mini.id, 'miniature');
  assert.equal(mini.title, 'A miniature of the mall');
  assert.equal(mini.lines.at(-1), 'It has one more platform than the printed directory.');
  assert.match(mini.decoration[1], /one more platform than the printed directory/);
  assert.deepEqual(scene(kit, june), mini, 'the same story whichever way the pair is named');
  assert.equal(scene(moss, kit).id, 'flowers');
  assert.match(scene(kit, moss).lines.join(' '), /Moss brings a cutting .* Kit finds it a pot/);
  const other = scene(ada, bo);
  assert.match(other.id, /^shared-[0-2]$/);
  assert.deepEqual(scene(bo, ada), other);
  assert.ok(other.lines.every(l => !/[{}]/.test(l)) && /Ada/.test(other.lines[0]) && /Bo/.test(other.lines[0]));
  for (const s of [mini, scene(moss, kit), other]) {
    assert.equal(s.bench[0], 'A bench by the rain garden');
    assert.match(s.bench[1], /station lookout/);
    assert.equal(s.decoration.length, 2);
  }
});

test('friendships are kept in the colony save, each part is the founder\'s choice and can be changed', (t) => {
  const w = world(t), { life } = w;
  assert.deepEqual(life.bonds(), []);
  assert.deepEqual(life.offer({ a: 'b', b: 'a' }), { a: 'a', b: 'b', madeAt: 5, scene: 'offered', decoration: 'offered', bench: 'offered' });
  life.choose({ a: 'a', b: 'b', part: 'scene', to: 'watched' });
  assert.equal(life.offer({ a: 'a', b: 'b' }).scene, 'watched', 'offering again changes nothing');
  assert.equal(life.choose({ a: 'b', b: 'a', part: 'decoration', to: 'placed' }).decoration, 'placed');
  assert.equal(life.choose({ a: 'a', b: 'b', part: 'decoration', to: 'stored' }).decoration, 'stored');
  assert.equal(life.choose({ a: 'a', b: 'b', part: 'scene', to: 'skipped' }).scene, 'skipped', 'a cosmetic scene can be skipped');
  assert.equal(life.choose({ a: 'a', b: 'b', part: 'bench', to: 'held' }).bench, 'held');
  for (const bad of [{ a: 'a', b: 'b', part: 'scene', to: 'offered' }, { a: 'a', b: 'b', part: 'made_at', to: '1' }, { a: 'a', b: 'b', part: 'scene', to: 'placed' },
    { a: 'a', b: 'b', part: 'scene', to: 'watched', extra: 1 }, { a: 'a', b: 'a', part: 'scene', to: 'watched' }, { a: 'a', part: 'scene', to: 'watched' }, null])
    assert.throws(() => life.choose(bad), /Invalid crew story choice|Name the two crew members/);
  assert.throws(() => life.choose({ a: 'a', b: 'z', part: 'scene', to: 'watched' }), /Nothing has been offered/);
  // It is in colony.db, beside the colony simulation, and in no harness table.
  const tables = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
  assert.ok(tables(w.colony.db).includes('crew_bonds'));
  assert.ok(!tables(w.h.db).some(n => /bond|life|scene/.test(n)));
  assert.equal(life.forget({ a: 'b', b: 'a' }), true);
  assert.equal(life.forget({ a: 'b', b: 'a' }), false);
  for (let i = 0; i < MAX_BONDS; i++) life.offer({ a: 'x', b: 'y' + i });
  assert.throws(() => life.offer({ a: 'x', b: 'z' }), /Up to 60 friendships/);
});

test('Crew Quarters shows the real job record or an explicit idle state beside the story', async (t) => {
  const w = world(t), { june, kit, moss } = await reviewed(w), desk = crewActions(w.h, w.life);
  const kitTask = w.h.createTask({ agentId: kit.id, projectId: w.project.id, title: 'Build the shelf', goal: 'Build it.' });
  let v = desk.crewQuarters();
  assert.deepEqual(v.crew.map(c => [c.name, c.job && c.job.title, c.last && c.last.title]),
    [['June', null, 'File the directories'], ['Kit', 'Build the shelf', null], ['Moss', null, 'Review finished work · Review']].map(r => r), JSON.stringify(v.crew));
  assert.equal(v.crew[1].job.status, w.h.task(kitTask.id).status);
  assert.equal(v.pairs.length, 1);
  // The review names the work that was reviewed, not the review task.
  assert.deepEqual(v.pairs[0],
    { key: [june.id, moss.id].sort().join('|'), a: v.pairs[0].a, b: v.pairs[0].b, saved: false, bond: null,
      review: { author: 'June', reviewer: 'Moss', title: 'File the directories', via: 'workflow “Review finished work”', count: 1 } });
  assert.deepEqual([v.pairs[0].a.name, v.pairs[0].b.name].sort(), ['June', 'Moss']);
});

test('saving a pairing offers the scene; the pairing and the friendship change separately and neither touches a task', async (t) => {
  const w = world(t), { june, kit, moss } = await reviewed(w), desk = crewActions(w.h, w.life);
  const frozen = () => JSON.stringify([w.h.tasks({ limit: 200 }), w.h.all('SELECT * FROM workflow_runs'), w.h.all('SELECT * FROM approvals'), w.h.agents().map(a => a.state)]);
  const before = frozen();
  // No completed review between June and Kit: the record is refused and nothing is offered.
  assert.throws(() => desk.crewPair({ a: june.id, b: kit.id }), /completed a review/);
  assert.throws(() => desk.crewOffer({ a: june.id, b: kit.id }), /Save the pairing first/);
  assert.deepEqual(w.life.bonds(), []);
  let v = desk.crewPair({ a: moss.id, b: june.id });
  let p = v.pairs[0];
  assert.equal(p.saved, true);
  assert.deepEqual([p.bond.scene, p.bond.decoration, p.bond.bench], ['offered', 'offered', 'offered']);
  assert.equal(p.bond.story.id, 'flowers');
  assert.deepEqual(w.h.crew.partners(june.id).map(x => x.name), ['Moss']);
  v = desk.crewStory({ a: june.id, b: moss.id, part: 'scene', to: 'watched' });
  v = desk.crewStory({ a: june.id, b: moss.id, part: 'decoration', to: 'placed' });
  assert.deepEqual([v.pairs[0].bond.scene, v.pairs[0].bond.decoration], ['watched', 'placed']);
  // The founder removes the work pairing: the friendship stays.
  v = desk.crewUnpair({ a: june.id, b: moss.id });
  assert.equal(v.pairs[0].saved, false);
  assert.equal(v.pairs[0].bond.decoration, 'placed');
  assert.deepEqual(w.h.crew.pairings(), []);
  // And the other way: the pairing is saved again and the friendship is forgotten.
  desk.crewPair({ a: june.id, b: moss.id });
  v = desk.crewForget({ a: june.id, b: moss.id });
  assert.equal(v.pairs[0].saved, true);
  assert.equal(v.pairs[0].bond, null);
  assert.throws(() => desk.crewForget({ a: june.id, b: moss.id }), /Nothing has been offered/);
  v = desk.crewOffer({ a: june.id, b: moss.id });
  assert.equal(v.pairs[0].bond.scene, 'offered');
  assert.equal(frozen(), before, 'no task, run, approval or agent state changed');
  // The story never enters the event log: only the pairing record does.
  const types = new Set(w.h.all('SELECT type FROM events').map(e => e.type));
  assert.ok(types.has('crew.pairing'));
  assert.ok(![...types].some(x => /bond|scene|story|life/.test(x)));
});

test('work starts at once whatever the story says, and the harness never loads the story', async (t) => {
  const w = world(t), { june, moss } = await reviewed(w), desk = crewActions(w.h, w.life);
  desk.crewPair({ a: june.id, b: moss.id });   // a scene is on offer and nobody has watched it
  const task = w.h.createTask({ agentId: june.id, projectId: w.project.id, title: 'Second filing', goal: 'File more.' });
  await settle(w.r);
  assert.equal(w.h.task(task.id).status, 'done');
  // Nothing under src/harness requires the colony save, the story or the off-duty routines.
  const dir = path.join(__dirname, '..', 'src', 'harness');
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.doesNotMatch(src, /require\(['"][^'"]*(crew-life|crew-routines|core\/colony|\.\.\/ui\/)/, f);
  }
});

test('the story comes out as the evidence shared with the Godot edition says', async (t) => {
  const { crew, doing, scenes, walks, full } = require('../editions/godot/tests/fixtures/crew-life-parity.json');
  const { routineFor } = await import('../src/ui/crew-routines.mjs');
  assert.deepEqual([crew.length, scenes.length, walks.flat().length, full.length], [8, 56, 300, 64]);
  for (const [name, hours] of Object.entries(doing)) assert.deepEqual(hours.map((_, hour) => routineFor({ name }, hour).doing), hours);
  const by = Object.fromEntries(crew.map(c => [c.id, c]));
  for (const [a, b, want] of scenes) {
    const { id, ...told } = scene(by[a], by[b]);
    assert.ok(id);
    assert.deepEqual(told, want);
  }
  const { DatabaseSync } = require('node:sqlite');
  const step = (life, { do: act, ...rest }) => {
    try { if ((act === 'forget' ? life.forget(rest) : life[act](rest)) === false) return 'Nothing has been offered to that pair.'; } catch (e) { return e.message; }
    return null;
  };
  const open = () => { let at = 0; const db = new DatabaseSync(':memory:'); t.after(() => db.close()); return new CrewLife(db, { now: () => ++at }); };
  for (const walk of walks) {
    const life = open();
    let rows = [];
    for (const [input, error, after] of walk) {
      assert.equal(step(life, input), error);
      rows = after ?? rows;
      assert.deepEqual(life.bonds().map(r => [r.a, r.b, r.scene, r.decoration, r.bench]), rows);
    }
  }
  const life = open();
  for (const [input, error, count] of full) assert.deepEqual([step(life, input), life.bonds().length], [error, count]);
});
