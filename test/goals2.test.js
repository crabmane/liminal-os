// Goals part 2: conditional steps, recurring runs (held below autonomy 4), deadline reminders.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');
const { validateSteps } = require('../src/kernel/goals');

const out = (obj) => ({ is_error: false, subtype: 'success', result: JSON.stringify(obj), usage: { input_tokens: 10, output_tokens: 5 } });
const answer = (text) => out({ action: 'answer', text: typeof text === 'string' ? text : JSON.stringify(text) });
const HOUR = 3600e3;

// step1: what step 1 reports. The verify check makes one real tool call, then answers met.
function setup({ step1 = 'all green' } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-g2-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(proj);
  fs.writeFileSync(path.join(proj, 'README.md'), '# Demo');
  const state = { step1 };
  const runCli = async ({ input }) => {
    if (input.includes('Check independently')) {
      if (!input.includes('You called')) return out({ action: 'tool', tool: 'fs_list', input: { path: '.' } });
      return answer({ met: true, evidence: ['README.md exists'] });
    }
    const m = input.match(/step (\d+) of/);
    return answer(m?.[1] === '1' ? state.step1 : `did step ${m?.[1]}`);
  };
  const k = new Kernel({ dataDir: path.join(base, 'data'), runCli, findCli: () => 'C:/fake/claude.exe' });
  const p = k.addProject(proj);
  const settle = async () => { for (let i = 0; i < 30 && k.tasks.running.size; i++) await k.tasks.drain(); };
  return { k, p, state, settle, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}
const STEPS = ['Check the build', 'if 1 contains "red": Fix what is red', 'Write the report'];
const steps = (g) => g.tasks.filter((t) => t.purpose === 'step');

test('a conditional step is skipped when its condition is false, and the goal still verifies', async () => {
  const { k, p, settle, done } = setup({ step1: 'All green, nothing to do' });
  const g = k.goals.create({ title: 'Nightly check', criteria: 'report written', projectId: p.id });
  k.goals.plan(g.id, { steps: STEPS });
  assert.deepEqual(k.goals.get(g.id).plan[1].runIf, { step: 0, contains: 'red' });
  await settle();
  const fin = k.goals.get(g.id);
  assert.equal(fin.status, 'done', JSON.stringify(fin.history));
  assert.deepEqual(steps(fin).map((t) => t.status), ['done', 'skipped', 'done']);
  assert.ok(fin.history.some((h) => /Step skipped \(step 1 did not report "red"\)/.test(h.entry)));
  done();
});

test('a conditional step runs when its condition holds (case-insensitive)', async () => {
  const { k, p, settle, done } = setup({ step1: 'Two tests are RED' });
  const g = k.goals.create({ title: 'Nightly check', projectId: p.id });
  k.goals.plan(g.id, { steps: STEPS });
  await settle();
  const fin = k.goals.get(g.id);
  assert.equal(fin.status, 'done', JSON.stringify(fin.history));
  assert.deepEqual(steps(fin).map((t) => t.status), ['done', 'done', 'done']);
  done();
});

test('a condition must name a step the conditional step depends on', () => {
  assert.throws(() => validateSteps([{ title: 'a' }, { title: 'b', runIf: { step: 0, contains: 'x' } }]), /depends on/);
  assert.throws(() => validateSteps([{ title: 'a' }, { title: 'b', dependsOn: [0], runIf: { step: 0, contains: '' } }]), /Condition text is required/);
  assert.equal(validateSteps([{ title: 'a' }, { title: 'b', dependsOn: [0], runIf: { step: 0, contains: 'x' } }])[1].runIf.contains, 'x');
});

test('a recurring goal is held below autonomy 4, runs again at level 4, and never stacks runs', async () => {
  const { k, p, settle, done } = setup();
  const g0 = k.goals.create({ title: 'Every 6h', projectId: p.id, schedule: { every: 'hours', hours: 6 } });
  assert.ok(Math.abs(g0.next_run_at - (Date.now() + 6 * HOUR)) < 5000);
  k.goals.plan(g0.id, { steps: ['Check the build'] });
  await settle();
  assert.equal(k.goals.get(g0.id).status, 'done');

  const due = k.goals.get(g0.id).next_run_at;
  k.goals.tick(due - 1);
  assert.equal(k.goals.get(g0.id).next_run_at, due, 'not due yet: untouched');

  k.setSetting('autonomyLevel', 3);
  k.goals.tick(due);
  let g = k.goals.get(g0.id);
  assert.equal(g.status, 'done', 'held: no unattended run below level 4');
  assert.equal(g.next_run_at, due + 6 * HOUR, 'the slot is used up, not saved as a backlog');
  assert.match(g.history.at(-1).entry, /need autonomy level 4/);

  k.setSetting('autonomyLevel', 4);
  k.goals.tick(g.next_run_at);
  assert.equal(k.goals.get(g0.id).status, 'active', 'reran from the stored plan');
  k.goals.tick(k.goals.get(g0.id).next_run_at); // due again while still running
  assert.match(k.goals.get(g0.id).history.at(-1).entry, /previous run is still going/);
  await settle();
  g = k.goals.get(g0.id);
  assert.equal(g.status, 'done', JSON.stringify(g.history.slice(-5)));
  assert.equal(steps(g).length, 2, 'one step per run, no stacked third run');
  done();
});

test('deadline reminders fire once 24 hours before and once when passed; done goals are not nagged', () => {
  const { k, p, done } = setup();
  const T = Date.now() + 3 * 24 * HOUR;
  const g = k.goals.create({ title: 'Ship it', projectId: p.id, deadline: T });
  const reminders = () => k.goals.get(g.id).history.filter((h) => /^Deadline/.test(h.entry)).map((h) => h.entry);
  k.goals.tick(T - 25 * HOUR);
  assert.deepEqual(reminders(), []);
  k.goals.tick(T - 23 * HOUR);
  k.goals.tick(T - 22 * HOUR);
  assert.deepEqual(reminders(), ['Deadline is less than 24 hours away']);
  k.goals.tick(T + 1);
  k.goals.tick(T + HOUR);
  assert.deepEqual(reminders(), ['Deadline is less than 24 hours away', 'Deadline passed']);

  const d = k.goals.create({ title: 'Already done', projectId: p.id, deadline: T });
  k.db.prepare("UPDATE goals SET status = 'done' WHERE id = ?").run(d.id);
  k.goals.tick(T + 1);
  assert.ok(!k.goals.get(d.id).history.some((h) => /^Deadline/.test(h.entry)));
  done();
});

test('schedules can be set, changed and cleared on an existing goal', () => {
  const { k, p, done } = setup();
  const g = k.goals.create({ title: 'Weekly', projectId: p.id });
  assert.equal(g.schedule, null);
  const s = k.goals.setSchedule(g.id, { every: 'week', weekday: 1, at: '09:00', tz: 'Europe/London' });
  assert.equal(s.schedule.weekday, 1);
  assert.ok(s.next_run_at > Date.now());
  assert.match(s.history.at(-1).entry, /Repeats every Monday at 09:00 \(Europe\/London\)/);
  assert.throws(() => k.goals.setSchedule(g.id, { every: 'day', at: '9am', tz: 'UTC' }), /HH:MM/);
  const c = k.goals.setSchedule(g.id, null);
  assert.equal(c.schedule, null);
  assert.equal(c.next_run_at, null);
  done();
});
