'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const VERSION = 1;
const SLOTS = Object.freeze(['a', 'b', 'c', 'd']);
const FURNISHINGS = Object.freeze(['empty', 'sofa', 'plant', 'terminal', 'lamp']);
const HISTORY = 12;
const MAX_IMPORT = 2048;
const MAX_WING_COORD = 4096;
const MAX_WING_FURNISHINGS = 256;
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
      CREATE TABLE IF NOT EXISTS wing_furnishing (
        seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, furnishing TEXT NOT NULL,
        PRIMARY KEY (seed,x,y)
      ) WITHOUT ROWID;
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
  wingCoords(seed, coords) {
    if (validSeed(seed) !== this.current().seed) throw Error('The passage seed changed. Re-enter the gate first.');
    if (!Array.isArray(coords) || coords.length !== 2 ||
        ![coords[0],coords[1]].every(n => Number.isSafeInteger(n) && Math.abs(n)<=MAX_WING_COORD) ||
        (coords[0]===0 && coords[1]===0)) {
      throw Error('Choose a generated wing inside the supported passage.');
    }
    return coords;
  }
  wingState(seed, coords) {
    const [x,y]=this.wingCoords(seed,coords);
    const row=this.db.prepare('SELECT furnishing FROM wing_furnishing WHERE seed=? AND x=? AND y=?').get(seed,x,y);
    return FURNISHINGS.includes(row?.furnishing) ? row.furnishing : 'empty';
  }
  wingSet(seed, coords, furnishing) {
    if (!FURNISHINGS.includes(furnishing)) throw Error('Choose a listed passage furnishing.');
    return this.transaction(()=>{
      const [x,y]=this.wingCoords(seed,coords);
      if(furnishing==='empty') {
        this.db.prepare('DELETE FROM wing_furnishing WHERE seed=? AND x=? AND y=?').run(seed,x,y);
      } else {
        const prior=this.db.prepare('SELECT 1 FROM wing_furnishing WHERE seed=? AND x=? AND y=?').get(seed,x,y);
        if(!prior && this.db.prepare('SELECT COUNT(*) AS total FROM wing_furnishing').get().total>=MAX_WING_FURNISHINGS) {
          throw Error('This world has 256 furnished wings. Clear an existing nook before adding another.');
        }
        this.db.prepare(`INSERT INTO wing_furnishing(seed,x,y,furnishing) VALUES (?,?,?,?)
          ON CONFLICT(seed,x,y) DO UPDATE SET furnishing=excluded.furnishing`).run(seed,x,y,furnishing);
      }
      return furnishing;
    });
  }
  close() { if (!this.closed) { this.closed=true; this.db.close(); } }
}

module.exports={LayoutStore, generateLayout, parseLayout, SLOTS, FURNISHINGS};
