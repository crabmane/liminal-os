const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');
const { decide } = require('../src/kernel/broker');
const { openDb, schemaVersion, SCHEMA_VERSION } = require('../src/kernel/db');

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-k-'));
  const proj = path.join(base, 'projects', 'demo');
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'package.json'), JSON.stringify({ name: 'demo', scripts: { test: 'x' }, dependencies: { a: '1' } }));
  fs.writeFileSync(path.join(proj, 'README.md'), '# Demo project\n\nHello');
  fs.writeFileSync(path.join(base, 'outside.txt'), 'secret');
  const k = new Kernel({ dataDir: path.join(base, 'data') });
  const p = k.addProject(proj);
  return { base, proj, k, p, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}

test('migrations apply once and reopen cleanly', () => {
  const { k, base, done } = setup();
  assert.equal(schemaVersion(k.db), SCHEMA_VERSION);
  k.close();
  const db = openDb(path.join(base, 'data', 'liminal.db'));
  assert.equal(schemaVersion(db), SCHEMA_VERSION);
  db.close();
  k.db = openDb(path.join(base, 'data', 'liminal.db'));
  done();
});

test('settings are validated and persisted', () => {
  const { k, done } = setup();
  assert.equal(k.getSetting('autonomyLevel'), 2);
  k.setSetting('autonomyLevel', 3);
  assert.equal(k.getSetting('autonomyLevel'), 3);
  assert.throws(() => k.setSetting('autonomyLevel', 9));
  assert.throws(() => k.setSetting('nope', 1));
  done();
});

test('project registry rejects bad paths and keeps tools inside the project', () => {
  const { k, p, base, done } = setup();
  assert.throws(() => k.addProject(path.join(base, 'missing')));
  assert.throws(() => k.addProject(path.parse(base).root));
  assert.equal(k.addProject(p.path).id, p.id); // idempotent
  assert.throws(() => k.resolveInProject(p.id, '../../outside.txt'), /outside the project/);
  assert.throws(() => k.resolveInProject(p.id, path.join(base, 'outside.txt')), /relative/);
  assert.ok(k.resolveInProject(p.id, 'src').endsWith('src'));
  done();
});

test('autonomy policy matrix', () => {
  assert.equal(decide(0, 'read'), 'allow');
  assert.equal(decide(0, 'write'), 'deny');
  assert.equal(decide(1, 'write'), 'deny');
  assert.equal(decide(2, 'write'), 'approve');
  assert.equal(decide(3, 'write'), 'allow');
  assert.equal(decide(3, 'delete'), 'approve');
  assert.equal(decide(4, 'credentials'), 'deny');
});

test('broker denies, audits and asks for approval according to the level', async () => {
  const { k, p, proj, done } = setup();
  const ctx = { projectId: p.id };
  k.setSetting('autonomyLevel', 0);
  await assert.rejects(k.broker.invoke(ctx, 'fs.write', { path: 'x.txt', content: 'hi' }), /not allowed/);
  k.setSetting('autonomyLevel', 2);
  const r = await k.broker.invoke(ctx, 'fs.write', { path: 'x.txt', content: 'hi' });
  assert.ok(r.pending);
  assert.equal(fs.existsSync(path.join(proj, 'x.txt')), false);
  const out = await k.broker.decideApproval(r.approvalId, true);
  assert.equal(out.approved, true);
  assert.equal(fs.readFileSync(path.join(proj, 'x.txt'), 'utf8'), 'hi');
  await assert.rejects(k.broker.decideApproval(r.approvalId, true), /already/);
  await assert.rejects(k.broker.invoke(ctx, 'fs.read', { path: 42 }), /string/);
  const decisions = k.broker.listAudit().map((a) => a.decision).sort();
  assert.deepEqual(decisions, ['approved', 'denied', 'invalid', 'pending']);
  done();
});

test('inspector workflow produces a verified report from recorded tool results', async () => {
  const { k, p, done } = setup();
  const t = k.tasks.create({ kind: 'inspect', projectId: p.id });
  await k.tasks.drain();
  const res = k.tasks.get(t.id);
  assert.equal(res.status, 'done', res.error);
  assert.deepEqual(res.result.report.stack, ['Node.js']);
  assert.equal(res.result.report.readme.firstLine, 'Demo project');
  assert.equal(res.result.report.package.dependencies, 1);
  assert.equal(res.result.report.evidence.length, k.broker.listAudit({ taskId: t.id }).length);
  assert.equal(k.tasks.listAgents()[0].status, 'idle');
  const types = k.listEvents({ limit: 50 }).map((e) => e.type);
  for (const ty of ['task.created', 'task.running', 'task.verifying', 'task.done']) assert.ok(types.includes(ty), ty);
  done();
});

test('saving the report waits for approval, and a denial still finishes the task', async () => {
  const { k, p, proj, done } = setup();
  const t = k.tasks.create({ kind: 'inspect', projectId: p.id, options: { saveReport: true } });
  await k.tasks.drain();
  assert.equal(k.tasks.get(t.id).status, 'waiting_approval');
  const [a] = k.broker.listApprovals();
  await k.broker.decideApproval(a.id, false);
  const res = k.tasks.get(t.id);
  assert.equal(res.status, 'done');
  assert.equal(res.result.saved, false);
  assert.equal(fs.existsSync(path.join(proj, 'LIMINAL_REPORT.md')), false);

  const t2 = k.tasks.create({ kind: 'inspect', projectId: p.id, options: { saveReport: true } });
  await k.tasks.drain();
  await k.broker.decideApproval(k.broker.listApprovals()[0].id, true);
  assert.equal(k.tasks.get(t2.id).result.saved, true);
  assert.match(fs.readFileSync(path.join(proj, 'LIMINAL_REPORT.md'), 'utf8'), /Evidence/);
  done();
});

test('a failing task is isolated and others still run', async () => {
  const { k, p, base, done } = setup();
  const gone = path.join(base, 'projects', 'gone');
  fs.mkdirSync(gone);
  const g = k.addProject(gone);
  fs.rmSync(gone, { recursive: true });
  const bad = k.tasks.create({ kind: 'inspect', projectId: g.id });
  const good = k.tasks.create({ kind: 'inspect', projectId: p.id });
  await k.tasks.drain();
  assert.equal(k.tasks.get(bad.id).status, 'failed');
  assert.equal(k.tasks.get(good.id).status, 'done');
  done();
});

test('concurrency limit queues extra tasks; queued tasks can be cancelled', async () => {
  const { k, p, done } = setup();
  k.setSetting('maxConcurrentTasks', 1);
  const a = k.tasks.create({ kind: 'inspect', projectId: p.id });
  const b = k.tasks.create({ kind: 'inspect', projectId: p.id });
  assert.equal(k.tasks.get(a.id).status, 'running');
  assert.equal(k.tasks.get(b.id).status, 'queued');
  k.tasks.cancel(b.id);
  await k.tasks.drain();
  assert.equal(k.tasks.get(b.id).status, 'cancelled');
  assert.equal(k.tasks.get(a.id).status, 'done');
  done();
});

test('tasks left running by a crash are marked interrupted on restart', () => {
  const { k, p, base, done } = setup();
  k.db.prepare("INSERT INTO tasks (kind, title, project_id, status, created_at) VALUES ('inspect', 'x', ?, 'running', ?)").run(p.id, Date.now());
  k.close();
  const k2 = new Kernel({ dataDir: path.join(base, 'data') });
  assert.equal(k2.tasks.list()[0].status, 'interrupted');
  k.db = k2.db;
  done();
});

test('backup and restore round-trip, with a safety backup first', () => {
  const { k, p, done } = setup();
  const b = k.backups.create('test');
  k.removeProject(p.id);
  assert.equal(k.listProjects().length, 0);
  const r = k.backups.restore(b.name);
  assert.equal(k.listProjects().length, 1);
  assert.ok(k.backups.list().some((x) => x.name === r.safetyBackup));
  assert.throws(() => k.backups.restore('../liminal.db'), /Invalid/);
  done();
});
