'use strict';
// M1: harness database migrations, typed events, the headless API's token and loopback guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { openHarnessDb, migrate, MIGRATIONS, SCHEMA } = require('../src/harness/db');
const { EventLog } = require('../src/harness/events');
const { ensureToken, authorized } = require('../src/harness/auth');
const { serve } = require('../src/harness/server');
const { Harness } = require('../src/harness');
const { removeLater } = require('./tempdir');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-m1-'));
  removeLater(dir);
  return dir;
}
const tables = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name);

test('a new harness.db is migrated to the current schema, and reopening it changes nothing', t => {
  const file = path.join(tmp(t), 'harness.db');
  const db = openHarnessDb(file);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA);
  assert.deepEqual(tables(db), ['agent_reviews', 'agents', 'approvals', 'campaign_piece_assets', 'campaign_pieces', 'campaigns', 'check_runs', 'checks', 'crm_contacts', 'crm_draft_tasks', 'crm_entries', 'departments', 'events', 'instruction_uses', 'instruction_versions', 'instructions', 'ledger_entries', 'ledger_recurring', 'library_documents', 'library_revisions', 'mcp_calls', 'mcp_grants', 'mcp_requests', 'memories', 'memory_fts', 'memory_fts_config', 'memory_fts_data', 'memory_fts_docsize', 'memory_fts_idx', 'memory_retention', 'memory_summaries', 'memory_uses', 'memory_versions', 'messages', 'model_prices', 'org_profile', 'org_records', 'plan_steps', 'plans', 'plugin_versions', 'plugins', 'production_assets', 'productions', 'projects', 'settings', 'site_checks', 'site_previews', 'sites', 'spend_limits', 'tasks', 'tool_calls', 'worker_jobs', 'workers', 'workflow_runs', 'workflow_steps', 'workflow_tasks', 'workflow_watch', 'workflows']);
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  db.close();
  const again = openHarnessDb(file);
  assert.equal(again.prepare('PRAGMA user_version').get().user_version, SCHEMA);
  again.close();
});

test('a harness.db newer than the app is refused and left unchanged', t => {
  const file = path.join(tmp(t), 'harness.db');
  const raw = new DatabaseSync(file);
  raw.exec(`CREATE TABLE future(x); PRAGMA user_version=${SCHEMA + 1};`);
  raw.close();
  const before = fs.readFileSync(file);
  assert.throws(() => openHarnessDb(file), /newer than this app/);
  assert.deepEqual(fs.readFileSync(file), before);
});

test('a migration that fails part way is rolled back whole, schema number included', t => {
  const db = new DatabaseSync(path.join(tmp(t), 'h.db'));
  t.after(() => db.close());
  const ok = (d) => d.exec('CREATE TABLE one(x)');
  const bad = (d) => { d.exec('CREATE TABLE two(x)'); throw Error('boom'); };
  assert.throws(() => migrate(db, [ok, bad]), /boom/);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
  assert.deepEqual(tables(db), ['one']);
  assert.equal(migrate(db, [ok, (d) => d.exec('CREATE TABLE two(x)')]), 2);
  assert.deepEqual(tables(db), ['one', 'two']);
});

// Another process that opens the world in `dir`. `ready` is when it is about to: with `lock`, when it has
// read which schema the file has and asks for the lock to update it; with `wal`, just before the mode change
// (after the integrity-read transaction has closed). Its patience is set longer than the
// real five seconds, so that a slow machine has time to start two of these.
function opener(t, dir, { lock = false, wal = false, attach = false } = {}) {
  const p = spawn(process.execPath, ['-e', `
    const { DatabaseSync } = require('node:sqlite'), { writeSync } = require('node:fs'), { exec } = DatabaseSync.prototype;
    let told = false;
    const tell = () => { if (!told) writeSync(1, 'ready\\n'); told = true; };
    DatabaseSync.prototype.exec = function (sql) { if ((${lock} && sql === 'BEGIN IMMEDIATE') || (${wal} && sql === 'PRAGMA journal_mode=WAL')) tell(); return exec.call(this, sql.replace('busy_timeout=5000', 'busy_timeout=60000')); };
    const { Harness } = require(${JSON.stringify(require.resolve('../src/harness'))});
    if (!${lock} && !${wal}) tell();
    new Harness(${JSON.stringify(dir)}, { attach: ${attach} }).close();`],
  { stdio: ['ignore', 'pipe', 'pipe'], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_'))) });
  t.after(() => p.kill());
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  const ended = once(p, 'close').then(([code]) => (code === 0 ? 'opened' : err.match(/Error: .*/)?.[0] ?? `ended with ${code}`));
  return { ended, ready: Promise.race([once(p.stdout, 'data'), ended.then((how) => assert.fail(`it ended before: ${how}`))]) };
}

test('a world that another process holds for a moment opens as soon as that one lets go', async t => {
  const dir = tmp(t), file = path.join(dir, 'harness.db');
  openHarnessDb(file).close();
  const other = new DatabaseSync(file);
  t.after(() => { if (other.isOpen) other.close(); });
  other.exec(`PRAGMA locking_mode=EXCLUSIVE; BEGIN IMMEDIATE; PRAGMA user_version=${SCHEMA}; COMMIT`);
  const p = opener(t, dir);
  await p.ready;
  await new Promise(r => setTimeout(r, 500));
  other.close();
  assert.equal(await p.ended, 'opened');
});

// A copy that SQLite made, and an older world, are not in the mode the app uses: the first to open one changes it.
test('a world whose file is still to be changed to WAL waits for another process like any other', async t => {
  const dir = tmp(t), file = path.join(dir, 'harness.db');
  openHarnessDb(file).close();
  const other = new DatabaseSync(file);
  t.after(() => { if (other.isOpen) other.close(); });
  assert.equal(other.prepare('PRAGMA journal_mode=DELETE').get().journal_mode, 'delete');
  // The fixture's own connection is a writer too. Give its COMMIT the application's
  // bounded lock patience, rather than failing immediately on a concurrent reader.
  other.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  const p = opener(t, dir, { wal: true });
  await p.ready; // child reached the WAL change, after closing its quick_check read transaction
  assert.equal(await Promise.race([p.ended, new Promise(r => setTimeout(() => r('waiting'), 500))]), 'waiting');
  other.exec('COMMIT');
  assert.equal(await p.ended, 'opened');
  assert.equal(fs.readFileSync(file)[18], 2, 'and the file is in WAL mode');
});

for (const behind of [1, 6]) test(`two processes that open a world ${behind} schema${behind > 1 ? 's' : ''} back at once both open it, updated once`, async t => {
  const dir = tmp(t), file = path.join(dir, 'harness.db');
  openHarnessDb(file, { migrations: MIGRATIONS.slice(0, -behind) }).close();
  const first = new DatabaseSync(file);
  t.after(() => { if (first.isOpen) first.close(); });
  first.exec('BEGIN IMMEDIATE');
  // The app, and a tool server beside it: both have seen the older schema before either may write.
  const both = [opener(t, dir, { lock: true }), opener(t, dir, { lock: true, attach: true })];
  await Promise.all(both.map((p) => p.ready));
  assert.equal(first.prepare('PRAGMA user_version').get().user_version, SCHEMA - behind);
  first.exec('ROLLBACK');
  assert.deepEqual(await Promise.all(both.map((p) => p.ended)), ['opened', 'opened']);
  assert.equal(first.prepare('PRAGMA user_version').get().user_version, SCHEMA);
  const fresh = openHarnessDb(path.join(tmp(t), 'harness.db'));
  t.after(() => fresh.close());
  assert.deepEqual(tables(first), tables(fresh));
});

test('a world opens while another process changes its schema, as an update beside it does', async t => {
  const dir = tmp(t), file = path.join(dir, 'harness.db');
  openHarnessDb(file).close();
  const p = spawn(process.execPath, ['-e', `
    const db = new (require('node:sqlite').DatabaseSync)(${JSON.stringify(file)});
    db.exec('PRAGMA busy_timeout=60000');
    for (let told = false, end = Date.now() + 60000; Date.now() < end; told = true) { db.exec('CREATE TABLE step(x)'); db.exec('DROP TABLE step'); if (!told) require('node:fs').writeSync(1, 'ready'); }`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const ended = once(p, 'close');
  try {
    await once(p.stdout, 'data');
    for (let i = 0; i < 50; i++) openHarnessDb(file).close();
  } finally { p.kill(); await ended; }
});

test('a newer app that updates the world while this one waits to is not written over', t => {
  const file = path.join(tmp(t), 'h.db'), db = new DatabaseSync(file), newer = new DatabaseSync(file);
  t.after(() => { db.close(); newer.close(); });
  const late = { prepare: (sql) => db.prepare(sql), exec: (sql) => { if (sql === 'BEGIN IMMEDIATE') newer.exec('PRAGMA user_version=3'); db.exec(sql); } };
  assert.throws(() => migrate(late, [(d) => d.exec('CREATE TABLE one(x)')]), /uses schema 3, newer than this app understands \(1\)/);
  assert.deepEqual([tables(db), db.prepare('PRAGMA user_version').get().user_version], [[], 3]);
});

test('typed events are validated, persisted in order and read back by cursor', t => {
  const db = openHarnessDb(path.join(tmp(t), 'harness.db'));
  t.after(() => db.close());
  let clock = 1000;
  const log = new EventLog(db, { now: () => clock++ });
  const seen = [];
  log.on(() => { throw Error('a bad subscriber'); });
  log.on(e => seen.push(e.type));
  const a = log.append('project.created', { name: 'Atlas' });
  const b = log.append('agent.state', { state: 'planning' }, { agentId: 'ag1', taskId: 'tk1' });
  assert.deepEqual(seen, ['project.created', 'agent.state']);
  assert.deepEqual(log.list().map(e => [e.id, e.type, e.at]), [[a.id, 'project.created', 1000], [b.id, 'agent.state', 1001]]);
  assert.deepEqual(log.list({ after: a.id }).map(e => e.data), [{ state: 'planning' }]);
  assert.deepEqual(log.list({ taskId: 'tk1' }).map(e => e.agentId), ['ag1']);
  for (const [type, data, why] of [
    ['agent.danced', {}, /Unknown harness event type/],
    ['agent.state', { state: 'daydreaming' }, /field state is invalid/],
    ['agent.state', { state: 'idle', mood: 'fine' }, /unknown field: mood/],
    ['project.created', { name: '' }, /field name is invalid/],
    ['task.budget', { limit: 'steps', used: -1, max: 3 }, /field used is invalid/],
    ['provider.error', { provider: 'x', message: 'y'.repeat(9000) }, /too large/],
  ]) assert.throws(() => log.append(type, data), why);
  assert.equal(log.list().length, 2);
  assert.throws(() => log.list({ after: -1 }), /cursor/);
});

test('events made inside a transaction reach subscribers only once it commits', t => {
  const db = openHarnessDb(path.join(tmp(t), 'harness.db'));
  t.after(() => db.close());
  const log = new EventLog(db), seen = [];
  log.on(e => seen.push(e.data.name));
  assert.throws(() => log.transaction(() => { log.append('project.created', { name: 'Lost' }); throw Error('nope'); }), /nope/);
  assert.deepEqual(seen, []);
  assert.equal(log.list().length, 0);
  log.transaction(() => { log.append('project.created', { name: 'Kept' }); assert.deepEqual(seen, []); });
  assert.deepEqual(seen, ['Kept']);
});

test('the API token is made once, private to the user, and checked exactly', { skip: process.platform === 'win32' && 'POSIX file modes' }, t => {
  const dir = tmp(t);
  const one = ensureToken(dir), two = ensureToken(dir);
  assert.match(one.token, /^[a-f0-9]{64}$/);
  assert.equal(two.token, one.token);
  assert.equal(fs.statSync(one.file).mode & 0o777, 0o600);
  assert.equal(authorized('Bearer ' + one.token, one.token), true);
  for (const h of [undefined, '', one.token, 'Bearer ' + one.token.slice(1) + '0', 'bearer ' + one.token, 'Bearer ' + one.token + ' ']) {
    assert.equal(authorized(h, one.token), false, String(h));
  }
  fs.chmodSync(one.file, 0o644);
  assert.throws(() => ensureToken(dir), /chmod 600/);
  fs.writeFileSync(one.file, 'short', { mode: 0o600 }); fs.chmodSync(one.file, 0o600);
  assert.throws(() => ensureToken(dir), /does not hold a valid token/);
});

function request(port, { method = 'GET', path: p = '/v1/state', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers }, res => {
      let data = ''; res.on('data', c => { data += c; }); res.on('end', () => resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

test('the headless API listens on loopback only and wants the token on every request', async t => {
  const token = 'a'.repeat(64);
  await assert.rejects(serve({ token, routes: [], host: '0.0.0.0' }), /only listens on this computer/);
  await assert.rejects(serve({ token: 'short', routes: [] }), /needs a token/);
  const seen = [];
  const api = await serve({ token, routes: [
    { method: 'GET', path: /^\/v1\/state$/, run: () => ({ ok: true }) },
    { method: 'POST', path: /^\/v1\/echo$/, run: (m, body) => { seen.push(body); return { got: body }; } },
  ] });
  t.after(() => api.close());
  const auth = { authorization: 'Bearer ' + token };
  assert.equal((await request(api.port)).status, 401);
  assert.equal((await request(api.port, { headers: { authorization: 'Bearer ' + 'b'.repeat(64) } })).status, 401);
  assert.deepEqual(await request(api.port, { headers: auth }), { status: 200, body: { ok: true } });
  assert.equal((await request(api.port, { headers: { ...auth, origin: 'http://evil.example' } })).status, 403);
  assert.equal((await request(api.port, { headers: { ...auth, host: 'evil.example:' + api.port } })).status, 403);
  assert.equal((await request(api.port, { headers: auth, path: '/v1/nothing' })).status, 404);
  const json = { ...auth, 'content-type': 'application/json' };
  assert.deepEqual((await request(api.port, { method: 'POST', path: '/v1/echo', headers: json, body: '{"a":1}' })).body, { got: { a: 1 } });
  assert.equal((await request(api.port, { method: 'POST', path: '/v1/echo', headers: auth, body: '{}' })).status, 415);
  assert.equal((await request(api.port, { method: 'POST', path: '/v1/echo', headers: json, body: '{bad' })).status, 400);
  const big = await request(api.port, { method: 'POST', path: '/v1/echo', headers: json, body: JSON.stringify({ x: 'y'.repeat(70000) }) }).catch(e => ({ status: e.code }));
  assert.ok([413, 'ECONNRESET', 'EPIPE'].includes(big.status), String(big.status));
  assert.deepEqual(seen, [{ a: 1 }]);
});

test('projects get their own workspace folder, an event, and survive a restart', t => {
  const dir = tmp(t);
  const h = new Harness(dir);
  const seen = [];
  h.events.on(e => seen.push(e.type));
  const a = h.createProject({ name: '  Moon Base ' });
  const b = h.createProject({ name: 'moon-base!' });
  assert.equal(a.name, 'Moon Base');
  assert.equal(a.folder, 'moon-base');
  assert.equal(b.folder, 'moon-base-2');
  assert.ok(fs.statSync(a.workspace).isDirectory());
  assert.throws(() => h.createProject({ name: 'Moon Base' }), /already exists/);
  assert.throws(() => h.createProject({ name: 'bad\nname' }), /Enter a project name/);
  assert.deepEqual(seen, ['project.created', 'project.created']);
  h.close();
  const again = new Harness(dir);
  t.after(() => again.close());
  assert.deepEqual(again.projects().map(p => p.name), ['Moon Base', 'moon-base!']);
  assert.equal(again.events.list().length, 2);
});
