'use strict';
// R4: crew pairings. Agents here are scripted test fixtures (labelled so). Under test: a
// completed review is read from real task and workflow records, a pairing can only be saved on
// one, and a saved pairing is a suggestion that touches no task.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { HarnessHub, STARTERS } = require('../src/harness/desktop');
const { TYPES } = require('../src/harness/events');

function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-crew-'));
  const h = new Harness(dir);
  const r = new Runner(h);
  t.after(() => { if (h.db.isOpen) { r.close(); h.close(); } fs.rmSync(dir, { recursive: true, force: true }); });
  const project = h.createProject({ name: 'Garden' });
  const agent = (name, profession, script) => h.createAgent({ name, profession, provider: { kind: 'scripted', script: Array.isArray(script) ? script : [{ say: script }] } });
  return { dir, h, r, project, agent };
}
const settle = async (r) => { for (let i = 0; i < 6; i++) { await r.idle(); await new Promise(res => setImmediate(res)); } };

test('the starter crew is June the archivist, Kit the engineer and Moss the reviewer', (t) => {
  assert.deepEqual(STARTERS.map(s => [s.name, s.profession]), [['June', 'Archivist'], ['Kit', 'Engineer'], ['Moss', 'Sentinel']]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-crew-hub-'));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(dir, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root: dir, paused: false }));
  // A world that already has an agent called Kit keeps it: the name is skipped, never renamed.
  const mine = api.harnessAgentCreate({ name: 'kit', profession: 'Oracle', provider: { kind: 'scripted' } });
  const made = api.harnessStarter({ kind: 'scripted' });
  assert.deepEqual(made.map(a => a.name), ['June', 'Moss']);
  assert.deepEqual(api.harnessState().agents.map(a => [a.name, a.profession]), [['kit', 'Oracle'], ['June', 'Archivist'], ['Moss', 'Sentinel']]);
  assert.equal(api.harnessState().agents[0].id, mine.id);
  assert.deepEqual(api.harnessCrew(), { reviews: [], pairings: [] });
  assert.deepEqual(api.harnessState().pairings, []);
});

test('a review that follows a finished task is a completed review between the two agents', async (t) => {
  const { h, r, project, agent } = world(t);
  const june = agent('June', 'Archivist', 'Report: filed the directories'), moss = agent('Moss', 'Sentinel', 'Read it. Looks right.');
  const kit = agent('Kit', 'Engineer', 'Built it');
  r.start();
  assert.deepEqual(h.crew.reviews(), []);
  assert.throws(() => h.crew.savePairing({ a: june.id, b: moss.id }), /after one of the two has completed a review/);

  const w = h.automation.fromTemplate({ templateId: 'review-on-done', projectId: project.id, agentId: moss.id });
  h.automation.update(w.id, { enabled: true });
  const work = h.createTask({ projectId: project.id, agentId: june.id, title: 'File the directories', goal: 'File them' });
  await settle(r);
  const run = h.automation.run(h.automation.runs()[0].id);
  assert.equal(run.status, 'done');
  // The run records the task whose finish started it.
  const started = h.events.list({ taskId: work.id }).filter(e => e.type === 'workflow.run');
  assert.deepEqual(started.map(e => [e.data.runId, e.data.status, e.agentId]), [[run.id, 'running', june.id]]);

  const reviews = h.crew.reviews();
  assert.equal(reviews.length, 1);
  const [a, b] = [june.id, moss.id].sort();
  assert.deepEqual([reviews[0].a, reviews[0].b, reviews[0].author.name, reviews[0].reviewer.name, reviews[0].work.title, reviews[0].count],
    [a, b, 'June', 'Moss', 'File the directories', 1]);
  assert.equal(reviews[0].review.taskId, run.steps[0].taskId);
  assert.match(reviews[0].via, /workflow “Review finished work”/);
  // Kit has no review with anyone, and an agent cannot be paired with itself.
  assert.throws(() => h.crew.savePairing({ a: june.id, b: kit.id }), /after one of the two has completed a review/);
  assert.throws(() => h.crew.savePairing({ a: june.id, b: june.id }), /two different agents/);
  assert.throws(() => h.crew.savePairing({ a: june.id, b: 'nobody' }), /No such agent/);
  assert.throws(() => h.crew.savePairing({ a: june.id, b: moss.id, start: true }), /Name the two agents/);
  assert.throws(() => h.crew.removePairing({ a: june.id, b: moss.id }), /not saved/);
});

test('a saved pairing is a suggestion kept with the harness: it changes no task and can be removed', async (t) => {
  const { dir, h, r, project, agent } = world(t);
  const june = agent('June', 'Archivist', 'Report: filed'), moss = agent('Moss', 'Sentinel', 'Read it.');
  r.start();
  const w = h.automation.fromTemplate({ templateId: 'review-on-done', projectId: project.id, agentId: moss.id });
  h.automation.update(w.id, { enabled: true });
  h.createTask({ projectId: project.id, agentId: june.id, title: 'File it', goal: 'File it' });
  await settle(r);
  h.automation.update(w.id, { enabled: false });

  const before = { tasks: h.tasks().map(x => [x.id, x.status, x.agentId]), runs: h.automation.runs().length, approvals: h.approvals().length };
  const saved = h.crew.savePairing({ a: moss.id, b: june.id });
  assert.deepEqual(saved.names.slice().sort(), ['June', 'Moss']);
  assert.deepEqual([saved.authorName, saved.reviewerName, saved.title], ['June', 'Moss', h.crew.reviews()[0].review.title]);
  assert.deepEqual(h.crew.partners(june.id), [{ id: moss.id, name: 'Moss' }]);
  assert.deepEqual(h.crew.partners(moss.id), [{ id: june.id, name: 'June' }]);
  assert.deepEqual(h.state().pairings.map(p => p.names.slice().sort()), [['June', 'Moss']]);
  // Saving again is the same pairing, not a second one.
  h.crew.savePairing({ a: june.id, b: moss.id });
  assert.equal(h.crew.pairings().length, 1);
  assert.deepEqual(h.events.list({ limit: 1000 }).filter(e => e.type === 'crew.pairing').map(e => e.data.status), ['saved']);
  assert.deepEqual(Object.keys(TYPES['crew.pairing']), ['a', 'b', 'status']);
  // Nothing was queued, started, approved or reassigned by the suggestion.
  assert.deepEqual({ tasks: h.tasks().map(x => [x.id, x.status, x.agentId]), runs: h.automation.runs().length, approvals: h.approvals().length }, before);
  // A new task for June still runs at once, pairing or not.
  const next = h.createTask({ projectId: project.id, agentId: june.id, title: 'Next', goal: 'Next' });
  await settle(r);
  assert.equal(h.task(next.id).status, 'done');

  // The suggestion is in the harness database, so it survives a restart and travels with a backup.
  r.close(); h.close();
  const again = new Harness(dir);
  t.after(() => { if (again.db.isOpen) again.close(); });
  assert.deepEqual(again.crew.pairings().map(p => p.key), [saved.key]);
  again.crew.removePairing({ a: june.id, b: moss.id });
  assert.deepEqual(again.crew.pairings(), []);
  assert.equal(again.get("SELECT COUNT(*) n FROM settings WHERE key='crew.pairings'").n, 0);
  assert.deepEqual(again.events.list({ limit: 1000 }).filter(e => e.type === 'crew.pairing').map(e => e.data.status), ['saved', 'removed']);
  assert.equal(again.crew.reviews().length, 1, 'the review record itself is untouched');
});

test('review stations inside a workflow and hand-offs titled as reviews count; other hand-offs do not', async (t) => {
  const { h, r, project, agent } = world(t);
  const kit = agent('Kit', 'Engineer', 'Built the platform'), moss = agent('Moss', 'Sentinel', 'APPROVE');
  const june = agent('June', 'Archivist', [
    { say: 'Asking for a review.', tool: { name: 'delegate', arguments: { agent: 'Kit', title: 'Review the index', goal: 'Read the index and say what is wrong.' } } },
    { say: 'Asking for a summary.', tool: { name: 'delegate', arguments: { agent: 'Moss', title: 'Summarise the index', goal: 'Two lines.' } } },
    { say: 'Done with both.' },
  ]);
  r.start();
  // Build (Kit) -> gate -> review (Moss): the review reaches back through the gate to the build.
  const w = h.automation.create({ name: 'Build and review', projectId: project.id, steps: [
    { id: 'build', kind: 'agent', agentId: kit.id, goal: 'Build it' },
    { id: 'gate', kind: 'condition', after: ['build'], step: 'build', test: 'succeeded' },
    { id: 'look', kind: 'agent', title: 'Review the build', agentId: moss.id, after: ['gate'], when: { step: 'gate', is: 'yes' }, goal: 'Review {{steps.build}}' },
    { id: 'notes', kind: 'agent', title: 'Release notes', agentId: moss.id, after: ['build'], goal: 'Write notes for {{steps.build}}' },
  ] });
  h.automation.start(w.id);
  await settle(r);
  assert.equal(h.automation.run(h.automation.runs()[0].id).status, 'done');
  let reviews = h.crew.reviews();
  assert.deepEqual(reviews.map(x => [x.author.name, x.reviewer.name, x.review.title, x.count]), [['Kit', 'Moss', 'Build and review · Review the build', 1]]);

  h.createTask({ projectId: project.id, agentId: june.id, title: 'Index', goal: 'Index the directories' });
  await settle(r);
  reviews = h.crew.reviews();
  assert.deepEqual(reviews.map(x => [x.author.name, x.reviewer.name, x.via]).sort(), [['June', 'Kit', 'a hand-off'], ['Kit', 'Moss', 'workflow “Build and review”']]);
  // June and Moss only shared a summary, so there is nothing to pair on.
  assert.throws(() => h.crew.savePairing({ a: june.id, b: moss.id }), /after one of the two has completed a review/);
  assert.equal(h.crew.savePairing({ a: june.id, b: kit.id }).reviewerName, 'Kit');
});
