'use strict';
// Dream Colony construction. The owner puts one building in a generated wing; each kind opens a
// real part of the app, so a building is a way in, never a fake capability. Only what the owner
// built is stored: the wings themselves are regenerated from the seed. Construction costs nothing
// (no fictional materials stand between the owner and a real tool).
const { randomUUID } = require('node:crypto');
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const idOrNull = x => x === null || typeof x === 'string' && UUID.test(x);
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
      PRIMARY KEY (seed,x,y)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS building_claim (
        seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL,
        department_id TEXT, revision TEXT NOT NULL,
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
  // A claim is merely a fictional real-estate label. Neither this record nor a building
  // opens an extra tool, grants a department any permission, or changes a project.
  // Malformed restored records are ignored rather than used as department identifiers.
  claim(seed,x,y) {
    const r=this.layout.db.prepare(`SELECT department_id,revision FROM building_claim WHERE seed=? AND x=? AND y=?
      AND typeof(revision)='text' AND length(CAST(revision AS BLOB))=36
      AND (department_id IS NULL OR (typeof(department_id)='text' AND length(CAST(department_id AS BLOB))=36))`).get(seed,x,y);
    return r && idOrNull(r.department_id) && typeof r.revision==='string' && UUID.test(r.revision)
      ? {departmentId:r.department_id,revision:r.revision}:null;
  }
  describe(r) {
    const claim=this.claim(r.seed,r.x,r.y);
    return claim ? {...ROW(r),claim}:ROW(r);
  }
  list(seed) {
    this.layout.wingSeed(seed);
    return this.layout.db.prepare('SELECT * FROM building WHERE seed=? ORDER BY x,y').all(seed)
      .filter(r => Object.hasOwn(BUILDINGS, r.kind)).map(r=>this.describe(r));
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
      // New buildings begin with a fresh vacant revision. This also overwrites any orphan
      // label from an old or damaged profile and rejects stale clicks after demolition/rebuild.
      db.prepare(`INSERT INTO building_claim(seed,x,y,department_id,revision) VALUES(?,?,?,NULL,?)
        ON CONFLICT(seed,x,y) DO UPDATE SET department_id=NULL,revision=excluded.revision`).run(seed,x,y,randomUUID());
      return this.describe(db.prepare('SELECT * FROM building WHERE seed=? AND x=? AND y=?').get(seed, x, y));
    });
  }
  claimProperty(seed,coords,input,{ departmentExists=()=>false }={}) {
    const keys=['departmentId','expectedRevision','expectedBuiltAt'];
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length
        ||!keys.every(k=>Object.hasOwn(input,k))||!idOrNull(input.departmentId)||!idOrNull(input.expectedRevision)
        ||typeof input.expectedBuiltAt!=='string'||input.expectedBuiltAt.length>64)throw Error('Choose a current building and department.');
    return this.layout.transaction(()=>{
      const [x,y]=this.plot(seed,coords),db=this.layout.db;
      const row=db.prepare('SELECT * FROM building WHERE seed=? AND x=? AND y=?').get(seed,x,y);
      if(!row||!Object.hasOwn(BUILDINGS,row.kind)||row.built_at!==input.expectedBuiltAt)throw Error('This building changed. Reopen the wing.');
      const prior=this.claim(seed,x,y);
      if((prior?.revision??null)!==input.expectedRevision)throw Error('This virtual property label changed. Reopen the wing.');
      // A retired department's old claim remains visible as historical, but cannot be reassigned.
      if(input.departmentId!==null&&!departmentExists(input.departmentId))throw Error('Choose a current department in this world.');
      if((prior?.departmentId??null)===input.departmentId)return this.describe(row);
      db.prepare(`INSERT INTO building_claim(seed,x,y,department_id,revision) VALUES(?,?,?,?,?)
        ON CONFLICT(seed,x,y) DO UPDATE SET department_id=excluded.department_id,revision=excluded.revision`)
        .run(seed,x,y,input.departmentId,randomUUID());
      return this.describe(row);
    });
  }
  demolish(seed, coords) {
    return this.layout.transaction(() => {
      const [x, y] = this.plot(seed, coords);
      const row = this.layout.db.prepare('SELECT * FROM building WHERE seed=? AND x=? AND y=?').get(seed, x, y);
      if (!row) throw Error('There is no building in this wing.');
      this.layout.db.prepare('DELETE FROM building_claim WHERE seed=? AND x=? AND y=?').run(seed,x,y);
      this.layout.db.prepare('DELETE FROM building WHERE seed=? AND x=? AND y=?').run(seed, x, y);
      return { cx: x, cy: y, kind: row.kind };
    });
  }
}

module.exports = { ConstructionStore, BUILDINGS, MAX_BUILDINGS };
