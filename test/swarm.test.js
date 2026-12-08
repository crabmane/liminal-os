// Agent swarms: one request fanned out to role agents running as brokered tasks, side by side up to the
// concurrency setting, then combined by a coordinator. A fake runner stands in for Claude Code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');

const out = (obj) => ({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify(obj), usage: { input_tokens: 10, output_tokens: 5 } });
const answer = (text) => out({ action: 'answer', text });

function setup(brain, dataBase) {
  const base = dataBase ?? fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-swarm-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, 'README.md'), '# Demo');
  const seen = [];
  let k;
  let peak = 0;
  const runCli = async ({ input }) => { seen.push(input); peak = Math.max(peak, k.tasks.running.size); return brain(input); };
  k = new Kernel({ dataDir: path.join(base, 'data'), runCli, findCli: () => 'C:/fake/claude.exe' });
  const p = k.listProjects().find((x) => x.path === proj) ?? k.addProject(proj);
  const settle = async () => { for (let i = 0; i < 40 && k.tasks.running.size; i++) await k.tasks.drain(); };
  return { k, p, seen, base, settle, peak: () => peak, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}

const brain = (input) => {
  if (input.includes('You coordinate a swarm')) return answer('Combined: the README is the only file; a test is waiting for approval.');
  if (input.includes('You are the implementer')) {
    return input.includes('You called') ? answer('Wrote NOTES.md, waiting for approval.') : out({ action: 'tool', tool: 'fs_write', input: { path: 'NOTES.md', content: 'hello' } });
  }
  if (input.includes('You are the researcher')) return answer('Found README.md only.');
  if (input.includes('You are the reviewer')) return answer('No risky spots.');
  return answer('?');
};

test('a swarm runs its roles as separate agents, at most the concurrency limit at once, then combines them', async () => {
  const { k, p, seen, settle, peak, done } = setup(brain);
  const s = k.swarms.start({ projectId: p.id, request: 'Add notes to the project', roles: ['researcher', 'implementer', 'reviewer'] });
  assert.equal(s.status, 'running');
  assert.deepEqual(s.members.map((m) => m.name), ['Researcher', 'Implementer', 'Reviewer']);
  await settle();
  const tasks = s.members.map((m) => k.tasks.list().find((t) => t.id === m.taskId));
  assert.deepEqual(tasks.map((t) => [t.kind, t.agent_name]), [['agent', 'Researcher'], ['agent', 'Implementer'], ['agent', 'Reviewer']]);
  assert.ok(peak() <= k.getSetting('maxConcurrentTasks'), `ran ${peak()} at once`);
  const final = k.swarms.get(s.id);
  assert.equal(final.status, 'done', final.error);
  assert.deepEqual(final.members.map((m) => m.status), ['done', 'waiting_approval', 'done']);
  assert.equal(final.answer, 'Combined: the README is the only file; a test is waiting for approval.');
  const coord = k.tasks.get(final.coordinator.taskId);
  assert.equal(k.tasks.list().find((t) => t.id === coord.id).agent_name, 'Claude');
  for (const m of final.members) assert.ok(coord.started_at >= k.tasks.get(m.taskId).finished_at || m.status === 'waiting_approval', 'coordinator starts after every member ended');
  const goal = coord.options.goal;
  assert.match(goal, /Found README\.md only\./);
  assert.match(goal, /Implementer \(waiting approval; changes waiting for approval #\d+\)/);
  assert.match(goal, /No risky spots\./);
  assert.ok(seen.some((i) => i.includes('You are the reviewer in a swarm of 3 Claude agents') && i.includes('the others: researcher, implementer')));
  assert.deepEqual(k.tasks.listAgents().map((a) => a.name), ['Inspector', 'Claude', 'Researcher', 'Implementer', 'Reviewer', 'Tester']);
  // Deciding the waiting change later is reflected without reopening the swarm.
  const ap = k.broker.listApprovals().find((a) => a.task_id === final.members[1].taskId);
  await k.broker.decideApproval(ap.id, true);
  await settle();
  assert.equal(k.swarms.get(s.id).members[1].status, 'done');
  assert.equal(k.swarms.get(s.id).status, 'done');
  assert.deepEqual(k.swarms.list(p.id).map((x) => x.id), [s.id]);
  done();
});

test('bad input is refused; a swarm whose agents all fail ends failed without a coordinator', async () => {
  const { k, p, settle, done } = setup(() => ({ is_error: true, subtype: 'error', result: 'boom' }));
  assert.throws(() => k.swarms.start({ projectId: p.id, request: 'x', roles: ['researcher'] }), /at least two roles/);
  assert.throws(() => k.swarms.start({ projectId: p.id, request: 'x', roles: ['researcher', 'wizard'] }), /at least two roles/);
  assert.throws(() => k.swarms.start({ projectId: p.id, request: '  ', roles: ['researcher', 'reviewer'] }), /Describe what/);
  assert.throws(() => k.swarms.start({ projectId: p.id, request: 'y'.repeat(4001), roles: ['researcher', 'reviewer'] }), /up to 4000/);
  assert.throws(() => k.swarms.start({ projectId: 999, request: 'x', roles: ['researcher', 'reviewer'] }));
  assert.equal(k.db.prepare('SELECT COUNT(*) AS n FROM swarms').get().n, 0);
  const s = k.swarms.start({ projectId: p.id, request: 'Look around', roles: ['researcher', 'reviewer'] });
  await settle();
  const final = k.swarms.get(s.id);
  assert.equal(final.status, 'failed');
  assert.match(final.error, /No agent finished: Researcher failed, Reviewer failed/);
  assert.equal(final.coordinator, null);
  done();
});

test('cancelling a swarm stops its agents, and a swarm cut off by a restart does not hang', async () => {
  const { k, p, base, done } = setup(() => new Promise(() => {})); // never answers
  const s = k.swarms.start({ projectId: p.id, request: 'Slow work', roles: ['researcher', 'reviewer', 'tester'] });
  assert.deepEqual(k.swarms.get(s.id).members.map((m) => m.status), ['running', 'running', 'queued']);
  k.swarms.cancel(s.id);
  assert.equal(k.swarms.get(s.id).status, 'cancelled');
  assert.equal(k.swarms.get(s.id).members[2].status, 'cancelled');
  assert.throws(() => k.swarms.cancel(s.id), /already cancelled/);
  k.tasks.running.clear(); // the cancelled agents never return in this fake; free their slots
  const t = k.swarms.start({ projectId: p.id, request: 'More slow work', roles: ['researcher', 'reviewer'] });
  assert.deepEqual(k.swarms.get(t.id).members.map((m) => m.status), ['running', 'running']);
  k.tasks.running.clear();
  k.close();
  // The app restarts while two members of t are mid-run: they are interrupted, and the swarm ends.
  const again = setup(() => answer('late'), base);
  const after = again.k.swarms.get(t.id);
  assert.deepEqual(after.members.map((m) => m.status), ['interrupted', 'interrupted']);
  assert.equal(after.status, 'failed');
  again.done();
  void done;
});
