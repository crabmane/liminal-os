'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const VERSION = 1;
const SLOTS = Object.freeze(['a', 'b', 'c', 'd']);
const FURNISHINGS = Object.freeze(['empty', 'sofa', 'plant', 'terminal', 'lamp']);
const HISTORY = 12;
const MAX_IMPORT = 2048;
const seedFormat = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;

function records(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key));
}

function validSeed(value) {
  if (typeof value !== 'string' || !seedFormat.test(value) || value.trim() !== value) {
    throw Error('Use 1–32 letters, numbers, spaces, underscores or hyphens for the layout seed.');
  }
  return value;
}

function validate(value) {
  if (!records(value, ['version', 'seed', 'rooms']) || value.version !== VERSION ||
      !records(value.rooms, SLOTS) || !SLOTS.every((key) => FURNISHINGS.includes(value.rooms[key]))) {
    throw Error('This is not a supported housing layout. Expected four furniture slots in format 1.');
  }
  return { version: VERSION, seed: validSeed(value.seed), rooms: Object.fromEntries(SLOTS.map((key) => [key, value.rooms[key]])) };
}

function parseLayout(serialized) {
  if (typeof serialized !== 'string' || Buffer.byteLength(serialized, 'utf8') > MAX_IMPORT) {
    throw Error('Paste a layout JSON export no larger than 2 KB.');
  }
  let value;
  try { value = JSON.parse(serialized); }
  catch { throw Error('That layout is not valid JSON. No changes were made.'); }
  return validate(value);
}

function generateLayout(seed) {
  const value = validSeed(seed);
  let n = 0x811c9dc5;
  for (const c of value) n = Math.imul(n ^ c.charCodeAt(0), 0x01000193);
  const rooms = {};
  for (const key of SLOTS) {
    n ^= n << 13; n ^= n >>> 17; n ^= n << 5;
    rooms[key] = FURNISHINGS[(n >>> 0) % FURNISHINGS.length];
  }
  return { version: VERSION, seed: value, rooms };
}

function defaultLayout() {
  return {version: VERSION, seed:'after-hours', rooms:{a:'lamp', b:'sofa', c:'plant', d:'terminal'}};
}

class LayoutStore {
  constructor(profile) {
    fs.mkdirSync(profile,{recursive:true});
    this.db = new DatabaseSync(path.join(fs.realpathSync(profile),'housing.db'));
    this.closed = false;
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS layout (singleton INTEGER PRIMARY KEY CHECK(singleton=1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
    `);
    this.db.prepare('INSERT OR IGNORE INTO layout(singleton,body) VALUES (1,?)').run(JSON.stringify(defaultLayout()));
  }

  transaction(action) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = action(); this.db.exec('COMMIT'); return result; }
    catch (err) { this.db.exec('ROLLBACK'); throw err; }
  }
  current() { return parseLayout(this.db.prepare('SELECT body FROM layout WHERE singleton=1').get().body); }
  state() {
    return { ...this.current(), canUndo:!!this.db.prepare('SELECT id FROM history ORDER BY id DESC LIMIT 1').get() };
  }
  export() { return JSON.stringify(this.current(),null,2); }
  change(fn) {
    this.transaction(() => {
      const prev=this.current(), next=validate(fn(prev));
      const old=JSON.stringify(prev), body=JSON.stringify(next);
      if (old===body) return;
      this.db.prepare('INSERT INTO history(body) VALUES (?)').run(old);
      this.db.prepare('DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT ?)').run(HISTORY);
      this.db.prepare('UPDATE layout SET body=? WHERE singleton=1').run(body);
    });
    return this.state();
  }
  set(slot, furnishing) {
    if (!SLOTS.includes(slot) || !FURNISHINGS.includes(furnishing)) throw Error('Choose a marked housing slot and a listed furnishing.');
    return this.change((prev)=>({...prev,rooms:{...prev.rooms,[slot]:furnishing}}));
  }
  seed(value) { const generated=generateLayout(value); return this.change(()=>generated); }
  import(serialized) { const incoming=parseLayout(serialized); return this.change(()=>incoming); }
  undo() {
    this.transaction(() => {
      const last = this.db.prepare('SELECT id,body FROM history ORDER BY id DESC LIMIT 1').get();
      if (!last) return;
      const next = parseLayout(last.body);
      this.db.prepare('UPDATE layout SET body=? WHERE singleton=1').run(JSON.stringify(next));
      this.db.prepare('DELETE FROM history WHERE id=?').run(last.id);
    });
    return this.state();
  }
  close() { if (!this.closed) { this.closed=true; this.db.close(); } }
}

module.exports={LayoutStore, generateLayout, parseLayout, SLOTS, FURNISHINGS};
