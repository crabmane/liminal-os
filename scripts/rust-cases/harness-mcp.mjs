// The Model Context Protocol: the wire alone, one access over it, and one lookup of a receipt's evidence.
import path from 'node:path';
import fs from 'node:fs';
import { PassThrough } from 'node:stream';
import { setTimeout as rest } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { $, T, DAY, say, scripted, agent, project, mark, end } from './lib/harness-world.mjs';
import { tower, open, G, own, ALL } from './lib/tower.mjs';
const require = createRequire(import.meta.url);
const wire = require('../../src/harness/mcp-wire.js'), server = require('../../src/harness/mcp-server.js'), { mcpEvidence } = require('../../src/core/mcp-client.js');
const [MODERN, LEGACY] = wire.VERSIONS, V = 'io.modelcontextprotocol/protocolVersion', C = 'io.modelcontextprotocol/clientCapabilities';
// Each piece is sent once the answers to the one before it are there, as a client that waits does.
async function talk(run, pieces, ends) {
  const input = new PassThrough(), output = new PassThrough(), error = new PassThrough();
  const done = run({ input, output, error });
  for (const p of pieces) { if (p === '@end') { ends(); continue; } input.write(Buffer.from(p.replaceAll('@long', 'x'.repeat(300)), p.startsWith('\xff') ? 'latin1' : 'utf8')); await rest(1); }
  input.end(); await done;
  const said = (output.read() ?? '').toString(), err = (error.read() ?? '').toString();
  return { said: said.split('\n').slice(0, -1).map((l) => { const m = JSON.parse(l); if (m.result?.serverInfo) m.result.serverInfo.version = 'v'; const i = m.result?._meta?.['io.modelcontextprotocol/serverInfo']; if (i) i.version = 'v'; return m; }), ends: said === '' || said.endsWith('\n'), odd: /[\u0085\u2028\u2029]/.test(said), err };
}
const desk = () => wire.createSession({ info: { name: 'desk', version: 'v' }, instructions: 'Ask first.', tools: () => [{ name: 'echo' }], call: async (name, args) => {
  if (name === 'breaks') throw Error('disk of /home/owner is full');
  if (name === 'sorry') return { text: 'There is no such task.', isError: true };
  if (name !== 'echo') throw Object.assign(Error('no'), { code: 'unknown' });
  return { text: `said ${args.text}` };
} });
const base = (cases) => { const s = tower(cases), was = s.call; return { ...s, async call(w, op, a) {
  if (op === 'wire') return talk((io) => wire.serveLines(desk(), { ...io, max: a[1] ?? 65536 }), a[0]);
  if (op === 'talk') { try { return await talk((io) => server.serve(w.h, a[0], io), a[1], () => w.h.comms.revoke(a[0])); } catch (e) { return { refused: e.code }; } }
  if (op === 'receipts') { fs.mkdirSync(path.join(w.dir, a[0])); const db = new DatabaseSync(path.join(w.dir, a[0], 'mall.db')); db.exec('CREATE TABLE receipts(id INTEGER PRIMARY KEY, payload TEXT)'); for (const p of a[1]) db.prepare('INSERT INTO receipts(payload) VALUES(?)').run(typeof p === 'string' ? p : JSON.stringify(p)); db.close(); return null; }
  if (op === 'evidence') return mcpEvidence({ profile: a[0] === null ? 'here' : path.join(w.dir, a[0]), receipt: a[1], approved: a[2] });
  return was(w, op, a);
} }; };
const L = (...l) => l.map((m) => (typeof m === 'string' ? m : JSON.stringify(m)) + '\n');
const ask = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }), meta = { [V]: MODERN, [C]: {} }, now = (id, method, params = {}) => ask(id, method, { ...params, _meta: meta });
const note = (method, params) => ({ jsonrpc: '2.0', method, ...(params ? { params } : {}) }), hello = [ask('begin', 'initialize', { protocolVersion: LEGACY }), note('notifications/initialized')];
const call = (id, name, args) => now(id, 'tools/call', { name, arguments: args });
export default base([
  { name: 'the wire', steps: [
    ['wire', [L(now(1, 'server/discover'), now(2, 'tools/list'), call('a', 'echo', { text: 'hi' }), now(3, 'ping'), now(4, 'initialize'), now(5, 'tools/list', { cursor: 'x' }), now(6, 'nothing'), call(7, 'sorry', {}), call(8, 'gone', {}), call(9, 'breaks', {}), now(10, 'tools/call', { name: 'echo' }), now(11, 'tools/call', { name: 5 }), now(12, 'tools/call', { name: 'echo', arguments: [] }), now(13, 'tools/call', { name: 'echo', arguments: null }))]],
    ['wire', [L(ask(1, 'tools/list'), ask(2, 'ping'), ask(3, 'initialize', {}), ask(4, 'initialize', { protocolVersion: 5 }), note('notifications/initialized'), ask(5, 'initialize', { protocolVersion: '1999-01-01' }), ask(6, 'ping'), ask(7, 'tools/list'), ask(8, 'initialize', { protocolVersion: LEGACY }), note('notifications/initialized'), ask(9, 'tools/list'), ask(10, 'server/discover'), ask(11, 'tools/call', { name: 'echo', arguments: { text: 'x' } }), now(12, 'tools/list'), ask(13, 'ping', { _meta: { [V]: LEGACY, [C]: {} } }), ask(14, 'resources/list'))]],
    ['wire', [L(ask(1, 'tools/list', { _meta: { [V]: MODERN } }), ask(2, 'tools/list', { _meta: { [C]: {} } }), ask(3, 'tools/list', { _meta: { [V]: 5, [C]: {} } }), ask(4, 'tools/list', { _meta: { [V]: MODERN, [C]: [] } }), ask(5, 'tools/list', { _meta: { [V]: '2024-11-05', [C]: {} } }), ask(6, 'tools/list', { _meta: { [V]: LEGACY, [C]: {} } }), ask(7, 'tools/list', { _meta: 'x' }), ask(8, 'tools/list', { _meta: null }), ask(9, 'tools/list', []), ask(10, 'tools/list', null))]],
    ['wire', [L([], [ask(1, 'ping')], 'null', '5', '"x"', {}, { id: 1 }, { jsonrpc: '1.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', id: null, method: 'ping' }, { jsonrpc: '2.0', id: 1.5, method: 'ping' }, { jsonrpc: '2.0', id: {}, method: 'ping' }, { jsonrpc: '2.0', id: 1, method: 5 }, { jsonrpc: '2.0', id: 9007199254740992, method: 'ping' }, { jsonrpc: '2.0', id: 1, result: {} }, { jsonrpc: '2.0', id: 1, error: null }, note('anything'), note('notifications/cancelled', { requestId: 5 }), note('notifications/cancelled', 5), { jsonrpc: '2.0', id: '', method: 'x' }, { jsonrpc: '2.0', id: -0, method: 'constructor', params: { _meta: meta } })]],
    ['wire', [['{"a":\n', '\n', '  \r\n', JSON.stringify(call(1, 'echo', { text: 'a\u2028b\u0085c\u2029 é🌃' })) + '\r\n', '{"jsonrpc":"2.0","id":2,', '"method":"ping"}', '\n' + JSON.stringify(now(3, 'tools/list')) + '\n' + JSON.stringify(now(4, 'tools/list')).slice(0, 20), JSON.stringify(now(4, 'tools/list')).slice(20)]]], ['wire', [['\xff\xfe\n', ...L(now(1, 'tools/list'))]]],
    ['wire', [L({ x: '@long' }, now(1, 'tools/list'), 'é'.repeat(100), call(2, 'echo', { text: '@long' })), 200]], ['wire', [['@long', '@long', '\n', ...L(now(1, 'tools/list')), '@long'], 200]], ['wire', [[]]] ] },
  { name: 'one access over the wire', steps: [project, agent('a', 'Ada', scripted(say('ok'))), open('r', ['org.read'], own('p')), open('z', ALL, own('p')), ['talk', ['x', []]], ['talk', [G('r'), L(...hello, ask(1, 'tools/list'), ask(2, 'tools/call', { name: 'organization_overview' }), ask(3, 'tools/call', { name: 'list_tasks' }), ask(4, 'tools/call', { name: 'organization_overview', arguments: { x: 1 } }))]],
    ['talk', [G('z'), L(now(1, 'server/discover'), call(2, 'propose_task', { title: 'T', goal: 'G' }), call(3, 'propose_memory', { title: 'T', text: 'a🌃b' }), '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"_meta":' + JSON.stringify(meta) + ',"name":"propose_memory","arguments":{"title":"T","text":"a\\\\ud83c \\ud83c\\udf03 \\ud83c b"}}}', '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"_meta":' + JSON.stringify(meta) + ',"name":"propose_memory","arguments":{"title":"T\\udf03","text":"b"}}}', '{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"_meta":' + JSON.stringify(meta) + ',"name":"propose_memory","arguments":{"title":"T","text":"a\\\\ud83c \\ud83c\\udf03"}}}')]],
    ['comms.requests'], mark('PRAGMA user_version=99'), ['talk', [G('r'), L(now(1, 'tools/list'), call(2, 'organization_overview', {}), call(3, 'organization_overview', {}))]], mark('PRAGMA user_version=26'), ['talk', [G('r'), [...L(now(1, 'tools/list'), call(2, 'organization_overview', {})), '@end', ...L(now(3, 'tools/list'), call(4, 'organization_overview', {}), call(5, 'organization_overview', {}))]]], ['talk', [G('r'), []]], mark('DROP TABLE mcp_calls'), ['talk', [G('z'), L(call(1, 'organization_overview', {}), now(2, 'tools/list', { cursor: 1 }))]]] },
  { name: 'one lookup of a receipt’s evidence', steps: [['receipts', ['shop', [{ status: 'review', mode: 'local-ollama', before: [{ exists: false }, { exists: true }, {}], after: [{ exists: true }, { exists: true }], patch: 'x' }, { status: 'other', mode: 5 }, 'not json', 'null']]], ...[[null, 1, true], ['shop', 1, false], ['shop', 1, 'yes'], ['shop', 0, true], ['shop', 1.5, true], ['shop', '1', true], ['shop', 1, true], ['shop', 2, true], ['shop', 3, true], ['shop', 4, true], ['shop', 9, true], ['none', 1, true]].map((a) => ['evidence', a])] },
]);
