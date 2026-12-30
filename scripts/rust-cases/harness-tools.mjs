// What stands on its own under the runtime: avatars, provider settings, the scripted provider, and
// the file tools with their masking and their confinement.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const providers = require('../../src/harness/providers.js'), avatar = require('../../src/harness/avatar.js'), tools = require('../../src/harness/tools.js');
const U = '00000000-0000-4000-8000-00000000000a';
const K = 'Xk29dLqPz81aBc', L = 'a1'.repeat(24);
const run = (name, args, was) => ['run', was ? [name, args, was] : [name, args]];
// A long answer is kept as its length, its digest and its start.
const short = (t) => (typeof t === 'string' && t.length > 2000 ? { length: t.length, sha256: createHash('sha256').update(t).digest('hex'), start: t.slice(0, 80) } : t);
const v = (c) => ['validate', [c]], ep = (endpoint, more = {}) => v({ kind: 'openai-compatible', model: 'm', endpoint, ...more });
const lines = [
  'API_KEY=' + K, 'export API_KEY="hunter2"', "db_password = 'swordfish'", 'password: string', 'password: ' + K, 'password = getToken()', 'token = os.environ[name]', 'OPENAI_API_KEY=process.env.OPENAI_API_KEY', 'token=self.password', 'maxTokens=4096',
  'MAX_TOKENS=' + K, 'tokens="short"', 'tokens="' + K + '"', '"apiKey": "' + K + '",', "{'client_secret': 'abc', \"user\": \"bob\"}", '"password": "changeme"', '"password":"password"', '"jsonwebtoken": "^9.0.2"', '"authToken": "^9.0.2"', '  - SECRET_KEY: letmein', 'notes.env:12: PGPASSWORD=hunter2;',
  'secret_url=https://x.test/' + K, 'accessKey="abc"', 'accesskey="' + K + '"', 'API_KEY=Qx9(12)', 'api_key=foo(12)', 'password = a, b', 'TOKEN=abc; # note', 'password="a b"', 'password=x;', 'PASSWORD=x;', 'password = foo.bar.baz', 'refresh-token: ' + K + ' # why', 'cancelToken="' + K + '"', 'private_key=abc)', "token='abc'},", 'apiKeys: "' + K + '"', '"Passwort": "Passwort?"', 'password="<your password>"', 'PASSWORD=${PW}', '\ufeffTOKEN=zz9', 'token=' + 'a.'.repeat(900) + 'b',
  'sk-' + L, 'lmcp_' + 'a'.repeat(43), 'ghp_' + 'A'.repeat(30) + ' and AKIA' + 'B'.repeat(16), 'xoxb-1234567890-abc', 'sk_live_' + 'a'.repeat(16), 'npm_' + 'a'.repeat(36), 'npm_' + 'a'.repeat(37), 'hf_' + 'a'.repeat(30), 'AIza' + 'a'.repeat(35), 'glpat-' + 'a'.repeat(20), 'github_pat_' + 'a'.repeat(40), 'xsk-' + L, '🌃 TOKEN="🌃🌃"'];
const suite = {
  open: (dir) => { const w = path.join(dir, 'work'); fs.mkdirSync(w, { recursive: true }); return { w, dir }; },
  async call(s, op, a) {
    try { return short(await suite.answer(s, op, a)); } catch (e) { throw Error(e.message.replaceAll(s.dir, '<profile>')); }
  },
  async answer(s, op, a) {
    switch (op) {
      case 'validate': return { config: providers.validate(a[0]), label: providers.label(providers.validate(a[0])), scripted: providers.isScripted(providers.validate(a[0])) };
      case 'chat': { const r = await providers.chat(providers.validate(a[0]), { messages: a[1] }); return { text: r.text, calls: r.toolCalls, model: r.model, usage: r.usage }; }
      case 'parts': return [avatar.PARTS, avatar.PROFESSIONS];
      case 'avatar': return avatar.normalize(a[0], a[1]);
      case 'run': return tools.run(a[0], a[1], s.w, { was: a[2] });
      case 'large': return tools.run('write_file', { path: a[0], content: 'x'.repeat(a[1]) }, s.w);
      case 'state': return tools.fileState({ path: a[0] }, s.w);
      case 'definitions': return tools.definitions();
      case 'digest': return [tools.digest(a[0], a[1]), tools.canonical(a[1])];
      case 'checkArgs': return tools.checkArgs(a[0], a[1]);
      case 'summary': return tools.summary(a[0], a[1]);
      case 'redact': return tools.redact(a[0]);
      case 'unmark': return tools.unmark(a[0]);
      case 'link': return fs.symlinkSync(a[0], path.join(s.dir, a[1]));
      case 'hard': return fs.linkSync(path.join(s.dir, a[0]), path.join(s.dir, a[1]));
      case 'many': for (let i = 0; i < a[1]; i++) fs.writeFileSync(path.join(s.w, `${a[0]}${i}.txt`), a[2]); return null;
      case 'big': return fs.writeFileSync(path.join(s.w, a[0]), a[1].repeat(a[2]));
      case 'bytes': return fs.writeFileSync(path.join(s.w, a[0]), Buffer.from(a[1], 'hex'));
      default: throw Error('No such call ' + op);
    }
  },
  cases: [
    { name: 'avatars', steps: [['parts'], ['avatar', [null, 'Oracle']], ['avatar', [null, 'Baker']], ['avatar', [{ hair: 'bun', body: 'robot' }, 'Architect']], ['avatar', [[], 'Oracle']], ['avatar', ['x', 'Oracle']], ['avatar', [{ tail: 'long' }, 'Oracle']], ['avatar', [{ hair: 'green' }, 'Oracle']], ['avatar', [{ hair: 3 }, 'Oracle']]] },
    { name: 'provider settings', steps: [v(null), v([]), v('ollama'), v({}), v({ kind: 'magic' }), v({ kind: 'scripted', script: [], key: 'x' }), v({ kind: 'ollama', key: 'x' }),
      v({ kind: 'ollama', model: 'qwen3:8b' }), v({ kind: 'ollama', model: ' llama3 ', endpoint: 'http://localhost:11434/' }), v({ kind: 'ollama', model: 'hf.co/o/m:Q4' }), v({ kind: 'ollama' }), v({ kind: 'ollama', model: 'x:cloud' }), v({ kind: 'ollama', model: 'a..b:1' }), v({ kind: 'ollama', model: 'a', endpoint: 'https://ollama.test' }), v({ kind: 'ollama', model: 5 }),
      v({ kind: 'magnitude', model: 'qwen/qwen3@q4' }), v({ kind: 'magnitude', model: '../x' }), v({ kind: 'magnitude', model: 'http://x' }), v({ kind: 'magnitude', model: 'a..b' }), v({ kind: 'claude-code' }), v({ kind: 'claude-code', model: ' sonnet ' }), v({ kind: 'claude-code', model: 'opus[1m]' }), v({ kind: 'claude-code', model: '--flag' }),
      ep('http://127.0.0.1:8080/v1/'), ep('HTTP://LocalHost:80/v1//'), ep('http://[::1]:8080'), ep('http://127.0.0.1/a/../b/./c%20 d'), ep('nope'), ep(''), ep(undefined), ep('http://'), ep('localhost:8080'), ep('ftp://127.0.0.1'), ep('http://u:p@127.0.0.1/'), ep('http://127.0.0.1/?k=1'), ep('http://127.0.0.1/#x'), ep('http://127.0.0.1:99999/'), ep('http://api.test/v1'),
      ep('https://api.test/v1'), ep('https://api.test/v1', { remote: true }), ep('https://api.test:443/v1', { remote: true, keyEnv: 'OPENROUTER_API_KEY' }), ep('https://api.test/v1', { remote: true, keyEnv: 'sk-secret' }), ep('http://127.0.0.1:1/v1', { keyEnv: '' }), ep('http://127.0.0.1:1/v1', { remote: true }), v({ kind: 'openai-compatible', model: '', endpoint: 'http://127.0.0.1' }),
      v({ kind: 'worker', provider: { kind: 'ollama', model: 'a', endpoint: 'http://elsewhere' } }), v({ kind: 'worker', worker: U, provider: { kind: 'scripted', script: [{ say: 'x' }] } }), v({ kind: 'worker', worker: 'x', provider: { kind: 'claude-code' } }), v({ kind: 'worker', provider: { kind: 'openai-compatible' } }), v({ kind: 'worker' }), v({ kind: 'worker', provider: { kind: 'claude-code', model: '-' } })] },
    { name: 'the scripted provider', steps: [v({ kind: 'scripted' }), v({ kind: 'scripted', script: [] }), v({ kind: 'scripted', script: Array(51).fill({ say: 'x' }) }), v({ kind: 'scripted', script: [null] }), v({ kind: 'scripted', script: [{ do: 1 }] }), v({ kind: 'scripted', script: [[]] }), v({ kind: 'scripted', script: [{ say: 4 }, {}, { say: null }] }),
      v({ kind: 'scripted', script: [{ tool: {} }] }), v({ kind: 'scripted', script: [{ tool: { name: 'x' } }] }), v({ kind: 'scripted', script: [{ tool: { name: 'x', arguments: 'y' } }] }), v({ kind: 'scripted', script: [{ tool: { name: 'x', arguments: { a: 1 }, more: 1 } }] }), v({ kind: 'scripted', script: [{ say: 'y'.repeat(2001) }] }),
      ...[[], [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'y' }], [{ role: 'assistant' }, { role: 'assistant' }]].map((m) => ['chat', [{ kind: 'scripted', script: [{ say: 'one', tool: { name: 'list_files', arguments: {} } }, { say: 'two' }] }, m]]), ['chat', [{ kind: 'worker', provider: { kind: 'scripted', script: [{ say: 'x' }] } }, []]]] },
    { name: 'tool descriptions and arguments', steps: [['definitions'], ['digest', ['write_file', { path: 'a', content: 'é\n' }]], ['digest', ['write_file', { content: 'é\n', path: 'a' }]], ['digest', ['x', { b: [1, { z: null, a: true }], a: 1.5 }]], ['checkArgs', ['rm', {}]], ['checkArgs', ['y'.repeat(70), {}]], ['checkArgs', ['read_file', null]], ['checkArgs', ['read_file', []]], ['checkArgs', ['read_file', {}]],
      ['checkArgs', ['read_file', { path: 1 }]], ['checkArgs', ['read_file', { path: 'a', x: 'b' }]], ['checkArgs', ['list_files', { path: 1 }]], ['checkArgs', ['list_files', {}]], ['checkArgs', ['read_file', { path: 'a' }]],
      ['summary', ['write_file', { path: 'a.txt', content: 'hé' }]], ['summary', ['write_file', { path: 'a.txt', content: '🌃'.repeat(601) }]], ['summary', ['remember', { title: 'T', body: 'B' }]], ['summary', ['remember', { title: 'T', body: 'B'.repeat(700), scope: 'project' }]], ['summary', ['git_commit', { message: 'm'.repeat(500) }]], ['unmark', ['a\n<<<\n  >>> x\rb\n<<<<\n a <<<']]] },
    { name: 'masking', steps: [...lines.map((l) => ['redact', [l]]), ['redact', ['a\n-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----\nb\n-----BEGIN PRIVATE KEY-----\nopen']], ['redact', ['']], ['redact', [lines.slice(0, 20).join('\r\n')]]] },
    { name: 'reading', steps: [run('list_files', {}), ['@write', ['work/notes/a.txt', 'One\nTwo TOKEN here\nTOKEN=abc123\n']], ['@write', ['work/B.md', '# b\none']], ['@write', ['work/é.md', 'one é']], ['@write', ['work/a_b', 'x']], ['@write', ['work/a-b', 'x']], ['@write', ['work/.git/config', 'one secret']], ['@write', ['outside.txt', 'one']], ['link', ['../outside.txt', 'work/link.txt']], ['link', ['..', 'work/up']],
      run('list_files', {}), run('list_files', { path: 'notes/' }), run('list_files', { path: './notes/.' }), run('list_files', { path: 'none' }), run('list_files', { path: 'B.md' }), run('read_file', { path: 'notes\\a.txt' }), run('read_file', { path: 'notes' }), run('read_file', { path: 'none.txt' }), run('read_file', { path: 'B.md/x' }), run('read_file', { path: 'link.txt' }), run('read_file', { path: 'up/outside.txt' }),
      ...['../outside.txt', 'notes/../B.md', '/etc/passwd', 'C:\\x', 'c:x', 'a:b', 'x\u0001', 'con', 'NUL.txt', 'notes/com1.log', 'a?b', 'x.', 'x ', '.git/config', '.GIT/config', 'git~1/config', '.g\u200cit/config', 'y'.repeat(401), ''].map((p) => run('read_file', { path: p })),
      run('search_files', { query: ' ONE ' }), run('search_files', { query: 'token' }), run('search_files', { query: 'zzz' }), run('search_files', { query: '  ' }), run('search_files', { query: 'q'.repeat(201) }),
      ['bytes', ['bin', '610062']], run('read_file', { path: 'bin' }), ['bytes', ['bad.txt', 'ff61e282']], run('read_file', { path: 'bad.txt' }), ['big', ['big.txt', 'abcdefg\n', 9000]], ['many', ['n', 230, 'needle']], run('search_files', { query: 'needle' }), run('nothing', {}), run('git_status', {})] },
    { name: 'a long file is cut', steps: [['big', ['big.txt', 'ab\n', 6000]], run('read_file', { path: 'big.txt' }), ['big', ['big.txt', '\n', 70000]], run('read_file', { path: 'big.txt' })] },
    { name: 'writing', steps: [run('write_file', { path: 'a/b/c.txt', content: 'hé' }), ['@files'], ['state', ['a/b/c.txt']], ['state', ['none']], ['state', ['a']], ['state', ['../x']], run('write_file', { path: 'a/b/c.txt', content: 'x' }), run('write_file', { path: 'a/b/c.txt', content: 'y' }, 'absent'), run('write_file', { path: 'a/b/c.txt', content: 'y' }, '2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881'), ['@files'],
      run('write_file', { path: '.', content: 'x' }), run('write_file', { path: 'a', content: 'x' }), run('write_file', { path: 'a/b/c.txt/d', content: 'x' }), run('write_file', { path: '.git/hooks/x', content: 'x' }), run('write_file', { path: '../x', content: 'x' }), ['large', ['big', 256 * 1024 + 1]], ['large', ['big', 256 * 1024]], ['@remove', ['work/big']],
      ['@write', ['outside.txt', 'keep']], ['link', ['../outside.txt', 'work/link.txt']], run('write_file', { path: 'link.txt', content: 'x' }), ['link', ['..', 'work/up']], run('write_file', { path: 'up/new.txt', content: 'x' }), ['hard', ['outside.txt', 'work/hard.txt']], run('write_file', { path: 'hard.txt', content: 'x' }), ['@remove', ['work/up']], ['@files']] },
    { name: 'a mask never replaces a secret', steps: [['@write', ['work/.env', 'API_KEY=' + K + '\nPORT=1\n']], run('read_file', { path: '.env' }), run('write_file', { path: '.env', content: 'API_KEY=[redacted secret]\nPORT=2\n' }), run('write_file', { path: '.env', content: 'PORT=2\n' }), run('write_file', { path: '.env', content: 'API_KEY=[redacted secret]\nPORT=2\n' }),
      ['@write', ['work/.env', 'API_KEY=' + K + '\nNOTE [redacted secret]  \n']], run('write_file', { path: '.env', content: 'NOTE [redacted secret]\n' }), ['@files']] },
  ],
};
export default suite;
