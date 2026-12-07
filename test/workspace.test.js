// Project workspace: everything shown comes from the folder, git and the kernel's records.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Kernel } = require('../src/kernel/kernel');
const { projectWorkspace } = require('../src/kernel/workspace');

const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

test('workspace collects files, docs, git, goals, tasks, history and the last test run', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-w-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(path.join(proj, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'src'));
  fs.writeFileSync(path.join(proj, 'README.md'), '# Demo app\n\nText');
  fs.writeFileSync(path.join(proj, 'docs', 'design.md'), '## Design notes');
  fs.writeFileSync(path.join(proj, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "process.exit(1)"' } }));
  assert.ok(fs.realpathSync(proj).startsWith(fs.realpathSync(os.tmpdir())));
  const git = (...a) => execFileSync('git', a, { cwd: proj, env: cleanEnv, stdio: 'pipe' });
  git('init', '-q');
  git('-c', 'user.email=t@t', '-c', 'user.name=Tester', 'add', '.');
  git('-c', 'user.email=t@t', '-c', 'user.name=Tester', 'commit', '-q', '-m', 'first commit');
  fs.writeFileSync(path.join(proj, 'src', 'new.js'), 'x');

  const k = new Kernel({ dataDir: path.join(base, 'data'), findCli: () => 'x', runCli: async (o) => (
    o.input.includes('You called') ? { is_error: false, result: '{"action":"answer","text":"ran"}', usage: {} }
      : { is_error: false, result: '{"action":"tool","tool":"run_tests","input":{}}', usage: {} }) });
  const p = k.addProject(proj);
  k.setSetting('autonomyLevel', 3);
  const t = k.tasks.create({ kind: 'agent', projectId: p.id, options: { goal: 'run the tests' } });
  await k.tasks.drain();
  const approval = k.tasks.get(t.id).result.pendingApprovals[0];
  await k.broker.decideApproval(approval, true);
  k.goals.create({ title: 'Make tests pass', projectId: p.id });

  const log = k.db.prepare("INSERT INTO execution_logs (at, task_id, tool, category, args, decision, outcome) VALUES (?, ?, ?, 'fs', ?, 'allowed', 'ok')");
  log.run(Date.now(), t.id, 'fs.read', JSON.stringify({ path: 'README.md', note: 'not shown' }));
  log.run(Date.now(), t.id, 'fs.write', JSON.stringify({ path: 'src/x.js', content: 'SECRET FILE BODY' }));
  const w = projectWorkspace(k, p.id);
  assert.deepEqual(w.research.map((r) => [r.tool, r.what]), [['fs.read', 'README.md']], 'only reads, and only the path');
  assert.ok(!JSON.stringify(w.research).includes('SECRET') && !JSON.stringify(w.research).includes('not shown'));
  assert.equal(w.project.name, 'demo');
  assert.deepEqual(w.files.entries.map((f) => f.name), ['docs', 'src', 'package.json', 'README.md']);
  assert.deepEqual(w.docs.map((d) => [d.path, d.firstLine]), [['README.md', 'Demo app'], ['docs/design.md', 'Design notes']]);
  assert.equal(w.git.isRepo, true);
  assert.equal(w.git.commits[0].subject, 'first commit');
  assert.equal(w.git.commits[0].author, 'Tester');
  assert.equal(w.git.changed, 1);
  assert.equal(w.goals[0].title, 'Make tests pass');
  assert.equal(w.tasks[0].id, t.id);
  assert.match(w.tests.lastRun.detail, /^failed · npm test · exit 1/);
  assert.ok(w.history.some((r) => r.tool === 'tests.run' && r.decision === 'approved'));
  assert.deepEqual(w.agents, []);
  assert.throws(() => projectWorkspace(k, 999), /No project/);

  k.close();
  fs.rmSync(base, { recursive: true, force: true });
});

test('a working agent comes with the last tool its task called, so the building can place it', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-wa-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(proj);
  const k = new Kernel({ dataDir: path.join(base, 'data'), findCli: () => 'x' });
  const p = k.addProject(proj);
  const agent = k.db.prepare('SELECT id FROM agents ORDER BY id LIMIT 1').get();
  const add = (status) => k.db.prepare(`INSERT INTO tasks (kind, title, status, project_id, agent_id, options, depends_on, created_at)
    VALUES ('agent', 'Fix tests', ?, ?, ?, '{}', '[]', 1)`).run(status, p.id, agent.id).lastInsertRowid;
  const t = add('running');
  const log = (tool, at) => k.db.prepare(`INSERT INTO execution_logs (at, task_id, tool, category, args, decision) VALUES (?, ?, ?, 'x', '{}', 'allowed')`).run(at, t, tool);
  assert.deepEqual(projectWorkspace(k, p.id).agents.map((a) => a.tool), [null], 'no tool yet');
  log('fs.read', 1); log('tests.run', 2);
  add('done');
  const w = projectWorkspace(k, p.id);
  assert.deepEqual(w.agents.map((a) => [a.task_id, a.status, a.tool]), [[t, 'running', 'tests.run']], 'only live tasks, latest tool');
  k.close();
  fs.rmSync(base, { recursive: true, force: true });
});
