'use strict';
// The schedule and the backup made before an app update, through the desktop actions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Multiverse } = require('../src/core/multiverse');
const { timeMachineApi } = require('../src/desktop/time-machine-api');
const { migrate, MIGRATIONS } = require('../src/harness/db');
const { tempDir } = require('./tempdir');

// A harness.db as an older app left it: the saved world of schema 10.
function older(folder) {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'harness-upgrade', 'schema-10.json'), 'utf8'));
  fs.mkdirSync(folder, { recursive: true });
  const db = new DatabaseSync(path.join(folder, 'harness.db'));
  try {
    db.exec('PRAGMA foreign_keys=OFF;');
    migrate(db, MIGRATIONS.slice(0, fx.schema));
    for (const [table, rows] of Object.entries(fx.rows)) for (const row of rows) {
      const columns = Object.keys(row);
      db.prepare(`INSERT INTO "${table}"(${columns.map((c) => `"${c}"`).join(',')}) VALUES(${columns.map(() => '?').join(',')})`).run(...columns.map((c) => row[c]));
    }
  } finally { db.close(); }
}
function setup(t, more = {}) {
  const profile = path.join(fs.realpathSync(tempDir('time-machine-api-')), 'profile');
  const worlds = new Multiverse(profile);
  t.after(() => worlds.close());
  const asked = [];
  let clock = Date.parse('2026-12-29T12:00:00Z');
  const api = timeMachineApi({ profile, worlds: () => worlds, current: () => ({ id: 'default', label: 'Closing Shift', mall: worlds.active }),
    now: () => clock, confirm: async (q) => { asked.push(q); return false; }, choose: { folder: async () => null, file: async () => null }, ...more });
  return { profile, worlds, api, asked, later: (days) => { clock += days * 86400000; } };
}
const version = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('PRAGMA user_version').get().user_version; } finally { db.close(); } };

test('a backup named before-update is made of a world an older app left, before anything changes it', async (t) => {
  const w = setup(t), folder = path.join(w.worlds.active.root, 'harness');
  older(folder);
  assert.equal(await w.api.beforeUpdate(), true);
  assert.deepEqual(w.api.machine.list('default').map((b) => b.label), ['before-update']);
  assert.equal(version(path.join(folder, 'harness.db')), 10);
  assert.deepEqual(w.asked, []);
});

test('a damaged database asks nothing at the start, because no update will change it', async (t) => {
  const w = setup(t), folder = path.join(w.worlds.active.root, 'harness');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'harness.db'), Buffer.alloc(8192, 'junk'));
  assert.equal(await w.api.beforeUpdate(), true);
  assert.deepEqual([w.asked, w.api.machine.list('default')], [[], []]);
});

test('when the before-update backup cannot be made the owner is asked, and no means no', async (t) => {
  const w = setup(t);
  older(path.join(w.worlds.active.root, 'harness'));
  fs.writeFileSync(path.join(w.profile, 'snapshots'), 'a file where the folder should be');
  assert.equal(await w.api.beforeUpdate(), false);
  assert.equal(w.asked.length, 1);
  assert.equal(w.asked[0].world, 'Closing Shift');
});

test('the schedule makes one backup for any number of missed days, none when off or in safe mode', async (t) => {
  let held = false;
  const w = setup(t, { safe: () => held });
  assert.equal(await w.api.tick(), null);
  w.api.actions.tmSettings({ every: 'day' });
  held = true;
  assert.equal(await w.api.tick(), null);
  held = false;
  assert.equal(await w.api.tick(), 'made');
  assert.equal(await w.api.tick(), null);
  w.later(5);
  const both = await Promise.all([w.api.tick(), w.api.tick()]);
  assert.deepEqual(both.filter(Boolean), ['made'], 'never two at once');
  assert.equal(w.api.actions.tmState().list.length, 2);
});

test('a scheduled backup without a remembered passphrase is skipped when the owner chose that, and sealed once one is', async (t) => {
  const w = setup(t);
  w.api.actions.tmSettings({ every: 'day', unsealed: 'skip' });
  assert.equal(await w.api.tick(), 'skipped');
  assert.equal(w.api.actions.tmState().list.length, 0);
  await w.api.actions.tmBackup({ sealed: true, passphrase: 'correct horse battery', remember: true });
  w.later(2);
  assert.equal(await w.api.tick(), 'made');
  assert.deepEqual(w.api.actions.tmState().list.map((b) => b.sealed), [true, true]);
  assert.ok(!fs.readFileSync(path.join(w.profile, 'time-machine.json'), 'utf8').includes('horse'));
});

const PASS = 'correct horse battery';
function withProject(t, more = {}) {
  const { Harness } = require('../src/harness');
  const base = fs.realpathSync(tempDir('time-machine-api-p-'));
  let harness, active = 'default', clock = Date.parse('2026-12-29T12:00:00Z');
  const picks = { folder: null, file: null };
  const w = setup(t, { current: () => ({ id: active, label: 'Closing Shift', mall: w.worlds.active, harness }), now: () => clock++,
    choose: { folder: async () => picks.folder, file: async () => picks.file }, ...more });
  harness = new Harness(path.join(w.worlds.active.root, 'harness'));
  t.after(() => harness.close());
  const project = harness.createProject({ name: 'Atlas' }), note = path.join(project.workspace, 'notes.txt');
  fs.writeFileSync(note, 'first');
  return { ...w, base, harness, project, note, picks, which: { folder: project.folder }, go: (id) => { active = id; } };
}

test('a file from elsewhere is opened in the system’s dialog, checked, brought back and closed by a world switch', async (t) => {
  const w = withProject(t), { actions } = w.api;
  assert.equal(await actions.tmOpen('file'), null, 'nothing chosen');
  const made = await actions.tmBackup({ sealed: true, passphrase: PASS });
  w.picks.file = path.join(w.base, 'from-elsewhere.liminalbackup');
  fs.copyFileSync(path.join(w.api.machine.folder('default'), made.file), w.picks.file);
  assert.deepEqual(await actions.tmOpen('file'), { name: 'from-elsewhere.liminalbackup', kind: 'file' });
  const typo = await actions.tmCheck(':outside', 'not the passphrase at all');
  assert.equal(typo.ok, null);
  assert.equal((await actions.tmCheck(':outside', PASS)).ok, true);
  fs.writeFileSync(w.note, 'second');
  const out = await actions.tmBringProject(':outside', w.which, PASS);
  assert.deepEqual([out.written, out.sealedWith, fs.readFileSync(w.note, 'utf8')], [1, 'opened', 'first']);
  w.go('11111111-1111-1111-1111-111111111111');
  assert.equal(actions.tmState().outside, null);
  w.go('default');
  await assert.rejects(actions.tmLook(':outside', PASS), /Open a backup file first/);
});

test('with the world’s own records damaged, a backup is still opened, looked into and brought back as a new world', async (t) => {
  let broken = false;
  const w = withProject(t), { actions } = w.api;
  const made = await actions.tmBackup({});
  const picks = { file: path.join(w.api.machine.folder('default'), made.file) };
  const hurt = timeMachineApi({ profile: w.profile, worlds: () => w.worlds, confirm: async () => false, choose: { file: async () => picks.file },
    current: () => ({ id: 'default', label: 'Closing Shift', mall: w.worlds.active, get harness() { broken = true; throw Error('harness.db is damaged.'); } }) }).actions;
  assert.deepEqual(hurt.tmState().list.map((b) => b.file), [made.file]);
  assert.equal((await hurt.tmOpen('file')).name, made.file);
  assert.equal(broken, false);
  const seen = await hurt.tmLook(made.file);
  assert.deepEqual([seen.unread, seen.projects.map((p) => [p.name, p.here])], ['harness.db is damaged.', [['Atlas', null]]]);
  const world = await hurt.tmBringWorld(made.file, 'Rescued');
  assert.equal(w.worlds.list().worlds.find((x) => x.id === world.id).label, 'Rescued');
  await assert.rejects(hurt.tmBringMemories(made.file), /harness\.db is damaged/);
});

test('the safety backup is sealed with the owner’s remembered passphrase before the file’s, and says which', async (t) => {
  const w = withProject(t), { actions } = w.api, mine = 'the owner’s own words';
  const theirs = await actions.tmBackup({ sealed: true, passphrase: PASS });
  await actions.tmBackup({ sealed: true, passphrase: mine, remember: true });
  fs.writeFileSync(w.note, 'second');
  const out = await actions.tmBringProject(theirs.file, w.which, PASS);
  assert.equal(out.sealedWith, 'remembered');
  assert.equal((await actions.tmCheck(out.safety, mine)).ok, true);
});

test('the backup being brought back from is not rotated away by its own safety backup', async (t) => {
  const w = withProject(t, { limitBytesPerGB: 1 }), { actions } = w.api;
  const made = await actions.tmBackup({});
  fs.writeFileSync(w.note, 'second');
  const out = await actions.tmBringProject(made.file, w.which);
  assert.equal(out.written, 1);
  assert.ok(actions.tmState().list.some((b) => b.file === made.file), 'the source is still there');
});

test('a second folder is chosen in the system’s dialog and never inside the app’s own', async (t) => {
  const w = withProject(t), { actions } = w.api;
  assert.equal(await actions.tmSecond(true), false);
  w.picks.folder = w.profile;
  await assert.rejects(actions.tmSecond(true), /outside this app/);
  w.picks.folder = w.base + path.sep + 'disk';
  fs.mkdirSync(w.picks.folder);
  assert.equal(await actions.tmSecond(true), true);
  assert.equal(actions.tmState().settings.second, 'disk');
  const phases = [];
  const real = fs.promises.copyFile;
  t.mock.method(fs.promises, 'copyFile', (...a) => { phases.push(actions.tmState().progress.second); return real(...a); });
  await actions.tmBackup({});
  assert.deepEqual(phases, [true], 'the copy is named as a phase of its own');
});

test('before an update a notice says a backup is being made, and saying no says what it does', async (t) => {
  const told = [];
  const w = setup(t, { tell: (words) => told.push([words, w.api.machine.list('default').length]) });
  older(path.join(w.worlds.active.root, 'harness'));
  assert.equal(await w.api.beforeUpdate(), true);
  assert.match(told[0][0], /Backing up “.+” before this update/);
  assert.equal(told[0][1], 0, 'said before it is made');
  fs.rmSync(path.join(w.profile, 'snapshots'), { recursive: true });
  fs.writeFileSync(path.join(w.profile, 'snapshots'), 'a file where the folder should be');
  await w.api.beforeUpdate();
  await w.api.beforeRestore('default');
  assert.deepEqual(w.asked.map((q) => q.buttons), [['Go on', 'Quit'], ['Go on', 'Keep it archived']]);
});
