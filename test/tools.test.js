// fs.search, git.diff and tests.run through the broker.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Kernel } = require('../src/kernel/kernel');
const { testCommand } = require('../src/kernel/broker');

// Git must not see this repository's (or a hook's) environment.
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-t-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'a.js'), 'const needle = 1;\n// TODO: fix\n');
  fs.writeFileSync(path.join(proj, 'node_modules', 'x', 'b.js'), 'needle in deps');
  fs.writeFileSync(path.join(base, 'outside.txt'), 'needle outside');
  const k = new Kernel({ dataDir: path.join(base, 'data') });
  const p = k.addProject(proj);
  return { base, proj, k, ctx: { projectId: p.id }, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}

test('fs.search finds text inside the project only, skipping node_modules', async () => {
  const { k, ctx, done } = setup();
  const r = await k.broker.invoke(ctx, 'fs.search', { query: 'needle', path: '.' });
  assert.deepEqual(r.result.matches, [{ path: 'src/a.js', line: 1, text: 'const needle = 1;' }]);
  await assert.rejects(k.broker.invoke(ctx, 'fs.search', { query: 'needle', path: '..' }), /outside the project/);
  await assert.rejects(k.broker.invoke(ctx, 'fs.search', { query: '  ' }), /empty/);
  done();
});

test('git.diff shows uncommitted changes and reports non-repositories', async () => {
  const { k, ctx, proj, done } = setup();
  let r = await k.broker.invoke(ctx, 'git.diff', { path: '.' });
  assert.equal(r.result.isRepo, false);
  assert.ok(fs.realpathSync(proj).startsWith(fs.realpathSync(os.tmpdir())));
  const git = (...a) => execFileSync('git', a, { cwd: proj, env: cleanEnv, stdio: 'pipe' });
  git('init', '-q');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', 'src/a.js');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'init');
  fs.appendFileSync(path.join(proj, 'src', 'a.js'), 'const added = 2;\n');
  r = await k.broker.invoke(ctx, 'git.diff', { path: 'src' });
  assert.equal(r.result.isRepo, true);
  assert.match(r.result.diff, /\+const added = 2;/);
  done();
});

test('tests.run is refused at level 2, asks at level 3, and runs only after approval', async () => {
  const { k, ctx, proj, done } = setup();
  fs.writeFileSync(path.join(proj, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "console.log(\'all good\')"' } }));
  assert.equal(testCommand(proj), 'npm test');
  await assert.rejects(k.broker.invoke(ctx, 'tests.run', {}), /not allowed at autonomy level 2/);
  k.setSetting('autonomyLevel', 3);
  const r = await k.broker.invoke(ctx, 'tests.run', {});
  assert.equal(r.pending, true);
  assert.match(k.broker.listApprovals()[0].preview, /Run "npm test"/);
  const decided = await k.broker.decideApproval(r.approvalId, true);
  assert.equal(decided.result.passed, true, decided.result.output);
  assert.match(decided.result.output, /all good/);
  done();
});

test('testCommand detects only fixed markers', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-c-'));
  assert.equal(testCommand(dir), null);
  fs.writeFileSync(path.join(dir, 'package.json'), '{"scripts":{}}');
  assert.equal(testCommand(dir), null);
  fs.writeFileSync(path.join(dir, 'Cargo.toml'), '');
  assert.equal(testCommand(dir), 'cargo test');
  fs.rmSync(dir, { recursive: true, force: true });
});
