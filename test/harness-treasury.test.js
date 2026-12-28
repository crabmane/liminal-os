'use strict';
// Enterprise District, phase 2d: the Treasury. Recorded token use, and the owner's limits that
// pause work before the next model call. The model here is a stand-in function handed to the real
// runner (a test fixture, not inference); the clock is the harness's own, set by the test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const providers = require('../src/harness/providers');
const tools = require('../src/harness/tools');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { STALE, since } = require('../src/harness/treasury');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const DAY = 86400000, NOON = Date.UTC(2026, 11, 28, 12);
const spend = (input, output, over = {}) => ({ text: 'ok', toolCalls: [], model: 'm', usage: { input, output, estimated: false }, ...over });
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const settle = () => new Promise((r) => setTimeout(r, 120));

function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-treasury-'));
  removeLater(dir);
  const clock = { at: NOON }, queue = [];
  const h = new Harness(dir, { now: () => clock.at });
  const r = new Runner(h, { chat: async (config, request) => {
    if (config.kind === 'scripted') return providers.chat(config, request);
    if (!queue.length) throw Error('no reply queued');
    return queue.shift();
  } });
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  const project = h.createProject({ name: 'Garden' });
  const model = providers.validate({ kind: 'ollama', model: 'qwen3:8b' });
  const gil = h.createAgent({ name: 'Gil', provider: model }), hal = h.createAgent({ name: 'Hal', provider: model });
  const charts = h.createDepartment({ name: 'Charts' });
  h.assignDepartment(gil.id, charts.id);
  r.start();
  const task = (agent, title) => h.createTask({ projectId: project.id, agentId: agent.id, title, goal: title });
  const done = async (agent, title, ...replies) => { queue.push(...replies); const x = task(agent, title); await until(() => h.task(x.id).status === 'done'); return x; };
  const types = (prefix) => h.events.list({ limit: 1000 }).filter((e) => e.type.startsWith(prefix));
  return { dir, h, r, clock, queue, project, gil, hal, charts, task, done, types };
}

test('the report counts recorded tokens by agent, department and organization, for today, this month and in total', async (t) => {
  const { h, clock, gil, hal, charts, done } = world(t);
  assert.deepEqual([since('day', NOON), since('month', NOON), since('total', NOON)], [Date.UTC(2026, 11, 28), Date.UTC(2026, 11, 1), 0]);
  clock.at = NOON - 40 * DAY;
  await done(gil, 'Last month', spend(700, 300));
  clock.at = NOON - 2 * DAY;
  await done(gil, 'Two days ago', spend(60, 40));
  clock.at = NOON;
  await done(gil, 'Today', spend(6, 4));
  await done(hal, 'Hal today', spend(20, 5, { usage: { input: 20, output: 5, estimated: true } }));
  const r = h.treasury.report();
  const tokens = (x) => [x.day.tokens, x.month.tokens, x.total.tokens];
  assert.deepEqual(tokens(r.agents.find((a) => a.id === gil.id)), [10, 110, 1110]);
  assert.deepEqual(tokens(r.agents.find((a) => a.id === hal.id)), [25, 25, 25]);
  assert.deepEqual(tokens(r.departments.find((d) => d.id === charts.id)), [10, 110, 1110], 'the department a call was sent under, not where the agent sits now');
  assert.deepEqual(tokens(r.organization), [35, 135, 1135]);
  assert.deepEqual([r.agents.find((a) => a.id === hal.id).day.estimated, r.agents.find((a) => a.id === gil.id).day.estimated, r.organization.day.steps], [true, false, 2]);
  assert.equal(r.cost, 'unknown');
  assert.match(r.note, /no amount of money is shown/);
});

test('an agent at its daily limit starts no further task; the task waits and goes on the next day, and the pause is said once', async (t) => {
  const { h, clock, queue, gil, hal, task, done, types } = world(t);
  const limit = h.treasury.setLimit({ scope: 'agent', ownerId: gil.id, period: 'day', tokens: 150 });
  assert.deepEqual([limit.used, limit.left, limit.reached, limit.pausedAt], [0, 150, false, null]);
  await done(gil, 'First', spend(60, 40));
  await done(gil, 'Second', spend(60, 40));
  assert.deepEqual([h.treasury.limits()[0].used, h.treasury.limits()[0].reached], [200, true], 'one call can pass the limit by its own size; the next is not sent');

  queue.push(spend(1, 1));
  const held = task(gil, 'Third');
  await settle();
  await settle();
  assert.equal(h.task(held.id).status, 'queued', 'the task waits in the queue; it is not failed or cancelled');
  assert.equal(queue.length, 1, 'no model call was made for it');
  assert.deepEqual(types('treasury.paused').map((e) => [e.data.scope, e.data.period, e.data.tokens, e.data.used, e.agentId]), [['agent', 'day', 150, 200, gil.id]], 'said once, not on every pass');
  assert.equal(typeof h.treasury.limits()[0].pausedAt, 'number');

  // Another agent has no limit and works on.
  await done(hal, 'Hal works', queue.shift());

  // The next UTC day: the limit lets go and the same task runs.
  clock.at = NOON + DAY;
  queue.push(spend(5, 5));
  h.changed();
  await until(() => h.task(held.id).status === 'done');
  assert.deepEqual(types('treasury.resumed').map((e) => [e.data.scope, e.data.period]), [['agent', 'day']]);
  assert.equal(h.treasury.limits()[0].pausedAt, null);
});

test('a limit reached in the middle of a task sends it back to the queue as it stands, and it finishes when the limit is raised', async (t) => {
  const { h, queue, gil, task, types } = world(t);
  const limit = h.treasury.setLimit({ scope: 'agent', ownerId: gil.id, period: 'total', tokens: 100 });
  queue.push(spend(80, 40, { text: '', toolCalls: [{ id: 'c1', name: 'list_files', arguments: {} }] }), spend(3, 2, { text: 'finished' }));
  const job = task(gil, 'Two steps');
  await until(() => types('treasury.paused').length === 1);
  await settle();
  const mid = h.task(job.id);
  assert.equal(mid.status, 'queued');
  assert.equal(queue.length, 1, 'the second call was not sent');
  assert.match(h.events.list({ limit: 1000, taskId: job.id }).filter((e) => e.type === 'task.state').at(-1).data.reason, /Paused at Gil's spending limit in total \(120 of 100 tokens recorded\)/);
  assert.equal(h.agent(gil.id).state, 'blocked', 'the agent is shown blocked, not working');
  const steps = () => h.events.list({ limit: 1000, taskId: job.id }).filter((e) => e.type === 'step.model' || e.type === 'step.tool').map((e) => e.type);
  assert.deepEqual(steps(), ['step.model', 'step.tool']);

  assert.throws(() => h.treasury.setLimit({ scope: 'agent', ownerId: gil.id, period: 'total', tokens: 1000 }, limit.revision - 1), new RegExp(STALE));
  h.treasury.setLimit({ scope: 'agent', ownerId: gil.id, period: 'total', tokens: 1000 }, limit.revision);
  await until(() => h.task(job.id).status === 'done');
  assert.equal(h.task(job.id).result, 'finished');
  assert.deepEqual(steps(), ['step.model', 'step.tool', 'step.model'], 'the first step was not repeated');
});

test('department and organization limits hold every model agent they cover, and never a scripted one', async (t) => {
  const { h, queue, gil, hal, charts, task, done, types } = world(t);
  h.treasury.setLimit({ scope: 'department', ownerId: charts.id, period: 'month', tokens: 50 });
  await done(gil, 'Gil in Charts', spend(40, 20));
  queue.push(spend(1, 1));
  const heldGil = task(gil, 'Gil again');
  await until(() => types('treasury.paused').length === 1);
  assert.equal(h.task(heldGil.id).status, 'queued');
  await done(hal, 'Hal is not in Charts', queue.shift());

  h.treasury.setLimit({ scope: 'organization', ownerId: null, period: 'total', tokens: 10 });
  queue.push(spend(1, 1));
  const heldHal = task(hal, 'Hal under the organization limit');
  await until(() => types('treasury.paused').length === 2);
  assert.equal(h.task(heldHal.id).status, 'queued');

  const kit = h.createAgent({ name: 'Kit', provider: { kind: 'scripted', script: [{ say: 'Scripted demo finished.' }] } });
  h.assignDepartment(kit.id, charts.id);
  const demo = task(kit, 'Scripted demo');
  await until(() => h.task(demo.id).status === 'done');
  assert.deepEqual(h.treasury.limits().map((l) => [l.scope, l.reached]).sort(), [['department', true], ['organization', true]]);
});

test('only the owner sets a limit: one per who and period, checked input, and nothing an agent can call', (t) => {
  const { h, gil, charts } = world(t);
  const T = h.treasury;
  for (const [input, why] of [
    [{ scope: 'world', period: 'day', tokens: 1 }, /is for one of/], [{ scope: 'agent', ownerId: gil.id, period: 'week', tokens: 1 }, /covers one of/],
    [{ scope: 'agent', ownerId: gil.id, period: 'day', tokens: -1 }, /whole number of tokens/], [{ scope: 'agent', ownerId: gil.id, period: 'day', tokens: 1.5 }, /whole number of tokens/],
    [{ scope: 'agent', ownerId: gil.id, period: 'day', tokens: '100' }, /whole number of tokens/], [{ scope: 'agent', ownerId: charts.id, period: 'day', tokens: 1 }, /Choose the agent/],
    [{ scope: 'department', ownerId: "x' OR 1=1 --", period: 'day', tokens: 1 }, /Choose the department/], [{ scope: 'organization', ownerId: gil.id, period: 'day', tokens: 1 }, /names no owner/],
    [{ scope: 'agent', ownerId: gil.id, period: 'day', tokens: 1, pausedAt: 0 }, /A limit names/],
  ]) assert.throws(() => T.setLimit(input), why, JSON.stringify(input));
  const a = T.setLimit({ scope: 'agent', ownerId: gil.id, period: 'day', tokens: 100 });
  assert.throws(() => T.setLimit({ scope: 'agent', ownerId: gil.id, period: 'day', tokens: 200 }), new RegExp(STALE), 'changing an existing limit needs the revision last read');
  assert.equal(T.setLimit({ scope: 'agent', ownerId: gil.id, period: 'day', tokens: 200 }, a.revision).tokens, 200);
  T.setLimit({ scope: 'agent', ownerId: gil.id, period: 'month', tokens: 900 });
  assert.equal(T.limits().length, 2, 'the same agent may have one limit per period');
  assert.throws(() => T.removeLimit(a.id, a.revision), new RegExp(STALE));
  assert.equal(T.removeLimit(a.id, a.revision + 1).length, 1);
  assert.throws(() => T.removeLimit(a.id, 1), /Unknown limit/);
  assert.ok(![...tools.definitions(), ...h.plugins.definitions()].some((d) => /limit|treasury|budget|spend/i.test(d.function.name)), 'no tool an agent can call touches a limit');
  assert.deepEqual(h.events.list({ limit: 1000 }).filter((e) => e.type === 'treasury.limit').map((e) => [e.data.period, e.data.tokens, e.data.removed]),
    [['day', 100, false], ['day', 200, false], ['month', 900, false], ['day', 200, true]]);
});

test('limits survive a restart, and the command line reports use and sets and removes a limit', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-treasury-cli-'));
  removeLater(dir);
  const run = async (...argv) => { const lines = []; await main(['--dir', dir, ...argv], (x) => lines.push(String(x))); return lines.join('\n'); };
  const script = path.join(dir, 'ada.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'ok' }]));
  await run('agent', 'add', '--name', 'Ada', '--profession', 'Engineer', '--provider', 'scripted', '--script', script);
  assert.equal(await run('treasury', 'limits'), 'No limits.');
  assert.match(await run('treasury', 'limit', '--layer', 'organization', '--every', 'month', '--max-tokens', '5000'), /^[0-9a-f]{8}  organization +month  0 of 5000 tokens$/);
  assert.match(await run('treasury', 'limit', '--layer', 'agent', '--owner', 'ada', '--every', 'day', '--max-tokens', '0'), /agent Ada +day +0 of 0 tokens  PAUSING WORK$/);
  assert.match(await run('treasury', 'limit', '--layer', 'organization', '--every', 'month', '--max-tokens', '9000'), /0 of 9000 tokens$/);
  const report = await run('treasury', 'report');
  assert.match(report, /^Recorded tokens$/m);
  assert.match(report, /Cost: unknown\./);
  await assert.rejects(run('treasury', 'limit', '--layer', 'agent', '--owner', 'ada', '--every', 'week', '--max-tokens', '5'), /covers one of/);
  const h = new Harness(dir);
  t.after(() => { try { h.close(); } catch {} });
  assert.deepEqual(h.treasury.limits().map((l) => [l.scope, l.period, l.tokens]).sort(), [['agent', 'day', 0], ['organization', 'month', 9000]]);
  const id = h.treasury.limits().find((l) => l.scope === 'agent').id;
  h.close();
  assert.equal(await run('treasury', 'unlimit', id.slice(0, 8)), 'Removed.');
});
