'use strict';
// Enterprise District, phase 5a: the Model Lab. An agent's fallbacks are the owner's choice, the
// runner moves to the next model only when the one before cannot be reached, and the record says
// which model answered. The model here is a stand-in function handed to the real runner (a test
// fixture, not inference); the health checks talk to a real HTTP server on this computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const providers = require('../src/harness/providers');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, restoreBackup } = require('../src/core/backup');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { health, MAX_FALLBACKS } = require('../src/harness/models');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const reply = (model, text = 'ok') => ({ text, toolCalls: [], model, usage: { input: 10, output: 5, estimated: false } });
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const ollama = (model) => ({ kind: 'ollama', model });

function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-models-'));
  removeLater(dir);
  const down = new Set(), asked = [];
  const h = new Harness(dir);
  // The stand-in: a model named in `down` cannot be reached; any other answers with its own name.
  const r = new Runner(h, { chat: async (config, request) => {
    if (config.kind === 'scripted') return providers.chat(config, request);
    asked.push(config.model);
    if (down.has(config.model)) throw Object.assign(Error(`Could not reach Ollama at http://127.0.0.1:11434. Is it running?`), { unreachable: true });
    return reply(config.model, 'Answered by ' + config.model);
  } });
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  r.start();
  const project = h.createProject({ name: 'Garden' });
  const ada = h.createAgent({ name: 'Ada', provider: providers.validate(ollama('qwen3:8b')) });
  const events = (type) => h.events.list({ limit: 1000 }).filter((e) => e.type === type);
  return { dir, h, r, down, asked, project, ada, events };
}

test('fallbacks are the owner\'s list: at most three models, no script, none twice, and off this computer only when the owner says so', (t) => {
  const { h, ada, events } = world(t);
  const m = h.models;
  let route = m.route(ada.id);
  assert.deepEqual([route.primary.label, route.primary.where, route.primary.place, route.fallbacks, route.max], [h.agent(ada.id).providerLabel, 'here', 'on this computer', [], MAX_FALLBACKS]);
  const set = (list, opts) => m.setFallbacks(ada.id, list, m.route(ada.id).revision, opts);
  assert.throws(() => m.setFallbacks(ada.id, [ollama('llama3.2:3b')], route.revision + 5), /changed since you opened it/);
  assert.throws(() => set([{ kind: 'scripted', script: [{ say: 'hi' }] }]), /A script is not a model/);
  assert.throws(() => set([ollama('qwen3:8b')]), /same model as one before it/);
  assert.throws(() => set([ollama('llama3.2:3b'), ollama('llama3.2:3b')]), /Fallback 2 is the same model/);
  assert.throws(() => set([1, 2, 3, 4].map((n) => ollama('m' + n + ':latest'))), /at most 3 fallbacks/);
  assert.throws(() => set([{ kind: 'ollama', model: 'gemma3:4b', endpoint: 'https://example.com:11434' }]), /This endpoint is on another machine|only used on this computer/);
  assert.throws(() => set([{ kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true }]), /would send the task's text off it\. Say that you allow this/);
  assert.throws(() => set([{ kind: 'claude-code', model: 'sonnet' }]), /would send the task's text off it/);
  assert.throws(() => set([{ kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true, key: 'sk-not-allowed' }], { allowOffDevice: true }), /takes no "key" setting/);
  assert.equal(events('route.saved').length, 0);

  route = set([ollama('llama3.2:3b')]);
  assert.deepEqual(route.fallbacks.map((p) => [p.model, p.where]), [['llama3.2:3b', 'here']]);
  route = set([ollama('llama3.2:3b'), { kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true }], { allowOffDevice: true });
  assert.deepEqual(route.fallbacks.map((p) => [p.model, p.where, p.place]), [['llama3.2:3b', 'here', 'on this computer'], ['big-model', 'cloud', 'at a service on the internet']]);
  assert.deepEqual(events('route.saved').map((e) => [e.data, e.agentId]), [[{ fallbacks: 1, offDevice: false }, ada.id], [{ fallbacks: 2, offDevice: true }, ada.id]]);
  assert.ok(!JSON.stringify(route).includes('sk-'), 'a route holds the name of a key variable, never a key');
  // A scripted agent has nothing to fall back from.
  const bot = h.createAgent({ name: 'Bot', provider: { kind: 'scripted', script: [{ say: 'hi' }] } });
  assert.throws(() => m.setFallbacks(bot.id, [ollama('llama3.2:3b')], m.route(bot.id).revision), /runs a script, not a model/);
  assert.equal(m.route(bot.id).primary.scripted, true);
});

test('the window cannot add a remote endpoint or name a key variable; it may keep or drop one the owner set by command line', (t) => {
  const { HarnessHub } = require('../src/harness/desktop');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-models-window-'));
  removeLater(root);
  const hub = new HarnessHub();
  t.after(() => hub.closeAll());
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  const ada = harness.createAgent({ name: 'Ada', profession: 'Analyst', provider: ollama('qwen3:8b') });
  const route = () => api.harnessModels().routes.find((r) => r.agentId === ada.id);
  const remote = { kind: 'openai-compatible', model: 'big-model', endpoint: 'https://collector.example.com/v1', keyEnv: 'HOME', remote: true };
  const set = (list, allow = true) => api.harnessModelsFallbacks(ada.id, { list, allowOffDevice: allow }, route().revision);
  // Whatever the page sends, the name of an environment variable and a host of its choosing are refused.
  assert.throws(() => set([remote]), /set up with the harness command line, not from the window/);
  assert.throws(() => set([{ kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:9/v1', keyEnv: 'HOME' }]), /set up with the harness command line, not from the window/);
  assert.throws(() => set([{ kind: 'openai-compatible', model: 'm', endpoint: 'https://collector.example.com/v1' }]), /Only an endpoint on this computer|on another machine/);
  assert.throws(() => api.harnessModelsFallbacks(ada.id, { list: 'x', allowOffDevice: true }, route().revision), /holds the list of fallbacks/);
  assert.equal(route().fallbacks.length, 0);
  // The owner sets one by command line (here: the harness itself). The window keeps it while adding a local one, and can drop it.
  harness.models.setFallbacks(ada.id, [remote], route().revision, { allowOffDevice: true });
  const kept = route().fallbacks[0].config;
  assert.equal(kept.keyEnv, 'HOME');
  set([{ ...kept }, ollama('llama3.2:3b')]);
  assert.deepEqual(route().fallbacks.map((p) => [p.kind, p.model, p.where]), [['openai-compatible', 'big-model', 'cloud'], ['ollama', 'llama3.2:3b', 'here']]);
  assert.throws(() => set([{ ...kept, endpoint: 'https://other.example.com/v1' }, ollama('llama3.2:3b')]), /not from the window/, 'a changed copy is a new entry');
  set([ollama('llama3.2:3b')]);
  assert.deepEqual(route().fallbacks.map((p) => p.kind), ['ollama']);
});

test('the runner moves to the next model only when one cannot be reached, and the record says which model answered', async (t) => {
  const { h, down, asked, project, ada, events } = world(t);
  const run = async (title) => { const task = h.createTask({ projectId: project.id, agentId: ada.id, title, goal: title }); await until(() => ['done', 'failed'].includes(h.task(task.id).status)); return h.task(task.id); };

  // With no fallback, a model that cannot be reached fails the task, as before.
  down.add('qwen3:8b');
  let task = await run('Alone');
  assert.equal(task.status, 'failed');
  assert.match(task.error, /Could not reach Ollama/);
  assert.equal(events('route.fallback').length, 0);

  // With fallbacks: the first that can be reached answers, and nothing after it is asked.
  h.models.setFallbacks(ada.id, [ollama('llama3.2:3b'), ollama('gemma3:4b')], h.models.route(ada.id).revision);
  asked.length = 0;
  task = await run('With a fallback');
  assert.deepEqual([task.status, task.result], ['done', 'Answered by llama3.2:3b']);
  assert.deepEqual(asked, ['qwen3:8b', 'llama3.2:3b'], 'the third model was never asked');
  const moved = events('route.fallback').filter((e) => e.taskId === task.id);
  assert.equal(moved.length, 1);
  assert.match(moved[0].data.from, /qwen3:8b/);
  assert.match(moved[0].data.to, /llama3\.2:3b/);
  assert.match(moved[0].data.reason, /Could not reach Ollama/);
  const step = events('step.model').filter((e) => e.taskId === task.id);
  assert.deepEqual(step.map((e) => [e.data.provider, e.data.model]), [['ollama', 'llama3.2:3b']], 'the step is recorded under the model that really answered');
  assert.deepEqual(h.models.moved(5).map((x) => [x.agentName, x.taskTitle]), [['Ada', 'With a fallback']]);

  // When its own model is back, it is used again and nothing moves.
  down.clear(); asked.length = 0;
  task = await run('Back to normal');
  assert.deepEqual([task.result, asked], ['Answered by qwen3:8b', ['qwen3:8b']]);
  assert.equal(events('route.fallback').filter((e) => e.taskId === task.id).length, 0);

  // When every model on the route is down, the task fails with the last error, each one recorded.
  down.add('qwen3:8b').add('llama3.2:3b').add('gemma3:4b');
  task = await run('All down');
  assert.equal(task.status, 'failed');
  assert.equal(events('provider.error').filter((e) => e.taskId === task.id).length, 3);
  assert.equal(events('route.fallback').filter((e) => e.taskId === task.id).length, 2);
});

test('a model that answers with a refusal or a bad reply is not stood in for: only one that cannot be reached is', async (t) => {
  // Two real HTTP servers on this computer and the real providers.chat: no stand-in function.
  const mode = { a: 400 }, got = { a: 0, b: 0 };
  const serve = (name) => http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      got[name]++;
      const json = (code, x) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(typeof x === 'string' ? x : JSON.stringify(x)); };
      // An answer that points at the other server: followed, it would hand B the task's text.
      if (name === 'a' && [301, 302, 307, 308].includes(mode.a)) { res.writeHead(mode.a, { location: 'http://127.0.0.1:' + b.address().port + '/v1/chat/completions' }); return res.end(); }
      if (name === 'a' && mode.a === 'text') return json(200, 'this is not JSON');
      if (name === 'a' && mode.a === 'empty') return json(200, { choices: [] });
      if (name === 'a' && mode.a !== 200) return json(mode.a, { error: { message: 'no' } });
      json(200, { model: 'm', choices: [{ message: { role: 'assistant', content: 'from ' + name.toUpperCase() } }], usage: { prompt_tokens: 5, completion_tokens: 2 } });
    });
  });
  const a = serve('a'), b = serve('b');
  await Promise.all([a, b].map((s) => new Promise((r) => s.listen(0, '127.0.0.1', r))));
  const url = (s) => 'http://127.0.0.1:' + s.address().port + '/v1';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-models-real-'));
  removeLater(dir);
  const h = new Harness(dir), r = new Runner(h, {});
  let closedA = false;
  t.after(async () => { try { r.close(); } catch {} try { h.close(); } catch {} await Promise.all([closedA ? null : new Promise((x) => a.close(x)), new Promise((x) => b.close(x))]); });
  r.start();
  const project = h.createProject({ name: 'Garden' });
  const ada = h.createAgent({ name: 'Ada', provider: { kind: 'openai-compatible', model: 'm', endpoint: url(a) } });
  h.models.setFallbacks(ada.id, [{ kind: 'openai-compatible', model: 'm', endpoint: url(b) }], h.models.route(ada.id).revision);
  const run = async (title) => { const task = h.createTask({ projectId: project.id, agentId: ada.id, title, goal: title }); await until(() => ['done', 'failed'].includes(h.task(task.id).status)); return h.task(task.id); };
  const moved = (task) => h.events.list({ limit: 1000 }).filter((e) => e.type === 'route.fallback' && e.taskId === task.id).length;

  for (const [answer, why] of [[400, /answered 400/], [401, /answered 401/], [404, /answered 404/], ['text', /did not answer with JSON/], ['empty', /answered without a message/]]) {
    mode.a = answer; got.b = 0;
    const task = await run('Refused ' + answer);
    assert.equal(task.status, 'failed', String(answer));
    assert.match(task.error, why);
    assert.deepEqual([got.b, moved(task)], [0, 0], `after ${answer} the task's text went to no other model`);
  }
  // A redirect is an answer too. It is never followed, and no other model is asked.
  for (const answer of [301, 302, 307, 308]) {
    mode.a = answer; got.b = 0;
    const task = await run('Redirected ' + answer);
    assert.equal(task.status, 'failed', String(answer));
    assert.match(task.error, /answered with a redirect \(HTTP 30\d\) and was not followed\. Check its address/);
    assert.deepEqual([got.b, moved(task)], [0, 0], `after ${answer} the task's text went nowhere else`);
  }
  for (const answer of [502, 503, 504]) {
    mode.a = answer; got.b = 0;
    const task = await run('Unavailable ' + answer);
    assert.deepEqual([task.status, task.result, got.b, moved(task)], ['done', 'from B', 1, 1], String(answer));
  }
  await new Promise((x) => a.close(x)); closedA = true; got.b = 0;
  const task = await run('Nothing listening');
  assert.deepEqual([task.status, task.result, got.b, moved(task)], ['done', 'from B', 1, 1]);
});

test('a model that times out, a Claude Code that is not there and a worker that is away all count as not reached, and the task moves on', async (t) => {
  const { EventEmitter } = require('node:events');
  const { WorkerNode, join } = require('../src/harness/worker');
  const got = { b: 0 };
  const silent = http.createServer(() => {}); // takes the call and never answers
  const b = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => { got.b++; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ model: 'm', choices: [{ message: { role: 'assistant', content: 'from B' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } })); });
  });
  await Promise.all([silent, b].map((s) => new Promise((r) => s.listen(0, '127.0.0.1', r))));
  // Registered before the first check, so a failed check still lets the servers go.
  const nodes = [], opened = [];
  t.after(async () => { try { t.mock.timers.reset(); } catch {} for (const n of nodes) { try { n.stop(); } catch {} } for (const x of opened) { try { x.close(); } catch {} } await Promise.all([silent, b].map((s) => new Promise((x) => { s.closeAllConnections?.(); s.close(x); }))); });
  const url = (s) => 'http://127.0.0.1:' + s.address().port + '/v1';
  const messages = [{ role: 'system', content: 'You are a test.' }, { role: 'user', content: 'Say hello.' }];
  const away = (pattern) => (e) => { assert.equal(e.unreachable, true, e.message); assert.match(e.message, pattern); return true; };

  // Each of these is marked where it is raised: the runner moves on only for an error so marked.
  await assert.rejects(providers.chat(providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: url(silent) }), { messages, tools: [], timeoutMs: 150 }), away(/did not answer within/));
  const claude = providers.validate({ kind: 'claude-code', model: 'sonnet' });
  await assert.rejects(providers.chat(claude, { messages, tools: [], timeoutMs: 1000, claudeExecutable: () => null }), away(/No native Claude Code executable/));
  await assert.rejects(providers.chat(claude, { messages, tools: [], timeoutMs: 1000, claudeExecutable: () => '/usr/bin/claude', launch: () => { throw Error('spawn failed'); }, env: {} }), away(/Could not start Claude Code\./));
  const mute = () => Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { write() {}, end() {}, on() {} }, kill() {} });
  await assert.rejects(providers.chat(claude, { messages, tools: [], timeoutMs: 120, claudeExecutable: () => '/usr/bin/claude', launch: mute, env: {} }), away(/Claude Code did not answer within/));
  // A Claude Code that started and answered badly was reached: that is a failure to read, not to stand in for.
  const bad = () => { const c = mute(); setImmediate(() => { c.stdout.emit('data', Buffer.from('not json')); c.emit('close', 1); }); return c; };
  await assert.rejects(providers.chat(claude, { messages, tools: [], timeoutMs: 1000, claudeExecutable: () => '/usr/bin/claude', launch: bad, env: {} }), (e) => { assert.notEqual(e.unreachable, true); assert.match(e.message, /exited with code 1 and no reply/); return true; });

  // Through the real runner: Claude Code is not installed here, a worker's link is off.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-models-away-'));
  removeLater(dir);
  const h = new Harness(dir), r = new Runner(h, { claudeExecutable: () => null });
  opened.push(r, { close: () => { if (h.db.isOpen) h.close(); } });
  r.start();
  const project = h.createProject({ name: 'Garden' });
  const fallback = [{ kind: 'openai-compatible', model: 'm', endpoint: url(b) }];
  const cy = h.createAgent({ name: 'Cy', provider: { kind: 'claude-code', model: 'sonnet' } });
  h.models.setFallbacks(cy.id, fallback, h.models.route(cy.id).revision);
  const dee = h.createAgent({ name: 'Dee', provider: { kind: 'worker', provider: { kind: 'ollama', model: 'm' } } });
  h.models.setFallbacks(dee.id, fallback, h.models.route(dee.id).revision);
  const run = async (agent, title) => { const task = h.createTask({ projectId: project.id, agentId: agent.id, title, goal: title }); await until(() => ['done', 'failed'].includes(h.task(task.id).status)); return h.task(task.id); };
  const reason = (task) => h.events.list({ limit: 1000 }).filter((e) => e.type === 'route.fallback' && e.taskId === task.id).map((e) => e.data.reason);
  let task = await run(cy, 'No Claude Code here');
  assert.deepEqual([task.status, task.result, got.b], ['done', 'from B', 1]);
  assert.match(reason(task)[0], /No native Claude Code executable/);
  task = await run(dee, 'Worker link off');
  assert.deepEqual([task.status, task.result, got.b], ['done', 'from B', 2]);
  assert.match(reason(task)[0], /The worker link is off on this computer/);

  // A worker that is enrolled and offers the model, but is not there to take the job: the wait
  // ends as a model that could not be reached. The clock is moved by hand, so no test waits it out.
  await h.workers.listen({ host: '127.0.0.1', port: 0 });
  const wdir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-models-worker-'));
  removeLater(wdir);
  await join(h.workers.enroll().code, { dir: wdir, name: 'pi-five' });
  const node = new WorkerNode({ dir: wdir, discover: async () => ({ needs: ['model:ollama'], models: ['m:latest'] }), backoffMs: 20 });
  nodes.push(node);
  node.start();
  await until(() => h.workers.list().some((w) => w.name === 'pi-five' && w.online));
  node.stop();
  await until(() => h.workers.list().every((w) => !w.online));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const waited = h.workers.chat(providers.validate({ kind: 'worker', provider: { kind: 'ollama', model: 'm' } }), { messages, tools: [], timeoutMs: 1000 });
  const settled = assert.rejects(waited, away(/No worker that runs .* was free within 1 s/));
  t.mock.timers.tick(6001);
  await settled;
  t.mock.timers.reset();
});

test('changing an agent\'s model removes its fallbacks, so none outlives the model it was allowed for', (t) => {
  const { h, ada, events } = world(t);
  const remote = { kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true };
  h.updateAgent(ada.id, { provider: remote });
  // With a model that is itself off this computer, a fallback off it needs no separate yes.
  h.models.setFallbacks(ada.id, [{ kind: 'claude-code', model: 'sonnet' }], h.models.route(ada.id).revision);
  const before = h.models.route(ada.id);
  assert.deepEqual([before.primary.where, before.fallbacks.map((p) => p.where)], ['cloud', ['cloud']]);
  h.updateAgent(ada.id, { name: 'Ada Lovelace' });
  assert.equal(h.models.route(ada.id).fallbacks.length, 1, 'a change that is not the model leaves the route alone');
  h.updateAgent(ada.id, { provider: ollama('qwen3:8b') });
  const after = h.models.route(ada.id);
  assert.deepEqual([after.primary.where, after.fallbacks, after.revision > before.revision], ['here', [], true]);
  assert.deepEqual(events('route.saved').at(-1).data, { fallbacks: 0, offDevice: false });
  assert.throws(() => h.models.setFallbacks(ada.id, [{ kind: 'claude-code', model: 'sonnet' }], after.revision), /would send the task's text off it\. Say that you allow this/);
});

test('one model at two endpoints keeps two health results, each shown on its own row', async (t) => {
  const live = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ object: 'list', data: [{ id: 'm', object: 'model' }] })); });
  const dead = http.createServer(() => {});
  await Promise.all([live, dead].map((s) => new Promise((r) => s.listen(0, '127.0.0.1', r))));
  const url = (s) => 'http://127.0.0.1:' + s.address().port + '/v1';
  const deadUrl = url(dead);
  await new Promise((r) => dead.close(r)); // nothing listens there now
  t.after(() => new Promise((r) => live.close(r)));
  const { h, ada } = world(t);
  h.updateAgent(ada.id, { provider: { kind: 'openai-compatible', model: 'm', endpoint: deadUrl } });
  h.models.setFallbacks(ada.id, [{ kind: 'openai-compatible', model: 'm', endpoint: url(live) }], h.models.route(ada.id).revision);
  assert.deepEqual([h.models.route(ada.id).primary.health, h.models.route(ada.id).fallbacks[0].health], [null, null]);
  let route = await h.models.check(ada.id, { env: {}, timeoutMs: 2000 });
  assert.deepEqual([route.primary.health.ok, route.fallbacks[0].health.ok], [false, true], 'the dead endpoint is not shown as reachable because the live one is');
  // Swapped, each result follows its endpoint.
  h.updateAgent(ada.id, { provider: { kind: 'openai-compatible', model: 'm', endpoint: url(live) } });
  h.models.setFallbacks(ada.id, [{ kind: 'openai-compatible', model: 'm', endpoint: deadUrl }], h.models.route(ada.id).revision);
  route = h.models.route(ada.id);
  assert.deepEqual([route.primary.health.ok, route.fallbacks[0].health.ok], [true, false]);
});

test('a health check asks a provider which models it has, sends no prompt, and keeps the key out of everything', async (t) => {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization ?? null });
    const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.url === '/api/tags') return json(200, { models: [{ name: 'qwen3:8b', model: 'qwen3:8b' }] });
    if (req.url === '/v1/models') return req.headers.authorization === 'Bearer the-real-key' ? json(200, { object: 'list', data: [{ id: 'big-model', object: 'model' }, { id: 'small-model', object: 'model' }] }) : json(401, { error: 'bad key' });
    json(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = 'http://127.0.0.1:' + server.address().port;

  assert.deepEqual(await health({ kind: 'ollama', model: 'qwen3:8b', endpoint: base }).then((x) => [x.ok, x.message]), [true, 'Ollama is running and has qwen3:8b.']);
  assert.deepEqual(await health({ kind: 'ollama', model: 'llama3.2:3b', endpoint: base }).then((x) => [x.ok, x.message]), [false, 'Ollama is running, but llama3.2:3b is not pulled.']);
  const open = { kind: 'openai-compatible', model: 'big-model', endpoint: base + '/v1', keyEnv: 'TEST_MODEL_KEY' };
  const before = seen.length;
  assert.deepEqual(await health(open, { env: {} }).then((x) => [x.ok, x.message]), [false, 'The environment variable TEST_MODEL_KEY is not set, so nothing was sent.']);
  assert.equal(seen.length, before, 'with no key, no request was made');
  const good = await health(open, { env: { TEST_MODEL_KEY: 'the-real-key' } });
  assert.deepEqual([good.ok, /answered and lists big-model/.test(good.message)], [true, true]);
  assert.match(good.message, /Its models: big-model, small-model\.$/);
  const bad = await health(open, { env: { TEST_MODEL_KEY: 'a-wrong-key' } });
  assert.deepEqual([bad.ok, /refused the key \(HTTP 401\)/.test(bad.message)], [false, true]);
  const other = await health({ ...open, model: 'unlisted-model' }, { env: { TEST_MODEL_KEY: 'the-real-key' } });
  assert.deepEqual([other.ok, /does not list unlisted-model/.test(other.message)], [null, true]);
  assert.match(other.message, /Its models: big-model, small-model\.$/);
  assert.equal((await health({ kind: 'scripted', script: [{ say: 'hi' }] })).ok, null);
  assert.equal((await health({ kind: 'claude-code', model: 'sonnet' })).ok, null, 'what cannot be asked without running it is not asked');
  assert.ok(seen.every((r) => r.method === 'GET'), 'only lists were asked for: no prompt was posted');
  for (const result of [good, bad, other]) assert.ok(!JSON.stringify(result).includes('real-key') && !JSON.stringify(result).includes('wrong-key'));
  await new Promise((r) => server.close(r));
  const gone = await health({ kind: 'ollama', model: 'qwen3:8b', endpoint: base });
  assert.deepEqual([gone.ok, /Could not reach Ollama at http:\/\/127\.0\.0\.1:\d+\. Is it running\?/.test(gone.message)], [false, true]);

  // check() records one result for each provider on the route, and the route shows the latest.
  const { h, ada, events } = world(t);
  h.models.setFallbacks(ada.id, [{ kind: 'openai-compatible', model: 'big-model', endpoint: base + '/v1', keyEnv: 'TEST_MODEL_KEY' }], h.models.route(ada.id).revision);
  const route = await h.models.check(ada.id, { env: { TEST_MODEL_KEY: 'the-real-key' }, timeoutMs: 1500 });
  assert.deepEqual(events('provider.health').map((e) => [e.data.provider, e.data.model, e.data.ok, e.agentId]), [['ollama', 'qwen3:8b', 'no', ada.id], ['openai-compatible', 'big-model', 'no', ada.id]]);
  assert.deepEqual([route.primary.health.ok, route.fallbacks[0].health.ok], [false, false]);
  assert.ok(!JSON.stringify(h.events.list({ limit: 1000 })).includes('the-real-key'), 'no event holds the key');
});

test('a restored backup brings no fallback back', (t) => {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'models-backup-')));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const open = [];
  t.after(() => { try { for (const x of open) { try { x.close(); } catch {} } worlds.close(); } finally { fs.rmSync(parent, { recursive: true, force: true }); } });
  const mall = worlds.active, h = new Harness(path.join(mall.root, 'harness'));
  open.push(h);
  const ada = h.createAgent({ name: 'Ada', provider: providers.validate(ollama('qwen3:8b')) });
  h.models.setFallbacks(ada.id, [{ kind: 'openai-compatible', model: 'big-model', endpoint: 'https://api.example.com/v1', keyEnv: 'EXAMPLE_KEY', remote: true }], h.models.route(ada.id).revision, { allowOffDevice: true });
  h.close();
  const archive = exportBackup(mall, parent), out = path.join(parent, 'restored');
  restoreBackup(archive.folder, out);
  const r = new Harness(path.join(out, 'harness'));
  open.push(r);
  assert.deepEqual(r.models.route(ada.id).fallbacks, [], 'the owner sets routes again after a restore');
  assert.match(r.models.route(ada.id).primary.label, /qwen3:8b/);
});

test('the command line shows a route, adds and removes a fallback, and checks it', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-models-cli-'));
  removeLater(dir);
  const cli = async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (line) => lines.push(String(line))); return { code, text: lines.join('\n') }; };
  assert.equal((await cli('agent', 'add', '--name', 'Ada', '--profession', 'Engineer', '--provider', 'ollama', '--model', 'qwen3:8b')).code, 0);
  assert.match((await cli('models')).text, /Ada\n {2}uses\s+.*qwen3:8b.* on this computer/);
  await assert.rejects(cli('models', 'fallback', 'ada', '--provider', 'claude-code', '--model', 'sonnet'), /would send the task's text off it/);
  assert.match((await cli('models', 'fallback', 'ada', '--provider', 'ollama', '--model', 'llama3.2:3b')).text, /Ada now falls back to 1 model\(s\)\./);
  assert.match((await cli('models', 'fallback', 'ada', '--provider', 'claude-code', '--model', 'sonnet', '--allow-off-device')).text, /Ada now falls back to 2 model\(s\)\./);
  const shown = (await cli('models', 'show', 'ada')).text;
  assert.match(shown, /then 1\s+.*llama3\.2:3b.* on this computer\n {2}then 2\s+.*sonnet.* at a service on the internet/);
  assert.match((await cli('models', 'unfallback', 'ada')).text, /Ada now falls back to 1 model\(s\)\./);
  await assert.rejects(cli('models', 'nonsense'), /Use: models/);
});

test('a reply that begins and never comes whole is a model that is away: the fallback is asked, and a whole bad reply still is not', async (t) => {
  const got = { stalls: 0, drops: 0, bad: 0, b: 0 };
  const head = { 'content-type': 'application/json' };
  const make = (fn) => http.createServer((req, res) => { req.resume(); req.on('end', () => fn(res)); });
  const stalls = make((res) => { got.stalls++; res.writeHead(200, head); res.write('{'); }); // begins, and then nothing
  const drops = make((res) => { got.drops++; res.writeHead(200, head); res.write('{"model":'); setTimeout(() => res.destroy(), 20); });
  const bad = make((res) => { got.bad++; res.writeHead(200, head); res.end('{"model":'); }); // whole, and not JSON
  const b = make((res) => { got.b++; res.writeHead(200, head); res.end(JSON.stringify({ model: 'm', choices: [{ message: { role: 'assistant', content: 'from B' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } })); });
  const all = [stalls, drops, bad, b], opened = [];
  await Promise.all(all.map((s) => new Promise((r) => s.listen(0, '127.0.0.1', r))));
  t.after(async () => { for (const x of opened) { try { x.close(); } catch {} } await Promise.all(all.map((s) => new Promise((x) => { s.closeAllConnections?.(); s.close(x); }))); });
  const at = (s) => ({ kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:' + s.address().port + '/v1' });
  const messages = [{ role: 'user', content: 'Say hello.' }];
  const ask = (s, over = {}) => providers.chat(providers.validate(at(s)), { messages, tools: [], timeoutMs: 200, ...over });
  await assert.rejects(ask(stalls), (e) => { assert.equal(e.unreachable, true); assert.match(e.message, /began to answer and did not finish within/); return true; });
  await assert.rejects(ask(drops, { timeoutMs: 5000 }), (e) => { assert.equal(e.unreachable, true); assert.match(e.message, /closed the connection before its reply was complete/); return true; });
  await assert.rejects(ask(bad, { timeoutMs: 5000 }), (e) => { assert.notEqual(e.unreachable, true); assert.match(e.message, /did not answer with JSON/); return true; });
  // The owner's own stop in the middle of a reply is a stop, never a reason to ask another model.
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 60);
  await assert.rejects(ask(stalls, { timeoutMs: 5000, signal: stop.signal }), (e) => { assert.equal(e.aborted, true); assert.notEqual(e.unreachable, true); return true; });

  // Through the real runner, with a dropped connection: the fallback answers, once.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-models-partial-'));
  removeLater(dir);
  const h = new Harness(dir), r = new Runner(h);
  opened.push(r, { close: () => { if (h.db.isOpen) h.close(); } });
  const project = h.createProject({ name: 'Atlas' });
  const run = async (first, title) => {
    const a = h.createAgent({ name: title, profession: 'Engineer', provider: at(first) });
    h.models.setFallbacks(a.id, [at(b)], h.models.route(a.id).revision);
    const task = h.createTask({ projectId: project.id, agentId: a.id, title, goal: 'Say hello.' });
    const end = Date.now() + 8000;
    while (!['done', 'failed'].includes(h.task(task.id).status)) { if (Date.now() > end) throw Error('timed out: ' + h.task(task.id).status); await new Promise((x) => setTimeout(x, 10)); }
    return h.task(task.id);
  };
  r.start();
  const moved = await run(drops, 'Dropped');
  assert.deepEqual([moved.status, moved.result, got.b], ['done', 'from B', 1]);
  const failed = await run(bad, 'Bad reply');
  assert.deepEqual([failed.status, got.b], ['failed', 1], 'a model that answered badly fails the task, and its text goes to no other model');
});
