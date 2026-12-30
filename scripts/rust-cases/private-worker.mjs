// The check of guide links that a second party does on request, and the one address it listens at.
import net from 'node:net';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PrivateWorker, makeCheckEnvelope, runPrivateCheck, listenPrivateWorker, loopbackPrivateTransport } = require('../../src/core/private-worker.js');
const W = '0123abcd-4567-49ab-8def-0123456789ab', P = 'fedcba98-7654-4210-bedc-ba9876543210', R = 'aaaaaaaa-0000-4000-8000-00000000000', sample = { readme: '# Readme\n[Existing](docs/setup.md) ![no](docs/x.md)\n[Missing](docs/missing.md) [M](docs/also.md)\n', files: ['docs/setup.md'] };
class Bench {
  constructor(now) { this.may = true; this.wires = []; this.w = new PrivateWorker({ now, authorize: (s) => this.may && ['default', W].includes(s.worldId) && s.projectId === P }); }
  close() { return this.at?.close(); }
}
const twist = (text, a) => a.reduce((t, [from, to]) => t.replace(from, to), text);
async function call(b, op, a) {
  switch (op) {
    case 'pair': { const { secret, ...shown } = b.g = b.w.pair({ worldId: a[0], projectId: a[1], approved: a[2], ...(a[3] == null ? {} : { ttlMs: a[3] }) }); return shown; }
    case 'may': b.may = a[0]; return null;
    case 'revoke': return b.w.revoke(a[0] ?? b.g.grantId);
    case 'revokeAll': b.w.revokeAll(); return null;
    case 'envelope': return b.wires[b.wires.push(makeCheckEnvelope({ grant: b.g, sequence: a[0], sample: a[1] ?? sample, requestId: a[2] })) - 1];
    // The request that was made, with some of its words changed.
    case 'receive': return b.w.receive(twist(b.wires.at(-1 - (a[1] ?? 0)), a[0] ?? []));
    case 'raw': return b.w.receive(a[0].repeat(a[1] ?? 1));
    // One check through a transport that changes the answer, says nothing, or fails.
    case 'check': return runPrivateCheck({ grant: b.g, sequence: a[0], sample: a[1] ?? sample, timeoutMs: a[3] ?? 1500, transport: (w) => (a[2] === 'silent' ? new Promise(() => {}) : a[2] === 'fails' ? Promise.reject(Error('gone')) : twist(b.w.receive(w), a[2] ?? [])) });
    case 'listen': b.at = await listenPrivateWorker(b.w, { approved: a[0] }); return null;
    case 'over': return runPrivateCheck({ grant: b.g, sequence: a[0], sample, timeoutMs: 5000, transport: loopbackPrivateTransport(b.at.port) });
    case 'shut': { const port = b.at.port; await b.at.close(); b.at = null; return (await runPrivateCheck({ grant: b.g, sequence: 90, sample, transport: loopbackPrivateTransport(port) })).status; }
    // A request as it goes over the wire; the status it is answered with.
    case 'send': return new Promise((done) => { const text = a[0].replaceAll('@here', '127.0.0.1:' + b.at.port), body = a[1] === true ? b.wires.at(-1) : a[1] ?? ''; let got = ''; const s = net.connect(b.at.port, '127.0.0.1', () => s.write(text.replace('@n', Buffer.byteLength(body)) + body)); s.on('data', (d) => { got += d; }); s.on('error', () => {}); s.on('close', () => done(got.slice(9, 12) || null)); });
  }
}
const head = (more = '', first = 'POST /v1/check HTTP/1.1', host = '@here', kind = 'application/json') => `${first}\r\nHost: ${host}\r\nContent-Type: ${kind}\r\n${more}Content-Length: @n\r\n\r\n`;
const pair = ['pair', [W, P, true]];
export default { open: (dir, now) => new Bench(now), call, cases: [
  { name: 'what is approved', steps: [['pair', [W, P, false]], ['pair', [W, R + '1', true]], ['pair', ['other', P, true]], ['pair', [W, 'x', true]], ['pair', [W, P, true, 0]], ['pair', [W, P, true, 15 * 60000 + 1]], ['pair', [W, P, true, 15 * 60000]], ['pair', ['default', P, true]], ...Array(14).fill(pair), pair, ['@clock', [1_767_000_000_000 + 5 * 60000]], pair, ['revoke'], ['revoke'], ['revoke', ['x']], ['may', [false]], pair] },
  { name: 'what is refused', steps: [pair, ['envelope', [0]], ['envelope', [1, null, 'x']], ...[{ readme: '', files: ['../secret.md'] }, { readme: '', files: [], path: '/etc/shadow' }, { readme: 'a\r', files: [] }, { readme: 'x'.repeat(16385), files: [] }, { readme: '', files: ['docs/a.md', 'docs/a.md'] }, { readme: '', files: Array.from({ length: 25 }, (_, i) => `docs/a${i}.md`) }, { readme: '\u0001'.repeat(16000), files: [] }].map((s) => ['envelope', [1, s, R + '1']]), ['envelope', [1, { readme: '', files: ['docs/b.md', 'docs/a.md'] }, R + '1']], ['receive', [[['docs/a.md","docs/b.md', 'docs/b.md","docs/a.md']]]],
    ['envelope', [5, null, R + '1']], ...[[['markdown-links', 'shell']], [['docs/missing.md', 'docs/replaced.md']], [[W, 'default']], [['"sequence":5', '"sequence":6']], [['"sequence":5', '"sequence":"5"']], [['"mac":"', '"mac":"0']], [['"mac"', '"mark"']], [['{', '{"more":1,']], [['{', '']]].map((t) => ['receive', [t]]), ['raw', [' ', 25 * 1024]], ['raw', ['null']], ['may', [false]], ['receive', []], ['may', [true]], ['receive', []], ['receive', []], ['envelope', [5, null, R + '2']], ['receive', []], ['envelope', [6, null, R + '1']], ['receive', []], ['envelope', [7, null, R + '3']], ['revoke'], ['receive', []]] },
  { name: 'a grant runs out, and has 32 checks', steps: [['pair', [W, P, true, 100]], ['envelope', [1, null, R + '1']], ['@clock', [1_767_000_000_100]], ['receive', []], pair, ...Array.from({ length: 33 }, (_, i) => ['check', [i + 1, { readme: '[a](docs/a.md)', files: [] }]])] },
  { name: 'what came back', steps: [pair, ['check', [1]], ['check', [2, null, [['missing.md', 'forged.md']]]], ['check', [3, null, [[P, W]]]], ['check', [4, null, [['"count":3', '"count":1']]]], ['check', [5, null, [['{', '']]]], ['check', [6, null, 'silent', 50]], ['check', [7, null, 'fails']], ['check', [8, null, null, 0]], ['check', [8, null, null, 30001]], ['check', [7]], ['check', [7]], ['revokeAll'], ['check', [9]]] },
  { name: 'the address it listens at', steps: [pair, ['listen', [false]], ['listen', [true]], ['over', [1]], ['envelope', [2, null, R + '2']], ...[head('Origin: https://example.org\r\n'), head('Content-Encoding: gzip\r\n'), head('', 'GET /v1/check HTTP/1.1'), head('', 'POST /v1/check?x HTTP/1.1'), head('', 'POST /v1/other HTTP/1.1'), head('', undefined, 'localhost'), head('', undefined, 'evil.test'), head('', undefined, undefined, 'text/plain'), head('Expect: 100-continue\r\n')].map((h) => ['send', [h, true]]),
    ['send', [head().replace('Content-Length: @n\r\n', 'Transfer-Encoding: chunked\r\n') + '0\r\n\r\n']], ['send', [head().replace('Content-Length: @n\r\n', '')]], ['send', [head().replace('@n', '0')]], ['send', [head().replace('@n', '24577')]], ['send', [head().replace('@n', '100000')]], ['send', [head(), '{}']], ['send', ['nonsense\r\n\r\n']], ['send', [head(`X: ${'x'.repeat(5000)}\r\n`), '{}']], ['send', [head(), true]], ['send', [head(), true]], ['over', [3]], ['revokeAll'], ['over', [4]], pair, ['over', [1]], ['shut']] },
] };
