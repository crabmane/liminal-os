'use strict';
// Distributed workers (M10): other machines that run model calls for this colony.
//
// The link is TLS 1.2 with a pre-shared key and an ephemeral key exchange
// (ECDHE-PSK-CHACHA20-POLY1305): both ends prove the key, the traffic is encrypted, and a
// recorded session cannot be read later even with the key. No certificate is needed.
//  - Enrollment: the colony makes a one-time join code (address, port, a random id and a
//    random 256-bit key) that lives only in memory for 10 minutes. A worker that proves it
//    gets its own link key over that encrypted link, and the code is used up.
//  - A worker's link key is derived from worker-secret (a file only the user can read) and
//    the worker's id, so no key is stored in harness.db. Revoking a worker refuses its key.
//  - The listener binds to one address: this computer only by default, or one address of
//    this computer's own network adapters when the user picks it. Never every address.
//  - Workers run only side-effect-free model calls, so a job that loses its worker is safely
//    given to another (at most three tries). Tools still run here, with approvals.
const tls = require('node:tls');
const net = require('node:net');
const os = require('node:os');
const { randomBytes, randomUUID, createHmac } = require('node:crypto');
const { ensureToken } = require('./auth');
const providers = require('./providers');

const PROTOCOL = 1;
const TLS_OPTIONS = Object.freeze({ ciphers: 'ECDHE-PSK-CHACHA20-POLY1305', minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' });
const HINT = 'liminal-colony';
const SECRET_FILE = 'worker-secret';
const DEFAULT_PORT = 47820;
const MAX_FRAME = 4 * 1024 * 1024; // UTF-16 code units in one JSON line (protocol 1)
const MAX_FRAME_BYTES = 3 * MAX_FRAME; // worst-case valid UTF-8 for the existing sender's code-unit limit
const FRAME_BLOCK = 64 * 1024; // bounded validator input and retained byte pages
const BEAT_MS = 5000;
const DEAD_MS = 15000;
const HELLO_MS = 10000;
const JOIN_TTL_MS = 10 * 60000;
const MAX_PENDING = 4;
const MAX_SOCKETS = 32;
const MAX_WORKERS = 32;
const MAX_ATTEMPTS = 3;
const MAX_CONCURRENCY = 4;
const NEEDS = Object.freeze(providers.ON_WORKER.map(k => 'model:' + k));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/;
const LOOPBACK = Object.freeze(['127.0.0.1', '::1']);

const stopped = () => Object.assign(Error('Stopped.'), { aborted: true });
const what = (need) => ({ 'model:ollama': 'Ollama', 'model:claude-code': 'Claude Code', 'model:scripted': 'the scripted demo' })[need] || need;

// One UTF-8 JSON object per LF. The existing protocol-1 sender limits JS UTF-16
// units; the additional 3-bytes/unit cap preserves every legitimately emitted
// frame, including multibyte text. A raw chunk already supplied by the socket
// is not our buffer; only bounded bytes are copied or passed to JSON.parse.
function frames(socket, onFrame, onBad) {
  const decoderForLine = () => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const tooLarge = 'A message was larger than the 4 MB limit.';
  const invalidUTF8 = 'A message was not valid UTF-8.';
  let decoder = decoderForLine(), pages = [], used = 0, bytes = 0, units = 0;
  let terminal = false, receiving = false;
  const clear = () => { decoder = decoderForLine(); pages = []; used = bytes = units = 0; };
  const stop = () => { if (!terminal) { terminal = true; decoder = null; pages = []; used = bytes = units = 0; } };
  const bad = why => { if (!terminal) { stop(); onBad(why); } };
  const ended = () => terminal || socket.destroyed || socket.writableEnded;
  // Validate in bounded blocks as data arrives, including split Unicode. Copy
  // into fixed pages only after each block satisfies the decoded unit limit.
  function append(chunk, start, end) {
    if (end - start > MAX_FRAME_BYTES - bytes) { bad(tooLarge); return false; }
    while (start < end) {
      const finish = Math.min(start + FRAME_BLOCK, end);
      let count;
      try { count = decoder.decode(chunk.subarray(start, finish), { stream: true }).length; }
      catch { bad(invalidUTF8); return false; }
      if (count > MAX_FRAME - units) { bad(tooLarge); return false; }
      units += count;
      while (start < finish) {
        if (!pages.length || used === FRAME_BLOCK) { pages.push(Buffer.allocUnsafe(FRAME_BLOCK)); used = 0; }
        const count = Math.min(finish - start, FRAME_BLOCK - used);
        chunk.copy(pages.at(-1), used, start, start + count);
        used += count; bytes += count; start += count;
      }
    }
    return true;
  }
  function takeLine() {
    let tail;
    try { tail = decoder.decode(); } catch { bad(invalidUTF8); return null; }
    if (tail.length > MAX_FRAME - units) { bad(tooLarge); return null; }
    // All pages except the last are full; never expose unused allocation bytes.
    let raw = Buffer.alloc(0);
    if (pages.length === 1) raw = pages[0].subarray(0, used);
    else if (pages.length > 1) raw = Buffer.concat([...pages.slice(0, -1), pages.at(-1).subarray(0, used)], bytes);
    let line;
    try { line = decoderForLine().decode(raw); } catch { bad(invalidUTF8); return null; }
    clear();
    return line;
  }
  socket.on('end', stop);
  socket.on('close', stop);
  // Do not call setEncoding: a lossy string decoder would replace malformed
  // wire bytes before we could refuse them. TLS delivers Buffer chunks.
  socket.on('data', chunk => {
    if (ended()) { stop(); return; }
    if (receiving) return bad('A message arrived during another message.');
    if (!Buffer.isBuffer(chunk)) return bad(invalidUTF8);
    receiving = true;
    try {
      let start = 0;
      while (start < chunk.length) {
        const end = chunk.indexOf(0x0a, start);
        if (!append(chunk, start, end < 0 ? chunk.length : end)) return;
        if (end < 0) return;
        const line = takeLine();
        if (line === null || terminal) return;
        start = end + 1;
        let f;
        try { f = JSON.parse(line); } catch { return bad('A message was not JSON.'); }
        if (!f || typeof f !== 'object' || Array.isArray(f) || typeof f.t !== 'string') return bad('A message had no type.');
        try { onFrame(f); } catch (e) { return bad(String(e?.message || e)); }
        if (ended()) { stop(); return; }
      }
    } finally { receiving = false; }
  });
}
function send(socket, frame) {
  const line = JSON.stringify(frame);
  if (line.length > MAX_FRAME || Buffer.byteLength(line, 'utf8') > MAX_FRAME_BYTES) throw Error('A message was larger than the 4 MB limit.');
  if (socket.destroyed || !socket.writable) throw Error('The link is closed.');
  socket.write(line + '\n', 'utf8');
}

// Join codes: LW1. + base64url JSON { h: address, p: port, i: enrollment id, k: enrollment key }.
function joinCode({ host, port, id, key }) {
  return 'LW1.' + Buffer.from(JSON.stringify({ h: host, p: port, i: id, k: key })).toString('base64url');
}
function parseJoin(code) {
  const m = /^LW1\.([A-Za-z0-9_-]{20,600})$/.exec(String(code ?? '').trim());
  const bad = () => Error('That is not a LIMINAL worker join code. Copy the whole code (it starts with LW1.) from the colony\'s Relay Tower.');
  if (!m) throw bad();
  let j;
  try { j = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { throw bad(); }
  if (!j || typeof j !== 'object' || Object.keys(j).sort().join() !== 'h,i,k,p') throw bad();
  if (typeof j.h !== 'string' || !net.isIP(j.h) || !Number.isInteger(j.p) || j.p < 1 || j.p > 65535 ||
      typeof j.i !== 'string' || !/^[0-9a-f]{32}$/.test(j.i) || typeof j.k !== 'string' || !/^[0-9a-f]{64}$/.test(j.k)) throw bad();
  return { host: j.h, port: j.p, id: j.i, key: j.k };
}

// Addresses the colony may listen on: this computer only, or one of its own network adapters.
// Link-local IPv6 addresses are left out (they need a scope id that a join code cannot carry).
function addresses() {
  const out = [{ address: '127.0.0.1', label: 'This computer only', lan: false }];
  // A restricted desktop can run local workers even when it cannot enumerate
  // adapters. Never offer a LAN address we could not verify.
  let interfaces;
  try { interfaces = os.networkInterfaces(); }
  catch (e) {
    if (e.syscall === 'uv_interface_addresses' || e.code === 'EACCES' || e.code === 'EPERM') return out;
    throw e;
  }
  for (const [name, list] of Object.entries(interfaces)) {
    for (const a of list || []) {
      if (a.internal || (a.family === 'IPv6' && /^fe80:/i.test(a.address))) continue;
      out.push({ address: a.address, label: `${name} (${a.address})`, lan: true });
    }
  }
  return out;
}

function cleanName(raw) {
  const name = String(raw ?? '').trim();
  if (!NAME.test(name)) throw Error('A worker name is 1–40 letters, digits, spaces, dots, dashes or underscores.');
  return name;
}
function cleanPlatform(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw Error('The worker did not say what machine it is.');
  const word = (v, n) => typeof v === 'string' && new RegExp(`^[A-Za-z0-9_.+ -]{1,${n}}$`).test(v) ? v : '?';
  const int = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max ? v : 0;
  return { os: word(p.os, 20), arch: word(p.arch, 20), release: word(p.release, 60), cpus: int(p.cpus, 4096), memMB: int(p.memMB, 1 << 24), node: word(p.node, 30) };
}
function cleanCaps(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { needs: [], models: [] };
  const needs = Array.isArray(c.needs) ? [...new Set(c.needs.filter(n => NEEDS.includes(n)))] : [];
  const models = Array.isArray(c.models) ? [...new Set(c.models.filter(m => typeof m === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(m)))].slice(0, 64) : [];
  return { needs, models };
}
// A worker's reply is untrusted model output; it gets the same shape a local provider returns.
function cleanReply(r, workerName) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw Error('The worker sent no reply.');
  const n = (v) => Number.isSafeInteger(v) && v >= 0 ? Math.min(v, 1e9) : 0;
  const toolCalls = (Array.isArray(r.toolCalls) ? r.toolCalls : []).slice(0, 16).map((t, i) => ({
    id: String(t?.id || 'call_' + i).slice(0, 80), name: String(t?.name || '').slice(0, 80),
    arguments: t?.arguments && typeof t.arguments === 'object' && !Array.isArray(t.arguments) ? t.arguments : null }));
  const out = { text: typeof r.text === 'string' ? r.text.slice(0, 200000) : '', toolCalls, model: String(r.model || '').slice(0, 120),
    usage: { input: n(r.usage?.input), output: n(r.usage?.output), estimated: r.usage?.estimated !== false }, worker: workerName };
  if (r.truncated === true) out.truncated = true;
  if (typeof r.protocolError === 'string' && r.protocolError) out.protocolError = r.protocolError.slice(0, 500);
  return out;
}

class Workers {
  constructor(h) {
    this.h = h;
    this.server = null;
    this.where = null;
    this.pending = new Map(); // enrollment id -> { key, expiresAt }
    this.live = new Map(); // worker id -> live link
    this.workerHellos = new Map(); // authenticated sockets awaiting hello, in acceptance order (bounded)
    this.queue = []; // jobs waiting for a worker, oldest first
    this.jobs = new Map(); // job id -> job, queued or leased
    this.sockets = new Set();
    this.refused = 0;
    this.secret = null;
  }

  // After a restart nobody waits for an old job any more; the runner asks again if it still needs one.
  recover() {
    this.h.run("UPDATE worker_jobs SET status='abandoned', finished_at=?, error='The colony restarted while this job was open.' WHERE status IN ('queued','leased')", this.h.now());
  }
  key(id, gen) {
    if (!this.secret) this.secret = Buffer.from(ensureToken(this.h.folder, SECRET_FILE).token, 'hex');
    return createHmac('sha256', this.secret).update(`liminal-worker-key:v1:${id}:${gen}`).digest();
  }
  event(type, data, ctx) { try { this.h.events.append(type, data, ctx); } catch {} }
  row(id) {
    const r = this.h.get('SELECT * FROM workers WHERE id=?', id);
    if (!r) throw Error('No such worker.');
    return r;
  }

  // The listener
  saved() {
    const r = this.h.get("SELECT value FROM settings WHERE key='workers.listen'");
    try { const v = r && JSON.parse(r.value); return v && typeof v.host === 'string' && Number.isInteger(v.port) ? v : null; } catch { return null; }
  }
  async listen({ host = '127.0.0.1', port = DEFAULT_PORT, remember = true } = {}) {
    host = String(host);
    if (!addresses().some(a => a.address === host)) throw Error(`${host} is not an address of this computer. Choose this computer only, or one of its network adapters.`);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('The port is a whole number from 1 to 65535.');
    await this.unlisten({ forget: false });
    const server = tls.createServer({ ...TLS_OPTIONS, pskIdentityHint: HINT, handshakeTimeout: HELLO_MS,
      pskCallback: (socket, identity) => this.psk(socket, identity) });
    server.maxConnections = MAX_SOCKETS;
    server.on('connection', (raw) => { this.sockets.add(raw); raw.once('close', () => this.sockets.delete(raw)); });
    server.on('secureConnection', (socket) => this.accept(socket));
    server.on('tlsClientError', () => { this.refused++; });
    await new Promise((resolve, reject) => {
      server.once('error', (e) => reject(Error(e.code === 'EADDRINUSE' ? `Port ${port} on ${host} is already in use. Choose another port.` : e.code === 'EADDRNOTAVAIL' ? `${host} is no longer an address of this computer.` : String(e.message || e))));
      server.listen(port, host, resolve);
    });
    server.on('error', () => {});
    this.server = server;
    this.where = { host, port: server.address().port };
    this.timer = setInterval(() => this.sweep(), 1000);
    this.timer.unref();
    if (remember) this.h.run("INSERT INTO settings VALUES('workers.listen',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(this.where));
    return this.status();
  }
  async unlisten({ forget = true } = {}) {
    if (forget) this.h.run("DELETE FROM settings WHERE key='workers.listen'");
    this.pending.clear();
    this.workerHellos.clear();
    clearInterval(this.timer);
    for (const w of [...this.live.values()]) this.detach(w, 'The colony turned its worker link off.');
    for (const s of this.sockets) s.destroy();
    const server = this.server;
    this.server = null; this.where = null;
    if (server) await new Promise(r => server.close(() => r()));
    return this.status();
  }
  // Opens the listener the user left on, if any. Returns an error message instead of throwing.
  async resume() {
    const s = this.saved();
    if (!s || this.server) return null;
    try { await this.listen({ ...s, remember: false }); return null; } catch (e) { return String(e.message || e); }
  }
  close() {
    for (const job of [...this.jobs.values()]) this.finish(job, 'cancelled', { error: stopped() });
    this.unlisten({ forget: false }).catch(() => {});
  }

  psk(socket, identity) {
    const now = this.h.now();
    let m = /^e:([0-9a-f]{32})$/.exec(identity);
    if (m) {
      const p = this.pending.get(m[1]);
      if (!p || p.expiresAt <= now) return null;
      socket.liminal = { enroll: m[1] };
      return p.key;
    }
    m = /^w:([0-9a-f-]{36})$/.exec(identity);
    if (m && UUID.test(m[1])) {
      const r = this.h.get("SELECT id, key_gen FROM workers WHERE id=? AND status='active'", m[1]);
      if (!r) return null;
      socket.liminal = { worker: r.id };
      return this.key(r.id, r.key_gen);
    }
    return null;
  }

  accept(socket) {
    const who = socket.liminal;
    if (!who || !this.server) return socket.destroy();
    socket.setNoDelay(true);
    socket.on('error', () => {});
    const timer = setTimeout(() => socket.destroy(), HELLO_MS);
    if (who.enroll) {
      const p = this.pending.get(who.enroll);
      this.pending.delete(who.enroll); // used up once its key is proven, whatever happens next
      if (!p || p.expiresAt <= this.h.now()) return socket.destroy();
      frames(socket, (f) => {
        clearTimeout(timer);
        if (f.t !== 'enroll' || f.v !== PROTOCOL) throw Error('Expected an enrollment.');
        let reply;
        try { reply = { t: 'enrolled', v: PROTOCOL, ...this.admit(f, socket.remoteAddress) }; }
        catch (e) { reply = { t: 'refused', reason: String(e.message || e).slice(0, 300) }; }
        send(socket, reply);
        socket.end();
      }, () => socket.destroy());
      return;
    }
    if (this.workerHellos.size >= MAX_SOCKETS) { clearTimeout(timer); socket.destroy(); return; }
    this.workerHellos.set(socket, who.worker);
    let w = null;
    frames(socket, (f) => {
      if (!w) {
        clearTimeout(timer);
        if (this.workerHellos.get(socket) !== who.worker) { socket.destroy(); return; }
        if (f.t !== 'hello' || f.v !== PROTOCOL) {
          this.workerHellos.delete(socket);
          send(socket, { t: 'refused', reason: 'This colony speaks worker protocol 1. Update the worker.' }); socket.end(); return;
        }
        w = this.attach(who.worker, socket, f);
        return;
      }
      // Retired links cannot refresh registration or settle another link's job.
      if (this.live.get(w.id) !== w || w.socket !== socket) { socket.destroy(); return; }
      w.heardAt = this.h.now();
      if (f.t === 'beat') {
        w.load = typeof f.load === 'number' && Number.isFinite(f.load) && f.load >= 0 ? Math.round(f.load * 100) / 100 : 0;
        w.freeMB = Number.isSafeInteger(f.freeMB) && f.freeMB >= 0 ? f.freeMB : 0;
        this.h.run('UPDATE workers SET last_seen_at=? WHERE id=?', w.heardAt, w.id);
        send(socket, { t: 'beat-ok' });
      } else if (f.t === 'result') this.result(w, f);
      else throw Error('Unknown message.');
    }, () => socket.destroy());
    socket.on('close', () => { clearTimeout(timer); this.workerHellos.delete(socket); if (w && this.live.get(w.id) === w) this.detach(w, 'The link closed.'); });
  }

  admit(f, address) {
    const name = cleanName(f.name);
    const platform = cleanPlatform(f.platform);
    if (this.h.get("SELECT count(*) n FROM workers WHERE status='active'").n >= MAX_WORKERS) throw Error(`This colony already has ${MAX_WORKERS} workers. Revoke one first.`);
    const id = randomUUID(), at = this.h.now();
    this.h.events.transaction(() => {
      this.h.run("INSERT INTO workers(id,name,key_gen,status,platform,capabilities,concurrency,enrolled_at,last_address) VALUES(?,?,1,'active',?,?,1,?,?)",
        id, name, JSON.stringify(platform), JSON.stringify({ needs: [], models: [] }), at, String(address || '').slice(0, 64));
      this.h.events.append('worker.enrolled', { worker: id, name });
    });
    this.h.changed();
    return { workerId: id, name, key: this.key(id, 1).toString('hex') };
  }

  attach(id, socket, f) {
    const r = this.h.get("SELECT * FROM workers WHERE id=? AND status='active'", id);
    if (!r) { socket.destroy(); return null; }
    // Validate the whole existing hello and commit the registration before
    // retiring a healthy link. A malformed or unsaved replacement changes no
    // live registration, lease or pending-hello order.
    const caps = cleanCaps(f.caps);
    const platform = cleanPlatform(f.platform);
    const concurrency = Number.isInteger(f.concurrency) && f.concurrency >= 1 && f.concurrency <= MAX_CONCURRENCY ? f.concurrency : 1;
    const at = this.h.now();
    const w = { id, name: r.name, socket, caps, platform, concurrency, running: new Map(), load: 0, freeMB: 0, heardAt: at, since: at, address: String(socket.remoteAddress || '').slice(0, 64) };
    const stored = this.h.run("UPDATE workers SET platform=?, capabilities=?, concurrency=?, last_seen_at=?, last_address=? WHERE id=? AND status='active'", JSON.stringify(platform), JSON.stringify(caps), concurrency, at, w.address, id);
    if (Number(stored.changes) !== 1) { socket.destroy(); return null; }
    const old = this.live.get(id);
    if (old) { this.detach(old, 'Replaced by a new link from the same worker.'); old.socket.destroy(); }
    send(socket, { t: 'welcome', v: PROTOCOL, workerId: id, name: r.name, beatMs: BEAT_MS });
    this.live.set(id, w);
    // Only a successfully attached socket retires earlier authenticated
    // sockets still awaiting hello for this same identity. Later attempts
    // and other workers remain eligible; no persistent generation needed.
    if (this.workerHellos.get(socket) === id) {
      for (const [waiting, workerId] of this.workerHellos) {
        if (waiting === socket) break;
        if (workerId === id) { this.workerHellos.delete(waiting); waiting.destroy(); }
      }
      this.workerHellos.delete(socket);
    }
    this.event('worker.link', { worker: id, name: r.name, state: 'online' });
    this.h.changed();
    this.dispatch();
    return w;
  }
  detach(w, reason) {
    if (this.live.get(w.id) !== w) return;
    this.live.delete(w.id);
    for (const job of [...w.running.values()]) this.requeue(job, `${w.name}: ${reason}`);
    w.running.clear();
    this.event('worker.link', { worker: w.id, name: w.name, state: 'offline', reason });
    try { w.socket.end(); } catch {}
    this.h.changed();
  }
  sweep() {
    const now = this.h.now();
    for (const w of [...this.live.values()]) if (now - w.heardAt > DEAD_MS) { this.detach(w, `No heartbeat for ${DEAD_MS / 1000} s.`); w.socket.destroy(); }
    // Revoked by another process on this world (the CLI): drop the link here too.
    if (this.live.size) {
      const active = new Set(this.h.all("SELECT id FROM workers WHERE status='active'").map(r => r.id));
      for (const w of [...this.live.values()]) if (!active.has(w.id)) { this.detach(w, 'Revoked.'); w.socket.destroy(); }
    }
    for (const [id, p] of this.pending) if (p.expiresAt <= now) this.pending.delete(id);
  }

  // Enrollment
  enroll({ ttlMs = JOIN_TTL_MS } = {}) {
    if (!this.server) throw Error('Turn the worker link on first, so the join code can say where to connect.');
    if (!Number.isInteger(ttlMs) || ttlMs < 10000 || ttlMs > JOIN_TTL_MS) throw Error('A join code lasts 10 seconds to 10 minutes.');
    this.sweep();
    if (this.pending.size >= MAX_PENDING) throw Error(`${MAX_PENDING} join codes are already waiting to be used. Use one, or wait for them to expire.`);
    const id = randomBytes(16).toString('hex'), key = randomBytes(32);
    const expiresAt = this.h.now() + ttlMs;
    this.pending.set(id, { key, expiresAt });
    return { code: joinCode({ host: this.where.host, port: this.where.port, id, key: key.toString('hex') }), expiresAt, ...this.where };
  }
  revoke(id) {
    const r = this.row(id);
    if (r.status === 'revoked') return this.view(r);
    this.h.events.transaction(() => {
      this.h.run("UPDATE workers SET status='revoked', revoked_at=? WHERE id=?", this.h.now(), id);
      this.h.events.append('worker.revoked', { worker: id, name: r.name });
    });
    const w = this.live.get(id);
    if (w) { this.detach(w, 'Revoked.'); w.socket.destroy(); }
    for (const job of [...this.queue]) if (job.target === id) this.finish(job, 'failed', { error: Error(`Worker ${r.name} was revoked.`) });
    this.h.changed();
    return this.view(this.row(id));
  }
  forget(id) {
    const r = this.row(id);
    if (r.status !== 'revoked') throw Error('Revoke the worker before removing it from the list.');
    this.h.run('DELETE FROM workers WHERE id=?', id);
    this.h.changed();
    return { removed: id };
  }

  view(r) {
    const w = this.live.get(r.id);
    const caps = JSON.parse(r.capabilities);
    return { id: r.id, name: r.name, status: r.status, online: !!w, platform: JSON.parse(r.platform), needs: caps.needs, models: caps.models,
      offers: caps.needs.map(what), concurrency: r.concurrency, running: w ? w.running.size : 0, load: w ? w.load : null, freeMB: w ? w.freeMB : null,
      onlineSince: w ? w.since : null, lastSeenAt: r.last_seen_at ?? null, address: r.last_address || null, enrolledAt: r.enrolled_at, revokedAt: r.revoked_at ?? null };
  }
  list() { return this.h.all('SELECT * FROM workers ORDER BY status, enrolled_at').map(r => this.view(r)); }
  recent({ limit = 30 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw Error('Ask for 1 to 200 jobs.');
    const names = new Map(this.h.all('SELECT id, name FROM workers').map(r => [r.id, r.name]));
    return this.h.all('SELECT * FROM worker_jobs ORDER BY created_at DESC, rowid DESC LIMIT ?', limit).map(r => ({
      id: r.id, kind: r.kind, need: r.need, offers: what(r.need), status: r.status, worker: r.worker_id ? names.get(r.worker_id) || r.worker_id.slice(0, 8) : null,
      workerId: r.worker_id, taskId: r.task_id, agentId: r.agent_id, attempts: r.attempts, error: r.error, createdAt: r.created_at, ms: r.ms }));
  }
  status() {
    return { listening: !!this.server, host: this.where?.host ?? null, port: this.where?.port ?? null, saved: this.saved(),
      online: this.live.size, enrolled: this.h.get("SELECT count(*) n FROM workers WHERE status='active'").n,
      codes: [...this.pending.values()].filter(p => p.expiresAt > this.h.now()).length, refused: this.refused, queued: this.queue.length, running: this.jobs.size - this.queue.length };
  }

  // Jobs. chat() has the shape of a provider call: the runner awaits it like a local model.
  offers(caps, job) { return caps.needs.includes(job.need) && (job.need !== 'model:ollama' || caps.models.includes(job.model)); }
  chat(config, { messages, tools, signal, timeoutMs = 180000, maxOutputTokens, taskId = null, agentId = null } = {}) {
    if (signal?.aborted) return Promise.reject(stopped());
    if (config?.kind !== 'worker') return Promise.reject(Error('Not a worker provider.'));
    const need = 'model:' + config.provider.kind;
    const job = { id: randomUUID(), need, model: config.provider.model || null, target: config.worker, taskId, agentId, attempts: 0, worker: null, lease: null,
      payload: { provider: config.provider, messages, tools, maxOutputTokens }, timeoutMs, createdAt: this.h.now() };
    try { this.precheck(job); } catch (e) { return Promise.reject(e); }
    this.h.run("INSERT INTO worker_jobs(id,kind,need,target,task_id,agent_id,status,created_at) VALUES(?,'model',?,?,?,?,'queued',?)", job.id, need, job.target, taskId, agentId, job.createdAt);
    return new Promise((resolve, reject) => {
      job.resolve = resolve; job.reject = reject;
      job.deadline = setTimeout(() => {
        if (job.lease) this.tell(job, { t: 'cancel', id: job.id, lease: job.lease });
        this.finish(job, 'failed', { error: Error(job.lease ? `${this.live.get(job.worker)?.name || 'The worker'} did not answer within ${Math.round(timeoutMs / 1000)} s.`
          : `No worker that runs ${what(need)} was free within ${Math.round(timeoutMs / 1000)} s.`), outcome: 'timeout' });
      }, timeoutMs + 5000);
      job.deadline.unref?.();
      if (signal) { job.signal = signal; job.onAbort = () => this.cancel(job); signal.addEventListener('abort', job.onAbort, { once: true }); }
      this.jobs.set(job.id, job);
      this.queue.push(job);
      this.dispatch();
    });
  }
  precheck(job) {
    if (!this.server) throw Error('The worker link is off on this computer. Turn it on in the Relay Tower.');
    const rows = this.h.all("SELECT * FROM workers WHERE status='active'" + (job.target ? ' AND id=?' : ''), ...(job.target ? [job.target] : []));
    if (job.target && !rows.length) throw Error('That worker is not enrolled any more. Choose another in the agent\'s provider.');
    const model = job.need === 'model:ollama' ? ` with the model ${job.model}` : '';
    if (!rows.some(r => this.offers(JSON.parse(r.capabilities), job))) {
      throw Error(job.target ? `Worker ${rows[0].name} does not offer ${what(job.need)}${model}.` : `No enrolled worker offers ${what(job.need)}${model}. Enroll one in the Relay Tower.`);
    }
  }
  dispatch() {
    for (const job of [...this.queue]) {
      const pick = [...this.live.values()]
        .filter(w => w.running.size < w.concurrency && (!job.target || job.target === w.id) && this.offers(w.caps, job))
        .sort((a, b) => a.running.size - b.running.size || a.load - b.load)[0];
      if (pick) this.lease(job, pick);
    }
  }
  lease(job, w) {
    this.queue.splice(this.queue.indexOf(job), 1);
    job.worker = w.id; job.lease = randomUUID(); job.attempts++; job.leasedAt = this.h.now();
    w.running.set(job.id, job);
    this.h.run("UPDATE worker_jobs SET status='leased', worker_id=?, attempts=?, leased_at=? WHERE id=?", w.id, job.attempts, job.leasedAt, job.id);
    try { send(w.socket, { t: 'job', id: job.id, lease: job.lease, kind: 'model', payload: job.payload, timeoutMs: job.timeoutMs }); }
    catch (e) { this.requeue(job, `${w.name}: ${e.message || e}`); }
  }
  tell(job, frame) { try { send(this.live.get(job.worker).socket, frame); } catch {} }
  requeue(job, reason) {
    if (!this.jobs.has(job.id)) return;
    this.live.get(job.worker)?.running.delete(job.id);
    if (job.attempts >= MAX_ATTEMPTS) return this.finish(job, 'failed', { error: Error(`The job failed on ${job.attempts} tries. Last: ${reason}`) });
    this.event('worker.job', { jobId: job.id, need: job.need, worker: job.worker, outcome: 'requeued', attempt: job.attempts, reason: reason.slice(0, 300) }, { agentId: job.agentId, taskId: job.taskId });
    job.worker = null; job.lease = null;
    this.h.run("UPDATE worker_jobs SET status='queued', worker_id=NULL, error=? WHERE id=?", reason.slice(0, 500), job.id);
    this.queue.unshift(job);
    setImmediate(() => this.dispatch());
  }
  result(w, f) {
    if (this.live.get(w.id) !== w) return;
    const job = this.jobs.get(f.id);
    if (!job || w.running.get(job.id) !== job || job.worker !== w.id || job.lease !== f.lease) return;
    w.running.delete(job.id);
    if (f.ok === true) {
      let reply;
      try { reply = cleanReply(f.reply, w.name); } catch (e) { return this.finish(job, 'failed', { error: Error(`${w.name}: ${e.message}`) }); }
      return this.finish(job, 'done', { reply });
    }
    const why = String(f.error || 'The job failed.').slice(0, 500);
    if (f.retry === true) return this.requeue(job, `${w.name}: ${why}`);
    this.finish(job, 'failed', { error: Error(`${w.name}: ${why}`) });
  }
  cancel(job) {
    if (!this.jobs.has(job.id)) return;
    if (job.lease) this.tell(job, { t: 'cancel', id: job.id, lease: job.lease });
    this.finish(job, 'cancelled', { error: stopped() });
  }
  finish(job, status, { reply, error, outcome = status } = {}) {
    if (!this.jobs.delete(job.id)) return;
    clearTimeout(job.deadline);
    if (job.onAbort) job.signal.removeEventListener('abort', job.onAbort);
    const i = this.queue.indexOf(job);
    if (i >= 0) this.queue.splice(i, 1);
    if (job.worker) this.live.get(job.worker)?.running.delete(job.id);
    const ms = job.leasedAt ? Math.max(0, this.h.now() - job.leasedAt) : null;
    try {
      this.h.run('UPDATE worker_jobs SET status=?, error=?, finished_at=?, ms=? WHERE id=?', status, error && !error.aborted ? String(error.message).slice(0, 500) : null, this.h.now(), ms, job.id);
    } catch {}
    this.event('worker.job', { jobId: job.id, need: job.need, worker: job.worker, outcome, attempt: job.attempts,
      ...(ms !== null ? { ms } : {}), ...(error && !error.aborted ? { reason: String(error.message).slice(0, 300) } : {}) }, { agentId: job.agentId, taskId: job.taskId });
    if (status === 'done') job.resolve(reply); else job.reject(error);
    setImmediate(() => this.dispatch());
  }
}

module.exports = { Workers, PROTOCOL, TLS_OPTIONS, HINT, SECRET_FILE, DEFAULT_PORT, MAX_FRAME, MAX_FRAME_BYTES, BEAT_MS, DEAD_MS, JOIN_TTL_MS, MAX_ATTEMPTS, MAX_CONCURRENCY, MAX_WORKERS, NEEDS,
  frames, send, joinCode, parseJoin, addresses, cleanName, cleanCaps, cleanReply };
