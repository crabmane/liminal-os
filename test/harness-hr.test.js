'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { HarnessHub } = require('../src/harness/desktop');
const { openHarnessDb, MIGRATIONS } = require('../src/harness/db');

function fixture(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-hr-'));
  const hub = new HarnessHub(options);
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'a', root, paused: true }));
  const { harness: h, runner } = hub.open('a', root, { paused: true });
  const lead = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  const projectId = h.createProject({ name: 'Library' }).id;
  const hire = () => api.harnessHire({ leadId: lead.id, name: 'Ren', profession: 'Oracle' });
  const task = { projectId, title: 'Check the shelves', goal: 'Report the result' };
  return { root, hub, api, h, runner, lead, hire, task };
}

test('schema 8 agents stay independent. Hiring is scoped, atomic, typed and grants no extra access', t => {
  const { root, hub, api, h, lead, hire } = fixture(t);
  const d = h.createDepartment({ name: 'Archive' });
  h.assignDepartment(lead.id, d.id);
  assert.throws(() => api.harnessReviewFiring(lead.id), /only fire sub-agents/);
  const input = { name: 'Ren', leadId: lead.id, profession: 'Oracle' };
  assert.throws(() => api.harnessHire({ ...input, provider: { kind: 'scripted' } }), /lead/);
  assert.throws(() => api.harnessHire({ ...input, profession: 'missing' }), /profession/);
  assert.throws(() => api.harnessHire({ ...input, leadId: 'elsewhere' }), /No such/);
  const a = hire();
  assert.equal(a.leadId, lead.id);
  assert.equal(a.departmentId, null);
  assert.equal(a.providerLabel, 'scripted (not AI)');
  assert.equal(h.tasks().length, 0);
  assert.throws(hire, /already exists/);
  assert.throws(() => api.harnessHire({ ...input, leadId: a.id, name: 'Junior' }), /hiring lead/);
  assert.match(h.systemPrompt(lead, { name: 'Lab' }), /Ren \(Oracle\)/);
  const db = openHarnessDb(path.join(root, 'old.db'), { migrations: MIGRATIONS.slice(0, 8) });
  db.prepare('INSERT INTO agents VALUES(?,?,?,?,?,?,?,?,?)').run('old','Sol','Engineer',JSON.stringify(lead.provider),'{}','idle',1,1,null);
  db.close();
  const reopened = openHarnessDb(path.join(root, 'old.db'));
  assert.equal(reopened.prepare('SELECT lead_id FROM agents WHERE fired_at IS NULL').get().lead_id, null);
  reopened.close();
  const other = hub.actions(() => ({ id: 'b', root: path.join(root, 'other'), paused: true }));
  assert.throws(() => other.harnessFire(api.harnessReviewFiring(a.id)), /No such agent/);
  assert.equal(h.events.list().filter(e => e.type === 'hr.hired').length, 1);
});

test('dismissal checks the reviewed work, retains attribution and tokens after restart, and rehire never replays work', t => {
  const { api, h, hub, hire, lead, task } = fixture(t);
  const a = hire(), input = { ...task, agentId: a.id };
  const first = h.createTask(input);
  h.addUsage(first.id, { steps: 1, tokensIn: 115, tokensOut: 32 });
  h.finish(first.id, 'done', { result: 'All accounted for' });
  const stale = api.harnessReviewFiring(a.id);
  const queued = h.createTask(input);
  assert.throws(() => api.harnessFire(stale), /changed/);
  assert.equal(h.task(queued.id).status, 'queued');
  const review = api.harnessReviewFiring(a.id);
  assert.deepEqual(review.tasks.map(t => t.id), [queued.id]);
  api.harnessFire(structuredClone(review));
  assert.deepEqual(h.agents().map(a => a.name), ['Atlas']);
  assert.doesNotMatch(h.systemPrompt(lead, { name: 'Lab' }), /Ren/);
  assert.throws(() => h.createTask(input), /no longer/);
  assert.throws(() => h.updateAgent(a.id, { name: 'Ghost' }), /no longer/);
  assert.throws(() => api.harnessFire(review), /no longer/);
  hub.close('a');
  const state = api.harnessState();
  assert.equal(state.formerAgents[0].id, a.id);
  assert.equal(api.harnessTask(first.id).task.result, 'All accounted for');
  assert.equal(api.harnessTask(queued.id).task.status, 'cancelled');
  assert.equal(api.harnessUsage().agents[a.id].tokensIn, 115);
  const former = state.formerAgents[0];
  assert.throws(() => api.harnessRehire(a.id, 1), /current/);
  assert.equal(api.harnessRehire(a.id, former.employmentVersion).id, a.id);
  assert.throws(() => api.harnessFire(stale), /changed/);
  assert.equal(api.harnessTask(queued.id).task.status, 'cancelled');
  assert.equal(api.harnessState().agents.length, 2);
  assert.deepEqual(api.harnessEvents().filter(e => e.type.startsWith('hr.')).map(e => e.type), ['hr.hired','hr.fired','hr.hired']);
});

test('a new child task invalidates dismissal and other agents see only affected work cancelled', t => {
  const { api, h, lead, hire, task } = fixture(t);
  const a = hire();
  const own = h.createTask({ ...task, agentId: a.id });
  const untouched = h.createTask({ ...task, agentId: lead.id });
  const first = api.harnessReviewFiring(a.id);
  const sub = h.createTask({ ...task, agentId: lead.id, parentId: own.id, title: 'Proofread' });
  assert.throws(() => api.harnessFire(first), /changed/);
  const review = api.harnessReviewFiring(a.id);
  assert.deepEqual(review.tasks.map(t => [t.owner, t.title]), [['Ren', task.title], ['Atlas', 'Proofread']]);
  api.harnessFire(review);
  assert.equal(h.task(sub.id).status, 'cancelled');
  assert.equal(h.task(own.id).status, 'cancelled');
  assert.equal(h.task(untouched.id).status, 'queued');
});

test('firing during delegated approval voids the write, wakes the caller and refuses a second hand-off', async t => {
  const { api, h, runner, hire, lead, task } = fixture(t);
  const a = hire();
  const handoff = { tool: { name: 'delegate', arguments: { agent: 'Ren', title: 'Audit', goal: 'Review' } } };
  h.updateAgent(lead.id, { provider: { kind: 'scripted', script: [handoff, handoff, { say: 'Returned to caller' }] } });
  const parent = h.createTask({ ...task, agentId: lead.id });
  runner.resume();
  await runner.idle();
  assert.equal(h.task(parent.id).status, 'waiting');
  const pending = h.approvals()[0];
  assert.equal(pending.agentId, a.id);
  const review = api.harnessReviewFiring(a.id);
  assert.equal(review.tasks[0].approval, pending.id);
  api.harnessFire(review);
  await runner.idle();
  assert.equal(h.approval(pending.id).status, 'void');
  assert.equal(h.task(pending.taskId).status, 'cancelled');
  assert.equal(h.task(parent.id).status, 'done');
  const replies = h.messages(parent.id).filter(m => m.role === 'tool');
  assert.match(replies[0].content, /cancelled/);
  assert.match(replies[1].content, /no agent named/);
  assert.equal(fs.existsSync(path.join(h.project(task.projectId).workspace, 'colony-log.md')), false);
});

test('dismissal stops an in-flight model call and leaves unrelated agents available', async t => {
  let signal;
  const { api, h, runner, lead, hire, task } = fixture(t, { chat: (_, request) => new Promise((_, reject) => {
    signal = request.signal;
    signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true });
  }) });
  h.updateAgent(lead.id, { provider: { kind: 'ollama', model: 'local-test' } });
  const a = hire();
  const job = h.createTask({ ...task, agentId: a.id });
  runner.resume();
  assert.equal(signal.aborted, false);
  api.harnessFire(api.harnessReviewFiring(a.id));
  await runner.idle();
  assert.equal(signal.aborted, true);
  assert.equal(h.task(job.id).status, 'cancelled');
  assert.equal(h.activeAgent(lead.id).state, 'idle');
});

test('a saved workflow is parked, its current run is cancelled, and a manual restart cannot run an earlier step', t => {
  const { api, h, hire, task } = fixture(t);
  const a = hire();
  const def = { projectId: task.projectId, name: 'Index the stacks', steps: [
    { kind: 'approval', id: 'check', prompt: 'Start?' },
    { kind: 'agent', id: 'index', agentId: a.id, after: ['check'], goal: 'Index' },
  ] };
  const w = h.automation.create(def), r = h.automation.start(w.id);
  const review = api.harnessReviewFiring(a.id);
  assert.equal(review.runs[0].id, r.id);
  api.harnessFire(review);
  assert.equal(h.automation.run(r.id).status, 'cancelled');
  assert.equal(h.automation.get(w.id).enabled, false);
  assert.throws(() => h.automation.start(w.id), /no longer/);
  assert.throws(() => h.automation.create(def), /agent/i);
  api.harnessRehire(a.id, h.agent(a.id).employmentVersion);
  assert.equal(h.automation.get(w.id).enabled, false);
});

test('a selected descriptive class is atomic with hiring, including failed class writes', t => {
  const { api, h, lead } = fixture(t);
  const before = h.events.list().length;
  const run = h.run;
  h.run = function(sql, ...args) {
    if (sql.startsWith('UPDATE agents SET class_id=')) throw Error('class write failed');
    return run.call(this, sql, ...args);
  };
  try {
    assert.throws(() => api.harnessHire({leadId:lead.id,name:'Rollback',profession:'Engineer',classId:'software-engineer'}), /class write failed/);
  } finally { h.run = run; }
  assert.equal(h.agents().length, 1);
  assert.equal(h.events.list().length, before);
  assert.equal(h.tasks().length, 0);
  const a = api.harnessHire({leadId:lead.id,name:'Rollback',profession:'Engineer',classId:'software-engineer'});
  assert.equal(api.harnessClasses().members.find(m=>m.agentId===a.id).classId, 'software-engineer');
  assert.equal(h.events.list().filter(e=>e.type==='hr.hired').length,1);
});
