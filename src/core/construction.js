'use strict';
// Dream Colony construction. The owner puts one building in a generated wing; each kind opens a
// real part of the app, so a building is a way in, never a fake capability. Only what the owner
// built is stored: the wings themselves are regenerated from the seed. Construction costs nothing
// (no fictional materials stand between the owner and a real tool).
const BUILDINGS = Object.freeze({
  command_office: Object.freeze({ label: 'Command Office', opens: 'command', about: 'Your AI agents and their tasks (Command Mode).' }),
  hr_department: Object.freeze({ label: 'HR Department', opens: 'hr', about: 'Hire sub-agents, review their assignments or bring a former hire back.' }),
  approval_desk: Object.freeze({ label: 'Approval Desk', opens: 'command', about: 'File writes waiting for your approval.' }),
  project_lab: Object.freeze({ label: 'Project Lab', opens: 'command', needsProject: true, about: 'One agent project and its tasks.' }),
  server_room: Object.freeze({ label: 'Server Room', opens: 'server', about: 'Measured memory, load, app processes and tokens used on this device.' }),
  workflow_hall: Object.freeze({ label: 'Workflow Hall', opens: 'workflows', about: 'Your saved workflows (Workflow Stockroom).' }),
  automation_plant: Object.freeze({ label: 'Automation Plant', opens: 'automation', about: 'Agent workflows the harness runs: schedules, retries and approvals.' }),
  engineering_lab: Object.freeze({ label: 'Engineering Lab', opens: 'lab', about: 'Each project\'s own Git repository, its diff and commits, and the checks agents may ask to run.' }),
  plugin_store: Object.freeze({ label: 'Plugin Store', opens: 'market', about: 'Plugins: sandboxed agent tools, professions, workflow templates and colour themes.' }),
  relay_tower: Object.freeze({ label: 'Relay Tower', opens: 'relay', about: 'Worker machines (a Raspberry Pi, a second PC) that run model calls for your agents over an encrypted link.' }),
  commons: Object.freeze({ label: 'Colony Commons', opens: 'colony', about: 'The colony simulation, labelled as a game.' }),
});
const MAX_BUILDINGS = 64;
const MAX_COORD = 4096;
const inHood = (x, y) => x >= -2 && x <= -1 && y >= 1 && y <= 2;
const ROW = (r) => ({ cx: r.x, cy: r.y, kind: r.kind, label: BUILDINGS[r.kind].label, opens: BUILDINGS[r.kind].opens, projectId: r.project_id ?? null, builtAt: r.built_at });

// Shares the world's housing.db with LayoutStore, which also checks that the seed is current.
class ConstructionStore {
  constructor(layout) {
    this.layout = layout;
    layout.db.exec(`CREATE TABLE IF NOT EXISTS building (
      seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, kind TEXT NOT NULL, project_id TEXT, built_at TEXT NOT NULL,
      PRIMARY KEY (seed,x,y)) WITHOUT ROWID`);
  }
  catalog() { return Object.entries(BUILDINGS).map(([kind, b]) => ({ kind, ...b, needsProject: !!b.needsProject })); }
  plot(seed, coords) {
    this.layout.wingSeed(seed);
    if (!Array.isArray(coords) || coords.length !== 2 || !coords.every(n => Number.isSafeInteger(n) && Math.abs(n) <= MAX_COORD)) {
      throw Error('Choose a generated wing inside the supported passage.');
    }
    const [x, y] = coords;
    if (x === 0 && y === 0) throw Error('The passage hub has no building plot.');
    if (inHood(x, y)) throw Error('The Crew Neighborhood has no building plots.');
    if (x < 0 && y < 1) throw Error('Choose a generated wing inside the supported passage.');
    return [x, y];
  }
  list(seed) {
    this.layout.wingSeed(seed);
    return this.layout.db.prepare('SELECT * FROM building WHERE seed=? ORDER BY x,y').all(seed)
      .filter(r => Object.hasOwn(BUILDINGS, r.kind)).map(ROW);
  }
  build(seed, coords, order, { projectExists = () => false, now = () => new Date().toISOString() } = {}) {
    const kind = order?.kind;
    if (typeof kind !== 'string' || !Object.hasOwn(BUILDINGS, kind)) throw Error('Choose a building from the list.');
    let projectId = null;
    if (BUILDINGS[kind].needsProject) {
      projectId = order.projectId;
      if (typeof projectId !== 'string' || !projectExists(projectId)) throw Error('Choose an agent project for the Project Lab.');
    }
    return this.layout.transaction(() => {
      const [x, y] = this.plot(seed, coords);
      const db = this.layout.db;
      const there = db.prepare('SELECT kind FROM building WHERE seed=? AND x=? AND y=?').get(seed, x, y);
      if (there) throw Error('This wing already has a ' + (BUILDINGS[there.kind]?.label ?? 'building') + '. Demolish it first.');
      if (db.prepare('SELECT COUNT(*) AS n FROM building').get().n >= MAX_BUILDINGS) {
        throw Error('This world has ' + MAX_BUILDINGS + ' buildings. Demolish one before building another.');
      }
      db.prepare('INSERT INTO building(seed,x,y,kind,project_id,built_at) VALUES (?,?,?,?,?,?)').run(seed, x, y, kind, projectId, now());
      return ROW(db.prepare('SELECT * FROM building WHERE seed=? AND x=? AND y=?').get(seed, x, y));
    });
  }
  demolish(seed, coords) {
    return this.layout.transaction(() => {
      const [x, y] = this.plot(seed, coords);
      const row = this.layout.db.prepare('SELECT * FROM building WHERE seed=? AND x=? AND y=?').get(seed, x, y);
      if (!row) throw Error('There is no building in this wing.');
      this.layout.db.prepare('DELETE FROM building WHERE seed=? AND x=? AND y=?').run(seed, x, y);
      return { cx: x, cy: y, kind: row.kind };
    });
  }
}

module.exports = { ConstructionStore, BUILDINGS, MAX_BUILDINGS };
