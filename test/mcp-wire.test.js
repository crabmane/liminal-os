'use strict';
// The wire of the Model Context Protocol, both versions of it: what is answered, what is refused
// with which words, and what goes over two streams. The last tests run a real child process.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const v8 = require('node:v8');
const vm = require('node:vm');
const { once } = require('node:events');
const { PassThrough } = require('node:stream');
const { setImmediate: tick } = require('node:timers/promises');
const { spawn, spawnSync } = require('node:child_process');
const { Mall } = require('../src/core/shift');
const wire = require('../src/harness/mcp-wire');

const WIRE = path.resolve(__dirname, '../src/harness/mcp-wire.js');
const RECEIPTS = path.resolve(__dirname, '../scripts/mcp-receipts.js');
const [MODERN, LEGACY] = ['2026-07-28', '2025-11-25'];
const NAMED = 'io.modelcontextprotocol/protocolVersion', ABLE = 'io.modelcontextprotocol/clientCapabilities';
const SERVER = { 'io.modelcontextprotocol/serverInfo': { name: 'desk', version: '1.0.0' } };
const TOOLS = [{ name: 'echo', description: 'Says it back.', inputSchema: { type: 'object' } }];
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_')));

const meta = (version = MODERN) => ({ [NAMED]: version, [ABLE]: {} });
const ask = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
const now = (id, method, params = {}) => ask(id, method, { ...params, _meta: meta() });
const note = (method, params) => ({ jsonrpc: '2.0', method, ...(params ? { params } : {}) });
const cancel = (requestId) => note('notifications/cancelled', { requestId });
const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
const refusal = (id, code, message, data) =>
  ({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data ? { data } : {}) } });
const unknown = () => Object.assign(Error('This grant does not hold it: read_file'), { code: 'unknown' });

// A session whose calls can be watched, and held until the test lets them go.
function desk(over = {}) {
  const seen = [], logged = [], held = new Map();
  const session = wire.createSession({
    info: { name: 'desk', version: '1.0.0' }, instructions: 'Ask before you change anything.', tools: () => TOOLS,
    call: async (name, args, { signal }) => {
      seen.push({ name, args, signal });
      if (name === 'hold') return new Promise((go, fail) => held.set(args.as, { go: (text) => go({ text }), fail }));
      if (name === 'breaks') throw Error('disk of /home/owner is full');
      if (name === 'sorry') return { text: 'There is no such task.', isError: true };
      if (name !== 'echo') throw unknown();
      return { text: `said ${args.text}` };
    },
    log: (e) => logged.push(e.message), ...over });
  return { session, seen, logged, held, route: session.route };
}
async function older(over) { // a desk after the handshake of 2025-11-25
  const d = desk(over);
  await d.route(ask('begin', 'initialize', { protocolVersion: LEGACY, capabilities: {}, clientInfo: { name: 't', version: '1' } }));
  assert.equal(await d.route(note('notifications/initialized')), null);
  return d;
}
// The same session on two streams. `finish` ends the input and gives what was written.
function lines(session, { output = new PassThrough(), ...over } = {}) {
  const input = new PassThrough(), error = new PassThrough();
  let out = '', err = '';
  output.on('data', (c) => { out += c; });
  error.on('data', (c) => { err += c; });
  const done = wire.serveLines(session, { input, output, error, ...over });
  const messages = () => out.split('\n').slice(0, -1).map((x) => JSON.parse(x));
  return { input, output, error, done, messages, out: () => out, err: () => err,
    send: (...rows) => input.write(rows.map((r) => `${typeof r === 'string' ? r : JSON.stringify(r)}\n`).join('')),
    finish: async () => { input.end(); await done; await tick(); await tick(); return messages(); } };
}

test('the wire knows two versions and nothing of the program around it', () => {
  assert.deepEqual(wire.VERSIONS, [MODERN, LEGACY]);
  const source = fs.readFileSync(WIRE, 'utf8');
  assert.deepEqual([...source.matchAll(/require\(([^)]*)\)/g)].map((m) => m[1]), ["'node:buffer'"]);
  assert.doesNotMatch(source, /process\.|child_process|electron'/);
});

test('2026-07-28: a request is answered without a handshake, and every result says what it is', async () => {
  const { route, seen } = desk();
  assert.deepEqual(await route(now(1, 'tools/call', { name: 'echo', arguments: { text: 'hello' } })),
    reply(1, { resultType: 'complete', content: [{ type: 'text', text: 'said hello' }], _meta: SERVER }));
  assert.deepEqual(await route(now('two', 'tools/list')),
    reply('two', { resultType: 'complete', tools: TOOLS, ttlMs: 0, cacheScope: 'private', _meta: SERVER }));
  assert.deepEqual(await route(now(3, 'server/discover')),
    reply(3, { resultType: 'complete', supportedVersions: [MODERN, LEGACY], capabilities: { tools: {} },
      instructions: 'Ask before you change anything.', ttlMs: 0, cacheScope: 'private', _meta: SERVER }));
  assert.deepEqual(await route(now(4, 'tools/call', { name: 'sorry' })),
    reply(4, { resultType: 'complete', content: [{ type: 'text', text: 'There is no such task.' }], isError: true, _meta: SERVER }));
  assert.deepEqual(seen.map((s) => s.args), [{ text: 'hello' }, {}], 'without arguments a tool gets an empty object');
  const { result } = await desk({ instructions: undefined }).route(now(5, 'server/discover'));
  assert.equal('instructions' in result, false);
});

test('2026-07-28: both fields of _meta are required, each with its type', async () => {
  const { route, seen } = desk();
  for (const _meta of [{ [NAMED]: MODERN }, { [ABLE]: {} }, { [NAMED]: 20260728, [ABLE]: {} }, { [NAMED]: null, [ABLE]: {} },
    { [NAMED]: MODERN, [ABLE]: null }, { [NAMED]: MODERN, [ABLE]: [] }, { [NAMED]: MODERN, [ABLE]: 'all' }, { [NAMED]: '1999-01-01' }]) {
    assert.deepEqual(await route(ask(1, 'tools/call', { name: 'echo', _meta })),
      refusal(1, -32602, `_meta must hold ${NAMED}, a string, and ${ABLE}, an object`), JSON.stringify(_meta));
  }
  assert.equal(seen.length, 0);
});

test('a version this side does not speak is refused with the ones it does', async () => {
  const { route, seen } = desk();
  for (const version of ['1900-01-01', '2027-01-01', '', '__proto__']) {
    assert.deepEqual(await route(ask(9, 'tools/call', { name: 'echo', _meta: meta(version) })),
      refusal(9, -32022, 'Unsupported protocol version', { supported: [MODERN, LEGACY], requested: version }));
  }
  assert.equal(seen.length, 0);
});

test('2025-11-25: initialize, then notifications/initialized, then plain results', async () => {
  const { route } = desk();
  const begin = { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'old', version: '1' } };
  assert.deepEqual(await route(ask(0, 'initialize', begin)), reply(0, { protocolVersion: LEGACY, capabilities: { tools: {} },
    serverInfo: { name: 'desk', version: '1.0.0' }, instructions: 'Ask before you change anything.' }), 'the older version, whatever was asked');
  assert.equal(await route(note('notifications/initialized')), null);
  assert.deepEqual(await route(ask(1, 'tools/list')), reply(1, { tools: TOOLS }));
  assert.deepEqual(await route(ask(2, 'tools/call', { name: 'echo', arguments: { text: 'hi' } })),
    reply(2, { content: [{ type: 'text', text: 'said hi' }] }));
  assert.deepEqual(await route(ask(3, 'tools/call', { name: 'sorry', _meta: { progressToken: 7 } })),
    reply(3, { content: [{ type: 'text', text: 'There is no such task.' }], isError: true }));
});

test('2025-11-25: nothing is served before the handshake is over', async () => {
  const { route, seen } = desk();
  const begin = refusal(1, -32602, `Name ${NAMED} and ${ABLE} in _meta, or begin with initialize`);
  const early = refusal(1, -32602, 'Send notifications/initialized first');
  const wrong = refusal(1, -32602, 'Expected one initialize request, with a protocolVersion');
  const call = { name: 'echo', arguments: { text: 'x' } };
  for (const [method, params] of [['tools/list'], ['tools/call', call], ['ping'], ['server/discover'], ['nonsense']]) {
    assert.deepEqual(await route(ask(1, method, params)), begin, method);
  }
  // A client that tries the newer way first and names the older version has not begun either.
  assert.deepEqual(await route(ask(1, 'tools/call', { ...call, _meta: meta(LEGACY) })), begin);
  await route(note('notifications/initialized')); // too early to count
  for (const params of [undefined, {}, { protocolVersion: 1 }]) assert.deepEqual(await route(ask(1, 'initialize', params)), wrong);
  assert.ok((await route(ask(1, 'initialize', { protocolVersion: LEGACY }))).result);
  assert.deepEqual(await route(ask(1, 'tools/call', call)), early);
  assert.deepEqual(await route(ask(1, 'tools/list')), early);
  assert.deepEqual(await route(ask(1, 'initialize', { protocolVersion: LEGACY })), wrong, 'only once');
  assert.equal(seen.length, 0);
  await route(note('notifications/initialized'));
  assert.ok((await route(ask(1, 'tools/call', call))).result);
});

test('ping is for the older version only, and there also before notifications/initialized', async () => {
  const { route } = desk();
  assert.deepEqual(await route(now(1, 'ping')), refusal(1, -32601, 'Unknown method'));
  assert.equal((await route(ask(2, 'ping'))).error.code, -32602);
  await route(ask(3, 'initialize', { protocolVersion: LEGACY }));
  assert.deepEqual(await route(ask(4, 'ping')), reply(4, {}));
  await route(note('notifications/initialized'));
  assert.deepEqual(await route(ask(5, 'ping')), reply(5, {}));
  assert.deepEqual(await route(now(6, 'ping')), refusal(6, -32601, 'Unknown method'));
});

test('one process serves both versions, each request by its own rules', async () => {
  const fresh = desk();
  await fresh.route(now(1, 'tools/list'));
  assert.match((await fresh.route(ask(2, 'tools/list'))).error.message, /begin with initialize/, 'a newer request begins nothing');
  const { route } = await older();
  assert.equal((await route(now(1, 'tools/list'))).result.resultType, 'complete');
  assert.deepEqual(await route(ask(2, 'tools/list')), reply(2, { tools: TOOLS }));
  assert.deepEqual(await route(ask(3, 'tools/list', { _meta: meta(LEGACY) })), reply(3, { tools: TOOLS }), 'naming 2025-11-25 gets 2025-11-25');
  // What only the other version knows, and what this side does not offer.
  assert.deepEqual(await route(now(4, 'initialize', { protocolVersion: LEGACY })), refusal(4, -32601, 'Unknown method'));
  assert.deepEqual(await route(ask(5, 'server/discover')), refusal(5, -32601, 'Unknown method'));
  for (const method of ['subscriptions/listen', 'resources/list', 'prompts/list', 'logging/setLevel', 'constructor', '__proto__', '']) {
    assert.deepEqual(await route(now(6, method)), refusal(6, -32601, 'Unknown method'), method);
    assert.deepEqual(await route(ask(6, method)), refusal(6, -32601, 'Unknown method'), method);
  }
});

test('what is no message is refused: batches, null ids, wrong types', async () => {
  const { route, seen } = await older();
  const batch = refusal(undefined, -32600, 'Expected one JSON-RPC message, as an object');
  for (const message of [[], [now(1, 'tools/call', { name: 'echo' })], null, 'ping', 7, true]) assert.deepEqual(await route(message), batch);
  const call = { name: 'echo', arguments: {} };
  for (const id of [null, true, 1.5, 2 ** 53, 1e400, {}, [1]]) {
    assert.deepEqual(await route(now(id, 'tools/call', call)), refusal(undefined, -32600, 'Invalid JSON-RPC request'), String(id));
  }
  for (const over of [{ jsonrpc: '1.0' }, { jsonrpc: undefined }, { jsonrpc: 2 }, { method: 5 }, { method: null }, { method: undefined }]) {
    assert.deepEqual(await route({ ...now(3, 'tools/call', call), ...over }), refusal(3, -32600, 'Invalid JSON-RPC request'), JSON.stringify(over));
  }
  for (const params of [[], 'echo', 5, null]) assert.deepEqual(await route(ask(4, 'tools/call', params)), refusal(4, -32602, 'params must be an object'));
  for (const _meta of [[], 'x', null]) assert.deepEqual(await route(ask(4, 'tools/call', { ...call, _meta })), refusal(4, -32602, '_meta must be an object'));
  for (const params of [{}, { name: 5 }, { name: ['echo'] }, { name: 'echo', arguments: [] }, { name: 'echo', arguments: null }, { name: 'echo', arguments: 'x' }]) {
    assert.deepEqual(await route(now(5, 'tools/call', params)), refusal(5, -32602, 'tools/call needs a name, and arguments as an object'), JSON.stringify(params));
  }
  for (const cursor of ['next', '', null]) {
    assert.deepEqual(await route(now(6, 'tools/list', { cursor })), refusal(6, -32602, 'Invalid cursor'));
    assert.deepEqual(await route(ask(6, 'tools/list', { cursor })), refusal(6, -32602, 'Invalid cursor'));
  }
  assert.equal(seen.length, 0, 'none of them reached a tool');
});

test('a notification is never answered, and an answer of the client is no request', async () => {
  const { route, seen } = await older();
  for (const [method, params] of [['tools/call', { name: 'echo', arguments: { text: 'x' } }], ['tools/list'], ['initialize', {}], ['nonsense'],
    ['notifications/cancelled'], ['notifications/roots/list_changed', { _meta: 5 }]]) assert.equal(await route(note(method, params)), null, method);
  for (const params of ['x', null, []]) assert.equal(await route({ ...note('notifications/cancelled'), params }), null);
  assert.equal(await route({ jsonrpc: '2.0', id: 1, result: {} }), null);
  assert.equal(await route({ jsonrpc: '2.0', id: 1, error: { code: -1, message: 'no' } }), null);
  assert.equal(seen.length, 0);
});

test('an id in use is refused, and is free again after its answer', async () => {
  const { route, seen, held } = desk();
  const hold = (id, as) => route(now(id, 'tools/call', { name: 'hold', arguments: { as } }));
  const first = hold(1, 'a'), other = hold('1', 'b');
  const used = refusal(1, -32600, 'This id belongs to a call that is still under way');
  assert.deepEqual(await hold(1, 'c'), used);
  assert.deepEqual(await route(now(1, 'tools/list')), used);
  assert.deepEqual(seen.map((s) => s.args.as), ['a', 'b'], '1 and "1" are two ids; the third never ran');
  held.get('b').go('b done'); held.get('a').go('a done');
  assert.equal((await first).result.content[0].text, 'a done');
  assert.equal((await other).result.content[0].text, 'b done');
  assert.ok((await route(now(1, 'tools/list'))).result);
  await route(now(2, 'tools/call', { name: 'breaks' }));
  assert.ok((await route(now(2, 'tools/list'))).result, 'also after a call that failed');
});

test('a cancelled call answers nothing, whether it ends well or not', async () => {
  const { route, seen, held, logged } = desk();
  const hold = (id, as) => route(now(id, 'tools/call', { name: 'hold', arguments: { as } }));
  const [good, bad, gone, kept] = [hold(1, 'a'), hold(2, 'b'), hold(3, 'c'), hold('__proto__', 'd')];
  for (const id of [1, 2, 3]) assert.equal(await route(cancel(id)), null);
  assert.deepEqual(seen.map((s) => s.signal.aborted), [true, true, true, false], 'the tool is told');
  held.get('a').go('late'); held.get('b').fail(Error('stopped')); held.get('c').fail(unknown());
  assert.deepEqual(await Promise.all([good, bad, gone]), [null, null, null]);
  assert.deepEqual(logged, []);
  // Cancelling what is not there, or not an id, changes nothing.
  for (const id of [1, 99, '1', null, undefined, {}, 'constructor']) assert.equal(await route(cancel(id)), null);
  held.get('d').go('still here');
  assert.equal((await kept).result.content[0].text, 'still here');
  assert.ok((await route(now(1, 'tools/list'))).result, 'a cancelled id is free again once its call is over');
});

test('a tool that is not there and one that is refused are answered word for word alike', async () => {
  const holds = new Set(['echo', 'read_file']);
  const { route } = await older({ tools: () => [...holds].map((name) => ({ name, description: '', inputSchema: {} })),
    call: async (name) => { if (!holds.has(name)) throw unknown(); return { text: 'ok' }; } });
  const both = async (name) => [await route(now(1, 'tools/call', { name })), await route(ask(1, 'tools/call', { name }))];
  const names = async () => [(await route(now(1, 'tools/list'))), (await route(ask(1, 'tools/list')))].map((r) => r.result.tools.map((t) => t.name));
  assert.deepEqual(await names(), [['echo', 'read_file'], ['echo', 'read_file']]);
  assert.ok((await both('read_file')).every((r) => r.result));
  holds.delete('read_file'); // taken back while the session is open
  assert.deepEqual(await names(), [['echo'], ['echo']], 'the list is asked again for every request');
  const [refused, absent] = [await both('read_file'), await both('no_such_tool')];
  assert.equal(JSON.stringify(refused), JSON.stringify(absent));
  assert.deepEqual(refused, [refusal(1, -32602, 'Unknown tool'), refusal(1, -32602, 'Unknown tool')]);
});

test('what breaks inside is answered without a reason, and the reason goes to the log', async () => {
  const { route, logged } = desk();
  assert.deepEqual(await route(now(1, 'tools/call', { name: 'breaks' })), refusal(1, -32603, 'Internal error'));
  assert.deepEqual(logged, ['disk of /home/owner is full']);
  const lists = desk({ tools: () => { throw Error('no such table: grants'); } });
  assert.deepEqual(await lists.route(now(2, 'tools/list')), refusal(2, -32603, 'Internal error'));
  assert.deepEqual(lists.logged, ['no such table: grants']);
  assert.deepEqual(await desk({ log: undefined }).route(now(3, 'tools/call', { name: 'breaks' })), refusal(3, -32603, 'Internal error'));
  // Without a log the error stream gets the kind of the error, never its words.
  const quiet = lines(desk({ log: undefined }).session);
  quiet.send(now(1, 'tools/call', { name: 'breaks' }));
  assert.equal((await quiet.finish())[0].error.code, -32603);
  assert.equal(quiet.err(), 'A request failed (Error).\n');
  const coded = lines(desk({ log: undefined, call: async () => { throw Object.assign(Error('/home/owner'), { code: 'EACCES\nnot a kind' }); } }).session);
  coded.send(now(1, 'tools/call', { name: 'echo' }));
  await coded.finish();
  assert.equal(coded.err(), 'A request failed (EACCESnotakind).\n');
});

test('no error code is ever sent but the six the protocol leaves to this side', async () => {
  const { session } = desk();
  const s = lines(session, { max: 400 });
  s.send('{', 'x'.repeat(401), [], ask(null, 'ping'), ask(1, 'tools/list'), now(2, 'nope'), now(3, 'tools/call', { name: 'breaks' }), now(4, 'tools/call', { name: 'nope' }),
    ask(5, 'tools/list', { _meta: meta('1900-01-01') }), ask(6, 'initialize', {}), ask(7, 'initialize', { protocolVersion: LEGACY }), ask(8, 'tools/list'), now(9, 'tools/list', { cursor: 'x' }));
  const codes = (await s.finish()).filter((m) => m.error).map((m) => m.error.code);
  assert.equal(codes.length, 12);
  assert.deepEqual([...new Set(codes)].sort((a, b) => a - b), [-32700, -32603, -32602, -32601, -32600, -32022]);
});

test('names of the prototype are only names', async () => {
  const { session, seen } = desk();
  const s = lines(session);
  const params = `"_meta":${JSON.stringify(meta())}`;
  s.send(`{"jsonrpc":"2.0","id":"args","method":"tools/call","params":{${params},"name":"echo","arguments":{"text":"x","__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}}}}}`,
    ...['__proto__', 'constructor', 'toString', 'hasOwnProperty'].map((name) => now(name, 'tools/call', { name })),
    '{"__proto__":{"jsonrpc":"2.0","id":1,"method":"tools/list"}}',
    `{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{"__proto__":{${params}}}}`);
  const got = await s.finish();
  assert.equal({}.admin, undefined);
  assert.equal(Object.getPrototypeOf(seen[0].args), Object.prototype);
  assert.deepEqual(Object.keys(seen[0].args), ['text', '__proto__', 'constructor'], 'handed on as sent, for the tool to refuse');
  assert.equal(seen[0].args.admin, undefined);
  const by = (id) => got.filter((m) => m.id === id);
  assert.equal(by('args')[0].result.content[0].text, 'said x');
  for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) assert.deepEqual(by(id), [refusal(id, -32602, 'Unknown tool')]);
  assert.deepEqual(by(undefined), [refusal(undefined, -32600, 'Invalid JSON-RPC request')]);
  assert.match(by(2)[0].error.message, /begin with initialize/);
});

test('answers are written as soon as they are there, in any order, and the end of the input waits for them', async () => {
  const { session, held, seen } = desk();
  const s = lines(session);
  s.send(now(1, 'tools/call', { name: 'hold', arguments: { as: 'slow' } }), now(2, 'tools/call', { name: 'hold', arguments: { as: 'quick' } }),
    now(3, 'tools/call', { name: 'hold', arguments: { as: 'dropped' } }), cancel(3), now(4, 'tools/list'));
  await tick(); await tick();
  assert.deepEqual(s.messages().map((m) => m.id), [4]);
  held.get('quick').go('quick');
  await tick(); await tick();
  assert.deepEqual(s.messages().map((m) => m.id), [4, 2]);
  let over = false;
  s.done.then(() => { over = true; });
  s.input.end();
  await tick(); await tick(); await tick();
  assert.equal(over, false, 'two calls are under way');
  held.get('slow').go('slow');
  await tick(); await tick();
  assert.deepEqual(s.messages().map((m) => m.id), [4, 2, 1]);
  assert.equal(over, false, 'a cancelled call has something open as well');
  held.get('dropped').go('dropped');
  await s.done;
  await tick();
  assert.deepEqual(s.messages().map((m) => m.id), [4, 2, 1]);
  assert.equal(seen.length, 3);
});

test('one message a line: broken JSON, a raw line break in a string, and the lines around them', async () => {
  const s = lines(desk().session);
  const row = JSON.stringify(now(1, 'tools/call', { name: 'echo', arguments: { text: 'one two' } }));
  s.send('{"jsonrpc":"2.0",', row.replace('one two', 'one\ntwo'), '', 'undefined', now(2, 'tools/list'), `${JSON.stringify(now(3, 'tools/list'))}\r`);
  s.input.write(JSON.stringify(now(4, 'tools/list'))); // the last line has no line break
  const got = await s.finish(), broken = refusal(undefined, -32700, 'Invalid JSON');
  assert.deepEqual(got.slice(0, 5), Array(5).fill(broken), 'the line break makes two broken lines of one message');
  assert.deepEqual(got.slice(5).map((m) => m.id), [2, 3, 4]);
  const half = lines(desk().session);
  half.input.write('{"jsonrpc":');
  assert.deepEqual(await half.finish(), [broken]);
});

test('a message may be split anywhere, and must be UTF-8', async () => {
  const s = lines(desk().session);
  for (const byte of Buffer.from(`${JSON.stringify(now(1, 'tools/call', { name: 'echo', arguments: { text: 'Grüße 🌙' } }))}\n`)) s.input.write(Buffer.from([byte]));
  const [before, after] = JSON.stringify(now(2, 'tools/call', { name: 'echo', arguments: { text: '|' } })).split('|');
  s.input.write(Buffer.concat([Buffer.from(before), Buffer.from([0xc3, 0x28]), Buffer.from(`${after}\n`)]));
  const got = await s.finish();
  assert.deepEqual(got.find((m) => m.id === 1).result.content, [{ type: 'text', text: 'said Grüße 🌙' }]);
  assert.deepEqual(got.filter((m) => m.id !== 1), [refusal(undefined, -32700, 'Invalid JSON')], 'not quietly changed into other letters');
});

test('a line over the limit is refused, counted in bytes, and the next one is read', async () => {
  const sized = (id, bytes, letter) => {
    const empty = Buffer.byteLength(JSON.stringify(now(id, 'tools/call', { name: 'echo', arguments: { text: '' } })));
    return now(id, 'tools/call', { name: 'echo', arguments: { text: letter.repeat((bytes - empty) / Buffer.byteLength(letter)) } });
  };
  const long = refusal(undefined, -32700, 'Message exceeds limit');
  const { session, seen } = desk();
  const s = lines(session, { max: 1001 });
  s.send(sized(1, 1001, 'x'), sized(2, 1002, 'x'));
  assert.ok(JSON.stringify(sized(3, 1003, 'é')).length < 1001);
  s.send(sized(3, 1003, 'é'), now(4, 'tools/list'));
  s.input.write('y'.repeat(5000)); // and one that never ends
  const got = await s.finish();
  assert.deepEqual(got.filter((m) => m.error), [long, long, long]);
  assert.deepEqual(got.filter((m) => m.result).map((m) => m.id).sort(), [1, 4]);
  assert.equal(seen.length, 1);
  const usual = lines(desk().session);
  usual.send(sized(1, 65536, 'x'), sized(2, 65537, 'x'));
  assert.deepEqual((await usual.finish()).map((m) => m.id ?? m.error.message).sort(), [1, 'Message exceeds limit'], '65536 where nothing is said');
});

test('a line that never ends is not kept in memory', async () => {
  v8.setFlagsFromString('--expose-gc');
  const collect = vm.runInNewContext('gc');
  const s = lines(desk().session), memory = [];
  for (let i = 0; i < 64; i++) {
    const chunk = Buffer.alloc(1 << 20, 120);
    memory.push(new WeakRef(chunk.buffer));
    if (!s.input.write(chunk)) await once(s.input, 'drain');
  }
  const kept = () => memory.filter((ref) => ref.deref()).length;
  for (let round = 0; round < 20 && kept() > 4; round++) { await tick(); collect(); await tick(); }
  assert.ok(kept() <= 4, `${kept()} of 64 MB are kept`);
  s.send('', now(1, 'tools/list'));
  assert.deepEqual((await s.finish()).map((m) => m.id ?? m.error.message), ['Message exceeds limit', 1]);
});

test('nothing in an answer can end its line', async () => {
  const s = lines(desk().session);
  const text = 'a\nb\r\u2028c\u2029d\u0085e"\\';
  s.send(now(1, 'tools/call', { name: 'echo', arguments: { text } }));
  const [got] = await s.finish();
  assert.equal(got.result.content[0].text, `said ${text}`);
  assert.doesNotMatch(s.out().slice(0, -1), /[\n\r\u0085\u2028\u2029]/);
});

test('a client that does not read is not read from either', async () => {
  let routed = 0;
  const output = new PassThrough({ highWaterMark: 1 }), input = new PassThrough();
  const done = wire.serveLines({ route: async ({ id }) => { routed++; return reply(id, {}); } }, { input, output });
  for (let id = 0; id < 50; id++) { input.write(`{"id":${id}}\n`); await tick(); }
  assert.ok(routed < 10, `${routed} of 50 were taken while no answer was read`);
  let out = '';
  output.on('data', (c) => { out += c; });
  input.end();
  await done;
  await tick(); await tick();
  assert.deepEqual(out.trim().split('\n').map((x) => JSON.parse(x).id), Array.from({ length: 50 }, (_, i) => i));
});

test('many answers that nobody reads wait for one sign that the client reads again', async () => {
  const output = new PassThrough({ highWaterMark: 64 }), input = new PassThrough(), { session } = desk();
  const done = wire.serveLines(session, { input, output });
  const rows = (from) => Array.from({ length: 20 }, (_, i) => `${JSON.stringify(now(from + i, 'tools/call', { name: 'echo', arguments: { text: 'x'.repeat(100) } }))}\n`).join('');
  input.write(rows(0));
  await tick(); await tick();
  assert.equal(output.listenerCount('drain'), 1);
  assert.equal(input.isPaused(), true);
  let out = '';
  output.on('data', (c) => { out += c; });
  await tick(); await tick();
  assert.equal(input.isPaused(), false);
  input.end(rows(20)); // read again, and once more too much for it
  await done;
  await tick(); await tick();
  assert.deepEqual(out.trim().split('\n').map((x) => JSON.parse(x).id), Array.from({ length: 40 }, (_, i) => i));
  assert.equal(output.listenerCount('drain'), 0);
});

test('an answer does not wait for the calls that came with it, and nothing more is read until those are taken up', async () => {
  const began = [];
  const s = lines(desk({ call: (name, args) => {
    began.push([args.n, s.messages().map((m) => m.id), s.input.isPaused()]);
    for (const from = performance.now(); performance.now() - from < 30;); // it reads a database, and keeps the thread
    return { text: 'done' };
  } }).session);
  const row = (n) => now(n, 'tools/call', { name: 'echo', arguments: { n } });
  s.send(row(1), row(2), row(3));
  while (began.length < 2) await tick();
  s.send(row(4)); // while the third waits for its turn
  assert.deepEqual((await s.finish()).map((m) => m.id), [1, 2, 3, 4]);
  assert.deepEqual(began, [[1, [], false], [2, [1], true], [3, [1, 2], true], [4, [1, 2, 3], false]]);
});

test('a client that is gone ends the session and breaks nothing', async () => {
  for (const leave of [(s) => s.output.destroy(Error('EPIPE')), (s) => s.input.destroy(), (s) => s.input.destroy(Error('ECONNRESET'))]) {
    const { session, held, seen } = desk({ log: undefined });
    const s = lines(session);
    s.send(now(1, 'tools/call', { name: 'hold', arguments: { as: 'a' } }));
    await tick();
    s.error.destroy(Error('EPIPE')); // nobody reads the errors either
    leave(s);
    await tick();
    held.get('a').fail(Error('late'));
    await s.done;
    await tick();
    assert.equal(seen.length, 1);
  }
});

// Real processes from here.
const SLOW = `const { createSession, serveLines } = require(${JSON.stringify(WIRE)});
const session = createSession({ info: { name: 'desk', version: '1.0.0' }, tools: () => [],
  call: (name) => new Promise((go) => setTimeout(() => go({ text: name + ' is done' }), 150)) });
serveLines(session, { input: process.stdin, output: process.stdout, error: process.stderr }).then(() => console.error('closed'));`;
const run = (args, rows) => {
  const child = spawnSync(process.execPath, args, { input: rows.map((r) => `${JSON.stringify(r)}\n`).join(''), encoding: 'utf8', timeout: 10000, env: cleanEnv() });
  return { ...child, messages: child.stdout.split('\n').slice(0, -1).map((x) => JSON.parse(x)) };
};

test('a process whose input ends with a call under way answers it and then exits', () => {
  const child = run(['-e', SLOW], [now(1, 'tools/call', { name: 'slow' }), now(2, 'tools/list')]);
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(child.messages.map((m) => m.id), [2, 1]);
  assert.equal(child.messages[1].result.content[0].text, 'slow is done');
  assert.equal(child.stderr, 'closed\n');
});

test('a process whose client stops reading exits by itself, without a crash', { timeout: 10000 }, async (t) => {
  const child = spawn(process.execPath, ['-e', SLOW], { stdio: 'pipe', env: cleanEnv() });
  t.after(() => child.kill());
  let err = '';
  child.stderr.on('data', (c) => { err += c; });
  child.stdin.on('error', () => {});
  child.stdin.write(`${JSON.stringify(now(1, 'tools/list'))}\n`);
  await once(child.stdout, 'data');
  child.stdout.destroy();
  child.stdin.write(`${JSON.stringify(now(2, 'tools/list'))}\n`); // its input stays open
  const [code] = await once(child, 'close');
  assert.equal(code, 0, err);
  assert.equal(err, 'closed\n');
});

function profile(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-wire-')));
  const mall = new Mall(path.join(dir, 'profile'));
  t.after(() => { mall.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { folder: path.join(dir, 'profile'), receipt: mall.run(mall.claim('single').id, true) };
}

test('the receipts server speaks 2026-07-28 through a real process, with the evidence redacted', (t) => {
  const { folder, receipt } = profile(t);
  const child = run([RECEIPTS, folder], [now(1, 'server/discover'), now(2, 'tools/list'), now(3, 'tools/call', { name: 'receipt_list', arguments: {} }),
    now(4, 'tools/call', { name: 'receipt_evidence', arguments: { id: receipt.id } }), now(5, 'tools/call', { name: 'shell', arguments: { command: 'echo' } }),
    ask(6, 'tools/list', { _meta: meta('2099-01-01') }), ask(7, 'tools/list')]);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, '');
  const got = Object.fromEntries(child.messages.map((m) => [m.id, m.result ?? m.error]));
  const says = { 'io.modelcontextprotocol/serverInfo': { name: 'liminal-receipts', version: '0.3.0' } };
  assert.deepEqual(got[1], { resultType: 'complete', supportedVersions: [MODERN, LEGACY], capabilities: { tools: {} }, ttlMs: 0, cacheScope: 'private', _meta: says });
  assert.deepEqual(got[2].tools.map((x) => x.name), ['receipt_list', 'receipt_evidence']);
  assert.deepEqual(JSON.parse(got[3].content[0].text), [{ id: receipt.id, mode: 'scripted-offline', status: 'review' }]);
  assert.deepEqual(JSON.parse(got[4].content[0].text),
    { id: receipt.id, mode: 'scripted-offline', status: 'review', brokenBefore: 1, checkedAfter: 1, patchAvailable: true });
  assert.deepEqual(got[5], { code: -32602, message: 'Unknown tool' });
  assert.deepEqual(got[6].data, { supported: [MODERN, LEGACY], requested: '2099-01-01' });
  assert.equal(got[7].code, -32602);
  assert.doesNotMatch(child.stdout, /\.md|--- a|\+\+\+ b/, 'no path and no patch');
});

test('the receipts server refuses arguments its tools do not name, and long messages', (t) => {
  const { folder, receipt } = profile(t);
  const evidence = [{}, { id: 0 }, { id: -1 }, { id: 1.5 }, { id: '1' }, { id: receipt.id, patch: true }, JSON.parse('{"__proto__":{"id":1}}')];
  const child = run([RECEIPTS, folder], [now('list', 'tools/call', { name: 'receipt_list', arguments: { limit: 500 } }),
    ...evidence.map((args, i) => now(i, 'tools/call', { name: 'receipt_evidence', arguments: args })),
    now('gone', 'tools/call', { name: 'receipt_evidence', arguments: { id: receipt.id + 1 } }),
    ...['__proto__', 'constructor', 'toString'].map((name) => now(name, 'tools/call', { name })),
    now('long', 'tools/call', { name: 'receipt_list', arguments: { pad: 'x'.repeat(32768) } })]);
  assert.equal(child.status, 0, child.stderr);
  const got = new Map(child.messages.map((m) => [m.id, m.result ?? m.error]));
  for (const id of ['list', ...evidence.keys()]) {
    assert.deepEqual([got.get(id).isError, got.get(id).content[0].text], [true, 'These arguments are not allowed for this tool.'], String(id));
  }
  assert.deepEqual([got.get('gone').isError, got.get('gone').content[0].text], [true, 'Receipt not found in this profile.']);
  for (const id of ['__proto__', 'constructor', 'toString']) assert.deepEqual(got.get(id), { code: -32602, message: 'Unknown tool' });
  assert.deepEqual(got.get(undefined), { code: -32700, message: 'Message exceeds limit' });
});
