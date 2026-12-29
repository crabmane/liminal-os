'use strict';
// Saves a small profile as test/fixtures/profile-upgrade/profile-<version>.json, written by the
// stores of a checkout of this repository: this one, or an older revision.
//
//   node test/fixtures/profile-upgrade/capture.js [path to a checkout] [revision]
//
// Run it in the same change that adds a table or a column to a store in src/core, so
// test/profile-upgrade.test.js always has a profile saved with the newest layout.
//
// The harness database has its own numbered schemas and its own capture script beside this one
// (../harness-upgrade); it is left out here. Everything else the main app keeps has no list of
// upgrade steps: a store creates what is missing when it opens. So a fixture holds the full text
// of every table, index and trigger as that revision made it, every row, and the plain files.
//
// The stores are driven in a child process with a bare environment, through the methods the
// window calls. A step an older revision has no method for is skipped; a step that fails stops
// the capture. No model and no network. A fixture never holds a path of the machine that made
// it: the script stops rather than write one.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// ---- the child: one profile, saved by the checkout's own code ---------------------------------
function drive(source, profile) {
  const core = (name) => {
    const file = path.join(source, 'src', 'core', name + '.js');
    return fs.existsSync(file) ? require(file) : {};
  };
  const steps = [];
  const step = (label, has, work) => {
    if (!has) { steps.push(label + '=skipped'); return undefined; }
    try { const got = work(); steps.push(label + '=ok'); return got; } catch (e) { throw Error(`${label} failed: ${e.message}`); }
  };
  const can = (thing, method) => typeof thing?.[method] === 'function';
  // A clock that can be moved on, so a scheduled run can come due while the capture is running.
  let ahead = 0;
  const now = () => Date.now() + ahead;
  const MINUTE = 60000, DAY = 86400000;
  const { Mall } = core('shift');
  const { Multiverse } = core('multiverse');
  const worlds = Multiverse ? new Multiverse(profile, { now }) : null;
  const mall = worlds ? worlds.active : new Mall(profile, { now });
  const modules = [];

  // Sample projects: one repaired, one that asked which guide to use and, once there were such, one varied.
  const knows = (mode) => fs.readFileSync(path.join(source, 'src', 'core', 'shift.js'), 'utf8').includes(`'${mode}'`);
  const [one, two, varied] = ['single', 'two', 'varied'].map((mode) => step('claim-' + mode, knows(mode), () => mall.claim(mode)));
  const receipt = step('run', true, () => mall.run(one.id, true));
  const asked = step('run-asks', true, () => mall.run(two.id, true));
  step('run-answered', asked.status === 'choice', () => mall.run(two.id, true, asked.id, asked.candidates[1]));
  step('run-varied', !!varied, () => mall.run(varied.id, true));

  // Night Shift: one run dispatched, one missed, one cancelled, one still queued.
  const nights = can(mall, 'schedule');
  step('night-finished', nights, () => {
    mall.schedule(one.id, { due: now() + 6000, approved: true });
    ahead += 7000;
    mall.tick();
  });
  step('night-missed', nights, () => {
    mall.schedule(two.id, { due: now() + 6000, approved: true });
    ahead += 30 * MINUTE;
    mall.tick();
  });
  step('night-cancelled', nights, () => mall.cancelJob(mall.schedule(varied.id, { due: now() + DAY, approved: true })));
  step('night-queued', nights, () => mall.schedule(one.id, { due: now() + DAY, approved: true }));
  step('night-series', nights && can(mall, 'cancelSeries'), () => mall.schedule(two.id, { due: now() + DAY, approved: true, nights: 3 }));
  step('worktree', can(mall, 'verifyWorktree'), () => mall.verifyWorktree(receipt.id, true));

  // The stores of one world, opened as the window of that revision opened them.
  function open(world) {
    const { LayoutStore } = core('layout'), { StaffDesk } = core('staff'), { Ecosystem } = core('ecosystem');
    const { ConstructionStore } = core('construction'), { Colony } = core('colony'), { CrewLife } = core('crew-life');
    const { Casebook } = core('casebook'), { ColonyExpansion } = core('colony-expansion'), { ColonyResearch } = core('colony-research');
    const { Workflows } = core('workflows'), { WorkflowGraphs } = core('workflow-graph'), { CityStore } = core('city-store'), { HomeStore } = core('home-store');
    if (!LayoutStore) return {};
    const layout = new LayoutStore(world.root);
    const staff = new StaffDesk(world.root, {
      project: (id) => world.summary().projects.find((p) => p.id === id),
      receipt: (n) => world.receipt(n),
      receipts: (id) => world.summary().receipts.filter((r) => r.project === id),
    });
    const eco = new Ecosystem(world.root, { receiptFor: (n) => world.receipt(n), projectFor: (id) => world.project(id) });
    const colony = Colony ? new Colony(world.root) : null;
    const set = { layout, staff, eco, colony,
      build: ConstructionStore ? new ConstructionStore(layout) : null,
      city: CityStore ? new CityStore(layout) : null,
      home: HomeStore ? new HomeStore(layout) : null,
      life: CrewLife ? new CrewLife(colony.db) : null,
      casebook: Casebook ? new Casebook(colony.db) : null,
      expansion: ColonyExpansion ? new ColonyExpansion(colony.db) : null,
      research: ColonyResearch ? new ColonyResearch(colony.db) : null,
      workflow: new Workflows(world), graphs: new WorkflowGraphs(world) };
    modules.push(set);
    return set;
  }
  const m = open(mall);

  const ada = step('staff', can(m.staff, 'create'), () => m.staff.create(one.id, { label: 'Ada', role: 'Builder' }));
  const bo = step('staff-second', can(m.staff, 'create'), () => m.staff.create(one.id, { label: 'Bo', role: 'Reviewer' }));
  const session = step('staff-task', can(m.staff, 'assign'), () => m.staff.assign(one.id, { staff: ada, title: 'Read the checklist', scope: 'Only the README of this sample.', receipt: receipt.id }));
  const latest = () => { const s = m.staff.summary(one.id).sessions.find((x) => x.id === session); return s.history.reduce((n, h) => Math.max(n, h.id), 0); };
  step('staff-active', can(m.staff, 'transition'), () => m.staff.transition(one.id, { session, expected: latest(), next: 'active', note: 'Started reading.' }));
  step('staff-transcript', can(m.staff, 'attachTrace'), () => {
    const picked = path.join(path.dirname(profile), 'transcript.jsonl');
    fs.writeFileSync(picked, [{ type: 'system', subtype: 'init', session_id: 'made-up' }, { type: 'result', subtype: 'success', is_error: false }].map((e) => JSON.stringify(e) + '\n').join(''));
    m.staff.attachTrace(one.id, { session, expected: latest() }, { pickedPath: picked, approved: true, provider: 'claude' });
  });
  step('staff-handoff', can(m.staff, 'transition'), () => m.staff.transition(one.id, { session, expected: latest(), next: 'handoff', staff: bo, note: 'Please check the link.' }));

  const SEED = 'glass-atrium';
  step('layout-seed', can(m.layout, 'seed'), () => m.layout.seed(SEED));
  step('layout-set', can(m.layout, 'set'), () => { m.layout.set('b', 'lamp'); m.layout.set('c', 'plant'); });
  step('wing', can(m.layout, 'wingSet'), () => { m.layout.wingSet(SEED, [3, -2], 'sofa'); m.layout.wingSet(SEED, [4, -2], 'lamp'); });
  step('wing-many', can(m.layout, 'wingSetMany'), () => m.layout.wingSetMany(SEED, [[5, -2], [6, -2], [3, -2]], 'plant'));
  step('building', !!m.build, () => { m.build.build(SEED, [7, 3], { kind: 'server_room' }); m.build.build(SEED, [8, 3], { kind: 'commons' }); });
  step('city', !!m.city, () => { m.city.alter('central.city-hall', { name: 'Town Hall' }); m.city.place({ name: 'Annex', type: 'vacant', style: 'house', floors: 2, x: 212, z: -236, w: 8, d: 8 }); });
  // City building tools: a placed building turned, an agent given a workplace, an outer district named, a block
  // laid out, a theme, a street part, and one imported model standing in the street (a part of the app's own kit).
  step('city-build', can(m.city, 'addModel'), () => {
    m.city.move(m.city.state().edits.buildings[0].id, { rot: 1 });
    m.city.assign('agent-sample', 'central.city-hall');
    m.city.nameDistrict('outer_4_0', { name: 'Harbour', color: '#7fb8d9' });
    m.city.landscape(8, -3, { pattern: 'park', street: 'walk' });
    m.city.setTheme('dusk');
    m.city.addProp({ part: 'bench', x: 232, z: -216, rot: 1 });
    const model = m.city.addModel('Awning', new Uint8Array(fs.readFileSync(path.join(source, 'assets', 'city', 'kit', 'awning.glb'))));
    m.city.placeModel({ asset: model.id, x: 236, z: -226 });
  });
  // The city past its first plan: an outer district zoned by its owner, and one unmarked passage found.
  step('city-expand', can(m.city, 'found'), () => {
    m.city.nameDistrict('outer_4_0', { name: 'Harbour', color: '#7fb8d9', zone: 'suburb' });
    const contract = require(path.join(source, 'src', 'core', 'city', 'index.mjs')), now = m.city.state();
    m.city.found([...contract.passagesOf(now.seed, now.edits, 0, 0).keys()][0]);
  });
  // A room furnished by its owner: one piece of the kit stood in it and one generated piece taken out.
  step('city-rooms', can(m.city, 'furnish'), () => {
    m.city.furnish('central.user-settings', { part: 'sofa', x: 4, z: 15, rot: 1 });
    m.city.unfurnish('central.user-settings', 'desk@6,6');
  });
  // An agent with a home of the owner's choosing and clothing chosen for its character.
  step('city-persons', can(m.city, 'dress'), () => {
    m.city.house('agent-1', 'central.user-settings');
    m.city.dress('agent-1', { top: 2, bottom: 4, hat: 'cap' });
  });

  // The owner's own room: furniture placed, moved, recoloured and written on, a new wall, a picture hung, a note,
  // the PC's settings, one change taken back, and one message to an agent remembered with the task it became.
  step('home', can(m.home, 'keepTalk'), () => {
    const { id: picture } = m.home.savePicture({ name: 'First moon', side: 16, dots: 'e'.repeat(40) + '.'.repeat(216) });
    const contract = require(path.join(source, 'src', 'core', 'home', 'room.mjs')), { CATALOG } = require(path.join(source, 'src', 'core', 'home', 'catalog.mjs'));
    const frame = CATALOG.find((p) => p.picture && p.sits === 'wall'), sign = CATALOG.find((p) => p.text && p.sits === 'wall');
    m.home.change([{ do: 'add', part: 'lamp_floor', x: 4, z: 4, c: { $a: '#ffaa66' } }, { do: 'add', part: frame.id, x: 2, z: 0, y: 1.4, pic: picture }, { do: 'add', part: sign.id, x: 5, z: 0, y: 1.6, text: 'Back soon' }]);
    m.home.change({ do: 'finish', trim: '#334455' });
    m.home.change({ do: 'setting', name: 'Room 13', mood: 'dusk', size: { w: 8, d: 7 }, me: { hat: 'cap' } });
    m.home.change({ do: 'move', id: 't1', x: 3, z: 3, rot: 1 });
    m.home.undo();
    m.home.setDesk({ name: 'MIDNIGHT', accent: 'mint', scan: false, picture, icons: { chat: [2, 1] } });
    m.home.saveNote({ title: 'To do', text: 'Water the plant.\nHang the moon.' });
    m.home.keepTalk('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Good evening');
    if (contract.FORMAT !== 'liminal-room/1') throw Error('the room has another format');
  });

  step('pack', can(m.eco, 'install'), () => {
    for (const version of ['1.0.0', '1.1.0']) {
      const { manifest, digest } = m.eco.preview('sample:' + version);
      m.eco.install(manifest, digest, manifest.permissions);
    }
  });
  const studio = step('studio', can(m.eco, 'createStudio'), () => m.eco.createStudio('documentation-release', 'Release desk', one.id));
  step('studio-receipt', !!studio, () => m.eco.linkReceipt(studio.id, receipt.id));
  const judged = step('studio-evaluation', !!studio, () => m.eco.evaluate(studio.id, receipt.id));
  step('academy', can(m.eco, 'enroll'), () => { m.eco.enroll(studio.id, true); m.eco.assess(studio.id, judged.id, true); });
  step('promotion', !!studio, () => m.eco.promote(studio.id, judged.id, true));

  const recipe = step('recipe', can(m.workflow, 'save'), () => m.workflow.save({ name: 'Check the links', criterion: 'Every link in the README opens.' }));
  step('recipe-edited', !!recipe, () => m.workflow.save({ name: 'Check the links', criterion: 'Every link opens and has a name.', previous: recipe.id }));
  step('note', can(m.workflow, 'note'), () => m.workflow.note(one.id, 'The service desk opens at eleven.'));
  step('recipe-run', can(m.workflow, 'execute'), () => m.workflow.execute(one.id, { id: recipe.id, approved: true }));
  step('release-draft', can(m.workflow, 'releaseDraft'), () => m.workflow.releaseDraft(one.id, { notes: 'The opening checklist link works again.', receiptId: receipt.id, approved: true }));
  const graph = step('graph', can(m.graphs, 'save'), () => {
    const first = m.graphs.save({ definition: m.graphs.list(one.id).template });
    return m.graphs.save({ definition: { ...m.graphs.list(one.id).template, name: 'Handoff, second try' }, previous: first.id });
  });
  step('graph-waiting', !!graph, () => {
    m.graphs.start(one.id, { version: graph.id, sha: graph.sha, approved: true });
  });
  step('graph-finished', !!graph, () => {
    const run = m.graphs.start(varied.id, { version: graph.id, sha: graph.sha, approved: true });
    m.graphs.decide(varied.id, { run: run.id, step: 'owner-review', approved: true });
  });

  const roster = () => { const s = m.staff.summary(one.id); return { profiles: s.profiles, sessions: s.sessions, receipts: mall.summary().receipts.filter((r) => r.project === one.id) }; };
  step('colony', can(m.colony, 'sync'), () => m.colony.sync(one.id, roster()));
  step('colony-job', can(m.colony, 'assignJob'), () => m.colony.assignJob(one.id, roster(), { staff: ada, job: 'generator' }));
  step('colony-factions', can(m.colony, 'createFaction'), () => {
    m.colony.createFaction(one.id, roster(), { name: 'Lanterns', color: '#ffcc66', motto: 'Leave a light on.' });
    const view = m.colony.createFaction(one.id, roster(), { name: 'Tide Table', color: '#66ccff', motto: '' });
    m.colony.assignFaction(one.id, roster(), { staff: ada, faction: view.factions.find((f) => f.name === 'Lanterns').id });
  });
  step('colony-chat', can(m.colony, 'chatSave'), () => m.colony.chatSave(one.id, roster(), ada, 'How is the generator?', { route: 'none', model: 'none', text: 'Warm, and a little loud.' }));
  step('crew-life', !!m.life, () => { m.life.offer({ a: ada, b: bo }); m.life.choose({ a: ada, b: bo, part: 'scene', to: 'watched' }); m.life.choose({ a: ada, b: bo, part: 'decoration', to: 'placed' }); });
  step('casebook', !!m.casebook, () => {
    for (const move of [{ at: 'hypernet' }, { at: 'nexus' }, { at: 'residential' }]) m.casebook.step({ do: 'act', ...move });
  });
  step('midnight-folio', can(m.casebook, 'bureauStep'), () => m.casebook.bureauStep({ do: 'bureau-enable' }, () => null));
  step('passage-gate', !!m.expansion, () => {
    m.expansion.change(SEED, { action: 'visit', side: 'N', block: 2 });
    m.expansion.change(SEED, { action: 'discover', side: 'N', block: 2, room: 1 });
    m.expansion.change(SEED, { action: 'build', side: 'N', block: 2, room: 1, name: 'Quiet workshop', use: 1 });
  });
  step('research', !!m.research, () => {
    const [first, second] = m.research.overview().map((p) => p.id);
    const ran = m.research.change({ id: first, action: 'run' }).find((p) => p.id === first);
    m.research.change({ id: first, action: 'adopt', reportId: ran.report.id });
    m.research.change({ id: second, action: 'run' });
  });

  // A second world, paused, with a project of its own; a third one archived; the second left active.
  step('second-world', !!worlds, () => {
    const made = worlds.create('Night Annex');
    worlds.switch(made.id);
    const other = worlds.active;
    const project = other.claim('single');
    other.pause(false);
    other.run(project.id, true);
    other.pause(true);
    const own = open(other);
    own.staff.create(project.id, { label: 'Cy', role: 'Researcher' });
    own.layout.set('a', 'sofa');
  });
  step('archived-world', can(worlds, 'archive'), () => worlds.archive(worlds.create('Old Annex').id));
  const display = core('display');
  step('display', can(display, 'save'), () => display.save(profile, display.merge(display.DEFAULTS, { motion: 'reduce', scale: 125, sound: { on: true, volume: 30 } })));

  // The copy the window's recovery button writes for the first world. Its databases hold the rows
  // above, so only its manifest is kept, without the sizes and sums of files that are not.
  const { exportBackup } = core('backup');
  const recovery = step('recovery-copy', !!exportBackup, () => {
    const parent = path.join(path.dirname(profile), 'recovery');
    fs.mkdirSync(parent);
    const copy = exportBackup(mall, parent);
    const manifest = JSON.parse(fs.readFileSync(path.join(copy.folder, 'manifest.json'), 'utf8'));
    for (const e of manifest.entries) if (Object.keys(e).join() !== 'file,bytes,sha256') throw Error('A recovery copy lists more than files, sizes and sums; keep the rest here too.');
    return { ...manifest, entries: manifest.entries.map((e) => e.file) };
  });

  for (const set of modules) for (const store of [set.layout, set.staff, set.eco, set.colony]) if (can(store, 'close')) store.close();
  if (worlds) worlds.close(); else mall.close();
  process.stdout.write(JSON.stringify({ steps, recovery: recovery ?? null }));
}

// ---- the parent: the saved profile as one readable file ---------------------------------------
function capture() {
  const source = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '..'));
  const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-capture-')));
  const profile = path.join(scratch, 'profile');
  fs.mkdirSync(profile);
  try {
    const { DatabaseSync } = require('node:sqlite');
    const env = { PATH: process.env.PATH, HOME: scratch, USERPROFILE: scratch, TMPDIR: scratch, TEMP: scratch, TMP: scratch, LANG: 'C.UTF-8' };
    const r = spawnSync(process.execPath, [__filename, '--drive', source, profile], { cwd: scratch, env, encoding: 'utf8', timeout: 120000 });
    if (r.status !== 0) throw Error(`The profile was not saved: ${(r.stderr || r.error?.message || '').trim().split('\n').slice(0, 12).join('\n')}`);
    const { steps, recovery } = JSON.parse(r.stdout);

    const databases = {}, files = {}, folders = [];
    const walk = (dir, under) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const name = under + e.name, full = path.join(dir, e.name);
        if (e.isDirectory()) { folders.push(name); walk(full, name + '/'); } else if (/\.(db|sqlite)$/.test(e.name)) databases[name] = read(full);
        else if (/\.(db|sqlite)-(wal|shm)$/.test(e.name)) throw Error(`${name} was left open.`);
        else {
          const text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(full));
          files[name] = text;
        }
      }
    };
    const read = (file) => {
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        const objects = db.prepare("SELECT type,name,tbl_name AS tbl,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY rowid").all().map((o) => [o.type, o.name, o.tbl, o.sql]);
        const rows = {};
        for (const [type, name] of objects) {
          if (type !== 'table') continue;
          // A table made WITHOUT ROWID is read in the order of its key.
          const bare = db.prepare('SELECT wr FROM pragma_table_list WHERE name=?').get(name).wr;
          const got = db.prepare(`SELECT * FROM "${name}"${bare ? '' : ' ORDER BY rowid'}`).all();
          for (const row of got) for (const [k, v] of Object.entries(row)) if (v !== null && typeof v === 'object') throw Error(`${name}.${k} holds bytes this script cannot write down.`);
          if (got.length) rows[name] = got;
        }
        return { version: db.prepare('PRAGMA user_version').get().user_version, objects, rows };
      } finally { db.close(); }
    };
    walk(profile, '');

    const git = spawnSync('git', ['-C', source, 'rev-parse', '--short=9', 'HEAD'], { encoding: 'utf8' });
    const revision = process.argv[3] || (git.status === 0 ? git.stdout.trim() : 'unknown');
    const app = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).version;
    // One object and one row per line, so a change to a fixture can be read in a diff.
    const list = (items, pad) => items.map((x) => pad + JSON.stringify(x)).join(',\n');
    const base = ([name, d]) => [`  ${JSON.stringify(name)}: {`, `   "version": ${d.version},`, '   "objects": [', list(d.objects, '    '), '   ],', '   "rows": {',
      Object.entries(d.rows).map(([t, rows]) => `    ${JSON.stringify(t)}: [\n${list(rows, '     ')}\n    ]`).join(',\n'), '   }', '  }'].join('\n');
    const text = ['{', ` "app": ${JSON.stringify(app)},`, ` "revision": ${JSON.stringify(revision)},`, ` "steps": ${JSON.stringify(steps)},`,
      ` "recovery": ${JSON.stringify(recovery)},`, ` "folders": ${JSON.stringify(folders)},`, ' "files": {',
      Object.entries(files).map(([name, body]) => `  ${JSON.stringify(name)}: ${JSON.stringify(body)}`).join(',\n'), ' },',
      ' "databases": {', Object.entries(databases).map(base).join(',\n'), ' }', '}'].join('\n') + '\n';
    JSON.parse(text);
    for (const place of new Set([scratch, os.tmpdir(), os.homedir(), source, os.hostname()])) {
      if (place && (text.includes(place) || text.includes(JSON.stringify(place).slice(1, -1)))) throw Error(`The profile holds a name or path of this machine (${place}); nothing was written.`);
    }
    const out = path.join(__dirname, `profile-${app}.json`);
    fs.writeFileSync(out, text);
    console.log(`${path.basename(out)}: revision ${revision}, ${Object.keys(databases).length} databases, ${Object.keys(files).length} files, ${text.length} bytes`);
    console.log(`  steps: ${steps.join(' ')}`);
    for (const [name, d] of Object.entries(databases)) console.log(`  ${name}: ${Object.entries(d.rows).map(([t, rows]) => `${t} ${rows.length}`).join(', ') || 'no rows'}`);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[2] === '--drive') drive(process.argv[3], process.argv[4]);
else capture();
