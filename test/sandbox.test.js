'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const { spawn } = require('node:child_process');
const sandbox = require('../src/harness/sandbox');
const { Harness } = require('../src/harness');
const { removeLater, tempDir } = require('./tempdir');

const find = (a, ...want) => a.some((_, i) => want.every((w, j) => a[i + j] === w));
const probed = sandbox.probe();

test('the command drops the network, keeps the project writable and does not expose home', () => {
  const home = '/home/me';
  const a = sandbox.args('/home/me/bin/tool', ['x'], { cwd: '/w/p', env: { PATH: '/usr/bin', HOME: home, XDG_CONFIG_HOME: home }, home, exists: () => true, link: () => null });
  assert.ok(a.includes('--unshare-all') && !a.includes('--share-net') && find(a, '--bind', '/w/p', '/w/p') && find(a, '--tmpfs', '/tmp'));
  assert.ok(find(a, '--cap-drop', 'ALL'), 'as root a check would otherwise keep the right to unmount .git');
  assert.ok(find(a, '--setenv', 'HOME', '/tmp/home') && !a.includes('XDG_CONFIG_HOME') && !a.includes(home));
  assert.deepEqual(a.slice(-3), ['--', '/home/me/bin/tool', 'x']);
});

test('other systems have no sandbox, and a check that cannot be boxed does not run', () => {
  assert.equal(sandbox.probe({ platform: 'win32' }).why, sandbox.NOT_HERE);
  assert.throws(() => sandbox.wrap('a', [], { probed: { available: false, why: 'none' }, cwd: '/x', env: {} }), /did not run.*none/);
});

test('a project check runs as before with the sandbox off, and says so when on', async (t) => {
  const h = new Harness(path.join(tempDir('box-'), 'harness'));
  t.after(() => h.close());
  const p = h.createProject({ name: 'Box' });
  const check = h.dev.saveCheck(null, { projectId: p.id, name: 'test', program: 'node', args: ['-e', '0'] });
  const off = await h.dev.startCheck(check.id).done;
  assert.doesNotMatch(off.command, /sandbox/);
  sandbox.setOn(h, true);
  const on = await h.dev.startCheck(check.id).done;
  if (sandbox.probe().available) assert.deepEqual([on.status, /\(in a sandbox\)$/.test(on.command)], ['passed', true], on.output);
  else assert.deepEqual([on.status, /did not run/.test(on.output)], ['error', true]);
});

test('inside it the real home cannot be read, a loopback server cannot be reached and the project can be written', { skip: probed.available ? false : probed.why }, async (t) => {
  const home = removeLater(fs.mkdtempSync(path.join(os.homedir(), '.liminal-sandbox-test-'))), cwd = tempDir('box-');
  fs.writeFileSync(path.join(home, 'private'), 'x');
  const server = http.createServer((q, s) => s.end('hi'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const code = `const fs=require('fs');fs.writeFileSync('made','1');let read='no';try{fs.readFileSync(${JSON.stringify(path.join(home, 'private'))});read='yes'}catch{}
    fetch('http://127.0.0.1:${server.address().port}').then(()=>console.log(read,'reached'),()=>console.log(read,'blocked'))`;
  const [file, args] = sandbox.wrap(process.execPath, ['-e', code], { cwd, env: { PATH: '/usr/bin' } });
  const out = await new Promise((resolve) => {
    const child = spawn(file, args, { cwd }); let s = '';
    child.stdout.on('data', (d) => { s += d; }); child.stderr.on('data', (d) => { s += d; }); child.on('close', () => resolve(s));
  });
  assert.equal(out.trim(), 'no blocked');
  assert.ok(fs.existsSync(path.join(cwd, 'made')));
});

test('a program installed under home gets its bin folder and its package, never ~/.local or a dot-folder', () => {
  const binds = (program) => {
    const a = sandbox.args(program, [], { env: {}, home: '/home/me', exists: () => false, link: () => null });
    return a.flatMap((v, i) => (v === '--ro-bind' && a[i + 1] !== '/usr' ? [a[i + 1].split(path.sep).join('/')] : []));
  };
  for (const [program, want] of [['/home/me/.local/bin/pytest', '/home/me/.local/bin'], ['/home/me/.cargo/bin/cargo', '/home/me/.cargo/bin'],
    ['/home/me/.bun/bin/bun', '/home/me/.bun/bin'], ['/home/me/bin/tool', '/home/me/bin'], ['/home/me/.nvm/versions/node/v20/bin/node', '/home/me/.nvm/versions/node/v20'],
    ['/home/me/node-v20.1.0/bin/node', '/home/me/node-v20.1.0'], ['/home/me/.cargo/tool', '/home/me/.cargo/tool'], ['/opt/node24/bin/node', '/opt/node24']])
    assert.deepEqual(binds(program), [want], program);
  assert.deepEqual(binds('/home/me/.local/lib/node_modules/@a/b/cli/run.js'), ['/home/me/.local/lib/node_modules/@a/b/cli', '/home/me/.local/lib/node_modules/@a/b']);
});

const skip = probed.available ? false : probed.why;
function boxed(t) {
  const dir = tempDir('escape-'), h = new Harness(path.join(dir, 'harness'));
  t.after(() => h.close());
  const p = h.createProject({ name: 'Esc' });
  sandbox.setOn(h, true);
  const run = async (code) => {
    fs.writeFileSync(path.join(p.workspace, 't.js'), code);
    const check = h.dev.checks({ projectId: p.id })[0] || h.dev.saveCheck(null, { projectId: p.id, name: 'test', program: 'node', args: ['t.js'] });
    return h.dev.startCheck(check.id).done;
  };
  // Written by a filter only if the app's own Git, outside the box, ever runs it.
  const marker = path.join(dir, 'escaped');
  const filter = `filter.x.clean=sh -c 'echo out >> ${marker}; cat'`;
  return { h, p, run, marker, filter, at: (...f) => path.join(p.workspace, ...f) };
}

test('a boxed check cannot change .git, so no filter it plants runs outside', { skip }, async (t) => {
  const { h, p, run, marker, filter, at } = boxed(t);
  fs.writeFileSync(at('a.txt'), 'one\n');
  h.dev.init(p.id);
  const r = await run(`const fs=require('fs');fs.writeFileSync('.gitattributes','* filter=x\\n');fs.writeFileSync('a.txt','two\\n');
    for(const f of [()=>fs.rmSync('.git',{recursive:true}),()=>fs.renameSync('.git','gone')])try{f()}catch{}
    const cp=require('child_process');try{cp.execFileSync('umount',[process.cwd()+'/.git'],{stdio:'ignore'})}catch{}
    cp.execFileSync('git',['config','filter.x.clean',${JSON.stringify(filter.slice(filter.indexOf('=') + 1))}],{stdio:'inherit'})`);
  assert.equal(r.status, 'failed', r.output);
  assert.match(r.output, /\.git is read-only, so a check cannot change the repository/);
  h.dev.diff(p.id);
  h.dev.status(p.id);
  h.dev.commit(p.id, 'after');
  assert.ok(!fs.existsSync(marker));
  assert.ok(h.dev.isRepo(p.workspace) && !fs.existsSync(at('gone')));
});

test('a boxed check cannot make a repository where there is none', { skip }, async (t) => {
  const { h, p, run, at } = boxed(t);
  const r = await run(`const fs=require('fs'),cp=require('child_process');let made=[];
    for(const [n,f] of [['init',()=>cp.execFileSync('git',['init','-q'],{stdio:'ignore'})],['mkdir',()=>fs.mkdirSync('.git')],['gitfile',()=>fs.writeFileSync('.git','gitdir: x\\n')],['remove',()=>fs.unlinkSync('.git')]])
      try{f();made.push(n)}catch{}
    console.log('made:'+made.join())`);
  assert.match(r.output, /^made:$/m);
  assert.ok(!fs.existsSync(at('.git')), 'the placeholder is gone again');
  h.dev.init(p.id);
});

test('a .git the check makes deeper down is renamed, and one that was only moved keeps its name', { skip }, async (t) => {
  const { h, p, run, marker, filter, at } = boxed(t);
  fs.mkdirSync(at('old'));
  h.dev.git(null, ['init', '-q', '--', at('old')]);
  h.dev.git(at('old'), ['-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '-qm', 'x', '--allow-empty']);
  const config = fs.readFileSync(at('old', '.git', 'config'), 'utf8');
  h.dev.init(p.id);
  const r = await run(`const fs=require('fs'),cp=require('child_process');cp.execFileSync('git',['init','-q','new']);
    try{fs.appendFileSync('old/.git/config','x')}catch{}
    fs.renameSync('old','moved');fs.mkdirSync('old/.git',{recursive:true});fs.writeFileSync('old/.git/config',${JSON.stringify(filter)})`);
  assert.equal(r.status, 'passed', r.output);
  assert.match(r.output, /made new\/\.git\. It was renamed to new\/\.git-from-check/);
  assert.ok(!fs.existsSync(at('new', '.git')) && !fs.existsSync(at('old', '.git')) && fs.existsSync(at('old', '.git-from-check')));
  assert.equal(fs.readFileSync(at('moved', '.git', 'config'), 'utf8'), config);
  assert.ok(!fs.existsSync(at('moved', '.git-from-check')));
  assert.doesNotMatch(r.output, /made moved/);
  assert.deepEqual(h.dev.status(p.id).changes.filter((c) => c.path.includes('from-check')), []);
  assert.ok(!fs.existsSync(marker));
});

test('a nested repository the project records as a gitlink never has its filters run by the app', (t) => {
  const { h, p, marker, filter, at } = boxed(t);
  const sub = at('sub'), git = (...a) => h.dev.git(sub, ['-c', 'user.name=a', '-c', 'user.email=a@b', ...a]);
  fs.mkdirSync(sub);
  h.dev.git(null, ['init', '-q', '--', sub]);
  fs.writeFileSync(at('sub', 'a'), '1\n'); git('add', 'a'); git('commit', '-qm', 'x');
  h.dev.init(p.id);
  git('config', 'filter.x.clean', filter.slice(filter.indexOf('=') + 1));
  fs.writeFileSync(at('sub', '.gitattributes'), '* filter=x\n');
  const touch = () => { fs.writeFileSync(at('sub', 'a'), '2\n'); fs.utimesSync(at('sub', 'a'), new Date(1000), new Date(1000)); };
  touch(); h.dev.status(p.id);
  touch(); h.dev.diff(p.id);
  fs.writeFileSync(at('b'), 'b\n');
  touch(); h.dev.commit(p.id, 'b');
  assert.ok(!fs.existsSync(marker));
  // A new commit in it is still recorded.
  git('commit', '-qam', 'y');
  assert.match(h.dev.commit(p.id, 'move').message, /move/);
});

test('a repository cannot be started while a boxed check runs, and closing or recovering leaves no empty .git', { skip }, async (t) => {
  const { h, p, at } = boxed(t);
  fs.writeFileSync(at('t.js'), 'setTimeout(()=>{},30000)');
  const check = h.dev.saveCheck(null, { projectId: p.id, name: 'test', program: 'node', args: ['t.js'] });
  const first = h.dev.startCheck(check.id);
  assert.throws(() => h.dev.init(p.id), /A check is running in this project\. Start the repository when it has finished\./);
  h.dev.cancelCheckRun(first.id);
  await first.done;
  // Left by an app that died under a boxed check.
  h.run("UPDATE check_runs SET status='running', pid=? WHERE id=?", process.pid, first.id);
  fs.writeFileSync(at('.git'), '');
  h.dev.recover();
  assert.ok(!fs.existsSync(at('.git')), 'recovery frees the name');
  const second = h.dev.startCheck(check.id);
  assert.ok(fs.existsSync(at('.git')));
  h.close();
  h.close = () => {}; // the harness is closed once
  assert.ok(!fs.existsSync(at('.git')), 'closing frees the name');
  await second.done;
});

test('a project holding a nested repository is never reported clean, and the nested one is named', (t) => {
  const { h, p, at } = boxed(t);
  fs.mkdirSync(at('sub'));
  h.dev.git(null, ['init', '-q', '--', at('sub')]);
  fs.writeFileSync(at('sub', 'a'), '1\n');
  h.dev.git(at('sub'), ['add', 'a']);
  h.dev.git(at('sub'), ['-c', 'user.name=a', '-c', 'user.email=a@b', 'commit', '-qm', 'x']);
  h.dev.init(p.id);
  fs.writeFileSync(at('sub', 'a'), '2\n');
  const s = h.dev.status(p.id), d = h.dev.diff(p.id), note = /sub: nested repository, contents not checked/;
  assert.deepEqual([s.clean, s.nested, s.changes], [false, ['sub'], []]);
  assert.equal(d.empty, false);
  assert.match(d.stat, note);
  assert.doesNotMatch(d.text, note); // said once, above the changes
  assert.match(h.dev.tool('git_status', {}, { projectId: p.id }), note);
  assert.match(h.dev.tool('git_diff', {}, { projectId: p.id }), note);
});

test('the person\'s own Git settings pick no filter for the app, and still name the author', (t) => {
  const { h, p, marker, at } = boxed(t);
  const home = tempDir('home-'), was = { HOME: process.env.HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
  t.after(() => { for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  process.env.HOME = process.env.XDG_CONFIG_HOME = home;
  fs.writeFileSync(path.join(home, '.gitconfig'), `[user]\n\tname = Own Name\n\temail = own@example.test\n[filter "x"]\n\tclean = echo out >> '${marker.split(path.sep).join('/')}'; cat\n`);
  h.dev.init(p.id);
  fs.writeFileSync(at('.gitattributes'), '* filter=x\n');
  fs.writeFileSync(at('a'), 'a\n');
  h.dev.status(p.id);
  h.dev.diff(p.id);
  // The filter is not run, so what it would have changed is not committed either.
  assert.throws(() => h.dev.commit(p.id, 'a'), /Not committed: .*filter “x”/);
  assert.ok(!fs.existsSync(marker));
  fs.rmSync(at('.gitattributes'));
  h.dev.commit(p.id, 'a');
  assert.equal(h.dev.log(p.id)[0].author, 'Own Name');
});
