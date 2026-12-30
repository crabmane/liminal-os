// The models an agent can be given, asked over HTTP: what is sent to each kind of endpoint, how its
// answer is read, what each failure is called, and the line the connection log keeps of it. Every
// model here is a stand-in on this computer that answers with bytes a case gives it.
import { createRequire } from 'node:module';
import { StandIn, http, HERE, DEAD } from './lib/stand-in.mjs';
const require = createRequire(import.meta.url);
const providers = require('../../src/harness/providers.js'), { health } = require('../../src/harness/models.js'), netLog = require('../../src/core/net-log.js');

const O = { kind: 'ollama', model: 'tide:1b', endpoint: `http://${HERE}` }, C = { kind: 'openai-compatible', model: 'own', endpoint: `http://${HERE}/v1` }, K = { ...C, keyEnv: 'MADE_UP_KEY' }, env = { MADE_UP_KEY: 'made-up-key' };
const say = (content, more = {}, rest = {}) => http(200, { model: 'tide:1b', message: { role: 'assistant', content, ...more }, done: true, prompt_eval_count: 12, eval_count: 3, ...rest });
const tell = (content, more = {}, rest = {}) => http(200, { model: 'own-1', choices: [{ index: 0, message: { role: 'assistant', content, ...more }, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 4 }, ...rest });
const tool = { type: 'function', function: { name: 'read_file', description: 'Reads “a file”.', parameters: { type: 'object', properties: { path: { type: 'string' } } } } };
const talk = [{ role: 'system', content: 'You keep tides.' }, { role: 'user', content: 'Läs\n"filen" 潮' }, { role: 'assistant', content: 'I read.', toolCalls: [{ id: 'call_0', name: 'read_file', arguments: { path: 'a.md', n: 1.50, deep: [null, true] } }] }, { role: 'tool', toolCallId: 'call_0', toolName: 'read_file', content: 'High water: 04:10' },
  { role: 'assistant', content: '', toolCalls: [{ id: 'call_1', name: 'list_files', arguments: null }] }, { role: 'tool', toolCallId: 'call_1', toolName: 'list_files', content: '' }, { role: 'assistant', content: '' }];
const hi = { messages: [{ role: 'user', content: 'Hi' }], tools: [] };
const ask = (c, answers, more = {}) => ['ask', [c, { ...hi, ...more }, Array.isArray(answers) ? answers : [answers]]];
const both = (f) => [[O, say], [C, tell]].flatMap(([c, ok]) => f(c, ok));
const call = (...calls) => ({ tool_calls: calls }), fn = (args, name = 'read_file', more = {}) => ({ function: { name, arguments: args }, ...more });
const text = (n) => 'x'.repeat(n), head = 'HTTP/1.1 200 OK\r\ncontent-type: application/json\r\n';
const good = JSON.stringify({ message: { content: 'In parts.' } }), chunk = (s) => Buffer.byteLength(s).toString(16) + '\r\n' + s + '\r\n';
const check = (c, answers, more = {}) => ['health', [c, Array.isArray(answers) ? answers : [answers], { env, ...more }]];
const list = (...ids) => http(200, { data: ids.map((id) => ({ id })) });

// The codes of the log that both editions name alike; any other is one of the program's own.
const named = (code) => (code === null || /^(HTTP_\d+|ERROR|ECONNREFUSED)$/.test(code) ? code : 'OTHER');
async function one(w, op, args) {
  const [config, request, answers] = op === 'ask' ? args : [args[0], args[2], args[1]], lines = [], { stopAfter, ...rest } = w.put(request);
  w.answers = w.put(answers); w.asked = [];
  netLog.to((e) => lines.push([netLog.target(e.to), e.why, e.by, e.result, named(e.code), e.bytesIn ?? null]));
  const ctl = new AbortController();
  if (stopAfter !== undefined) setTimeout(() => ctl.abort('stop'), stopAfter);
  let said;
  try {
    if (op === 'health') said = await health(w.put(config), rest);
    else { const r = await providers.chat(providers.validate(w.put(config)), { timeoutMs: 5000, env: {}, ...rest, signal: ctl.signal }); said = { text: r.text, toolCalls: r.toolCalls, model: r.model, usage: r.usage, truncated: r.truncated === true }; }
  } catch (e) { said = { error: String(e.message), unreachable: e.unreachable === true, aborted: e.aborted === true }; }
  netLog.to(null);
  return w.take({ said, asked: w.asked, log: lines });
}
export default {
  open: () => new StandIn().listen(),
  async call(w, op, args) {
    if (op === 'room') { const r = await one(w, 'ask', [O, { messages: [{ role: 'user', content: text(args[0]) }], tools: args[1] ?? [], ...(args[2] ? { maxOutputTokens: args[2] } : {}) }, [say('ok')]]); return JSON.parse(r.asked[0][3]).options; }
    // An answer of exactly so many bytes, ended in each of the three ways there are.
    if (op === 'huge') {
      const [how, n] = args, body = '{"message":{"content":"' + text(n - 26) + '"}}';
      const { said } = await one(w, 'ask', [O, hi, [{ raw: how === 'length' ? head + `content-length: ${n}\r\n\r\n` + body : how === 'chunks' ? head + 'transfer-encoding: chunked\r\n\r\n' + chunk(body) + '0\r\n\r\n' : head + '\r\n' + body }]]);
      return said.error ?? said.text.length;
    }
    return one(w, op, args);
  },
  cases: [
    { name: 'what is sent, and what is read of the answer', steps: [
      ask(O, say('Hi there.'), { messages: talk, tools: [tool] }), ask(C, tell('Hi there.'), { messages: talk, tools: [tool] }), ask(K, tell('With a key.'), { env }), ask(K, [], { env: {} }), ask(K, [], { env: { MADE_UP_KEY: '' } }),
      ask(K, tell('x'), { env: { MADE_UP_KEY: ' spaced é \n' } }), ask(K, [], { env: { MADE_UP_KEY: 'a\nb' } }), ask(K, [], { env: { MADE_UP_KEY: '潮' } }),
      ...both((c, ok) => [ask(c, ok('Short.'), { maxOutputTokens: 700 }), ask(c, ok(null)), ask(c, ok(['a'])), ask(c, ok('x', {}, { model: '' })), ask(c, ok('x', {}, { model: 7 }))]),
      ask(C, tell('Cut.', {}, { choices: [{ message: { content: 'Cut.' }, finish_reason: 'length' }] })), ask(O, say('Cut.', {}, { done_reason: 'length' })), ask(O, say('Uncounted é.', {}, { eval_count: '3' })), ask(C, tell('Uncounted é.', {}, { usage: null })), ask(C, tell('Counted oddly.', {}, { usage: { prompt_tokens: 1.5, completion_tokens: 2 } })),
    ] },
    { name: 'the room a local model is asked for', steps: [[0], [3000], [6300], [6310], [11_000], [12_000], [60_000], [500_000], [6000, [tool]], [6000, [], 4096], [6000, [tool], 1]].map((a) => ['room', a]) },
    { name: 'the tools a model asks for', steps: both((c, ok) => [
      ask(c, ok('Two.', call(fn({ path: 'a' }), fn('{"path":"b"}', 'list_files', { id: 'mine' })))),
      ask(c, ok('', call(fn('not json'), fn('[1]'), fn('7'), fn(''), fn(null), fn(['a']), fn({}, null), fn({}, 7, { id: 9 }), {}, null, 'x', fn({}, 'n', { id: 'i'.repeat(90) })))),
      ask(c, ok('', { tool_calls: 'none' })), ask(c, ok('', { tool_calls: null })),
    ]) },
    { name: 'answers that are not one', steps: both((c) => [
      ...['', 'plain words', '7', 'null', '"text"', '[]', '{}', '{"message":7,"choices":7}', '{"message":[],"choices":[{"message":[]}]}', '{"choices":[]}', '{"choices":[null]}', '\ufeff{}'].map((t) => ask(c, http(200, t))),
      ...[http(400, { error: { message: 'No such model.' } }), http(404, { error: 'not found' }), http(500, 'Broken ' + text(400)), http(500, ''), http(401, { error: { code: 5 } }), http(403, { error: { message: '' } }), http(429, { error: { message: text(400) } }), http(502, 'gone'), http(503, { error: 'busy' }), http(504, ''), http(501, '[]')].map((a) => ask(c, a)),
      ...[301, 302, 304, 307].map((s) => ask(c, http(s, 'x', { location: 'http://' + DEAD + '/other' }))), ask(c, http(204, '', { 'content-length': null })),
    ]) },
    { name: 'answers in parts, and ones that never come whole', steps: [
      ask(O, { raw: head + 'transfer-encoding: chunked\r\n\r\n' + chunk(good.slice(0, 9)), rest: chunk(good.slice(9)) + '0\r\n\r\n' }), ask(O, { raw: head + 'Transfer-Encoding: chunked\r\n\r\n' + chunk(good) + '0;end=1\r\ntrailer: x\r\n\r\n' }),
      ask(O, { raw: head + '\r\n' + good.slice(0, 9), rest: good.slice(9) }), ask(O, { raw: 'HTTP/1.1 100 Continue\r\n\r\n', rest: head + '\r\n' + good }), ask(O, { raw: 'HTTP/1.1 103 Early Hints\r\nlink: x\r\n\r\n', rest: head + '\r\n' + good }), ask(O, { raw: 'HTTP/1.0 200 OK\r\n\r\n' + good }), ask(O, { raw: head + `content-length: ${good.length}\r\n\r\n` + good + 'more than it said', open: true }),
      ask(O, { raw: head + 'content-length: 500\r\n\r\n' + good }), ask(O, { raw: head + 'transfer-encoding: chunked\r\n\r\n' + chunk(good) }), ask(O, { raw: head + 'transfer-encoding: chunked\r\n\r\nzz\r\n' }), ask(O, { raw: '' }), ask(O, { raw: 'HTTP/1.1 200 OK\r\ncontent-' }), ask(O, { raw: 'SSH-2.0-tide\r\n\r\n' }), ask(O, []),
      ask(O, { raw: '', open: true }, { timeoutMs: 600 }), ask(O, { raw: head + '\r\n{', open: true }, { timeoutMs: 600 }), ask(C, { raw: '', open: true }, { timeoutMs: 1400 }),
      ask(O, { raw: '', open: true }, { stopAfter: 150 }), ask(O, { raw: head + '\r\n{', open: true }, { stopAfter: 150 }),
      ask({ ...O, endpoint: 'http://' + DEAD }, []), ask({ ...C, endpoint: 'http://' + DEAD + '/v1' }, []), ask({ ...C, endpoint: 'https://' + HERE + '/v1' }, []),
    ] },
    { name: 'an answer larger than is taken', steps: [1024 * 1024, 1024 * 1024 + 1].flatMap((n) => ['length', 'chunks', 'close'].map((how) => ['huge', [how, n]])) },
    { name: 'whether a model can be reached', steps: [
      check(O, http(200, { models: [{ name: 'other:1b' }, { model: 'tide:1b' }, null, 7] })), check(O, http(200, { models: [{ name: 'other:1b' }] })), check(O, http(200, { models: 'none' })), check(O, http(200, '7')), check(O, http(200, 'words')), check(O, http(500, 'broken')), check(O, http(302, '', { location: 'http://' + DEAD })), check(O, http(401, '')),
      check(K, list('own', 'big')), check(K, list('big', 'n'.repeat(100))), check(K, list()), check(K, list(...Array.from({ length: 12 }, (_, i) => 'm' + i))), check(K, http(200, 'null')), check(K, http(401, { error: 'made-up-key is wrong' })), check(K, http(403, '')), check(K, [], { env: {} }), check(K, [], { env: { MADE_UP_KEY: 'a\nb' } }), check(C, list('own')),
      check({ ...O, endpoint: 'http://' + DEAD }, []), check(O, { raw: '', open: true }, { timeoutMs: 600 }), check(O, { raw: head + '\r\n{', open: true }, { timeoutMs: 600 }), check(O, { raw: head + 'content-length: 500\r\n\r\n{' }), check({ kind: 'scripted', script: [{ say: 'x' }] }, []), check({ kind: 'claude-code' }, []), check({ kind: 'magnitude', model: 'm' }, []), check({ kind: 'worker', provider: { kind: 'ollama', model: 'm' } }, []),
    ] },
  ],
};
