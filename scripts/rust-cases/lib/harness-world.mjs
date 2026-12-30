// One harness world with its runner, for the harness-record and harness-runner suites. A model is a
// script, or replies a case queues for one.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Harness } = require('../../../src/harness/index.js'), { Runner } = require('../../../src/harness/runner.js'), providers = require('../../../src/harness/providers.js'), classes = require('../../../src/harness/classes.js'), office = require('../../../src/harness/office.js'), crm = require('../../../src/harness/crm.js'), { register } = require('../../../src/harness/integrations.js');
const sha = (s) => createHash('sha256').update(s).digest('hex');
// What the native edition looks up as the original does. Of a model it says the same sentence, and that it cannot ask one yet.
const LOOKED_UP = ['files', 'discord-status', 'github', 'google-drive', 'gmail', 'google-calendar', 'discord-messages', 'notion', 'databases'];
const NOT_MOVED = ['git_status', 'git_diff', 'git_log', 'git_commit', 'run_check'];

class World {
  constructor(dir, now, how) { this.dir = dir; this.h = new Harness(path.join(dir, 'world'), { now, ...how }); this.replies = []; this.asked = []; this.seen = 0; }
  close() { this.h.close(); }
  chat(config, r, h) {
    if (config.kind === 'scripted') return providers.chat(config, r);
    this.asked.push({ to: providers.label(config), tools: r.tools.map((t) => t.function.name).filter((n) => !NOT_MOVED.includes(n)), messages: r.messages.length });
    const next = this.replies.shift() ?? { error: 'Nothing was queued.' };
    if (next.stop) this.runner.stopAll();
    if (next.cancel) h.cancelTask(next.cancel);
    if (next.error) return Promise.reject(Object.assign(Error(next.error), { unreachable: !!next.unreachable }));
    return Promise.resolve({ text: next.text ?? '', toolCalls: next.calls ?? [], model: next.model ?? 'm', usage: next.usage ?? { input: 10, output: 5, estimated: false }, ...(next.protocolError ? { protocolError: next.protocolError } : {}) });
  }
  // One runner from start to idle, one task at a time.
  async work() {
    const r = this.runner = new Runner(this.h, { concurrency: 1, chat: (c, q) => this.chat(c, q, this.h) });
    if (!r.start()) return 'held elsewhere';
    await r.idle(); r.close();
    return this.asked.splice(0);
  }
  tables() {
    const out = {};
    for (const { name } of this.h.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'memory\\_fts\\_%' ESCAPE '\\' ORDER BY name")) {
      const r = this.h.all(`SELECT * FROM "${name}" ORDER BY rowid`); if (r.length) out[name] = r.length + ' ' + sha(JSON.stringify(r));
    }
    return out;
  }
  answer(op, a) {
    const h = this.h;
    switch (op) {
      case 'work': return this.work();
      case 'queue': this.replies.push(...a); return null;
      case 'attach': { this.h.close(); this.h = new Harness(path.join(this.dir, 'world'), { now: h.now, attach: true }); return null; }
      case 'news': { const e = h.events.list({ after: this.seen, limit: 1000 }); this.seen = e.at(-1)?.id ?? this.seen; return e.map((x) => [x.at, x.type, x.agentId, x.taskId, x.data]); }
      case 'tables': return this.tables();
      case 'rows': return h.all(a[0]);
      case 'usage': { const { historicalLedger, ...u } = h.usage(); return u; }
      case 'level': return h.autonomy.of(a[0]);
      case 'setLevel': return h.autonomy.set(...a);
      case 'suspend': return h.autonomy.suspend(...a);
      case 'classes': return classes.classView(h);
      case 'assignClass': return classes.assignClass(h, a[0]);
      case 'historicalLedger': return h.usage().historicalLedger;
      case 'hire': return h.hr.hire(a[0], (p) => { if (a[1]) throw Error(a[1]); return p; });
      case 'office': return office.officeView(h);
      case 'assignOffice': return office.assignOffice(h, a[0]);
      case 'officeRecord': return office.officeBackupRecord(h.db);
      // What a restored backup does to a room's rows: 'treasury', 'restoreTreasury'.
      case 'restore': return require('../../../src/harness/' + a[0] + '.js')[a[1]](h.db) ?? null;
      case 'library.large': { h.library.add({ scope: 'colony', name: a[0], text: a[1].repeat(a[2]) }); return null; }
      // A file's bytes, in hexadecimal, as its rows.
      case 'csv': return crm.parseCsv(crm.decodeCsv(Buffer.from(a[0], 'hex')));
      case 'integrations': return register(h, { env: a[0] }).flatMap((r) => (LOOKED_UP.includes(r.id) ? [r] : r.id.startsWith('models-') ? [[r.id, r.name, r.group, r.now, r.where]] : []));
      case 'parseDay': { const d = crm.parseDay(a[0]); return Number.isNaN(d) ? null : d; }
      case 'append': { h.events.append(...a); return null; }
      default: { const [room, f] = op.split('.'); return f ? h[room][f](...a) : h[op](...a); }
    }
  }
}
export const $ = (k) => ({ $: k });
export const T = 1_767_000_000_000, DAY = 86_400_000;
export const say = (s) => ({ say: s }), use = (name, args, s = '') => ({ say: s, tool: { name, arguments: args } });
export const scripted = (...script) => ({ kind: 'scripted', script });
export const local = { kind: 'ollama', model: 'm' };
export const agent = (save, name, provider, more = {}) => ['createAgent', [{ name, provider, ...more }], save];
export const project = ['createProject', [{ name: 'Tide Tables' }], 'p'];
export const task = (save, who, more = {}) => ['createTask', [{ projectId: $('p.id'), agentId: $(who + '.id'), title: 'Tide ' + save, goal: 'Write the tide table for ' + save, ...more }], save];
export const wait = [['approvals', [], 'q']], pick = $('q.0.id'), end = [['news'], ['tables']];
export const mark = (sql) => ['@sql', ['world/harness.db', sql]];
export const suite = (cases) => ({
  open: (dir, now) => new World(dir, now),
  async call(w, op, a) { try { return await w.answer(op, a); } catch (e) { throw Error(e.message.replaceAll(w.dir, '<profile>')); } },
  // Queued replies are written one after another.
  cases: cases.map((c) => ({ ...c, steps: c.steps.map((s) => (s[0] === 'queue' ? ['queue', s.slice(1)] : s)) })),
});
