// The record of outside connections: what a line may hold, what is kept, and the file it is kept in.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { createNetLog, target, MAX_FILE } = createRequire(import.meta.url)('../../src/core/net-log.js');
const line = (o) => JSON.stringify({ at: 1_766_999_999_000, to: 'api.example.com:443', why: 'model', by: 'crew', result: 'ok', code: null, ms: 5, bytesIn: null, bytesOut: null, local: false, ...o });
const one = (o = {}) => ['record', [{ to: 'https://api.example.com/v1/chat?key=x', why: 'model', by: 'crew', result: 'ok', ms: 12, ...o }]];
const seen = [['recent', [3]], ['totals'], ['problems'], ['status']];
export default {
  open: (dir, now) => ({ dir, log: createNetLog({ dir: path.join(dir, 'profile'), now }) }),
  call({ dir, log }, op, a) {
    switch (op) {
      case 'target': return a.map((x) => target(x));
      case 'many': { for (let i = 0; i < a[1]; i++) log.record({ ...a[0], ms: i }); const all = log.all(); return [all.length, all[0]?.ms, all.at(-1)?.ms]; }
      case 'grow': { fs.mkdirSync(path.join(dir, 'profile'), { recursive: true }); fs.writeFileSync(path.join(dir, 'profile', a[0]), (a[1] + '\n').repeat(Math.floor((MAX_FILE * (a[2] ?? 1)) / (a[1].length + 1)))); return null; }
      case 'folder': fs.mkdirSync(path.join(dir, 'profile', a[0]), { recursive: true }); return null;
      case 'sizes': return fs.readdirSync(path.join(dir, 'profile')).sort().map((n) => [n, fs.statSync(path.join(dir, 'profile', n)).size]);
      default: return log[op](...a) ?? null;
    }
  },
  cases: [
    { name: 'only a host and a port', steps: [['target', ['https://api.example.com/v1?key=x#y', 'http://127.0.0.1:8080/v1', 'https://[::1]:8443/x', 'http://localhost', 'https://example.com:444', 'claude-code', 'discord-ipc', 'words', '', 'ftp://x']],
      ...['http://127.0.0.1:1/', 'http://127.10.2.3/', 'http://[::1]:9/', 'http://localhost/x', 'https://127.0.0.1.example.com/', 'discord-ipc', 'claude-code', 'nothing'].map((to) => one({ to }))] },
    { name: 'what a line may hold', steps: [one(), one({ why: 'spying', by: 'someone', result: 'fine', code: 'has spaces', ms: -1, bytesIn: 1.5, bytesOut: '7' }), one({ result: 'refused', code: 'HTTP_401', bytesIn: 0, bytesOut: 9 }), ['@clock', [1_767_000_050_000]], one({ result: 'blocked', code: 'HTTP_302', extra: 'a key' }), one({ to: 'http://127.0.0.1:11434/api/chat', result: 'failed', code: 'ECONNREFUSED' }), ...seen, ['@files'],
      ['@clock', [1_767_000_050_000 + 86_400_000]], ['totals'], ['@reopen'], ...seen, ['clear'], ...seen, ['@files']] },
    { name: 'in memory only', steps: [['setFile', [false]], one(), ['status'], ['@files'], ['@reopen'], ['status'], ['all'], one(), ['setFile', [true]], one(), ['status'], ['@reopen'], ['all']] },
    { name: 'the last five hundred', steps: [['many', [{ to: 'https://a.example', why: 'reader', by: 'security', result: 'refused' }, 3]], ['many', [{ to: 'https://b.example', why: 'reader', by: 'security', result: 'ok' }, 510]], ['totals'], ['problems'], ['@reopen'], ['problems'], ['status']] },
    { name: 'a file that is read again', steps: [['@write', ['profile/network-log.jsonl', [line({}), 'words', '', line({ to: 'a b' }), line({ why: 'x' }), line({ by: 7 }), line({ result: 'x' }), line({ at: 1.5 }), line({ code: 'low', ms: -2, bytesIn: 'x', extra: 1, local: true }), line({ to: '127.0.0.1:1' }), 'null', '[]'].join('\n')]], ['@write', ['profile/network-log.1.jsonl', line({ at: 5, to: 'old:1' }) + '\n']], ['@reopen'], ['all']] },
    { name: 'a file that grew full', steps: [['grow', ['network-log.jsonl', line({})]], ['@reopen'], ['status'], one(), ['sizes'], one(), ['sizes'], ['grow', ['network-log.jsonl', line({}), 2.5]], ['@reopen'], ['status']] },
    { name: 'something else where the file should be', steps: [['folder', ['network-log.jsonl']], ['@reopen'], ['status'], one(), ['status'], ['recent']] },
  ],
};
