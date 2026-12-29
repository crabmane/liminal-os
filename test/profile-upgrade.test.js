'use strict';
// Upgrade rehearsal for what the main app saves outside the harness database.
//
// test/fixtures/profile-upgrade/profile-<version>.json is a profile saved by the stores of an
// earlier revision of this repository (capture.js beside the fixtures makes one). Each profile is
// rebuilt here, opened with this build the way the window opens it, and checked: nothing saved is
// lost or changed, the layout ends up the same as a new profile's, the stores go on working, a
// night run waits for its hour, and a recovery copy written by the older build can be restored.
//
// What a fixture is not: the old files' bytes. It holds every table, index and trigger as SQL,
// every row, and the plain files, and the databases are made again from those. The harness database
// has a rehearsal of its own in harness-upgrade.test.js. The runs in a fixture are the fixed
// offline rehearsal, not AI.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { tempDir } = require('./tempdir');
const core = (name) => require('../src/core/' + name);
const { Multiverse } = core('multiverse');
const { LayoutStore } = core('layout');
const { StaffDesk } = core('staff');
const { Ecosystem } = core('ecosystem');
const { Colony } = core('colony');
const { ConstructionStore } = core('construction');
const { CityStore } = core('city-store');
const { HomeStore } = core('home-store');
const { CrewLife } = core('crew-life');
const { Casebook } = core('casebook');
const { ColonyExpansion } = core('colony-expansion');
const { ColonyResearch } = core('colony-research');
const { Workflows } = core('workflows');
const { WorkflowGraphs } = core('workflow-graph');
const { exportBackup, inspectBackup, restoreBackup } = core('backup');
const display = core('display');

const DIR = path.join(__dirname, 'fixtures', 'profile-upgrade');
const order = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
const versions = fs.readdirSync(DIR).map((f) => /^profile-(\d+\.\d+\.\d+)\.json$/.exec(f)?.[1]).filter(Boolean).sort(order);
const load = (app) => JSON.parse(fs.readFileSync(path.join(DIR, `profile-${app}.json`), 'utf8'));
const newest = versions.at(-1);
const plain = (value) => JSON.parse(JSON.stringify(value));
const SEED = 'glass-atrium', MINUTE = 60000, DAY = 86400000;
const MAIN = ['mall.db', 'staff.db', 'housing.db', 'ecosystem.sqlite', 'colony.db'];

// The steps capture.js could first take with each version, so a capture that silently skipped a
// feature cannot pass as a rehearsal of it.
const SINCE = {
  '0.1.1': ['claim-single', 'claim-two', 'run', 'run-asks', 'run-answered'],
  '0.2.0': ['claim-varied', 'run-varied', 'night-finished', 'night-missed', 'night-cancelled', 'night-queued'],
  '0.3.2': ['worktree', 'staff', 'staff-second', 'staff-task', 'staff-active', 'staff-handoff', 'layout-seed', 'layout-set', 'pack', 'studio',
    'studio-receipt', 'studio-evaluation', 'promotion', 'recipe', 'recipe-edited', 'note', 'recipe-run', 'release-draft', 'graph', 'graph-waiting',
    'graph-finished', 'second-world', 'archived-world', 'recovery-copy'],
  '0.25.0': ['staff-transcript', 'wing', 'academy'],
  '0.26.5': ['night-series', 'wing-many'],
  '0.27.0': ['colony', 'colony-job', 'colony-factions'],
  '0.39.0': ['building', 'colony-chat'],
  '0.48.0': ['crew-life', 'casebook', 'passage-gate', 'research', 'display'],
  '0.48.1': ['midnight-folio'],
  '0.49.0': ['city'],
  '0.49.5': ['city-build'],
  '0.49.6': ['city-expand'],
  '0.49.11': ['city-rooms'],
  '0.49.12': ['city-persons'],
  '0.50.0': ['home'],
};

// ---- a saved profile as files again -----------------------------------------------------------
function put(file, saved) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=OFF; PRAGMA user_version=${saved.version};`);
    const make = (wanted) => { for (const [type, , , sql] of saved.objects) if (wanted(type)) db.exec(sql); };
    make((type) => type === 'table');
    for (const [table, rows] of Object.entries(saved.rows)) {
      for (const row of rows) {
        const columns = Object.keys(row);
        db.prepare(`INSERT INTO "${table}"(${columns.map((c) => `"${c}"`).join(',')}) VALUES(${columns.map(() => '?').join(',')})`)
          .run(...columns.map((c) => (Number.isInteger(row[c]) ? BigInt(row[c]) : row[c])));
      }
    }
    // The stores refuse to change some rows by trigger, so the triggers come after the rows.
    make((type) => type !== 'table');
    assert.deepEqual(plain(db.prepare('PRAGMA foreign_key_check').all()), []);
  } finally { db.close(); }
}
function rebuild(fx, root) {
  fs.mkdirSync(root, { recursive: true });
  for (const folder of fx.folders) fs.mkdirSync(path.join(root, folder), { recursive: true });
  for (const [name, text] of Object.entries(fx.files)) fs.writeFileSync(path.join(root, name), text);
  for (const [name, saved] of Object.entries(fx.databases)) put(path.join(root, name), saved);
  return root;
}

// ---- what a database holds --------------------------------------------------------------------
function reading(file, work) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return work(db); } finally { db.close(); }
}
const info = (db, table) => plain(db.prepare(`PRAGMA table_info("${table}")`).all());
const rowsOf = (db, table) => {
  const bare = db.prepare('SELECT wr FROM pragma_table_list WHERE name=?').get(table).wr;
  return plain(db.prepare(`SELECT * FROM "${table}"${bare ? '' : ' ORDER BY rowid'}`).all());
};
const objects = (db) => plain(db.prepare("SELECT type,name,tbl_name AS tbl,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
// The layout without the order a column was added in: what each table, index and trigger is.
const layoutOf = (file) => reading(file, (db) => Object.fromEntries(objects(db).map((o) => [`${o.type} ${o.name}`, o.type === 'table'
  ? info(db, o.name).map(({ cid, ...column }) => column).sort((a, b) => (a.name < b.name ? -1 : 1)) : `${o.tbl} ${o.sql}`])));

// Every saved row reads back as it was; a column added since holds the default it was declared with.
function unchanged(file, saved, where) {
  reading(file, (db) => {
    for (const [type, table] of saved.objects) {
      if (type !== 'table') continue;
      const before = saved.rows[table] ?? [];
      const columns = info(db, table);
      const known = new Set(before.flatMap((row) => Object.keys(row)));
      const added = before.length ? columns.filter((c) => !known.has(c.name)) : [];
      const want = before.map((row) => ({ ...row, ...Object.fromEntries(added.map((c) => [c.name, c.dflt_value === null ? null : JSON.parse(c.dflt_value.replace(/^'(.*)'$/, '"$1"'))])) }));
      assert.deepEqual(rowsOf(db, table), want, `${where}: ${table}`);
    }
  });
}

// ---- the window's stores ----------------------------------------------------------------------
// In the order src/desktop/main.js makes them; the second test holds the two together.
const MADE = ['LayoutStore', 'StaffDesk', 'Ecosystem', 'Colony', 'ConstructionStore', 'CityStore', 'HomeStore', 'CrewLife', 'Casebook', 'ColonyExpansion', 'ColonyResearch', 'Workflows', 'WorkflowGraphs'];
function stores(world, now = Date.now) {
  const layout = new LayoutStore(world.root);
  const staff = new StaffDesk(world.root, {
    now,
    project: (id) => world.summary().projects.find((p) => p.id === id),
    receipt: (n) => world.receipt(n),
    receipts: (id) => world.summary().receipts.filter((r) => r.project === id),
  });
  const eco = new Ecosystem(world.root, { now, receiptFor: (n) => world.receipt(n), projectFor: (id) => world.project(id) });
  const colony = new Colony(world.root, { now });
  return { world, layout, staff, eco, colony, build: new ConstructionStore(layout), city: new CityStore(layout), home: new HomeStore(layout), life: new CrewLife(colony.db), casebook: new Casebook(colony.db),
    expansion: new ColonyExpansion(colony.db), research: new ColonyResearch(colony.db), workflow: new Workflows(world), graphs: new WorkflowGraphs(world),
    close() { layout.close(); staff.close(); eco.close(); colony.close(); } };
}
// A profile open in this build, closed again when the test ends or before it is read from outside.
function open(t, root, now = Date.now) {
  const worlds = new Multiverse(root, { now });
  const made = new Map();
  let closed = false;
  const app = { worlds,
    in(id) { if (!made.has(id)) made.set(id, stores(worlds.get(id), now)); return made.get(id); },
    close() { if (closed) return; closed = true; for (const m of made.values()) m.close(); worlds.close(); } };
  t.after(() => app.close());
  return app;
}
const DEFAULT = 'default';
const rosterOf = (m, project) => { const s = m.staff.summary(project); return { profiles: s.profiles, sessions: s.sessions, receipts: m.world.summary().receipts.filter((r) => r.project === project) }; };

test('the captures cover every feature from the version that brought it, and every saved table holds a row', () => {
  assert.deepEqual(versions, Object.keys(SINCE).sort(order));
  const seen = new Set();
  for (const app of versions) {
    const fx = load(app);
    assert.equal(fx.app, app);
    assert.match(fx.revision, /^[0-9a-f]{9}$/);
    for (const step of SINCE[app]) seen.add(step);
    assert.deepEqual(fx.steps.filter((s) => s.endsWith('=ok')).map((s) => s.slice(0, -3)).sort(), [...seen].sort(), app);
    assert.deepEqual(fx.steps.filter((s) => !/=(ok|skipped)$/.test(s)), [], app);
    for (const name of MAIN) {
      if (!fx.databases[name]) continue;
      const tables = fx.databases[name].objects.filter(([type]) => type === 'table').map(([, table]) => table);
      assert.deepEqual(tables.filter((table) => !fx.databases[name].rows[table]?.length), [], `${app}: tables of ${name} without a row`);
    }
    const statuses = (table) => [...new Set((fx.databases['mall.db'].rows[table] ?? []).map((row) => row.status ?? JSON.parse(row.payload).status))].sort();
    assert.deepEqual(statuses('receipts'), ['choice', 'review'], app);
    if (seen.has('night-queued')) assert.deepEqual(statuses('night_jobs'), ['cancelled', 'finished', 'missed', 'queued'], app);
    if (seen.has('graph')) assert.equal(statuses('graph_runs').length, 2, app);
  }
});

test('the newest capture has the layout this build gives a new profile, in every database the window opens', (t) => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'desktop', 'main.js'), 'utf8');
  const kept = [...main.matchAll(/const \{([^}]+)\} ?= ?require\('\.\.\/core\/[a-z-]+'\)/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
  const built = [...new Set([...main.matchAll(/new ([A-Z]\w+)\(/g)].map((m) => m[1]))].filter((name) => kept.includes(name));
  // PrivateWorker keeps nothing on disk; Multiverse is opened by open() above; Presence keeps no database, only
  // two switches in a file no older version wrote (test/presence.test.js opens a missing and a damaged one).
  assert.deepEqual(built.filter((name) => !['Multiverse', 'PrivateWorker', 'Presence'].includes(name)).sort(), [...MADE].sort(), 'a store the window opens is not rehearsed here');

  const root = path.join(tempDir('profile-new-'), 'profile');
  const app = open(t, root);
  app.in(DEFAULT);
  app.close();
  const fx = load(newest);
  assert.deepEqual(Object.keys(fx.databases).filter((name) => !name.includes('/')).sort(), [...MAIN].sort());
  for (const name of MAIN) {
    const fresh = reading(path.join(root, name), objects).map((o) => [o.type, o.name, o.tbl, o.sql]);
    const saved = [...fx.databases[name].objects].sort((a, b) => (a[0] + ' ' + a[1] < b[0] + ' ' + b[1] ? -1 : 1));
    assert.deepEqual(saved, fresh, `${name} changed: capture this build too (test/fixtures/profile-upgrade/capture.js)`);
  }
});

for (const app of versions) {
  test(`a profile saved by version ${app} opens in this build with nothing lost or changed, and a second opening changes nothing`, (t) => {
    const fx = load(app);
    const root = rebuild(fx, path.join(tempDir('profile-up-'), 'profile'));
    const fresh = path.join(tempDir('profile-new-'), 'profile');
    const blank = open(t, fresh);
    blank.in(DEFAULT);
    blank.close();
    const saved = JSON.parse(fx.files['.multiverse/catalogue.json'] ?? '{"activeId":"default","worlds":[]}');
    for (let round = 1; round <= 2; round += 1) {
      const now = open(t, root);
      assert.equal(now.worlds.activeId, saved.activeId);
      assert.deepEqual(now.worlds.list().worlds.map(({ id, label, archived }) => ({ id, label, archived })),
        [{ id: DEFAULT, label: 'Closing Shift', archived: false }, ...saved.worlds]);
      const shown = [DEFAULT, ...saved.worlds.filter((w) => !w.archived).map((w) => w.id)];
      for (const id of shown) now.in(id);
      now.close();
      for (const [name, text] of Object.entries(fx.files)) assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), text, name);
      for (const [name, was] of Object.entries(fx.databases)) unchanged(path.join(root, name), was, `opening ${round}, ${name}`);
      for (const id of shown) {
        const folder = id === DEFAULT ? root : path.join(root, '.multiverse', id);
        for (const name of MAIN) assert.deepEqual(layoutOf(path.join(folder, name)), layoutOf(path.join(fresh, name)), `opening ${round}, ${id}/${name}`);
      }
    }
  });
}

// A moment after a fixture was saved, so that its queued nights are still ahead.
const savedAt = (fx) => Math.max(...fx.databases['mall.db'].rows.receipts.map((r) => new Date(JSON.parse(r.payload).created).getTime())) + MINUTE;

for (const app of versions) {
  test(`the stores read back what version ${app} saved, and go on working from it`, (t) => {
    const fx = load(app);
    const has = (step) => fx.steps.includes(step + '=ok');
    const root = rebuild(fx, path.join(tempDir('profile-up-'), 'profile'));
    let clock = savedAt(fx);
    const { worlds, in: world } = open(t, root, () => clock);
    const m = world(DEFAULT);
    const mall = m.world;
    const saved = fx.databases['mall.db'].rows;

    // Projects and receipts, then one more run on the oldest sample.
    const { projects, receipts, paused } = mall.summary();
    assert.deepEqual(projects.map((p) => p.mode).sort(), saved.projects.map((p) => p.mode).sort());
    assert.equal(paused, false);
    for (const row of saved.receipts) {
      const { id, project, parent, choice, ...rest } = plain(mall.receipt(row.id));
      assert.deepEqual({ id, project, parent, choice }, { id: row.id, project: row.project, parent: row.parent, choice: row.choice });
      for (const [key, value] of Object.entries(JSON.parse(row.payload))) assert.deepEqual(rest[key], value, `receipt ${id}: ${key}`);
    }
    const of = (mode) => projects.find((p) => p.mode === mode)?.id;
    const one = of('single');
    const again = mall.run(one, true);
    assert.equal(again.status, 'review');
    assert.equal(again.id, Math.max(...receipts.map((r) => r.id)) + 1);
    const night = mall.schedule(one, { due: clock + DAY, approved: true });
    mall.cancelJob(night);
    assert.equal(mall.jobs().find((j) => j.id === night).status, 'cancelled');
    assert.equal(mall.claim('varied').mode, 'varied');

    const mine = (n) => mall.receipt(n).project === one;
    const first = saved.receipts.find((r) => mine(r.id)).id;
    if (has('worktree')) assert.ok(mall.verifyWorktree(again.id, true));

    if (has('staff')) {
      const { profiles, sessions } = m.staff.summary(one);
      assert.deepEqual(profiles.map((p) => [p.label, p.role]), [['Ada', 'Builder'], ['Bo', 'Reviewer']]);
      const [session] = sessions;
      assert.equal(sessions.length, 1);
      assert.deepEqual([session.title, session.status, session.receipt, session.staff], ['Read the checklist', 'queued', first, profiles[1].id]);
      assert.deepEqual(session.history.map((h) => h.kind), fx.databases['staff.db'].rows.staff_history.filter((e) => e.session === session.id).map((e) => e.kind));
      m.staff.transition(one, { session: session.id, expected: session.version, next: 'active', note: 'Picked up again.' });
      assert.equal(m.staff.summary(one).sessions[0].status, 'active');
    }

    if (has('layout-seed')) {
      const { seed, rooms, canUndo } = m.layout.state();
      assert.deepEqual([seed, rooms.b, rooms.c, canUndo], [SEED, 'lamp', 'plant', true]);
      m.layout.set('b', 'sofa');
      assert.equal(m.layout.state().rooms.b, 'sofa');
      m.layout.undo();
      assert.deepEqual(m.layout.state().rooms, rooms);
      const wings = () => [[3, -2], [4, -2], [5, -2], [6, -2]].map((at) => m.layout.wingState(SEED, at));
      const nothing = m.layout.wingState(SEED, [9, 9]);
      const want = has('wing-many') ? ['plant', 'lamp', 'plant', 'plant'] : has('wing') ? ['sofa', 'lamp', nothing, nothing] : [nothing, nothing, nothing, nothing];
      assert.deepEqual(wings(), want);
      if (has('wing-many')) {
        m.layout.wingUndo(SEED);
        assert.deepEqual(wings(), ['sofa', 'lamp', nothing, nothing]);
      }
      m.layout.wingSet(SEED, [6, -2], 'sofa');
      assert.equal(m.layout.wingState(SEED, [6, -2]), 'sofa');
    }
    if (!has('layout-seed')) m.layout.seed(SEED);
    const built = () => m.build.list(SEED).map((b) => [b.cx, b.cy, b.kind]);
    assert.deepEqual(built(), has('building') ? [[7, 3, 'server_room'], [8, 3, 'commons']] : []);
    if (has('building')) m.build.demolish(SEED, [7, 3]);
    m.build.build(SEED, [7, 3], { kind: 'commons' });
    assert.deepEqual(built()[0], [7, 3, 'commons']);

    if (has('pack')) {
      const packs = () => m.eco.summary().packs.map((p) => [p.version, p.active]).sort();
      assert.deepEqual(packs(), [['1.0.0', false], ['1.1.0', true]]);
      const { id: kit, permissions } = m.eco.summary().packs.find((p) => p.version === '1.0.0');
      m.eco.rollback(kit, '1.0.0', permissions);
      assert.deepEqual(packs(), [['1.0.0', true], ['1.1.0', false]]);
      const desk = () => m.eco.summary().studios[0];
      const { id, label, activeEvaluation: before, evaluations, links, enrollment } = desk();
      assert.deepEqual([label, before, evaluations.length, links.map((l) => l.receipt)], ['Release desk', 1, 1, [first]]);
      assert.equal(!!enrollment && !!evaluations[0].academy, has('academy'));
      m.eco.linkReceipt(id, again.id);
      const second = m.eco.evaluate(id, again.id);
      if (!has('academy')) m.eco.enroll(id, true);
      m.eco.assess(id, second.id, true);
      m.eco.promote(id, second.id, true);
      assert.equal(desk().activeEvaluation, second.id);
      m.eco.revert(id, second.id, true);
      assert.equal(desk().activeEvaluation, before);
    }

    if (has('recipe')) {
      const { recipes, notes, runs, drafts } = m.workflow.list(one);
      assert.deepEqual(recipes.map((r) => [r.version, r.criterion]), [[2, 'Every link opens and has a name.'], [1, 'Every link in the README opens.']]);
      assert.deepEqual([notes.length, runs.length, drafts.length], [1, 1, 1]);
      assert.deepEqual(m.workflow.search(one, 'eleven').map((n) => n.text), ['The service desk opens at eleven.']);
      assert.match(JSON.stringify(m.workflow.releaseRead(one, drafts[0].id)), /The opening checklist link works again\./);
      m.workflow.note(one, 'The lamp by the desk is new.');
      assert.equal(m.workflow.search(one, 'lamp').length, 1);
      assert.ok(m.workflow.execute(one, { id: recipes[0].id, approved: true }));
    }
    if (has('graph')) {
      const { versions: graphs, runs: [waiting, ...others] } = m.graphs.list(one);
      assert.deepEqual(graphs.map((g) => [g.revision, g.definition.name])[0], [2, 'Handoff, second try']);
      assert.deepEqual([waiting.status, others.length], ['waiting', 0]);
      assert.deepEqual(m.graphs.list(of('varied')).runs.map((r) => r.status), ['complete']);
      m.graphs.decide(one, { run: waiting.id, step: 'owner-review', approved: true });
      assert.equal(m.graphs.list(one).runs[0].status, 'complete');
    }

    if (has('staff')) {
      const roster = rosterOf(m, one);
      const [ada, bo] = roster.profiles;
      // First at the moment the colony was saved, when nothing in it has moved yet.
      const colony = fx.databases['colony.db']?.rows;
      const later = clock;
      if (has('colony')) clock = colony.colony_state[0].at;
      m.colony.sync(one, roster);
      const view = m.colony.view(one, roster);
      const faction = (name) => view.factions.find((f) => f.name === name);
      const worker = view.crew.find((c) => c.id === ada.id);
      if (has('colony')) {
        assert.equal(worker.job, 'generator');
        assert.equal(worker.faction, faction('Lanterns').id);
        assert.equal(faction('Tide Table').color, '#66ccff');
        const kept = colony.crew_needs.find((n) => n.staff === ada.id);
        assert.deepEqual([worker.energy, worker.mood, worker.social], [kept.energy, kept.mood, kept.social]);
        const { tick, rations, power, parts } = colony.colony_state[0];
        assert.deepEqual([view.tick, view.resources], [tick, { rations, power, parts }]);
        clock = later;
      }
      clock += 10 * MINUTE;
      m.colony.sync(one, roster);
      assert.ok(m.colony.view(one, roster).tick > view.tick, 'the colony stood still');
      m.colony.assignJob(one, roster, { staff: bo.id, job: 'archive' });
      assert.equal(m.colony.view(one, roster).crew.find((c) => c.id === bo.id).job, 'archive');
      const said = () => m.colony.chatLog(one, roster, ada.id).map((c) => c.text);
      assert.deepEqual(said(), has('colony-chat') ? ['How is the generator?', 'Warm, and a little loud.'] : []);
      m.colony.chatSave(one, roster, ada.id, 'And today?', { route: 'none', model: 'none', text: 'Quieter.' });
      assert.deepEqual(said().slice(-2), ['And today?', 'Quieter.']);
      assert.deepEqual(m.life.bonds().map((b) => [b.scene, b.decoration]), has('crew-life') ? [['watched', 'placed']] : []);
      if (!has('crew-life')) m.life.offer({ a: ada.id, b: bo.id });
      assert.equal(m.life.bonds().length, 1);
    }
    const bay = () => m.expansion.open(SEED, 'N', 2).rooms[1];
    if (has('passage-gate')) {
      assert.deepEqual([bay().name, bay().use, bay().discovered], ['Quiet workshop', 1, true]);
      const [memory, second, ...rest] = m.research.overview();
      assert.ok(memory.kept && second.report);
      assert.ok(rest.every((r) => !r.report && !r.kept));
      assert.equal(m.casebook.view().ticket, 'placed');
    } else {
      assert.equal(bay().discovered, false);
      m.expansion.change(SEED, { action: 'visit', side: 'N', block: 2 });
      m.expansion.change(SEED, { action: 'discover', side: 'N', block: 2, room: 1 });
      assert.equal(bay().discovered, true);
      assert.ok(m.research.overview().every((r) => !r.report && !r.kept));
    }
    assert.deepEqual(m.casebook.bureauView(() => null), has('midnight-folio') ? { enabled: true, phase: 'empty', source: null } : { enabled: false });
    // The saved city: what a version could save is still there, and a table it did not have reads as empty.
    const town = m.city.state().edits;
    assert.equal(town.rooms['central.user-settings']?.added?.[0]?.part, has('city-rooms') ? 'sofa' : undefined);
    assert.deepEqual([town.homes, town.wear], has('city-persons') ? [{ 'agent-1': 'central.user-settings' }, { 'agent-1': { top: 2, bottom: 4, hat: 'cap' } }] : [{}, {}]);
    const { motion, scale, sound } = display.load(root);
    assert.deepEqual([motion, scale, sound.on, sound.volume], has('display') ? ['reduce', 125, true, 30]
      : [display.DEFAULTS.motion, display.DEFAULTS.scale, display.DEFAULTS.sound.on, display.DEFAULTS.sound.volume]);

    // The world left open, and the one put away.
    if (has('second-world')) {
      const list = () => Object.fromEntries(worlds.list().worlds.map((w) => [w.label, w]));
      const { 'Night Annex': annex, 'Old Annex': old } = list();
      assert.equal(worlds.activeId, annex.id);
      const other = world(annex.id);
      const [project] = other.world.summary().projects;
      assert.deepEqual([other.world.summary().paused, other.world.summary().receipts.length], [true, 1]);
      assert.deepEqual(other.staff.summary(project.id).profiles.map((p) => p.label), ['Cy']);
      assert.equal(other.layout.state().rooms.a, 'sofa');
      worlds.restore(old.id);
      worlds.switch(old.id);
      assert.deepEqual([list()['Old Annex'].archived, worlds.active.summary().projects.length], [false, 0]);
    } else assert.equal(worlds.list().worlds.length, 1);
  });
}

for (const app of versions.filter((v) => load(v).steps.includes('night-queued=ok'))) {
  test(`a night queued by version ${app} runs at its hour in this build, and one whose hour has passed is not run late`, (t) => {
    const fx = load(app);
    const queued = fx.databases['mall.db'].rows.night_jobs.filter((j) => j.status === 'queued').sort((a, b) => a.due - b.due);
    const settled = fx.databases['mall.db'].rows.night_jobs.filter((j) => j.status !== 'queued');
    assert.equal(queued.length, fx.steps.includes('night-series=ok') ? 4 : 1);
    const at = (moment, look) => {
      const root = rebuild(fx, path.join(tempDir('profile-up-'), 'profile'));
      let clock = moment;
      const app = open(t, root, () => clock);
      const mall = app.in(DEFAULT).world;
      const status = () => queued.map((j) => mall.jobs().find((x) => x.id === j.id).status);
      look(mall, status, (next) => { clock = next; });
      assert.deepEqual(settled.map((j) => mall.jobs().find((x) => x.id === j.id).status), settled.map((j) => j.status));
      app.close();
    };
    at(savedAt(fx), (mall, status, wind) => {
      mall.tick();
      assert.ok(status().every((s) => s === 'queued'), 'a night ran before its hour');
      const count = mall.summary().receipts.length;
      wind(queued[0].due);
      mall.tick();
      assert.equal(status()[0], 'finished');
      assert.equal(mall.summary().receipts.length, count + 1);
      assert.ok(status().slice(2).every((s) => s === 'queued'));
    });
    at(queued.at(-1).cutoff + DAY, (mall, status) => {
      const count = mall.summary().receipts.length;
      mall.tick();
      assert.ok(status().every((s) => s === 'missed'), status().join());
      assert.equal(mall.summary().receipts.length, count);
    });
  });
}

// Made the way the older build made it: databases by VACUUM INTO, everything else as it is.
function recoveryCopy(fx, box, spoil = () => {}) {
  const root = rebuild(fx, path.join(box, 'profile'));
  spoil(root);
  const copy = path.join(box, 'copy');
  fs.mkdirSync(copy);
  const { entries, ...head } = fx.recovery;
  const listed = entries.map((file) => {
    const to = path.join(copy, file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (fx.databases[file]) reading(path.join(root, file), (db) => db.prepare('VACUUM INTO ?').run(to));
    else fs.copyFileSync(path.join(root, file), to);
    const bytes = fs.readFileSync(to);
    return { file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  fs.writeFileSync(path.join(copy, 'manifest.json'), JSON.stringify({ ...head, entries: listed }, null, 2));
  return copy;
}

for (const app of versions.filter((v) => load(v).recovery)) {
  test(`a recovery copy written by version ${app} is accepted and restored by this build`, (t) => {
    const fx = load(app);
    const box = tempDir('profile-copy-');
    const { entries } = fx.recovery;
    const copy = recoveryCopy(fx, box);

    assert.ok(inspectBackup(copy));
    const into = path.join(box, 'restored');
    restoreBackup(copy, into);
    const brought = MAIN.filter((name) => entries.includes(name));
    assert.deepEqual(brought, fx.recovery.version === 1 ? ['mall.db'] : MAIN.filter((name) => fx.databases[name]));
    // Restoring pauses the world and calls off its queued nights; every other row is as it was.
    const was = structuredClone(fx.databases);
    was['mall.db'].rows.runtime[0].paused = 1;
    for (const job of was['mall.db'].rows.night_jobs) {
      if (job.status === 'queued') Object.assign(job, { status: 'cancelled', reason: 'Restored backup; re-authorize before scheduling.' });
    }
    for (const name of brought) unchanged(path.join(into, name), was[name], `restored ${name}`);
    const back = open(t, into);
    const m = back.in(DEFAULT);
    assert.equal(m.world.summary().paused, true);
    m.world.pause(false);
    const one = m.world.summary().projects.find((p) => p.mode === 'single').id;
    assert.equal(m.world.run(one, true).status, 'review');
    assert.equal(m.staff.summary(one).profiles.length, entries.includes('staff.db') ? 2 : 0);
    const next = path.join(box, 'next');
    fs.mkdirSync(next);
    assert.ok(inspectBackup(exportBackup(m.world, next).folder));
  });
}

test('a recovery copy without one of the tables a store has always had is refused', () => {
  const fx = load('0.27.0');
  const always = fx.databases['colony.db'].objects.filter(([type, name]) => type === 'table').map(([, name]) => name);
  assert.equal(always.length, 7);
  for (const table of always) {
    const copy = recoveryCopy(fx, tempDir('profile-spoilt-'), (root) => {
      const db = new DatabaseSync(path.join(root, 'colony.db'));
      try { db.exec(`DROP TABLE ${table}`); } finally { db.close(); }
    });
    assert.throws(() => inspectBackup(copy), /did not pass verification: colony\.db/, table);
  }
});
