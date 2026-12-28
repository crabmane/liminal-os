'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { Harness } = require('../src/harness'), { Runner } = require('../src/harness/runner');
const { stationApi, FILE } = require('../src/desktop/station-api');
const { letter } = require('../src/core/station-board');
const { tempDir } = require('./tempdir');

// The clock starts at the real time because the harness stamps its own events with it.
function world(t, options = {}) {
  const root = tempDir('station-'), h = new Harness(path.join(root, 'harness')), r = new Runner(h);
  t.after(() => { r.close(); h.close(); });
  const shown = [], w = { id: 'world', root, harness: h, runner: r };
  const build = (more = {}) => stationApi({ world: () => w, notify: (n, done) => shown.push({ ...n, done }), ...options, ...more });
  const project = h.createProject({ name: 'Garden' });
  const agent = (name) => h.createAgent({ name, profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  return { root, h, r, w, shown, build, project, agent, file: path.join(root, FILE) };
}
const passed = (h, check = 'test') => h.events.append('check.run', { runId: 'r', check, project: 'Garden', status: 'passed', by: 'user', exitCode: 0 });

test('a quest finishes only on a matching event recorded after it was put up, and keeps that event as its evidence', (t) => {
  const { h, w, build, file } = world(t), s = build().actions;
  passed(h);
  s.stationQuestAdd({ title: 'Green tests', kind: 'check', subject: 'test' });
  assert.equal(s.stationState().quests[0].status, 'open', 'an event from before the quest counts for nothing');
  passed(h, 'lint');
  h.events.append('check.run', { runId: 'r', check: 'test', project: 'Garden', status: 'failed', by: 'user', exitCode: 1 });
  assert.equal(s.stationState().quests[0].status, 'open', 'another check or a failed one does not finish it');
  const event = passed(h);
  const [quest] = s.stationState().quests;
  assert.equal(quest.status, 'complete');
  assert.deepEqual([quest.evidence.subject, quest.evidence.at, quest.evidence.ref], ['test', event.at, `event ${event.id}`]);
  // Reading alone writes nothing; the next change keeps it, and a new start of the app still knows.
  s.stationQuestAdd({ title: 'Any commit', kind: 'commit' });
  const again = build().actions.stationState();
  assert.deepEqual(again.quests.map((q) => [q.title, q.status]), [['Green tests', 'complete'], ['Any commit', 'open']]);
  assert.deepEqual(again.quests[0].evidence, quest.evidence);
  assert.throws(() => s.stationQuestRemove(quest.id, 'Any commit'), /no longer on the board/);
  s.stationQuestRemove(quest.id, 'Green tests');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).quests.map((q) => q.title), ['Any commit']);
  assert.throws(() => s.stationQuestAdd({ title: 'x', kind: 'toString' }), /Choose what finishes/);
  assert.throws(() => s.stationQuestAdd({ title: 'two\nlines', kind: 'check' }), /on one line/);
  assert.equal(w.harness.get("SELECT COUNT(*) AS n FROM events WHERE type LIKE 'station%'").n, 0, 'the board writes nothing to the record');
});

test('a scripted demo task finishes no quest and keeps nobody company, but its unfinished tasks are counted', async (t) => {
  const { h, r, build, project, agent } = world(t), s = build().actions, june = agent('June');
  s.stationQuestAdd({ title: 'June delivers', kind: 'task', subject: 'June' });
  s.stationFocusStart('Read the plan');
  h.createTask({ agentId: june.id, projectId: project.id, title: 'File it', goal: 'File it.' });
  assert.deepEqual(s.stationState().boss, { hp: 1, state: 'standing', openQuests: 1 });
  r.start();
  for (let i = 0; i < 6; i++) { await r.idle(); await new Promise((ok) => setImmediate(ok)); }
  assert.equal(h.get('SELECT status FROM tasks').status, 'done');
  let state = s.stationState();
  assert.equal(state.quests[0].status, 'open');
  assert.deepEqual(state.boss, { hp: 0, state: 'defeated', openQuests: 1 });
  assert.deepEqual(state.focus.sessions[0].witnesses, []);
  // The same events from a task that was not scripted do count.
  h.events.append('step.tool', { seq: 1, callId: 'c', tool: 'read_file', risk: 'read', outcome: 'ok', summary: 'plan.md' }, { agentId: june.id, taskId: 'real' });
  h.events.append('task.state', { status: 'done' }, { agentId: june.id, taskId: 'real' });
  state = s.stationState();
  assert.equal(state.quests[0].status, 'complete');
  assert.deepEqual(state.focus.sessions[0].witnesses, ['June']);
});

test('a focus session runs one at a time, ends with the person’s own answer and counts no later step', (t) => {
  const { h, build, agent } = world(t), s = build().actions, june = agent('June');
  assert.throws(() => s.stationFocusEnd(true), /No focus session is running/);
  s.stationFocusStart('Write the notes');
  assert.throws(() => s.stationFocusStart('Another'), /already running/);
  assert.throws(() => s.stationFocusEnd('yes'), /Say whether you met the goal/);
  s.stationFocusEnd(null);
  h.events.append('step.tool', { seq: 1, callId: 'c', tool: 'read_file', risk: 'read', outcome: 'ok', summary: 'x' }, { agentId: june.id, taskId: 'real' });
  const { sessions: [one], summary } = build().actions.stationState().focus;
  assert.equal(one.outcome, 'unknown');
  assert.deepEqual(one.witnesses, []);
  assert.deepEqual([summary.total, summary.active, summary.unknownOutcome], [1, 0, 1]);
});

test('the Black Box shows real exit codes, hides keys and says when there was no exit code', async (t) => {
  const { h, build, project, agent } = world(t), s = build().actions, june = agent('June');
  assert.equal(s.stationState().box.summary.total, 0);
  const check = h.dev.saveCheck(null, { projectId: project.id, name: 'ends-in-3', program: 'node', args: ['-e', 'process.exit(3)'] });
  await new Promise((onDone) => h.dev.startCheck(check.id, { onDone }));
  h.events.append('step.tool', { seq: 1, callId: 'c', tool: 'read_file', risk: 'read', outcome: 'refused', summary: 'api_key=sk-abcdefghijklmnopqrstuvwxyz123456' }, { agentId: june.id, taskId: 'real' });
  const { entries, summary } = s.stationState().box;
  assert.deepEqual([summary.total, summary.success, summary.failure, summary.unknown], [2, 0, 1, 1]);
  const run = entries.find((e) => e.session === 'Check ends-in-3'), step = entries.find((e) => e.session === 'June');
  assert.deepEqual([run.exitCode, run.outcome, run.said], [3, 'failure', 'failed']);
  assert.deepEqual([step.exitCode, step.outcome, step.said], [null, 'unknown', 'refused']);
  assert.ok(!JSON.stringify(entries).includes('sk-abcdefghijklmnopqrstuvwxyz123456'));
  const hit = s.stationState('process.exit').box;
  assert.deepEqual([hit.found, hit.entries.length], [1, 1]);
  assert.equal(s.stationState('nothing like this').box.found, 0);
});

test('the Activity Map counts the last day, and a place that records nothing is unknown, not quiet', (t) => {
  let now = Date.now();
  const { h, build } = world(t, { now: () => now }), s = build().actions;
  passed(h); passed(h); // and the project itself was recorded once
  const zones = () => Object.fromEntries(s.stationState().heat.zones.map((z) => [z.zone, z]));
  now = Date.now();
  assert.deepEqual([zones().lab.count, zones().lab.intensity, zones().automation.count, zones().automation.state], [3, 1, 0, 'measured']);
  assert.deepEqual([zones().radio.count, zones().radio.state], [null, 'unknown']);
  now += 2 * 86400000;
  assert.equal(zones().lab.count, 0);
});

test('Mall Hours calls a schedule open only while this app runs it, and an unheard worker unknown', (t) => {
  const { h, r, w, build, project, agent } = world(t), moss = agent('Moss');
  const flow = h.automation.fromTemplate({ templateId: 'review-on-done', projectId: project.id, agentId: moss.id });
  h.automation.update(flow.id, { enabled: true, trigger: null, schedule: { every: 30 } });
  const workers = [{ id: 'a', name: 'Attic Pi', onlineSince: null, lastSeenAt: null }, { id: 'b', name: 'Barn Pi', onlineSince: null, lastSeenAt: Date.now() - 3600000 },
    { id: 'c', name: 'Cellar Pi', onlineSince: Date.now(), lastSeenAt: Date.now() }, { id: 'd', name: 'Gone Pi', revokedAt: 1, onlineSince: null, lastSeenAt: null }];
  w.harness.workers.list = () => workers;
  const state = () => Object.fromEntries(build().actions.stationState().hours.map((p) => [p.label, p]));
  assert.equal(state()[flow.name].state, 'unknown', 'this app is not the one running the world');
  r.start();
  const open = state();
  assert.equal(open[flow.name].state, 'open');
  assert.ok(open[flow.name].nextAt > Date.now());
  assert.deepEqual([open['Attic Pi'].state, open['Barn Pi'].state, open['Cellar Pi'].state, open['Gone Pi']], ['unknown', 'stale', 'open', undefined]);
  r.stopAll();
  assert.deepEqual([state()[flow.name].state, state()[flow.name].nextAt], ['closed', null]);
});

test('a notice needs the person’s choice, an unwatched window and ten quiet seconds, and its receipt is the computer’s answer', (t) => {
  let now = 1000000, away = true;
  const { h, w, shown, build, agent } = world(t, { now: () => now, away: () => away }), api = build(), s = api.actions, june = agent('June');
  h.events.on((event) => api.hear(w, event));
  const finish = () => h.events.append('task.state', { status: 'done', reason: 'Secret plan' }, { agentId: june.id, taskId: 'real' });
  assert.throws(() => s.stationNoticeTest(), /Turn a kind of notice on first/);
  finish();
  assert.equal(shown.length, 0, 'everything is off at first');
  s.stationNotices('finished', true);
  away = false; finish();
  assert.equal(shown.length, 0, 'nothing pops up over a window in use');
  away = true; finish(); finish();
  assert.deepEqual(shown.map((n) => n.body), ['June finished a task.']);
  assert.ok(!JSON.stringify(shown).includes('Secret plan'));
  let post = s.stationState().post;
  assert.deepEqual([post.messages[0].status, post.held], ['queued', 1]);
  shown[0].done(true);
  assert.equal(s.stationState().post.messages[0].status, 'delivered');
  now += 10000; finish();
  shown[1].done(false, 'No notice service.');
  post = s.stationState().post;
  assert.deepEqual([post.messages[0].status, post.why], ['failed', 'No notice service.']);
  assert.ok(build().actions.stationState().post.topics.find((x) => x.id === 'finished').on, 'the choice is kept');
  s.stationNotices('finished', false);
  now += 10000; finish();
  assert.equal(shown.length, 2);
  assert.throws(() => s.stationNotices('constructor', true), /Choose a kind of notice/);
});

test('a notice that cannot be made never disturbs the work, and unrelated events write none', (t) => {
  const { h, w, build, agent } = world(t, { notify: () => { throw Error('no desktop'); } }), api = build(), june = agent('June');
  api.actions.stationNotices('trouble', true);
  h.events.on((event) => api.hear(w, event));
  h.events.append('task.state', { status: 'failed' }, { agentId: june.id, taskId: 'real' });
  assert.equal(api.actions.stationState().post.messages[0].status, 'failed');
  for (const [type, data] of [['task.state', { status: 'running' }], ['check.run', { status: 'passed' }], ['step.tool', { summary: 'x' }]]) assert.equal(letter({ type, data }, () => null), null);
  assert.deepEqual(letter({ type: 'approval.requested', data: { tool: 'write_file' } }, () => null), { topic: 'approvals', body: 'A crew member is waiting for your answer.' });
});

test('a damaged file is left exactly as it is, and the board says so instead of starting over', (t) => {
  const { build, file } = world(t);
  for (const bytes of ['{"version":1', '{"version":2,"quests":[],"focus":[],"topics":[]}', '{"version":1,"quests":[{"id":1}],"focus":[],"topics":[]}', '{"version":1,"quests":[],"focus":[],"topics":["constructor"]}']) {
    fs.writeFileSync(file, bytes);
    const s = build().actions;
    assert.match(s.stationState().problem, /could not be read/);
    assert.throws(() => s.stationQuestAdd({ title: 'New', kind: 'check' }), /could not be read/);
    assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  }
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter((n) => n.includes('.tmp')), []);
});

test('the panel writes unknown and failure out in words', async () => {
  const p = await import('../src/ui/station-panel.mjs');
  assert.equal(p.bossLine({ hp: null, state: 'unknown' }), 'Backlog: unknown.');
  assert.match(p.zoneLine({ label: 'Dream Radio', count: null, state: 'unknown' }), /unknown, this place records no events/);
  assert.match(p.hoursLine({ label: 'Attic Pi', state: 'unknown', source: null, nextAt: null }), /Unknown · never heard from/);
  assert.match(p.noticeLine({ at: 0, body: 'x', status: 'failed' }), /did not show it/);
  assert.match(p.commandLine({ at: 0, session: 'June', command: 'read_file', exitCode: null, said: 'refused' }), /recorded as refused, no exit code/);
  assert.match(p.focusLine({ goal: 'g', host: 'You', startedAt: 0, endedAt: 1, outcome: 'unknown', checkIns: [] }), /result not known · no crew step was recorded/);
});
