'use strict';
// World backup version 3: one file holding the databases, the samples and the project files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { PassThrough } = require('node:stream');
const { Multiverse } = require('../src/core/multiverse');
const { exportWorld, inspectWorld, restoreWorld, exportBackup, FILES_NOTE } = require('../src/core/backup');
const { writeVault, readVault, CHANGED, DAMAGED } = require('../src/core/vault');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { tempDir } = require('./tempdir');

const PASS = 'correct horse battery';
const BINARY = Buffer.from(Array.from({ length: 3000 }, (_, i) => i % 256));

function setup(t) {
  const parent = fs.realpathSync(tempDir('liminal-backup-file-'));
  const worlds = new Multiverse(path.join(parent, 'source'));
  const closers = [];
  t.after(() => { for (const c of closers.reverse()) c(); worlds.close(); });
  const mall = worlds.active;
  mall.claim('single');
  const harness = new Harness(path.join(mall.root, 'harness'));
  closers.push(() => harness.close());
  const project = harness.createProject({ name: 'Garden' });
  const put = (rel, data, root = project.workspace) => {
    const file = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return file;
  };
  put('a/b/c.txt', 'nested');
  put('pixels.bin', BINARY);
  put('empty.txt', '');
  put('überblick 日本.md', 'non-ASCII');
  return { parent, mall, harness, project, put, closers, file: path.join(parent, 'w.liminalbackup') };
}
const tree = (root, rel = '') => fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? tree(root, path.join(rel, e.name)) : [[path.join(rel, e.name).split(path.sep).join('/').normalize('NFC'), fs.readFileSync(path.join(root, rel, e.name)).toString('base64')]]).sort();
const restoredFiles = (folder, project) => path.join(folder, 'harness', 'workspaces', project.folder);

for (const passphrase of [null, PASS]) {
  test(`a ${passphrase ? 'sealed' : 'plain'} backup gives every project file back byte for byte`, async (t) => {
    const w = setup(t);
    const made = await exportWorld(w.mall, w.file, { passphrase, label: 'Night Shift' });
    assert.equal(made.bytes, fs.statSync(w.file).size);
    assert.deepEqual(made.projects, [{ name: 'Garden', folder: 'garden', files: 4, bytes: 3015 }]);
    assert.equal(made.note, FILES_NOTE);
    const seen = await inspectWorld(w.file, { passphrase });
    assert.equal(seen.world, 'Night Shift');
    assert.equal(seen.sealed, !!passphrase);
    assert.equal(seen.counts.projects, 1);
    assert.deepEqual(seen.projects, made.projects);
    const out = path.join(w.parent, 'restored');
    await restoreWorld(w.file, out, { passphrase });
    assert.deepEqual(tree(restoredFiles(out, w.project)), tree(w.project.workspace));
    const restored = new Multiverse(out);
    try {
      assert.equal(restored.active.isPaused(), true);
      assert.equal(restored.active.summary().projects.length, 1);
    } finally { restored.close(); }
    await assert.rejects(restoreWorld(w.file, out, { passphrase }), { code: 'EEXIST' });
    assert.deepEqual(tree(restoredFiles(out, w.project)), tree(w.project.workspace), 'an existing folder is left alone');
  });
}
test('links, repository folders, unwritable names, case collisions and large files are left out and counted', async (t) => {
  const w = setup(t), outside = w.put('secret.txt', 'outside', w.parent);
  w.put('.git/config', 'repo');
  w.put('sub/.GIT/HEAD', 'repo');
  // Not beside a .git: Windows gives that one the short name git~1, so the two would be one folder.
  w.put('short/git~1/HEAD', 'repo');
  w.put('sub/.g\u200cit/HEAD', 'repo');
  w.put('large.iso', Buffer.alloc(5000));
  let links = 0, names = 0;
  const link = (make) => { try { make(); links++; } catch (e) { if (e.code !== 'EPERM') throw e; } };
  link(() => fs.symlinkSync(outside, path.join(w.project.workspace, 'soft')));
  link(() => fs.linkSync(outside, path.join(w.project.workspace, 'hard')));
  if (process.platform !== 'win32') for (const name of ['con.txt', 'dot.', 'what?']) { w.put(name, 'x'); names++; }
  w.put('Case.txt', 'first');
  w.put('case.txt', 'second');
  // Only a disk that tells the two apart can hold both.
  if (fs.readdirSync(w.project.workspace).filter((n) => /^case\.txt$/i.test(n)).length === 2) names++;
  const made = await exportWorld(w.mall, w.file, { fileLimit: 4000 });
  assert.equal(made.left.links, links);
  assert.equal(made.left.repositories, 4);
  assert.equal(made.left.names, names);
  assert.deepEqual(made.left.tooBig, [{ project: 'Garden', path: 'large.iso', size: 5000 }]);
  assert.deepEqual((await inspectWorld(w.file)).left, made.left);
  const vault = await readVault(w.file);
  await vault.close();
  assert.deepEqual(vault.entries.map((e) => e.name).filter((n) => n.startsWith('harness/workspaces/') && /git|soft|hard|large|secret/i.test(n)), []);
});
test('a file that keeps changing is read twice, then left out and named', async (t) => {
  const w = setup(t);
  let reads = 0, once = false;
  const made = await exportWorld(w.mall, w.file, { afterRead: (file) => {
    if (file.endsWith('pixels.bin')) { reads++; fs.appendFileSync(file, 'more'); }
    if (file.endsWith('c.txt') && !once) { once = true; fs.appendFileSync(file, '!'); }
  } });
  assert.equal(reads, 2);
  assert.deepEqual(made.left.changed, [{ project: 'Garden', path: 'pixels.bin' }]);
  const out = path.join(w.parent, 'restored');
  await restoreWorld(w.file, out);
  assert.equal(fs.readFileSync(path.join(restoredFiles(out, w.project), 'a', 'b', 'c.txt'), 'utf8'), 'nested!');
  assert.equal(fs.existsSync(path.join(restoredFiles(out, w.project), 'pixels.bin')), false);
});
test('a changed byte is refused and nothing is written', async (t) => {
  const w = setup(t);
  await exportWorld(w.mall, w.file, { passphrase: PASS });
  for (const passphrase of [PASS, 'not the passphrase']) {
    const bytes = fs.readFileSync(w.file);
    if (passphrase === PASS) { bytes[bytes.length - 40] ^= 1; fs.writeFileSync(w.file, bytes); }
    const out = path.join(w.parent, 'refused');
    await assert.rejects(restoreWorld(w.file, out, { passphrase }), { message: CHANGED });
    assert.equal(fs.existsSync(out), false);
  }
});
test('entries a backup of this app could not hold are refused', async (t) => {
  const w = setup(t);
  await exportWorld(w.mall, w.file);
  const vault = await readVault(w.file);
  const entries = [];
  for (const e of vault.entries) { const data = await vault.extract(e.name); entries.push({ name: e.name, size: e.size, open: () => data }); }
  await vault.close();
  const extra = (name) => ({ name, size: 1, open: () => Buffer.from('x') });
  const cases = [['harness/workspaces/garden/.git/config'], ['harness/workspaces/garden/con'], ['harness/workspaces/other/a'],
    ['harness/workspaces/garden/A/z'], ['harness/workspaces/garden/pixels.bin/z'], ['stray.db']];
  for (const [i, [name]] of cases.entries()) {
    const crafted = path.join(w.parent, 'crafted' + i), out = path.join(w.parent, 'out' + i);
    await writeVault(crafted, [...entries, extra(name)]);
    await assert.rejects(restoreWorld(crafted, out), /entry path|belongs to no project/, name);
    assert.equal(fs.existsSync(out), false);
  }
});
test('there must be room: the limit and the disk are both checked before writing', async (t) => {
  const w = setup(t);
  await assert.rejects(exportWorld(w.mall, w.file, { limitBytes: 1000 }), /needs about \d+ MB.*at most/);
  await assert.rejects(exportWorld(w.mall, w.file, { statfs: () => ({ bavail: 200 * 256, bsize: 4096 }), databaseLimit: 1e9, fileLimit: 1e9, limitBytes: 1e12,
    label: 'x', passphrase: null, afterRead: () => assert.fail('nothing is read') }), /needs about \d+ MB( with its temporary copy)?, and that disk has 0 MB free.*200 MB is always left free/);
  await assert.rejects(exportWorld(w.mall, w.file, { databaseLimit: 1000 }), /The database mall\.db is \d+ MB.*at most \d+ MB/);
  assert.equal(fs.existsSync(w.file), false);
});
test('a harness database over the old 64 MB wall is backed up', async (t) => {
  const w = setup(t);
  const insert = w.harness.db.prepare("INSERT INTO events(at,type,agent_id,task_id,data) VALUES(1,'x',NULL,NULL,?)");
  const data = 'y'.repeat(1024 * 1024);
  for (let i = 0; i < 66; i++) insert.run(data);
  assert.throws(() => exportBackup(w.mall, w.parent), /backup file|size limit/);
  const made = await exportWorld(w.mall, w.file);
  assert.ok(made.bytes > 66 * 1024 * 1024);
});
test('a restored world starts nothing, even when a schedule is due and a file appears', async (t) => {
  const w = setup(t);
  const agent = w.harness.createAgent({ name: 'Writer', provider: { kind: 'scripted', script: [{ say: 'done' }] } });
  const flow = w.harness.automation.fromTemplate({ templateId: 'daily-digest', projectId: w.project.id, agentId: agent.id });
  w.harness.run('UPDATE workflows SET enabled=1, next_run_at=1 WHERE id=?', flow.id);
  await exportWorld(w.mall, w.file);
  const out = path.join(w.parent, 'restored');
  await restoreWorld(w.file, out);
  const harness = new Harness(path.join(out, 'harness'));
  const runner = new Runner(harness);
  w.closers.push(() => { runner.close(); harness.close(); });
  runner.start();
  fs.writeFileSync(path.join(restoredFiles(out, w.project), 'arrived.txt'), 'new');
  runner.schedule();
  await runner.idle();
  assert.equal(harness.get('SELECT enabled FROM workflows').enabled, 0);
  assert.equal(harness.get('SELECT COUNT(*) AS n FROM workflow_runs').n, 0);
  assert.equal(harness.get('SELECT COUNT(*) AS n FROM tasks').n, 0);
});
test('the restore script takes a version 3 file, with the passphrase from the environment only', async (t) => {
  const w = setup(t);
  await exportWorld(w.mall, w.file, { passphrase: PASS });
  const script = path.resolve(__dirname, '../scripts/restore-backup.js');
  const run = (args, env) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 60000, env: { ...process.env, LIMINAL_BACKUP_PASSPHRASE: env } });
  const out = path.join(w.parent, 'restored');
  assert.match(run([w.file, out], '').stderr, /sealed/);
  assert.match(run([w.file, out, PASS], '').stderr, /Usage/);
  assert.equal(fs.existsSync(out), false);
  const ok = run([w.file, out], PASS);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /Restored and verified/);
  assert.ok(ok.stdout.includes(FILES_NOTE));
  assert.equal(ok.stdout.includes(PASS), false);
  assert.ok(fs.readFileSync(path.join(restoredFiles(out, w.project), 'pixels.bin')).equals(BINARY));
});
test('a restore stopped before the world is disarmed leaves nothing at the destination, and its staging is swept a day later', async (t) => {
  const w = setup(t);
  await exportWorld(w.mall, w.file);
  const out = path.join(w.parent, 'restored');
  // The first sample is written after every database and before settle(), so exiting there is a crash in between.
  const code = `const fs=require('node:fs'),open=fs.promises.open;
    fs.promises.open=(file,...rest)=>String(file).endsWith('README.md')?process.exit(7):open(file,...rest);
    require(process.argv[1]).restoreWorld(process.argv[2],process.argv[3]);`;
  const child = spawnSync(process.execPath, ['-e', code, path.resolve(__dirname, '../src/core/backup.js'), w.file, out], { encoding: 'utf8', timeout: 60000 });
  assert.equal(child.status, 7, child.stderr);
  assert.equal(fs.existsSync(out), false);
  const staging = () => fs.readdirSync(w.parent).filter((n) => n.startsWith('.restoring-'));
  const [left] = staging();
  assert.ok(left);
  // Only a folder this code marked is ever swept, however old.
  const foreign = path.join(w.parent, '.restoring-0123456789abcdef');
  fs.mkdirSync(foreign);
  await restoreWorld(w.file, out);
  assert.deepEqual(staging().sort(), [left, path.basename(foreign)].sort(), 'a young one is left alone');
  const old = new Date(Date.now() - 2 * 86400000);
  fs.utimesSync(path.join(w.parent, left, '.liminal-restore'), old, old);
  await restoreWorld(w.file, out + '-again');
  assert.deepEqual(staging(), [path.basename(foreign)]);
  assert.equal(fs.existsSync(path.join(out, '.liminal-restore')), false);
});
test('a file that grows while the backup is written cannot take the reserved room', async (t) => {
  const w = setup(t);
  let grown = false;
  const statfs = () => ({ bavail: 200 * 1048576 + 3 * 1048576, bsize: 1 });
  await assert.rejects(exportWorld(w.mall, w.file, { statfs, afterRead: (file) => {
    if (!grown && file.endsWith('c.txt')) { grown = true; fs.appendFileSync(path.join(w.project.workspace, 'pixels.bin'), Buffer.alloc(5 * 1048576)); }
  } }), /needs about \d+ MB( with its temporary copy)?, and that disk has 3 MB free/);
  assert.equal(grown, true);
  assert.deepEqual(fs.readdirSync(w.parent).filter((n) => n !== 'source'), []);
});
test('a folder that cannot be read or has gone, and a file that cannot be read, are named and the rest is backed up', async (t) => {
  const w = setup(t);
  w.put('locked/a.txt', 'a');
  w.put('gone/b.txt', 'b');
  w.put('busy.txt', 'busy');
  const fail = (code) => { throw Object.assign(Error(code + ': ' + w.parent), { code }); };
  const list = fs.readdirSync, open = fs.promises.open;
  t.mock.method(fs, 'readdirSync', (dir, ...rest) => (path.basename(String(dir)) === 'locked' ? fail('EACCES')
    : path.basename(String(dir)) === 'gone' ? fail('ENOENT') : list(dir, ...rest)));
  t.mock.method(fs.promises, 'open', async (file, ...rest) => (path.basename(String(file)) === 'busy.txt' ? fail('EBUSY') : open(file, ...rest)));
  const made = await exportWorld(w.mall, w.file);
  assert.deepEqual(made.left.unreadable, [{ project: 'Garden', path: 'locked' }, { project: 'Garden', path: 'busy.txt' }]);
  assert.deepEqual(made.left.changed, [{ project: 'Garden', path: 'gone' }]);
  assert.equal(made.projects[0].files, 4);
  t.mock.restoreAll();
  assert.deepEqual((await inspectWorld(w.file)).left, made.left);
});
test('an unsealed file put in place of a sealed one is refused, and the script says when a file was not sealed', async (t) => {
  const w = setup(t);
  await exportWorld(w.mall, w.file);
  const out = path.join(w.parent, 'restored');
  await assert.rejects(inspectWorld(w.file, { passphrase: PASS }), { message: CHANGED });
  await assert.rejects(restoreWorld(w.file, out, { passphrase: PASS }), { message: CHANGED });
  const script = path.resolve(__dirname, '../scripts/restore-backup.js');
  const run = (env) => spawnSync(process.execPath, [script, w.file, out], { encoding: 'utf8', timeout: 60000, env: { ...process.env, LIMINAL_BACKUP_PASSPHRASE: env } });
  const refused = run(PASS);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /not sealed/);
  assert.equal(fs.existsSync(out), false);
  assert.match(run('').stdout, /was not sealed/);
});
test('end of input at the passphrase prompt is a cancellation, not success', async () => {
  const { ask } = require('../scripts/restore-backup');
  const input = new PassThrough(), prompt = new PassThrough();
  const answer = ask(input, prompt);
  input.end();
  const late = new Promise((resolve) => setTimeout(resolve, 2000, 'never settled').unref());
  await assert.rejects(Promise.race([answer, late]), /Cancelled\. Nothing was restored\./);
});
test('a hostile made or app inside the file does not reach the preview unchecked', async (t) => {
  const w = setup(t);
  await exportWorld(w.mall, w.file);
  const vault = await readVault(w.file);
  const entries = [];
  for (const e of vault.entries) { const data = await vault.extract(e.name); entries.push({ name: e.name, size: e.size, open: () => data }); }
  await vault.close();
  // Serialised once for the header and again for the summary inside, which is the one that is preferred.
  const twice = (first, then) => { let n = 0; return { toJSON: () => (n++ ? then : first) }; };
  const crafted = path.join(w.parent, 'crafted');
  await writeVault(crafted, entries, { meta: { made: twice('then', { evil: 1 }), app: twice('1', 'x'.repeat(100000)) } });
  const seen = await inspectWorld(crafted);
  assert.equal(seen.made, null);
  assert.equal(seen.app, 'x'.repeat(40));
});
test('names that only look alike are both kept, and a name left out is named', async (t) => {
  const w = setup(t);
  w.put('i.md', 'dotted');
  w.put('\u0131.md', 'dotless');
  w.put('Maße.txt', 'sharp');
  w.put('Masse.txt', 'double');
  const odd = process.platform === 'win32' ? [] : Array.from({ length: 55 }, (_, i) => 'what' + String(i).padStart(2, '0') + '?');
  for (const name of odd) w.put(name, 'x');
  const both = fs.readdirSync(w.project.workspace).filter((n) => /^Ma(ß|ss)e/.test(n)).length === 2;
  const made = await exportWorld(w.mall, w.file);
  const vault = await readVault(w.file);
  await vault.close();
  const names = vault.entries.map((e) => e.name);
  assert.ok(names.includes('harness/workspaces/garden/i.md') && names.includes('harness/workspaces/garden/\u0131.md'));
  assert.equal(made.left.names, odd.length + (both ? 1 : 0));
  assert.equal(made.left.named.length, Math.min(50, made.left.names));
  if (both) assert.ok([...made.left.named, ...names.map((n) => ({ path: n }))].some((r) => r.path === 'Maße.txt'));
  if (both && !odd.length) assert.equal(made.left.named[0].project, 'Garden');
  assert.deepEqual((await inspectWorld(w.file)).left.named, made.left.named);
});
test('a file the owner may run is restored so, and only that bit is kept', { skip: process.platform === 'win32' }, async (t) => {
  const w = setup(t);
  fs.chmodSync(w.put('run.sh', 'echo'), 0o755);
  await exportWorld(w.mall, w.file);
  const out = path.join(w.parent, 'restored');
  await restoreWorld(w.file, out);
  assert.equal(fs.statSync(path.join(restoredFiles(out, w.project), 'run.sh')).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(restoredFiles(out, w.project), 'pixels.bin')).mode & 0o111, 0);
});
test('a stopped backup leaves no file, wherever it was stopped', async (t) => {
  const w = setup(t);
  w.put('big.bin', Buffer.alloc(3 * 1048576));
  for (const stop of ['reading', 'writing']) {
    const control = new AbortController();
    await assert.rejects(exportWorld(w.mall, w.file, { signal: control.signal,
      ...(stop === 'reading' ? { afterRead: () => control.abort() } : { onProgress: () => control.abort() }) }), { name: 'AbortError' });
    assert.deepEqual(fs.readdirSync(w.parent).filter((n) => n !== 'source'), [], stop);
  }
});
test('progress is told in bytes, at most ten times a second', async (t) => {
  const w = setup(t);
  for (let i = 0; i < 40; i++) w.put('many/' + i, 'x'.repeat(100));
  const told = [], started = performance.now();
  await exportWorld(w.mall, w.file, { onProgress: (p) => told.push(p) });
  assert.ok(told.length >= 1 && told.length <= Math.floor((performance.now() - started) / 100) + 1, String(told.length));
  for (const p of told) assert.ok(Number.isSafeInteger(p.bytes) && p.bytes > 0 && p.bytes <= p.total);
});

test('the temporary copy of a large file counts against the room when it shares the disk', async (t) => {
  const w = setup(t);
  w.put('media.bin', Buffer.alloc(40 * 1048576));
  const statfs = () => ({ bavail: 200 * 1048576 + 50 * 1048576, bsize: 1 });
  await assert.rejects(exportWorld(w.mall, w.file, { statfs }), /needs about \d+ MB with its temporary copy, and that disk has 50 MB free/);
  assert.deepEqual(fs.readdirSync(w.parent).filter((n) => n !== 'source'), []);
});
test('the copies the check extracts count against the room when they share the disk', async (t) => {
  const w = setup(t);
  w.harness.run('CREATE TABLE filler(x)');
  w.harness.run('INSERT INTO filler VALUES(zeroblob(?))', 40 * 1048576);
  const statfs = () => ({ bavail: 200 * 1048576 + 60 * 1048576, bsize: 1 });
  await assert.rejects(exportWorld(w.mall, w.file, { statfs }), /with its temporary copy, and that disk has 60 MB free/);
});

test('a stop while the backup is written ends the writing', async (t) => {
  const w = setup(t), control = new AbortController();
  // Each look at the clock is a second on, so that every piece written is reported.
  let now = 0, told = 0;
  t.mock.method(performance, 'now', () => (now += 1000));
  await assert.rejects(exportWorld(w.mall, w.file, { signal: control.signal, onProgress: () => { told++; control.abort(); } }), { name: 'AbortError' });
  assert.equal(told, 1);
});
test('the restore script treats a backup folder as not sealed, and a folder restore stopped halfway leaves nothing', (t) => {
  const w = setup(t), folder = exportBackup(w.mall, w.parent).folder, out = path.join(w.parent, 'restored');
  const script = path.resolve(__dirname, '../scripts/restore-backup.js');
  const run = (target, env) => spawnSync(process.execPath, [script, folder, target], { env: { ...process.env, LIMINAL_BACKUP_PASSPHRASE: '', ...env }, encoding: 'utf8', timeout: 60000 });
  const refused = run(out, { LIMINAL_BACKUP_PASSPHRASE: PASS });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /It is not sealed/);
  assert.equal(fs.existsSync(out), false);
  const ok = run(out, {});
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /This backup was not sealed: nothing shows who wrote it\./);
  // Exits once the restored mall.db is written, which is before the world is disarmed.
  const code = `const fs=require('node:fs'),write=fs.writeFileSync;
    fs.writeFileSync=(file,...rest)=>{write(file,...rest);if(String(file).endsWith('mall.db')&&!String(file).includes('liminal-backup-'+'verify'))process.exit(7);};
    require(process.argv[1]).restoreBackup(process.argv[2],process.argv[3]);`;
  const child = spawnSync(process.execPath, ['-e', code, path.resolve(__dirname, '../src/core/backup.js'), folder, out + '-half'], { encoding: 'utf8', timeout: 60000 });
  assert.equal(child.status, 7, child.stderr);
  assert.equal(fs.existsSync(out + '-half'), false);
});
