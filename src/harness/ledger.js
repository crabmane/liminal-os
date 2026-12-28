'use strict';
// The Ledger (Enterprise District, phase 6b): the owner's own record of money in and out, and an
// estimate of what the recorded model calls cost at prices the owner wrote.
//
// Nothing here moves money, talks to a bank or a provider's billing, or knows a price by itself.
// - An entry is the owner's record of something that happened: revenue or an expense, on a day.
// - A recurring item is the owner's statement of a cost or income that comes round. It is never
//   posted by itself: the owner records each occurrence with one press.
// - A model price is a figure the owner typed. The cost shown for model calls is recorded tokens
//   times that price, always marked as an estimate, and a model with no price is listed as
//   unpriced rather than counted as free. What a provider really charged is an expense the owner
//   enters from the bill.
// Amounts are whole numbers of hundredths of the currency (12.50 is 1250), so sums are exact.
// A day is a day of the calendar: "today" and "this month" follow this computer's own calendar.
// Only the model-cost estimate counts recorded calls by days in UTC, as the Treasury counts them.
const { randomUUID } = require('node:crypto');

const KINDS = Object.freeze(['revenue', 'expense']);
const EVERY = Object.freeze(['week', 'month', 'year']);
// The most one entry holds is 4,000,000,000.00. With the most entries the ledger keeps, all at that
// amount, a sum is 8e15 hundredths: inside the range (up to 2^53 - 1) in which whole numbers are
// exact. So no sum of the record can leave it; raise one of the two only by lowering the other.
const LIMITS = Object.freeze({ entries: 20000, recurring: 200, prices: 200, amount: 4e11, price: 1e9, category: 40, memo: 300, list: 500 });
const MOST = `${String(Math.floor(LIMITS.amount / 100)).replace(/\B(?=(\d{3})+$)/g, ',')}.${String(LIMITS.amount % 100).padStart(2, '0')}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CTRL = /[\x00-\x1f\x7f]/;
const DAY = 86400000;
const LAST = 32503680000000; // the year 3000
const STALE = 'This record changed since you opened it. Reload and try again.';
const MAX_STEP = 1e9;
// As the Treasury counts: only a recorded call the harness could have written.
const GOOD = `json_valid(data) AND json_type(data,'$.tokensIn')='integer' AND json_type(data,'$.tokensOut')='integer'
  AND json_extract(data,'$.tokensIn') BETWEEN 0 AND ${MAX_STEP} AND json_extract(data,'$.tokensOut') BETWEEN 0 AND ${MAX_STEP}`;
// A scripted step is not a model call: the scripted provider is not AI, uses no tokens and has no
// price. It is left out of the estimate, as the Treasury keeps it out of model use.
const SCRIPTED = 'scripted';
const NO_SCRIPT_PRICE = 'A script is not a model: the scripted provider is not AI, uses no tokens and has no price. Write a price for a model the record shows.';
const NO_AGENT = 'A recurring item takes no agent: it keeps a project and a department. Leave the agent out, and set it on each entry after you record it.';

const only = (x, keys, what) => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw Error(`${what} is a set of named fields.`);
  const extra = Object.keys(x).find((k) => !keys.includes(k));
  if (extra !== undefined) throw Error(`${what} has no field “${String(extra).slice(0, 40)}”.`);
};
function line(x, name, max) {
  const v = x === undefined || x === null ? '' : x;
  if (typeof v !== 'string' || CTRL.test(v) || v.trim().length > max) throw Error(`The ${name} is one line of at most ${max} characters.`);
  return v.trim();
}
const kind = (v) => { if (!KINDS.includes(v)) throw Error(`An entry is one of: ${KINDS.join(', ')}.`); return v; };
const amount = (v, max = LIMITS.amount) => { if (!Number.isSafeInteger(v) || v <= 0 || v > max) throw Error(`Give the amount as a whole number of hundredths, above 0 (12.50 is 1250). One entry holds at most ${MOST}, so that sums stay exact.`); return v; };
const currency = (v) => { if (typeof v !== 'string' || !/^[A-Z]{3}$/.test(v)) throw Error('A currency is three capital letters, like EUR.'); return v; };
// A day is a day of the calendar, kept as the UTC midnight that names it (2027-03-31 is
// Date.UTC(2027, 2, 31) wherever this computer is).
const day = (v) => { if (!Number.isSafeInteger(v) || v < 0 || v > LAST || v % DAY !== 0) throw Error('Give the day as a date.'); return v; };
// Today on this computer's own calendar, in that form: a new entry is dated today here, and a
// recurring item is due from the start of its day here, not from midnight in UTC.
const today = (now) => { const d = new Date(now); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
// The next occurrence after `at`. `anchor` is the day of the month the item was set for: a month
// that lacks it (a 31st, a 29 February) uses its last day, and the month after goes back to it.
function later(at, every, anchor) {
  const d = new Date(at);
  if (every === 'week') return at + 7 * DAY;
  const y = d.getUTCFullYear() + (every === 'year' ? 1 : 0), m = d.getUTCMonth() + (every === 'month' ? 1 : 0);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(anchor, last));
}

class Ledger {
  constructor(harness) { this.h = harness; }

  // Who an entry is for: a project, a department and an agent of this organization, each or none.
  refs(input) {
    const h = this.h, out = {};
    for (const [key, table] of [['projectId', 'projects'], ['departmentId', 'departments'], ['agentId', 'agents']]) {
      const v = input[key];
      if (v === undefined || v === null || v === '') { out[key] = null; continue; }
      if (typeof v !== 'string' || !h.get(`SELECT 1 FROM ${table} WHERE id=?`, v)) throw Error(`Choose a ${key.replace('Id', '')} of this organization, or none.`);
      out[key] = v;
    }
    return out;
  }
  names(r) {
    const h = this.h, name = (table, id) => (id ? h.get(`SELECT name FROM ${table} WHERE id=?`, id)?.name ?? null : null);
    return { projectId: r.project_id, projectName: name('projects', r.project_id), departmentId: r.department_id, departmentName: name('departments', r.department_id),
      agentId: r.agent_id ?? null, agentName: name('agents', r.agent_id) };
  }
  map(r) {
    return { id: r.id, kind: r.kind, amount: r.amount, currency: r.currency, category: r.category, memo: r.memo, day: r.on_day, ...this.names(r),
      recurringId: r.recurring_id, revision: r.revision, createdAt: r.created_at, updatedAt: r.updated_at };
  }
  row(id, table = 'ledger_entries') {
    const r = typeof id === 'string' && UUID.test(id) ? this.h.get(`SELECT * FROM ${table} WHERE id=?`, id) : null;
    if (!r) throw Error(table === 'ledger_entries' ? 'Unknown entry.' : 'Unknown recurring item.');
    return r;
  }
  fresh(id, expected, table) {
    const r = this.row(id, table);
    if (!Number.isSafeInteger(expected) || expected !== r.revision) throw Error(STALE);
    return r;
  }
  cleaned(input, extra = []) {
    only(input, ['kind', 'amount', 'currency', 'category', 'memo', 'projectId', 'departmentId', 'agentId', ...extra], 'A ledger record');
    return { kind: kind(input.kind), amount: amount(input.amount), currency: currency(input.currency), category: line(input.category, 'category', LIMITS.category),
      memo: line(input.memo, 'memo', LIMITS.memo), ...this.refs(input) };
  }
  insert(c, on, recurringId = null) {
    const h = this.h, id = randomUUID(), at = h.now();
    if (h.get('SELECT COUNT(*) AS n FROM ledger_entries').n >= LIMITS.entries) throw Error(`The ledger keeps up to ${LIMITS.entries} entries.`);
    h.run(`INSERT INTO ledger_entries(id,kind,amount,currency,category,memo,on_day,project_id,department_id,agent_id,recurring_id,revision,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?,?)`, id, c.kind, c.amount, c.currency, c.category, c.memo, on, c.projectId, c.departmentId, c.agentId, recurringId, at, at);
    return id;
  }

  // Records something that happened. The day defaults to today.
  add(input) {
    const h = this.h;
    let id;
    h.events.transaction(() => {
      const c = this.cleaned(input, ['day']);
      id = this.insert(c, input.day === undefined || input.day === null ? today(h.now()) : day(input.day));
      h.events.append('ledger.entry', { entryId: id, kind: c.kind, state: 'added' });
    });
    h.changed();
    return this.map(this.row(id));
  }
  update(id, patch, expected) {
    only(patch, ['amount', 'currency', 'category', 'memo', 'day', 'projectId', 'departmentId', 'agentId'], 'A change to an entry');
    const h = this.h;
    h.events.transaction(() => {
      const r = this.fresh(id, expected), cur = this.map(r), has = (k) => Object.hasOwn(patch, k);
      const refs = this.refs({ projectId: has('projectId') ? patch.projectId : cur.projectId, departmentId: has('departmentId') ? patch.departmentId : cur.departmentId, agentId: has('agentId') ? patch.agentId : cur.agentId });
      const next = { amount: has('amount') ? amount(patch.amount) : cur.amount, currency: has('currency') ? currency(patch.currency) : cur.currency,
        category: has('category') ? line(patch.category, 'category', LIMITS.category) : cur.category, memo: has('memo') ? line(patch.memo, 'memo', LIMITS.memo) : cur.memo,
        day: has('day') ? day(patch.day) : cur.day, ...refs };
      if (Object.keys(next).every((k) => next[k] === cur[k])) return;
      h.run('UPDATE ledger_entries SET amount=?, currency=?, category=?, memo=?, on_day=?, project_id=?, department_id=?, agent_id=?, revision=revision+1, updated_at=? WHERE id=?',
        next.amount, next.currency, next.category, next.memo, next.day, next.projectId, next.departmentId, next.agentId, h.now(), id);
      h.events.append('ledger.entry', { entryId: id, kind: r.kind, state: 'changed' });
    });
    h.changed();
    return this.map(this.row(id));
  }
  remove(id, expected) {
    const h = this.h;
    h.events.transaction(() => {
      const r = this.fresh(id, expected);
      h.run('DELETE FROM ledger_entries WHERE id=?', id);
      h.events.append('ledger.entry', { entryId: id, kind: r.kind, state: 'removed' });
    });
    h.changed();
    return { removed: true };
  }

  // A range of days, both ends included. With none given: this month on this computer's calendar.
  range(q = {}) {
    const d = new Date(today(this.h.now()));
    const from = q.from === undefined || q.from === null ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) : day(q.from);
    const to = q.to === undefined || q.to === null ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0) : day(q.to);
    if (to < from) throw Error('The last day is before the first.');
    return { from, to };
  }
  list(q = {}) {
    only(q, ['from', 'to', 'kind', 'limit'], 'A ledger query');
    const { from, to } = this.range(q), cond = ['on_day BETWEEN ? AND ?'], args = [from, to];
    if (q.kind !== undefined && q.kind !== null && q.kind !== '') { cond.push('kind=?'); args.push(kind(q.kind)); }
    const limit = q.limit === undefined ? LIMITS.list : q.limit;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > LIMITS.list) throw Error(`A list holds 1 to ${LIMITS.list} entries.`);
    const sql = `FROM ledger_entries WHERE ${cond.join(' AND ')}`;
    return { from, to, entries: this.h.all(`SELECT * ${sql} ORDER BY on_day DESC, created_at DESC, rowid DESC LIMIT ?`, ...args, limit).map((r) => this.map(r)), total: this.h.get(`SELECT COUNT(*) AS n ${sql}`, ...args).n };
  }

  // Sums of the entries in a range, one line per currency: nothing is converted between currencies.
  summary(q = {}) {
    only(q, ['from', 'to'], 'A ledger query');
    const h = this.h, { from, to } = this.range(q);
    const sums = (group) => h.all(`SELECT currency, ${group} AS k, COALESCE(SUM(CASE WHEN kind='revenue' THEN amount ELSE 0 END),0) AS revenue,
      COALESCE(SUM(CASE WHEN kind='expense' THEN amount ELSE 0 END),0) AS expense FROM ledger_entries WHERE on_day BETWEEN ? AND ? GROUP BY currency, ${group} ORDER BY currency, k`, from, to);
    const name = (table, id) => (id ? h.get(`SELECT name FROM ${table} WHERE id=?`, id)?.name ?? 'removed' : null);
    const by = (group, table) => sums(group).filter((r) => r.k !== null && r.k !== '').map((r) => ({ currency: r.currency, id: table ? r.k : undefined, name: table ? name(table, r.k) : r.k, revenue: r.revenue, expense: r.expense }));
    const totals = h.all(`SELECT currency, COALESCE(SUM(CASE WHEN kind='revenue' THEN amount ELSE 0 END),0) AS revenue, COALESCE(SUM(CASE WHEN kind='expense' THEN amount ELSE 0 END),0) AS expense, COUNT(*) AS entries
      FROM ledger_entries WHERE on_day BETWEEN ? AND ? GROUP BY currency ORDER BY currency`, from, to).map((r) => ({ currency: r.currency, revenue: r.revenue, expense: r.expense, net: r.revenue - r.expense, entries: r.entries }));
    return { from, to, totals, byCategory: by('category', null), byProject: by('project_id', 'projects'), byDepartment: by('department_id', 'departments'), byAgent: by('agent_id', 'agents') };
  }

  // ---- What comes round. Never posted by itself.
  recurringMap(r) {
    return { id: r.id, kind: r.kind, amount: r.amount, currency: r.currency, category: r.category, memo: r.memo, every: r.every, nextDay: r.next_day, ...this.names(r),
      endedAt: r.ended_at, due: r.ended_at == null && r.next_day <= today(this.h.now()), revision: r.revision };
  }
  recurring() { return this.h.all('SELECT * FROM ledger_recurring ORDER BY (ended_at IS NOT NULL), next_day, created_at').map((r) => this.recurringMap(r)); }
  addRecurring(input) {
    const h = this.h;
    let id;
    h.events.transaction(() => {
      // The table keeps no agent for what comes round: an agent given here would be dropped unsaid.
      if (input && typeof input === 'object' && input.agentId !== undefined && input.agentId !== null && input.agentId !== '') throw Error(NO_AGENT);
      const c = this.cleaned(input, ['every', 'nextDay']);
      if (!EVERY.includes(input.every)) throw Error(`A recurring item comes round every one of: ${EVERY.join(', ')}.`);
      if (h.get('SELECT COUNT(*) AS n FROM ledger_recurring').n >= LIMITS.recurring) throw Error(`The ledger keeps up to ${LIMITS.recurring} recurring items.`);
      id = randomUUID();
      const at = h.now(), first = input.nextDay === undefined || input.nextDay === null ? today(at) : day(input.nextDay);
      h.run(`INSERT INTO ledger_recurring(id,kind,amount,currency,category,memo,every,next_day,anchor,project_id,department_id,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
        id, c.kind, c.amount, c.currency, c.category, c.memo, input.every, first, new Date(first).getUTCDate(), c.projectId, c.departmentId, at, at);
      h.events.append('ledger.recurring', { recurringId: id, state: 'added' });
    });
    h.changed();
    return this.recurringMap(this.row(id, 'ledger_recurring'));
  }
  // Records the occurrence that is due as an entry on its day, and moves the item to its next day.
  // The owner's press, one occurrence at a time: an occurrence that is not due yet is refused.
  post(id, expected) {
    const h = this.h;
    let entryId;
    h.events.transaction(() => {
      const r = this.fresh(id, expected, 'ledger_recurring');
      if (r.ended_at != null) throw Error('This recurring item has ended.');
      if (r.next_day > today(h.now())) throw Error('Its next occurrence is not due yet.');
      entryId = this.insert({ kind: r.kind, amount: r.amount, currency: r.currency, category: r.category, memo: r.memo, projectId: r.project_id, departmentId: r.department_id, agentId: null }, r.next_day, r.id);
      h.run('UPDATE ledger_recurring SET next_day=?, revision=revision+1, updated_at=? WHERE id=?', later(r.next_day, r.every, r.anchor), h.now(), r.id);
      h.events.append('ledger.entry', { entryId, kind: r.kind, state: 'added' });
      h.events.append('ledger.recurring', { recurringId: r.id, state: 'posted' });
    });
    h.changed();
    return { entry: this.map(this.row(entryId)), recurring: this.recurringMap(this.row(id, 'ledger_recurring')) };
  }
  endRecurring(id, expected) {
    const h = this.h;
    h.events.transaction(() => {
      const r = this.fresh(id, expected, 'ledger_recurring');
      if (r.ended_at != null) return;
      h.run('UPDATE ledger_recurring SET ended_at=?, revision=revision+1, updated_at=? WHERE id=?', h.now(), h.now(), r.id);
      h.events.append('ledger.recurring', { recurringId: r.id, state: 'ended' });
    });
    h.changed();
    return this.recurringMap(this.row(id, 'ledger_recurring'));
  }

  // ---- The owner's prices for models, in hundredths of a currency per million tokens.
  prices() {
    return this.h.all('SELECT * FROM model_prices ORDER BY provider, model').map((r) => ({ provider: r.provider, model: r.model, inputPerMillion: r.input_per_million, outputPerMillion: r.output_per_million, currency: r.currency, revision: r.revision, updatedAt: r.updated_at }));
  }
  setPrice(input, expected) {
    only(input, ['provider', 'model', 'inputPerMillion', 'outputPerMillion', 'currency'], 'A model price');
    const h = this.h, provider = line(input.provider, 'provider', 40), model = line(input.model, 'model', 120);
    if (!provider || !model) throw Error('A price names a provider and a model, as the record shows them.');
    if (provider.toLowerCase() === SCRIPTED) throw Error(NO_SCRIPT_PRICE);
    const price = (v) => { if (!Number.isSafeInteger(v) || v < 0 || v > LIMITS.price) throw Error('Give each price as a whole number of hundredths per million tokens, 0 or more.'); return v; };
    const inn = price(input.inputPerMillion), out = price(input.outputPerMillion), cur = currency(input.currency);
    h.events.transaction(() => {
      const have = h.get('SELECT * FROM model_prices WHERE provider=? AND model=?', provider, model);
      if (have) {
        if (!Number.isSafeInteger(expected) || expected !== have.revision) throw Error(STALE);
        h.run('UPDATE model_prices SET input_per_million=?, output_per_million=?, currency=?, revision=revision+1, updated_at=? WHERE provider=? AND model=?', inn, out, cur, h.now(), provider, model);
      } else {
        if (expected != null) throw Error(STALE);
        if (h.get('SELECT COUNT(*) AS n FROM model_prices').n >= LIMITS.prices) throw Error(`The ledger keeps up to ${LIMITS.prices} model prices.`);
        h.run('INSERT INTO model_prices(provider,model,input_per_million,output_per_million,currency,revision,updated_at) VALUES(?,?,?,?,?,1,?)', provider, model, inn, out, cur, h.now());
      }
      h.events.append('ledger.price', { provider, model, removed: false });
    });
    h.changed();
    return this.prices().find((p) => p.provider === provider && p.model === model);
  }
  removePrice(provider, model, expected) {
    const h = this.h;
    h.events.transaction(() => {
      const have = typeof provider === 'string' && typeof model === 'string' ? h.get('SELECT * FROM model_prices WHERE provider=? AND model=?', provider, model) : null;
      if (!have) throw Error('No price for that model.');
      if (!Number.isSafeInteger(expected) || expected !== have.revision) throw Error(STALE);
      h.run('DELETE FROM model_prices WHERE provider=? AND model=?', provider, model);
      h.events.append('ledger.price', { provider, model, removed: true });
    });
    h.changed();
    return this.prices();
  }

  // Recorded tokens in a range of days, by model, times the owner's price for that model. Always an
  // estimate: the tokens are the record's, the price is the owner's figure. A model with no price
  // is listed with its tokens and no cost, and is not in any total. Scripted steps are not listed.
  modelCosts(q = {}) {
    only(q, ['from', 'to'], 'A ledger query');
    const h = this.h, { from, to } = this.range(q);
    const prices = new Map(this.prices().map((p) => [p.provider + '\u0000' + p.model, p]));
    const rows = h.all(`SELECT json_extract(data,'$.provider') AS provider, json_extract(data,'$.model') AS model, SUM(json_extract(data,'$.tokensIn')) AS tin, SUM(json_extract(data,'$.tokensOut')) AS tout,
      COUNT(*) AS calls, MAX(CASE WHEN json_extract(data,'$.estimated') IN (1, json('true')) THEN 1 ELSE 0 END) AS est
      FROM events WHERE type='step.model' AND at>=? AND at<? AND ${GOOD} AND json_extract(data,'$.provider') IS NOT ? GROUP BY 1, 2 ORDER BY 1, 2`, from, to + DAY, SCRIPTED);
    const models = [], totals = new Map();
    for (const r of rows) {
      const p = prices.get(String(r.provider) + '\u0000' + String(r.model));
      // Hundredths per million tokens, rounded to the nearest hundredth for this model's total.
      const cost = p ? Math.round((r.tin * p.inputPerMillion + r.tout * p.outputPerMillion) / 1e6) : null;
      models.push({ provider: r.provider, model: r.model, calls: r.calls, tokensIn: r.tin, tokensOut: r.tout, tokensEstimated: !!r.est, priced: !!p, currency: p?.currency ?? null, cost });
      if (p) totals.set(p.currency, (totals.get(p.currency) ?? 0) + cost);
    }
    return { from, to, models, totals: [...totals].sort().map(([cur, cost]) => ({ currency: cur, cost })), unpriced: models.filter((m) => !m.priced).length,
      note: 'An estimate: recorded tokens times the price you wrote for each model. It is not what a provider charged; enter that as an expense from the bill.' };
  }
}

// For a restored backup: the three tables are data the owner did not write through this code, and
// the Ledger reads every column of a row, so one value it cannot read would close the whole page.
// A row this build would not have written is dropped: a number that is not a whole one inside the
// Ledger's own limits, a currency that is not three capitals, a day that is not a UTC midnight, a
// kind or a rhythm it does not keep, a category or memo that is not one line. A project,
// department, agent or recurring item that is not there is taken off the row, since the Ledger
// allows none. Entries are kept, oldest first, only while each currency's revenue and expense
// still add up to a number this app can show. Nothing here posts, pays or starts anything.
const { untrusted } = require('./db');
function restoreLedger(db) {
  const whole = (x, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x) && x >= min && x <= max;
  const words = (x, max, required = false) => typeof x === 'string' && !CTRL.test(x) && x.length <= max && x === x.trim() && (!required || !!x);
  const letters = (x) => typeof x === 'string' && /^[A-Z]{3}$/.test(x);
  const on = (x) => whole(x, 0, LAST) && x % DAY === 0;
  const money = (r) => KINDS.includes(r.kind) && whole(r.amount, 1, LIMITS.amount) && letters(r.currency) && words(r.category, LIMITS.category) && words(r.memo, LIMITS.memo)
    && whole(r.revision, 1) && whole(r.created_at, 0) && whole(r.updated_at, 0);
  const drop = (table, r) => db.prepare(`DELETE FROM ${table} WHERE rowid=?`).run(r.rid);
  const known = (table, r, refs) => {
    for (const [col, parent] of refs) {
      if (r[col] !== null && !(typeof r[col] === 'string' && db.prepare(`SELECT 1 FROM ${parent} WHERE id=?`).get(r[col]))) db.prepare(`UPDATE ${table} SET ${col}=NULL WHERE rowid=?`).run(r.rid);
    }
  };
  const recurring = new Set();
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM ledger_recurring ORDER BY created_at, id')) {
    const ok = recurring.size < LIMITS.recurring && typeof r.id === 'string' && UUID.test(r.id) && money(r) && EVERY.includes(r.every) && on(r.next_day) && whole(r.anchor, 1, 31)
      && (r.ended_at === null || whole(r.ended_at, 0));
    if (!ok) { drop('ledger_recurring', r); continue; }
    recurring.add(r.id);
    known('ledger_recurring', r, [['project_id', 'projects'], ['department_id', 'departments']]);
  }
  const sums = new Map();
  const fits = (r) => {
    const key = r.currency + r.kind, total = (sums.get(key) ?? 0) + r.amount;
    if (!Number.isSafeInteger(total)) return false;
    sums.set(key, total);
    return true;
  };
  let entries = 0;
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM ledger_entries ORDER BY created_at, id')) {
    const ok = entries < LIMITS.entries && typeof r.id === 'string' && UUID.test(r.id) && money(r) && on(r.on_day) && fits(r);
    if (!ok) { drop('ledger_entries', r); continue; }
    entries++;
    known('ledger_entries', r, [['project_id', 'projects'], ['department_id', 'departments'], ['agent_id', 'agents']]);
    if (r.recurring_id !== null && !recurring.has(r.recurring_id)) db.prepare('UPDATE ledger_entries SET recurring_id=NULL WHERE rowid=?').run(r.rid);
  }
  let prices = 0;
  for (const r of untrusted(db, 'SELECT rowid AS rid, * FROM model_prices ORDER BY provider, model')) {
    const ok = prices < LIMITS.prices && words(r.provider, 40, true) && words(r.model, 120, true) && whole(r.input_per_million, 0, LIMITS.price) && whole(r.output_per_million, 0, LIMITS.price)
      && letters(r.currency) && whole(r.revision, 1) && whole(r.updated_at, 0);
    if (!ok) { drop('model_prices', r); continue; }
    prices++;
  }
}

module.exports = { Ledger, restoreLedger, later, KINDS, EVERY, LIMITS, STALE, DAY };
