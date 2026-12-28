'use strict';
// Enterprise District: the product-launch run, end to end, as a rehearsal. One organization is
// founded, staffed and given knowledge; an objective is planned, broken down by an agent, run as
// real tasks with an approval, and leaves a real file; use is counted, a correction sticks, the
// world is closed and opened again, and a backup is restored.
//
// What this is and is not: every part is the real harness, runner, tools, approvals and files.
// The model is a stand-in function handed to the runner (a test fixture, not inference), so this
// proves the parts work together through one record. It does not prove what a real model writes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const providers = require('../src/harness/providers');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, restoreBackup } = require('../src/core/backup');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');

const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const LAUNCH = '# Tide chart launch\n\nThe Tidewater tide chart is out on 2027-03-01. High water follows the moon by fifty minutes.\n';
const BREAKDOWN = { steps: [
  { title: 'Research the tides', goal: 'Find what the tide chart must say about high water.', agent: 'Tobi', after: [], estimateTokens: 200 },
  { title: 'Draft the announcement', goal: 'Write launch.md, the launch announcement, in the brand voice.', agent: 'Ines', after: [1], estimateTokens: 300 },
  { title: 'Review the announcement', goal: 'Read the announcement draft and say whether it can go out.', agent: 'Mara', after: [2], estimateTokens: 100 }] };

// The stand-in model: one fixed answer per kind of task, and a real tool call for the draft. It
// answers by the task's own goal (its first user message), never by what the task was handed.
function standIn(sent) {
  return async (config, request) => {
    const goal = String(request.messages.find((m) => m.role === 'user')?.content ?? '');
    sent.push({ goal, text: request.messages.map((m) => String(m.content)).join('\n---\n') });
    const text = goal;
    const say = (t) => ({ text: t, toolCalls: [], model: 'stand-in', usage: { input: 40, output: 10, estimated: false } });
    if (text.includes('Reply with JSON only')) return say(JSON.stringify(BREAKDOWN));
    if (text.includes('Write launch.md')) {
      const wrote = request.messages.some((m) => m.role === 'tool');
      return wrote ? say('Drafted launch.md in the brand voice.') : { ...say(''), toolCalls: [{ id: 'w1', name: 'write_file', arguments: { path: 'launch.md', content: LAUNCH } }] };
    }
    if (text.includes('Find what the tide chart must say')) return say('High water follows the moon by fifty minutes. The chart must say so.');
    if (text.includes('Read the announcement draft')) return say('The announcement can go out.');
    return say('Done.');
  };
}

test('the product-launch run: found, staff, teach, plan, run with an approval, count, correct, restart, restore', async (t) => {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'enterprise-launch-')));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const open = [], sent = [];
  t.after(() => { try { for (const x of open) { try { x.close(); } catch {} } worlds.close(); } finally { fs.rmSync(parent, { recursive: true, force: true }); } });
  const mall = worlds.active, folder = path.join(mall.root, 'harness');
  let h = new Harness(folder), r = new Runner(h, { chat: standIn(sent) });
  open.push(r, h);
  r.start();
  const model = providers.validate({ kind: 'ollama', model: 'qwen3:8b' });

  // 1. An organization, with what it is trying to do.
  const org = h.org.found({ name: 'Tidewater Works', mission: 'Tide tables people can trust.' });
  h.org.addRecord({ kind: 'objective', title: 'Launch the tide chart', body: 'Out by March.', data: { state: 'open', due: '2027-03-01' } });
  h.org.addRecord({ kind: 'product', title: 'Tide chart', body: 'A printed chart for one harbour.', data: { type: 'product' } });
  const project = h.createProject({ name: 'Tide chart' });

  // 2. Specialized employees, each with a model, a title, a department and an autonomy level.
  const mara = h.createAgent({ name: 'Mara', profession: 'Product lead', provider: model }), ines = h.createAgent({ name: 'Ines', profession: 'Writer', provider: model }), tobi = h.createAgent({ name: 'Tobi', profession: 'Researcher', provider: model });
  const marketing = h.createDepartment({ name: 'Marketing' });
  h.assignDepartment(ines.id, marketing.id);
  h.personnel.setTitle(ines.id, 'Launch writer', h.personnel.file(ines.id).revision);
  h.autonomy.set(ines.id, 3, h.autonomy.of(ines.id).revision); // approved, bounded execution: a write waits for the owner
  h.autonomy.set(tobi.id, 1, h.autonomy.of(tobi.id).revision); // research and recommendations only

  // 3. Shared knowledge, a standing instruction and a spending limit.
  const brand = h.library.add({ scope: 'colony', name: 'Brand voice', kind: 'brand', text: 'The launch announcement speaks plainly. No exclamation marks in a launch announcement.' });
  h.academy.add({ scope: 'colony', title: 'Dates first', body: 'Write every date as YYYY-MM-DD.' });
  h.treasury.setLimit({ scope: 'organization', ownerId: null, period: 'day', tokens: 100000 }, null);

  // 4. A complex objective, broken down by an agent as a real task, accepted by the owner.
  let plan = h.planning.create({ projectId: project.id, title: 'Launch the tide chart', objective: 'Research, write and review the launch announcement for the tide chart.', budgetTokens: 5000 });
  plan = h.planning.propose(plan.id, mara.id, plan.revision);
  await until(() => h.planning.get(plan.id).proposal.status === 'done');
  plan = h.planning.accept(plan.id, h.planning.get(plan.id).revision);
  assert.deepEqual(plan.steps.map((s) => [s.agentName, s.after]), [['Tobi', []], ['Ines', [1]], ['Mara', [2]]]);

  // 5. The plan runs as real tasks. The write waits in the Approval Office until the owner decides.
  plan = h.planning.start(plan.id, plan.revision);
  const waiting = await until(() => h.office.queue().items.find((x) => x.kind === 'call'));
  assert.deepEqual([waiting.agentName, waiting.tool, waiting.level, waiting.plan.title, waiting.plan.seq], ['Ines', 'write_file', 3, 'Launch the tide chart', 2]);
  const file = path.join(h.project(project.id).workspace, 'launch.md');
  assert.equal(fs.existsSync(file), false, 'nothing is written before the approval');
  assert.deepEqual(h.planning.get(plan.id).steps.map((s) => s.state), ['done', 'approval', 'pending'], 'the review waits for the draft, which waits for the owner');
  h.decide(waiting.id, 'approved');
  await until(() => h.planning.get(plan.id).status === 'done');

  // 6. A real artifact, and every output traceable to its task.
  assert.equal(fs.readFileSync(file, 'utf8'), LAUNCH);
  plan = h.planning.get(plan.id);
  const [research, draft, review] = plan.steps.map((s) => h.task(s.taskId));
  assert.deepEqual([research.agentId, draft.agentId, review.agentId], [tobi.id, ines.id, mara.id]);
  assert.equal(review.result, 'The announcement can go out.');
  assert.match(sent.find((s) => s.goal.includes('Read the announcement draft')).text, /Step 2 “Draft the announcement”, report by Ines:\n│ Drafted launch\.md in the brand voice\./);
  // The writer was given the brand document and the standing instruction, and the record says so.
  assert.ok(h.library.cited(draft.id).some((u) => u.document === 'Brand voice' && u.kind === 'brand'));
  assert.deepEqual(h.academy.applied(draft.id).map((x) => x.title), ['Dates first']);
  assert.match(sent.find((s) => s.goal.includes('Write launch.md')).text, /No exclamation marks in a launch announcement\./);

  // 7. Tokens: what the runs recorded, per step, per agent and for the organization. No money.
  const calls = sent.length, book = h.treasury.report();
  assert.equal(book.organization.total.tokens, calls * 50, 'every model call is counted once');
  assert.deepEqual(plan.steps.map((s) => s.actualTokens), [50, 100, 50], 'the draft took two calls: one to ask for the write, one to report');
  assert.deepEqual([plan.totals.estimateTokens, plan.totals.actualTokens, plan.budgetTokens], [600, 200, 5000]);
  assert.equal(h.treasury.limits()[0].reached, false);

  // 8. Experience comes from the verified work, and grants nothing.
  const xp = h.personnel.file(ines.id).xp;
  assert.deepEqual([xp.count.tasks, xp.count.approvedWrites], [1, 1]);
  assert.equal(h.autonomy.of(ines.id).level, 3, 'no level moved by itself');

  // 9. Feedback: a correction becomes a standing instruction and reaches the writer's next task.
  h.personnel.review(ines.id, { rating: 'corrected', note: 'Name the harbour in the first line.', taskId: draft.id });
  h.academy.fromReview(h.academy.corrections()[0].reviewId);
  const next = h.createTask({ projectId: project.id, agentId: ines.id, title: 'Follow-up note', goal: 'Write two lines for the harbour office.' });
  await until(() => h.task(next.id).status === 'done');
  assert.match(sent.at(-1).text, /Name the harbour in the first line\./);

  // 10. Memory holds the outcomes, and a recurring workflow is ready with its schedule.
  assert.deepEqual(h.memory.list({ scope: 'project', ownerId: project.id, kind: 'outcome' }).memories.map((m) => m.title).sort(),
    ['Breakdown: Launch the tide chart', 'Draft the announcement', 'Follow-up note', 'Research the tides', 'Review the announcement']);
  const digest = h.automation.fromTemplate({ templateId: 'daily-digest', name: 'Daily digest', projectId: project.id, agentId: mara.id });
  assert.deepEqual(h.automation.get(digest.id).schedule, { daily: '07:00' });

  // 11. Restart: everything is still there, read from the one database.
  const before = { org: h.org.view().name, plan: [plan.status, plan.done], docs: h.library.list().documents.map((d) => d.name), tokens: h.treasury.report().organization.total.tokens, tasks: h.tasks().length };
  r.close(); h.close();
  h = new Harness(folder);
  open.push(h);
  const again = h.planning.get(plan.id);
  assert.deepEqual({ org: h.org.view().name, plan: [again.status, again.done], docs: h.library.list().documents.map((d) => d.name), tokens: h.treasury.report().organization.total.tokens, tasks: h.tasks().length }, before);
  assert.equal(h.org.view().id, org.id);
  h.close();

  // 12. Export and restore: the record comes back; what could act by itself comes back switched off.
  // A world backup does not carry workspace files (by design of src/core/backup.js), so the file
  // itself is not there: the project gets an empty folder, and the record still says what was written.
  const archive = exportBackup(mall, parent), out = path.join(parent, 'restored');
  restoreBackup(archive.folder, out);
  const back = new Harness(path.join(out, 'harness'));
  open.push(back);
  assert.equal(back.org.view().name, 'Tidewater Works');
  assert.deepEqual(back.planning.get(plan.id).steps.map((s) => s.state), ['done', 'done', 'done']);
  assert.equal(back.library.get(brand.id).kind, 'brand');
  assert.deepEqual(fs.readdirSync(back.project(project.id).workspace), [], 'workspace files are not in a backup');
  assert.equal(back.task(draft.id).result, 'Drafted launch.md in the brand voice.');
  assert.deepEqual(back.all('SELECT tool, state FROM tool_calls WHERE task_id=?', draft.id).map((c) => [c.tool, c.state]), [['write_file', 'done']]);
  assert.equal(back.treasury.report().organization.total.tokens, before.tokens);
  assert.deepEqual(back.academy.list(), [], 'standing instructions come back switched off');
  assert.equal(back.academy.list({ retired: true }).length, 2);
});
