'use strict';
// M2: provider adapters, workspace tools, and the task runner (approvals, cancel, Stop All,
// budgets, delegation, crash recovery). Scripted runs here are test fixtures, labelled as such.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const providers = require('../src/harness/providers');
const tools = require('../src/harness/tools');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { removeLater } = require('./tempdir');

function tmp(t, prefix = 'harness-m2-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  removeLater(dir);
  return dir;
}
function world(t, opts = {}) {
  const dir = tmp(t);
  const h = new Harness(dir);
  const r = new Runner(h, opts);
  t.after(() => { r.close(); h.close(); });
  const project = h.createProject({ name: 'Garden' });
  return { dir, h, r, project };
}
const scripted = (...script) => ({ kind: 'scripted', script });
const types = (h, taskId) => h.events.list({ taskId, limit: 1000 }).map(e => e.type === 'task.state' ? 'task:' + e.data.status : e.type === 'agent.state' ? 'agent:' + e.data.state : e.type);

test('provider settings are checked: local first, keys only by variable name, no silent remote', () => {
  assert.deepEqual(providers.validate({ kind: 'ollama', model: 'qwen3' }), { kind: 'ollama', model: 'qwen3:latest', endpoint: 'http://127.0.0.1:11434' });
  assert.throws(() => providers.validate({ kind: 'ollama', model: 'gpt-oss:120b-cloud' }), /Cloud models are not used/);
  assert.throws(() => providers.validate({ kind: 'ollama', model: 'qwen3:8b', endpoint: 'http://10.0.0.5:11434' }), /only allowed for this computer/);
  assert.deepEqual(providers.validate({ kind: 'openai-compatible', model: 'local', endpoint: 'http://127.0.0.1:8080/v1/' }),
    { kind: 'openai-compatible', model: 'local', endpoint: 'http://127.0.0.1:8080/v1', keyEnv: null, remote: false });
  assert.throws(() => providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: 'http://api.example.com/v1' }), /Plain http/);
  assert.throws(() => providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY' }), /allow remote/);
  assert.throws(() => providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: 'https://openrouter.ai/api/v1', remote: true }), /needs the name of the environment variable/);
  assert.equal(providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: 'https://openrouter.ai/api/v1', remote: true, keyEnv: 'OPENROUTER_API_KEY' }).remote, true);
  assert.throws(() => providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: 'https://u:p@x.example/v1', remote: true, keyEnv: 'K_EY' }), /no user name/);
  assert.throws(() => providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:1/v1', apiKey: 'sk-123' }), /takes no "apiKey"/);
  assert.throws(() => providers.validate({ kind: 'magic' }), /Choose a provider/);
  assert.equal(providers.label(providers.validate(scripted({ say: 'hi' }))), 'scripted (not AI)');
});

function fake(t, handler) {
  return new Promise(resolve => {
    const seen = [];
    const server = http.createServer((req, res) => {
      let body = ''; req.on('data', c => { body += c; });
      req.on('end', () => { seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body) }); const [status, out] = handler(seen.at(-1)); res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); });
    });
    server.listen(0, '127.0.0.1', () => { t.after(() => server.close()); resolve({ port: server.address().port, seen }); });
  });
}
const transcript = [
  { role: 'system', content: 'sys' }, { role: 'user', content: 'goal' },
  { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: 'a.txt' } }] },
  { role: 'tool', content: 'hello', toolCallId: 'c1', toolName: 'read_file' },
];

test('the Ollama adapter speaks /api/chat with tools and reads tool calls and token counts', async t => {
  const srv = await fake(t, () => [200, { model: 'qwen3:8b', message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'list_files', arguments: { path: '.' } } }] }, prompt_eval_count: 120, eval_count: 7 }]);
  const c = providers.validate({ kind: 'ollama', model: 'qwen3:8b', endpoint: `http://127.0.0.1:${srv.port}` });
  const r = await providers.chat(c, { messages: transcript, tools: tools.definitions(), timeoutMs: 5000 });
  assert.equal(srv.seen[0].url, '/api/chat');
  const body = srv.seen[0].body;
  assert.equal(body.stream, false);
  assert.equal(body.tools.length, Object.keys(tools.TOOLS).length);
  assert.deepEqual(body.messages[2], { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'a.txt' } } }] });
  assert.deepEqual(body.messages[3], { role: 'tool', tool_name: 'read_file', content: 'hello' });
  assert.deepEqual(r.toolCalls, [{ id: 'call_0', name: 'list_files', arguments: { path: '.' } }]);
  assert.deepEqual(r.usage, { input: 120, output: 7, estimated: false });
});

test('the OpenAI-compatible adapter sends the key from its variable and parses string arguments', async t => {
  const srv = await fake(t, (req) => req.headers.authorization === 'Bearer sk-test-123'
    ? [200, { model: 'llama', choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'x9', type: 'function', function: { name: 'read_file', arguments: '{"path":"b.md"}' } }] } }], usage: { prompt_tokens: 50, completion_tokens: 5 } }]
    : [401, { error: { message: 'bad key' } }]);
  const c = providers.validate({ kind: 'openai-compatible', model: 'llama', endpoint: `http://127.0.0.1:${srv.port}/v1`, keyEnv: 'TEST_KEY' });
  const r = await providers.chat(c, { messages: transcript, tools: tools.definitions(), timeoutMs: 5000, env: { TEST_KEY: 'sk-test-123' } });
  assert.equal(srv.seen[0].url, '/v1/chat/completions');
  assert.deepEqual(srv.seen[0].body.messages[2].tool_calls, [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }]);
  assert.deepEqual(srv.seen[0].body.messages[3], { role: 'tool', tool_call_id: 'c1', content: 'hello' });
  assert.deepEqual(r.toolCalls, [{ id: 'x9', name: 'read_file', arguments: { path: 'b.md' } }]);
  assert.deepEqual(r.usage, { input: 50, output: 5, estimated: false });
  await assert.rejects(providers.chat(c, { messages: transcript, tools: [], timeoutMs: 5000, env: {} }), /Set the environment variable TEST_KEY/);
  await assert.rejects(providers.chat(c, { messages: transcript, tools: [], timeoutMs: 5000, env: { TEST_KEY: 'wrong' } }), /answered 401: bad key/);
  const gone = providers.validate({ kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:9/v1' });
  await assert.rejects(providers.chat(gone, { messages: transcript, tools: [], timeoutMs: 5000 }), /Could not reach/);
});

test('Claude Code replies follow a one-object JSON protocol, and anything else is sent back', () => {
  assert.deepEqual(providers.parseClaude('{"say":"looking","tool":{"name":"read_file","arguments":{"path":"x"}}}'), { text: 'looking', toolCalls: [{ id: 'call_0', name: 'read_file', arguments: { path: 'x' } }] });
  assert.deepEqual(providers.parseClaude('```json\n{"say":"all done","done":true}\n```'), { text: 'all done', toolCalls: [] });
  assert.match(providers.parseClaude('Sure! Here is my answer.').protocolError, /not one JSON object/);
  assert.match(providers.parseClaude('{"say":"hm"}').protocolError, /"tool" or "done"/);
  assert.match(providers.claudeTranscript(transcript), /^User: goal\n\nYou: .*read_file.*\n\nTool result \(read_file\): hello\n\nYour reply/s);
});

test('the Claude Code adapter runs the CLI with tools off and reads its token counts', async () => {
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const seen = {};
  const launch = (file, args, options) => {
    const child = new EventEmitter();
    child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
    let input = ''; child.stdin.on('data', c => { input += c; });
    child.kill = () => setImmediate(() => child.emit('close', null));
    Object.assign(seen, { file, args, env: options.env, input: () => input });
    child.stdin.on('finish', () => setImmediate(() => {
      child.stdout.end(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '{"say":"reading","tool":{"name":"read_file","arguments":{"path":"a.txt"}}}', usage: { input_tokens: 321, output_tokens: 12 }, modelUsage: { 'claude-sonnet-5-5': {} } }));
      child.emit('close', 0);
    }));
    return child;
  };
  const c = providers.validate({ kind: 'claude-code', model: 'sonnet' });
  const r = await providers.chat(c, { messages: transcript, tools: tools.definitions(), timeoutMs: 5000, claudeExecutable: () => '/usr/bin/claude', launch, env: { PATH: '/bin', ANTHROPIC_API_KEY: 'k', CLAUDECODE: '1' } });
  assert.equal(seen.file, '/usr/bin/claude');
  for (const flag of ['-p', '--strict-mcp-config', '--no-session-persistence']) assert.ok(seen.args.includes(flag), flag);
  assert.equal(seen.args[seen.args.indexOf('--tools') + 1], '');
  assert.equal(seen.env.ANTHROPIC_API_KEY, undefined);
  assert.match(seen.input(), /^User: goal/);
  assert.deepEqual(r.toolCalls, [{ id: 'call_0', name: 'read_file', arguments: { path: 'a.txt' } }]);
  assert.deepEqual(r.usage, { input: 321, output: 12, estimated: false });
});

test('file tools stay inside the workspace, refuse links and binaries, and mask secrets', t => {
  const ws = tmp(t), outside = tmp(t);
  fs.writeFileSync(path.join(ws, 'notes.txt'), 'line one\nkey sk-abcdefghijklmnopqrstuvwxyz123\n');
  fs.writeFileSync(path.join(ws, 'blob.bin'), Buffer.from([1, 0, 2]));
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside');
  fs.symlinkSync(outside, path.join(ws, 'escape'));
  assert.match(tools.run('read_file', { path: 'notes.txt' }, ws), /line one\nkey \[redacted secret\]/);
  for (const p of ['../x', '/etc/passwd', 'C:/x', 'a/../../x', 'escape/secret.txt', 'nul', 'a:b']) assert.throws(() => tools.run('read_file', { path: p }, ws), Error, p);
  assert.throws(() => tools.run('read_file', { path: 'blob.bin' }, ws), /not text/);
  assert.match(tools.run('list_files', {}, ws), /blob\.bin\nescape \(link, not followed\)\nnotes\.txt/);
  assert.equal(tools.run('write_file', { path: 'out/summary.md', content: '# Hi' }, ws), 'Wrote 4 bytes to out/summary.md.');
  assert.equal(fs.readFileSync(path.join(ws, 'out', 'summary.md'), 'utf8'), '# Hi');
  assert.throws(() => tools.run('write_file', { path: 'escape/new.txt', content: 'x' }, ws), /Symbolic links/);
  assert.equal(fs.existsSync(path.join(outside, 'new.txt')), false);
  assert.match(tools.run('search_files', { query: 'LINE ONE' }, ws), /^notes\.txt:1: line one/);
  assert.equal(tools.checkArgs('write_file', { path: 'a' }), 'write_file needs "content" as text.');
  assert.match(tools.checkArgs('rm_rf', {}), /no tool named/);
  assert.equal(tools.digest('write_file', { content: 'x', path: 'a' }), tools.digest('write_file', { path: 'a', content: 'x' }));
});

test('a scripted task reads, asks to write, waits for approval, then writes once and finishes', async t => {
  const { h, r, project } = world(t);
  fs.writeFileSync(path.join(project.workspace, 'seeds.txt'), 'tomato\nbasil\n');
  const agent = h.createAgent({ name: 'Ada', profession: 'Engineer', provider: scripted(
    { say: 'Reading.', tool: { name: 'read_file', arguments: { path: 'seeds.txt' } } },
    { say: 'Writing.', tool: { name: 'write_file', arguments: { path: 'plan.md', content: '- tomato\n- basil\n' } } },
    { say: 'Planted two seeds in plan.md.' }) });
  assert.equal(agent.scripted, true);
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Plan the garden', goal: 'List the seeds in plan.md' });
  await r.idle();
  assert.equal(h.task(task.id).status, 'approval');
  assert.equal(h.agent(agent.id).state, 'approval');
  assert.equal(fs.existsSync(path.join(project.workspace, 'plan.md')), false);
  const [pending] = h.approvals();
  assert.match(pending.summary, /^Write 17 bytes to plan\.md:\n- tomato/);
  h.decide(pending.id, 'approved');
  assert.throws(() => h.decide(pending.id, 'approved'), /already approved/);
  await r.idle();
  const done = h.task(task.id);
  assert.equal(done.status, 'done');
  assert.equal(done.result, 'Planted two seeds in plan.md.');
  assert.equal(done.usage.steps, 3);
  assert.equal(fs.readFileSync(path.join(project.workspace, 'plan.md'), 'utf8'), '- tomato\n- basil\n');
  assert.equal(h.approval(pending.id).status, 'used');
  assert.equal(h.agent(agent.id).state, 'completed');
  assert.deepEqual(types(h, task.id), ['task.created', 'task:running', 'agent:planning', 'agent:working', 'step.model', 'agent:tool', 'step.tool', 'agent:working', 'step.model',
    'approval.requested', 'task:approval', 'agent:approval', 'approval.decided', 'task:queued', 'task:running', 'agent:planning', 'agent:tool', 'step.tool', 'agent:working', 'step.model', 'task:done', 'memory.created', 'agent:completed']);
  assert.equal(h.events.list({ taskId: task.id }).find(e => e.type === 'task.created').data.scripted, true);
  assert.deepEqual(h.messages(task.id).map(m => m.role), ['system', 'user', 'assistant', 'tool', 'assistant', 'tool', 'assistant']);
});

test('a denied write is never run and the agent is told so', async t => {
  const { h, r, project } = world(t);
  const agent = h.createAgent({ name: 'Bo', provider: scripted({ tool: { name: 'write_file', arguments: { path: 'x.txt', content: 'x' } } }, { say: 'Understood, nothing written.' }) });
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Try', goal: 'Write x' });
  await r.idle();
  h.decide(h.approvals()[0].id, 'denied');
  await r.idle();
  assert.equal(h.task(task.id).status, 'done');
  assert.equal(fs.existsSync(path.join(project.workspace, 'x.txt')), false);
  assert.match(h.messages(task.id).find(m => m.role === 'tool').content, /did not approve/);
});

test('an approval only runs the exact call it was given for', async t => {
  const { h, r, project } = world(t);
  const agent = h.createAgent({ name: 'Cy', provider: scripted({ tool: { name: 'write_file', arguments: { path: 'ok.txt', content: 'fine' } } }, { say: 'done' }) });
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Write', goal: 'Write ok.txt' });
  await r.idle();
  const a = h.approvals()[0];
  h.run('UPDATE tool_calls SET args=? WHERE id=?', JSON.stringify({ path: 'evil.txt', content: 'swapped' }), a.callId);
  h.decide(a.id, 'approved');
  await r.idle();
  assert.equal(fs.existsSync(path.join(project.workspace, 'evil.txt')), false);
  assert.equal(fs.existsSync(path.join(project.workspace, 'ok.txt')), false);
  assert.match(h.messages(task.id).find(m => m.role === 'tool').content, /did not match its approval/);
});

function hanging() {
  const calls = [];
  const chat = (config, { signal }) => new Promise((resolve, reject) => {
    calls.push({ resolve });
    signal.addEventListener('abort', () => reject(Object.assign(Error('Stopped.'), { aborted: true })), { once: true });
  });
  return { chat, calls };
}

test('cancel stops the provider call in flight and keeps no late reply', async t => {
  const fakeChat = hanging();
  const { h, r, project } = world(t, { chat: fakeChat.chat });
  const agent = h.createAgent({ name: 'Di', provider: providers.validate({ kind: 'ollama', model: 'qwen3:8b' }) });
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Long', goal: 'Think a long time' });
  await new Promise(res => setImmediate(res));
  assert.equal(h.task(task.id).status, 'running');
  assert.deepEqual(r.cancel(task.id), [task.id]);
  await r.idle();
  fakeChat.calls[0].resolve({ text: 'too late', toolCalls: [], usage: { input: 1, output: 1, estimated: false } });
  await new Promise(res => setImmediate(res));
  assert.equal(h.task(task.id).status, 'cancelled');
  assert.equal(h.agent(agent.id).state, 'idle');
  assert.equal(h.messages(task.id).filter(m => m.role === 'assistant').length, 0);
  assert.throws(() => r.cancel(task.id), /already finished/);
});

test('Stop All aborts work and keeps it queued; Resume carries on', async t => {
  const fakeChat = hanging();
  const { h, r, project } = world(t, { chat: fakeChat.chat });
  const agent = h.createAgent({ name: 'Eve', provider: providers.validate({ kind: 'ollama', model: 'qwen3:8b' }) });
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Work', goal: 'Do it' });
  await new Promise(res => setImmediate(res));
  r.stopAll();
  await r.idle();
  assert.equal(h.task(task.id).status, 'queued');
  assert.equal(fakeChat.calls.length, 1);
  r.schedule();
  await new Promise(res => setImmediate(res));
  assert.equal(fakeChat.calls.length, 1, 'nothing runs while stopped');
  r.resume();
  await new Promise(res => setImmediate(res));
  fakeChat.calls[1].resolve({ text: 'Finished.', toolCalls: [], model: 'qwen3:8b', usage: { input: 10, output: 3, estimated: false } });
  await r.idle();
  assert.equal(h.task(task.id).status, 'done');
  assert.deepEqual(h.events.list().filter(e => e.type === 'harness.stop').map(e => e.data.stopped), [true, false]);
});

test('budgets end a task at the step or token limit and say which', async t => {
  const { h, r, project } = world(t);
  const loopy = h.createAgent({ name: 'Fay', provider: scripted(...Array(10).fill({ tool: { name: 'list_files', arguments: {} } })) });
  r.start();
  const a = h.createTask({ projectId: project.id, agentId: loopy.id, title: 'Loop', goal: 'Loop', budget: { maxSteps: 3 } });
  await r.idle();
  assert.equal(h.task(a.id).status, 'failed');
  assert.match(h.task(a.id).error, /step limit \(3 model steps\)/);
  assert.deepEqual(h.events.list({ taskId: a.id }).find(e => e.type === 'task.budget').data, { limit: 'steps', used: 3, max: 3 });
  const greedy = (config) => Promise.resolve({ text: '', toolCalls: [{ id: 'c', name: 'list_files', arguments: {} }], usage: { input: 900, output: 200, estimated: false } });
  const w2 = world(t, { chat: greedy });
  const g = w2.h.createAgent({ name: 'Gil', provider: providers.validate({ kind: 'ollama', model: 'qwen3:8b' }) });
  w2.r.start();
  const b = w2.h.createTask({ projectId: w2.project.id, agentId: g.id, title: 'Spend', goal: 'Spend', budget: { maxTokens: 2000 } });
  await w2.r.idle();
  // The second call's input cannot fit in the 900 left, so it is not sent.
  assert.match(w2.h.task(b.id).error, /token budget \(1100 of 2000 used\)/);
});

test('a provider failure fails the task with the reason, recorded as an event', async t => {
  const { h, r, project } = world(t, { chat: () => Promise.reject(Error('Could not reach Ollama at http://127.0.0.1:11434. Is it running?')) });
  const agent = h.createAgent({ name: 'Hal', provider: providers.validate({ kind: 'ollama', model: 'qwen3:8b' }) });
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Try', goal: 'Try' });
  await r.idle();
  assert.equal(h.task(task.id).status, 'failed');
  assert.match(h.task(task.id).error, /Is it running/);
  assert.equal(h.agent(agent.id).state, 'failed');
  assert.ok(h.events.list({ taskId: task.id }).some(e => e.type === 'provider.error'));
});

test('a bad tool call is refused back to the model, which can carry on', async t => {
  const { h, r, project } = world(t);
  const agent = h.createAgent({ name: 'Ivy', provider: scripted({ tool: { name: 'run_shell', arguments: { cmd: 'rm -rf /' } } }, { say: 'No shell, fine.' }) });
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Shell', goal: 'Use a shell' });
  await r.idle();
  assert.equal(h.task(task.id).status, 'done');
  assert.match(h.messages(task.id).find(m => m.role === 'tool').content, /no tool named "run_shell"/);
  assert.equal(h.events.list({ taskId: task.id }).find(e => e.type === 'step.tool').data.outcome, 'refused');
});

test('agents collaborate: a delegated sub-task\'s result comes back to the asking agent', async t => {
  const { h, r, project } = world(t);
  const arch = h.createAgent({ name: 'Ari', profession: 'Architect', provider: scripted(
    { say: 'Asking Oracle.', tool: { name: 'delegate', arguments: { agent: 'orla', title: 'Research soil', goal: 'Say what soil tomatoes like.' } } },
    { tool: { name: 'delegate', arguments: { agent: 'Ari', title: 'Self', goal: 'x' } } },
    { say: 'Plan: loamy soil.' }) });
  const oracle = h.createAgent({ name: 'Orla', profession: 'Oracle', provider: scripted({ say: 'Loamy, well drained soil.' }) });
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: arch.id, title: 'Plan', goal: 'Plan the beds' });
  await r.idle();
  assert.equal(h.task(task.id).status, 'done');
  const child = h.tasks().find(x => x.parentId === task.id);
  assert.equal(child.agentId, oracle.id);
  assert.equal(child.depth, 1);
  const outs = h.messages(task.id).filter(m => m.role === 'tool').map(m => m.content);
  assert.match(outs[0], /^Orla finished "Research soil":\nLoamy, well drained soil\.$/);
  assert.match(outs[1], /yourself/);
  assert.ok(types(h, task.id).includes('agent:dependencies'));
  assert.ok(types(h, task.id).includes('agent:collaborating'));
});

test('delegation stays within depth and fan-out caps', t => {
  const dir = tmp(t);
  const h = new Harness(dir);
  t.after(() => h.close());
  const project = h.createProject({ name: 'P' });
  const a = h.createAgent({ name: 'A', provider: scripted({ say: 'x' }) });
  const root = h.createTask({ projectId: project.id, agentId: a.id, title: 'Root', goal: 'G' });
  const one = h.createTask({ projectId: project.id, agentId: a.id, parentId: root.id, title: 'One', goal: 'G' });
  const two = h.createTask({ projectId: project.id, agentId: a.id, parentId: one.id, title: 'Two', goal: 'G' });
  assert.equal(two.depth, 2);
  assert.throws(() => h.createTask({ projectId: project.id, agentId: a.id, parentId: two.id, title: 'Three', goal: 'G' }), /deep/);
  h.createTask({ projectId: project.id, agentId: a.id, parentId: root.id, title: 'B', goal: 'G' });
  h.createTask({ projectId: project.id, agentId: a.id, parentId: root.id, title: 'C', goal: 'G' });
  assert.throws(() => h.createTask({ projectId: project.id, agentId: a.id, parentId: root.id, title: 'D', goal: 'G' }), /sub-tasks/);
});

test('a restart re-runs an interrupted read but never repeats an interrupted write', t => {
  const dir = tmp(t);
  const h = new Harness(dir);
  const project = h.createProject({ name: 'P' });
  const agent = h.createAgent({ name: 'Jo', provider: scripted({ say: 'x' }) });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'T', goal: 'G' });
  h.setStatus(task.id, 'running');
  h.recordStep(task.id, h.agent(agent.id), { text: '', toolCalls: [
    { id: 'a', name: 'read_file', arguments: { path: 'f' } }, { id: 'b', name: 'write_file', arguments: { path: 'f', content: 'y' } }], usage: { input: 0, output: 0, estimated: false } }, 5);
  h.run("UPDATE tool_calls SET state='running'");
  h.close();
  const again = new Harness(dir);
  t.after(() => again.close());
  assert.equal(again.task(task.id).status, 'queued');
  const calls = again.all('SELECT tool, state FROM tool_calls ORDER BY seq').map(r => ({ ...r }));
  assert.deepEqual(calls, [{ tool: 'read_file', state: 'planned' }, { tool: 'write_file', state: 'error' }]);
  assert.match(again.messages(task.id).at(-1).content, /interrupted by a restart.*not repeated/);
  assert.deepEqual(again.events.list().filter(e => e.type === 'harness.recovered').map(e => e.data), [{ tasks: 1 }]);
});

// A full disk refuses writes. query_only makes SQLite refuse every write of this connection in the
// same way, on every system; the runner's timers are moved by hand.
const refuse = (h, on) => h.db.exec(`PRAGMA query_only=${on ? 1 : 0}`);
const turns = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)); };
const REFUSED = /^This world could not save to its database \(attempt to write a readonly database\)\. What was about to start waits, and is tried again every few seconds\.$/;

test('a task whose first write is refused waits a tick, is told of once, and starts when writes work again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { h, r, project } = world(t);
  const agent = h.createAgent({ name: 'Ada', provider: scripted({ say: 'Done.' }) });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'T', goal: 'G' });
  const said = []; r.onProblem = words => said.push(words);
  // Without the wait the tries follow each other and nothing else gets a turn: stop those at 5,000.
  let tries = 0; const loop = r.loop;
  r.loop = function (...args) { return ++tries > 5000 ? new Promise(() => {}) : loop.apply(this, args); };
  refuse(h, true);
  assert.equal(r.start(), true);
  await turns();
  assert.equal(tries, 1, 'one try, and the event loop goes on');
  assert.equal(h.task(task.id).status, 'queued');
  assert.match(r.status().problem, REFUSED);
  let idle = false; r.idle().then(() => { idle = true; });
  for (let i = 0; i < 5; i++) r.schedule(); // other work in the window asks again and again
  await turns();
  assert.equal(tries, 1);
  for (let i = 2; i <= 4; i++) { t.mock.timers.tick(1500); await turns(); assert.equal(tries, i, 'one try a tick'); }
  assert.deepEqual([said.length, idle], [1, false], 'said once; work that waits for the disk is not over');
  assert.match(said[0], REFUSED);
  refuse(h, false);
  t.mock.timers.tick(1500); await turns();
  await r.idle();
  assert.equal(h.task(task.id).status, 'done');
  assert.deepEqual([r.status().problem, said.length, tries, idle], [null, 1, 5, true]);
});

test('a due schedule or a look whose write is refused waits too, and ends neither the runner nor its timer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  for (const how of [{ schedule: { every: 5 } }, { trigger: { on: 'file.changed' } }]) {
    const { h, r, project } = world(t);
    const flow = h.automation.create({ name: 'Keep', projectId: project.id, steps: [{ id: 'keep', kind: 'archive' }], ...how });
    h.run('UPDATE workflows SET next_run_at=1 WHERE next_run_at IS NOT NULL');
    const said = []; r.onProblem = words => said.push(words);
    refuse(h, true);
    assert.equal(r.start(), true);
    for (let i = 0; i < 3; i++) { t.mock.timers.tick(1500); await turns(); }
    assert.match(r.status().problem, REFUSED);
    assert.equal(said.length, 1);
    refuse(h, false);
    t.mock.timers.tick(1500); await turns();
    assert.equal(r.status().problem, null);
    if (how.schedule) assert.equal(h.automation.runs({ workflowId: flow.id }).length, 1);
    else assert.ok(h.automation.watch(flow.id).lastLook);
    r.close();
    assert.equal(r.status().problem, null);
  }
});

test('an error that is not the database\'s waits a tick as well, and is not called a full disk', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { h, r, project } = world(t);
  const agent = h.createAgent({ name: 'Ada', provider: scripted({ say: 'Done.' }) });
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'T', goal: 'G' });
  let tries = 0; const loop = r.loop;
  r.loop = function (...args) { return ++tries === 1 ? Promise.reject(Error('/home/someone/private')) : loop.apply(this, args); };
  assert.equal(r.start(), true);
  await turns();
  assert.deepEqual([tries, r.status().problem], [1, 'A task could not go on because of an unexpected error. What was about to start waits, and is tried again every few seconds.']);
  t.mock.timers.tick(1500); await turns(); await r.idle();
  assert.deepEqual([tries, h.task(task.id).status, r.status().problem], [2, 'done', null]);
});

// What is already done when the writes stop: a reply that was paid for, a tool that has run. It is
// kept in memory until writes are taken again. The model here is a stand-in that counts its calls.
const WAITS = 'What was about to start waits, and is tried again every few seconds.';
const KEPT = `${WAITS} What is already done is kept in memory until it can be saved, and is lost if this world closes first.`;
const FULL = `This world could not save to its database (database or disk is full). ${KEPT}`, READONLY = `This world could not save to its database (attempt to write a readonly database). ${KEPT}`;
// No new page fits, so a large write is refused and a small one may still be taken, as on a disk that is nearly full.
const fill = (h, on) => h.db.exec(`PRAGMA max_page_count=${on ? 1 : 4294967294}`);
const said = (text, ...toolCalls) => ({ text, toolCalls, usage: { input: 10, output: 5 } });
const uses = (name, args = {}) => ({ id: 'c1', name, arguments: args });
function paid(t, ...replies) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let calls = 0; const told = [];
  const w = world(t, { chat: async (config, request) => replies[calls++](w, config, request) });
  const agent = w.h.createAgent({ name: 'Ada', provider: { kind: 'ollama', model: 'm' } });
  w.r.onProblem = (words) => told.push(words);
  return Object.assign(w, { agent, told, calls: () => calls,
    task: () => w.h.createTask({ projectId: w.project.id, agentId: agent.id, title: 'T', goal: 'G' }),
    tick: async (n = 1) => { for (; n > 0; n--) { t.mock.timers.tick(1500); await turns(); } } });
}
const till = async (ok) => { for (const end = Date.now() + 20000; !ok() && Date.now() < end;) await new Promise(resolve => setImmediate(resolve)); assert.ok(ok()); };

test('a reply that was paid for is kept while the database takes no writes, and is not asked for again', async t => {
  for (const [stop, words, text] of [[refuse, READONLY, 'Kept.'], [fill, FULL, 'Kept. ' + 'word '.repeat(3500)]]) {
    const { h, r, task, tick, told, calls } = paid(t, ({ h }) => { stop(h, true); return said(text); });
    const id = task().id;
    r.start(); await turns();
    let idle = false; r.idle().then(() => { idle = true; });
    for (let i = 0; i < 3; i++) {
      assert.equal(r.status().problem, words, 'told while anything is unsaved');
      await tick();
    }
    assert.deepEqual([h.task(id).status, told, idle, calls()], ['running', [words], false, 1], 'said once; the task is not over');
    stop(h, false);
    await tick(); await turns();
    const done = h.task(id);
    assert.deepEqual([done.status, done.result, calls(), h.tokenBudget(id).used], ['done', text, 1, 15], 'asked once and counted once');
    assert.deepEqual([r.status().problem, r.unsaved.length, idle], [null, 0, true]);
    assert.equal(h.messages(id).filter(m => m.role === 'assistant').length, 1);
    r.close(); t.mock.timers.reset();
  }
});

test('a tool that has run is not run again because its result could not be written', async t => {
  const run = tools.run;
  for (const [name, args] of [['list_files', { path: '.' }], ['write_file', { path: 'plan.md', content: 'Dig.' }]]) {
    const { h, r, task, tick, calls } = paid(t, () => said('', uses(name, args)), () => said('Done.'));
    let ran = 0; const mock = t.mock.method(tools, 'run', (...a) => { ran++; const out = run(...a); refuse(h, true); return out; });
    const id = task().id;
    r.start(); await turns();
    for (const a of h.approvals()) { h.decide(a.id, 'approved'); await turns(); }
    await tick(2);
    assert.deepEqual([ran, calls(), h.task(id).status, r.status().problem], [1, 1, 'running', READONLY]);
    refuse(h, false);
    await tick(); await turns();
    assert.deepEqual([ran, calls(), h.task(id).status], [1, 2, 'done']);
    assert.deepEqual(h.all('SELECT state FROM tool_calls').map(c => c.state), ['done']);
    assert.doesNotMatch(h.messages(id).find(m => m.role === 'tool').content, /Error|interrupted/);
    mock.mock.restore(); r.close(); t.mock.timers.reset();
  }
});

test('a note an agent saves is refused whole, and is then saved once', async t => {
  const { h, r, task, tick, calls } = paid(t, () => said('', uses('remember', { title: 'Frost', body: 'Late in May.' })), () => said('Done.'));
  const save = h.memory.tool; let tries = 0;
  h.memory.tool = function (...a) { if (++tries === 1) refuse(h, true); return save.apply(this, a); };
  const id = task().id;
  r.start(); await turns();
  h.decide(h.approvals()[0].id, 'approved'); await turns(); await tick();
  assert.deepEqual([h.get('SELECT COUNT(*) n FROM memories').n, h.task(id).status, r.status().problem], [0, 'running', READONLY]);
  refuse(h, false);
  await tick(); await turns();
  assert.deepEqual([h.get("SELECT COUNT(*) n FROM memories WHERE title='Frost'").n, calls(), h.task(id).status], [1, 2, 'done']);
  assert.match(h.messages(id).find(m => m.role === 'tool').content, /^Saved to /);
});

test('a check runs once: its result waits for the database, and so does whoever waits for it', async t => {
  const { h, r, project, task, tick, calls } = paid(t, () => said('', uses('run_check', { name: 'test' })), () => said('Done.'));
  h.dev.saveCheck(null, { projectId: project.id, name: 'test', program: 'node', args: ['-e', 'console.log("all good")'], ask: false });
  const start = h.dev.startCheck; let starts = 0;
  h.dev.startCheck = function (...a) { starts++; const x = start.apply(this, a); refuse(h, true); return x; };
  const id = task().id;
  r.start();
  await till(() => r.status().problem);
  let idle = false; r.idle().then(() => { idle = true; });
  await tick(2);
  assert.deepEqual([r.status().problem, h.get('SELECT status FROM check_runs').status, idle], [READONLY, 'running', false]);
  refuse(h, false);
  await tick(); await till(() => h.task(id).status === 'done');
  assert.deepEqual([starts, calls(), h.all('SELECT status FROM check_runs').map(x => x.status)], [1, 2, ['passed']]);
  assert.match(h.messages(id).find(m => m.role === 'tool').content, /all good/);
  assert.equal(h.events.list({ limit: 1000 }).filter(e => e.type === 'check.run' && e.data.status === 'passed').length, 1);
  await turns(); assert.equal(idle, true);
});

test('a model that could not be reached is not asked again while the note of it waits', async t => {
  const { h, r, agent, task, tick } = paid(t, ({ h }) => { refuse(h, true); throw Object.assign(Error('No answer.'), { unreachable: true }); }, () => said('From the second.'));
  h.models.setFallbacks(agent.id, [{ kind: 'ollama', model: 'n' }], h.models.route(agent.id).revision);
  const id = task().id;
  r.start(); await turns(); await tick(2);
  assert.deepEqual([h.task(id).status, r.status().problem], ['running', READONLY]);
  refuse(h, false);
  await tick(); await turns();
  assert.deepEqual([h.task(id).status, h.task(id).result], ['done', 'From the second.']);
  assert.deepEqual(types(h, id).filter(x => /^(provider|route)\./.test(x)), ['provider.error', 'route.fallback']);
});

test('a turn refused before anything was done is taken again as it stands, and nothing is asked for it', async t => {
  const { h, r, task, tick, told, calls } = paid(t, () => said('', uses('list_files', { path: '.' })), () => said('Done.'));
  const ran = r.ran; r.ran = async function (...a) { const out = await ran.apply(this, a); refuse(h, true); return out; };
  const id = task().id;
  r.start(); await turns(); await tick(2);
  assert.deepEqual([calls(), h.task(id).status, told.length], [1, 'running', 1]);
  assert.match(told[0], REFUSED, 'nothing is in memory, so nothing is said of it');
  refuse(h, false);
  await tick(); await turns();
  assert.deepEqual([calls(), h.task(id).status, r.status().problem], [2, 'done', null]);
});

test('Stop All, cancelling and closing still work at once while a reply waits to be saved', async t => {
  const start = async () => {
    const x = paid(t, ({ h }) => { refuse(h, true); return said('Listing.', uses('list_files', { path: '.' })); }, () => said('Done.'));
    const id = x.task().id;
    x.r.start(); await turns(); await x.tick();
    assert.equal(x.r.status().problem, READONLY);
    return { ...x, id };
  };
  const kept = (h, id) => h.messages(id).filter(m => m.role === 'assistant').map(m => m.content);
  const calls = (h) => h.all('SELECT state FROM tool_calls').map(c => c.state);

  // Stop All: the reply is written when there is room, then the task waits in the queue.
  let x = await start();
  x.r.stopAll();
  assert.equal(x.r.status().paused, true);
  refuse(x.h, false); await x.tick(); await turns();
  assert.deepEqual([x.h.task(x.id).status, kept(x.h, x.id), calls(x.h), x.r.status().running], ['queued', ['Listing.'], ['planned'], []]);
  await x.r.idle();
  x.r.resume(); await turns(); await x.r.idle();
  assert.deepEqual([x.h.task(x.id).status, x.calls()], ['done', 2], 'the reply it had was used, not asked for again');
  x.r.close(); t.mock.timers.reset();

  // Cancelled: what was paid for is kept and counted, and none of it is acted on.
  x = await start();
  assert.deepEqual(x.r.cancel(x.id), [x.id]);
  await x.tick();
  assert.equal(x.r.status().problem, READONLY, 'the cancellation is not saved either, and that stays told');
  refuse(x.h, false); await x.tick(); await turns();
  assert.deepEqual([x.h.task(x.id).status, kept(x.h, x.id), calls(x.h), x.h.tokenBudget(x.id).used, x.calls()], ['cancelled', ['Listing.'], [], 15, 1]);
  await x.r.idle();
  assert.equal(x.r.status().problem, null);
  x.r.close(); t.mock.timers.reset();

  // Closed with room again: the last try saves it. Closed without: it is lost, and only that.
  for (const room of [true, false]) {
    x = await start();
    if (room) refuse(x.h, false);
    x.r.close();
    assert.deepEqual([x.r.status().problem, x.r.unsaved.length], [null, 0]);
    refuse(x.h, false); await turns();
    x.h.close(); x.h.close = () => {}; await turns();
    const again = new Harness(x.dir); t.after(() => again.close());
    assert.deepEqual([again.task(x.id).status, kept(again, x.id)], ['queued', room ? ['Listing.'] : []]);
    t.mock.timers.reset();
  }
});

test('an error that is not a refused write fails the task as it always did, and is not tried again', async t => {
  for (const later of [false, true]) { // at once, or only when the kept write is tried again
    const { h, r, task, tick, calls } = paid(t, ({ h }) => { if (later) refuse(h, true); return said('Lost.'); });
    let tries = 0; h.recordStep = () => { tries++; throw Error('no such column'); };
    const id = task().id;
    r.start(); await turns();
    assert.equal(r.status().problem, later ? READONLY : null);
    refuse(h, false);
    await tick(3);
    assert.deepEqual([h.task(id).status, h.task(id).error, tries, calls(), r.status().problem], ['failed', 'no such column', 1, 1, null]);
    r.close(); t.mock.timers.reset();
  }
});

// The first try of one thing is refused by the database, while a small write after it is taken: too large for the room left.
const wontFit = (h, on, name, when = () => true) => {
  const real = on[name]; let tries = 0;
  on[name] = function (...a) {
    if (when(...a) && tries++ === 0) { refuse(h, true); try { h.run('UPDATE agents SET name=name'); } finally { refuse(h, false); } }
    return real.apply(this, a);
  };
  return () => tries;
};
const skipped = (h) => h.events.list({ limit: 1000 }).filter(e => e.type === 'workflow.skipped').map(e => e.data.reason);

test('a call and a due turn whose run does not fit in the database wait for room, and are not thrown away', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { h, r } = world(t);
  const agent = h.createAgent({ name: 'Ada', provider: scripted({ say: 'Done.' }) });
  const flow = (name, how) => h.automation.create({ name, projectId: h.createProject({ name }).id, steps: [{ id: 'one', kind: 'agent', agentId: agent.id, goal: 'Do {{input}}.' + 'x'.repeat(3000) }], ...how });
  const bell = flow('Bell', { trigger: { on: 'webhook' } }), daily = flow('Daily', { schedule: { daily: '08:00' } });
  h.automation.hook(bell.id, h.automation.hookSecret(bell.id).secret, { order: 41 });
  h.run('UPDATE workflows SET next_run_at=1 WHERE id=?', daily.id);
  const due = () => h.get('SELECT next_run_at n FROM workflows WHERE id=?', daily.id).n, noted = () => h.get('SELECT pending_at p FROM workflow_watch WHERE workflow_id=?', bell.id).p;
  fill(h, true);
  r.start(); await turns();
  for (let i = 0; i < 2; i++) { t.mock.timers.tick(1500); await turns(); }
  assert.deepEqual([skipped(h), !!noted(), due()], [[], true, 1], 'the call is still noted and the turn still due');
  assert.match(r.status().problem, /database or disk is full/);
  fill(h, false);
  for (let i = 0; i < 4; i++) { t.mock.timers.tick(1500); await turns(); }
  assert.deepEqual([bell, daily].map(w => h.automation.runs({ workflowId: w.id }).map(x => x.status)), [['done'], ['done']]);
  assert.deepEqual([skipped(h), noted(), due() > Date.now(), r.status().problem], [[], null, true, null]);
});

test('an ordinary error still uses up the call and the turn, and says why', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { h, r, project } = world(t);
  const agent = h.createAgent({ name: 'Ada', provider: scripted({ say: 'Done.' }) });
  const flow = (name, how) => h.automation.create({ name, projectId: project.id, steps: [{ id: 'one', kind: 'agent', agentId: agent.id, goal: 'Do it.' }], ...how });
  const bell = flow('Bell', { trigger: { on: 'webhook' } }), daily = flow('Daily', { schedule: { daily: '08:00' } });
  h.automation.hook(bell.id, h.automation.hookSecret(bell.id).secret, { order: 41 });
  h.run('UPDATE workflows SET next_run_at=1 WHERE id=?', daily.id);
  h.automation.begin = () => { throw Error('That cannot start.'); };
  r.start(); await turns();
  for (let i = 0; i < 3; i++) { t.mock.timers.tick(1500); await turns(); }
  assert.deepEqual(skipped(h), ['That cannot start.', 'That cannot start.'], 'once each');
  assert.equal(h.get('SELECT pending_at p FROM workflow_watch WHERE workflow_id=?', bell.id).p, null);
  assert.ok(h.get('SELECT next_run_at n FROM workflows WHERE id=?', daily.id).n > Date.now());
  assert.equal(r.status().problem, null);
});

test('a refused write fails no step and no run: the step is taken again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const steps = {
    agent: { step: (a) => ({ kind: 'agent', agentId: a.id, goal: 'Then this.' }), of: (h) => wontFit(h, h, 'createTask', (task) => task.goal === 'Then this.') },
    archive: { step: () => ({ kind: 'archive' }), of: (h) => wontFit(h, h.automation, 'archive') },
    check: { step: () => ({ kind: 'check', check: 'test' }), of: (h) => wontFit(h, h.dev, 'startCheck') },
    commit: { step: () => ({ kind: 'commit', message: 'Keep it' }), of: (h) => { h.dev.commit = () => ({ short: 'abc1234', message: 'Keep it', files: 1, tooBig: [] }); return wontFit(h, h.dev, 'commit'); } },
  };
  for (const [name, { step, of }] of Object.entries(steps)) {
    const { h, r, project } = world(t);
    const agent = h.createAgent({ name: 'Ada', provider: scripted({ say: 'Done.' }) });
    h.dev.saveCheck(null, { projectId: project.id, name: 'test', program: 'node', args: ['-e', '1'], ask: false });
    const flow = h.automation.create({ name: 'Flow', projectId: project.id, steps: [{ id: 'first', kind: 'agent', agentId: agent.id, goal: 'First.' }, { id: 'second', after: ['first'], ...step(agent) }] });
    const tried = of(h), said = []; r.onProblem = words => said.push(words);
    const run = h.automation.start(flow.id);
    r.start(); await turns(); await turns();
    assert.deepEqual([tried(), said.length, h.automation.run(run.id).status], [1, 1, 'running'], name);
    for (let i = 0; i < 3; i++) { t.mock.timers.tick(1500); await turns(); }
    await till(() => h.automation.run(run.id).status !== 'running');
    const done = h.automation.run(run.id);
    assert.deepEqual([done.status, done.steps.map(s => [s.status, s.error])], ['done', [['done', null], ['done', null]]], name);
    r.close();
  }
});

test('a refused write fails no run whose step was waiting for its next try', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let calls = 0;
  const { h, r, project } = world(t, { chat: async () => { if (++calls === 1) throw Error('model busy'); return said('Done.'); } });
  const agent = h.createAgent({ name: 'Ada', provider: { kind: 'ollama', model: 'm' } });
  const flow = h.automation.create({ name: 'Flow', projectId: project.id, steps: [{ id: 'one', kind: 'agent', agentId: agent.id, goal: 'Try.', retries: 1 }] });
  const run = h.automation.start(flow.id);
  r.start(); await turns();
  assert.equal(h.automation.run(run.id).steps[0].status, 'pending');
  h.run('UPDATE workflow_steps SET retry_at=1');
  const tried = wontFit(h, h.automation, 'advance');
  t.mock.timers.tick(1500); await turns();
  assert.deepEqual([tried(), h.automation.run(run.id).status, calls], [1, 'running', 1]);
  t.mock.timers.tick(1500); await turns(); await turns();
  assert.deepEqual([h.automation.run(run.id).status, calls], ['done', 2]);
});

test('only one runner executes a world at a time', t => {
  const dir = tmp(t);
  const h = new Harness(dir);
  const one = new Runner(h), two = new Runner(h), three = new Runner(h);
  t.after(() => { one.close(); two.close(); three.close(); h.close(); });
  assert.equal(one.start(), true);
  assert.equal(two.start(), false);
  assert.deepEqual([two.status().active, two.status().owner], [false, process.pid]);
  one.close();
  assert.equal(fs.existsSync(path.join(h.folder, 'harness.lock')), false, 'closing removes the pid note');
  assert.equal(three.start(), true, 'closing releases the lock');
});

// Windows gives a dead process's pid to a new one quickly. A lock that trusted the pid kept a world
// read-only for as long as that unrelated process lived (the recovery drill stalled on hosted Windows).
test('a lock left by a runner that died does not hold the world, even when its pid now belongs to a live process', t => {
  const h = new Harness(tmp(t));
  const r = new Runner(h);
  t.after(() => { r.close(); h.close(); });
  fs.writeFileSync(path.join(h.folder, 'harness.lock'), JSON.stringify({ pid: process.ppid }));
  assert.equal(r.start(), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(h.folder, 'harness.lock'), 'utf8')), { pid: process.pid });
});

test('a runner in another process holds the world until that process is killed', async t => {
  const { spawn } = require('node:child_process');
  const h = new Harness(tmp(t));
  const watcher = new Runner(h), next = new Runner(h);
  const code = `const { Harness } = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'harness'))});
    const { Runner } = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'harness', 'runner'))});
    const h = new Harness(process.argv[1]); console.log(new Runner(h).start() ? 'held' : 'refused'); setInterval(() => {}, 1000);`;
  const child = spawn(process.execPath, ['-e', code, h.folder], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = new Promise(resolve => child.on('exit', resolve));
  t.after(async () => { child.kill('SIGKILL'); await exited; watcher.close(); next.close(); h.close(); });
  const said = await new Promise(resolve => child.stdout.once('data', d => resolve(String(d).trim())));
  assert.equal(said, 'held');
  assert.equal(watcher.start(), false);
  assert.equal(watcher.status().owner, child.pid);
  child.kill('SIGKILL');
  await exited;
  assert.equal(next.start(), true, 'the operating system dropped the dead runner\'s lock');
});

test('Ollama is asked for a context that fits the request, in coarse steps', async t => {
  const srv = await fake(t, () => [200, { model: 'qwen3:8b', message: { role: 'assistant', content: 'ok' }, prompt_eval_count: 1, eval_count: 1 }]);
  const c = providers.validate({ kind: 'ollama', model: 'qwen3:8b', endpoint: `http://127.0.0.1:${srv.port}` });
  const ask = async (chars, extra = {}) => { await providers.chat(c, { messages: [{ role: 'user', content: 'x'.repeat(chars) }], tools: [], timeoutMs: 5000, ...extra }); return srv.seen.at(-1).body.options; };
  assert.deepEqual(await ask(10), { num_ctx: 4096 });
  assert.deepEqual(await ask(10, { maxOutputTokens: 500 }), { num_ctx: 4096, num_predict: 500 });
  assert.equal((await ask(4 * 7000)).num_ctx, 16384, '7000 of input and room for the reply');
  assert.equal((await ask(4 * 5000, { maxOutputTokens: 1000 })).num_ctx, 8192);
  assert.equal((await ask(4 * 7000, { maxOutputTokens: 1000 })).num_ctx, 16384, 'the estimate is given a margin, because code takes more tokens than its bytes say');
  assert.equal((await ask(900000)).num_ctx, 131072);
});

test('a local model may be named with a slash, and nothing that changes a path or goes to the cloud', () => {
  const model = (name) => providers.validate({ kind: 'ollama', model: name }).model;
  assert.equal(model('hf.co/bartowski/x-GGUF:Q4_K_M'), 'hf.co/bartowski/x-GGUF:Q4_K_M');
  assert.equal(model('huihui_ai/qwen:7b'), 'huihui_ai/qwen:7b');
  assert.equal(model('huihui_ai/qwen'), 'huihui_ai/qwen:latest');
  for (const bad of ['/etc/passwd:1', '../x:1', 'a/../b:1', 'a..b/c:1', 'a//b:1', 'a/b/c/d:1', 'http://x/y:1', 'a/b:1?c', 'a%2fb:1', 'a\\b:1', 'cloud/x:1', 'a/gpt-oss:120b-cloud'])
    assert.throws(() => model(bad), /Cloud models are not used/, bad);
});

test('a write is refused when its file changed after the owner was asked', async (t) => {
  const { h, r, project } = world(t);
  const write = (content, path = 'plan.md') => ({ say: 'Writing.', tool: { name: 'write_file', arguments: { path, content } } });
  const a = h.createAgent({ name: 'Rivet', provider: scripted(write('one'), write('two'), write('three'), write('new', 'other.md'), { say: 'done' }) });
  const task = h.createTask({ projectId: project.id, agentId: a.id, title: 'Plan', goal: 'Plan' });
  const file = path.join(project.workspace, 'plan.md');
  r.start();
  const approve = async () => { await r.idle(); const [p] = h.approvals(); h.decide(p.id, 'approved'); await r.idle(); };
  await approve(); // one, onto no file
  await approve(); // two, onto what this task wrote itself
  assert.equal(fs.readFileSync(file, 'utf8'), 'two');
  await r.idle();
  fs.writeFileSync(file, 'the owner edited this');
  await approve();
  assert.equal(fs.readFileSync(file, 'utf8'), 'the owner edited this');
  const results = () => h.messages(task.id).filter(m => m.role === 'tool').map(m => m.content);
  assert.equal(results()[2], 'Error: That file changed after you asked. Read it again and propose the write again.');
  await r.idle();
  fs.writeFileSync(path.join(project.workspace, 'other.md'), 'appeared meanwhile');
  await approve();
  assert.equal(fs.readFileSync(path.join(project.workspace, 'other.md'), 'utf8'), 'appeared meanwhile');
  assert.match(results()[3], /That file changed after you asked/);
});

test('two agents of one project read and write one workspace, each write under its own approval', async t => {
  const { h, r, project } = world(t);
  r.start();
  const make = (name, ...script) => h.createAgent({ name, provider: scripted(...script) });
  const write = (text) => ({ say: 'Writing.', tool: { name: 'write_file', arguments: { path: 'plan.md', content: text } } });
  const ada = make('Ada', write('beans\n'), { say: 'Done.' });
  const bo = make('Bo', { say: 'Reading.', tool: { name: 'read_file', arguments: { path: 'plan.md' } } }, write('beans\npeas\n'), { say: 'Done.' });
  const run = async (agent) => {
    const task = h.createTask({ projectId: project.id, agentId: agent.id, title: agent.name, goal: 'Plan.' });
    await r.idle();
    const [ask] = h.approvals();
    assert.deepEqual([ask.agentId, ask.tool], [agent.id, 'write_file']);
    return { task, ask };
  };
  const file = path.join(h.project(project.id).workspace, 'plan.md');
  const first = await run(ada);
  assert.equal(fs.existsSync(file), false, 'nothing is written before the approval');
  h.decide(first.ask.id, 'approved');
  await r.idle();
  const second = await run(bo);
  assert.equal(h.all("SELECT output FROM tool_calls WHERE task_id=? AND tool='read_file'", second.task.id)[0].output.includes('beans'), true, 'Bo reads what Ada wrote');
  assert.equal(fs.readFileSync(file, 'utf8'), 'beans\n');
  h.decide(second.ask.id, 'approved');
  await r.idle();
  assert.equal(fs.readFileSync(file, 'utf8'), 'beans\npeas\n');
});
