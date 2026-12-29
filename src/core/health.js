'use strict';
// Health findings. Pure: what the probes read goes in, findings in plain words come out. A probe
// that threw or was not run is "not checked", never healthy. No line may name a path, a world or a task.
const { holdOf } = require('./hold.mjs');
const STATES = Object.freeze(['good', 'attention', 'bad', 'not-checked']);
const LABELS = Object.freeze({
  databases: 'Databases', settings: 'Settings files', catalogue: 'World list', runner: 'Agent runner', 'worker-link': 'Worker link',
  schedules: 'Schedules', failures: 'Failed tasks', disk: 'Free disk space', backup: 'Backup', record: 'Activity record',
  'memory-growth': 'Memory growth', tools: 'Programs',
});
const GB = 1024 ** 3, MB = 1024 ** 2, DAY = 86400000;
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const out = (state, line, more = {}) => ({ state, line, ...more });

const RULES = {
  databases(list) {
    const bad = list.filter((d) => d.result && d.result !== 'ok'), skipped = list.filter((d) => d.skipped);
    const detail = list.map((d) => `${d.name}: ${d.skipped || d.result}`).join('; ');
    const more = { detail, repair: 'rebuild-search' };
    if (bad.length) return out('bad', `${many(bad.length, 'database')} did not pass SQLite’s quick check.`, more);
    if (!list.length) return out('not-checked', 'No database was found to check.');
    if (skipped.length) return out('not-checked', `${many(skipped.length, 'database')} not checked: ${skipped[0].skipped}.`, more);
    return out('good', `${many(list.length, 'database')} passed SQLite’s quick check.`, more);
  },
  settings(files) {
    const bad = files.filter((f) => f.state === 'damaged');
    if (!bad.length) return out('good', `${many(files.filter((f) => f.state === 'ok').length, 'settings file')} read correctly. A file not yet written uses its defaults.`);
    return out('attention', `Damaged: ${bad.map((f) => f.name).join(', ')}.`, bad.some((f) => f.settable) ? { repair: 'set-aside-settings' } : {});
  },
  catalogue: (c) => out('good', `${many(c.worlds, 'world')} listed.`),
  runner(r) {
    if (r.safe) return out('attention', 'Held by safe mode until the app is restarted.');
    if (!r.active) return out('attention', r.owner ? `This world is run by another process (pid ${r.owner}).` : 'This process does not run this world.');
    return out('good', r.paused ? 'This process runs this world. Dispatch is stopped by the owner.' : 'This process runs this world.');
  },
  'worker-link'(l) {
    if (l.safe) return out('good', 'Off while safe mode is on.');
    if (l.listening) return out('good', 'Wanted, and open.');
    if (!l.wanted) return out('good', 'Off by choice.');
    return out('attention', l.retrying ? 'Wanted, not open yet. It is being tried again.' : 'Wanted, and not open.', { repair: 'reopen-link' });
  },
  schedules(s) {
    if (!s.enabled) return out('good', 'No scheduled workflow is switched on.');
    if (s.elsewhere) return out('not-checked', `${many(s.enabled, 'scheduled workflow')} switched on. This process does not run this world, so whether they fire is not checked.`);
    const hold = holdOf({ safe: s.safe, stopped: s.stopped ?? (!s.safe && !s.dispatch) });
    if (hold.kind) return out('good', `${many(s.enabled, 'scheduled workflow')} switched on, waiting. ${hold.words}`);
    if (s.late) return out('attention', `${many(s.late, 'scheduled workflow')} more than one interval late.`);
    return out('good', `${many(s.enabled, 'scheduled workflow')} on time.`);
  },
  failures: (f) => (f.count ? out('attention', `${many(f.count, 'task')} failed in the last 24 hours.`) : out('good', 'No task failed in the last 24 hours.')),
  disk(d) {
    const line = `${(d.freeBytes / GB).toFixed(1)} GB free on the disk that holds your worlds.`, more = { repair: 'clear-cache' };
    return out(d.freeBytes < 500 * MB ? 'bad' : d.freeBytes < 5 * GB ? 'attention' : 'good', line, more);
  },
  backup(b, now) {
    if (b.none) return out('attention', 'This app has no record of a backup.');
    const days = Math.max(0, Math.floor((now - b.at) / DAY));
    if (!b.verified) return out('attention', 'The newest recorded backup was not verified.');
    return out('good', `The newest verified backup is ${days ? many(days, 'day') + ' old' : 'less than a day old'}.`);
  },
  record(r) {
    if (r.damaged) return out('bad', 'The seal file is damaged. The Station Board can start a new seal.');
    if (r.broken) return out('bad', 'The activity record does not match its seal. See the Station Board.');
    if (r.trouble) return out('attention', 'The seal of the activity record has trouble. See the Station Board.');
    if (r.checkedAt == null) return out('not-checked', 'The activity record has not been compared with its seal yet.');
    return out('good', 'The activity record matches its seal.');
  },
  'memory-growth': (v) => out(v.state === 'rising' ? 'attention' : v.state === 'collecting' ? 'not-checked' : 'good', v.line),
  tools(list) {
    const missing = list.filter((p) => !p.found), needed = missing.filter((p) => p.needed);
    const detail = list.map((p) => `${p.name}: ${p.found ? 'found' : p.needed ? 'missing, and this world needs it' : 'not found, nothing here needs it'}`).join('; ');
    if (needed.length) return out('attention', `Missing and needed: ${needed.map((p) => p.name).join(', ')}.`, { detail });
    return out('good', missing.length ? `Not found, and not needed here: ${missing.map((p) => p.name).join(', ')}.` : 'Every program looked for was found.', { detail });
  },
};

// probes[id] is what that probe read, or { failed: 'reason in plain words' } when it could not.
function examine(probes = {}, now = Date.now()) {
  const checks = Object.entries(LABELS).map(([id, label]) => {
    const read = probes[id];
    let found;
    if (read === undefined) found = out('not-checked', 'This check was not run.');
    else if (read && read.failed) found = out('not-checked', `Not checked: ${read.failed}.`);
    else try { found = RULES[id](read, now); } catch { found = out('not-checked', 'Not checked: the reading could not be understood.'); }
    return { id, label, ...found };
  });
  const has = (s) => checks.some((c) => c.state === s);
  const overall = has('bad') ? 'bad' : has('attention') ? 'attention' : has('not-checked') ? 'not-checked' : 'good';
  return { at: now, overall, checks };
}
module.exports = { STATES, LABELS, examine };
