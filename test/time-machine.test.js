'use strict';
// Time Machine's core: what rotation removes, when the schedule is due, making and keeping copies,
// and bringing one project's files back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Multiverse } = require('../src/core/multiverse');
const tm = require('../src/core/time-machine');
const { restoreWorld } = require('../src/core/backup');
const { Harness } = require('../src/harness');
const { tempDir } = require('./tempdir');

const DAY = 86400000, NOW = Date.parse('2026-12-29T12:00:00Z'), PASS = 'correct horse battery';
const copy = (file, daysOld, more = {}) => ({ file, made: NOW - daysOld * DAY, bytes: 100, label: '', pinned: false, ...more });
const gone = (list, limitBytes = 1e12) => Object.fromEntries(tm.plan(list, { now: NOW, limitBytes }).map((r) => [r.file, r.why]));

const TABLE = [
  ['seven newest are kept however close', Array.from({ length: 9 }, (_, i) => copy('h' + i, i / 100)), 1e12, ['h7', 'h8']],
  ['then one a week', [...Array.from({ length: 7 }, (_, i) => copy('n' + i, i / 100)), copy('sun', 9), copy('mon', 15), copy('earlier', 23)], 1e12, ['mon']],
  ['then one a month, and nothing after 12 months more', [...Array.from({ length: 7 }, (_, i) => copy('n' + i, i / 100)), copy('oct-a', 70), copy('oct-b', 75), copy('old', 500)], 1e12, ['oct-b', 'old']],
  ['a label or a pin is never rotated away', [...Array.from({ length: 7 }, (_, i) => copy('n' + i, i / 100)), copy('named', 500, { label: 'x' }), copy('pinned', 500, { pinned: true })], 1e12, []],
  ['over the limit the oldest unpinned goes first', [copy('new', 0), copy('mid', 1), copy('pinned', 9, { pinned: true }), copy('oldest', 5)], 250, ['oldest', 'mid']],
  ['the newest never goes, even alone over the limit', [copy('new', 0), copy('old', 1)], 10, ['old']],
];
for (const [name, list, limit, expected] of TABLE) {
  test(`rotation: ${name}`, () => assert.deepEqual(Object.keys(gone(list, limit)).sort(), [...expected].sort()));
}

test('the schedule is due once after a missed day or week, never when off', () => {
  assert.equal(tm.due('off', null, NOW), false);
  assert.equal(tm.due('day', null, NOW), true);
  assert.equal(tm.due('day', NOW - DAY + 1, NOW), false);
  assert.equal(tm.due('day', NOW - 3 * DAY, NOW), true);
  assert.equal(tm.due('week', NOW - 6 * DAY, NOW), false);
  assert.equal(tm.due('week', NOW - 7 * DAY, NOW), true);
});

function setup(t) {
  const base = fs.realpathSync(tempDir('time-machine-')), profile = path.join(base, 'profile');
  const worlds = new Multiverse(profile), mall = worlds.active;
  mall.claim('single');
  const harness = new Harness(path.join(mall.root, 'harness'));
  t.after(() => { harness.close(); worlds.close(); });
  const project = harness.createProject({ name: 'Atlas' });
  const put = (rel, data) => { fs.mkdirSync(path.dirname(path.join(project.workspace, rel)), { recursive: true }); fs.writeFileSync(path.join(project.workspace, rel), data); };
  put('notes.txt', 'first');
  put('src/a.js', 'one');
  const machine = tm.createTimeMachine({ profile });
  const make = (more = {}) => machine.make({ mall, worldId: 'default', worldName: 'Closing Shift', ...more });
  const read = (rel) => fs.readFileSync(path.join(project.workspace, rel), 'utf8');
  // What restoreFiles asks for before it replaces anything: a backup it can read back.
  const safety = async (name) => { const made = await make({ label: 'before bringing back ' + name }); return { file: made.file, path: machine.pathOf('default', made.file), passphrase: null }; };
  return { base, profile, worlds, mall, harness, project, put, read, machine, make, safety };
}

test('a made backup is listed, recorded for the health check, and copied to the second folder', async (t) => {
  const w = setup(t), second = path.join(w.base, 'disk');
  fs.mkdirSync(second);
  w.machine.saveSettings({ second });
  const made = await w.make({ label: 'Before the party', passphrase: PASS });
  assert.equal(made.second.ok, true);
  assert.deepEqual(fs.readFileSync(path.join(second, 'liminal-default', made.file)), fs.readFileSync(path.join(w.machine.folder('default'), made.file)));
  const [kept] = w.machine.list('default');
  assert.deepEqual([kept.label, kept.sealed, kept.checked.ok], ['Before the party', true, true]);
  const record = JSON.parse(fs.readFileSync(path.join(w.profile, 'backups.json'), 'utf8')).last;
  assert.deepEqual([record.file, record.verified, typeof record.at], [made.file, true, 'number']);

  fs.rmSync(second, { recursive: true });
  const again = await w.make();
  assert.equal(again.second.ok, false);
  assert.equal(w.machine.list('default').length, 2, 'the first copy stays');
  assert.match(w.machine.index('default').history.at(-1).line, /second copy .* failed/i);
});

test('a damaged settings file or list of backups is left alone, and nothing is removed', async (t) => {
  const w = setup(t);
  fs.writeFileSync(path.join(w.profile, 'time-machine.json'), '{broken');
  assert.equal(w.machine.settings().damaged, true);
  assert.equal(w.machine.settings().every, 'off');
  assert.throws(() => w.machine.saveSettings({ every: 'day' }), /damaged/);
  await w.make();
  fs.writeFileSync(path.join(w.machine.folder('default'), 'index.json'), '{broken');
  assert.deepEqual(w.machine.rotate('default'), []);
  assert.equal(fs.readFileSync(path.join(w.machine.folder('default'), 'index.json'), 'utf8'), '{broken');
});

test('looking inside says what was added, changed and lost since', async (t) => {
  const w = setup(t);
  const made = await w.make();
  w.put('notes.txt', 'second');
  w.put('new.txt', 'n');
  fs.rmSync(path.join(w.project.workspace, 'src', 'a.js'));
  const seen = await tm.lookInside(w.machine.pathOf('default', made.file), { harness: w.harness });
  const [p] = seen.projects;
  assert.deepEqual([p.added.names, p.changed.names, p.gone.names], [['new.txt'], ['notes.txt'], ['src/a.js']]);
  const both = await tm.compareFile(w.machine.pathOf('default', made.file), { harness: w.harness, folder: p.folder, rel: 'notes.txt' });
  assert.deepEqual([both.then, both.now, both.state], ['first', 'second', 'changed']);
});

test('bringing a project back makes a safety backup first, writes only what differs and keeps newer files', async (t) => {
  const w = setup(t);
  const made = await w.make();
  w.put('notes.txt', 'second');
  w.put('new.txt', 'keep me');
  const unchanged = fs.statSync(path.join(w.project.workspace, 'src', 'a.js')).mtimeMs;
  const names = [];
  const out = await tm.restoreFiles(w.machine.pathOf('default', made.file), {
    harness: w.harness, folder: w.project.folder,
    safety: async (name) => { names.push(name); assert.equal(w.read('notes.txt'), 'second', 'made before anything is written'); return w.safety(name); },
  });
  assert.deepEqual(names, ['Atlas']);
  assert.deepEqual([out.written, out.kept.names, w.read('notes.txt'), w.read('new.txt')], [1, ['new.txt'], 'first', 'keep me']);
  assert.equal(fs.statSync(path.join(w.project.workspace, 'src', 'a.js')).mtimeMs, unchanged);
  assert.ok(w.machine.list('default').some((b) => b.label === 'before bringing back Atlas'));
});

test('nothing is written when the safety backup fails or a task of the project is running', async (t) => {
  const w = setup(t);
  const made = await w.make(), file = w.machine.pathOf('default', made.file);
  w.put('notes.txt', 'second');
  await assert.rejects(tm.restoreFiles(file, { harness: w.harness, folder: w.project.folder, safety: async () => { throw Error('disk full'); } }), /disk full/);
  const agent = w.harness.createAgent({ name: 'Kit', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  const task = w.harness.createTask({ agentId: agent.id, projectId: w.project.id, title: 'T', goal: 'G' });
  w.harness.run("UPDATE tasks SET status='running' WHERE id=?", task.id);
  await assert.rejects(tm.restoreFiles(file, { harness: w.harness, folder: w.project.folder, safety: async () => ({}) }), /task of this project is running/);
  assert.equal(w.read('notes.txt'), 'second');
});

test('one file, or a whole project as a new project', async (t) => {
  const w = setup(t);
  const made = await w.make(), file = w.machine.pathOf('default', made.file);
  w.put('notes.txt', 'second');
  w.put('src/a.js', 'two');
  const one = await tm.restoreFiles(file, { harness: w.harness, folder: w.project.folder, rel: 'src/a.js', safety: w.safety });
  assert.deepEqual([one.written, w.read('src/a.js'), w.read('notes.txt')], [1, 'one', 'second']);
  const fresh = await tm.restoreFiles(file, { harness: w.harness, folder: w.project.folder, asNew: true, safety: async () => assert.fail('nothing is replaced') });
  assert.equal(fresh.project, 'Atlas (brought back)');
  const there = w.harness.projects().find((p) => p.name === fresh.project);
  assert.equal(fs.readFileSync(path.join(there.workspace, 'notes.txt'), 'utf8'), 'first');
  assert.equal(w.read('notes.txt'), 'second');
});

test('memories not here now are taken in, and chosen workflows come in switched off', async (t) => {
  const w = setup(t);
  w.harness.memory.create({ scope: 'colony', title: 'Door code', body: 'Blue' });
  const agent = w.harness.createAgent({ name: 'Kit', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  const flow = w.harness.automation.create({ name: 'Nightly', projectId: w.project.id, steps: [{ id: 'one', kind: 'agent', agentId: agent.id, title: 'T', goal: 'G' }] });
  const made = await w.make(), file = w.machine.pathOf('default', made.file);
  w.harness.run('DELETE FROM memories');
  w.harness.automation.remove(flow.id);
  assert.deepEqual(await tm.restoreMemories(file, { harness: w.harness }), { added: 1, skipped: 0 });
  assert.deepEqual(await tm.workflowsIn(file, {}), [{ id: flow.id, name: 'Nightly', project: 'Atlas' }]);
  assert.deepEqual(await tm.restoreWorkflows(file, { harness: w.harness, ids: [flow.id] }), { added: ['Nightly'], failed: [] });
  assert.equal(w.harness.automation.list()[0].enabled, false);
});

test('a restored world joins the directory paused, and the limit and name are told before anything is written', async (t) => {
  const w = setup(t);
  const made = await w.make(), file = w.machine.pathOf('default', made.file);
  const added = await w.worlds.adopt((folder) => restoreWorld(file, folder, {}), 'Yesterday');
  assert.equal(w.worlds.get(added.id).isPaused(), true);
  assert.equal(w.worlds.activeId, 'default');
  const unused = async () => assert.fail('nothing may be written');
  await assert.rejects(w.worlds.adopt(unused, 'yesterday'), /already has that name/);
  for (let n = w.worlds.list().worlds.length; n < 12; n++) w.worlds.create('W' + n);
  await assert.rejects(w.worlds.adopt(unused, 'Another'), /12 worlds/);
});

// A disk that takes two spellings for one name, as macOS and Windows do. Only the calls a restore makes.
function foldingFs(root, key) {
  const real = (p) => {
    if (typeof p !== 'string' || !p.startsWith(root + path.sep)) return p;
    return path.relative(root, p).split(path.sep).reduce((at, part) => {
      let names = [];
      try { names = fs.readdirSync(at); } catch { /* not there yet */ }
      return path.join(at, names.find((n) => key(n) === key(part)) ?? part);
    }, root);
  };
  const over = {};
  for (const name of ['lstatSync', 'openSync', 'readFileSync', 'chmodSync', 'mkdirSync', 'rmSync', 'readdirSync', 'createReadStream']) over[name] = (p, ...a) => fs[name](real(p), ...a);
  for (const name of ['copyFileSync', 'renameSync']) over[name] = (a, b, ...c) => fs[name](real(a), real(b), ...c);
  return { ...fs, ...over };
}
const holds = async (w, file, rel) => {
  const made = w.machine.list('default').find((b) => b.label.startsWith('before'));
  return made ? (await tm.compareFile(w.machine.pathOf('default', made.file), { harness: w.harness, folder: w.project.folder, rel })).then : null;
};

for (const [what, then, now, key] of [
  ['a case-only rename', 'readme.md', 'README.md', (n) => n.toLowerCase()],
  ['a name in another Unicode form', 'caf\u00e9.txt', 'cafe\u0301.txt', (n) => n.normalize('NFC')],
  ['a folder that differs only by case', 'docs/a.txt', 'Docs/a.txt', (n) => n.toLowerCase()],
]) {
  test(`what is replaced after ${what} is in the safety backup first`, async (t) => {
    const w = setup(t);
    w.put(then, 'old words');
    const made = await w.make();
    fs.rmSync(path.join(w.project.workspace, then.split('/')[0]), { recursive: true });
    w.put(now, 'new work');
    const disk = foldingFs(fs.realpathSync(w.project.workspace), key);
    const out = await tm.restoreFiles(w.machine.pathOf('default', made.file), { harness: w.harness, folder: w.project.folder, safety: w.safety, fs: disk });
    assert.notEqual(out.safety, null, 'a safety backup was made');
    assert.equal(await holds(w, made.file, now), 'new work');
    assert.equal(w.read(now), 'old words');
    assert.ok(!out.kept.names.includes(now), 'a replaced file is not reported as kept');
  });
}

for (const [what, then, now, key] of [
  ['case', 'docs/readme.md', 'Docs/README.md', (n) => n.toLowerCase()],
  ['Unicode form', 'caf\u00e9.txt', 'cafe\u0301.txt', (n) => n.normalize('NFC')],
]) {
  test(`looking inside takes two spellings for one file only on a disk that folds ${what}`, async (t) => {
    const w = setup(t);
    w.put(then, 'old words');
    const made = await w.make();
    fs.rmSync(path.join(w.project.workspace, then.split('/')[0]), { recursive: true });
    w.put(now, 'new work');
    const look = async (disk) => {
      const p = (await tm.lookInside(w.machine.pathOf('default', made.file), { harness: w.harness, fs: disk })).projects.find((x) => x.folder === w.project.folder);
      return [p.added.names.includes(now), p.gone.names.includes(then), p.changed.names.includes(then)];
    };
    assert.deepEqual(await look(foldingFs(fs.realpathSync(w.project.workspace), key)), [false, false, true]);
    if (process.platform === 'linux') assert.deepEqual(await look(undefined), [true, true, false]);
  });
}

test('a file the safety backup does not hold is not replaced, and is said so', async (t) => {
  const w = setup(t);
  const made = await w.make();
  w.put('notes.txt', 'a hard link is never copied');
  w.put('src/a.js', 'two');
  fs.linkSync(path.join(w.project.workspace, 'notes.txt'), path.join(w.base, 'other-name'));
  const out = await tm.restoreFiles(w.machine.pathOf('default', made.file), { harness: w.harness, folder: w.project.folder,
    safety: async (name) => { const s = await w.safety(name); w.put('src/a.js', 'changed after the safety backup'); return s; } });
  assert.equal(out.written, 0);
  assert.deepEqual(out.refused.map((r) => r.path).sort(), ['notes.txt', 'src/a.js']);
  assert.match(out.refused[0].why, /safety backup/);
  assert.equal(w.read('notes.txt'), 'a hard link is never copied');
  assert.equal(w.read('src/a.js'), 'changed after the safety backup');
});

test('a wrong passphrase at a check records nothing against the backup', async (t) => {
  const w = setup(t);
  const made = await w.make({ passphrase: PASS });
  const before = w.machine.index('default');
  const out = await w.machine.check('default', made.file, 'not the passphrase at all');
  assert.equal(out.ok, null);
  assert.match(out.why, /cannot be told apart/);
  assert.deepEqual(w.machine.index('default'), before);
});
