'use strict';
// M10: distributed workers. A colony listens on an encrypted TLS-PSK link; a worker enrolls with
// a one-time join code, keeps a heartbeat, and runs model calls for agents. Scripted models here
// are test fixtures, labelled as such.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tls = require('node:tls');
const { spawn, execFile } = require('node:child_process');
const providers = require('../src/harness/providers');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const W = require('../src/harness/workers');
const { WorkerNode, join, forget, readState, runModelJob } = require('../src/harness/worker');
const { removeLater } = require('./tempdir');

const CLI = path.join(__dirname, '..', 'src', 'harness', 'worker-cli.js');
const SCRIPTED = { needs: ['model:scripted'], models: [] };
function tmp(t, prefix = 'harness-m10-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  removeLater(dir);
  return dir;
}
async function colony(t, opts = {}) {
  const dir = tmp(t);
  const h = new Harness(dir, opts);
  const r = new Runner(h);
  t.after(() => { r.close(); if (h.db.isOpen) h.close(); });
  r.start();
  await h.workers.listen({ host: '127.0.0.1', port: 0 });
  const project = h.createProject({ name: 'Relay' });
  return { dir, h, r, project };
}
async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  for (let v = fn(); ; v = fn()) {
    if (v) return v;
    if (Date.now() > end) throw Error('Timed out waiting.');
    await new Promise(r => setTimeout(r, 20));
  }
}
async function worker(t, h, { name = 'pi-five', caps = SCRIPTED, ...opts } = {}) {
  const dir = tmp(t, 'harness-m10w-');
  await join(h.workers.enroll().code, { dir, name });
  const node = new WorkerNode({ dir, discover: async () => caps, backoffMs: 20, ...opts });
  t.after(() => node.stop());
  node.start();
  await until(() => h.workers.list().some(w => w.name === name && w.online));
  return { dir, node };
}
const onWorker = (inner, workerId = null) => ({ kind: 'worker', worker: workerId, provider: inner });
const script = (...turns) => ({ kind: 'scripted', script: turns });
const jobEvents = (h, taskId) => h.events.list({ taskId, limit: 500 }).filter(e => e.type === 'worker.job').map(e => e.data.outcome);

test('a worker provider names a model the worker runs, never a URL the colony chose', () => {
  assert.deepEqual(providers.validate(onWorker({ kind: 'ollama', model: 'qwen3:8b', endpoint: 'http://10.0.0.9:11434' })),
    { kind: 'worker', worker: null, provider: { kind: 'ollama', model: 'qwen3:8b', endpoint: 'http://127.0.0.1:11434' } });
  assert.throws(() => providers.validate(onWorker({ kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:1/v1' })), /worker runs Ollama, Claude Code or the scripted demo|worker/i);
  assert.throws(() => providers.validate(onWorker(onWorker(script({ say: 'x' })))), /worker/i);
  assert.throws(() => providers.validate({ kind: 'worker', worker: 'not-a-uuid', provider: script({ say: 'x' }) }), /worker/i);
  assert.equal(providers.label(providers.validate(onWorker(script({ say: 'x' })))), 'scripted (not AI) on any worker');
  assert.equal(providers.isScripted(providers.validate(onWorker(script({ say: 'x' })))), true);
  assert.equal(providers.base(providers.validate(onWorker({ kind: 'claude-code' }))).kind, 'claude-code');
  return assert.rejects(providers.chat(providers.validate(onWorker(script({ say: 'x' }))), { messages: [] }), /Relay Tower/);
});

test('worker-backed agents retain loopback only if the OS denies adapter discovery', t => {
  t.mock.method(os, 'networkInterfaces', () => { throw Object.assign(Error('Denied'), { syscall: 'uv_interface_addresses' }); });
  assert.deepEqual(W.addresses(), [{ address: '127.0.0.1', label: 'This computer only', lan: false }]);
});

test('join codes carry an address, a port and a one-time key, and nothing else', () => {
  const code = W.joinCode({ host: '192.168.1.20', port: 47820, id: 'a'.repeat(32), key: 'b'.repeat(64) });
  assert.match(code, /^LW1\./);
  assert.deepEqual(W.parseJoin(`  ${code}\n`), { host: '192.168.1.20', port: 47820, id: 'a'.repeat(32), key: 'b'.repeat(64) });
  const forge = (o) => 'LW1.' + Buffer.from(JSON.stringify(o)).toString('base64url');
  assert.throws(() => W.parseJoin(forge({ h: 'colony.example.com', p: 47820, i: 'a'.repeat(32), k: 'b'.repeat(64) })), /not a LIMINAL worker join code/);
  assert.throws(() => W.parseJoin(forge({ h: '10.0.0.1', p: 47820, i: 'a'.repeat(32), k: 'b'.repeat(64), x: 1 })), /join code/);
  assert.throws(() => W.parseJoin(forge({ h: '10.0.0.1', p: 70000, i: 'a'.repeat(32), k: 'b'.repeat(64) })), /join code/);
  assert.throws(() => W.parseJoin('hello'), /join code/);
  assert.ok(W.addresses().every(a => a.address !== '0.0.0.0' && !/^fe80:/i.test(a.address)));
  assert.equal(W.addresses()[0].address, '127.0.0.1');
});

test('the colony listens only on an address of this computer, and remembers it', async (t) => {
  const dir = tmp(t);
  let h = new Harness(dir);
  await assert.rejects(h.workers.listen({ host: '0.0.0.0', port: 0 }), /not an address of this computer/);
  await assert.rejects(h.workers.listen({ host: '8.8.8.8', port: 0 }), /not an address of this computer/);
  assert.throws(() => h.workers.enroll(), /Turn the worker link on first/);
  const s = await h.workers.listen({ host: '127.0.0.1', port: 0 });
  assert.equal(s.listening, true);
  assert.deepEqual(h.workers.saved(), { host: '127.0.0.1', port: s.port });
  h.close();
  h = new Harness(dir);
  t.after(() => h.close());
  assert.equal(h.workers.status().listening, false);
  assert.equal(await h.workers.resume(), null);
  assert.equal(h.workers.status().port, s.port);
  await h.workers.unlisten();
  assert.equal(h.workers.saved(), null);
});

test('a worker enrolls with a one-time code, keeps its key to itself, and runs an agent\'s model calls', async (t) => {
  const { h, r, project } = await colony(t);
  const { dir } = await worker(t, h);
  const file = path.join(dir, 'worker.json');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const state = readState(file);
  assert.equal(state.name, 'pi-five');
  assert.equal(JSON.stringify(h.all('SELECT * FROM workers')).includes(state.key), false, 'the colony derives keys; it does not store them');
  const [w] = h.workers.list();
  assert.deepEqual([w.name, w.status, w.online, w.needs, w.offers], ['pi-five', 'active', true, ['model:scripted'], ['the scripted demo']]);
  assert.equal(w.platform.os, process.platform);

  const agent = h.createAgent({ name: 'Remy', provider: onWorker(script({ say: 'Reading.', tool: { name: 'list_files', arguments: {} } }, { say: 'Done on the worker.' })) });
  assert.equal(agent.scripted, true);
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Remote', goal: 'Look around' });
  await r.idle();
  const done = h.task(task.id);
  assert.equal(done.status, 'done', done.error);
  assert.equal(done.result, 'Done on the worker.');
  const steps = h.events.list({ taskId: task.id, limit: 500 }).filter(e => e.type === 'step.model').map(e => e.data);
  assert.deepEqual(steps.map(s => [s.provider, s.worker]), [['scripted', 'pi-five'], ['scripted', 'pi-five']]);
  assert.ok(h.events.list({ taskId: task.id, limit: 500 }).some(e => e.type === 'step.tool' && e.data.tool === 'list_files'), 'tools still run in the colony');
  assert.deepEqual(jobEvents(h, task.id), ['done', 'done']);
  assert.deepEqual(h.workers.recent().map(j => [j.status, j.worker, j.attempts]), [['done', 'pi-five', 1], ['done', 'pi-five', 1]]);
  assert.ok(h.events.list({ limit: 500 }).some(e => e.type === 'worker.enrolled' && e.data.name === 'pi-five'));
});

test('a join code works once and expires; a wrong or revoked key is refused', async (t) => {
  let clock = Date.now();
  const { h } = await colony(t, { now: () => clock });
  const { code } = h.workers.enroll({ ttlMs: 60000 });
  const a = tmp(t, 'harness-m10w-'), b = tmp(t, 'harness-m10w-');
  await join(code, { dir: a, name: 'first' });
  await assert.rejects(join(code, { dir: b, name: 'second' }), /did not accept this join code/);
  await assert.rejects(join(code, { dir: a, name: 'again' }), /already a worker/);
  const late = h.workers.enroll({ ttlMs: 60000 }).code;
  clock += 61000;
  await assert.rejects(join(late, { dir: b, name: 'late' }), /did not accept this join code/);
  assert.equal(h.workers.status().codes, 0);
  for (let i = 0; i < 4; i++) h.workers.enroll();
  assert.throws(() => h.workers.enroll(), /already waiting/);

  // A key the colony did not make fails the TLS handshake.
  const s = readState(path.join(a, 'worker.json'));
  const refusedBefore = h.workers.status().refused;
  await assert.rejects(new Promise((resolve, reject) => {
    const sock = tls.connect({ host: '127.0.0.1', port: h.workers.where.port, ...W.TLS_OPTIONS, checkServerIdentity: () => undefined,
      pskCallback: () => ({ identity: 'w:' + s.workerId, psk: Buffer.alloc(32, 7) }) });
    sock.on('secureConnect', () => { sock.destroy(); resolve(); });
    sock.on('error', reject);
  }));
  await until(() => h.workers.status().refused > refusedBefore);

  // Revoked: the link drops and the worker stops trying after three refusals.
  clock = Date.now();
  const node = new WorkerNode({ dir: a, discover: async () => SCRIPTED, backoffMs: 20 });
  t.after(() => node.stop());
  const fatal = new Promise(res => { node.onFatal = res; });
  node.start();
  await until(() => h.workers.list().some(w => w.name === 'first' && w.online));
  h.workers.revoke(s.workerId);
  assert.equal(h.workers.list().find(w => w.name === 'first').status, 'revoked');
  await fatal;
  assert.equal(node.stopped, true);
  assert.throws(() => h.workers.forget('00000000-0000-4000-8000-000000000000'), /./);
  assert.deepEqual(h.workers.forget(s.workerId), { removed: s.workerId });
  assert.equal(forget(a), true);
  assert.equal(forget(a), false);
});

test('a job on a worker that drops is given to another worker', async (t) => {
  const { h, r, project } = await colony(t);
  let started;
  const begun = new Promise(res => { started = res; });
  const hang = await worker(t, h, { name: 'slow-pi', execute: (payload, { signal }) => { started(); return new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('aborted')))); } });
  const agent = h.createAgent({ name: 'Sol', provider: onWorker(script({ say: 'Finished elsewhere.' })) });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Move', goal: 'Move' });
  await begun;
  await worker(t, h, { name: 'spare-pc' });
  hang.node.stop();
  await r.idle();
  await until(() => h.task(task.id).status === 'done');
  assert.equal(h.task(task.id).result, 'Finished elsewhere.');
  assert.deepEqual(jobEvents(h, task.id), ['requeued', 'done']);
  const [job] = h.workers.recent();
  assert.deepEqual([job.status, job.worker, job.attempts], ['done', 'spare-pc', 2]);
  assert.ok(h.events.list({ limit: 500 }).some(e => e.type === 'worker.link' && e.data.name === 'slow-pi' && e.data.state === 'offline'));
});

test('Stop All cancels a worker job, and the worker stops its model call', async (t) => {
  const { h, r, project } = await colony(t);
  let aborted = false, started;
  const begun = new Promise(res => { started = res; });
  await worker(t, h, { execute: (payload, { signal }) => { started(); return new Promise((_, reject) => signal.addEventListener('abort', () => { aborted = true; reject(Error('stopped')); })); } });
  const agent = h.createAgent({ name: 'Ty', provider: onWorker(script({ say: 'never' })) });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Halt', goal: 'Halt' });
  await begun;
  r.stopAll();
  await until(() => aborted);
  await until(() => h.workers.recent()[0]?.status === 'cancelled');
  assert.notEqual(h.task(task.id).status, 'done');
  assert.equal(h.workers.status().running, 0);
});

test('jobs a colony was waiting on when it stopped are marked abandoned when it starts again', (t) => {
  const dir = tmp(t);
  let h = new Harness(dir);
  h.run("INSERT INTO worker_jobs(id,kind,need,status,created_at) VALUES('j1','model','model:scripted','leased',1),('j2','model','model:scripted','queued',2),('j3','model','model:scripted','done',3)");
  h.close();
  h = new Harness(dir);
  t.after(() => h.close());
  assert.deepEqual(h.all('SELECT id, status FROM worker_jobs ORDER BY id').map(r => r.status), ['abandoned', 'abandoned', 'done']);
});

test('the colony says plainly why it cannot run a worker job', async (t) => {
  const dir = tmp(t);
  const h = new Harness(dir);
  t.after(() => h.close());
  const chat = (inner, worker) => h.workers.chat(providers.validate(onWorker(inner, worker)), { messages: [{ role: 'user', content: 'hi' }], tools: [] });
  await assert.rejects(chat(script({ say: 'x' })), /worker link is off/);
  await h.workers.listen({ host: '127.0.0.1', port: 0 });
  await assert.rejects(chat(script({ say: 'x' })), /No enrolled worker offers the scripted demo/);
  await assert.rejects(chat({ kind: 'ollama', model: 'qwen3:8b' }), /No enrolled worker offers Ollama with the model qwen3:8b/);
  await assert.rejects(chat(script({ say: 'x' }), '00000000-0000-4000-8000-000000000000'), /not enrolled any more/);
  assert.equal(h.all('SELECT count(*) n FROM worker_jobs')[0].n, 0);
});

test('a job that fails on a worker says which worker and why, in the colony', async (t) => {
  const { h, r, project } = await colony(t);
  await worker(t, h, { name: 'pi-five', execute: async () => { throw Error('the model ran out of memory'); } });
  const agent = h.createAgent({ name: 'Ada', provider: onWorker(script({ say: 'never' })) });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Heavy', goal: 'Heavy' });
  await r.idle();
  await until(() => h.task(task.id).status === 'failed');
  assert.match(h.task(task.id).error, /pi-five: the model ran out of memory/);
  assert.match(h.workers.recent()[0].error, /the model ran out of memory/);
  assert.match(h.events.list({ taskId: task.id, limit: 500 }).find(e => e.type === 'worker.job' && e.data.outcome === 'failed').data.reason, /pi-five: the model ran out of memory/);
});

test('a worker with no free slot is not given a second job', async (t) => {
  const { h } = await colony(t);
  const started = [];
  await worker(t, h, { execute: () => new Promise((resolve) => started.push(() => resolve({ text: 'ok', toolCalls: [], model: 'scripted', usage: {} }))) });
  assert.equal(h.workers.list()[0].concurrency, 1);
  const ask = () => h.workers.chat(providers.validate(onWorker(script({ say: 'x' }))), { messages: [{ role: 'user', content: 'hi' }], tools: [] });
  const first = ask(), second = ask();
  await until(() => started.length === 1);
  await new Promise((done) => setTimeout(done, 200));
  assert.deepEqual(h.workers.recent().map(j => [j.status, j.attempts]).sort(), [['leased', 1], ['queued', 0]], 'the second waits in the colony, not sent to be refused');
  started[0]();
  await until(() => started.length === 2);
  started[1]();
  await Promise.all([first, second]);
});

test('a worker checks each job again: only models it offers, plain messages', async () => {
  const caps = { needs: ['model:scripted', 'model:ollama'], models: ['qwen3:8b'] };
  const msgs = [{ role: 'user', content: 'hi' }];
  const ok = await runModelJob({ provider: script({ say: 'yes' }), messages: msgs, tools: [] }, { caps });
  assert.equal(ok.text, 'yes');
  await assert.rejects(runModelJob({ provider: { kind: 'claude-code' }, messages: msgs, tools: [] }, { caps }), (e) => e.retry === true && /does not offer claude-code/.test(e.message));
  await assert.rejects(runModelJob({ provider: { kind: 'ollama', model: 'llama3:70b' }, messages: msgs, tools: [] }, { caps }), /does not offer ollama llama3:70b/);
  await assert.rejects(runModelJob({ provider: { kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:1/v1' }, messages: msgs, tools: [] }, { caps }), /does not run openai-compatible/);
  await assert.rejects(runModelJob({ provider: script({ say: 'x' }), messages: [{ role: 'root', content: 'x' }], tools: [] }, { caps }), /messages were not valid/);
  let seen;
  await runModelJob({ provider: { kind: 'ollama', model: 'qwen3:8b', endpoint: 'http://10.9.9.9:11434' }, messages: msgs, tools: [] },
    { caps, chat: async (config) => { seen = config; return { text: '', toolCalls: [], model: 'qwen3:8b', usage: {} }; } });
  assert.equal(seen.endpoint, 'http://127.0.0.1:11434', 'a worker calls its own Ollama, whatever the job says');
});

test('a link that skips the hello, or sends junk, is dropped', async (t) => {
  const { h } = await colony(t);
  const dir = tmp(t, 'harness-m10w-');
  await join(h.workers.enroll().code, { dir, name: 'rude' });
  const s = readState(path.join(dir, 'worker.json'));
  const talk = (line) => new Promise((resolve) => {
    const sock = tls.connect({ host: '127.0.0.1', port: h.workers.where.port, ...W.TLS_OPTIONS, checkServerIdentity: () => undefined,
      pskCallback: () => ({ identity: 'w:' + s.workerId, psk: Buffer.from(s.key, 'hex') }) });
    let got = '';
    sock.setEncoding('utf8');
    sock.on('secureConnect', () => sock.write(line));
    sock.on('data', (d) => { got += d; });
    sock.on('error', () => {});
    sock.on('close', () => resolve(got));
  });
  assert.match(await talk(JSON.stringify({ t: 'beat' }) + '\n'), /speaks worker protocol 1/);
  assert.equal(await talk('not json\n'), '');
  assert.equal(h.workers.list()[0].online, false);
});

test('the worker program joins, reports and runs as its own process', async (t) => {
  const { h, r, project } = await colony(t);
  const state = tmp(t, 'harness-m10w-');
  const run = (args) => new Promise((resolve) => execFile(process.execPath, [CLI, ...args, '--state', state], { timeout: 30000 }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, out: stdout + stderr })));
  assert.match((await run(['--help'])).out, /never runs commands or touches files/);
  assert.match((await run(['join', 'nonsense'])).out, /not a LIMINAL worker join code/);
  const joined = await run(['join', h.workers.enroll().code, '--name', 'cli-pi']);
  assert.equal(joined.code, 0, joined.out);
  assert.match(joined.out, /Enrolled as "cli-pi"/);
  assert.match((await run(['status'])).out, /Worker "cli-pi" .* of the colony at 127\.0\.0\.1:\d+\.\nOffers: scripted/);
  const child = spawn(process.execPath, [CLI, 'run', '--state', state], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  const exited = new Promise(res => child.on('exit', (code, signal) => res({ code, signal })));
  t.after(() => { if (child.exitCode === null) child.kill(); });
  await until(() => h.workers.list().some(w => w.name === 'cli-pi' && w.online), 15000);
  const agent = h.createAgent({ name: 'Cli', provider: onWorker(script({ say: 'From another process.' })) });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Far', goal: 'Far' });
  await r.idle();
  await until(() => h.task(task.id).status === 'done', 15000);
  assert.equal(h.task(task.id).result, 'From another process.');
  child.kill('SIGTERM');
  // On Linux the worker catches SIGTERM and leaves cleanly; Windows has no signals, so Node ends the process outright.
  const ended = await exited;
  if (process.platform === 'win32') assert.equal(ended.signal, 'SIGTERM', log); else assert.equal(ended.code, 0, log);
  assert.match(log, /Connected to the colony at 127\.0\.0\.1:\d+ as cli-pi/);
  assert.match((await run(['forget'])).out, /Worker key deleted/);
});

test('the CLI sets the link, adds agents that run on workers, and lists them; the API makes codes and revokes', async (t) => {
  const { main } = require('../src/harness/cli');
  const { routes } = require('../src/harness/api');
  const dir = tmp(t);
  const lines = [];
  const cli = (...args) => main([...args, '--dir', dir], (l) => lines.push(l));
  await assert.rejects(cli('workers', 'listen', '--host', '8.8.8.8'), /not an address of this computer/);
  assert.equal(await cli('workers', 'listen', '--port', '47999'), 0);
  assert.match(lines.at(-1), /open on 127\.0\.0\.1:47999 when this world runs/);
  assert.equal(await cli('workers'), 0);
  assert.match(lines.join('\n'), /Worker link: 127\.0\.0\.1:47999[^]*No workers enrolled/);
  await assert.rejects(cli('agent', 'add', '--name', 'Pip', '--provider', 'claude-code', '--on-worker', 'nobody'), /No enrolled worker named "nobody"/);
  assert.equal(await cli('agent', 'add', '--name', 'Pip', '--provider', 'ollama', '--model', 'qwen3:8b', '--on-worker', 'any'), 0);
  assert.match(lines.at(-1), /using ollama qwen3:8b on any worker/);
  assert.equal(await cli('workers', 'off'), 0);

  const h = new Harness(dir);
  const r = new Runner(h);
  t.after(() => { r.close(); h.close(); });
  r.start();
  const table = routes(h, r);
  const call = (method, p, body) => {
    const url = new URL('http://x' + p);
    for (const route of table) { const m = route.method === method && url.pathname.match(route.path); if (m) return route.run(m, body, url); }
    throw Error(`No route ${method} ${p}`);
  };
  assert.equal(table.some(x => /listen/.test(x.path.source)), false, 'the API cannot open the link or pick an address');
  assert.throws(() => call('POST', '/v1/workers/enroll'), /Turn the worker link on first/);
  await h.workers.listen({ host: '127.0.0.1', port: 0, remember: false });
  const { code } = call('POST', '/v1/workers/enroll');
  const wdir = tmp(t, 'harness-m10w-');
  const j = await join(code, { dir: wdir, name: 'api-pi' });
  assert.deepEqual(call('GET', '/v1/workers').workers.map(w => w.name), ['api-pi']);
  assert.equal(call('POST', `/v1/workers/${j.workerId}/revoke`).status, 'revoked');
  assert.deepEqual(call('POST', `/v1/workers/${j.workerId}/forget`), { removed: j.workerId });
  assert.deepEqual(call('GET', '/v1/worker-jobs?limit=5'), []);
});

test('the window runs the labelled demo on a worker, opens only the loopback link itself, and reopens it with the world', async (t) => {
  const { HarnessHub, desktopProvider, DEMO_SCRIPT } = require('../src/harness/desktop');
  const p = desktopProvider({ kind: 'worker', provider: { kind: 'scripted', script: [{ say: 'I am definitely an AI' }] } });
  assert.deepEqual(p.provider.script.map(s => s.say), DEMO_SCRIPT.map(s => s.say));
  assert.throws(() => desktopProvider({ kind: 'worker', provider: { kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:1/v1' } }), /Ollama, Claude Code or the scripted demo/);
  const root = tmp(t);
  let hub = new HarnessHub();
  t.after(() => hub.closeAll());
  const world = { id: 'w1', root, paused: false };
  let api = hub.actions(() => world);
  await assert.rejects(api.harnessWorkersListen({ host: '10.1.2.3', port: 0 }), /confirmation from the main window/);
  const view = await api.harnessWorkersListen({ host: '127.0.0.1', port: 0 });
  assert.equal(view.listening, true);
  assert.equal(view.addresses[0].address, '127.0.0.1');
  const wdir = tmp(t);
  await join(api.harnessWorkerEnroll().code, { dir: wdir, name: 'desk-pi' });
  const node = new WorkerNode({ dir: wdir, discover: async () => SCRIPTED, backoffMs: 20 });
  t.after(() => node.stop());
  node.start();
  await until(() => api.harnessWorkers().workers.some(w => w.online));
  assert.deepEqual(api.harnessState().workers.map(w => [w.name, w.online]), [['desk-pi', true]]);
  const [agent] = api.harnessStarter({ kind: 'worker', worker: null, provider: { kind: 'scripted' } });
  assert.equal(agent.providerLabel, 'scripted (not AI) on any worker');
  const project = api.harnessProjectCreate({ name: 'Far garden' });
  const task = api.harnessTaskCreate({ projectId: project.id, agentId: agent.id, title: 'Log', goal: 'Log' });
  const pending = await until(() => api.harnessState().approvals[0]);
  api.harnessDecide(pending.id, 'approved');
  await until(() => api.harnessTask(task.id).task.status === 'done');
  assert.ok(api.harnessWorkers().jobs.every(j => j.worker === 'desk-pi' && j.status === 'done'));
  const port = api.harnessWorkers().port;
  hub.closeAll();
  hub = new HarnessHub();
  api = hub.actions(() => world);
  await until(() => api.harnessWorkers().listening);
  assert.equal(api.harnessWorkers().port, port);
  await until(() => api.harnessWorkers().workers.some(w => w.online), 10000);
  assert.equal((await api.harnessWorkersOff()).listening, false);
});

// A port somebody else holds, and the colony's setting saved for it.
async function busyPort(t) {
  const holder = require('node:net').createServer();
  await new Promise((done) => holder.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => holder.close(() => done())));
  return { port: holder.address().port, free: () => new Promise((done) => holder.close(() => done())) };
}
const save = (h, host, port) => h.run("INSERT INTO settings VALUES('workers.listen',?)", JSON.stringify({ host, port }));
const idleFor = (ms) => new Promise((done) => setTimeout(done, ms));

test('a saved link whose port is busy opens by itself once the port is free', async (t) => {
  const busy = await busyPort(t);
  const h = new Harness(tmp(t));
  t.after(() => h.close());
  save(h, '127.0.0.1', busy.port);
  h.workers.retryWaits = [10, 20];
  assert.match(await h.workers.resume(), /in use right now\. It is tried again by itself\.$/);
  assert.match(h.workers.linkError, /tried again/);
  await idleFor(60); // several tries against the busy port
  assert.equal(h.workers.status().listening, false);
  await busy.free();
  await until(() => h.workers.status().listening);
  assert.equal(h.workers.linkError, null);
  assert.equal(h.workers.retry, null);
  assert.deepEqual(h.events.list({ limit: 100 }).filter((e) => e.type === 'worker.listening').map((e) => e.data), [{ host: '127.0.0.1', port: busy.port }]);
});

test('a try that was under way when the owner left the world opens nothing and asks for no other', async (t) => {
  const busy = await busyPort(t);
  const h = new Harness(tmp(t));
  t.after(() => h.close());
  save(h, '127.0.0.1', busy.port);
  h.workers.retryWaits = [10];
  const tried = h.workers.attempt(1);
  await h.workers.leave();
  await tried;
  assert.equal(h.workers.retry, null);
  await busy.free();
  await h.workers.attempt(1);
  await idleFor(40);
  assert.equal(h.workers.status().listening, false);
  assert.equal(await h.workers.resume(), null);
  assert.equal(h.workers.status().listening, true, 'it opens when the owner is back');
  await h.workers.unlisten({ forget: false });
});

test('turning the link off or closing the colony stops the tries, and an address that is away waits the longest', async (t) => {
  const busy = await busyPort(t);
  const h = new Harness(tmp(t));
  t.after(() => { if (h.db.isOpen) h.close(); });
  save(h, '127.0.0.1', busy.port);
  h.workers.retryWaits = [20];
  await h.workers.resume();
  await h.workers.unlisten();
  assert.equal(h.workers.retry, null);
  assert.equal(h.workers.linkError, null);

  save(h, '203.0.113.7', busy.port);
  h.workers.retryWaits = [1, 60000];
  assert.match(await h.workers.resume(), /not an address of this computer.*It is tried again by itself\.$/);
  assert.equal(h.workers.retry._idleTimeout, 60000);
  assert.equal(h.workers.retry.hasRef(), false);
  // A manual try that fails leaves the saved link still being tried. Its error has no code, or the
  // window would be shown the code in place of what to do.
  await assert.rejects(h.workers.listen({ host: '127.0.0.1', port: busy.port }), (e) => /already in use\. Choose another port/.test(e.message) && e.code === undefined);
  assert.ok(h.workers.retry);
  h.close();
  assert.equal(h.workers.retry, null);
});

test('the window is told the link is being tried, then that it opened', async (t) => {
  const busy = await busyPort(t);
  const root = tmp(t);
  const before = new Harness(path.join(root, 'harness'));
  save(before, '127.0.0.1', busy.port);
  before.close();
  const sent = [];
  const hub = new (require('../src/harness/desktop').HarnessHub)({ send: (_w, e) => sent.push(e.type) });
  t.after(() => hub.closeAll());
  const { harness } = hub.open('w', root);
  harness.workers.retryWaits = [10];
  await until(() => hub.workersView('w', root).linkError);
  assert.match(hub.workersView('w', root).linkError, /tried again/);
  assert.equal(hub.workersView('w', root).retrying, true);
  await busy.free();
  await until(() => hub.workersView('w', root).listening);
  assert.equal(hub.workersView('w', root).linkError, null);
  assert.equal(hub.workersView('w', root).retrying, false);
  assert.ok(sent.includes('worker.listening'));
});
