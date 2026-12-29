'use strict';
// M2: the headless CLI, the smoke test and the loopback API routes over a real runner.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { main } = require('../src/harness/cli');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { serve } = require('../src/harness/server');
const { routes } = require('../src/harness/api');
const { ensureToken } = require('../src/harness/auth');
const { removeLater } = require('./tempdir');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-cli-'));
  removeLater(dir);
  return dir;
}
async function cli(...args) {
  const lines = [];
  const code = await main(args, (l) => lines.push(String(l)));
  return { code, text: lines.join('\n') };
}

test('the CLI queues work, stops for approval, and finishes once approved', async t => {
  const dir = tmp(t), world = path.join(dir, 'world');
  const script = path.join(dir, 'turns.json');
  fs.writeFileSync(script, JSON.stringify([{ tool: { name: 'write_file', arguments: { path: 'hello.md', content: 'hi' } } }, { say: 'Wrote hello.md.' }]));
  assert.equal((await cli('agent', 'add', '--dir', world, '--name', 'Ada', '--profession', 'Engineer', '--provider', 'scripted', '--script', script)).code, 0);
  assert.equal((await cli('project', 'add', '--dir', world, '--name', 'Garden')).code, 0);
  const queued = await cli('task', 'add', '--dir', world, '--project', 'garden', '--agent', 'ada', '--title', 'Hello', '--goal', 'Write hello.md');
  assert.match(queued.text, /^Queued [0-9a-f-]{36} "Hello"/);
  const first = await cli('run', '--dir', world);
  assert.equal(first.code, 3);
  assert.match(first.text, /scripted \(not AI\): 0 in, 0 out/);
  const id = /approve ([0-9a-f-]{36})/.exec(first.text)[1];
  assert.equal(fs.existsSync(path.join(world, 'workspaces', 'garden', 'hello.md')), false);
  assert.match((await cli('approve', id, '--dir', world)).text, /^Approved: Write 2 bytes to hello\.md/);
  const second = await cli('run', '--dir', world);
  assert.equal(second.code, 0);
  assert.equal(fs.readFileSync(path.join(world, 'workspaces', 'garden', 'hello.md'), 'utf8'), 'hi');
  const status = await cli('status', '--dir', world);
  assert.match(status.text, /done\s+Hello/);
  await assert.rejects(main(['agent', 'add', '--dir', world, '--name', 'Bo', '--provider', 'ollama', '--model', 'x:cloud']), /Cloud models/);
  await assert.rejects(main(['status']), /--dir/);
});

// The commands that run a world, with a disk that takes no more writes from the moment they start.
test('while writes are refused, run says so once and finishes later; serve still answers calls and the signal to stop', async t => {
  const dir = tmp(t);
  const h = new Harness(dir);
  const agent = h.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ say: 'Done.' }] } });
  const project = h.createProject({ name: 'Garden' });
  const queue = () => h.createTask({ projectId: project.id, agentId: agent.id, title: 'T', goal: 'G' }).id;
  t.after(() => h.close());
  const said = (text) => text.split('This world could not save to its database').length - 1;

  const start = Runner.prototype.start, first = queue();
  t.after(() => { Runner.prototype.start = start; });
  Runner.prototype.start = function () { const { db } = this.h; db.exec('PRAGMA query_only=1'); setTimeout(() => db.exec('PRAGMA query_only=0'), 200); return start.call(this); };
  const run = await cli('run', '--dir', dir);
  Runner.prototype.start = start;
  assert.deepEqual([run.code, said(run.text), h.task(first).status], [0, 1, 'done'], run.text);

  queue();
  const at = (file) => JSON.stringify(path.resolve(__dirname, '../src/harness', file));
  const code = `const { Runner } = require(${at('runner')}), start = Runner.prototype.start;
    Runner.prototype.start = function () { this.h.db.exec('PRAGMA query_only=1'); return start.call(this); };
    require(${at('cli')}).main(['serve', '--port', '0', '--dir', process.argv[1]]).then((c) => { process.exitCode = c; });`;
  const child = require('node:child_process').spawn(process.execPath, ['-e', code, dir], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; for (const s of [child.stdout, child.stderr]) s.on('data', (b) => { log += b; });
  const ended = new Promise((resolve) => child.once('exit', (exit, signal) => resolve({ exit, signal })));
  const late = setTimeout(() => child.kill('SIGKILL'), 20000);
  t.after(() => { clearTimeout(late); child.kill('SIGKILL'); });
  let port = null;
  for (let i = 0; i < 200 && !(port = /127\.0\.0\.1:(\d+)\/v1\/state/.exec(log)?.[1]); i++) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(port, log);
  const answer = await fetch(`http://127.0.0.1:${port}/v1/state`, { headers: { authorization: `Bearer ${ensureToken(dir).token}` } });
  assert.equal(answer.status, 200);
  assert.match((await answer.json()).runner.problem, /could not save to its database/);
  child.kill('SIGTERM');
  const end = await ended;
  // Windows has no signals: there the kill ends the process outright.
  if (process.platform === 'win32') assert.equal(end.signal, 'SIGTERM'); else assert.deepEqual(end, { exit: 0, signal: null }, log);
  assert.equal(said(log), 1, log);
});

test('the smoke test labels a scripted run and passes only on a tool read and a right answer', async t => {
  const dir = tmp(t), script = path.join(dir, 's.json');
  fs.writeFileSync(script, JSON.stringify([{ tool: { name: 'read_file', arguments: { path: 'notes.txt' } } }, { say: 'The first crop is moonbeans.' }]));
  const ok = await cli('smoke', '--provider', 'scripted', '--script', script);
  assert.equal(ok.code, 0, ok.text);
  assert.match(ok.text, /proves the plumbing only, not a model/);
  assert.match(ok.text, /SMOKE PASSED/);
  fs.writeFileSync(script, JSON.stringify([{ say: 'Moonbeans, I guess.' }]));
  const lazy = await cli('smoke', '--provider', 'scripted', '--script', script);
  assert.equal(lazy.code, 1);
  assert.match(lazy.text, /read notes.txt with a tool: NO/);
});

test('the smoke test drives a real Ollama-style HTTP endpoint end to end', async t => {
  let n = 0;
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', c => { body += c; });
    req.on('end', () => {
      const msgs = JSON.parse(body).messages;
      const reply = n++ === 0
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'notes.txt' } } }] }
        : { role: 'assistant', content: msgs.at(-1).content.includes('moonbeans') ? 'The first crop is moonbeans.' : 'I do not know.' };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ model: 'fake:1b', message: reply, prompt_eval_count: 40, eval_count: 9 }));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const run = await cli('smoke', '--provider', 'ollama', '--model', 'fake:1b', '--endpoint', `http://127.0.0.1:${server.address().port}`);
  assert.equal(run.code, 0, run.text);
  assert.match(run.text, /tokens 80 in \/ 18 out\./);
  assert.match(run.text, /token counts from provider: yes/);
});

function call(port, token, method, p, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' } }, res => {
      let s = ''; res.on('data', c => { s += c; }); res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(s) }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('the API runs a task from request to approval to result', async t => {
  const dir = tmp(t);
  const h = new Harness(dir), r = new Runner(h);
  r.start();
  const { token } = ensureToken(h.folder);
  const api = await serve({ token, routes: routes(h, r) });
  t.after(async () => { r.close(); await api.close(); h.close(); });
  const go = (m, p, b) => call(api.port, token, m, p, b);
  assert.equal((await call(api.port, null, 'GET', '/v1/state')).status, 401);
  const agent = (await go('POST', '/v1/agents', { name: 'Ari', profession: 'Architect', provider: { kind: 'scripted', script: [{ tool: { name: 'write_file', arguments: { path: 'a.txt', content: 'A' } } }, { say: 'ok' }] } })).body;
  const project = (await go('POST', '/v1/projects', { name: 'Base' })).body;
  assert.equal((await go('POST', '/v1/tasks', { projectId: project.id, agentId: agent.id, title: 'T', goal: 'G', parentId: agent.id })).status, 400);
  const task = (await go('POST', '/v1/tasks', { projectId: project.id, agentId: agent.id, title: 'T', goal: 'G' })).body;
  await r.idle();
  const state = (await go('GET', '/v1/state')).body;
  assert.equal(state.runner.active, true);
  assert.equal(state.approvals.length, 1);
  assert.equal((await call(api.port, null, 'GET', '/v1/core-summary')).status, 401);
  const summary = await go('GET', '/v1/core-summary');
  assert.equal(summary.status, 200);
  assert.deepEqual(summary.body, { version: 1, operation: 'core_summary', edition: 'electron',
    available: true, dispatch_paused: false,
    tasks: { queued: 0, running: 0, waiting: 1, done: 0, failed: 0, cancelled: 0, other: 0 } });
  assert.equal(h.task(task.id).status, 'approval');
  const tracePath = '/v1/task-trace/' + task.id;
  assert.equal((await call(api.port, null, 'GET', tracePath)).status, 401);
  assert.deepEqual((await go('GET', tracePath)).body,
    { version: 1, operation: 'task_trace', edition: 'electron', available: true,
      state: 'waiting', recent: ['queued', 'running', 'waiting'] });
  assert.deepEqual((await go('GET', '/v1/task-trace/00000000-0000-0000-0000-000000000000')).body,
    { version: 1, operation: 'task_trace', edition: 'electron', available: false,
      state: null, recent: [] });


  assert.equal((await go('POST', `/v1/approvals/${state.approvals[0].id}`, { decision: 'approved' })).body.status, 'approved');
  await r.idle();
  const done = (await go('GET', `/v1/tasks/${task.id}`)).body;
  assert.equal(done.status, 'done');
  assert.equal(done.messages.at(-1).content, 'ok');
  const trace = (await go('GET', tracePath)).body;
  assert.deepEqual(trace,
    { version: 1, operation: 'task_trace', edition: 'electron', available: true,
      state: 'done', recent: ['queued', 'running', 'waiting', 'queued', 'running', 'done'] });

  const events = (await go('GET', '/v1/events?after=0&limit=500')).body;
  assert.ok(events.some(e => e.type === 'approval.decided'));
  assert.equal((await go('GET', '/v1/events?after=-1')).status, 400);
  assert.equal((await go('POST', `/v1/tasks/${task.id}/cancel`, {})).status, 400);
  assert.equal((await go('POST', '/v1/stop', {})).body.paused, true);
  const stopped = (await go('GET', '/v1/core-summary')).body;
  assert.equal(stopped.dispatch_paused, true);
  assert.equal(stopped.tasks.waiting, 0);
  assert.equal(stopped.tasks.done, 1);
  assert.equal((await go('POST', '/v1/resume', {})).body.paused, false);
});

// The command line must hand the runner the owner's native Claude Code, or the claude-code
// provider can never run headless. A shell shim is refused; a native binary is used (here the
// node binary stands in, so the call itself fails, but with Claude Code's error, not "not found").
test('smoke finds a native claude on PATH and refuses a shim', { skip: process.platform === 'win32' && 'needs symlink rights' }, async () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-claude-bin-'));
  const saved = process.env.PATH;
  const run = async () => { const lines = []; await main(['smoke', '--provider', 'claude-code'], (l) => lines.push(l)); return lines.join('\n'); };
  try {
    fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\necho hi\n', { mode: 0o755 });
    process.env.PATH = bin;
    assert.match(await run(), /No native Claude Code executable/);
    fs.rmSync(path.join(bin, 'claude'));
    fs.symlinkSync(process.execPath, path.join(bin, 'claude'));
    const text = await run();
    assert.doesNotMatch(text, /No native Claude Code executable/);
    assert.match(text, /Claude Code did not answer|SMOKE FAILED/);
  } finally { process.env.PATH = saved; fs.rmSync(bin, { recursive: true, force: true }); }
});

test('task context lists what the next model call would hold, as estimates, and changes nothing', async t => {
  const dir = tmp(t), world = path.join(dir, 'world');
  const script = path.join(dir, 'turns.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Looking.', tool: { name: 'list_files', arguments: {} } }, { say: 'Done.' }]));
  await cli('agent', 'add', '--dir', world, '--name', 'Ada', '--provider', 'scripted', '--script', script);
  await cli('project', 'add', '--dir', world, '--name', 'Garden');
  const id = /Queued ([0-9a-f-]{36})/.exec((await cli('task', 'add', '--dir', world, '--project', 'garden', '--agent', 'ada', '--title', 'Look', '--goal', 'List the files')).text)[1];
  const before = await cli('task', 'context', id, '--dir', world);
  assert.equal(before.code, 0);
  assert.match(before.text, /estimates/);
  assert.match(before.text, /^\s+\d+\s+system prompt$/m);
  assert.match(before.text, /^\s+\d+\s+goal$/m);
  assert.match(before.text, /^\s+\d+\s+tool definition: list_files$/m);
  assert.match(before.text, /Token budget: 0 of 60000 used, 60000 left\./);
  await cli('run', '--dir', world);
  const read = () => { const h = new Harness(world); try { return [h.events.list({ limit: 1000 }).length, h.task(id).updatedAt]; } finally { h.close(); } };
  const was = read();
  const after = await cli('task', 'context', id, '--dir', world);
  assert.match(after.text, /^\s+\d+\s+reply 1$/m);
  assert.match(after.text, /^\s+\d+\s+result 1: list_files$/m);
  assert.deepEqual(read(), was);
  const rows = [...after.text.matchAll(/^\s+(\d+)\s+\S/gm)].map(m => Number(m[1]));
  assert.equal(rows.reduce((a, b) => a + b, 0), Number(/About (\d+) tokens in all/.exec(after.text)[1]));
  await assert.rejects(main(['task', 'context', '--dir', world]), /task context <task id>/);
});
