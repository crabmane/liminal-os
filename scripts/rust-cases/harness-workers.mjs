// Workers without their link: join codes, who is enrolled, keys, what is kept of the other end's words, and a worker's own checks.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { $, T, mark, suite } from './lib/harness-world.mjs';
const require = createRequire(import.meta.url);
const W = require('../../src/harness/workers.js'), own = require('../../src/harness/worker.js');
const ID = '0123456789abcdef'.repeat(2), KEY = '0123456789abcdef'.repeat(4), U = '0123abcd-4567-89ab-cdef-0123456789ab';
const join = (more = {}) => ({ host: '127.0.0.1', port: 47820, id: ID, key: KEY, ...more }), coded = (o) => 'LW1.' + Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url'), J = { h: '127.0.0.1', p: 47820, i: ID, k: KEY };
const machine = { os: 'linux', arch: 'x64', release: '6.1.0-rc+1', cpus: 8, memMB: 16000, node: 'v22.1.0' }, admit = (said, address = '192.168.1.5', save) => ['admit', [said, address], ...(save ? [save] : [])];
const state = { v: 1, host: '127.0.0.1', port: 47820, workerId: U, key: KEY, name: 'Den' }, caps = { needs: ['model:ollama', 'model:scripted'], models: ['qwen3:4b'] };
const demo = { kind: 'scripted', script: [{ say: 'Hi.' }] }, local = { kind: 'ollama', model: 'qwen3:4b', endpoint: 'http://10.0.0.9:11434' }, talk = [{ role: 'user', content: 'Go' }], job = (more = {}, time = 60000, c = caps) => ['job', [{ provider: local, messages: talk, tools: [], ...more }, time, c]];
const base = suite([
  { name: 'join codes', steps: [['joinCode', [join()]], ['joinCode', [join({ host: '::1', port: 1 })]], ...[coded(J), `  ${coded(J)}\n`, coded({ ...J, h: '::1' }), coded({ ...J, h: 'example.org' }), coded({ ...J, h: '127.0.0.01' }), coded({ ...J, p: 0 }), coded({ ...J, p: 65536 }), coded({ ...J, p: '1' }), coded({ ...J, i: 'x' }), coded({ ...J, k: KEY.toUpperCase() }), coded({ ...J, more: 1 }), coded('{"h":"127.0.0.1"'), 'LW2.' + coded(J).slice(4), 'LW1.abc', coded(J) + '=', '', 'LW1.' + 'a'.repeat(601)].map((c) => ['parseJoin', [c]])] },
  { name: 'what is kept of a worker\'s words', steps: [...[' Den ', 'a'.repeat(40), 'a'.repeat(41), '', '-a', 'a_b.c-d e', 'dé', 'a\tb'].map((n) => ['cleanName', [n]]), ...[null, [], {}, { needs: ['model:ollama', 'model:ollama', 'shell', 5], models: ['a', 'a', '-b', 'c d', 'org/m:1', 7, 'x'.repeat(129), ...Array.from({ length: 70 }, (_, i) => 'm' + i)] }, { needs: 'model:ollama', models: {} }].map((c) => ['cleanCaps', [c]]),
    ...[null, [], {}, { text: 5, toolCalls: 'x', model: 7, usage: { input: -1, output: 2e9, estimated: false } }, { text: 'ok', toolCalls: [{ id: 5, name: 'read_file', arguments: { path: 'a' } }, null, { name: 'x'.repeat(90), arguments: [1] }, ...Array(20).fill({})], model: 'm'.repeat(130), usage: { input: 1.5, output: 3 }, truncated: true, protocolError: 'e'.repeat(600), secret: 1 }, { truncated: 1, protocolError: '' }].map((r) => ['cleanReply', [r, 'Den']])] },
  { name: 'enrolled, revoked and removed', steps: [['workers.list'], ['workers.status'], admit({}), admit({ name: 'Den' }), admit({ name: 'Den', platform: [] }), admit({ name: ' Den ', platform: machine }, undefined, 'd'), ['@clock', [T + 1000]], admit({ name: 7, platform: { os: 'linux; rm', cpus: -1, memMB: 1e12, node: 5 } }, 'x'.repeat(70), 'e'), ['key', [$('d.workerId'), 1]], ['key', [$('d.workerId'), 2]],
    mark(`UPDATE workers SET capabilities='{"needs":["model:ollama","model:scripted"],"models":["m"]}', concurrency=2, last_seen_at=5 WHERE name='Den'`), mark("INSERT INTO settings VALUES('workers.listen','{\"host\":\"127.0.0.1\",\"port\":47820}')"), ['workers.list'], ['workers.status'], ['workers.forget', [$('d.workerId')]], ['workers.revoke', [$('d.workerId')]], ['workers.revoke', [$('d.workerId')]], ['workers.revoke', ['none']], ['workers.list'],
    mark(`INSERT INTO worker_jobs VALUES('j1','model','model:ollama',NULL,NULL,NULL,'00000000-0000-4000-8000-000000000001',1,'done',NULL,10,11,12,1); INSERT INTO worker_jobs VALUES('j2','model','model:scripted',NULL,'t','a','ffffffff-0000-4000-8000-000000000001',3,'failed','no',10,11,12,1); INSERT INTO worker_jobs VALUES('j3','model','model:odd',NULL,NULL,NULL,NULL,0,'queued',NULL,9,NULL,NULL,NULL)`), ['workers.recent'], ['workers.recent', [{ limit: 1 }]], ['workers.recent', [{ limit: 0 }]], ['workers.recent', [{ limit: 201 }]],
    ['workers.forget', [$('d.workerId')]], ['workers.forget', [$('d.workerId')]], ['workers.recent'], mark("UPDATE settings SET value='{\"host\":5}'"), ['workers.status'], ['many', [31]], admit({ name: 'More', platform: machine }), ['news'], ['tables'], ['@reopen'], ['workers.recent']] },
  { name: 'the file of a worker', only: 'unix', steps: [['state'], ['forget'], ['keep', [JSON.stringify(state), 0o644]], ['state'], ['keep', [JSON.stringify(state), 0o600]], ['state'], ...[{ v: 2 }, { host: 5 }, { port: 'x' }, { workerId: 'x' }, { key: 'x' }, { name: null }].map((m) => ({ ...state, ...m })).flatMap((s) => [['keep', [JSON.stringify(s), 0o600]], ['state']]), ['keep', ['{', 0o600]], ['state'], ['forget'], ['forget'], ['state'], ['@write', ['worker.json/x', '']], ['state']] },
  { name: 'a job is checked again by the worker', steps: [['job', [null, 60000, caps]], ['job', [[], 60000, caps]], job(), job({}, 1), job({}, 1e9), job({}, 'soon'), job({ maxOutputTokens: 5 }), job({ maxOutputTokens: 9e6 }), job({ maxOutputTokens: -5 }), job({ provider: demo }), job({ provider: { kind: 'claude-code', model: 'sonnet' } }), job({ provider: { kind: 'ollama', model: 'other:1b' } }), job({ provider: { kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:1/v1' } }), job({ provider: { kind: 'worker', worker: null, provider: demo } }), job({ provider: null }), job({ provider: { kind: 'shell' } }),
    ...[null, [], [null], [{ role: 'root', content: 'x' }], [{ role: 'user', content: 5 }], [{ role: 'assistant' }], Array(1001).fill(talk[0])].map((messages) => job({ messages })), ...[null, [5], [[]], Array(65).fill({}), [{ type: 'function' }]].map((tools) => job({ tools })), ['job', [{ provider: local, messages: [{ role: 'user', content: 'cut' }], tools: [] }, 60000, caps]]] },
]);
async function call(w, op, a) {
  const k = w.h.workers, file = path.join(w.dir, 'worker.json');
  switch (op) {
    case 'joinCode': return W.joinCode(a[0]);
    case 'parseJoin': return W.parseJoin(a[0]);
    case 'cleanName': return W.cleanName(a[0]);
    case 'cleanCaps': return W.cleanCaps(a[0]);
    case 'cleanReply': return W.cleanReply(a[0], a[1]);
    case 'admit': return k.admit(a[0], a[1]);
    case 'many': for (let i = 0; i < a[0]; i++) k.admit({ name: 'w' + i, platform: machine }, ''); return null;
    case 'key': return k.key(a[0], a[1]).toString('hex');
    case 'keep': fs.rmSync(file, { force: true }); fs.writeFileSync(file, a[0], { mode: a[1] }); return null;
    case 'state': try { return own.readState(file); } catch (e) { throw Error(e.message.replaceAll(w.dir, '<profile>')); }
    case 'forget': return own.forget(w.dir);
    // What the model would have been asked stands in the answer.
    case 'job': { let asked; const chat = async (config, r) => { asked = { config, timeoutMs: r.timeoutMs, max: r.maxOutputTokens ?? null, messages: r.messages.length, tools: r.tools.length }; const cut = r.messages[0].content === 'cut'; return { text: 'Hi.', toolCalls: [{ id: 'c', name: 'n', arguments: {} }], model: 'm', usage: { input: 1, output: 2, estimated: false }, extra: 1, ...(cut ? { truncated: true, protocolError: 'One JSON object.' } : {}) }; };
      try { return [await own.runModelJob(a[0], { timeoutMs: a[1], caps: a[2], chat }), asked]; } catch (e) { return ['declined', e.message, e.retry === true]; } }
    default: return base.call(w, op, a);
  }
}
export default { ...base, call };
