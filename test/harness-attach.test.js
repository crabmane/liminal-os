'use strict';
// Milestone 5b-1: a second process may look into a world, and add work to it, while another one
// runs it. Only the process that holds the running lock recovers what a crash left behind; any
// other opening leaves running tasks, open worker jobs, checks and old memories as they are.
// The "model" here is a stand-in that never answers: a test fixture, no model runs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { HarnessHub } = require('../src/harness/desktop');
const { removeLater } = require('./tempdir');

const CLI = path.join(__dirname, '..', 'src', 'harness', 'cli.js');
const folder = () => removeLater(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'harness-attach-'))));
// The command line in a process of its own, as a person or another program starts it.
const cli = (dir, ...args) => new Promise((resolve) => execFile(process.execPath, [CLI, ...args, '--dir', dir], { timeout: 60000 },
  (error, stdout, stderr) => resolve({ code: error ? error.code : 0, text: stdout + stderr })));

// Everything a recovery or a retention rule could change, as text.
const picture = (h) => JSON.stringify({ tasks: h.all('SELECT * FROM tasks ORDER BY id'), calls: h.all('SELECT * FROM tool_calls ORDER BY id'), messages: h.all('SELECT * FROM messages ORDER BY rowid'),
  jobs: h.all('SELECT * FROM worker_jobs ORDER BY id'), checks: h.all('SELECT * FROM check_runs ORDER BY id'), memories: h.all('SELECT * FROM memories ORDER BY id'),
  events: h.get('SELECT COUNT(*) n FROM events').n });

// A world with one of each thing a restart cleans up: a running task with a write in flight, an open
// worker job, a check whose process is gone, and a memory past its retention rule.
function busyWorld(dir) {
  const h = new Harness(dir);
  const project = h.createProject({ name: 'Garden' });
  const agent = h.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ say: 'x' }] } });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Long work', goal: 'G' });
  h.setStatus(task.id, 'running');
  h.recordStep(task.id, h.agent(agent.id), { text: '', toolCalls: [{ id: 'a', name: 'write_file', arguments: { path: 'f', content: 'y' } }], usage: { input: 0, output: 0, estimated: false } }, 5);
  h.run("UPDATE tool_calls SET state='running'");
  h.run("INSERT INTO worker_jobs(id,kind,need,status,created_at) VALUES('job-1','model','{}','leased',?)", h.now());
  const m = h.memory.create({ scope: 'colony', kind: 'note', title: 'Old', body: 'An old note.', source: 'user' });
  h.run("UPDATE memories SET created_at=1, updated_at=1, source='task', source_ref=NULL WHERE id=?", m.id);
  h.memory.setRetention({ scope: 'colony', source: 'task', days: 1 });
  return { h, project, agent, task };
}

test('a command from another process leaves the task this process is running alone', async (t) => {
  const dir = path.join(folder(), 'world');
  const h = new Harness(dir);
  const runner = new Runner(h, { chat: (p, { signal }) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); }) });
  t.after(() => { runner.close(); h.close(); });
  const project = h.createProject({ name: 'Garden' });
  const ada = h.createAgent({ name: 'Ada', provider: { kind: 'openai-compatible', endpoint: 'http://127.0.0.1:9/v1', model: 'fixture' } });
  const task = h.createTask({ projectId: project.id, agentId: ada.id, title: 'Long work', goal: 'G' });
  assert.equal(runner.start(), true);
  for (let i = 0; i < 200 && h.task(task.id).status !== 'running'; i++) await delay(10);
  assert.equal(h.task(task.id).status, 'running');
  h.run("INSERT INTO worker_jobs(id,kind,need,status,created_at) VALUES('job-1','model','{}','leased',?)", h.now());
  const undisturbed = (what) => {
    assert.equal(h.task(task.id).status, 'running', `${what}: the task still runs`);
    assert.deepEqual(h.events.list({ limit: 1000 }).filter((e) => e.type === 'harness.recovered'), [], `${what}: nothing was recovered`);
    assert.equal(h.get("SELECT status FROM worker_jobs WHERE id='job-1'").status, 'leased', `${what}: the worker's job stays open`);
  };
  const looked = await cli(dir, 'status');
  assert.equal(looked.code, 0, looked.text);
  assert.match(looked.text, /running {3}Long work/);
  undisturbed('status');
  assert.equal((await cli(dir, 'task', 'add', '--project', 'Garden', '--agent', 'Ada', '--title', 'Next', '--goal', 'G')).code, 0);
  undisturbed('task add');
  // The commands that would run the world are refused by the lock, and the refusal changes nothing.
  for (const cmd of ['run', 'serve']) {
    const r = await cli(dir, cmd);
    assert.notEqual(r.code, 0);
    assert.match(r.text, /Another process \(pid \d+\) is running this world/);
    undisturbed(cmd);
  }
  assert.equal(runner.running.has(task.id), true);
});

test('attach opens a world without recovery and without retention', () => {
  const dir = path.join(folder(), 'world');
  const first = busyWorld(dir);
  const before = picture(first.h);
  const look = new Harness(dir, { attach: true });
  assert.equal(picture(look), before);
  look.close();
  assert.equal(picture(first.h), before, 'and closing it changes nothing either');
  first.h.close();
  // The same world opened the usual way is cleaned up: the picture above holds something to change.
  const own = new Harness(dir);
  assert.equal(own.task(first.task.id).status, 'queued');
  assert.equal(own.get("SELECT status FROM worker_jobs WHERE id='job-1'").status, 'abandoned');
  assert.equal(own.all("SELECT 1 FROM memories WHERE title='Old'").length, 0);
  own.close();
});

test('an attached world recovers once, when its own runner gets the lock', () => {
  const dir = path.join(folder(), 'world');
  const first = busyWorld(dir);
  const holder = new Runner(first.h);
  holder.paused = true;
  assert.equal(holder.start(), true);
  const before = picture(first.h);
  const second = new Harness(dir, { attach: true }), waiting = new Runner(second);
  waiting.paused = true;
  assert.equal(waiting.start(), false);
  assert.equal(picture(second), before, 'a refused lock recovers nothing');
  holder.close(); first.h.close();
  assert.equal(waiting.start(), true);
  assert.equal(second.task(first.task.id).status, 'queued');
  assert.equal(second.get("SELECT status FROM worker_jobs WHERE id='job-1'").status, 'abandoned');
  assert.equal(second.all("SELECT 1 FROM memories WHERE title='Old'").length, 0, 'retention is kept by the process that runs the world');
  const recovered = () => second.events.list({ limit: 1000 }).filter((e) => e.type === 'harness.recovered').length;
  assert.equal(recovered(), 1);
  second.setStatus(first.task.id, 'running');
  waiting.close();
  assert.equal(waiting.start(), true);
  assert.equal(second.task(first.task.id).status, 'running', 'once: a task of this process is not taken back');
  waiting.close(); second.close();
});

test('the desktop app opening a world another process runs disturbs nothing', () => {
  const root = folder();
  const first = busyWorld(path.join(root, 'harness'));
  const holder = new Runner(first.h);
  holder.paused = true;
  assert.equal(holder.start(), true);
  const before = picture(first.h);
  const hub = new HarnessHub({ send() {} });
  const w = hub.open('w', root, { paused: true });
  assert.equal(w.runner.active, false);
  assert.equal(picture(first.h), before);
  w.off(); w.runner.close(); w.harness.close();
  holder.close(); first.h.close();
});

test('run and serve still recover what a crash left, once they hold the lock', async () => {
  const dir = path.join(folder(), 'world');
  const first = busyWorld(dir);
  first.h.close();
  const looked = await cli(dir, 'status');
  assert.equal(looked.code, 0, looked.text);
  const h = new Harness(dir, { attach: true });
  assert.equal(h.task(first.task.id).status, 'running', 'a look is not a recovery');
  const child = spawn(process.execPath, [CLI, 'serve', '--dir', dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    for (let i = 0; i < 400 && !h.get("SELECT 1 FROM events WHERE type='harness.recovered'"); i++) await delay(25);
    assert.ok(h.get("SELECT 1 FROM events WHERE type='harness.recovered'"), 'serve recovered the task');
  } finally { child.kill('SIGTERM'); await once(child, 'exit'); }
  h.run("UPDATE tasks SET status='cancelled'"); h.close();
  assert.equal((await cli(dir, 'run')).code, 0);
  const after = new Harness(dir, { attach: true });
  assert.equal(after.all("SELECT 1 FROM memories WHERE title='Old'").length, 0, 'run applies the retention rules, as before');
  after.close();
});
