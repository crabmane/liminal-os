'use strict';
// Colony simulation layered on the real crew. Everything here is a game: needs, jobs,
// resources, events and factions are simulated, and every view says so. Real session
// state (active, blocked, done, handoffs) is read from the Staff Desk and only ever
// nudges the simulation; the simulation never changes real work.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');

const TICK_MS = 30000;
const CATCH_UP = 120;
const CHAT_KEEP = 40;
const MAX_FACTIONS = 6;
const EVENT_KEEP = 60;
const JOBS = Object.freeze({ auto: 'Role default', hydroponics: 'Hydroponics', generator: 'Generator', workshop: 'Workshop', archive: 'Archive' });
const ROLE_JOB = Object.freeze({ Coordinator: 'archive', Builder: 'workshop', Reviewer: 'generator', Researcher: 'hydroponics' });
const SEEDS = Object.freeze([
  ['lantern', 'Lantern Guild', '#ffcf6e', 'We keep the lights on.'],
  ['tidewater', 'Tidewater Circle', '#6ee7d8', 'Slow water carves stone.'],
  ['choir', 'Static Choir', '#c792ff', 'Every signal is a song.'],
]);
const SEED_RELATIONS = Object.freeze([['lantern', 'tidewater', 10], ['choir', 'lantern', -10], ['choir', 'tidewater', 0]]);
const ROLE_FACTION = Object.freeze({ Coordinator: 'lantern', Builder: 'lantern', Reviewer: 'tidewater', Researcher: 'choir' });
const NEEDS = ['energy', 'mood', 'social'];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pair = (a, b) => (a < b ? [a, b] : [b, a]);
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
// mulberry32: small seeded generator, so a project's colony replays the same way in tests.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clean(x, label, max) {
  if (typeof x !== 'string' || !x.trim() || x.trim().length > max || /[\x00-\x1f\x7f]/.test(x)) throw Error('Enter ' + label + ' (1–' + max + ' characters).');
  return x.trim();
}
function input(x, keys) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some(k => !keys.includes(k))) throw Error('Invalid colony action.');
}

// One simulated tick. Pure apart from the generator it is given: takes plain state, mutates it,
// and returns the event lines it produced. Real work (c.working) always wins over sim duties.
function step(s, random) {
  const events = [];
  const say = (text) => events.push({ kind: 'sim', text });
  const crew = s.crew;
  const rel = (a, b) => (a === b ? 0 : s.relations[pair(a, b).join('|')] ?? 0);
  const bump = (a, b, by) => { if (a && b && a !== b) { const k = pair(a, b).join('|'); s.relations[k] = clamp((s.relations[k] ?? 0) + by, -100, 100); } };
  // Membership and work state do not change inside a tick. Index each faction once,
  // preserving roster order: an archive worker's immediate mood increment can affect a
  // later member's duty decision, so do not defer/batch those increments.
  const members = new Map();
  let working = 0;
  for (const c of crew) {
    if (c.working) working++;
    if (c.faction) {
      if (!members.has(c.faction)) members.set(c.faction, []);
      members.get(c.faction).push(c);
    }
  }
  const socializing = [];
  for (const c of crew) {
    if (c.working) { c.duty = 'work'; c.energy -= 3; c.social -= 1; continue; }
    if (c.duty === 'rest' && c.energy < 90) c.duty = 'rest';
    else if (c.energy < 25) c.duty = 'rest';
    else if (c.social < 25) c.duty = 'socialize';
    else if (c.mood < 15) c.duty = 'wander';
    else c.duty = 'job';
    if (c.duty === 'rest') c.energy += 8;
    else if (c.duty === 'socialize') { c.social += 10; c.mood += 1; socializing.push(c); }
    else if (c.duty === 'wander') { c.mood += 4; c.energy -= 1; }
    else {
      c.energy -= 2; c.social -= 1;
      const job = c.job === 'auto' ? ROLE_JOB[c.role] || 'archive' : c.job;
      if (job === 'hydroponics') s.res.rations += 3;
      else if (job === 'generator') s.res.power += 4;
      else if (job === 'workshop') s.res.parts += 1;
      else for (const o of members.get(c.faction) ?? []) o.mood += 1;
    }
  }
  for (let i = 1; i < socializing.length; i++) bump(socializing[i - 1].faction, socializing[i].faction, 1);
  s.res.rations -= 0.5 * crew.length;
  s.res.power -= 0.5 * crew.length + working;
  // All members of a faction see the same foreign peers and post-socializing
  // relationship values. Compute the influence once per faction, not once per member.
  // Sum in the original roster order (including fractional imported values), rather
  // than multiplying/reordering floating-point terms, for exact deterministic results.
  const foreignMood = new Map();
  for (const faction of members.keys()) {
    let sum = 0, n = 0;
    for (const o of crew) if (o.faction && o.faction !== faction) { sum += rel(faction, o.faction); n++; }
    if (n) foreignMood.set(faction, clamp(sum / n / 50, -1, 1));
  }
  for (const c of crew) {
    // Persisted state has one distinct crew object per staff ID.
    if ((members.get(c.faction)?.length ?? 0) > 1) c.mood += 1;
    if (foreignMood.has(c.faction)) c.mood += foreignMood.get(c.faction);
    if (s.res.rations <= 0) c.mood -= 3;
    if (s.res.power <= 0) { c.mood -= 2; c.energy -= 1; }
    if (c.energy < 15) c.mood -= 2;
    if (c.social < 15) c.mood -= 1;
    c.social -= 1;
  }
  if (crew.length && random() < 0.06) {
    const roll = random();
    const pairs = Object.entries(s.relations).map(([k, v]) => [k.split('|'), v]).filter(([[a, b]]) => members.has(a) && members.has(b));
    const sour = pairs.filter(([, v]) => v < 0), warm = pairs.filter(([, v]) => v >= 30);
    const name = (id) => s.factions[id] || id;
    if (roll < 0.25) { s.res.rations += 15; s.res.parts += 2; say('A supply drop docked: rations and spare parts.'); }
    else if (roll < 0.4) { s.res.power -= 10; say('A power surge tripped the breakers.'); }
    else if (roll < 0.55) {
      if (s.res.parts >= 2) { s.res.parts -= 2; say('A pump broke down; spare parts fixed it.'); }
      else { s.res.power -= 15; for (const c of crew) c.mood -= 3; say('A pump broke down and there were no parts to fix it.'); }
    } else if (roll < 0.75) {
      const c = crew[Math.floor(random() * crew.length)];
      c.mood += 15; say(c.label + ' had a burst of inspiration.');
    } else if (roll < 0.9 && sour.length) {
      const [[a, b]] = sour[Math.floor(random() * sour.length)];
      bump(a, b, -5); for (const c of crew) if (c.faction === a || c.faction === b) c.mood -= 4;
      say(name(a) + ' and ' + name(b) + ' quarreled in the commons.');
    } else if (warm.length) {
      const [[a, b]] = warm[Math.floor(random() * warm.length)];
      bump(a, b, 5); for (const c of crew) if (c.faction === a || c.faction === b) c.mood += 3;
      say(name(a) + ' and ' + name(b) + ' shared a meal.');
    }
  }
  for (const c of crew) for (const n of NEEDS) c[n] = clamp(c[n], 0, 100);
  for (const k of ['rations', 'power', 'parts']) s.res[k] = clamp(s.res[k], 0, 999);
  s.tick += 1;
  return events;
}

class Colony {
  constructor(profile, { now = Date.now } = {}) {
    this.now = now;
    fs.mkdirSync(profile, { recursive: true });
    this.db = new DatabaseSync(path.join(fs.realpathSync(profile), 'colony.db'));
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS colony_state(project TEXT PRIMARY KEY, tick INTEGER NOT NULL, at INTEGER NOT NULL,
        rations REAL NOT NULL, power REAL NOT NULL, parts REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS crew_needs(project TEXT NOT NULL, staff TEXT NOT NULL, energy REAL NOT NULL, mood REAL NOT NULL,
        social REAL NOT NULL, duty TEXT NOT NULL, job TEXT NOT NULL, PRIMARY KEY(project,staff));
      CREATE TABLE IF NOT EXISTS factions(project TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE,
        color TEXT NOT NULL, motto TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(project,id), UNIQUE(project,name));
      CREATE TABLE IF NOT EXISTS faction_members(project TEXT NOT NULL, staff TEXT NOT NULL, faction TEXT NOT NULL, PRIMARY KEY(project,staff));
      CREATE TABLE IF NOT EXISTS faction_relations(project TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, value REAL NOT NULL,
        PRIMARY KEY(project,a,b), CHECK(a<b));
      CREATE TABLE IF NOT EXISTS colony_events(id INTEGER PRIMARY KEY, project TEXT NOT NULL, tick INTEGER NOT NULL, at INTEGER NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('sim','real')), text TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS colony_seen(project TEXT NOT NULL, session TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(project,session));
      CREATE TABLE IF NOT EXISTS crew_chat(id INTEGER PRIMARY KEY, project TEXT NOT NULL, staff TEXT NOT NULL, at INTEGER NOT NULL,
        who TEXT NOT NULL CHECK(who IN ('you','crew')), route TEXT NOT NULL, model TEXT NOT NULL, text TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS colony_events_project ON colony_events(project,id);
      CREATE INDEX IF NOT EXISTS crew_chat_staff ON crew_chat(project,staff,id);
    `);
  }
  close() { this.db.close(); }
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); this.db.exec('COMMIT'); return out; } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  log(project, tick, kind, text) {
    this.db.prepare('INSERT INTO colony_events(project,tick,at,kind,text) VALUES(?,?,?,?,?)').run(project, tick, this.now(), kind, text.slice(0, 240));
    this.db.prepare('DELETE FROM colony_events WHERE project=? AND id NOT IN (SELECT id FROM colony_events WHERE project=? ORDER BY id DESC LIMIT ?)').run(project, project, EVENT_KEEP);
  }
  // Brings the stored colony in line with the real roster, folds in real session changes,
  // then runs the ticks owed since the last visit (capped, so a long absence is not replayed).
  sync(project, staff) {
    if (project == null) return null;
    return this.tx(() => { this.settle(project, staff); return this.view(project, staff); });
  }
  settle(project, staff) {
    const db = this.db, now = this.now();
    let st = db.prepare('SELECT * FROM colony_state WHERE project=?').get(project);
    if (!st) {
      db.prepare('INSERT INTO colony_state(project,tick,at,rations,power,parts) VALUES(?,0,?,40,40,6)').run(project, now);
      SEEDS.forEach(([id, name, color, motto], i) => db.prepare('INSERT INTO factions VALUES(?,?,?,?,?,?)').run(project, id, name, color, motto, now + i));
      for (const [a, b, v] of SEED_RELATIONS) db.prepare('INSERT INTO faction_relations VALUES(?,?,?,?)').run(project, a, b, v);
      st = db.prepare('SELECT * FROM colony_state WHERE project=?').get(project);
    }
    const ids = new Set(staff.profiles.map(p => p.id));
    for (const row of db.prepare('SELECT staff FROM crew_needs WHERE project=?').all(project)) {
      if (!ids.has(row.staff)) {
        for (const t of ['crew_needs', 'faction_members', 'crew_chat']) db.prepare('DELETE FROM ' + t + ' WHERE project=? AND staff=?').run(project, row.staff);
      }
    }
    const factions = db.prepare('SELECT id FROM factions WHERE project=?').all(project).map(r => r.id);
    for (const p of staff.profiles) {
      if (!db.prepare('SELECT 1 FROM crew_needs WHERE project=? AND staff=?').get(project, p.id)) {
        db.prepare("INSERT INTO crew_needs VALUES(?,?,80,60,60,'job','auto')").run(project, p.id);
      }
      if (!db.prepare('SELECT 1 FROM faction_members WHERE project=? AND staff=?').get(project, p.id) && factions.length) {
        const want = ROLE_FACTION[p.role];
        const pick = factions.includes(want) ? want : db.prepare('SELECT f.id FROM factions f LEFT JOIN faction_members m ON m.project=f.project AND m.faction=f.id WHERE f.project=? GROUP BY f.id ORDER BY COUNT(m.staff),f.created,f.id LIMIT 1').get(project).id;
        db.prepare('INSERT INTO faction_members VALUES(?,?,?)').run(project, p.id, pick);
      }
    }
    // Real work: react once to each session that changed status since it was last seen.
    const label = Object.fromEntries(staff.profiles.map(p => [p.id, p.label]));
    const member = (sid) => db.prepare('SELECT faction FROM faction_members WHERE project=? AND staff=?').get(project, sid)?.faction;
    for (const s of staff.sessions) {
      const seen = db.prepare('SELECT status FROM colony_seen WHERE project=? AND session=?').get(project, s.id);
      if (seen?.status === s.status) continue;
      db.prepare('INSERT INTO colony_seen VALUES(?,?,?) ON CONFLICT(project,session) DO UPDATE SET status=excluded.status').run(project, s.id, s.status);
      if (!seen) continue;
      if (s.status === 'done') {
        db.prepare('UPDATE crew_needs SET mood=MIN(100,mood+20) WHERE project=? AND staff=?').run(project, s.staff);
        this.log(project, st.tick, 'real', (label[s.staff] || 'Crew') + ' finished a real session: ' + s.title);
        for (const h of s.history || []) {
          if (h.kind !== 'handoff' || !h.prior) continue;
          const a = member(h.prior), b = member(h.staff);
          if (a && b && a !== b) {
            const [x, y] = pair(a, b);
            db.prepare('INSERT INTO faction_relations VALUES(?,?,?,6) ON CONFLICT(project,a,b) DO UPDATE SET value=MIN(100,value+6)').run(project, x, y);
          }
        }
      } else if (s.status === 'blocked') {
        db.prepare('UPDATE crew_needs SET mood=MAX(0,mood-8) WHERE project=? AND staff=?').run(project, s.staff);
        this.log(project, st.tick, 'real', (label[s.staff] || 'Crew') + ' hit a block in a real session: ' + s.title);
      }
    }
    const due = Math.floor((now - st.at) / TICK_MS);
    if (due <= 0) return;
    const run = Math.min(due, CATCH_UP);
    const active = new Set(staff.sessions.filter(s => s.status === 'active').map(s => s.staff));
    const s = this.state(project, staff, st, active);
    for (let i = 0; i < run; i++) for (const e of step(s, rng(hash(project + ':' + s.tick)))) this.log(project, s.tick, e.kind, e.text);
    db.prepare('UPDATE colony_state SET tick=?,at=?,rations=?,power=?,parts=? WHERE project=?').run(s.tick, st.at + due * TICK_MS, s.res.rations, s.res.power, s.res.parts, project);
    for (const c of s.crew) db.prepare('UPDATE crew_needs SET energy=?,mood=?,social=?,duty=? WHERE project=? AND staff=?').run(c.energy, c.mood, c.social, c.duty, project, c.id);
    for (const [k, v] of Object.entries(s.relations)) {
      const [a, b] = k.split('|');
      db.prepare('INSERT INTO faction_relations VALUES(?,?,?,?) ON CONFLICT(project,a,b) DO UPDATE SET value=excluded.value').run(project, a, b, v);
    }
  }
  state(project, staff, st, active) {
    const db = this.db;
    const needs = Object.fromEntries(db.prepare('SELECT * FROM crew_needs WHERE project=?').all(project).map(r => [r.staff, r]));
    const member = Object.fromEntries(db.prepare('SELECT staff,faction FROM faction_members WHERE project=?').all(project).map(r => [r.staff, r.faction]));
    const crew = [...staff.profiles].sort((a, b) => (a.id < b.id ? -1 : 1)).map(p => ({
      id: p.id, label: p.label, role: p.role, faction: member[p.id] || null, working: active.has(p.id),
      energy: needs[p.id].energy, mood: needs[p.id].mood, social: needs[p.id].social, duty: needs[p.id].duty, job: needs[p.id].job,
    }));
    const relations = Object.fromEntries(db.prepare('SELECT a,b,value FROM faction_relations WHERE project=?').all(project).map(r => [r.a + '|' + r.b, r.value]));
    const factions = Object.fromEntries(db.prepare('SELECT id,name FROM factions WHERE project=?').all(project).map(r => [r.id, r.name]));
    return { tick: st.tick, res: { rations: st.rations, power: st.power, parts: st.parts }, crew, relations, factions };
  }
  view(project, staff) {
    const db = this.db, st = db.prepare('SELECT * FROM colony_state WHERE project=?').get(project);
    const active = new Set(staff.sessions.filter(s => s.status === 'active').map(s => s.staff));
    const s = this.state(project, staff, st, active);
    const counts = Object.fromEntries(db.prepare('SELECT faction,COUNT(*) n FROM faction_members WHERE project=? GROUP BY faction').all(project).map(r => [r.faction, r.n]));
    return {
      simulation: true, tick: st.tick, tickMs: TICK_MS, jobs: JOBS,
      resources: { rations: Math.round(st.rations), power: Math.round(st.power), parts: Math.round(st.parts) },
      crew: s.crew.map(c => ({ id: c.id, label: c.label, role: c.role, faction: c.faction, working: c.working,
        duty: c.working ? 'work' : c.duty, job: c.job, energy: Math.round(c.energy), mood: Math.round(c.mood), social: Math.round(c.social) })),
      factions: db.prepare('SELECT id,name,color,motto FROM factions WHERE project=? ORDER BY created,id').all(project).map(f => ({ ...f, members: counts[f.id] || 0 })),
      relations: db.prepare('SELECT a,b,value FROM faction_relations WHERE project=? ORDER BY a,b').all(project).map(r => ({ a: r.a, b: r.b, value: Math.round(r.value) })),
      events: db.prepare('SELECT id,tick,at,kind,text FROM colony_events WHERE project=? ORDER BY id DESC LIMIT 20').all(project),
    };
  }
  crewIn(staff, id) {
    if (typeof id !== 'string' || !staff.profiles.some(p => p.id === id)) throw Error('Choose a crew member in this project.');
    return id;
  }
  factionIn(project, id) {
    if (typeof id !== 'string' || !this.db.prepare('SELECT 1 FROM factions WHERE project=? AND id=?').get(project, id)) throw Error('Choose a faction in this project.');
    return id;
  }
  assignJob(project, staff, x) {
    input(x, ['staff', 'job']);
    return this.tx(() => {
      this.settle(project, staff);
      const id = this.crewIn(staff, x.staff);
      if (!Object.hasOwn(JOBS, x.job)) throw Error('Choose a colony job.');
      this.db.prepare('UPDATE crew_needs SET job=? WHERE project=? AND staff=?').run(x.job, project, id);
      return this.view(project, staff);
    });
  }
  createFaction(project, staff, x) {
    input(x, ['name', 'color', 'motto']);
    return this.tx(() => {
      this.settle(project, staff);
      const name = clean(x.name, 'a faction name', 40);
      const motto = x.motto === undefined || x.motto === '' ? '' : clean(x.motto, 'a motto', 80);
      if (typeof x.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(x.color)) throw Error('Choose a faction color.');
      const db = this.db, n = db.prepare('SELECT COUNT(*) n FROM factions WHERE project=?').get(project).n;
      if (n >= MAX_FACTIONS) throw Error('A colony holds up to ' + MAX_FACTIONS + ' factions.');
      if (db.prepare('SELECT 1 FROM factions WHERE project=? AND name=?').get(project, name)) throw Error('That faction already exists.');
      const id = 'f-' + randomUUID().slice(0, 8);
      db.prepare('INSERT INTO factions VALUES(?,?,?,?,?,?)').run(project, id, name, x.color.toLowerCase(), motto, this.now());
      for (const o of db.prepare('SELECT id FROM factions WHERE project=? AND id<>?').all(project, id)) {
        const [a, b] = pair(id, o.id);
        db.prepare('INSERT INTO faction_relations VALUES(?,?,?,0)').run(project, a, b);
      }
      this.log(project, db.prepare('SELECT tick FROM colony_state WHERE project=?').get(project).tick, 'sim', 'A new faction formed: ' + name + '.');
      return this.view(project, staff);
    });
  }
  assignFaction(project, staff, x) {
    input(x, ['staff', 'faction']);
    return this.tx(() => {
      this.settle(project, staff);
      const id = this.crewIn(staff, x.staff), faction = this.factionIn(project, x.faction);
      this.db.prepare('INSERT INTO faction_members VALUES(?,?,?) ON CONFLICT(project,staff) DO UPDATE SET faction=excluded.faction').run(project, id, faction);
      return this.view(project, staff);
    });
  }
  // A truce is bought with rations, so it is a choice with a cost rather than a free reset.
  truce(project, staff, x) {
    input(x, ['a', 'b']);
    return this.tx(() => {
      this.settle(project, staff);
      const a = this.factionIn(project, x.a), b = this.factionIn(project, x.b);
      if (a === b) throw Error('Choose two different factions.');
      const db = this.db, st = db.prepare('SELECT * FROM colony_state WHERE project=?').get(project);
      if (st.rations < 10) throw Error('A truce feast needs 10 rations.');
      const [p, q] = pair(a, b);
      db.prepare('UPDATE colony_state SET rations=rations-10 WHERE project=?').run(project);
      db.prepare('UPDATE faction_relations SET value=MIN(100,value+15) WHERE project=? AND a=? AND b=?').run(project, p, q);
      const names = db.prepare('SELECT name FROM factions WHERE project=? AND id IN (?,?) ORDER BY id').all(project, p, q).map(r => r.name);
      this.log(project, st.tick, 'sim', 'You hosted a truce feast for ' + names.join(' and ') + '.');
      return this.view(project, staff);
    });
  }
  // A crew member's conversation with the user, oldest first. Only replies a real model gave are stored.
  chatLog(project, staff, id) {
    if (project == null) return [];
    const sid = this.crewIn(staff, id);
    return this.db.prepare('SELECT who,route,model,text,at FROM crew_chat WHERE project=? AND staff=? ORDER BY id DESC LIMIT ?').all(project, sid, CHAT_KEEP).reverse();
  }
  chatSave(project, staff, id, said, reply) {
    return this.tx(() => {
      this.settle(project, staff);
      const db = this.db, sid = this.crewIn(staff, id), at = this.now();
      const add = db.prepare('INSERT INTO crew_chat(project,staff,at,who,route,model,text) VALUES(?,?,?,?,?,?,?)');
      add.run(project, sid, at, 'you', reply.route, reply.model, said);
      add.run(project, sid, at, 'crew', reply.route, reply.model, reply.text);
      db.prepare('DELETE FROM crew_chat WHERE project=? AND staff=? AND id NOT IN (SELECT id FROM crew_chat WHERE project=? AND staff=? ORDER BY id DESC LIMIT ?)').run(project, sid, project, sid, CHAT_KEEP);
      // Being talked to is company: a small simulated lift, never a change to real work.
      db.prepare('UPDATE crew_needs SET social=MIN(100,social+15),mood=MIN(100,mood+2) WHERE project=? AND staff=?').run(project, sid);
      return this.chatLog(project, staff, sid);
    });
  }
}

module.exports = { Colony, step, rng, hash, TICK_MS, CATCH_UP, JOBS, ROLE_JOB, SEEDS };
