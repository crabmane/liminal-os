'use strict';
// The worker side of a distributed colony (M10): a machine that connects to a colony and runs
// model calls for it. It runs only models on this machine (Ollama at 127.0.0.1:11434, the
// Claude Code CLI with its own sign-in, or the labelled scripted demo). It never runs a shell,
// reads or writes files for the colony, or fetches a URL the colony chose.
//
// Its key lives in one file only its user can read (worker.json). It connects out to the colony,
// so nothing on this machine listens. When the link drops it tries again, waiting longer each
// time (1 s up to 30 s); a job that was running is given up, and the colony gives it to another
// worker.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tls = require('node:tls');
const providers = require('./providers');
const { Ollama } = require('../core/ollama');
const { findExecutable } = require('../core/staff');
const { PROTOCOL, TLS_OPTIONS, BEAT_MS, MAX_CONCURRENCY, frames, send, parseJoin, cleanName } = require('./workers');

const STATE_FILE = 'worker.json';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SILENT_MS = 20000; // no word from the colony for this long: the link is dead
const MAX_LINK_LEASES = 4096; // bound replay evidence for one authenticated link; rotate on exhaustion
const ROLES = ['system', 'user', 'assistant', 'tool'];

const defaultDir = () => path.join(os.homedir(), '.liminal-worker');

function platform() {
  return { os: process.platform, arch: process.arch, release: os.release().slice(0, 60), cpus: os.cpus().length,
    memMB: Math.round(os.totalmem() / 1048576), node: process.version };
}

// What this machine can run, looked up fresh at every connect.
async function discover({ ollama = new Ollama(), claude = () => findExecutable('claude', true) } = {}) {
  const needs = ['model:scripted'];
  let models = [];
  try { models = (await ollama.models(AbortSignal.timeout(3000))).map(m => m.name).slice(0, 64); } catch {}
  if (models.length) needs.push('model:ollama');
  try { if (claude()) needs.push('model:claude-code'); } catch {}
  return { needs, models };
}

function readState(file) {
  let info;
  try { info = fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (!info.isFile()) throw Error(`${file} is not a regular file.`);
  if (process.platform !== 'win32' && (info.mode & 0o077)) throw Error(`${file} can be read by other users. Run: chmod 600 "${file}"`);
  let s;
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw Error(`${file} is not valid. Run "forget", then join again.`); }
  if (!s || s.v !== 1 || typeof s.host !== 'string' || !Number.isInteger(s.port) || !UUID.test(s.workerId || '') ||
      !/^[0-9a-f]{64}$/.test(s.key || '') || typeof s.name !== 'string') throw Error(`${file} is not valid. Run "forget", then join again.`);
  return s;
}

// The colony's request is checked again here: only a model this worker offers, with a plain
// message list and tool list.
async function runModelJob(payload, { signal, timeoutMs, caps, claudeExecutable = () => findExecutable('claude', true), chat = providers.chat }) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw Error('The job had no request.');
  const raw = payload.provider;
  // Ollama runs at this machine's own address, whatever endpoint the job names.
  const config = providers.validate(raw && raw.kind === 'ollama' ? { kind: 'ollama', model: raw.model } : raw);
  if (!providers.ON_WORKER.includes(config.kind)) throw Error(`A worker does not run ${config.kind}.`);
  if (!caps.needs.includes('model:' + config.kind) || (config.kind === 'ollama' && !caps.models.includes(config.model))) {
    throw Object.assign(Error(`This worker does not offer ${config.kind}${config.model ? ' ' + config.model : ''}.`), { retry: true });
  }
  const { messages, tools } = payload;
  if (!Array.isArray(messages) || !messages.length || messages.length > 1000 ||
      messages.some(m => !m || typeof m !== 'object' || !ROLES.includes(m.role) || typeof (m.content ?? '') !== 'string')) throw Error('The job\'s messages were not valid.');
  if (!Array.isArray(tools) || tools.length > 64 || tools.some(t => !t || typeof t !== 'object' || Array.isArray(t))) throw Error('The job\'s tool list was not valid.');
  const ms = Number.isInteger(timeoutMs) ? Math.min(900000, Math.max(5000, timeoutMs)) : 180000;
  const cap = payload.maxOutputTokens;
  const maxOutputTokens = Number.isSafeInteger(cap) && cap > 0 ? Math.min(cap, 2000000) : undefined;
  const r = await chat(config, { messages, tools, signal, timeoutMs: ms, maxOutputTokens, claudeExecutable, env: process.env });
  return { text: r.text, toolCalls: r.toolCalls, model: r.model, usage: r.usage, ...(r.truncated ? { truncated: true } : {}), ...(r.protocolError ? { protocolError: r.protocolError } : {}) };
}

function connectError(e, where) {
  if (e.code === 'ECONNREFUSED') return `Nothing answered at ${where}. Is the colony running with its worker link on?`;
  if (e.code === 'ETIMEDOUT' || e.code === 'EHOSTUNREACH' || e.code === 'ENETUNREACH') return `Could not reach ${where} on the network.`;
  if (/^ERR_SSL|^ECONNRESET$/.test(e.code || '')) return `${where} refused the key.`;
  return String(e.message || e);
}

// Enrolls this machine with a colony and saves its key. The join code works once.
function join(code, { dir = defaultDir(), name = os.hostname(), connect = tls.connect, timeoutMs = 15000 } = {}) {
  const j = parseJoin(code);
  const clean = cleanName(String(name).replace(/[^A-Za-z0-9 ._-]/g, '-').slice(0, 40));
  const file = path.join(dir, STATE_FILE);
  if (readState(file)) return Promise.reject(Error(`This machine is already a worker (${file}). Run "forget" first to join another colony.`));
  const where = `${j.host.includes(':') ? `[${j.host}]` : j.host}:${j.port}`;
  return new Promise((resolve, reject) => {
    let done = false;
    const end = (err, value) => { if (done) return; done = true; clearTimeout(timer); socket.destroy(); err ? reject(err) : resolve(value); };
    const socket = connect({ host: j.host, port: j.port, ...TLS_OPTIONS, checkServerIdentity: () => undefined,
      pskCallback: () => ({ identity: 'e:' + j.id, psk: Buffer.from(j.key, 'hex') }) });
    const timer = setTimeout(() => end(Error(`${where} did not answer within ${timeoutMs / 1000} s.`)), timeoutMs);
    socket.on('secureConnect', () => send(socket, { t: 'enroll', v: PROTOCOL, name: clean, platform: platform() }));
    socket.on('error', (e) => end(Error(/refused the key/.test(connectError(e, where)) ? 'The colony did not accept this join code. It may have expired or been used already; make a new one in the Relay Tower.' : connectError(e, where))));
    socket.on('close', () => end(Error('The colony closed the link before enrolling this worker. Make a new join code and try again.')));
    frames(socket, (f) => {
      if (f.t === 'refused') return end(Error('The colony refused: ' + String(f.reason || '').slice(0, 300)));
      if (f.t !== 'enrolled' || f.v !== PROTOCOL || !UUID.test(f.workerId || '') || !/^[0-9a-f]{64}$/.test(f.key || '')) return end(Error('The colony answered something unexpected.'));
      const state = { v: 1, host: j.host, port: j.port, workerId: f.workerId, key: f.key, name: String(f.name || clean) };
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.writeFileSync(file, JSON.stringify(state, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
      } catch (e) { return end(e); }
      end(null, { file, workerId: state.workerId, name: state.name, host: j.host, port: j.port });
    }, (why) => end(Error(why)));
  });
}

class WorkerNode {
  constructor({ dir = defaultDir(), concurrency = 1, log = () => {}, discover: find = discover, execute = runModelJob, connect = tls.connect, backoffMs = 1000 } = {}) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_CONCURRENCY) throw Error(`Run 1 to ${MAX_CONCURRENCY} jobs at a time.`);
    this.file = path.join(dir, STATE_FILE);
    this.state = readState(this.file);
    if (!this.state) throw Error(`This machine is not a worker yet. Run "join" with a code from the colony's Relay Tower.`);
    this.concurrency = concurrency;
    this.log = log;
    this.find = find;
    this.execute = execute;
    this.connect = connect;
    this.base = backoffMs;
    this.running = new Map(); // job id -> { lease, ctl, link }; release only after execute settles
    this.generation = 0;
    this.opening = null;
    this.link = null;
    this.socket = null;
    this.retry = null;
    this.caps = { needs: [], models: [] };
    this.stopped = true;
    this.backoff = 0;
    this.refusals = 0;
    this.online = false;
    this.done = 0;
    this.onFatal = () => {};
  }
  get where() { const { host, port } = this.state; return `${host.includes(':') ? `[${host}]` : host}:${port}`; }

  current(link) { return !this.stopped && this.generation === link.generation && this.link === link; }

  start() {
    if (!this.stopped) return this;
    this.stopped = false;
    this.open(++this.generation);
    return this;
  }
  stop() {
    this.stopped = true;
    ++this.generation;
    clearTimeout(this.retry);
    this.retry = null;
    const link = this.link;
    this.link = null;
    this.socket = null;
    this.online = false;
    if (link) clearInterval(link.beat);
    // Abort is a request, not proof of settlement. Keep every slot occupied
    // until the particular execute promise settles, even across stop/start.
    for (const r of this.running.values()) r.ctl.abort();
    if (link) link.socket.destroy();
  }

  async open(generation = this.generation) {
    if (this.stopped || generation !== this.generation || this.link || this.opening === generation) return;
    this.opening = generation;
    let caps;
    try { caps = await this.find(); } catch { caps = { needs: ['model:scripted'], models: [] }; }
    if (this.opening === generation) this.opening = null;
    if (this.stopped || generation !== this.generation || this.link) return;
    this.caps = caps;
    const { host, port, workerId, key } = this.state;
    const socket = this.socket = this.connect({ host, port, ...TLS_OPTIONS, checkServerIdentity: () => undefined,
      pskCallback: () => ({ identity: 'w:' + workerId, psk: Buffer.from(key, 'hex') }) });
    const link = this.link = { socket, generation, secured: false, online: false, heard: 0, beat: null, seen: new Set(), caps };
    socket.setTimeout?.(SILENT_MS * 2);
    socket.on('secureConnect', () => {
      if (!this.current(link)) { socket.destroy(); return; }
      if (link.secured) return;
      link.secured = true; this.refusals = 0; link.heard = Date.now();
      socket.setNoDelay(true);
      try { send(socket, { t: 'hello', v: PROTOCOL, caps: link.caps, platform: platform(), concurrency: this.concurrency }); } catch {}
      if (!this.current(link) || socket.destroyed) return;
      link.beat = setInterval(() => {
        if (!this.current(link)) return;
        if (Date.now() - link.heard > SILENT_MS) { this.log(`No word from the colony for ${SILENT_MS / 1000} s; reconnecting.`); socket.destroy(); return; }
        // Other (aborted, not yet settled) link executions still occupy a
        // local slot, but do not belong in this link's job-ID heartbeat.
        const running = [...this.running].filter(([,r]) => r.link === link).map(([id]) => id);
        try { send(socket, { t: 'beat', running, load: os.loadavg()[0], freeMB: Math.floor(os.freemem() / 1048576) }); } catch {}
      }, BEAT_MS);
    });
    socket.on('timeout', () => socket.destroy());
    socket.on('error', (e) => {
      if (!this.current(link)) return;
      const why = connectError(e, this.where);
      if (!link.secured && /refused the key/.test(why)) this.refusals++;
      this.log(why);
    });
    socket.on('close', () => {
      clearInterval(link.beat);
      const current = this.current(link);
      if (current) {
        this.link = null;
        this.socket = null;
        if (this.online) this.log('Link to the colony closed.');
        this.online = false;
      }
      // A late close from an old link cannot abort work on a newer link.
      for (const r of this.running.values()) if (r.link === link) r.ctl.abort();
      if (!current || this.stopped || generation !== this.generation) return;
      if (this.refusals >= 3) {
        this.stopped = true;
        this.log('The colony refused this worker\'s key three times. It may have been revoked: run "forget", then join again with a new code.');
        this.onFatal();
        return;
      }
      this.backoff = link.secured ? this.base : Math.min(30 * this.base, Math.max(this.base, this.backoff * 2));
      const wait = Math.round(this.backoff * (0.8 + Math.random() * 0.4));
      const retry = setTimeout(() => {
        if (this.retry !== retry || this.stopped || generation !== this.generation) return;
        this.retry = null;
        this.open(generation);
      }, wait);
      this.retry = retry;
    });
    frames(socket, (f) => this.frame(socket, f), (why) => {
      if (!this.current(link)) return;
      this.log('The colony sent something unexpected: ' + why); socket.destroy();
    });
  }

  frame(socket, f) {
    const link = this.link;
    if (!link || socket !== link.socket || !this.current(link) || !link.secured || socket.destroyed) return;
    link.heard = Date.now();
    if (f.t === 'welcome') {
      if (link.online || f.v !== PROTOCOL || f.workerId !== this.state.workerId) throw Error('The colony welcome was not valid.');
      link.online = true; this.online = true; this.backoff = 0;
      this.log(`Connected to the colony at ${this.where} as ${f.name}. Offering: ${link.caps.needs.map(n => n.slice(6)).join(', ')}${link.caps.models.length ? ` (Ollama models: ${link.caps.models.join(', ')})` : ''}.`);
    } else if (f.t === 'refused') {
      this.log('The colony refused: ' + String(f.reason || '').slice(0, 300));
    } else if (!link.online) {
      throw Error('Expected the colony welcome first.');
    } else if (f.t === 'beat-ok') {
      // the colony is alive
    } else if (f.t === 'cancel') {
      const r = this.running.get(f.id);
      if (r && r.link === link && r.lease === f.lease) r.ctl.abort();
    } else if (f.t === 'job') {
      if (typeof f.id !== 'string' || typeof f.lease !== 'string' || !UUID.test(f.id) || !UUID.test(f.lease) || f.kind !== 'model') throw Error('A job was not valid.');
      // Never execute the same lease twice on this authenticated connection.
      // No terminal result is resent: the colony owns result/retry policy.
      if (link.seen.has(f.lease)) return;
      if (link.seen.size >= MAX_LINK_LEASES) { this.log('Lease evidence limit reached; reconnecting.'); socket.destroy(); return; }
      link.seen.add(f.lease);
      // Lease identity, not only the job ID, remains reserved across links
      // while an earlier invocation is actually unsettled (at most 4 slots).
      if ([...this.running.values()].some(r => r.lease === f.lease)) return;
      const existing = this.running.get(f.id);
      if (existing || this.running.size >= this.concurrency) {
        send(socket, { t: 'result', id: f.id, lease: f.lease, ok: false, retry: true, error: 'This worker is busy.' }); return;
      }
      this.run(link, f);
    } else throw Error('Unknown message ' + String(f.t).slice(0, 20));
  }

  async run(link, f) {
    const ctl = new AbortController();
    const entry = { lease: f.lease, ctl, link };
    this.running.set(f.id, entry);
    const started = Date.now();
    const mayReply = () => !ctl.signal.aborted && this.current(link) && link.online && this.running.get(f.id) === entry && !link.socket.destroyed;
    try {
      const reply = await this.execute(f.payload, { signal: ctl.signal, timeoutMs: f.timeoutMs, caps: link.caps });
      if (!mayReply()) return;
      send(link.socket, { t: 'result', id: f.id, lease: f.lease, ok: true, reply });
      this.done++;
      this.log(`Ran a ${f.payload?.provider?.kind || 'model'} job in ${Date.now() - started} ms.`);
    } catch (e) {
      if (!mayReply()) return; // cancelled, or the link dropped: nobody waits for this result
      try { send(link.socket, { t: 'result', id: f.id, lease: f.lease, ok: false, retry: e.retry === true, error: String(e.message || e).slice(0, 500) }); } catch {}
      this.log('A job failed: ' + String(e.message || e).slice(0, 200));
    } finally {
      if (this.running.get(f.id) === entry) this.running.delete(f.id);
    }
  }

}

function forget(dir = defaultDir()) {
  const file = path.join(dir, STATE_FILE);
  try { fs.rmSync(file); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}

module.exports = { WorkerNode, join, forget, readState, discover, runModelJob, platform, defaultDir, STATE_FILE, SILENT_MS, MAX_LINK_LEASES };
