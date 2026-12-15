'use strict';
// The Dream Colony harness for one world. No Electron here: the desktop app, the headless
// CLI and the loopback API all drive this same object over the same harness.db.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { openHarnessDb, SCHEMA } = require('./db');
const { EventLog } = require('./events');

const NAME = /^[^\x00-\x1f\x7f]{1,60}$/;
function cleanName(x, label) {
  if (typeof x !== 'string' || !NAME.test(x.trim()) || !x.trim()) throw Error(`Enter a ${label} name (1–60 characters).`);
  return x.trim();
}
function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project';
}

class Harness {
  constructor(folder, { now = Date.now } = {}) {
    fs.mkdirSync(folder, { recursive: true });
    this.folder = fs.realpathSync(folder);
    this.now = now;
    this.db = openHarnessDb(path.join(this.folder, 'harness.db'));
    this.events = new EventLog(this.db, { now });
  }
  close() { this.db.close(); }
  get schema() { return SCHEMA; }
  get workspaces() { return path.join(this.folder, 'workspaces'); }

  // A project owns one workspace folder under the world; agents' file tools stay inside it.
  createProject(input) {
    if (!input || typeof input !== 'object') throw Error('Invalid project.');
    const name = cleanName(input.name, 'project');
    if (this.db.prepare('SELECT 1 FROM projects WHERE name=?').get(name)) throw Error('A project with that name already exists.');
    const base = slug(name);
    let folder = base;
    for (let n = 2; this.db.prepare('SELECT 1 FROM projects WHERE folder=?').get(folder) || fs.existsSync(path.join(this.workspaces, folder)); n++) folder = `${base}-${n}`;
    fs.mkdirSync(path.join(this.workspaces, folder), { recursive: true, mode: 0o700 });
    const id = randomUUID(), at = this.now();
    this.events.transaction(() => {
      this.db.prepare('INSERT INTO projects(id,name,folder,created_at) VALUES(?,?,?,?)').run(id, name, folder, at);
      this.events.append('project.created', { name }, {});
    });
    return this.project(id);
  }
  project(id) {
    const r = this.db.prepare('SELECT * FROM projects WHERE id=?').get(id);
    if (!r) throw Error('No such project.');
    return { id: r.id, name: r.name, folder: r.folder, workspace: path.join(this.workspaces, r.folder), createdAt: r.created_at };
  }
  projects() { return this.db.prepare('SELECT id FROM projects ORDER BY created_at').all().map(r => this.project(r.id)); }

  state() {
    return { schema: SCHEMA, projects: this.projects() };
  }
}

module.exports = { Harness, cleanName, slug };
