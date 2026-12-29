'use strict';
// The organization a world runs as (Enterprise District, phase 1).
//
// A world already has its own folder, harness.db, agents, departments, projects, memory and
// workspaces, and src/core/multiverse.js creates, switches, archives and restores worlds. So one
// world is one organization, and nothing in this file reads or writes another world. What is kept
// here is the organization's own account of itself: who it is (the profile) and what it has
// written down (records): objectives, products and services, target customers, brand guidelines,
// operating procedures, policies, KPIs and budgets. Departments, projects and knowledge stay in
// the tables they already have.
//
// Every figure is what the owner typed. A KPI's current value is not a measurement, and a budget
// is a plan: nothing here pauses work, and nothing here grants a tool, a permission or a level.
const { randomUUID } = require('node:crypto');
const { ORG_KINDS: KINDS } = require('./events');
const { untrusted } = require('./db');

const FORMAT = 'liminal-organization/1';
const EMBLEMS = Object.freeze(['tower', 'lantern', 'gate', 'anchor', 'compass', 'bridge', 'archive', 'signal', 'orchard', 'forge', 'harbor', 'atrium']);
const LIMITS = Object.freeze({ name: 60, mission: 2000, tagline: 120, title: 120, body: 4000, records: 400 });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const COLOR = /^#[0-9a-f]{6}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;
// One line: no control characters, no line breaks, no marks that reorder text on screen.
const BAD_LINE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
// Several lines: tabs and line feeds are fine, the rest is not.
const BAD_TEXT = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const STALE = 'This changed since you opened it. Reload and try again.';

const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const absent = (x) => x === undefined || x === null || x === '';
function only(x, keys, what) {
  if (!plain(x)) throw Error(`Invalid ${what}.`);
  for (const k of Object.keys(x)) if (!keys.includes(k)) throw Error(`A ${what} has no "${k}".`);
  return x;
}
function lineOf(x, label, max, optional = false) {
  if (optional && absent(x)) return '';
  if (typeof x !== 'string' || !x.trim() || x.trim().length > max || BAD_LINE.test(x.trim())) throw Error(`Enter ${label} (1–${max} characters on one line).`);
  return x.trim();
}
function textOf(x, label, max) {
  if (absent(x)) return '';
  if (typeof x !== 'string' || x.length > max || BAD_TEXT.test(x)) throw Error(`${label} can be up to ${max} characters of plain text.`);
  return x.trim();
}
function dayOf(x, label) {
  if (absent(x)) return undefined;
  const at = typeof x === 'string' && DAY.test(x) ? Date.parse(x + 'T00:00:00Z') : NaN;
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== x) throw Error(`${label} is a date written YYYY-MM-DD.`);
  return x;
}
function numberOf(x, label, optional = false) {
  if (optional && (x === undefined || x === null)) return undefined;
  if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 1e15) throw Error(`${label} is a number.`);
  return x;
}
function wholeOf(x, label) {
  if (x === undefined || x === null) return undefined;
  if (!Number.isSafeInteger(x) || x < 0) throw Error(`${label} is a whole number, 0 or more.`);
  return x;
}
function oneOf(x, list, fallback, message) {
  const v = x === undefined || x === null ? fallback : x;
  if (!list.includes(v)) throw Error(message);
  return v;
}
function stale(have, expected) {
  if (!Number.isSafeInteger(expected) || expected !== have) throw Error(STALE);
}

function identityOf(x) {
  only(x, ['tagline', 'color', 'emblem'], 'organization identity');
  const out = {};
  const tagline = lineOf(x.tagline, 'a tagline', LIMITS.tagline, true);
  if (tagline) out.tagline = tagline;
  if (!absent(x.color)) {
    if (typeof x.color !== 'string' || !COLOR.test(x.color)) throw Error('A colour is written #rrggbb, in lower case.');
    out.color = x.color;
  }
  if (!absent(x.emblem)) out.emblem = oneOf(x.emblem, EMBLEMS, null, `An emblem is one of: ${EMBLEMS.join(', ')}.`);
  return out;
}

// What each kind of record keeps beside its title and text. Always rebuilt key by key, so what is
// stored has a fixed shape and order.
const DATA = Object.freeze({
  objective(d) {
    only(d, ['state', 'due'], 'objective');
    const due = dayOf(d.due, 'The due date');
    return { state: oneOf(d.state, ['open', 'met', 'dropped'], 'open', 'An objective is open, met or dropped.'), ...(due ? { due } : {}) };
  },
  product(d) {
    only(d, ['type', 'price'], 'product');
    const price = lineOf(d.price, 'a price', 60, true);
    return { type: oneOf(d.type, ['product', 'service'], 'product', 'Choose product or service.'), ...(price ? { price } : {}) };
  },
  customer(d) {
    only(d, ['segment'], 'customer');
    const segment = lineOf(d.segment, 'a segment', 120, true);
    return segment ? { segment } : {};
  },
  brand(d) {
    only(d, ['aspect'], 'brand guideline');
    return { aspect: oneOf(d.aspect, ['voice', 'visual', 'naming', 'other'], 'other', 'A brand guideline covers voice, visual, naming or other.') };
  },
  procedure(d) { only(d, [], 'procedure'); return {}; },
  policy(d) { only(d, [], 'policy'); return {}; },
  // The owner's own reading on the day they give. Never filled in by the app.
  kpi(d) {
    only(d, ['unit', 'target', 'current', 'asOf'], 'KPI');
    const unit = lineOf(d.unit, 'a unit', 24, true);
    const current = numberOf(d.current, 'The current value', true), asOf = dayOf(d.asOf, 'The "as of" date');
    if ((current === undefined) !== (asOf === undefined)) throw Error('Give a current value together with the date it was read.');
    return { target: numberOf(d.target, 'The target'), ...(unit ? { unit } : {}), ...(current === undefined ? {} : { current, asOf }) };
  },
  // A plan in tokens, in money (whole minor units, such as cents), or both. Not a cap: see the top of this file.
  budget(d) {
    only(d, ['period', 'tokens', 'amount', 'currency'], 'budget');
    const tokens = wholeOf(d.tokens, 'The token budget'), amount = wholeOf(d.amount, 'The amount');
    if (tokens === undefined && amount === undefined) throw Error('A budget names tokens, an amount, or both.');
    if ((amount === undefined) !== absent(d.currency)) throw Error('Give an amount together with its currency.');
    if (amount !== undefined && (typeof d.currency !== 'string' || !CURRENCY.test(d.currency))) throw Error('A currency is three capital letters, such as USD.');
    return { period: oneOf(d.period, ['month', 'quarter', 'year', 'total'], 'month', 'A budget covers a month, a quarter, a year or the total.'),
      ...(tokens === undefined ? {} : { tokens }), ...(amount === undefined ? {} : { amount, currency: d.currency }) };
  },
});

function shape(r) {
  return { id: r.id, kind: r.kind, title: r.title, body: r.body, data: JSON.parse(r.data), departmentId: r.department_id, projectId: r.project_id,
    status: r.status, revision: r.revision, createdAt: r.created_at, updatedAt: r.updated_at };
}

class Organization {
  constructor(harness) { this.h = harness; }

  profile() { return this.h.get('SELECT * FROM org_profile WHERE one=1') || null; }
  need() {
    const p = this.profile();
    if (!p) throw Error('Found the organization first.');
    return p;
  }

  // Who this world is, with how much it holds. Reads only; an unfounded world says so.
  view() {
    const h = this.h, p = this.profile();
    const counts = {
      agents: h.get('SELECT COUNT(*) AS n FROM agents WHERE fired_at IS NULL').n,
      departments: h.get('SELECT COUNT(*) AS n FROM departments').n,
      projects: h.get('SELECT COUNT(*) AS n FROM projects').n,
      records: Object.fromEntries(KINDS.map((k) => [k, 0])),
    };
    for (const r of h.all("SELECT kind, COUNT(*) AS n FROM org_records WHERE status='active' GROUP BY kind")) counts.records[r.kind] = r.n;
    if (!p) return { format: FORMAT, founded: false, id: null, name: null, mission: '', identity: {}, revision: 0, createdAt: null, updatedAt: null, counts };
    return { format: FORMAT, founded: true, id: p.id, name: p.name, mission: p.mission, identity: JSON.parse(p.identity), revision: p.revision,
      createdAt: p.created_at, updatedAt: p.updated_at, counts };
  }

  // Once per world. The ID is made here and never taken from a caller.
  found(input) {
    only(input, ['name', 'mission', 'identity'], 'organization');
    const name = lineOf(input.name, "the organization's name", LIMITS.name);
    const mission = textOf(input.mission, 'The mission', LIMITS.mission), identity = identityOf(input.identity ?? {});
    const h = this.h;
    h.events.transaction(() => {
      if (this.profile()) throw Error('This world already has its organization. Edit it instead.');
      const id = randomUUID(), at = h.now();
      h.run('INSERT INTO org_profile(one,id,name,mission,identity,revision,created_at,updated_at) VALUES(1,?,?,?,?,1,?,?)', id, name, mission, JSON.stringify(identity), at, at);
      h.events.append('org.created', { orgId: id, name });
    });
    h.changed();
    return this.view();
  }

  // `expected` is the revision the caller last read; a write made from an older one is refused.
  update(patch, expected) {
    only(patch, ['name', 'mission', 'identity'], 'organization');
    const h = this.h;
    h.events.transaction(() => {
      const p = this.need();
      stale(p.revision, expected);
      const next = {
        name: patch.name === undefined ? p.name : lineOf(patch.name, "the organization's name", LIMITS.name),
        mission: patch.mission === undefined ? p.mission : textOf(patch.mission, 'The mission', LIMITS.mission),
        identity: patch.identity === undefined ? p.identity : JSON.stringify(identityOf(patch.identity)),
      };
      const fields = Object.fromEntries(Object.keys(next).filter((k) => next[k] !== p[k]).map((k) => [k, true]));
      if (!Object.keys(fields).length) return;
      h.run('UPDATE org_profile SET name=?,mission=?,identity=?,revision=revision+1,updated_at=? WHERE one=1', next.name, next.mission, next.identity, h.now());
      h.events.append('org.updated', { orgId: p.id, name: next.name, fields });
    });
    h.changed();
    return this.view();
  }

  records({ kind = null, archived = false } = {}) {
    if (kind !== null && !KINDS.includes(kind)) throw Error(`A record is one of: ${KINDS.join(', ')}.`);
    const status = archived ? 'archived' : 'active';
    const rows = kind ? this.h.all('SELECT * FROM org_records WHERE status=? AND kind=? ORDER BY created_at, id', status, kind)
      : this.h.all('SELECT * FROM org_records WHERE status=? ORDER BY kind, created_at, id', status);
    return rows.map(shape);
  }
  record(id) {
    const r = typeof id === 'string' && UUID.test(id) ? this.h.get('SELECT * FROM org_records WHERE id=?', id) : null;
    if (!r) throw Error('Unknown organization record.');
    return shape(r);
  }

  // A record may name one department and one project of this world; neither is required.
  clean(kind, x) {
    const link = (id, table, what) => {
      if (id === undefined || id === null) return null;
      if (typeof id !== 'string' || !this.h.get(`SELECT 1 FROM ${table} WHERE id=?`, id)) throw Error(`Unknown ${what}.`);
      return id;
    };
    return { title: lineOf(x.title, 'a title', LIMITS.title), body: textOf(x.body, 'The text', LIMITS.body), data: JSON.stringify(DATA[kind](x.data ?? {})),
      departmentId: link(x.departmentId, 'departments', 'department'), projectId: link(x.projectId, 'projects', 'project') };
  }

  addRecord(input) {
    only(input, ['kind', 'title', 'body', 'data', 'departmentId', 'projectId'], 'record');
    if (!KINDS.includes(input.kind)) throw Error(`A record is one of: ${KINDS.join(', ')}.`);
    const h = this.h, id = randomUUID();
    h.events.transaction(() => {
      const p = this.need(), row = this.clean(input.kind, input), at = h.now();
      if (h.get('SELECT COUNT(*) AS n FROM org_records').n >= LIMITS.records) throw Error(`An organization keeps up to ${LIMITS.records} records, archived ones included.`);
      h.run('INSERT INTO org_records(id,kind,title,body,data,department_id,project_id,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,?,?)',
        id, input.kind, row.title, row.body, row.data, row.departmentId, row.projectId, 'active', at, at);
      h.events.append('org.record.saved', { orgId: p.id, recordId: id, kind: input.kind, title: row.title, created: true, revision: 1 });
    });
    h.changed();
    return this.record(id);
  }

  updateRecord(id, patch, expected) {
    only(patch, ['title', 'body', 'data', 'departmentId', 'projectId'], 'record');
    const h = this.h;
    h.events.transaction(() => {
      const p = this.need(), cur = this.record(id);
      stale(cur.revision, expected);
      if (cur.status !== 'active') throw Error('Restore this record before editing it.');
      const merged = { ...cur };
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) merged[k] = v;
      const row = this.clean(cur.kind, merged);
      h.run('UPDATE org_records SET title=?,body=?,data=?,department_id=?,project_id=?,revision=revision+1,updated_at=? WHERE id=?',
        row.title, row.body, row.data, row.departmentId, row.projectId, h.now(), id);
      h.events.append('org.record.saved', { orgId: p.id, recordId: id, kind: cur.kind, title: row.title, created: false, revision: cur.revision + 1 });
    });
    h.changed();
    return this.record(id);
  }

  // Archiving keeps the record and its history; nothing here deletes one.
  archiveRecord(id, expected, archived = true) {
    if (typeof archived !== 'boolean') throw Error('Invalid record state.');
    const h = this.h;
    h.events.transaction(() => {
      const p = this.need(), cur = this.record(id);
      stale(cur.revision, expected);
      if ((cur.status === 'archived') === archived) return;
      h.run('UPDATE org_records SET status=?,revision=revision+1,updated_at=? WHERE id=?', archived ? 'archived' : 'active', h.now(), id);
      h.events.append('org.record.archived', { orgId: p.id, recordId: id, kind: cur.kind, title: cur.title, archived });
    });
    h.changed();
    return this.record(id);
  }
}

// For a restored backup (src/core/backup.js). A backup is untrusted: a profile or record that this
// file would not have written is removed rather than shown, and a link to a department or project
// the backup does not hold is cleared. Returns what was kept.
function restoreOrganization(db) {
  const exists = (table, id) => !!db.prepare(`SELECT 1 FROM ${table} WHERE id=?`).get(id);
  const stamp = (x) => Number.isSafeInteger(x) && x >= 0;
  const rows = untrusted(db, 'SELECT * FROM org_profile');
  let kept = false;
  try {
    const p = rows[0];
    kept = rows.length === 1 && !p.bad && p.one === 1 && typeof p.id === 'string' && UUID.test(p.id) && lineOf(p.name, 'a name', LIMITS.name) === p.name
      && typeof p.mission === 'string' && textOf(p.mission, 'The mission', LIMITS.mission) === p.mission
      && typeof p.identity === 'string' && JSON.stringify(identityOf(JSON.parse(p.identity))) === p.identity
      && Number.isSafeInteger(p.revision) && p.revision >= 1 && stamp(p.created_at) && stamp(p.updated_at);
  } catch { kept = false; }
  if (!kept) {
    db.exec('DELETE FROM org_records; DELETE FROM org_profile;');
    return { profile: false, records: 0 };
  }
  let records = 0;
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM org_records ORDER BY created_at, id')) {
    let ok = false;
    try {
      ok = !r.bad && records < LIMITS.records && typeof r.id === 'string' && UUID.test(r.id) && KINDS.includes(r.kind) && ['active', 'archived'].includes(r.status)
        && lineOf(r.title, 'a title', LIMITS.title) === r.title && typeof r.body === 'string' && textOf(r.body, 'The text', LIMITS.body) === r.body
        && typeof r.data === 'string' && JSON.stringify(DATA[r.kind](JSON.parse(r.data))) === r.data
        && Number.isSafeInteger(r.revision) && r.revision >= 1 && stamp(r.created_at) && stamp(r.updated_at)
        && (r.department_id === null || typeof r.department_id === 'string') && (r.project_id === null || typeof r.project_id === 'string');
    } catch { ok = false; }
    if (!ok) { db.prepare('DELETE FROM org_records WHERE rowid=?').run(r.rid); continue; }
    if (r.department_id !== null && !exists('departments', r.department_id)) db.prepare('UPDATE org_records SET department_id=NULL WHERE id=?').run(r.id);
    if (r.project_id !== null && !exists('projects', r.project_id)) db.prepare('UPDATE org_records SET project_id=NULL WHERE id=?').run(r.id);
    records++;
  }
  return { profile: true, records };
}

module.exports = { Organization, restoreOrganization, KINDS, EMBLEMS, LIMITS, FORMAT, STALE };
