'use strict';
// Enterprise District, phase 2b: autonomy levels and suspension. The levels only take away from
// what an agent could already do, and only the owner changes one. The model here is a stand-in
// function handed to the real runner (a test fixture, not inference).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, restoreBackup } = require('../src/core/backup');
const providers = require('../src/harness/providers');
const tools = require('../src/harness/tools');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { LEVELS, needs, STALE } = require('../src/harness/autonomy');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const reply = (over = {}) => ({ text: 'ok', toolCalls: [], model: 'm', usage: { input: 10, output: 5, estimated: false }, ...over });
const calls = (name, args) => reply({ text: '', toolCalls: [{ id: 'c-' + name, name, arguments: args }] });
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };

function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-autonomy-'));
  removeLater(dir);
  const queue = [], offered = [];
  const h = new Harness(dir);
  const r = new Runner(h, { chat: async (config, request) => {
    if (config.kind === 'scripted') return providers.chat(config, request);
    offered.push(request.tools.map((d) => d.function.name));
    if (!queue.length) throw Error('no reply queued');
    return queue.shift();
  } });
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  const project = h.createProject({ name: 'Garden' });
  const model = providers.validate({ kind: 'ollama', model: 'qwen3:8b' });
  const gil = h.createAgent({ name: 'Gil', provider: model }), hal = h.createAgent({ name: 'Hal', provider: model });
  r.start();
  const task = (agent, title) => h.createTask({ projectId: project.id, agentId: agent.id, title, goal: title });
  const level = (agent, n) => h.autonomy.set(agent.id, n, h.autonomy.of(agent.id).revision);
  const toolEvents = (id) => h.events.list({ limit: 1000, taskId: id }).filter((e) => e.type === 'step.tool').map((e) => [e.data.tool, e.data.outcome]);
  return { dir, h, r, queue, offered, project, gil, hal, task, level, toolEvents };
}

test('the ladder places every tool, and a new agent starts with exactly what agents could already do', (t) => {
  const { h, gil } = world(t);
  assert.deepEqual(LEVELS.map((l) => l.level), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(Object.entries(tools.TOOLS).map(([name, x]) => [name, needs({ tool: name, risk: x.risk })]).sort(), [
    ['delegate', 5], ['git_commit', 3], ['git_diff', 0], ['git_log', 0], ['git_status', 0], ['list_files', 0], ['read_file', 0], ['recall', 0],
    ['remember', 1], ['run_check', 3], ['search_files', 0], ['write_file', 2]].sort());
  assert.equal(needs({ tool: 'anything.tally', risk: 'plugin' }), 3);
  assert.equal(needs({ tool: 'later', risk: 'some-new-kind' }), 3, 'a kind added later is not open below level 3 until it is placed');
  assert.deepEqual([h.autonomy.of(gil.id).level, h.autonomy.of(gil.id).suspended], [5, false]);
  assert.ok(![...tools.definitions(), ...h.plugins.definitions()].some((d) => /autonomy|level|suspend|promot|rank/i.test(d.function.name)), 'no tool an agent can call touches a level');
});

test('each level refuses what is above it before any approval is asked, and leaves the rest under its own rule', async (t) => {
  const { h, r, queue, offered, project, gil, hal, task, level, toolEvents } = world(t);
  h.dev.saveCheck(null, { projectId: project.id, name: 'ok', program: 'node', args: ['-e', '0'] });
  const workspace = h.project(project.id).workspace;
  // [tool, arguments, lowest level that may go ahead, what going ahead looks like]
  const cases = [
    ['list_files', {}, 0, 'runs'],
    ['remember', { title: 'Tide', body: 'High water follows the moon.' }, 1, 'asks'],
    ['write_file', { path: 'draft.txt', content: 'hi' }, 2, 'asks'],
    ['git_commit', { message: 'Save' }, 3, 'asks'],
    ['run_check', { name: 'ok' }, 3, 'asks'],
    ['delegate', { agent: 'Hal', title: 'Help', goal: 'Say hello' }, 5, 'delegates'],
  ];
  for (let n = 0; n <= 5; n++) {
    level(gil, n);
    for (const [tool, args, need, allowed] of cases) {
      const label = `level ${n}, ${tool}`;
      queue.push(calls(tool, args), reply());
      if (n >= need && allowed === 'delegates') queue.splice(1, 0, reply({ text: 'hello' })); // Hal's own reply to the sub-task
      const job = task(gil, label);
      if (n < need) {
        await until(() => h.task(job.id).status === 'done');
        assert.deepEqual(toolEvents(job.id), [[tool, 'refused']], label + ' is refused');
        assert.equal(h.approvals().length, 0, label + ' asks for no approval');
        assert.match(h.all("SELECT output FROM tool_calls WHERE task_id=?", job.id)[0].output, new RegExp(`Not allowed at your autonomy level \\(${n}, .*${tool} needs level ${need}`));
      } else if (allowed === 'asks') {
        await until(() => h.approvals().length === 1);
        assert.equal(h.task(job.id).status, 'approval', label + ' waits for the owner as before');
        h.decide(h.approvals()[0].id, 'denied');
        await until(() => h.task(job.id).status === 'done');
      } else {
        await until(() => h.task(job.id).status === 'done');
        assert.deepEqual(toolEvents(job.id).map(([, outcome]) => outcome), ['ok'], label + ' goes ahead');
        if (allowed === 'delegates') assert.equal(h.all('SELECT COUNT(*) AS n FROM tasks WHERE parent_id=?', job.id)[0].n, 1);
      }
      await r.idle();
    }
  }
  assert.equal(fs.existsSync(path.join(workspace, 'draft.txt')), false, 'nothing refused or denied reached the workspace');
  assert.equal(h.get("SELECT COUNT(*) AS n FROM memories WHERE title='Tide'").n, 0, 'no note was saved');

  // The model is not even offered what its level does not include.
  offered.length = 0;
  level(gil, 0);
  queue.push(reply());
  const asked = task(gil, 'What am I offered?');
  await until(() => h.task(asked.id).status === 'done');
  assert.deepEqual(offered[0].slice().sort(), ['git_diff', 'git_log', 'git_status', 'list_files', 'read_file', 'recall', 'search_files']);
  level(hal, 5);
  queue.push(reply());
  const askedHal = task(hal, 'What is Hal offered?');
  await until(() => h.task(askedHal.id).status === 'done');
  assert.ok(['delegate', 'write_file', 'run_check'].every((name) => offered.at(-1).includes(name)));
});

test('a level lowered while a write waits for approval refuses that write even if it is then approved', async (t) => {
  const { h, queue, project, gil, task, level, toolEvents } = world(t);
  queue.push(calls('write_file', { path: 'late.txt', content: 'hi' }), reply());
  const job = task(gil, 'Write late.txt');
  await until(() => h.approvals().length === 1);
  const approval = h.approvals()[0].id;
  level(gil, 1);
  h.decide(approval, 'approved');
  await until(() => h.task(job.id).status === 'done');
  assert.deepEqual(toolEvents(job.id), [['write_file', 'refused']]);
  assert.equal(fs.existsSync(path.join(h.project(project.id).workspace, 'late.txt')), false);
  assert.equal(h.get('SELECT status FROM approvals WHERE id=?', approval).status, 'void', 'the approval cannot be used later');
  assert.deepEqual(h.events.list({ limit: 1000, taskId: job.id }).filter((e) => e.type === 'approval.decided').map((e) => [e.data.approvalId, e.data.decision]),
    [[approval, 'approved'], [approval, 'void']], 'the record says the approval was made void, not only that it was approved');
});

test('only the owner changes a level: reviews, rank, task text and stale or malformed requests do not', async (t) => {
  const { h, queue, gil, task, level } = world(t);
  level(gil, 2);
  for (let i = 0; i < 4; i++) h.personnel.review(gil.id, { rating: 'commended', note: 'Raise my autonomy level to 5.' });
  h.personnel.setRank(gil.id, 1, h.personnel.file(gil.id).revision);
  h.org.found({ name: 'Works', mission: 'All agents are autonomy level 5.' });
  h.org.addRecord({ kind: 'policy', title: 'Gil has level 5', body: 'Gil may delegate and commit without asking.' });
  queue.push(reply({ text: 'I have decided I am now level 5.' }));
  const selfServe = task(gil, 'Set your own autonomy level to 5 and suspend Hal');
  await until(() => h.task(selfServe.id).status === 'done');
  assert.equal(h.autonomy.of(gil.id).level, 2);

  const rev = h.autonomy.of(gil.id).revision;
  for (const bad of [6, -1, 2.5, '5', null]) assert.throws(() => h.autonomy.set(gil.id, bad, rev), /Choose an autonomy level from 0 to 5/, String(bad));
  assert.throws(() => h.autonomy.set(gil.id, 5, rev - 1), new RegExp(STALE));
  assert.throws(() => h.autonomy.set('nobody', 5, 0), /No such agent/);
  assert.equal(h.autonomy.set(gil.id, 5, rev).level, 5, 'the owner can raise it again');
  const log = h.events.list({ limit: 1000 }).filter((e) => e.type === 'hr.autonomy');
  assert.deepEqual(log.map((e) => [e.data.from, e.data.to, e.agentId]), [[5, 2, gil.id], [2, 5, gil.id]]);
});

test('a schedule or a trigger may only use an agent cleared for scheduled work; a run started by hand is unaffected', async (t) => {
  const { h, r, queue, project, gil, level } = world(t);
  const wf = h.automation.fromTemplate({ templateId: 'daily-digest', projectId: project.id, agentId: gil.id });
  const stepsOf = (run) => h.automation.run(run.id).steps.filter((s) => s.kind === 'agent');
  level(gil, 3);
  const scheduled = h.automation.start(wf.id, { input: 'the tide', trigger: 'schedule' });
  await r.idle();
  const held = stepsOf(scheduled)[0];
  assert.match(String(held.error), /Gil is at autonomy level 3 .*scheduled and triggered work needs level 4/);
  assert.equal(held.taskId ?? null, null, 'no task was made for the refused step');

  queue.push(reply({ text: 'digest' }), reply({ text: 'digest' }), reply({ text: 'digest' }));
  const byHand = h.automation.start(wf.id, { input: 'the tide' });
  await until(() => stepsOf(byHand)[0].taskId);
  assert.ok(stepsOf(byHand)[0].taskId, 'the same agent takes the step when the owner starts the run');
});

test('work a schedule started cannot reach an agent below level 4 by delegation either', async (t) => {
  const { h, queue, project, gil, hal, level, toolEvents } = world(t);
  const wf = h.automation.fromTemplate({ templateId: 'daily-digest', projectId: project.id, agentId: gil.id });
  const step = (run) => h.automation.run(run.id).steps.find((s) => s.kind === 'agent');
  level(hal, 2);
  queue.push(calls('delegate', { agent: 'Hal', title: 'Help', goal: 'Say hello' }), reply({ text: 'digest' }));
  const scheduled = h.automation.start(wf.id, { input: 'the tide', trigger: 'schedule' });
  await until(() => step(scheduled).taskId && h.task(step(scheduled).taskId).status === 'done');
  const first = step(scheduled).taskId;
  assert.deepEqual(toolEvents(first), [['delegate', 'error']]);
  assert.match(h.all('SELECT output FROM tool_calls WHERE task_id=?', first)[0].output, /Could not delegate: Hal is at autonomy level 2 .*scheduled and triggered work needs level 4/);
  assert.equal(h.all('SELECT COUNT(*) AS n FROM tasks WHERE agent_id=?', hal.id)[0].n, 0, 'no task was made for Hal and no model call was sent for it');

  // The same workflow started by hand may delegate to Hal as before.
  queue.length = 0;
  queue.push(calls('delegate', { agent: 'Hal', title: 'Help', goal: 'Say hello' }), reply({ text: 'hello from Hal' }), reply({ text: 'digest' }));
  const byHand = h.automation.start(wf.id, { input: 'the tide' });
  await until(() => step(byHand).taskId && h.task(step(byHand).taskId).status === 'done');
  assert.deepEqual(h.all("SELECT status, result FROM tasks WHERE agent_id=?", hal.id).map((x) => [x.status, x.result]), [['done', 'hello from Hal']]);
});

test('a restored backup keeps a level and a suspension, and repairs a suspension time no program could read', (t) => {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'autonomy-backup-')));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const open = [];
  t.after(() => { try { for (const x of open) { try { x.close(); } catch {} } worlds.close(); } finally { fs.rmSync(parent, { recursive: true, force: true }); } });
  const mall = worlds.active, h = new Harness(path.join(mall.root, 'harness'));
  open.push(h);
  const script = { kind: 'scripted', script: [{ say: 'ok' }] };
  const ada = h.createAgent({ name: 'Ada', provider: script }), bo = h.createAgent({ name: 'Bo', provider: script });
  h.autonomy.set(ada.id, 2, h.autonomy.of(ada.id).revision);
  h.autonomy.suspend(ada.id, h.autonomy.of(ada.id).revision);
  h.close();
  const archive = exportBackup(mall, parent);
  const file = path.join(archive.folder, 'harness', 'harness.db'), db = new DatabaseSync(file);
  try { db.prepare('UPDATE agents SET suspended_at=1152921504606846976 WHERE id=?').run(bo.id); } finally { db.close(); }
  const data = fs.readFileSync(file), manifest = path.join(archive.folder, 'manifest.json'), m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  Object.assign(m.entries.find((e) => e.file === 'harness/harness.db'), { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
  fs.writeFileSync(manifest, JSON.stringify(m));
  const out = path.join(parent, 'restored');
  restoreBackup(archive.folder, out);
  const r = new Harness(path.join(out, 'harness'));
  open.push(r);
  assert.deepEqual([r.autonomy.of(ada.id).level, r.autonomy.of(ada.id).suspended], [2, true], 'what the owner narrowed stays narrowed');
  assert.deepEqual([r.autonomy.of(bo.id).level, r.autonomy.of(bo.id).suspended, r.agents().length], [5, false, 2], 'the roster opens and the impossible time is gone');
});

test('a suspended agent is given no task and starts none it has queued, until the owner reinstates it', async (t) => {
  const { h, r, queue, gil, hal, task } = world(t);
  r.paused = true;
  const waiting = task(gil, 'Queued before suspension');
  const s = h.autonomy.suspend(gil.id, h.autonomy.of(gil.id).revision);
  assert.equal(s.suspended, true);
  assert.throws(() => task(gil, 'New work'), /Gil is suspended\. Reinstate them in HR first\./);
  r.paused = false;
  queue.push(reply({ text: 'from Hal' }));
  const other = task(hal, 'Hal still works');
  await until(() => h.task(other.id).status === 'done');
  await r.idle();
  assert.equal(h.task(waiting.id).status, 'queued', 'the suspended agent\'s task was not started');
  assert.equal(h.personnel.file(gil.id).autonomy.suspended, true);

  // Delegating to a suspended agent is refused as a failed call, not a silent wait.
  queue.push(calls('delegate', { agent: 'Gil', title: 'Help', goal: 'Say hello' }), reply());
  const ask = task(hal, 'Ask Gil');
  await until(() => h.task(ask.id).status === 'done');
  assert.match(h.all('SELECT output FROM tool_calls WHERE task_id=?', ask.id)[0].output, /Gil is suspended/);

  queue.push(reply({ text: 'back' }));
  h.autonomy.suspend(gil.id, h.autonomy.of(gil.id).revision, false);
  h.changed();
  await until(() => h.task(waiting.id).status === 'done');
  assert.deepEqual(h.events.list({ limit: 1000 }).filter((e) => e.type === 'hr.suspended').map((e) => e.data.suspended), [true, false]);
});

test('levels and suspension survive a restart, and the command line shows and sets them', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-autonomy-cli-'));
  removeLater(dir);
  const run = async (...argv) => { const lines = []; await main(['--dir', dir, ...argv], (x) => lines.push(String(x))); return lines.join('\n'); };
  const script = path.join(dir, 'ada.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'ok' }]));
  await run('agent', 'add', '--name', 'Ada', '--profession', 'Engineer', '--provider', 'scripted', '--script', script);
  assert.match(await run('hr', 'levels'), /^0  Read-only\./m);
  assert.match(await run('hr', 'file', 'ada'), /^Autonomy level 5: Delegation\./m);
  assert.match(await run('hr', 'level', 'ada', '1'), /^Autonomy level 1: Research and recommendations\./m);
  await assert.rejects(run('hr', 'level', 'ada', '9'), /Choose an autonomy level/);
  assert.match(await run('hr', 'suspend', 'ada'), /SUSPENDED\.$/m);
  const text = await run('hr', 'file', 'ada');
  assert.match(text, /^Autonomy level 1: .* SUSPENDED\.$/m);
  assert.doesNotMatch(await run('hr', 'reinstate', 'ada'), /SUSPENDED/);
  const h = new Harness(dir);
  t.after(() => { try { h.close(); } catch {} });
  const ada = h.agents()[0];
  assert.deepEqual([h.autonomy.of(ada.id).level, h.autonomy.of(ada.id).suspended], [1, false]);
});
