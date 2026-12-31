'use strict';
// Every outside connection this app makes passes here once: the host and port, why, which part of
// the app, and how it ended. Never a path, a query, a header or a body, so there is no key or prompt
// to leak. Claude Code makes its own connections from its own process: one line "claude-code" stands
// for each call to it. With no log set (the CLI, a worker machine, a test) recording does nothing.
const nodeFs = require('node:fs'), path = require('node:path');

const FILE = 'network-log.jsonl', OLDER = 'network-log.1.jsonl', OFF = 'network-log.off';
const MAX_FILE = 1024 * 1024, KEEP = 500, DAY = 86400000;
const WHY = Object.freeze(['model', 'embeddings', 'weather', 'discord', 'worker-link', 'update-check', 'home-lab', 'reader', 'other']);
const BY = Object.freeze(['crew', 'health', 'local-models', 'weather', 'presence', 'relay', 'private-check', 'security', 'update-center', 'other']);
const RESULT = Object.freeze(['ok', 'failed', 'refused', 'blocked']);
const CODE = /^[A-Z0-9_]{1,40}$/;
const HOST = /^[A-Za-z0-9._:\[\]%-]{1,260}$/;
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[?::1\]?|::ffff:127(\.\d{1,3}){3}|discord-ipc)(:\d+)?$/i;

// Only the host and port ever leave this function, whatever it is handed.
function target(to) {
  if (to && typeof to === 'object' && !(to instanceof URL)) {
    const host = String(to.host || 'unknown');
    return (host.includes(':') ? `[${host}]` : host) + (to.port ? ':' + Number(to.port) : '');
  }
  if (to === 'discord-ipc' || to === 'claude-code') return to;
  try {
    const u = new URL(String(to));
    if (u.hostname) return u.hostname + ':' + (u.port || (u.protocol === 'https:' ? 443 : 80));
  } catch { /* not an address */ }
  return 'unknown';
}
const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null);
function clean(e, at) {
  const to = target(e.to);
  return { at, to, why: WHY.includes(e.why) ? e.why : 'other', by: BY.includes(e.by) ? e.by : 'other',
    result: RESULT.includes(e.result) ? e.result : 'failed', code: CODE.test(e.code || '') ? e.code : null,
    ms: count(e.ms), bytesIn: count(e.bytesIn), bytesOut: count(e.bytesOut), local: LOOPBACK.test(to) };
}
function parse(line) {
  try {
    const e = JSON.parse(line);
    if (!e || !Number.isSafeInteger(e.at) || typeof e.to !== 'string' || !HOST.test(e.to) || !WHY.includes(e.why) || !BY.includes(e.by) || !RESULT.includes(e.result)) return null;
    return { at: e.at, to: e.to, why: e.why, by: e.by, result: e.result, code: CODE.test(e.code || '') ? e.code : null,
      ms: count(e.ms), bytesIn: count(e.bytesIn), bytesOut: count(e.bytesOut), local: LOOPBACK.test(e.to) };
  } catch { return null; }
}

function createNetLog({ dir, now = Date.now, fs = nodeFs }) {
  const file = path.join(dir, FILE), older = path.join(dir, OLDER), off = path.join(dir, OFF);
  const entries = [], problems = { refused: [], blocked: [] };
  const hold = (e) => { const list = problems[e.result]; if (list && list.push(e) > KEEP) list.shift(); };
  let toFile = !fs.existsSync(off), problem = null;
  const regular = (f) => { try { const s = fs.lstatSync(f); return s.isFile() ? s : false; } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  for (const f of [older, file]) {
    try {
      const info = regular(f);
      if (info === null) continue;
      if (!info || info.size > MAX_FILE * 2) { problem = 'A saved connection log could not be read and was left alone.'; continue; }
      for (const line of fs.readFileSync(f, 'utf8').split('\n')) { const e = line && parse(line); if (e) entries.push(e); }
    } catch { problem = 'A saved connection log could not be read and was left alone.'; }
  }
  entries.forEach(hold);
  entries.splice(0, entries.length - KEEP);
  function record(event) {
    const e = clean(event, now());
    entries.push(e);
    hold(e);
    if (entries.length > KEEP) entries.shift();
    if (!toFile) return e;
    try {
      const line = JSON.stringify(e) + '\n', info = regular(file);
      if (info === false) throw Error('not a file');
      fs.mkdirSync(dir, { recursive: true });
      if (info && info.size + line.length > MAX_FILE) fs.renameSync(file, older);
      fs.appendFileSync(file, line, { mode: 0o600 });
    } catch { problem = 'The connection log could not be written, so it is kept in memory only.'; }
    return e;
  }
  return {
    record,
    recent: (n = 50) => entries.slice(-n).reverse(),
    all: () => entries.slice(),
    // Refused and blocked ones have their own bounded lists, which other traffic does not fill.
    problems: () => [...problems.refused, ...problems.blocked].sort((a, b) => a.at - b.at),
    // Totals by host for the last 24 hours, from what is kept (at most the last 500 connections).
    totals(span = DAY) {
      const hosts = new Map(), from = now() - span;
      for (const e of entries) {
        if (e.at < from) continue;
        const h = hosts.get(e.to) || { to: e.to, local: e.local, count: 0, problems: 0 };
        h.count++; if (e.result !== 'ok') h.problems++;
        hosts.set(e.to, h);
      }
      return [...hosts.values()].sort((a, b) => b.count - a.count);
    },
    clear() { entries.length = 0; problems.refused.length = 0; problems.blocked.length = 0; fs.rmSync(file, { force: true }); fs.rmSync(older, { force: true }); problem = null; },
    setFile(on) {
      if (on) fs.rmSync(off, { force: true });
      else { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(off, '', { mode: 0o600 }); }
      toFile = !!on;
    },
    status: () => ({ file: toFile, problem, kept: entries.length }),
  };
}

// The sink the desktop sets once. The senders below never fail because of the log.
let sink = null;
const to = (fn) => { sink = typeof fn === 'function' ? fn : null; };
function record(entry) { try { sink?.(entry); } catch { /* a log never stops the connection it is about */ } }

const reason = (e) => {
  const code = e?.cause?.code || e?.code || (e?.name === 'TimeoutError' ? 'TIMEOUT' : e?.name === 'AbortError' ? 'ABORTED' : null);
  return typeof code === 'string' && CODE.test(code) ? code : 'ERROR';
};
// Wraps one send and leaves one line: when the answer arrives, or when the send fails.
async function sent(meta, send) {
  const started = Date.now();
  let res;
  try { res = await send(); } catch (e) { record({ ...meta, result: 'failed', code: reason(e), ms: Date.now() - started }); throw e; }
  const status = Number.isInteger(res?.status) ? res.status : null;
  const result = status === null || (status >= 200 && status < 300) ? 'ok' : status >= 300 && status < 400 ? 'blocked' : status === 401 || status === 403 ? 'refused' : 'failed';
  const length = res?.headers?.get?.('content-length');
  record({ ...meta, result, code: result === 'ok' ? null : 'HTTP_' + status, ms: Date.now() - started, bytesIn: length ? Number(length) : null });
  return res;
}

module.exports = { createNetLog, to, record, sent, target, WHY, BY, FILE, OLDER, MAX_FILE };
