import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const net = createRequire(import.meta.url)('../../src/core/net-log.js');
const T = 1_767_000_000_000, DAY = 86400000, F = net.FILE, O = net.OLDER, url = 'https://api.example.com/v1/x?key=1';
const sent = (more) => ['record', [{ to: url, why: 'model', by: 'crew', result: 'ok', ms: 5, ...more }]], line = (more) => JSON.stringify({ at: T, to: 'a.example:443', why: 'model', by: 'crew', result: 'ok', code: null, ms: 1, bytesIn: null, bytesOut: null, local: false, ...more });
export default {
  open: (dir, now) => ({ dir, now, log: net.createNetLog({ dir: path.join(dir, 'logs'), now }) }),
  async call({ dir, log }, op, a) {
    if (op === 'target') return net.target(a[0]);
    if (op === 'words') return [net.WHY, net.BY];
    if (op === 'outcome') { let e; net.to((x) => { e = x; }); await net.sent({}, async () => (a[0] === null ? {} : { status: a[0] })); net.to(null); return [e.result, e.code]; }
    if (op === 'many') { for (let i = 0; i < a[0]; i++) log.record({ ...a[1], ms: i }); return log.status(); }
    if (op === 'fill') return fs.writeFileSync(path.join(dir, 'logs', a[0]), (a[1] + '\n').repeat(a[2]));
    if (op === 'sizes') return fs.readdirSync(path.join(dir, 'logs')).sort().map((n) => [n, fs.statSync(path.join(dir, 'logs', n)).size]);
    if (op === 'ends') { const all = log.all(); return [all.length, all[0], all.at(-1)]; }
    if (op === 'problemsCount') { const all = log.problems(); return [all.length, all[0], all.at(-1)]; }
    if (['record', 'recent', 'problems', 'totals', 'clear', 'setFile', 'status'].includes(op)) return log[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'where an address leads', steps: [['words'], ...[url, 'http://user:pass@Host.Example:8080/p#x', 'http://user@x@host/', 'https://host:443/', 'http://host:443/', 'https://host:80', 'http://host:80', 'ws://h/', 'wss://h/', 'wss://h:8443', 'ftp://h', 'foo://Host/x', 'foo://h:9', 'foo:x', 'mailto:a@b.example', 'http:/one/x', 'http:one', 'http:\\\\back\\slash', '  http://trim.example  ', 'ht\ntp://line.example', 'http://127.0.0.1:11434/api', 'http://127.1/', 'http://2130706433', 'http://0x7f.0.0.1', 'http://010.0.0.1', 'http://1.2.3.4.5', 'http://256.1.1.1', 'http://1.2.3.4.', 'http://a.1b', 'http://a.0x1', 'http://[::1]:8080/', 'http://[0:0:0:0:0:0:0:1]', 'http://[2001:DB8:0:0:1:0:0:1]', 'http://[::ffff:127.0.0.1]', 'http://[1:0:2:3:4:5:6:7]', 'http://[::]', 'http://[bad]', 'http://[::1', 'http://h:99999', 'http://h:x', 'http://h:', 'http://', 'http:///', 'https://a b', 'https://a<b', 'localhost:11434', '/path', '', 'discord-ipc', 'claude-code', 'nonsense', null, 5, true, { host: '10.0.0.1', port: 9 }, { host: '::1', port: '9' }, { host: 'h' }, { port: 5 }, { host: 'h', port: 'x' }, {}, ['h']].map((x) => ['target', [x]])] },
    { name: 'how an answer ended', steps: [null, 200, 204, 299, 300, 304, 401, 403, 404, 500, 101].map((n) => ['outcome', [n]]) },
    { name: 'connections that are written down', now: T, steps: [['status'], ['recent', []], sent(), sent({ to: 'http://localhost:11434/api', why: 'nonsense', by: null, result: 'odd', code: 'low', ms: -1 }), sent({ to: 'http://127.0.0.1/', result: 'failed', code: 'ECONNREFUSED', bytesIn: 5, bytesOut: 1.5, secret: 'x' }), sent({ to: 'discord-ipc', result: 'blocked', code: 'X'.repeat(41) }), sent({ to: { host: '::ffff:127.0.0.1', port: 5 }, result: 'refused' }), sent({ to: null }), ['record', [{}]], ['@clock', [T + 5]], sent({ result: 'refused', code: 'HTTP_401' }), ['problems'], ['recent', [2]], ['recent', [0]], ['totals'], ['@files'], ['@reopen'], ['recent', []], ['@clock', [T + DAY]], ['totals'], ['@clock', [T + DAY + 1]], ['totals'], ['totals', [2 * DAY]], ['status'], ['clear'], ['@files'], ['status'], ['problems']] },
    { name: 'kept in memory only', now: T, steps: [['setFile', [false]], ['setFile', [false]], sent(), ['status'], ['@files'], ['@reopen'], ['status'], ['setFile', [true]], ['setFile', [true]], sent(), ['@files'], ['@reopen'], ['status']] },
    { name: 'a log with lines that say nothing', now: T, steps: [['@write', ['logs/' + F, [line(), '', 'x', '{}', 'null', '7', line({ at: 1.5 }), line({ at: '5' }), line({ to: 5 }), line({ to: '' }), line({ to: 'a b' }), line({ to: 'x'.repeat(261) }), line({ why: 'x' }), line({ by: 'x' }), line({ result: 'x' }), line({ code: 'low', ms: -5, local: true, more: 1 }), line({ to: '[::1]:5', code: 'OK_1', bytesIn: 7 }) + '\r', '\ufeff' + line(), line({ result: 'refused' }), line().slice(0, -3)].join('\n')]], ['@write', ['logs/' + O, line({ to: 'older.example:80', at: T - 9 }) + '\n' + line({ result: 'blocked', at: T + 9 })]], ['@reopen'], ['recent', [99]], ['problems'], ['status'], sent(), ['@files']] },
    { name: 'five hundred are kept', now: T, steps: [['many', [499, { to: 'http://a.example', why: 'reader', by: 'other', result: 'ok' }]], sent({ result: 'blocked' }), ['ends'], ['many', [3, { to: 'http://b.example', result: 'refused' }]], ['ends'], ['totals'], ['many', [502, { to: 'http://b.example', result: 'refused' }]], ['problemsCount'], ['@reopen'], ['ends'], ['problemsCount']] },
    { name: 'a log that is full moves aside', now: T, steps: [sent(), ['fill', [F, line(), 7000]], ['sizes'], ['@reopen'], ['status'], sent(), ['sizes'], sent(), ['sizes'], ['fill', [F, 'x'.repeat(99), 21000]], ['@reopen'], ['status'], ['sizes'], sent(), ['sizes'], ['status'], ['clear'], ['status']] },
    { name: 'a log that is no file', now: T, steps: [['@write', ['logs/' + F + '/x', '']], ['@reopen'], ['status'], sent(), ['status'], ['recent', []]] },
    // A path through a file is no path at all on Windows, so there the log simply does not exist yet.
    { name: 'a folder of logs that is a file', only: 'unix', now: T, steps: [['@write', ['logs', 'x']], ['@reopen'], ['status'], sent(), ['status']] },
  ],
};
