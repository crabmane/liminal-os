'use strict';
// Discord status (Rich Presence): off until the user turns it on. docs/DISCORD.md says what is shared.
// The app talks only to the Discord app on this computer, over its local socket or named pipe, and says
// one of two fixed texts. Nothing from a project, a task, an agent or a world somebody named can get in,
// because no text is taken from outside this file: callers pass two switches and "is this the built-in world".
const fs = require('node:fs');
const net = require('node:net');
const netLog = require('./net-log');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { DEFAULT_LABEL } = require('./multiverse');

const FILE = 'presence.json';
// The ID Discord gives an application when its owner registers it. It is public, not a secret. Until the
// project has one, nothing can be switched on; LIMINAL_DISCORD_APPLICATION_ID names one for a trial.
const APPLICATION_ID = '';
const APPLICATION_NAME = 'LIMINAL OS';
const PLAIN = Object.freeze({ type: 0, details: 'Has the app open' });
const IN_WORLD = Object.freeze({ ...PLAIN, state: 'World: ' + DEFAULT_LABEL });
const OP = Object.freeze({ HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 });
const FRAME_LIMIT = 64 * 1024;

const applicationId = (env = process.env) => {
  const id = env.LIMINAL_DISCORD_APPLICATION_ID || APPLICATION_ID;
  return /^\d{17,20}$/.test(id) ? id : null;
};
const lines = (activity) => ['Playing ' + APPLICATION_NAME, activity.details, ...(activity.state ? [activity.state] : [])];
const activityFor = (prefs, builtIn) => (prefs.on ? (prefs.world && builtIn ? IN_WORLD : PLAIN) : null);

function load(dir) {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'));
    return { on: saved?.on === true, world: saved?.world === true };
  } catch { return { on: false, world: false }; }
}
function save(dir, prefs) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, FILE), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(prefs, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// Where Discord listens: ten numbered names, in the first of these folders that is set.
function places(env = process.env, platform = process.platform) {
  const base = platform === 'win32' ? '\\\\?\\pipe\\' : (env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || '/tmp').replace(/\/*$/, '/');
  return Array.from({ length: 10 }, (_, n) => base + 'discord-ipc-' + n);
}
// A shared folder can hold another account's socket, so only one that this account owns is used.
function ours(place, platform = process.platform) {
  if (platform === 'win32') return true;
  try { const st = fs.lstatSync(place); return st.isSocket() && st.uid === process.getuid(); } catch { return false; }
}
function frame(op, body) {
  const data = Buffer.from(JSON.stringify(body)), head = Buffer.alloc(8);
  head.writeUInt32LE(op, 0); head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data]);
}

// One connection. `on(event, value)` hears 'ready', 'reply' (a message), 'refused' (a number) and 'gone', the last once.
class Link {
  #socket; #held = Buffer.alloc(0); #on; #over = false; #cleared = null;
  constructor(socket, id, on) {
    this.#socket = socket; this.#on = on;
    socket.on('data', (chunk) => this.#take(chunk));
    socket.on('error', () => this.end());
    socket.on('close', () => this.end());
    socket.write(frame(OP.HANDSHAKE, { v: 1, client_id: id }));
  }
  send(body) { if (!this.#over) this.#socket.write(frame(OP.FRAME, body)); }
  // Ask for the shown text to be taken back, wait for the answer for at most `ms`, and hang up.
  clear(ms) {
    const nonce = randomUUID();
    return new Promise((done) => {
      const timer = setTimeout(() => this.end(), ms);
      this.#cleared = { nonce, done: () => { clearTimeout(timer); done(); } };
      if (this.#over) return this.#cleared.done();
      this.send({ cmd: 'SET_ACTIVITY', args: { pid: process.pid }, nonce });
    });
  }
  end() {
    if (this.#over) return;
    this.#over = true; this.#held = Buffer.alloc(0);
    this.#socket.destroy(); this.#on('gone'); this.#cleared?.done();
  }
  #take(chunk) {
    this.#held = Buffer.concat([this.#held, chunk]);
    while (!this.#over && this.#held.length >= 8) {
      const op = this.#held.readUInt32LE(0), size = this.#held.readUInt32LE(4);
      if (size > FRAME_LIMIT) return this.end();
      if (this.#held.length < 8 + size) return;
      let body;
      try { body = JSON.parse(this.#held.subarray(8, 8 + size).toString('utf8')); } catch { return this.end(); }
      this.#held = this.#held.subarray(8 + size);
      if (!body || typeof body !== 'object') return this.end();
      if (op === OP.PING) this.#socket.write(frame(OP.PONG, body));
      else if (op === OP.CLOSE) { this.#on('refused', Number(body.code) || 0); return this.end(); }
      // Discord's greeting names the signed-in account. It is not read, kept or shown.
      else if (op === OP.FRAME && body.cmd === 'DISPATCH' && body.evt === 'READY') this.#on('ready');
      else if (op === OP.FRAME && body.evt === 'ERROR') { this.#on('refused', Number(body.data?.code) || 0); return this.end(); }
      else if (op === OP.FRAME && this.#cleared) { if (body.nonce === this.#cleared.nonce) return this.end(); }
      else if (op === OP.FRAME) this.#on('reply', body);
    }
  }
}

// States: off, waiting (Discord was not found, or went away; it is looked for again), connecting, shown,
// refused (Discord said no, or shows another name; nothing more is tried until the switch is used again).
class Presence {
  #dir; #prefs; #id; #env; #platform; #connect; #times; #builtIn;
  #state = 'off'; #code = 0; #link = null; #ready = false; #asked = null; #sent = null; #sentAt = 0;
  #timer = null; #ending = null; #closed = false; #settled = [];
  constructor(dir, { env = process.env, platform = process.platform, connect = net.connect, builtIn = true, times = {}, held = false } = {}) {
    this.#dir = dir; this.#env = env; this.#platform = platform; this.#connect = connect; this.#builtIn = builtIn === true;
    this.#times = { retry: 30000, gap: 4000, greet: 5000, clear: 1000, settle: 3000, ...times };
    this.#prefs = load(dir); this.#id = applicationId(env);
    this.held = held;
    if (this.#prefs.on && this.#id && !held) this.#open();
  }
  // True while Discord may be showing something, so that quitting takes it back first.
  get showing() { return this.#sent !== null || this.#ending !== null; }
  view() {
    return { prefs: { ...this.#prefs }, available: this.#id !== null, state: this.#state, code: this.#code,
      preview: { plain: lines(PLAIN), world: lines(IN_WORLD) } };
  }
  async set(change) {
    if (this.held) throw Error('Safe mode is on. Restart the app to change the Discord status.');
    const keys = change && typeof change === 'object' && !Array.isArray(change) ? Object.keys(change) : [];
    if (!keys.length || keys.some((k) => !['on', 'world'].includes(k) || typeof change[k] !== 'boolean')) throw Error('Choose on or off.');
    if (change.on && !this.#id) throw Error('This build has no Discord application ID, so nothing can be shown in Discord.');
    this.#prefs = { ...this.#prefs, ...change };
    save(this.#dir, this.#prefs);
    if (!this.#prefs.on) await this.#stop();
    else if (this.#link) this.#push();
    else if (change.on) this.#open();
    if (this.#state === 'connecting') await new Promise((done) => { this.#settled.push(done); setTimeout(done, this.#times.settle).unref(); });
    return this.view();
  }
  // The active world changed. Only whether it is the built-in one is told.
  world(builtIn) { this.#builtIn = builtIn === true; this.#push(); }
  async close() { this.#closed = true; await this.#stop(); }

  #be(state, code = 0) {
    this.#state = state; this.#code = code;
    if (state !== 'connecting') for (const done of this.#settled.splice(0)) done();
  }
  #later(ms, what) { clearTimeout(this.#timer); this.#timer = setTimeout(what, ms); this.#timer.unref(); }
  #wanted() { return this.#prefs.on && !this.#closed; }
  async #open() {
    clearTimeout(this.#timer);
    this.#be('connecting');
    await this.#ending;
    if (!this.#wanted() || this.#link) return;
    for (const place of places(this.#env, this.#platform)) {
      if (!ours(place, this.#platform)) continue;
      const socket = await new Promise((done) => {
        const s = this.#connect(place);
        s.once('connect', () => { s.removeAllListeners('error'); done(s); });
        s.once('error', () => done(null));
      });
      if (!this.#wanted() || this.#link) { socket?.destroy(); return; }
      if (socket) { netLog.record({ to: 'discord-ipc', why: 'discord', by: 'presence', result: 'ok' }); return this.#greet(socket); }
    }
    this.#wait();
  }
  #wait() { this.#be('waiting'); this.#later(this.#times.retry, () => { if (this.#wanted() && !this.#link) this.#open(); }); }
  #greet(socket) {
    let refused = false;
    const link = this.#link = new Link(socket, this.#id, (event, value) => {
      if (this.#link !== link) return;
      if (event === 'ready') { this.#ready = true; this.#push(); }
      else if (event === 'refused') { refused = true; this.#be('refused', value); }
      else if (event === 'reply') this.#reply(value);
      else { this.#drop(); if (!refused && this.#wanted()) this.#wait(); }
    });
    this.#later(this.#times.greet, () => { if (!this.#ready) link.end(); });
  }
  #drop() { clearTimeout(this.#timer); this.#link = null; this.#ready = false; this.#asked = null; this.#sent = null; }
  #push() {
    const want = this.#wanted() && this.#ready ? activityFor(this.#prefs, this.#builtIn) : null;
    if (!want) return;
    clearTimeout(this.#timer);
    if (want === this.#sent) return;
    // Discord takes a few changes in a row at most. The last one wins.
    const early = this.#sentAt + this.#times.gap - Date.now();
    if (this.#sent && early > 0) return this.#later(early, () => this.#push());
    this.#sent = want; this.#sentAt = Date.now(); this.#asked = randomUUID();
    this.#link.send({ cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: want }, nonce: this.#asked });
  }
  #reply(body) {
    if (body.cmd !== 'SET_ACTIVITY' || body.nonce !== this.#asked) return;
    // The preview promises a name. An ID registered under another one is taken back at once.
    if (typeof body.data?.name === 'string' && body.data.name !== APPLICATION_NAME) { this.#stop('refused'); return; }
    this.#be('shown');
  }
  async #stop(state = 'off') {
    const link = this.#link, clearing = this.#sent !== null;
    this.#drop(); this.#be(state);
    if (!link) return this.#ending;
    if (!clearing) return link.end();
    this.#ending = link.clear(this.#times.clear);
    await this.#ending; this.#ending = null;
  }
}

module.exports = { Presence, applicationId, activityFor, places, ours, load, frame, PLAIN, IN_WORLD, APPLICATION_NAME, FILE, OP };
