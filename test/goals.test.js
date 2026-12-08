// Goals: planning into dependent steps, verification with evidence, blocking and replanning.
// A fake Claude Code runner answers by looking at what each task asks for.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');
const { validateSteps } = require('../src/kernel/goals');

const out = (obj) => ({ is_error: false, subtype: 'success', result: JSON.stringify(obj), usage: { input_tokens: 10, output_tokens: 5 } });
const answer = (text) => out({ action: 'answer', text: typeof text === 'string' ? text : JSON.stringify(text) });

// brain(input) → reply; default handles plan / step / verify prompts.
function setup(brain) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-g-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(proj);
  fs.writeFileSync(path.join(proj, 'README.md'), '# Demo');
  const seen = [];
  const runCli = async ({ input }) => { seen.push(input); return brain(input); };
  const k = new Kernel({ dataDir: path.join(base, 'data'), runCli, findCli: () => 'C:/fake/claude.exe' });
  const p = k.addProject(proj);
  const settle = async () => { for (let i = 0; i < 20 && k.tasks.running.size; i++) await k.tasks.drain(); };
  return { k, p, seen, settle, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}

const PLAN = { steps: [
  { title: 'Read', instruction: 'Read the README', dependsOn: [] },
  { title: 'Left', instruction: 'Left branch', dependsOn: [0] },
  { title: 'Right', instruction: 'Right branch', dependsOn: [0] },
  { title: 'Join', instruction: 'Combine', dependsOn: [1, 2] },
] };
function brainFor({ verify = 'met', failStep = null } = {}) {
  return (input) => {
    if (input.includes('Plan this goal')) return answer(PLAN);
    if (input.includes('Check independently')) {
      if (verify === 'no-tools') return answer({ met: true, evidence: ['trust me'] });
      if (!input.includes('You called')) return out({ action: 'tool', tool: 'fs_list', input: { path: '.' } });
      return answer(verify === 'met' ? { met: true, evidence: ['README.md exists'] } : { met: false, missing: 'no tests' });
    }
    const m = input.match(/step (\d+) of/);
    if (m && Number(m[1]) === failStep) return { is_error: true, subtype: 'error', result: 'boom' };
    return answer(`did step ${m?.[1]}`);
  };
}

test('a goal is planned into a dependency graph, run in order, and verified with evidence', async () => {
  const { k, p, settle, done } = setup(brainFor());
  const g = k.goals.create({ title: 'Understand demo', outcome: 'A summary', criteria: 'README was read', projectId: p.id, priority: 2 });
  assert.equal(g.status, 'draft');
  k.goals.plan(g.id);
  await settle();
  const final = k.goals.get(g.id);
  assert.equal(final.status, 'done', JSON.stringify(final.history));
  const steps = final.tasks.filter((t) => t.purpose === 'step');
  assert.equal(steps.length, 4);
  const [read, left, right, join] = steps;
  assert.deepEqual(left.dependsOn, [read.id]);
  assert.deepEqual(join.dependsOn.sort(), [left.id, right.id].sort());
  // Join started only after both branches finished.
  const fin = (id) => k.tasks.get(id).finished_at, st = (id) => k.tasks.get(id).started_at;
  assert.ok(st(join.id) >= Math.max(fin(left.id), fin(right.id)));
  assert.ok(st(left.id) >= fin(read.id));
  assert.deepEqual(final.evidence.evidence, ['README.md exists']);
  assert.ok(final.tasks.some((t) => t.purpose === 'verify' && t.status === 'done'));
  done();
});

test('an agent saying "met" without any tool evidence does not complete the goal', async () => {
  const { k, p, settle, done } = setup(brainFor({ verify: 'no-tools' }));
  const g = k.goals.create({ title: 'G', projectId: p.id });
  k.goals.plan(g.id, { steps: ['only step'] });
  await settle();
  const final = k.goals.get(g.id);
  assert.equal(final.status, 'blocked');
  assert.match(final.history.at(-1).entry, /no successful tool call/);
  done();
});

test('a failing step blocks the goal and cancels waiting steps; replanning continues it', async () => {
  const { k, p, settle, seen, done } = setup(brainFor({ failStep: 1 }));
  const g = k.goals.create({ title: 'G', projectId: p.id });
  k.goals.plan(g.id, { steps: ['first', 'second', 'third'] });
  await settle();
  let cur = k.goals.get(g.id);
  assert.equal(cur.status, 'blocked');
  assert.deepEqual(cur.tasks.map((t) => t.status), ['failed', 'cancelled', 'cancelled']);
  assert.throws(() => k.goals.plan(g.id, { steps: [] }), /1–10 steps/);
  k.goals.plan(g.id, { steps: ['retry differently'] });
  await settle();
  cur = k.goals.get(g.id);
  assert.ok(seen.some((s) => s.includes('retry differently')));
  assert.equal(cur.history.filter((h) => /Plan written by you/.test(h.entry)).length, 2);
  assert.equal(cur.status, 'blocked'); // the fake fails every "step 1", so the retry fails too
  done();
});

test('cancelling a goal cancels its open tasks; bad input is refused', async () => {
  const { k, p, done } = setup(() => new Promise(() => {})); // never answers
  const g = k.goals.create({ title: 'G', projectId: p.id });
  k.goals.plan(g.id, { steps: ['a', 'b'] });
  k.goals.cancel(g.id);
  const cur = k.goals.get(g.id);
  assert.equal(cur.status, 'cancelled');
  assert.ok(cur.tasks.every((t) => t.status === 'cancelled' || t.status === 'running'));
  assert.throws(() => k.goals.create({ title: '', projectId: p.id }), /Title is required/);
  assert.throws(() => k.goals.create({ title: 'x', projectId: p.id, priority: 9 }), /Priority/);
  assert.throws(() => validateSteps([{ title: 'a', instruction: 'a', dependsOn: [0] }]), /does not come before/);
  k.tasks.running.clear();
  done();
});

test('the schema is at version 5 with goal columns on tasks, schedule columns on goals, chat and swarm tables', () => {
  const { k, done } = setup(brainFor());
  assert.equal(require('../src/kernel/db').schemaVersion(k.db), 5);
  for (const t of ['chats', 'chat_messages', 'swarms']) assert.ok(k.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t), t);
  for (const c of ['schedule', 'next_run_at', 'reminded']) assert.ok(k.db.prepare("SELECT 1 FROM pragma_table_info('goals') WHERE name = ?").get(c), c);
  assert.ok(k.db.prepare("SELECT 1 FROM pragma_table_info('tasks') WHERE name = 'goal_id'").get());
  done();
});
