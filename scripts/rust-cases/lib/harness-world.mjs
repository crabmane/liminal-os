// One harness world with its runner, for the harness-record and harness-runner suites. A model is a
// script, or replies a case queues for one.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { StandIn } from './stand-in.mjs';
import { put } from './media-samples.mjs';
const require = createRequire(import.meta.url);
const { Harness } = require('../../../src/harness/index.js'), { Runner } = require('../../../src/harness/runner.js'), providers = require('../../../src/harness/providers.js'), classes = require('../../../src/harness/classes.js'), office = require('../../../src/harness/office.js'), crm = require('../../../src/harness/crm.js'), { register } = require('../../../src/harness/integrations.js');
const mediaFiles = require('../../../src/harness/media-files.js');
const plants = require('../../../src/harness/automation.js');
const sha = (s) => createHash('sha256').update(s).digest('hex');
// What the native edition looks up as the original does. Of Claude Code it says the same sentence, and that it cannot ask it yet.
const LOOKED_UP = ['files', 'schedules', 'watched', 'hooks', 'discord-status', 'github', 'google-drive', 'gmail', 'google-calendar', 'discord-messages', 'notion', 'databases'];

class World {
  constructor(dir, now, how) { this.dir = dir; this.h = new Harness(path.join(dir, 'world'), { now, ...how }); this.replies = []; this.asked = []; this.seen = 0; }
  close() { this.h.close(); }
  chat(config, r, h) {
    if (config.kind === 'scripted') return providers.chat(config, r);
    this.asked.push({ to: providers.label(config), tools: r.tools.map((t) => t.function.name), messages: r.messages.length });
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
      case 'integrations': return register(h, { env: a[0] }).flatMap((r) => (LOOKED_UP.includes(r.id) || (r.id.startsWith('models-') && !/Claude Code/.test(r.now)) ? [r] : r.id.startsWith('models-') ? [[r.id, r.name, r.group, r.now, r.where]] : []));
      case 'parseDay': { const d = crm.parseDay(a[0]); return Number.isNaN(d) ? null : d; }
      // The next times a schedule fires after each moment; of a cron expression, or as a workflow keeps it.
      case 'cron': { const c = plants.parseCron(a[0]); return [c.text, ...a[1].map((at) => plants.cronNext(c, at))]; }
      case 'nextRun': return a[1].map((at) => plants.nextRun(a[0], at));
      case 'fillFolder': { const d = path.join(this.dir, 'world/workspaces/tide-tables', a[0]); fs.mkdirSync(d, { recursive: true }); for (let i = 0; i < a[2]; i++) fs.writeFileSync(path.join(d, a[1] + i), 'x'); return null; }
      case 'ticks': for (let i = 0; i < a[0]; i++) h.automation.tick(); return null;
      case 'told': return h.all('SELECT input FROM workflow_runs ORDER BY rowid').map((r) => r.input.replace(/\d{1,3}$/gm, '#').split('\n').sort());
      // A watch's row without the times of files, which no two runs share.
      case 'watchRow': { const r = h.get('SELECT * FROM workflow_watch WHERE workflow_id=?', a[0]); if (!r) return null; const files = (o) => (o && !('head' in o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v[0], v[2]]]).sort((x, y) => (x[0] < y[0] ? -1 : 1))) : o), c = r.candidate && JSON.parse(r.candidate); return { ...r, state: files(r.state && JSON.parse(r.state)), candidate: c && { seen: files(c.seen), note: c.note } }; }
      // What draws a page: a stand-in that gives these bytes, or changes a file, or fails.
      case 'drawer': { const x = a[0]; h.sites.render = async () => { if (x?.fail) throw Error(x.fail); if (x?.change) fs.writeFileSync(path.join(this.dir, x.change), 'changed'); return x && { ...x, png: Buffer.from(x.png.repeat(x.times ?? 1)) }; }; return null; }
      case 'mediaPut': return put(path.join(this.dir, 'world/workspaces/tide-tables'), a[0], a[1], a[2], a[3], a[4]);
      // Which programs are here is this computer's own matter.
      case 'mediaTools': { const t = h.media.tools(); return { ...t, programs: t.programs.map((x) => x.name) }; }
      // As the window's own step does it (src/desktop/main.js). The copy gets a time of its own, so that no two runs differ.
      case 'bringIn': {
        const item = h.media.get(a[0]), root = path.join(this.dir, 'world/workspaces/tide-tables');
        if (!mediaFiles.MEDIA_KINDS[item.kind]) throw Error('This production is a text and takes no file. Write its text instead.');
        return mediaFiles.bringIn(path.join(root, a[1]), root, { kind: item.kind, known: (x) => h.media.standing(item.id, x) }).then((got) => { fs.utimesSync(path.join(root, got.rel), 1_700_000_000, 1_700_000_000); return got; });
      }
      case 'handed': { const { taskId, handed, revision } = h.media.askDraft(...a); return { taskId, handed, revision }; }
      case 'fill': fs.writeFileSync(path.join(this.dir, 'world/workspaces/tide-tables', a[0]), a[1].repeat(a[2])); return null;
      case 'pictures': { const d = path.join(this.dir, 'world/site-previews'); return fs.readdirSync(d).sort(); }
      case 'spoil': { const d = path.join(this.dir, 'world/site-previews'); for (const f of fs.readdirSync(d)) fs.writeFileSync(path.join(d, f), 'other'); return null; }
      case 'exportSite': return h.sites.exportTo(a[0], typeof a[1] === 'string' ? a[1].replace(/^~/, this.dir) : a[1], a[2]);
      case 'digest': return sha(JSON.stringify(this.answer(a[0], a.slice(1))));
      case 'quiet': { this.answer(a[0], a.slice(1)); return null; }
      case 'append': { h.events.append(...a); return null; }
      default: { const [room, f] = op.split('.'); return f ? h[room][f](...a) : h[op](...a); }
    }
  }
}
// A world whose answers name commits, dates and this computer's folders by stand-ins.
class Lab extends World {
  constructor(...a) { super(...a); this.commits = []; }
  git(dir, ...a) { return execFileSync('git', ['-C', dir, '-c', 'user.name=Mo', '-c', 'user.email=mo@example.invalid', '-c', 'commit.gpgsign=false', ...a], { env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }, encoding: 'utf8' }); }
  mask(text) {
    const spaces = path.join(this.dir, 'world/workspaces');
    for (const p of [path.join(this.dir, 'src'), ...(fs.existsSync(spaces) ? fs.readdirSync(spaces).sort().map((n) => path.join(spaces, n)) : [])]) {
      if (fs.existsSync(path.join(p, '.git/HEAD'))) for (const c of this.git(p, 'rev-list', '--all', '--reflog', '--reverse', '--topo-order').split('\n')) if (c && !this.commits.includes(c)) this.commits.push(c);
    }
    this.commits.forEach((c, i) => { text = text.replaceAll(c, `<c${i}>`).replaceAll(c.slice(0, 12), `<c${i}:12>`).replaceAll(c.slice(0, 7), `<c${i}:7>`); });
    return text.replace(/Date: [^\\\n]*/g, 'Date: then').replace(/\d{4}-\d\d-\d\d (?=[^ ]+ ?[^:]*: )/g, 'day ').replace(/"at":\d{13}(?=,"subject")/g, '"at":0').replace(/"resolved":"[^"]*"/g, '"resolved":"found"');
  }
  answer(op, a) {
    const d = this.h.dev;
    switch (op) {
      case 'git': this.git(path.join(this.dir, 'world/workspaces/tide-tables'), ...a); return null;
      case 'gitIn': return this.git(path.join(this.dir, a[0]), ...a.slice(1));
      case 'source': { const s = path.join(this.dir, 'src'); this.git(s, 'init', '-q', '-b', 'trunk'); this.git(s, 'add', '-A'); this.git(s, 'commit', '-q', '-m', 'first'); this.git(s, 'remote', 'add', 'origin', 'https://example.invalid/x.git'); return null; }
      case 'importFrom': return d.importRepo(a[0], path.join(this.dir, a[1]));
      case 'importOwn': return d.importRepo(a[0], path.join(this.dir, 'world'));
      // The arguments of the sandbox program, on a system where only these folders and links are there.
      case 'boxArgs': { const [program, args, { there = [], links = {}, ...more }] = a; return require('../../../src/harness/sandbox.js').args(program, args, { env: {}, home: '/home/me', exists: (f) => there.includes(f), link: (f) => links[f] ?? null, ...more }); }
      case 'runCheck': { const { id, done } = d.startCheck(a[0]); return done.then(() => d.checkRun(id)); }
      case 'cancelled': { const { id, done } = d.startCheck(a[0]); return new Promise((r) => { setTimeout(r, 300); }).then(() => { d.cancelCheckRun(id); return done; }).then(() => d.checkRun(id)); }
      case 'many': return (async () => { for (let i = 0; i < a[1]; i++) await d.startCheck(a[0]).done; return null; })();
      default: return super.answer(op, a);
    }
  }
}
// A world whose models are asked over HTTP, at a stand-in on this computer, two tasks at once.
class Wired extends World {
  close() { this.at?.close(); this.runner?.close(); super.close(); }
  runner2(chat) { const r = this.runner = new Runner(this.h, { env: { MADE_UP_KEY: 'made-up-key' }, ...(chat ? { concurrency: 1, chat } : {}) }); r.start(); return r; }
  until(ok) { return new Promise((go) => { const t = setInterval(() => { if (ok()) { clearInterval(t); go(); } }, 5); }); }
  states() { return this.h.all('SELECT title, status, result, error, usage FROM tasks ORDER BY rowid').map((t) => Object.values(t)); }
  async answer(op, a) {
    const h = this.h;
    switch (op) {
      case 'queueAll': this.replies.push(...a); return null;
      case 'serve': this.at.answers.push(...a); return null;
      // Two tasks ask at once, so what was asked is listed in an order of its own.
      case 'asked': return this.at.asked.splice(0).map((x) => [x[0], x[2], x[3]]).sort((x, y) => (x.join() < y.join() ? -1 : 1));
      case 'run': { const r = this.runner2(); await r.idle(); r.close(); return this.states(); }
      // Stopped by the owner while a model is asked, and taken up again.
      case 'stopDuring': { const r = this.runner2(); await this.until(() => this.at.asked.length >= a[0]); r.stopAll(); await r.idle(); const was = this.states(); r.resume(); await r.idle(); r.close(); return [was, this.states()]; }
      // Cancelled through another connection to the same world.
      case 'cancelDuring': { const r = this.runner2(); await this.until(() => this.at.asked.length); const other = new Harness(path.join(this.dir, 'world'), { now: h.now, attach: true }); other.cancelTask(a[0]); other.close(); await r.idle(); r.close(); return this.states(); }
      // The database refuses writes from the moment a queued reply says so, until this lets go of it.
      case 'held': {
        const r = this.runner2((c, q) => { const next = this.replies[0]; if (next?.refuse) h.db.exec('PRAGMA query_only=1'); if (next?.fill) h.db.exec('PRAGMA max_page_count=1'); return this.chat(c, q, h); });
        for (const x of h.approvals()) h.decide(x.id, 'approved');
        await this.until(() => r.status().problem);
        const was = [r.status().problem, this.states(), h.events.list({ limit: 1000 }).length];
        if (a[0]) { r.stopAll(); await this.until(() => r.status().running.length || r.unsaved.length); }
        h.db.exec('PRAGMA query_only=0; PRAGMA max_page_count=4294967294');
        await r.idle(); r.close();
        return [...was, this.asked.splice(0).length, this.states()];
      }
      case 'dev.saveCheck': return { ...super.answer(op, a), resolved: 'found' };
      default: return super.answer(op, a);
    }
  }
}
export const wired = (cases) => ({
  async open(dir, now) { const w = new Wired(dir, now); w.at = await new StandIn().listen(); return w; },
  async call(w, op, a) { try { return w.at.take((await w.answer(op, w.at.put(a))) ?? null); } catch (e) { throw Error(w.at.words(e.message)); } },
  // The answers of the stand-in are written one after another.
  cases: cases.map((c) => ({ ...c, steps: c.steps.map((s) => (s[0] === 'serve' ? ['serve', s.slice(1)] : s)) })),
});
export const lab = (cases) => ({
  open: (dir, now) => new Lab(dir, now),
  async call(w, op, a) {
    try { return JSON.parse(w.mask(JSON.stringify((await w.answer(op, a)) ?? null))); } catch (e) { throw Error(w.mask(e.message.replaceAll(w.dir, '<profile>'))); }
  },
  cases,
});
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
