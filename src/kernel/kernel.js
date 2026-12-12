// The kernel: one object that owns the database, settings, project registry and event log,
// and wires the tool broker, task runner and backups to them. Runs in Electron's main
// process; nothing here touches the renderer, so it keeps working if the 3D view is closed.
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('./db');
const { scanProjects } = require('../main/projects');
const { Broker } = require('./broker');
const { Tasks } = require('./tasks');
const { Backups } = require('./backup');
const { Weather, validPlace } = require('./weather');
const { Chat } = require('./chat');
const { Swarms } = require('./swarm');
const { Providers } = require('./providers');
const { Goals } = require('./goals');

const SETTINGS = {
  autonomyLevel: { default: 2, check: (v) => Number.isInteger(v) && v >= 0 && v <= 4 },
  maxConcurrentTasks: { default: 2, check: (v) => Number.isInteger(v) && v >= 1 && v <= 8 },
  importRoot: { default: '', check: (v) => typeof v === 'string' && v.length < 1024 },
  // Background runtime and notifications (spec §26, §31). Starting with Windows never starts agents.
  audioEnabled: { default: true, check: (v) => typeof v === 'boolean' },
  audioVolume: { default: 50, check: (v) => Number.isInteger(v) && v >= 0 && v <= 100 },
  runInBackground: { default: true, check: (v) => typeof v === 'boolean' },
  startWithWindows: { default: false, check: (v) => typeof v === 'boolean' },
  notifications: { default: true, check: (v) => typeof v === 'boolean' },
  quietHours: { default: '', check: (v) => typeof v === 'string' && /^((\d{1,2})-(\d{1,2}))?$/.test(v) },
  model: { default: 'claude-opus-5-5', check: (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9.-]{2,80}$/.test(v) },
  effort: { default: 'medium', check: (v) => ['low', 'medium', 'high', 'xhigh', 'max'].includes(v) },
  maxAgentSteps: { default: 12, check: (v) => Number.isInteger(v) && v >= 1 && v <= 40 },
  provider: { default: 'claude-code', check: (v) => ['api', 'claude-code'].includes(v) },
  cliModel: { default: '', check: (v) => typeof v === 'string' && /^([a-z0-9][a-z0-9.-]{1,80})?$/.test(v) },
  maxTaskTokens: { default: 300000, check: (v) => Number.isInteger(v) && v >= 1000 && v <= 5000000 },
  // Calendar weather (§83): no place means no network requests at all.
  weatherPlace: { default: null, check: (v) => validPlace(v) },
  weatherUnits: { default: 'auto', check: (v) => ['auto', 'us', 'metric'].includes(v) },
  weatherCache: { default: null, check: (v) => v === null || (typeof v === 'object' && Array.isArray(v.days) && v.days.length <= 31) },
};
const ACTIVE_MS = 7 * 86400000;

class Kernel {
  // secrets / createClient are injected so tests never touch real credentials or the network.
  constructor({ dataDir, importRoot = '', secrets, createClient, runCli, findCli, fetch }) {
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
    this.dbFile = path.join(dataDir, 'liminal.db');
    this.db = openDb(this.dbFile);
    this.listeners = new Set();
    if (importRoot && !this.getSetting('importRoot')) this.setSetting('importRoot', importRoot);
    this.providers = new Providers(this, { secrets, createClient, runCli, findCli });
    this.broker = new Broker(this);
    this.goals = new Goals(this);
    this.tasks = new Tasks(this);
    this.backups = new Backups(this);
    this.weather = new Weather(this, fetch ? { fetch } : {});
    this.chat = new Chat(this);
    this.swarms = new Swarms(this); // before recover(), so a swarm sees its interrupted members
    this.tasks.recover();
  }

  close() { this.db.close(); }

  // ---------- events: every important state change is stored, then broadcast ----------
  emit(type, { projectId = null, taskId = null, agentId = null, ...data } = {}) {
    const at = Date.now();
    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO events (at, type, project_id, task_id, agent_id, data) VALUES (?, ?, ?, ?, ?, ?)')
      .run(at, type, projectId, taskId, agentId, JSON.stringify(data));
    const event = { id: Number(lastInsertRowid), at, type, projectId, taskId, agentId, data };
    for (const fn of this.listeners) {
      try { fn(event); } catch { /* a broken listener must not stop the kernel */ }
    }
    return event;
  }
  // A passing event, such as reply text still arriving: broadcast to listeners but not stored.
  signal(type, { projectId = null, taskId = null, agentId = null, ...data } = {}) {
    const event = { id: null, at: Date.now(), type, projectId, taskId, agentId, data };
    for (const fn of this.listeners) {
      try { fn(event); } catch { /* a broken listener must not stop the kernel */ }
    }
    return event;
  }
  onEvent(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  listEvents({ limit = 100, type } = {}) {
    const rows = type
      ? this.db.prepare('SELECT * FROM events WHERE type = ? ORDER BY id DESC LIMIT ?').all(type, limit)
      : this.db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(limit);
    return rows.map((r) => ({ ...r, data: JSON.parse(r.data) }));
  }

  // ---------- settings ----------
  getSetting(key) {
    if (!SETTINGS[key]) throw new Error(`Unknown setting: ${key}`);
    const row = this.db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : SETTINGS[key].default;
  }
  getSettings() {
    return Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, this.getSetting(k)]));
  }
  setSetting(key, value) {
    const spec = SETTINGS[key];
    if (!spec) throw new Error(`Unknown setting: ${key}`);
    if (!spec.check(value)) throw new Error(`Invalid value for ${key}`);
    this.db.prepare('INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value));
    this.emit('settings.changed', { key, value });
    if (key === 'maxConcurrentTasks') this.tasks.schedule();
  }

  // ---------- project registry ----------
  addProject(dir) {
    if (typeof dir !== 'string' || !dir.trim()) throw new Error('A folder path is required.');
    const full = path.resolve(dir);
    if (path.parse(full).root === full) throw new Error('A drive root cannot be a project.');
    const stat = fs.statSync(full, { throwIfNoEntry: false });
    if (!stat || !stat.isDirectory()) throw new Error(`Not a folder: ${full}`);
    const existing = this.db.prepare('SELECT * FROM projects WHERE path = ?').get(full);
    if (existing) return existing;
    const { lastInsertRowid } = this.db.prepare('INSERT INTO projects (name, path, added_at) VALUES (?, ?, ?)')
      .run(path.basename(full), full, Date.now());
    const id = Number(lastInsertRowid);
    this.emit('project.added', { projectId: id, path: full });
    return this.getProject(id);
  }
  removeProject(id) {
    const p = this.getProject(id);
    if (this.db.prepare("SELECT 1 FROM tasks WHERE project_id = ? AND status IN ('queued','blocked','running','verifying','waiting_approval')").get(id)) {
      throw new Error('This project has a task in progress; cancel it first.');
    }
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    this.emit('project.removed', { projectId: id, path: p.path });
  }
  getProject(id) {
    const p = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
    if (!p) throw new Error(`No project with id ${id}`);
    return p;
  }
  listProjects(now = Date.now()) {
    return this.db.prepare('SELECT * FROM projects ORDER BY name COLLATE NOCASE').all().map((p) => {
      const stat = fs.statSync(p.path, { throwIfNoEntry: false });
      const task = this.db.prepare('SELECT id, status, kind FROM tasks WHERE project_id = ? ORDER BY id DESC LIMIT 1').get(p.id);
      return {
        ...p,
        missing: !stat,
        modifiedAt: stat ? stat.mtimeMs : null,
        active: !!stat && now - stat.mtimeMs < ACTIVE_MS,
        lastTask: task || null,
      };
    });
  }
  // Registers every subfolder of a folder the user chose. Explicit action only.
  importProjects(root) {
    const added = [];
    for (const p of scanProjects(root)) {
      if (!this.db.prepare('SELECT 1 FROM projects WHERE path = ?').get(p.path)) added.push(this.addProject(p.path));
    }
    return added;
  }
  // Resolves a path inside a project and refuses anything that escapes it.
  resolveInProject(projectId, rel = '.') {
    if (typeof rel !== 'string' || path.isAbsolute(rel)) throw new Error('Paths must be relative to the project.');
    const root = fs.realpathSync(this.getProject(projectId).path);
    const target = path.resolve(root, rel);
    let real = target;
    if (fs.existsSync(target)) real = fs.realpathSync(target);
    else real = path.join(fs.realpathSync(path.dirname(target)), path.basename(target));
    const relToRoot = path.relative(root, real);
    if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) throw new Error('Path is outside the project.');
    return real;
  }

  // ---------- status for the HUD and console ----------
  status() {
    const count = (sql, ...a) => this.db.prepare(sql).get(...a).n;
    return {
      projects: count('SELECT COUNT(*) n FROM projects'),
      tasksRunning: count("SELECT COUNT(*) n FROM tasks WHERE status IN ('running','verifying')"),
      tasksQueued: count("SELECT COUNT(*) n FROM tasks WHERE status = 'queued'"),
      approvalsPending: count("SELECT COUNT(*) n FROM approvals WHERE status = 'pending'"),
      autonomyLevel: this.getSetting('autonomyLevel'),
    };
  }
}

module.exports = { Kernel, SETTINGS };
