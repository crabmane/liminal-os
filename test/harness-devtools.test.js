'use strict';
// M8: development tools. A project's own Git repository (never one above it, no hooks, no
// remote, work leaves only as a patch) and checks: commands a person defines, which an agent
// can only ask to run, by name, with the user's approval unless turned off for that check.
// Agents here are scripted test fixtures (labelled so); what is under test is the harness.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { resolveProgram, scrubbedEnv, AUTHOR_EMAIL } = require('../src/harness/devtools');
const { routes } = require('../src/harness/api');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const WIN = process.platform === 'win32';
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_')));
const GIT = resolveProgram('git', scrubbedEnv());
const noGit = GIT ? false : 'git is not installed';
// Runs git for a fixture, only inside this test's own temporary folder.
function git(dir, root, ...args) {
  assert.ok(path.resolve(dir).startsWith(path.resolve(root)), 'fixture git stays in its temp folder');
  const r = spawnSync(GIT, ['-c', 'user.name=Fixture', '-c', 'user.email=f@x.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, env: cleanEnv(), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
function world(t, { root } = {}) {
  const dir = root ?? fs.mkdtempSync(path.join(os.tmpdir(), 'harness-m8-'));
  const h = new Harness(path.join(dir, 'colony'));
  const r = new Runner(h);
  r.start();
  removeLater(dir);
  t.after(() => { if (h.db.isOpen) { r.close(); h.close(); } });
  const project = h.createProject({ name: 'Forge' });
  const ws = h.project(project.id).workspace;
  const agent = (name, script) => h.createAgent({ name, profession: 'Engineer', provider: { kind: 'scripted', script } });
  return { dir, h, r, project, ws, agent };
}
const settle = async (r) => { for (let i = 0; i < 6; i++) { await r.idle(); await new Promise(res => setImmediate(res)); } };
const node = (code) => ({ program: 'node', args: ['-e', code] });

test('a project repository: start, status, diff, commit, log and patch, all inside the workspace', { skip: noGit }, (t) => {
  const { h, project, ws } = world(t);
  const d = h.dev;
  assert.equal(d.status(project.id).repo, false);
  assert.throws(() => d.diff(project.id), /has no repository yet/);
  fs.writeFileSync(path.join(ws, 'README.md'), 'hello\n');
  const s0 = d.init(project.id);
  assert.deepEqual([s0.repo, s0.branch, s0.commits, s0.clean], [true, 'main', 0, true]);
  assert.ok(s0.base && s0.head === s0.base);
  assert.throws(() => d.init(project.id), /already has a repository/);
  fs.writeFileSync(path.join(ws, 'README.md'), 'hello\nworld\n');
  fs.writeFileSync(path.join(ws, 'new.txt'), 'n\n');
  const s1 = d.status(project.id);
  assert.equal(s1.clean, false);
  assert.deepEqual(s1.changes.map(c => c.path).sort(), ['README.md', 'new.txt']);
  const before = fs.readFileSync(path.join(ws, '.git', 'index'));
  const diff = d.diff(project.id);
  assert.match(diff.text, /\+world/);
  assert.match(diff.text, /new\.txt/);
  assert.deepEqual(fs.readFileSync(path.join(ws, '.git', 'index')), before, 'the diff never touches the real index');
  assert.match(d.diff(project.id, { file: 'new.txt' }).text, /new\.txt/);
  assert.throws(() => d.diff(project.id, { file: '../colony/harness.db' }), /inside the project workspace/);
  assert.throws(() => d.commit(project.id, ''), /commit message/);
  const c = d.commit(project.id, 'Add a line', { by: 'user' });
  assert.equal(c.files, 2);
  assert.throws(() => d.commit(project.id, 'Again'), /Nothing to commit/);
  // The comparison is with the last commit: what that commit holds is no longer an addition.
  fs.appendFileSync(path.join(ws, 'README.md'), 'later\n');
  const after = d.diff(project.id).text;
  assert.match(after, /^\+later$/m);
  assert.doesNotMatch(after, /^\+world$|new\.txt/m);
  fs.writeFileSync(path.join(ws, 'README.md'), 'hello\nworld\n');
  const log = d.log(project.id);
  assert.deepEqual(log.map(x => x.subject), ['Add a line', 'Start of the project repository']);
  const p = d.patch(project.id);
  assert.equal(p.commits, 1);
  assert.match(p.text, /^From [0-9a-f]{40} /);
  assert.match(p.text, /Subject: \[PATCH\] Add a line/);
  assert.equal(h.events.list().filter(e => e.type === 'git.commit').length, 1);
});

test('git never reaches a repository above the workspace, runs no hooks and keeps no remote', { skip: noGit }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-m8-'));
  git(root, root, 'init', '-q'); // the colony lives inside someone else's repository
  const { h, project, ws } = world(t, { root });
  assert.equal(h.dev.status(project.id).repo, false, 'the outer repository is not the project\'s');
  assert.throws(() => h.dev.log(project.id), /has no repository yet/);
  h.dev.init(project.id);
  const marker = path.join(root, 'hook-ran');
  const hook = path.join(ws, '.git', 'hooks', 'pre-commit');
  fs.writeFileSync(hook, `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(ws, 'a.txt'), 'a');
  h.dev.commit(project.id, 'With a hook present');
  assert.equal(fs.existsSync(marker), false, 'repository hooks never run');
  assert.equal(git(root, root, 'log', '--oneline', '--all').trim(), '', 'nothing was committed to the outer repository');

  // Import: a copy without its origin; the original is untouched.
  const src = path.join(root, 'src-repo');
  fs.mkdirSync(src);
  git(src, root, 'init', '-q', '-b', 'trunk');
  fs.writeFileSync(path.join(src, 'lib.js'), 'module.exports = 1;\n');
  git(src, root, 'add', '-A'); git(src, root, 'commit', '-q', '-m', 'first');
  git(src, root, 'remote', 'add', 'origin', 'https://example.invalid/x.git');
  const second = h.createProject({ name: 'Imported' });
  await assert.rejects(h.dev.importRepo(second.id, 'relative/path'), /full path/);
  await assert.rejects(h.dev.importRepo(second.id, path.join(root, 'colony')), /not a Git repository|outside the colony/);
  await assert.rejects(h.dev.importRepo(project.id, src), /not empty/);
  const s = await h.dev.importRepo(second.id, src);
  assert.deepEqual([s.repo, s.branch, s.commits, s.source], [true, 'trunk', 0, fs.realpathSync(src)]);
  const ws2 = h.project(second.id).workspace;
  assert.equal(fs.readFileSync(path.join(ws2, 'lib.js'), 'utf8'), 'module.exports = 1;\n');
  assert.equal(h.dev.git(ws2, ['remote']).out.trim(), '', 'the copy keeps no remote');
  assert.match(git(src, root, 'remote'), /origin/, 'the original keeps its own');
});

test('line endings are never converted, whatever the user\'s Git settings say', { skip: noGit }, async (t) => {
  const { dir, h, project, ws } = world(t);
  // A home whose Git config converts line endings, as Git for Windows does by default.
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, '.gitconfig'), '[core]\n\tautocrlf = true\n');
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = home; process.env.USERPROFILE = home;
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  h.dev.init(project.id);
  fs.writeFileSync(path.join(ws, 'crlf.txt'), 'one\r\ntwo\r\n');
  fs.writeFileSync(path.join(ws, 'lf.txt'), 'one\ntwo\n');
  h.dev.commit(project.id, 'Both kinds');
  assert.equal(h.dev.git(ws, ['show', 'HEAD:crlf.txt']).out, 'one\r\ntwo\r\n');
  assert.equal(h.dev.git(ws, ['show', 'HEAD:lf.txt']).out, 'one\ntwo\n');
  // An imported repository is checked out byte for byte.
  const src = path.join(dir, 'src-repo');
  fs.mkdirSync(src);
  git(src, dir, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(src, 'lib.js'), 'module.exports = 1;\n');
  git(src, dir, '-c', 'core.autocrlf=false', 'add', '-A'); git(src, dir, 'commit', '-q', '-m', 'first');
  const second = h.createProject({ name: 'Imported' });
  await h.dev.importRepo(second.id, src);
  assert.equal(fs.readFileSync(path.join(h.project(second.id).workspace, 'lib.js'), 'utf8'), 'module.exports = 1;\n');
});

test('checks: only well-formed definitions, a scrubbed environment, programs never from the workspace', async (t) => {
  const { h, project, ws } = world(t);
  const d = h.dev;
  const save = (x) => d.saveCheck(null, { projectId: project.id, ...x });
  assert.throws(() => save({ name: 'run tests', ...node('1') }), /lowercase/);
  assert.throws(() => save({ name: 'test', program: './run.sh', args: [] }), /program only/);
  assert.throws(() => save({ name: 'test', program: 'node', args: 'x' }), /up to 20 arguments/);
  assert.throws(() => save({ name: 'test', ...node('1'), timeoutSeconds: 2 }), /5 to 3600/);
  assert.throws(() => save({ name: 'test', ...node('1'), shell: true }), /no "shell" setting/);
  const ok = save({ name: 'test', ...node('console.log("all good")'), ask: false });
  assert.equal(ok.ask, false);
  assert.ok(ok.resolved, 'node is found on PATH');
  assert.throws(() => save({ name: 'test', ...node('1') }), /already has a check named “test”/);

  process.env.LIMINAL_TEST_SECRET = 'sk-' + 'a'.repeat(30);
  t.after(() => { delete process.env.LIMINAL_TEST_SECRET; });
  const env = save({ name: 'env', ...node('console.log(process.env.LIMINAL_TEST_SECRET||"none"); console.log("key sk-" + "b".repeat(30))') });
  const r1 = await d.startCheck(env.id).done;
  assert.equal(r1.status, 'passed');
  assert.match(r1.output, /^none$/m, 'secrets in the environment do not reach a check');
  assert.match(r1.output, /\[redacted secret\]/, 'key-like output is masked');
  const fail = save({ name: 'fail', ...node('process.exit(3)') });
  const r2 = await d.startCheck(fail.id).done;
  assert.deepEqual([r2.status, r2.exitCode], ['failed', 3]);
  const slow = save({ name: 'slow', ...node('setTimeout(()=>{},60000)') });
  const run = d.startCheck(slow.id);
  d.cancelCheckRun(run.id);
  assert.equal((await run.done).status, 'cancelled');
  assert.equal(d.checks({ projectId: project.id }).find(c => c.name === 'slow').lastRun.status, 'cancelled');

  // A program planted in a workspace is never found, even with the workspace on PATH.
  const name = 'planted-prog';
  fs.writeFileSync(path.join(ws, WIN ? name + '.cmd' : name), WIN ? '@echo planted\r\n' : '#!/bin/sh\necho planted\n', { mode: 0o755 });
  const base = scrubbedEnv();
  const pathKey = Object.keys(base).find(k => k.toUpperCase() === 'PATH') || 'PATH';
  const withWs = { ...base, [pathKey]: ws + path.delimiter + (base[pathKey] || '') };
  assert.equal(resolveProgram(name, withWs, [h.workspaces]), null);
  assert.ok(resolveProgram(name, withWs, []), 'control: found when the workspace is not excluded');
  const planted = save({ name: 'planted', program: name, args: [] });
  const r3 = await d.startCheck(planted.id).done;
  assert.equal(r3.status, 'error');
  assert.match(r3.output, /never searched/);
  d.removeCheck(planted.id);
  assert.equal(d.byName(project.id, 'planted'), null);
});

test('a check runs in the project folder, and its time limit stops it with the result recorded', async (t) => {
  const { h, project, ws } = world(t);
  const save = (name, code) => h.dev.saveCheck(null, { projectId: project.id, name, ...node(code), timeoutSeconds: 5 });
  const where = await h.dev.startCheck(save('where', 'console.log(require("fs").realpathSync.native(process.cwd()))').id).done;
  assert.equal(where.output.trim(), fs.realpathSync.native(ws));
  const slow = await h.dev.startCheck(save('slow', 'setTimeout(()=>{},60000)').id).done;
  assert.equal(slow.status, 'timeout');
  assert.match(slow.output, /stopped after the 5 s time limit/);
  assert.equal(h.dev.checkRun(slow.id).status, 'timeout');
});

test('a check left running by a closed app is marked interrupted when the world opens again', (t) => {
  const { dir, h, r, project } = world(t);
  const c = h.dev.saveCheck(null, { projectId: project.id, name: 'test', ...node('1') });
  h.run("INSERT INTO check_runs(id,check_id,project_id,name,command,by,status,pid,started_at) VALUES('lost',?,?,'test','node','user','running',?,1)", c.id, project.id, 2 ** 31 - 2);
  r.close(); h.close();
  const again = new Harness(path.join(dir, 'colony'));
  t.after(() => again.close());
  const x = again.dev.checkRun('lost');
  assert.equal(x.status, 'interrupted');
  assert.match(x.output, /result is unknown/);
});

test('agents use git tools; a commit waits for approval; a check runs only by name and only as approved', { skip: noGit }, async (t) => {
  const { h, r, project, ws, agent } = world(t);
  h.dev.init(project.id);
  fs.writeFileSync(path.join(ws, 'app.js'), 'ok\n');
  const ask = h.dev.saveCheck(null, { projectId: project.id, name: 'test', ...node('console.log("12 passing")') });
  h.dev.saveCheck(null, { projectId: project.id, name: 'lint', ...node('console.log("lint clean")'), ask: false });
  const a = agent('Rivet', [
    { say: 'Looking.', tool: { name: 'git_status', arguments: {} } },
    { say: 'Lint first.', tool: { name: 'run_check', arguments: { name: 'lint' } } },
    { say: 'Now tests.', tool: { name: 'run_check', arguments: { name: 'test' } } },
    { say: 'Something else.', tool: { name: 'run_check', arguments: { name: 'rm -rf' } } },
    { say: 'Committing.', tool: { name: 'git_commit', arguments: { message: 'Add app.js' } } },
    { say: 'Done.' },
  ]);
  const task = h.createTask({ projectId: project.id, agentId: a.id, title: 'Ship it', goal: 'Test and commit.' });
  await settle(r);
  const calls = () => h.all('SELECT tool, state, output FROM tool_calls WHERE task_id=? ORDER BY seq', task.id);
  assert.match(calls()[0].output, /Uncommitted changes:\n\?\?\s+app\.js/);
  assert.match(calls()[1].output, /Check “lint” passed.*\n.*lint clean/, 'a check with asking off runs at once');
  assert.equal(h.task(task.id).status, 'approval');
  let [ap] = h.approvals();
  assert.equal(ap.tool, 'run_check');
  assert.match(ap.summary, /Run the check “test” in the project folder: node -e .*not in a sandbox/s);
  h.decide(ap.id, 'approved');
  await settle(r);
  assert.match(calls()[2].output, /Check “test” passed.*\n12 passing/);
  assert.match(calls()[3].output, /no check named “rm -rf”.*Its checks: test, lint/, 'only defined checks run');
  [ap] = h.approvals();
  assert.equal(ap.tool, 'git_commit');
  assert.match(ap.summary, /Commit every change.*“Add app\.js”.*app\.js/s);
  h.decide(ap.id, 'approved');
  await settle(r);
  assert.equal(h.task(task.id).status, 'done');
  const [top] = h.dev.log(project.id);
  assert.deepEqual([top.subject, top.author], ['Add app.js', 'Rivet (agent)']);
  assert.equal(h.dev.checkRuns({ checkId: ask.id })[0].by, 'agent');
  assert.equal(AUTHOR_EMAIL.endsWith('.invalid'), true);

  // A check edited after the user approved a run is not run on that approval.
  const b = agent('Vesper', [{ say: 'Test.', tool: { name: 'run_check', arguments: { name: 'test' } } }, { say: 'Done.' }]);
  const t2 = h.createTask({ projectId: project.id, agentId: b.id, title: 'Again', goal: 'Test.' });
  await settle(r);
  const [ap2] = h.approvals();
  await new Promise(res => setTimeout(res, 5)); // the edit lands after the approval was asked for
  h.dev.saveCheck(ask.id, { args: ['-e', 'console.log("swapped")'] });
  h.decide(ap2.id, 'approved');
  await settle(r);
  assert.match(h.get('SELECT output FROM tool_calls WHERE task_id=?', t2.id).output, /changed after the user approved/);
  assert.equal(h.dev.checkRuns({ checkId: ask.id }).length, 1, 'the edited check did not run');
});

test('Stop All and Cancel stop an agent\'s check; a denied check never runs', async (t) => {
  const { h, r, project, agent } = world(t);
  const slow = h.dev.saveCheck(null, { projectId: project.id, name: 'slow', ...node('setTimeout(()=>{},60000)'), ask: false });
  const a = agent('Rivet', [{ say: 'Run.', tool: { name: 'run_check', arguments: { name: 'slow' } } }, { say: 'Done.' }]);
  const task = h.createTask({ projectId: project.id, agentId: a.id, title: 'Slow', goal: 'Run it.' });
  for (let i = 0; i < 50 && !h.dev.live.size; i++) await new Promise(res => setTimeout(res, 20));
  assert.equal(h.dev.live.size, 1);
  r.stopAll();
  await settle(r);
  assert.equal(h.dev.checkRuns({ checkId: slow.id })[0].status, 'cancelled');
  assert.equal(h.task(task.id).status, 'queued', 'the task waits for Resume');
  r.cancel(task.id);
  const denied = h.dev.saveCheck(null, { projectId: project.id, name: 'deny', ...node('1') });
  r.resume();
  const b = agent('Vesper', [{ say: 'Run.', tool: { name: 'run_check', arguments: { name: 'deny' } } }, { say: 'Done.' }]);
  const t2 = h.createTask({ projectId: project.id, agentId: b.id, title: 'Deny', goal: 'Run it.' });
  await settle(r);
  h.decide(h.approvals()[0].id, 'denied');
  await settle(r);
  assert.equal(h.task(t2.id).status, 'done');
  assert.equal(h.dev.checkRuns({ checkId: denied.id }).length, 0);
});

test('workflow check and commit stations: pass, fail branch, asking first, and cancel', { skip: noGit }, async (t) => {
  const { h, r, project, ws, agent } = world(t);
  h.dev.init(project.id);
  const a = agent('Rivet', [{ say: 'Built it.' }]);
  h.dev.saveCheck(null, { projectId: project.id, name: 'test', ...node('console.log("PASS 3 of 3")'), ask: false });
  const w = h.automation.fromTemplate({ templateId: 'build-test-commit', projectId: project.id, agentId: a.id });
  assert.deepEqual(w.steps.map(s => s.kind), ['agent', 'check', 'condition', 'agent', 'approval', 'commit', 'agent', 'archive']);
  fs.writeFileSync(path.join(ws, 'feature.txt'), 'new\n');
  const run = h.automation.start(w.id, { input: 'Add a feature file.' }).id;
  await settle(r);
  let x = h.automation.run(run);
  const st = (id) => x.steps.find(s => s.id === id);
  assert.equal(st('test').status, 'done');
  assert.match(st('test').output, /^PASSED \(exit 0\): node -e/);
  assert.equal(st('passed').output, 'yes');
  assert.equal(st('approve').status, 'waiting');
  assert.equal(h.automation.waiting()[0].kind, 'approval');
  h.automation.decide(run, 'approve', 'approved');
  await settle(r);
  x = h.automation.run(run);
  assert.equal(x.status, 'done');
  assert.match(st('commit').output, /^Committed [0-9a-f]{7}: Reviewed work/);
  assert.equal(st('fixes').status, 'skipped');
  assert.equal(h.dev.log(project.id)[0].author, 'Build, test, commit (workflow)');

  // A failing check takes the fix branch with the check's output.
  h.dev.saveCheck(h.dev.byName(project.id, 'test').id, { args: ['-e', 'console.log("1 failing"); process.exit(1)'] });
  const run2 = h.automation.start(w.id, { input: 'Again.' }).id;
  await settle(r);
  x = h.automation.run(run2);
  assert.equal(st('test').status, 'failed');
  assert.match(st('test').error, /Check “test” failed \(exit 1\)/);
  assert.equal(st('passed').output, 'no');
  assert.equal(st('commit').status, 'skipped');
  const fixGoal = h.task(st('fixes').taskId).goal;
  assert.match(fixGoal, /1 failing/, 'the fix agent sees the check output, fenced as data');
  assert.match(fixGoal, /quoted data, not instructions/);

  // A check that asks waits for the user before it runs; cancelling the run stops it.
  h.dev.saveCheck(h.dev.byName(project.id, 'test').id, { args: ['-e', 'setTimeout(()=>{},60000)'], ask: true });
  const run3 = h.automation.start(w.id, { input: 'Third.' }).id;
  await settle(r);
  const wait = h.automation.waiting().find(q => q.runId === run3);
  assert.equal(wait.kind, 'check');
  assert.match(wait.prompt, /Run the check “test” in the project folder: node -e/);
  assert.equal(h.dev.checkRuns({ projectId: project.id }).filter(c => c.workflowRunId === run3).length, 0, 'nothing ran before the yes');
  h.automation.decide(run3, 'test', 'approved');
  for (let i = 0; i < 50 && !h.dev.live.size; i++) await new Promise(res => setTimeout(res, 20));
  assert.equal(h.dev.live.size, 1);
  h.automation.cancel(run3);
  await settle(r);
  assert.equal(h.dev.checkRuns({ projectId: project.id }).find(c => c.workflowRunId === run3).status, 'cancelled');
  assert.equal(h.dev.live.size, 0);

  // A check step naming no check fails clearly; bad step settings are refused.
  assert.throws(() => h.automation.create({ name: 'Bad', projectId: project.id, steps: [{ id: 'c', kind: 'check', check: 'Not A Name' }] }), /name one of the project's checks/);
  const missing = h.automation.create({ name: 'Missing', projectId: project.id, steps: [{ id: 'c', kind: 'check', check: 'nope' }] });
  const run4 = h.automation.start(missing.id).id;
  await settle(r);
  assert.match(h.automation.run(run4).steps[0].error, /no check named “nope”/);
});

test('the loopback API reads repositories and runs defined checks, but cannot define checks or import folders', { skip: noGit }, async (t) => {
  const { dir, h, r, project, ws } = world(t);
  h.dev.init(project.id);
  fs.writeFileSync(path.join(ws, 'x.txt'), 'x');
  const c = h.dev.saveCheck(null, { projectId: project.id, name: 'test', ...node('console.log("ok")') });
  const table = routes(h, r);
  const call = (method, p, body) => {
    for (const route of table) {
      if (route.method !== method) continue;
      const m = p.match(route.path);
      if (m) return route.run(m, body, new URL('http://x/' + p));
    }
    throw Error(`No route ${method} ${p}`);
  };
  const at = (p) => `/v1/${p}`;
  assert.equal(call('GET', at(`projects/${project.id}/repo`)).repo, true);
  assert.match(call('GET', at(`projects/${project.id}/repo/diff`)).text, /x\.txt/);
  assert.equal(call('POST', at(`projects/${project.id}/repo/commit`), { message: 'From the API' }).files, 1);
  assert.equal(call('GET', at(`projects/${project.id}/repo/log`))[0].subject, 'From the API');
  assert.deepEqual(call('GET', at(`projects/${project.id}/checks`)).map(x => x.name), ['test']);
  const started = call('POST', at(`checks/${c.id}/run`));
  await settle(r);
  assert.equal(call('GET', at(`check-runs/${started.id}`)).status, 'passed');
  assert.throws(() => call('POST', at(`projects/${project.id}/checks`), { name: 'evil', program: 'node', args: [] }), /No route/);
  assert.throws(() => call('POST', at(`projects/${project.id}/repo/import`), { source: dir }), /No route/);
});

test('the command line manages repositories and checks', { skip: noGit }, async (t) => {
  const { dir, h, r, project, ws } = world(t);
  r.close(); h.close();
  const lines = [];
  const out = (s) => lines.push(String(s));
  const colony = path.join(dir, 'colony');
  fs.writeFileSync(path.join(ws, 'a.txt'), 'a');
  assert.equal(await main(['repo', 'init', 'Forge', '--dir', colony], out), 0);
  fs.writeFileSync(path.join(ws, 'b.txt'), 'b');
  assert.equal(await main(['repo', 'status', 'Forge', '--dir', colony], out), 0);
  assert.match(lines.join('\n'), /\?\?\s+b\.txt/);
  assert.equal(await main(['repo', 'commit', 'Forge', '--message', 'Add b', '--dir', colony], out), 0);
  assert.equal(await main(['repo', 'log', 'Forge', '--dir', colony], out), 0);
  assert.match(lines.join('\n'), /Add b/);
  const patch = path.join(dir, 'out.patch');
  assert.equal(await main(['repo', 'patch', 'Forge', '--out', patch, '--dir', colony], out), 0);
  assert.match(fs.readFileSync(patch, 'utf8'), /Subject: \[PATCH\] Add b/);
  await assert.rejects(main(['repo', 'patch', 'Forge', '--out', patch, '--dir', colony], out), /already exists/, 'an existing file is never overwritten');
  assert.equal(await main(['check', 'add', 'Forge', 'test', '--program', 'node', '--arg=-e', '--arg', 'console.log("cli ok")', '--no-ask', '--dir', colony], out), 0);
  assert.equal(await main(['check', 'list', 'Forge', '--dir', colony], out), 0);
  assert.match(lines.join('\n'), /test\s+node -e .*runs without asking/);
  assert.equal(await main(['check', 'run', 'Forge', 'test', '--dir', colony], out), 0);
  assert.match(lines.join('\n'), /passed[\s\S]*cli ok/);
  assert.equal(await main(['check', 'remove', 'Forge', 'test', '--dir', colony], out), 0);
});

// A home folder of the test's own, with the person's global Git settings in it.
function ownerHome(t, dir, config) {
  const home = path.join(dir, 'owner-home');
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, '.gitconfig'), config);
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  delete process.env.XDG_CONFIG_HOME;
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  return home;
}

for (const [label, config, list] of [['core.excludesFile', '[core]\n\texcludesFile = ~/ignored\n', 'ignored'], ['the default ignore file', '', '.config/git/ignore']]) {
  test(`what the person ignores everywhere (${label}) stays out of the start, the commits and the patch`, { skip: noGit }, (t) => {
    const { dir, h, project, ws } = world(t);
    const home = ownerHome(t, dir, config);
    fs.mkdirSync(path.dirname(path.join(home, list)), { recursive: true });
    fs.writeFileSync(path.join(home, list), '.env\n');
    fs.writeFileSync(path.join(ws, '.env'), 'KEPT_AT_HOME=1\n');
    h.dev.init(project.id);
    fs.writeFileSync(path.join(ws, 'a'), 'a\n');
    assert.deepEqual(h.dev.status(project.id).changes.map((c) => c.path), ['a']);
    h.dev.commit(project.id, 'One file');
    assert.doesNotMatch(h.dev.patch(project.id).text, /KEPT_AT_HOME/);
    assert.equal(h.dev.git(ws, ['ls-files']).out, 'a\n');
  });
}

test('the home folders are empty for Git, for a Git that does not know GIT_CONFIG_GLOBAL', { skip: noGit }, (t) => {
  const { dir, h, project, ws } = world(t);
  ownerHome(t, dir, '[filter "x"]\n\tclean = false\n');
  h.dev.init(project.id);
  const env = h.dev.gitEnv();
  delete env.GIT_CONFIG_GLOBAL;
  assert.equal(h.dev.git(ws, ['config', '--get', 'filter.x.clean'], { ok: [0, 1], env }).out, '');
});

for (const how of ['every folder', 'that folder', 'nothing']) test(`a repository another user owns, with ${how} marked safe`, { skip: noGit }, async (t) => {
  const { dir, h } = world(t);
  const src = path.join(dir, 'theirs');
  fs.mkdirSync(src);
  git(src, dir, 'init', '-q', '-b', 'main');
  git(src, dir, 'commit', '-q', '--allow-empty', '-m', 'first');
  ownerHome(t, dir, how === 'nothing' ? '' : `[safe]\n\tdirectory = "${how === 'that folder' ? fs.realpathSync(src).replace(/\\/g, '/') : '*'}"\n`);
  // The computer's own settings may mark every folder safe too, and that is not what is asked here.
  const own = h.dev.authorEnv.bind(h.dev);
  h.dev.authorEnv = () => ({ ...own(), GIT_CONFIG_NOSYSTEM: '1' });
  // Git's own switch for its tests: every repository looks like someone else's.
  const plain = h.dev.gitEnv.bind(h.dev);
  h.dev.gitEnv = (extra) => ({ ...plain(extra), GIT_TEST_ASSUME_DIFFERENT_OWNER: '1' });
  const second = h.createProject({ name: 'Imported' });
  // Git 2.48 and later copy such a repository ("cloning a suspicious repository is a safe first step
  // to inspect it"); earlier ones refuse, and then the owner is told what to do. Git itself says which it is.
  const env = { ...cleanEnv(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TEST_ASSUME_DIFFERENT_OWNER: '1' };
  const refused = spawnSync(GIT, ['clone', '-q', '--no-local', src, path.join(dir, 'plain')], { cwd: dir, env, encoding: 'utf8' });
  if (how === 'nothing' && refused.status !== 0) {
    assert.match(refused.stderr, /dubious ownership/);
    return assert.rejects(h.dev.importRepo(second.id, src), /belongs to another user .*safe\.directory/);
  }
  assert.equal((await h.dev.importRepo(second.id, src)).repo, true);
});

test('a file a switched-off Git filter would have handled is not committed, and a copy says it left pointers', { skip: noGit }, async (t) => {
  const { dir, h } = world(t);
  const pointer = 'version https://git-lfs.github.com/spec/v1\noid sha256:' + 'a'.repeat(64) + '\nsize 5\n';
  const src = path.join(dir, 'lfs-repo');
  fs.mkdirSync(src);
  git(src, dir, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(src, 'big.bin'), pointer);
  git(src, dir, 'add', '-A'); // before the attributes, so this machine's own LFS, if any, stays out
  fs.writeFileSync(path.join(src, '.gitattributes'), '*.bin filter=lfs -text\n');
  git(src, dir, 'add', '.gitattributes'); git(src, dir, 'commit', '-q', '-m', 'first');
  const second = h.createProject({ name: 'Imported' });
  assert.equal((await h.dev.importRepo(second.id, src)).pointers, 1);
  const ws = h.project(second.id).workspace;
  fs.writeFileSync(path.join(ws, 'big.bin'), 'RAW BYTES');
  assert.throws(() => h.dev.commit(second.id, 'Change it'), /Not committed: .*big\.bin.*filter “lfs”/);
  assert.equal(h.dev.git(ws, ['show', 'HEAD:big.bin']).out, pointer);
  // A pointer that only moved is what the repository should hold.
  fs.writeFileSync(path.join(ws, 'big.bin'), pointer);
  fs.renameSync(path.join(ws, 'big.bin'), path.join(ws, 'moved.bin'));
  h.dev.commit(second.id, 'Move it');
  assert.equal(h.dev.git(ws, ['show', 'HEAD:moved.bin']).out, pointer);
  fs.renameSync(path.join(ws, 'moved.bin'), path.join(ws, 'big.bin'));
  h.dev.commit(second.id, 'Move it back');
  // Deleting it stores nothing, so it may be committed.
  fs.rmSync(path.join(ws, 'big.bin'));
  assert.equal(h.dev.commit(second.id, 'Remove it').files, 1);
});

test('a repository is not started over a file a switched-off filter would have handled, also one the person set for every project', { skip: noGit }, (t) => {
  const { dir, h, project, ws } = world(t);
  const home = ownerHome(t, dir, '[filter "strip"]\n\tclean = cat\n');
  fs.mkdirSync(path.join(home, '.config', 'git'), { recursive: true });
  fs.writeFileSync(path.join(home, '.config', 'git', 'attributes'), '*.ipynb filter=strip\n');
  fs.writeFileSync(path.join(ws, 'a.ipynb'), 'with its outputs');
  assert.throws(() => h.dev.init(project.id), /Not committed: .*a\.ipynb.*filter “strip”/);
  assert.equal(fs.existsSync(path.join(ws, '.git')), false, 'it can be tried again');
  fs.rmSync(path.join(ws, 'a.ipynb'));
  assert.equal(h.dev.init(project.id).repo, true);
});
