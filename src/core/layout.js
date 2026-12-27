'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const {captureLayoutReadScope}=require('../harness/read-scope');

const VERSION = 1;
const SLOTS = Object.freeze(['a', 'b', 'c', 'd']);
const FURNISHINGS = Object.freeze(['empty', 'sofa', 'plant', 'terminal', 'lamp']);
const HISTORY = 12;
const MAX_IMPORT = 2048;
const MAX_WING_COORD = 4096;
const MAX_WING_FURNISHINGS = 256;
// The Crew Neighborhood fills wing slots x -2..-1, y 1..2 (src/ui/neighborhood.mjs) and keeps no nook.
// A world furnished before it existed may still hold rows there: they are kept, but never offered,
// counted against the limit or cleared.
const inHood = (x, y) => x >= -2 && x <= -1 && y >= 1 && y <= 2;
const NOOKS = 'NOT (x BETWEEN -2 AND -1 AND y BETWEEN 1 AND 2)';
const MAX_WING_BULK = 25;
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
    this.folder=fs.realpathSync(profile);
    this.db = new DatabaseSync(path.join(this.folder,'housing.db'));
    this.closed = false;
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS layout (singleton INTEGER PRIMARY KEY CHECK(singleton=1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS wing_furnishing (
        seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, furnishing TEXT NOT NULL,
        PRIMARY KEY (seed,x,y)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS wing_bulk_undo (
        seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, prior TEXT NOT NULL, applied TEXT NOT NULL,
        PRIMARY KEY (seed,x,y)
      ) WITHOUT ROWID;
    `);
    this.db.prepare('INSERT OR IGNORE INTO layout(singleton,body) VALUES (1,?)').run(JSON.stringify(defaultLayout()));
    captureLayoutReadScope(this);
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
  replace(prev,next) {
    const old=JSON.stringify(prev),body=JSON.stringify(next);
    if(old===body)return;
    this.db.prepare('INSERT INTO history(body) VALUES (?)').run(old);
    this.db.prepare('DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT ?)').run(HISTORY);
    this.db.prepare('UPDATE layout SET body=? WHERE singleton=1').run(body);
  }
  change(fn) {
    this.transaction(() => {const prev=this.current(),next=validate(fn(prev));this.replace(prev,next);});
    return this.state();
  }
  // Review only the existing bounded retained layouts. Strict raw-byte decode
  // refuses oversized, ambiguous or corrupt records before their display.
  retainedProfiles() {
    const bounded="CASE WHEN typeof(body)='text' AND length(CAST(body AS BLOB))<=2048 THEN CAST(body AS BLOB) END body";
    const decode=row=>{
      if(!row||!(row.body instanceof Uint8Array))throw Error('Retained workspace profiles unavailable.');
      const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(row.body),layout=parseLayout(raw);
      if(JSON.stringify(layout)!==raw)throw Error('Retained workspace profiles unavailable.');
      return layout;
    };
    const current=decode(this.db.prepare('SELECT '+bounded+' FROM layout WHERE singleton=1').get());
    const rows=this.db.prepare(`SELECT CASE WHEN typeof(id)='integer' AND id BETWEEN 1 AND 9007199254740991 THEN id END id,${bounded} FROM history ORDER BY id DESC LIMIT 13`).all();
    if(rows.length>HISTORY||rows.some(r=>!Number.isSafeInteger(r.id)||r.id<1))throw Error('Retained workspace profiles unavailable.');
    return {current,rows:rows.map(r=>({id:r.id,layout:decode(r)}))};
  }
  profileSnapshot(guard) {
    if(this.closed||this.db.isTransaction)throw Error('Retained workspace profiles unavailable.');
    this.db.exec('BEGIN');try{guard();const v=this.retainedProfiles();guard();this.db.exec('COMMIT');return v;}catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  restoreProfile(snapshot,id,guard) {
    return this.transaction(()=>{
      guard();const latest=this.retainedProfiles(),row=latest.rows.find(r=>r.id===id);
      if(!row||JSON.stringify(latest)!==JSON.stringify(snapshot))throw Error('The workspace profile changed. Review again.');
      guard();this.replace(latest.current,row.layout);guard();return { ...row.layout,canUndo:true };
    });
  }
  // The owner reviews exactly the four current alcoves. Exchange only
  // the two selected slots under the existing layout writer/history lock.
  swapFurnishings(first, second, expected, reviewed, guard) {
    if (!SLOTS.includes(first) || !SLOTS.includes(second) || first===second || typeof expected!=='string' || typeof guard!=='function') throw Error('Choose two different current apartment alcoves.');
    const displayed=parseLayout(expected);
    if (JSON.stringify(displayed)!==expected) throw Error('Review the current apartment layout again.');
    return this.transaction(()=>{
      guard();
      const snapshot=this.retainedProfiles(),prev=snapshot.current;
      if (JSON.stringify(snapshot)!==JSON.stringify(reviewed) || JSON.stringify(prev)!==expected || prev.rooms[first]===prev.rooms[second]) throw Error('The apartment layout changed or those furnishings are the same. Review it again.');
      const next=validate({...prev,rooms:{...prev.rooms,[first]:prev.rooms[second],[second]:prev.rooms[first]}});
      const historyId=(snapshot.rows[0]?.id??0)+1;
      if(!Number.isSafeInteger(historyId))throw Error('The apartment history is unavailable.');
      const post={current:next,rows:[{id:historyId,layout:prev},...snapshot.rows].slice(0,HISTORY)};
      guard();this.replace(prev,next);
      // An ignored or otherwise incomplete write must never report success
      // (or an undo that does not exist). Verify both rows and bounded trim
      // under the same lock before committing either part of this exchange.
      if(JSON.stringify(this.retainedProfiles())!==JSON.stringify(post))throw Error('The apartment exchange could not be saved completely.');
      guard();return {...next,canUndo:true};
    });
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
  wingSeed(seed) {
    if (validSeed(seed) !== this.current().seed) throw Error('The passage seed changed. Re-enter the gate first.');
    return seed;
  }
  wingCoords(seed, coords) {
    this.wingSeed(seed);
    if (!Array.isArray(coords) || coords.length !== 2 ||
        ![coords[0],coords[1]].every(n => Number.isSafeInteger(n) && Math.abs(n)<=MAX_WING_COORD) ||
        (coords[0]===0 && coords[1]===0)) {
      throw Error('Choose a generated wing inside the supported passage.');
    }
    if (inHood(coords[0],coords[1])) throw Error('The Crew Neighborhood keeps no nook. Choose a generated wing inside the supported passage.');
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
        if(!prior && this.db.prepare(`SELECT COUNT(*) AS total FROM wing_furnishing WHERE ${NOOKS}`).get().total>=MAX_WING_FURNISHINGS) {
          throw Error('This world has 256 furnished wings. Clear an existing nook before adding another.');
        }
        this.db.prepare(`INSERT INTO wing_furnishing(seed,x,y,furnishing) VALUES (?,?,?,?)
          ON CONFLICT(seed,x,y) DO UPDATE SET furnishing=excluded.furnishing`).run(seed,x,y,furnishing);
      }
      return furnishing;
    });
  }
  // Bulk nook editing. Each bulk change is one transaction, all of it or none of it, and it keeps what
  // it replaced so the newest one can be undone once. Undo puts back only the nooks that still hold
  // what the bulk change left there, so a nook edited since is never overwritten.
  wingTotals(seed) {
    const count=(sql,...args)=>this.db.prepare(sql).get(...args).total;
    return {
      here:count(`SELECT COUNT(*) AS total FROM wing_furnishing WHERE seed=? AND ${NOOKS}`,seed),
      total:count(`SELECT COUNT(*) AS total FROM wing_furnishing WHERE ${NOOKS}`),
      limit:MAX_WING_FURNISHINGS,
      undo:count('SELECT COUNT(*) AS total FROM wing_bulk_undo WHERE seed=?',seed),
    };
  }
  wingOverview(seed) { return this.wingTotals(this.wingSeed(seed)); }
  // `changes` are [x, y, prior, next] rows that really differ. Refuses the lot if it would not fit.
  wingFit(changes, what, advice) {
    const added=changes.filter(([,,prior,next])=>prior==='empty'&&next!=='empty').length;
    const freed=changes.filter(([,,prior,next])=>prior!=='empty'&&next==='empty').length;
    const total=this.db.prepare(`SELECT COUNT(*) AS total FROM wing_furnishing WHERE ${NOOKS}`).get().total;
    if(added>freed && total+added-freed>MAX_WING_FURNISHINGS) {
      throw Error(`This world can hold ${MAX_WING_FURNISHINGS} furnished wings and has ${total}. ${what} would add ${added-freed}. ${advice}`);
    }
  }
  wingPut(seed, changes) {
    const drop=this.db.prepare('DELETE FROM wing_furnishing WHERE seed=? AND x=? AND y=?');
    const put=this.db.prepare(`INSERT INTO wing_furnishing(seed,x,y,furnishing) VALUES (?,?,?,?)
      ON CONFLICT(seed,x,y) DO UPDATE SET furnishing=excluded.furnishing`);
    for(const [x,y,,next] of changes) { if(next==='empty') drop.run(seed,x,y); else put.run(seed,x,y,next); }
  }
  // Runs inside the caller's transaction. A change of nothing keeps the undo that is already there.
  wingBulk(seed, changes) {
    this.wingFit(changes,'This change','Clear some nooks or choose a smaller block.');
    if(changes.length) {
      this.db.exec('DELETE FROM wing_bulk_undo');
      const keep=this.db.prepare('INSERT INTO wing_bulk_undo(seed,x,y,prior,applied) VALUES (?,?,?,?,?)');
      for(const [x,y,prior,next] of changes) keep.run(seed,x,y,prior,next);
      this.wingPut(seed,changes);
    }
    return { changed:changes.map(([x,y,,next])=>[x,y,next]), ...this.wingTotals(seed) };
  }
  wingSetMany(seed, list, furnishing) {
    if (!FURNISHINGS.includes(furnishing)) throw Error('Choose a listed passage furnishing.');
    if (!Array.isArray(list) || list.length<1 || list.length>MAX_WING_BULK) throw Error(`Choose 1 to ${MAX_WING_BULK} wings for one bulk change.`);
    return this.transaction(()=>{
      const seen=new Set();
      // Array.from visits holes too, so a sparse list is refused instead of quietly shortened.
      const wings=Array.from(list,(coords)=>{
        const [x,y]=this.wingCoords(seed,coords);
        if(seen.has(x+':'+y)) throw Error('Choose each wing once in a bulk change.');
        seen.add(x+':'+y);
        return [x,y,this.wingState(seed,[x,y]),furnishing];
      });
      return this.wingBulk(seed,wings.filter(([,,prior,next])=>prior!==next));
    });
  }
  wingClear(seed) {
    return this.transaction(()=>{
      this.wingSeed(seed);
      const rows=this.db.prepare(`SELECT x,y,furnishing FROM wing_furnishing WHERE seed=? AND ${NOOKS} ORDER BY x,y`).all(seed);
      return this.wingBulk(seed,rows.filter((row)=>FURNISHINGS.includes(row.furnishing)&&row.furnishing!=='empty')
        .map((row)=>[row.x,row.y,row.furnishing,'empty']));
    });
  }
  wingUndo(seed) {
    return this.transaction(()=>{
      this.wingSeed(seed);
      const rows=this.db.prepare('SELECT x,y,prior,applied FROM wing_bulk_undo WHERE seed=? ORDER BY x,y').all(seed);
      if(!rows.length) throw Error('There is no bulk nook change to undo for this seed.');
      const back=rows.filter((row)=>FURNISHINGS.includes(row.prior)&&this.wingState(seed,[row.x,row.y])===row.applied)
        .map((row)=>[row.x,row.y,row.applied,row.prior]);
      this.wingFit(back,'Undo','Clear some nooks first.');
      this.wingPut(seed,back);
      this.db.exec('DELETE FROM wing_bulk_undo');
      return { changed:back.map(([x,y,,prior])=>[x,y,prior]), skipped:rows.length-back.length, ...this.wingTotals(seed) };
    });
  }
  close() { if (!this.closed) { this.closed=true; this.db.close(); } }
}

module.exports={LayoutStore, generateLayout, parseLayout, SLOTS, FURNISHINGS};
