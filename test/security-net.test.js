'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const netLog = require('../src/core/net-log');
const providers = require('../src/harness/providers');
const { tempDir } = require('./tempdir');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { claudeConverse } = require('../src/core/crew-chat');

test('a model call leaves exactly one line, without the key, the path or the prompt', async (t) => {
  const server = http.createServer((req, res) => { req.resume(); res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] })); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dir = tempDir('netlog-'), log = netLog.createNetLog({ dir });
  netLog.to(log.record);
  t.after(() => { netLog.to(null); server.close(); });
  const endpoint = `http://127.0.0.1:${server.address().port}/v1/hidden-path`;
  await providers.chat({ kind: 'openai-compatible', model: 'm', endpoint, keyEnv: 'K' },
    { messages: [{ role: 'user', content: 'a private prompt' }], tools: [], timeoutMs: 5000, env: { K: 'sk-secretsecretsecretsecret' } });
  const lines = fs.readFileSync(path.join(dir, netLog.FILE), 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /hidden-path|private prompt|secretsecret|\/v1/);
  const e = JSON.parse(lines[0]);
  assert.deepEqual([e.to, e.why, e.result, e.local], [`127.0.0.1:${server.address().port}`, 'model', 'ok', true]);
});

test('the log rotates at 1 MB, skips damaged lines, can be kept in memory only and cleared', () => {
  const dir = tempDir('netlog-'), file = path.join(dir, netLog.FILE);
  fs.writeFileSync(file, 'x'.repeat(netLog.MAX_FILE - 10) + '\n');
  const log = netLog.createNetLog({ dir });
  assert.equal(log.all().length, 0);
  log.record({ to: 'https://user:pw@example.com/a?k=1', why: 'other', by: 'other', result: 'blocked' });
  assert.equal(fs.statSync(path.join(dir, netLog.OLDER)).size, netLog.MAX_FILE - 9);
  assert.equal(netLog.createNetLog({ dir }).all()[0].to, 'example.com:443');
  log.setFile(false);
  const size = fs.statSync(file).size;
  log.record({ to: { host: 'h', port: 1 }, result: 'ok' });
  assert.equal(fs.statSync(file).size, size);
  assert.equal(netLog.createNetLog({ dir }).status().file, false);
  log.clear();
  assert.deepEqual([log.all().length, fs.existsSync(file)], [0, false]);
});

// A new sender must record, or say here why not.
test('every file in src that can open a connection is on this list', () => {
  const records = ['core/ollama.js', 'core/presence.js', 'core/private-worker.js', 'core/system-update.js', 'core/weather.js', 'desktop/security-api.js', 'harness/models.js', 'harness/providers.js', 'harness/workers.js'];
  const not = {
    'harness/server.js': 'serves this computer only and sends nothing out',
    'harness/worker.js': 'runs on the worker machine, in its own process',
  };
  const sends = /require\(\s*['"](node:)?(https?|http2|tls|net|dgram)['"]\s*\)|from\s+['"]node:(https?|http2|tls|net|dgram)['"]|\bfetch\s*\(|=\s*fetch\b|new WebSocket\(/;
  const src = path.join(__dirname, '..', 'src'), found = [];
  for (const name of fs.readdirSync(src, { recursive: true })) {
    const file = name.split(path.sep).join('/');
    if (/\.(js|mjs|cjs)$/.test(file) && sends.test(fs.readFileSync(path.join(src, file), 'utf8'))) found.push(file);
  }
  assert.deepEqual(found.sort(), [...records, ...Object.keys(not)].sort());
  for (const file of records) assert.match(fs.readFileSync(path.join(src, file), 'utf8'), /netLog\.(sent|record)\(/, file);
});

// Claude Code is a program of its own, so the file list below cannot see what it sends.
test('a call to Claude Code leaves one line, and one that never started leaves none', async (t) => {
  const seen = [];
  netLog.to((e) => seen.push(e));
  t.after(() => netLog.to(null));
  const reply = JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok' });
  const launch = () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough(); child.stdin = new PassThrough().resume();
    child.stdin.on('finish', () => setImmediate(() => { child.stdout.end(reply); setImmediate(() => child.emit('close', 0)); }));
    return child;
  };
  await claudeConverse({ executable: 'c', launch, env: {}, system: 'a private persona', input: 'a private prompt' });
  await assert.rejects(claudeConverse({ executable: 'c', launch: () => { throw Error('no'); }, env: {}, system: 'x', input: 'y' }), /Could not start/);
  assert.deepEqual(seen.map((e) => [e.to, e.why, e.result]), [['claude-code', 'model', 'ok']]);
  assert.doesNotMatch(JSON.stringify(seen), /private/);
  assert.equal(netLog.target('claude-code'), 'claude-code');
});
