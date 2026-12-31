'use strict';
// Health, repairs and the diagnostic report. Readings are taken here, judged by src/core/health.js,
// and a short history is kept in the profile. No history line or report line carries a path, a key,
// a name or anything a person wrote.
const nodeFs = require('node:fs'), path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { examine } = require('../core/health');
const { leakWatch } = require('../core/leak-watch');
const { redact } = require('../harness/tools');
const { nextRun } = require('../harness/automation');
const { SAFE_WORDS } = require('./safe-start');

const HISTORY = 'health.json', KEEP = 200, LIMIT = 256 * 1024, BIG = 500 * 1024 * 1024, DAY = 86400000;
const KINDS = ['check', 'repair', 'crash', 'start'];
const REPAIRS = Object.freeze({
  'reopen-link': 'Open the saved worker link again, on the address and port you chose before.',
  'set-aside-settings': 'Rename each damaged settings file named by the check to <name>.damaged-<time>. It is kept, and the default choices then apply.',
  'rebuild-search': 'Rebuild the search index of this world’s memory from the saved memories. No memory is changed.',
  'clear-cache': 'Delete the app’s web cache and graphics shader cache. No world data is touched.',
});
// The settings files this app reads: [name, where, version it writes, may be set aside, size limit].
// The seal is not set aside here: the Station Board starts a new one and remembers the difference.
const SETTINGS = Object.freeze([
  ['display.json', 'profile'], ['cinematic.json', 'profile'], ['city-view.json', 'profile'], ['weather-location.json', 'profile', 1], ['presence.json', 'profile'],
  [HISTORY, 'profile', 1], ['backups.json', 'profile'], ['start.json', 'profile'], ['station.json', 'world', 1], ['seal.json', 'world', 1, false, 16 * 1024 * 1024],
  ['time-machine.json', 'profile', 1],
].map(([name, where, version = null, settable = true, limit = LIMIT]) => Object.freeze({ name, where, version, settable, limit })));

const why = (error) => `it could not be read (${error?.code || 'error'})`;
const stamp = (at) => new Date(at).toISOString().replace(/[:.]/g, '-');

// world() is the world on screen: { id, root, open }. open() starts its harness and gives { harness, runner };
// it throws when harness.db is damaged, so only what needs the harness calls it. Electron's parts come in as functions.
function healthApi(deps) {
  const { world, safe = () => false, stopped = () => false, worlds, programs, seal, listen, statfs = nodeFs.statfsSync,
  clearCache, setAside = () => {}, saveReport, facts = async () => ({}), now = Date.now, fs = nodeFs } = deps;
  // Results and runs are kept by world folder, so one world's findings are never shown as another's.
  const last = new Map(), running = new Map();
  const errors = [], watch = leakWatch();

  const folder = (where, root) => (where === 'profile' ? deps.profile : root);
  const settingState = (s, root) => {
    const file = path.join(folder(s.where, root), s.name);
    try {
      const info = fs.lstatSync(file);
      if (!info.isFile() || info.size > s.limit) return { ...s, state: 'damaged' };
      const value = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!value || typeof value !== 'object' || Array.isArray(value) || (s.version !== null && value.version !== s.version)) return { ...s, state: 'damaged' };
      return { ...s, state: 'ok' };
    } catch (error) { return { ...s, state: error.code === 'ENOENT' ? 'missing' : 'damaged' }; }
  };

  // The history. A damaged file is left alone: nothing is added to it until it is set aside.
  const history = () => {
    const file = path.join(deps.profile, HISTORY);
    try {
      const info = fs.lstatSync(file);
      if (!info.isFile() || info.size > LIMIT) return { entries: [], damaged: true };
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      const ok = (e) => e && Number.isFinite(e.at) && KINDS.includes(e.kind) && [e.id, e.state, e.line].every((v) => typeof v === 'string' && v.length <= 300);
      if (saved?.version !== 1 || !Array.isArray(saved.history) || !saved.history.every(ok)) return { entries: [], damaged: true };
      return { entries: saved.history.slice(-KEEP).map(({ at, kind, id, state, line }) => ({ at, kind, id, state, line })), damaged: false };
    } catch (error) { return { entries: [], damaged: error.code !== 'ENOENT' }; }
  };
  const note = (kind, id, state, line) => {
    const { entries, damaged } = history();
    if (damaged) return;
    const file = path.join(deps.profile, HISTORY), tmp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, history: [...entries, { at: now(), kind, id, state, line: line.slice(0, 300) }].slice(-KEEP) }) + '\n', { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch { /* a full disk must not stop a check or a repair */ } finally { try { fs.rmSync(tmp, { force: true }); } catch { /* same name next time */ } }
  };

  const databases = async (root, deep) => {
    const list = [];
    for (const dir of [root, path.join(root, 'harness')]) {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      for (const name of names.filter((n) => /\.(db|sqlite)$/.test(n)).sort()) {
        await new Promise((go) => setImmediate(go));
        const file = path.join(dir, name);
        let db;
        try {
          if (!deep && fs.statSync(file).size > BIG) { list.push({ name, skipped: 'over 500 MB, so it is only checked with “Check everything”' }); continue; }
          db = new DatabaseSync(file, { readOnly: true });
          list.push({ name, result: db.prepare('PRAGMA quick_check(1)').get().quick_check === 'ok' ? 'ok' : 'damaged' });
        } catch (error) {
          // Only SQLITE_CORRUPT and SQLITE_NOTADB say the file is damaged. A lock or a permission means the check never ran.
          if ([11, 26].includes(error.errcode & 0xff)) list.push({ name, result: 'damaged' });
          else list.push({ name, skipped: `could not be opened (${error.errcode ? `SQLite code ${error.errcode}` : error.code || 'error'})` });
        }
        finally { db?.close(); }
      }
    }
    return list;
  };
  const schedules = ({ harness, runner }) => {
    const at = now();
    const rows = harness.all('SELECT schedule, next_run_at FROM workflows WHERE enabled=1 AND schedule IS NOT NULL');
    const late = rows.filter((r) => {
      if (r.next_run_at == null || r.next_run_at > at) return false;
      const after = nextRun(JSON.parse(r.schedule), r.next_run_at);
      return after != null && at - r.next_run_at > after - r.next_run_at;
    }).length;
    return { enabled: rows.length, late, dispatch: !runner.paused, elsewhere: !runner.active, safe: safe(), stopped: stopped() };
  };
  const backup = () => {
    const file = path.join(deps.profile, 'backups.json');
    let info;
    try { info = fs.lstatSync(file); } catch (error) { if (error.code === 'ENOENT') return { none: true }; throw error; }
    if (!info.isFile() || info.size > LIMIT) return { failed: 'the backup record is damaged' };
    let latest;
    try { latest = JSON.parse(fs.readFileSync(file, 'utf8'))?.last; } catch { return { failed: 'the backup record is damaged' }; }
    const at = typeof latest?.at === 'string' ? Date.parse(latest.at) : latest?.at;
    return Number.isFinite(at) ? { at, verified: latest.verified === true } : { none: true };
  };

  const probes = (bound, held, deep) => ({
    databases: () => databases(bound.root, deep),
    settings: () => SETTINGS.map((s) => settingState(s, bound.root)),
    catalogue: () => ({ worlds: worlds().length }),
    runner: () => { const s = held().runner.status(); return { active: s.active, paused: s.paused, owner: s.owner, safe: safe() }; },
    'worker-link': () => { const w = held().harness.workers; return { wanted: !!w.saved(), listening: !!w.status().listening, retrying: !!w.retry, safe: safe() }; },
    schedules: () => schedules(held()),
    failures: () => ({ count: held().harness.get("SELECT COUNT(*) AS n FROM tasks WHERE status='failed' AND COALESCE(finished_at, updated_at)>?", now() - DAY).n }),
    disk: () => { const s = statfs(deps.profile); return { freeBytes: s.bavail * s.bsize }; },
    backup,
    record: async () => { const v = await seal(held()); return { damaged: v.damaged, broken: v.broken, trouble: v.trouble, checkedAt: v.checkedAt }; },
    'memory-growth': () => watch.verdict(),
    tools: () => programs(held().harness),
  });
  // One world is bound for the whole run, so a switch meanwhile does not mix two worlds.
  const run = async (bound, deep) => {
    const readings = {};
    let opened, refused;
    try { opened = { id: bound.id, root: bound.root, ...bound.open() }; } catch (error) { refused = error; }
    const held = () => { if (refused) throw refused; return opened; };
    for (const [id, probe] of Object.entries(probes(bound, held, deep))) {
      try { readings[id] = await probe(); } catch (error) { readings[id] = { failed: why(error) }; }
    }
    const result = examine(readings, now());
    last.set(bound.root, result);
    const count = (s) => result.checks.filter((c) => c.state === s).length;
    note('check', 'all', result.overall, `${result.checks.length} checks: ${count('good')} good, ${count('attention')} need attention, ${count('bad')} bad, ${count('not-checked')} not checked.`);
  };
  const view = () => { const h = history(); return { last: last.get(world().root) ?? null, history: h.entries.slice(-20).reverse(), historyDamaged: h.damaged, repairs: REPAIRS, safe: safe() }; };

  const repairs = {
    'reopen-link': async () => {
      if (safe()) throw Error('Safe mode is on. Restart the app to open the worker link.');
      const { harness, runner } = world().open();
      if (!runner.active) throw Error('This world is run by another process. Open the worker link there.');
      if (!harness.workers.saved()) throw Error('No worker link is saved.');
      const error = await listen();
      return error ? 'The worker link did not open yet. It is tried again by itself.' : 'The worker link is open.';
    },
    'set-aside-settings': () => {
      const { root } = world();
      const bad = SETTINGS.map((s) => settingState(s, root)).filter((s) => s.state === 'damaged' && s.settable);
      if (!bad.length) throw Error('No damaged settings file was found.');
      for (const s of bad) {
        const file = path.join(folder(s.where, root), s.name);
        fs.renameSync(file, `${file}.damaged-${stamp(now())}`);
        setAside(s.name);
      }
      return `Set aside: ${bad.map((s) => s.name).join(', ')}.`;
    },
    'rebuild-search': () => { world().open().harness.run("INSERT INTO memory_fts(memory_fts) VALUES('rebuild')"); return 'The memory search index was rebuilt.'; },
    'clear-cache': async () => { await clearCache(); return 'The web and shader caches were cleared.'; },
  };

  // The same sanitized bytes feed the preview and native save. The digest binds
  // them to the current world without returning its path or trusting renderer text.
  const reportSnapshot = async () => {
    const bound = world(), result = last.get(bound.root) ?? null;
    const reportFacts = await facts();
    const current = world();
    if (bound.id !== current.id || bound.root !== current.root) throw Error('The world changed. Preview the report again.');
    const text = report(reportFacts, { last: result, history: history().entries.slice(-20), errors });
    const digest = createHash('sha256').update(JSON.stringify([bound.id, bound.root, deps.profile, text])).digest('hex');
    return { text, digest };
  };

  const actions = {
    healthState: () => view(),
    // One run at a time for a world; a second request waits for the run already going.
    healthRun: async (options) => {
      const bound = world();
      if (!running.has(bound.root)) running.set(bound.root, run(bound, options?.deep === true).finally(() => running.delete(bound.root)));
      await running.get(bound.root);
      return view();
    },
    healthRepair: async (id, approved) => {
      if (approved !== true) throw Error('Approve the repair first.');
      if (!Object.hasOwn(repairs, id)) throw Error('Unknown repair.');
      let line;
      try { line = await repairs[id](); }
      catch (error) { note('repair', id, 'bad', 'The repair did not finish.'); throw error; }
      note('repair', id, 'good', line);
      return { ...view(), done: line };
    },
    healthReportPreview: reportSnapshot,
    healthReport: async (digest) => {
      if (digest !== undefined && (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest))) throw Error('Preview the report again.');
      const snapshot = await reportSnapshot();
      if (digest !== undefined && digest !== snapshot.digest) throw Error('The report changed. Preview it again before saving.');
      return saveReport(snapshot.text);
    },
  };
  return {
    actions, note,
    sample: (reading) => watch.add({ at: now(), ...reading }),
    noteError: (code) => { errors.push(typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? code : 'NO_CODE'); if (errors.length > 50) errors.shift(); },
    // The run made once after the window has loaded. In safe mode it runs too: it only reads.
    atStart: () => actions.healthRun().catch(() => {}),
  };
}

// The report as Markdown. facts is { app, electron, chrome, node, platform, arch, memoryGB, cores, gpu, settings, counts,
// hide: { home, profile, user, computer } }. Only counts and choices go in; the hidden words are replaced as a last guard.
function report(facts, { last, history, errors }) {
  // Keep the fixed count labels separate from private values. A user named
  // "agent" must not turn the "agents" field of a recovery report into "<user>s".
  const clean = (value) => {
    let text = redact(value);
    const { home, profile, user, computer } = facts.hide || {};
    for (const [secret, word] of [[profile, '<profile folder>'], [home, '<home folder>'], [computer, '<computer>'], [user, '<user>']]) {
      if (typeof secret === 'string' && secret.length > 2) text = text.replace(new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), word);
    }
    return text;
  };
  const countLabels = new Set(['agents', 'tasks by state', 'projects', 'workflows', 'plugins']);
  const counts = Object.entries(facts.counts || {}).map(([name, value]) => {
    const raw = typeof value === 'object' ? JSON.stringify(value) : String(value);
    // Keep arbitrary key/value pairs together for assignment-based secret filters.
    return countLabels.has(name) ? `- ${name}: ${clean(raw)}` : clean(`- ${name}: ${raw}`);
  });
  const list = (o) => Object.entries(o || {}).map(([k, v]) => `- ${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
  const codes = errors.reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map());
  const head = ['# LIMINAL OS diagnostic report', '',
    ...list({ App: facts.app, Electron: facts.electron, Chrome: facts.chrome, Node: facts.node, Platform: facts.platform, Architecture: facts.arch, 'Memory (GB)': facts.memoryGB, Cores: facts.cores, 'Graphics vendor IDs': (facts.gpu || []).join(', ') || 'not reported' }),
    '', '## Settings', ...list(facts.settings), '', '## Counts in this world'];
  const tail = [
    '', '## Last health result', ...(last ? [`Overall: ${last.overall}`, ...last.checks.map((c) => `- ${c.label}: ${c.state}. ${c.line}`)] : ['Not checked yet.']),
    '', '## History', ...(history.length ? history.map((e) => `- ${new Date(e.at).toISOString()} ${e.kind} ${e.id} ${e.state}: ${e.line}`) : ['Nothing recorded.']),
    '', '## Recent errors by code', ...(codes.size ? [...codes].map(([c, n]) => `- ${c}: ${n}`) : ['None since this start.']), ''];
  return [clean(head.join('\n')), ...counts, clean(tail.join('\n'))].join('\n');
}
module.exports = { healthApi, report, REPAIRS, SETTINGS, HISTORY };
