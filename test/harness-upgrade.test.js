'use strict';
// Upgrade rehearsal for the harness database (harness.db).
//
// test/fixtures/harness-upgrade/schema-N.json is a world saved by the revision of this repository
// that last wrote schema N, driven through that revision's own command line (capture.js beside the
// fixtures makes one). Each world is rebuilt here, opened with this build and checked: nothing
// saved is lost or changed, the world keeps working, an older build refuses the upgraded file
// without touching it, and a recovery copy made before the upgrade is the way back.
//
// What a fixture is not: the old file's bytes. It holds the rows the old code wrote and a hash of
// each schema object it made. The file is rebuilt with this build's first N upgrade steps, which
// the second test pins to those hashes, so an edit to an old step fails here. Scripted agents are
// test fixtures, not AI.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { tempDir } = require('./tempdir');
const { Multiverse } = require('../src/core/multiverse');
const { exportBackup, inspectBackup, restoreBackup } = require('../src/core/backup');
const { openHarnessDb, migrate, MIGRATIONS, SCHEMA } = require('../src/harness/db');
const { Harness } = require('../src/harness');
const { main } = require('../src/harness/cli');

const DIR = path.join(__dirname, 'fixtures', 'harness-upgrade');
const numbers = fs.readdirSync(DIR).map((f) => /^schema-(\d+)\.json$/.exec(f)).filter(Boolean)
  .map((m) => Number(m[1])).sort((a, b) => a - b);
const load = (n) => JSON.parse(fs.readFileSync(path.join(DIR, `schema-${n}.json`), 'utf8'));
const plain = (value) => JSON.parse(JSON.stringify(value));
const names = (list, key = 'name') => list.map((x) => x[key]).sort();
const sum = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const NOTE = 'Low tide at six.';

// What a saved world must hold from the schema that introduced it, so a capture that silently
// skipped a feature cannot pass as a rehearsal of it.
const HOLDS = [[1, 'projects'], [1, 'events'], [2, 'agents'], [2, 'tasks'], [2, 'approvals'], [3, 'departments'],
  [4, 'memories'], [5, 'workflows'], [6, 'checks'], [7, 'plugins'], [8, 'settings'],
  [11, 'org_profile'], [11, 'org_records'], [12, 'agent_reviews'], [14, 'instructions'], [14, 'instruction_uses'], [15, 'spend_limits'],
  [16, 'library_documents'], [16, 'library_revisions'], [16, 'memory_uses'], [17, 'memory_retention'], [17, 'memory_summaries'], [18, 'plans'], [18, 'plan_steps'],
  [20, 'crm_contacts'], [20, 'crm_entries'], [20, 'crm_draft_tasks'],
  [21, 'ledger_entries'], [21, 'ledger_recurring'], [21, 'model_prices'], [22, 'campaigns'], [22, 'campaign_pieces'], [23, 'sites'], [23, 'site_checks'],
  [24, 'productions'], [24, 'production_assets'], [24, 'campaign_piece_assets'],
  [25, 'workflow_watch'], [26, 'mcp_grants'], [26, 'mcp_calls'], [26, 'mcp_requests']];

// The schema as capture.js records it: every object but SQLite's own tables and the inner tables
// the full-text engine writes for itself, each with a hash of its SQL.
const kept = (name) => !/^sqlite_/.test(name) && !/^memory_fts_/.test(name);
function shape(db) {
  const out = {};
  for (const o of db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name').all()) {
    if (kept(o.name)) out[`${o.type} ${o.name}`] = `${o.tbl_name} ${o.sql == null ? null : createHash('sha256').update(o.sql).digest('hex')}`;
  }
  return out;
}
const recorded = (fx) => Object.fromEntries(fx.shape.map(([type, name, table, hash]) => [`${type} ${name}`, `${table} ${hash}`]));
function built(steps) {
  const db = new DatabaseSync(':memory:');
  try { migrate(db, steps); return shape(db); } finally { db.close(); }
}

function version(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('PRAGMA user_version').get().user_version; } finally { db.close(); }
}

// The saved world as a harness folder: the schema of its day, its rows, and the files beside it.
function rebuild(fx, folder) {
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'harness.db');
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=OFF;');
    migrate(db, MIGRATIONS.slice(0, fx.schema));
    for (const [table, rows] of Object.entries(fx.rows)) {
      for (const row of rows) {
        const columns = Object.keys(row);
        db.prepare(`INSERT INTO "${table}"(${columns.map((c) => `"${c}"`).join(',')}) VALUES(${columns.map(() => '?').join(',')})`)
          .run(...columns.map((c) => (Number.isInteger(row[c]) ? BigInt(row[c]) : row[c])));
      }
    }
    assert.deepEqual(plain(db.prepare('PRAGMA foreign_key_check').all()), [], 'the saved rows refer only to rows that exist');
  } finally { db.close(); }
  for (const name of fx.folders) fs.mkdirSync(path.join(folder, ...name.split('/')), { recursive: true });
  for (const [name, bytes] of Object.entries(fx.files)) fs.writeFileSync(path.join(folder, ...name.split('/')), Buffer.from(bytes, 'base64'));
  assert.equal(version(file), fx.schema);
  return file;
}

// Every saved row is still there with the values it was saved with, a column added since holds
// its declared default, and no table gained a row from the upgrade.
function unchanged(db, fx) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name)
    .filter((name) => kept(name) && name !== 'memory_fts');
  for (const table of tables) {
    const saved = fx.rows[table] || [];
    const now = plain(db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all());
    assert.equal(now.length, saved.length, `${table}: ${saved.length} rows saved, ${now.length} after the upgrade`);
    if (!saved.length) continue;
    const added = db.prepare(`PRAGMA table_info("${table}")`).all().filter((c) => !(c.name in saved[0]));
    const defaults = Object.fromEntries(added.map((c) => [c.name, c.dflt_value == null ? null : db.prepare(`SELECT (${c.dflt_value}) AS v`).get().v]));
    now.forEach((row, i) => assert.deepEqual(row, { ...saved[i], ...defaults }, `${table}, row ${i + 1}`));
  }
  if (fx.rows.memories) {
    const found = db.prepare('SELECT rowid FROM memory_fts WHERE memory_fts MATCH ? ORDER BY rowid').all('moon').map((r) => r.rowid);
    const expected = fx.rows.memories.filter((m) => /\bmoon\b/i.test(`${m.title} ${m.body}`)).map((m) => m.n).sort((a, b) => a - b);
    assert.ok(expected.length, 'the saved world has a memory to search for');
    assert.deepEqual(found, expected, 'a search finds the saved memories');
  }
}

test('every schema this build can open has a saved world to rehearse with', () => {
  assert.deepEqual(numbers, Array.from({ length: SCHEMA }, (_, i) => i + 1),
    'one fixture per schema, none beyond: after adding an upgrade step, run node test/fixtures/harness-upgrade/capture.js');
  for (const n of numbers) {
    const fx = load(n);
    assert.equal(fx.schema, n, `schema-${n}.json says which schema it is`);
    for (const [from, table] of HOLDS) if (n >= from) assert.ok(fx.rows[table]?.length, `schema ${n} holds ${table}`);
    for (const p of fx.rows.projects) assert.ok(fx.folders.includes(`workspaces/${p.folder}`), `schema ${n} holds the workspace folder of ${p.name}`);
    for (const name of Object.keys(fx.files)) assert.ok(fx.folders.includes(path.posix.dirname(name)), `schema ${n} holds the folder of ${name}`);
    if (n >= 8) assert.ok(fx.rows.workflow_runs.some((r) => r.status === 'waiting'), `schema ${n} holds a workflow waiting on a person`);
    if (n >= 9) {
      assert.ok(fx.rows.agents.some((a) => a.lead_id != null && a.fired_at == null), `schema ${n} holds a hired agent`);
      assert.ok(fx.rows.agents.some((a) => a.fired_at != null), `schema ${n} holds a fired agent`);
    }
    if(n>=10){
      assert.ok(fx.rows.agents.some(a=>a.fired_at==null&&a.class_id==='researcher'&&typeof a.class_revision==='string'),`schema ${n} holds an active employee's real selected class`);
      assert.ok(fx.rows.agents.some(a=>a.fired_at!=null&&a.class_id==='archivist'&&typeof a.class_revision==='string'),`schema ${n} holds a former employee's retained class`);
    }
  }
});

test('the first N upgrade steps still build what the revision that wrote schema N built', () => {
  for (const n of numbers.filter((x) => x <= SCHEMA)) {
    const fx = load(n);
    assert.deepEqual(built(MIGRATIONS.slice(0, n)), recorded(fx), `schema ${n} (revision ${fx.revision})`);
  }
});

for (const n of numbers.filter((x) => x <= SCHEMA)) {
  const fx = load(n);
  test(`a world saved at schema ${n} (app ${fx.app}, revision ${fx.revision}) opens, keeps its rows and keeps working`, async (t) => {
    // It is opened a minute after it was saved, whatever day this test runs. A saved world has daily
    // and weekly schedules, and by the clock of the machine they would be due on some days and not
    // on others. The command line, a backup and a restore read the same clock, so all of it moves.
    t.mock.timers.enable({ apis: ['Date'], now: fx.rows.events.at(-1).at + 60000 });
    const parent = fs.realpathSync(tempDir('liminal-harness-upgrade-'));
    const worlds = new Multiverse(path.join(parent, 'source'));
    t.after(() => worlds.close());
    const mall = worlds.active;
    const folder = path.join(mall.root, 'harness');
    const file = rebuild(fx, folder);
    const cli = async (...args) => {
      const lines = [];
      const code = await main([...args, '--dir', folder], (line) => lines.push(String(line)));
      return { code, text: lines.join('\n') };
    };

    // A recovery copy made before the upgrade, while the world is still at its old schema.
    const before = exportBackup(mall, parent);
    assert.equal(version(file), n, 'making a recovery copy does not upgrade the world');

    // The upgrade is opening the file.
    let db = openHarnessDb(file);
    try {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA);
      assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok');
      assert.deepEqual(plain(db.prepare('PRAGMA foreign_key_check').all()), []);
      assert.deepEqual(shape(db), built(MIGRATIONS), 'the upgraded file has the schema a new world gets');
      unchanged(db, fx);
    } finally { db.close(); }

    // There is no going down: a build that knows fewer steps refuses the file and leaves it alone.
    if (n < SCHEMA) {
      const upgraded = sum(file);
      assert.throws(() => openHarnessDb(file, { migrations: MIGRATIONS.slice(0, n) }), /newer than this app understands/);
      assert.equal(sum(file), upgraded, 'a refused file is left as it was');
    }

    // As the app opens it.
    const saved = { agents: fx.rows.agents || [], events: fx.rows.events || [] };
    let h = new Harness(folder);
    try {
      const state = h.state();
      assert.equal(state.schema, SCHEMA);
      assert.deepEqual(names(state.agents), names(saved.agents.filter((a) => a.fired_at == null)));
      assert.deepEqual(names(state.formerAgents), names(saved.agents.filter((a) => a.fired_at != null)));
      assert.deepEqual(names(state.projects), names(fx.rows.projects));
      assert.deepEqual(names(state.departments), names(fx.rows.departments || []));
      assert.deepEqual(names(state.tasks, 'title'), names(fx.rows.tasks || [], 'title'));
      assert.deepEqual(h.events.list({ limit: 1000 }).map((e) => [e.id, e.type]), saved.events.map((e) => [e.id, e.type]),
        'opening the world adds nothing to its history');
      if (fx.rows.memories) assert.ok(h.memory.list({ q: 'moon' }).memories.some((m) => m.title === 'Tide table'));
    } finally { h.close(); }

    // And it keeps working, through the command line a person would use.
    let r = await cli('status');
    assert.equal(r.code, 0, r.text);
    assert.match(r.text, new RegExp(`\\(schema ${SCHEMA}\\)`));

    // The task left queued by the old build runs. A workflow left waiting on a person still waits.
    const waiting = (fx.rows.workflow_runs || []).find((run) => run.status === 'waiting');
    r = await cli('run');
    assert.equal(r.code, waiting ? 3 : 0, r.text);
    if (fx.rows.tasks) assert.match(r.text, /task [0-9a-f]{8} is done/);
    if (waiting) {
      r = await cli('status');
      const ask = /workflow approve ([0-9a-f-]{36}) (\S+?)\)/.exec(r.text);
      assert.ok(ask, r.text);
      assert.equal(ask[1], waiting.id, 'the run that was waiting when the world was saved');
      r = await cli('workflow', 'approve', ask[1], ask[2]);
      assert.equal(r.code, 0, r.text);
      r = await cli('run');
      assert.equal(r.code, 0, r.text);
      assert.match(r.text, /workflow "Intake" run [0-9a-f]{8} is done/);
    }

    // New work: a task whose file write needs an approval. The first harness had no agents.
    if (!saved.agents.length) {
      const script = path.join(parent, 'ada.json');
      fs.writeFileSync(script, JSON.stringify([{ tool: { name: 'write_file', arguments: { path: 'notes.md', content: NOTE } } }, { say: 'Wrote notes.md.' }]));
      r = await cli('agent', 'add', '--name', 'Ada', '--profession', 'Engineer', '--provider', 'scripted', '--script', script);
      assert.equal(r.code, 0, r.text);
    }
    const note = path.join(folder, 'workspaces', 'atlas', 'notes.md');
    fs.rmSync(note, { force: true });
    r = await cli('task', 'add', '--project', 'atlas', '--agent', 'ada', '--title', 'After the upgrade', '--goal', 'Write notes.md');
    assert.equal(r.code, 0, r.text);
    r = await cli('run');
    assert.equal(r.code, 3, r.text);
    const approval = /approve ([0-9a-f-]{36})/.exec(r.text);
    assert.ok(approval, r.text);
    assert.equal(fs.existsSync(note), false, 'nothing is written before the approval');
    r = await cli('approve', approval[1]);
    assert.equal(r.code, 0, r.text);
    r = await cli('run');
    assert.equal(r.code, 0, r.text);
    assert.equal(fs.readFileSync(note, 'utf8'), NOTE);

    // What the old build installed still runs: a saved check and a plugin from its saved files.
    if (fx.rows.checks) {
      r = await cli('check', 'run', 'atlas', 'hello');
      assert.equal(r.code, 0, r.text);
      assert.match(r.text, /passed \(exit 0\)/);
    }
    if (fx.rows.plugins) {
      r = await cli('plugin', 'run', 'text-tally', 'tally', '--input', 'low tide at six');
      assert.equal(r.code, 0, r.text);
      assert.match(r.text, /lines 1, words 4, bytes 15/);
    }

    h = new Harness(folder);
    let active;
    try {
      active = names(h.agents());
      // What the old build let another program read is what this one lets it read, no more and no less.
      for (const r of fx.rows.mcp_grants ?? []) {
        const g = h.comms.grants().find((x) => x.id === r.id);
        assert.deepEqual([g.live, g.status, g.capabilities, g.projectId], [r.status === 'active', r.status, JSON.parse(r.capabilities), r.project_id]);
      }
      // What waits for a file or a call was looked at again from the starting point the old build
      // took, and nothing had changed: neither workflow started.
      if (fx.rows.workflow_watch) {
        const waits = h.automation.list().map((w) => ({ w, x: h.automation.watch(w.id) })).filter(({ x }) => x.kind);
        assert.deepEqual(waits.map(({ w, x }) => [x.kind, w.enabled, w.lastRun, x.hasSecret, x.words]).sort(),
          [['file', true, null, false, 'Nothing had changed at the last look.'], ['webhook', true, null, true, 'It has a secret. A call starts it while something listens for calls.']]);
        assert.ok(waits.find(({ x }) => x.kind === 'file').x.lastLook > fx.rows.workflow_watch.find((r) => r.kind === 'file').checked_at, 'this build looked');
      }
      assert.deepEqual(names(h.tasks({ limit: 50 }).filter((task) => task.status !== 'done'), 'title'), [], 'every task finished');
      assert.deepEqual(h.approvals(), [], 'nothing is left waiting for an approval');
    } finally { h.close(); }

    // A recovery copy of the upgraded world restores and opens.
    const after = exportBackup(mall, parent);
    assert.ok(inspectBackup(after.folder).data.has('harness/harness.db'));
    const forward = path.join(parent, 'forward');
    restoreBackup(after.folder, forward);
    h = new Harness(path.join(forward, 'harness'));
    try {
      assert.deepEqual(names(h.agents()), active);
      assert.equal(h.get('SELECT COUNT(*) AS n FROM workflow_watch').n, 0, 'and waits for nothing: no starting point and no secret is restored');
      assert.equal(h.comms.grants().length, (fx.rows.mcp_grants ?? []).length, 'the record of what other programs were let in to read came along');
      assert.equal(h.get("SELECT COUNT(*) AS n FROM mcp_grants WHERE status<>'revoked' OR secret_hash IS NOT NULL").n, 0, 'and none of them opens the restored world');
    } finally { h.close(); }

    // The way back: the copy made before the upgrade restores at the schema it was saved at, so
    // the build that wrote it can open it, with the history it had then and a note of the restore.
    const back = path.join(parent, 'back');
    restoreBackup(before.folder, back);
    const old = path.join(back, 'harness', 'harness.db');
    assert.equal(version(old), n, 'a restored copy stays at the schema it was saved at');
    const history = (open) => plain(open.prepare('SELECT id,type FROM events ORDER BY id').all()).map((e) => [e.id, e.type]);
    const restored = [...saved.events.map((e) => [e.id, e.type]), [saved.events.at(-1).id + 1, 'harness.restored']];
    db = openHarnessDb(old, { migrations: MIGRATIONS.slice(0, n) });
    try {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, n);
      assert.deepEqual(names(plain(db.prepare('SELECT name FROM projects').all())), names(fx.rows.projects));
      assert.deepEqual(history(db), restored);
    } finally { db.close(); }
    db = openHarnessDb(old);
    try {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA);
      assert.deepEqual(history(db), restored, 'upgrading the restored copy keeps its history');
    } finally { db.close(); }
  });
}

test('an upgrade that stops part way leaves a whole earlier schema, and the next start finishes it', () => {
  const fx = load(2);
  const folder = path.join(fs.realpathSync(tempDir('liminal-harness-upgrade-')), 'harness');
  const file = rebuild(fx, folder);
  // Step 6 does all of its work and then fails, as a full disk or a closed lid would end it.
  const stopped = MIGRATIONS.slice();
  stopped[5] = (db) => { MIGRATIONS[5](db); throw Error('stopped at step 6'); };
  assert.throws(() => openHarnessDb(file, { migrations: stopped }), /stopped at step 6/);
  assert.equal(version(file), 5, 'the steps that finished stay finished');
  let db = new DatabaseSync(file);
  try {
    assert.deepEqual(shape(db), built(MIGRATIONS.slice(0, 5)), 'nothing of the step that failed is left behind');
    unchanged(db, fx);
  } finally { db.close(); }
  db = openHarnessDb(file);
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA);
    assert.deepEqual(shape(db), built(MIGRATIONS));
    unchanged(db, fx);
  } finally { db.close(); }
});
