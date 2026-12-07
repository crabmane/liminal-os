// Database backups (VACUUM INTO gives a consistent copy while the app runs) and restore.
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('./db');

const NAME = /^liminal-\d{8}-\d{6}(-[a-z0-9-]{1,40})?\.db$/;

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

class Backups {
  constructor(kernel) {
    this.k = kernel;
    this.dir = path.join(kernel.dataDir, 'backups');
    fs.mkdirSync(this.dir, { recursive: true });
  }

  create(label = '') {
    const tag = String(label).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    let name = `liminal-${stamp()}${tag ? `-${tag}` : ''}.db`;
    for (let i = 2; fs.existsSync(path.join(this.dir, name)); i++) name = name.replace(/(-\d+)?\.db$/, `-${i}.db`);
    const file = path.join(this.dir, name);
    this.k.db.prepare('VACUUM INTO ?').run(file);
    this.k.emit('backup.created', { name });
    return { name, size: fs.statSync(file).size };
  }

  list() {
    return fs.readdirSync(this.dir).filter((n) => NAME.test(n)).map((name) => {
      const s = fs.statSync(path.join(this.dir, name));
      return { name, size: s.size, createdAt: s.mtimeMs };
    }).sort((a, b) => b.createdAt - a.createdAt);
  }

  // Replaces the live database with a backup. The current data is backed up first.
  restore(name) {
    if (typeof name !== 'string' || !NAME.test(name)) throw new Error('Invalid backup name.');
    const src = path.join(this.dir, name);
    if (!fs.existsSync(src)) throw new Error(`No backup named ${name}`);
    if (this.k.tasks.running.size) throw new Error('Tasks are running; wait for them to finish before restoring.');
    openDb(src).close(); // refuses backups from a newer schema before anything is touched
    const safety = this.create('before-restore');
    this.k.db.close();
    for (const ext of ['-wal', '-shm']) fs.rmSync(this.k.dbFile + ext, { force: true });
    fs.copyFileSync(src, this.k.dbFile);
    this.k.db = openDb(this.k.dbFile);
    this.k.tasks.seedAgents();
    this.k.tasks.recover();
    this.k.emit('backup.restored', { name, safetyBackup: safety.name });
    return { restored: name, safetyBackup: safety.name };
  }
}

module.exports = { Backups };
