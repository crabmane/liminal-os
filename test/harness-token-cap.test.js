'use strict';
// The token budget is checked before a model call, not only after it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const providers = require('../src/harness/providers');
const { runModelJob } = require('../src/harness/worker');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { removeLater } = require('./tempdir');

function world(t, chat) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-cap-'));
  removeLater(dir);
  const h = new Harness(dir);
  const r = new Runner(h, { chat });
  t.after(() => { r.close(); h.close(); });
  const project = h.createProject({ name: 'Garden' });
  const agent = h.createAgent({ name: 'Gil', provider: providers.validate({ kind: 'ollama', model: 'qwen3:8b' }) });
  r.start();
  const run = async (maxTokens) => {
    const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Spend', goal: 'Spend', budget: { maxTokens } });
    await r.idle();
    return h.task(task.id);
  };
  return { h, run };
}
const reply = (over = {}) => ({ text: 'ok', toolCalls: [], model: 'm', usage: { input: 10, output: 5, estimated: false }, ...over });
const listFiles = [{ id: 'c', name: 'list_files', arguments: {} }];

test('near the end of the budget a call is told how much room its reply has', async t => {
  const seen = [];
  const { run } = world(t, (c, request) => { seen.push(request.maxOutputTokens); return Promise.resolve(reply()); });
  assert.equal((await run(4000)).status, 'done');
  assert.ok(Number.isSafeInteger(seen[0]) && seen[0] > 0 && seen[0] < 4000, String(seen[0]));
  // With plenty left no cap is sent, so a model with a small maximum does not refuse the call.
  assert.equal((await run(60000)).status, 'done');
  assert.equal(seen[1], undefined);
});

test('a call whose input cannot fit is not sent', async t => {
  let calls = 0;
  const { h, run } = world(t, () => { calls++; return Promise.resolve(reply({ toolCalls: listFiles, usage: { input: 18000, output: 1500, estimated: false } })); });
  const task = await run(20000);
  assert.equal(calls, 1);
  assert.equal(task.status, 'failed');
  assert.match(task.error, /token budget \(19500 of 20000 used\)/);
  assert.equal(h.events.list({ taskId: task.id }).find(e => e.type === 'task.budget').data.limit, 'tokens');
});

test('a reply cut off by the cap fails the task and its tool call is not run', async t => {
  const { h, run } = world(t, (c, request) => Promise.resolve(reply({ truncated: true, toolCalls: listFiles, usage: { input: 10, output: request.maxOutputTokens, estimated: false } })));
  const task = await run(4000);
  assert.equal(task.status, 'failed');
  assert.match(task.error, /cut off at the token budget/);
  assert.equal(h.events.list({ taskId: task.id }).filter(e => e.type.startsWith('tool.')).length, 0);
});

function fake(t, out) {
  return new Promise(resolve => {
    const seen = [];
    const server = http.createServer((req, res) => {
      let body = ''; req.on('data', c => { body += c; });
      req.on('end', () => { seen.push(JSON.parse(body)); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); });
    });
    server.listen(0, '127.0.0.1', () => { t.after(() => server.close()); resolve({ port: server.address().port, seen }); });
  });
}
const messages = [{ role: 'user', content: 'go' }];

test('Ollama gets the cap as num_predict and reports a cut reply', async t => {
  const srv = await fake(t, { message: { content: 'x' }, done_reason: 'length', prompt_eval_count: 1, eval_count: 50 });
  const c = providers.validate({ kind: 'ollama', model: 'qwen3:8b', endpoint: `http://127.0.0.1:${srv.port}` });
  const r = await providers.chat(c, { messages, tools: [], timeoutMs: 5000, maxOutputTokens: 50 });
  assert.equal(srv.seen[0].options.num_predict, 50);
  assert.equal(r.truncated, true);
});

test('an OpenAI-compatible endpoint gets the cap as max_tokens and reports a cut reply', async t => {
  const srv = await fake(t, { choices: [{ message: { content: 'x' }, finish_reason: 'length' }], usage: { prompt_tokens: 1, completion_tokens: 50 } });
  const c = providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: `http://127.0.0.1:${srv.port}/v1` });
  const r = await providers.chat(c, { messages, tools: [], timeoutMs: 5000, maxOutputTokens: 50 });
  assert.equal(srv.seen[0].max_tokens, 50);
  assert.equal(r.truncated, true);
});

test('a worker passes the cap to its model and the cut flag back', async () => {
  let got;
  const out = await runModelJob({ provider: { kind: 'scripted', script: [{ say: 'hi' }] }, messages, tools: [], maxOutputTokens: 50 },
    { caps: { needs: ['model:scripted'], models: [] }, chat: (c, request) => { got = request.maxOutputTokens; return Promise.resolve(reply({ truncated: true })); } });
  assert.equal(got, 50);
  assert.equal(out.truncated, true);
});
