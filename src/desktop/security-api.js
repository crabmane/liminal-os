'use strict';
// The Security Center's actions. The only thing kept in the world's folder is which alerts were
// dismissed; dismissing never removes what the alert was about. One action reaches outside: asking
// OSV about the Electron version, and only when the owner presses for it.
const nodeFs = require('node:fs'), path = require('node:path');
const netLog = require('../core/net-log');
const { securityView, alerts } = require('../core/security-center');
const { scan } = require('../core/secret-scan');
const sandbox = require('../harness/sandbox');

const FILE = 'security.json', LIMIT = 64 * 1024, KEEP = 500, REPLY_MAX = 256 * 1024;
const FIRST_LOOK = 15000, LOOK_EVERY = 60000;
const OSV = 'https://api.osv.dev/v1/querybatch';

// world() is { id, root, harness }. log is a createNetLog(). confirm(question) resolves to true or
// false from a native dialog. facts() gives { services, seal } as they are now.
function securityApi({ world, log, confirm, electron, facts = () => ({}), raise = () => {}, request = fetch, platform = process.platform, now = Date.now, fs = nodeFs }) {
  netLog.to(log.record);
  const scans = new Map(), raised = new Map(); // by world id, for this run of the app
  const read = (w) => {
    try {
      const file = path.join(w.root, FILE), info = fs.lstatSync(file);
      if (!info.isFile() || info.size > LIMIT) throw Error('damaged');
      const s = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (s?.version !== 1 || !Array.isArray(s.dismissed) || s.dismissed.length > KEEP ||
          !s.dismissed.every((d) => typeof d?.id === 'string' && d.id.length <= 200 && Number.isSafeInteger(d.at))) throw Error('damaged');
      return { dismissed: s.dismissed.map(({ id, at }) => ({ id, at })), problem: null };
    } catch (e) {
      return { dismissed: [], problem: e.code === 'ENOENT' ? null : 'The file of dismissed alerts could not be read, so it is left as it is.' };
    }
  };
  const same = (w) => { if (world().id !== w.id) throw Error('The active world changed. Open the Security Center again.'); };
  // A notice for each new alert that needs attention, after the first look of this run.
  const notice = (w, list) => {
    const attention = list.filter((a) => a.level === 'attention');
    if (raised.has(w.id)) for (const a of attention) if (!raised.get(w.id).has(a.id)) raise(w, a.line);
    raised.set(w.id, new Set([...(raised.get(w.id) ?? []), ...attention.map((a) => a.id)]));
  };
  // The same alerts as the page's, looked for without it: an owner who is away has no page open.
  const watch = () => {
    const w = world();
    notice(w, alerts({ ...facts(w), harness: w.harness, netLog: log, scan: scans.get(w.id) ?? null, dismissed: read(w).dismissed, now: now() }));
  };
  // `refresh` brings facts() up to date first. The first look only notes what is there already.
  const start = (refresh = async () => {}) => {
    const look = () => void Promise.resolve().then(refresh).then(watch).catch(() => { /* looked for again in a minute */ });
    let every;
    const first = setTimeout(() => { look(); every = setInterval(look, LOOK_EVERY); every.unref?.(); }, FIRST_LOOK);
    first.unref?.();
    return () => { clearTimeout(first); clearInterval(every); };
  };
  const view = () => {
    const w = world(), saved = read(w), last = scans.get(w.id) ?? null;
    const state = securityView({ ...facts(w), harness: w.harness, netLog: log, scan: last, dismissed: saved.dismissed, now: now() });
    notice(w, state.alerts);
    const probe = sandbox.probe({ platform });
    return { ...state, problem: saved.problem, scan: last,
      projects: w.harness.projects().map((p) => ({ id: p.id, name: p.name })),
      sandbox: { on: sandbox.isOn(w.harness), available: probe.available, why: probe.why },
      electron };
  };
  const actions = {
    securityState: () => view(),
    securityDismiss: (id) => {
      const w = world(), saved = read(w);
      if (saved.problem) throw Error(saved.problem);
      if (typeof id !== 'string' || !view().alerts.some((a) => a.id === id)) throw Error('That alert is not there any more.');
      const file = path.join(w.root, FILE), tmp = `${file}.${process.pid}.tmp`;
      try { fs.writeFileSync(tmp, JSON.stringify({ version: 1, dismissed: [...saved.dismissed, { id, at: now() }].slice(-KEEP) }) + '\n', { mode: 0o600 }); fs.renameSync(tmp, file); }
      finally { fs.rmSync(tmp, { force: true }); }
      return true;
    },
    securityScan: (projectId) => {
      const w = world(), p = w.harness.project(projectId);
      const result = { ...scan(p.workspace), project: p.name, projectId: p.id, at: now() };
      scans.set(w.id, result);
      return result;
    },
    securitySandboxSet: async (on) => {
      const w = world();
      if (typeof on !== 'boolean') throw Error('Choose on or off.');
      if (on && platform !== 'linux') throw Error(sandbox.NOT_HERE);
      if (!on && sandbox.isOn(w.harness)) {
        const yes = await confirm({ title: 'Turn the sandbox for checks off?', detail: 'Checks will run as you, with your files and your network.', yes: 'Turn it off' });
        same(w);
        if (!yes) return false;
      }
      sandbox.setOn(w.harness, on);
      return true;
    },
    securityLogClear: () => { log.clear(); return true; },
    securityLogFile: (on) => { if (typeof on !== 'boolean') throw Error('Choose on or off.'); log.setFile(on); return true; },
    securityFaults: async (approved) => {
      if (approved !== true) throw Error('Say yes to what is sent first.');
      const failed = (why) => ({ status: 'not-checked', why, version: electron, at: now() });
      if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(electron || '')) return failed('The Electron version is not known.');
      const body = JSON.stringify({ queries: [{ package: { name: 'electron', ecosystem: 'npm' }, version: electron }] });
      try {
        const res = await netLog.sent({ to: OSV, why: 'update-check', by: 'security', bytesOut: body.length },
          () => request(OSV, { method: 'POST', headers: { 'content-type': 'application/json' }, body, redirect: 'manual', signal: AbortSignal.timeout(10000) }));
        if (res.status !== 200) { await res.body?.cancel(); return failed(`The service answered HTTP ${res.status}.`); }
        const chunks = [];
        let size = 0;
        for await (const chunk of res.body) {
          if ((size += chunk.byteLength) > REPLY_MAX) return failed('The reply was too large to read.');
          chunks.push(chunk);
        }
        const reply = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.results;
        if (!Array.isArray(reply) || reply.length !== 1 || (reply[0].vulns !== undefined && !Array.isArray(reply[0].vulns))) return failed('The reply was not understood.');
        const faults = (reply[0].vulns ?? []).map((v) => v?.id).filter((id) => typeof id === 'string' && /^[A-Za-z0-9-]{1,60}$/.test(id));
        return { status: 'checked', version: electron, at: now(), faults, more: !!reply[0].next_page_token };
      } catch { return failed('The service could not be reached or did not answer in time.'); }
    },
  };
  return { actions, watch, start };
}

module.exports = { securityApi, FILE };
