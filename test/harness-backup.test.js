'use strict';
// M12: a world backup carries the AI harness (harness.db). A backup is untrusted input, so a
// changed schema or a project folder that is a path is refused, and a restored harness starts
// with nothing armed. Scripted agents here are test fixtures, labelled as such.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, inspectBackup, restoreBackup } = require('../src/core/backup');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');

const scripted = (...script) => ({ kind: 'scripted', script });
const REMOTE = { kind: 'openai-compatible', model: 'm', endpoint: 'https://openrouter.ai/api/v1', remote: true, keyEnv: 'OPENROUTER_API_KEY' };

function setup(t) {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-harness-backup-')));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const closers = [];
  t.after(() => { try { for (const c of closers.reverse()) c(); } finally { worlds.close(); fs.rmSync(parent, { recursive: true, force: true }); } });
  return { parent, mall: worlds.active, closers };
}
async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise(r => setTimeout(r, 20)); }
}
// A harness with everything armed: a write waiting for approval, a queued remote task, a check,
// a plugin, a scheduled workflow, an active worker and a remembered worker link.
async function armed(t, mall, closers) {
  const h = new Harness(path.join(mall.root, 'harness'));
  closers.push(() => h.close());
  const project = h.createProject({ name: 'Garden' });
  fs.writeFileSync(path.join(project.workspace, 'notes.txt'), 'workspace files are not in a backup');
  const writer = h.createAgent({ name: 'Writer', provider: scripted({ tool: { name: 'write_file', arguments: { path: 'a.txt', content: 'hi' } } }) });
  const remote = h.createAgent({ name: 'Remote', provider: REMOTE });
  const r = new Runner(h);
  r.start();
  const waiting = h.createTask({ projectId: project.id, agentId: writer.id, title: 'Write', goal: 'Write a.txt' });
  await until(() => h.approvals().length === 1);
  r.close();
  const queued = h.createTask({ projectId: project.id, agentId: remote.id, title: 'Remote', goal: 'Say hello' });
  h.dev.saveCheck(null, { projectId: project.id, name: 'test', program: 'node', args: ['-e', '1'] });
  const tally = h.plugins.catalog().find(c => c.catalogId === 'text-tally');
  h.plugins.install(h.plugins.catalogPackage('text-tally'), { digest: tally.digest, source: 'catalog' });
  const wf = h.automation.fromTemplate({ templateId: 'daily-digest', projectId: project.id, agentId: writer.id });
  h.run('UPDATE workflows SET enabled=1, next_run_at=? WHERE id=?', Date.now() + 60000, wf.id);
  h.run("INSERT INTO workers(id,name,status,platform,capabilities,enrolled_at) VALUES('6f1c8f5e-1d2a-4b3c-9d8e-7f6a5b4c3d2e','pi','active','linux-arm64','[]',?)", Date.now());
  h.run("INSERT INTO settings VALUES('workers.listen','{\"host\":\"0.0.0.0\",\"port\":47820}')");
  return { h, project, writer, remote, waiting, queued, wf };
}
function rewrite(folder, edit) {
  const file = path.join(folder, 'harness', 'harness.db');
  const db = new DatabaseSync(file);
  try { edit(db); } finally { db.close(); }
  const bytes = fs.readFileSync(file), manifest = path.join(folder, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  Object.assign(m.entries.find(e => e.file === 'harness/harness.db'), { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  fs.writeFileSync(manifest, JSON.stringify(m));
}

test('a world backup carries the harness, and the restored harness starts with nothing armed', async (t) => {
  const { parent, mall, closers } = setup(t);
  const a = await armed(t, mall, closers);
  const events = a.h.events.list({ limit: 1000 }).length;
  const archive = exportBackup(mall, parent);
  assert.ok(inspectBackup(archive.folder).data.has('harness/harness.db'));
  assert.equal(fs.existsSync(path.join(archive.folder, 'harness', 'workspaces')), false, 'workspace files are not copied');

  const out = path.join(parent, 'restored');
  restoreBackup(archive.folder, out);
  const h = new Harness(path.join(out, 'harness'));
  closers.push(() => h.close());
  // History survives.
  assert.deepEqual(h.agents().map(x => x.name).sort(), ['Remote', 'Writer']);
  assert.ok(h.events.list({ limit: 1000 }).length > events);
  // Work in flight is cancelled, and no approval can be used.
  for (const id of [a.waiting.id, a.queued.id]) {
    const task = h.task(id);
    assert.equal(task.status, 'cancelled');
    assert.match(task.error, /Restored from a backup/);
  }
  assert.equal(h.approvals().length, 0);
  assert.equal(h.approvals({ status: 'void' }).length, 1);
  assert.equal(h.get("SELECT COUNT(*) n FROM tool_calls WHERE state NOT IN ('done','error')").n, 0);
  // Checks, plugins and settings are gone, schedules are off, workers are revoked.
  assert.equal(h.dev.checks().length, 0);
  assert.equal(h.plugins.list().length, 0);
  assert.equal(h.get('SELECT COUNT(*) n FROM settings').n, 0);
  assert.deepEqual(h.automation.list().map(w => [w.id, w.enabled]), [[a.wf.id, false]]);
  assert.equal(h.get('SELECT next_run_at FROM workflows WHERE id=?', a.wf.id).next_run_at, null);
  assert.equal(h.get('SELECT status FROM workers').status, 'revoked');
  // The project has an empty workspace of its own.
  const ws = h.project(a.project.id).workspace;
  assert.deepEqual(fs.readdirSync(ws), []);
  if (process.platform !== 'win32') assert.equal(fs.statSync(ws).mode & 0o777, 0o700); // Windows has no POSIX modes
  // A remote endpoint has to be switched on again: the restored agent is refused before any call.
  assert.equal(h.agent(a.remote.id).provider.remote, false);
  const calls = [];
  const r = new Runner(h, { chat: async (config) => { calls.push(config); return { text: 'never' }; } });
  closers.unshift(() => r.close());
  r.start();
  const again = h.createTask({ projectId: a.project.id, agentId: a.remote.id, title: 'Again', goal: 'Say hello' });
  await until(() => h.task(again.id).status === 'failed');
  assert.match(h.task(again.id).error, /allow remote/);
  assert.equal(calls.length, 0);
  const restored = h.events.list({ limit: 1000 }).find(e => e.type === 'harness.restored');
  assert.deepEqual(restored.data, { tasks: 2, approvals: 1, checks: 1, workflows: 1, plugins: 1, workers: 1, agents: 1 });
});

test('a backup whose harness.db was changed is refused, and nothing is restored', async (t) => {
  const { parent, mall, closers } = setup(t);
  const h = new Harness(path.join(mall.root, 'harness'));
  closers.push(() => h.close());
  h.createProject({ name: 'Garden' });
  h.close(); closers.pop();
  const hostile = [
    ['a trigger', /changed schema/, db => db.exec("CREATE TRIGGER evil AFTER UPDATE ON tasks BEGIN DELETE FROM events; END;")],
    ['a view', /changed schema/, db => db.exec('CREATE VIEW peek AS SELECT * FROM agents')],
    ['a table', /changed schema/, db => db.exec('CREATE TABLE extra(x)')],
    ['a changed table', /changed schema/, db => db.exec('ALTER TABLE agents ADD COLUMN extra TEXT')],
    ['a newer schema', /unsupported schema/, db => db.exec('PRAGMA user_version=99')],
    ['no schema', /unsupported schema/, db => db.exec('PRAGMA user_version=0')],
    ['a folder that climbs out', /not a plain name/, db => db.exec("UPDATE projects SET folder='../../escape'")],
    ['an absolute folder', /not a plain name/, db => db.exec("UPDATE projects SET folder='/etc'")],
    ['a dotted folder', /not a plain name/, db => db.exec("UPDATE projects SET folder='..'")],
  ];
  for (const [label, why, edit] of hostile) {
    const archive = exportBackup(mall, parent);
    rewrite(archive.folder, edit);
    assert.throws(() => inspectBackup(archive.folder), why, label);
    const out = path.join(parent, 'out-' + label.replace(/\W+/g, '-'));
    assert.throws(() => restoreBackup(archive.folder, out), why, label);
    assert.equal(fs.existsSync(out), false, label);
  }
  // The same file, untouched, is accepted.
  const clean = exportBackup(mall, parent);
  rewrite(clean.folder, () => {});
  assert.ok(inspectBackup(clean.folder).data.has('harness/harness.db'));
});

test('a stored project folder or provider the app would refuse is refused at use, not only at save', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-harness-guard-'));
  const h = new Harness(dir);
  const calls = [];
  const r = new Runner(h, { chat: async (config) => { calls.push(config); return { text: 'never' }; } });
  t.after(() => { r.close(); h.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const project = h.createProject({ name: 'Garden' });
  const agent = h.createAgent({ name: 'Local', provider: { kind: 'ollama', model: 'qwen3:8b' } });
  h.run('UPDATE agents SET provider=? WHERE id=?', JSON.stringify({ kind: 'ollama', model: 'qwen3:8b', endpoint: 'http://10.0.0.5:11434' }), agent.id);
  r.start();
  const task = h.createTask({ projectId: project.id, agentId: agent.id, title: 'Hello', goal: 'Say hello' });
  await until(() => h.task(task.id).status === 'failed');
  assert.match(h.task(task.id).error, /only allowed for this computer/);
  assert.equal(calls.length, 0, 'the edited endpoint is never called');
  h.run("UPDATE projects SET folder='../outside' WHERE id=?", project.id);
  assert.throws(() => h.project(project.id), /folder name that is not allowed/);
  assert.throws(() => h.createTask({ projectId: project.id, agentId: agent.id, title: 'Again', goal: 'Say hello' }), /folder name that is not allowed/);
});
