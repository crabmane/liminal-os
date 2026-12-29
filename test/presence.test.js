'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { randomUUID } = require('node:crypto');
const { Presence, applicationId, activityFor, places, ours, load, PLAIN, IN_WORLD, FILE } = require('../src/core/presence');
const { standInDiscord, pack } = require('../scripts/stand-in-discord');

const ID = '123456789012345678', WIN = process.platform === 'win32';
const until = async (ok, what) => {
  for (let i = 0; i < 600; i++) { const v = ok(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); }
  assert.fail('never happened: ' + what);
};
const soon = (ms = 60) => new Promise((r) => setTimeout(r, ms));

// Each test has its own folder and its own names, so it can never reach a real Discord on the machine.
function rig(t, { builtIn = true, times = {}, env = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-dc-')), tag = randomUUID().slice(0, 8);
  const here = { XDG_RUNTIME_DIR: dir, LIMINAL_DISCORD_APPLICATION_ID: ID, ...env };
  const real = (place) => (WIN ? place.replace('discord-ipc-', tag + '-') : place);
  const tried = [], made = [], servers = [];
  t.after(async () => {
    for (const p of made) await p.close();
    for (const s of servers) await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return {
    dir, tried, places: places(here).map(real),
    make: (more = {}) => {
      const p = new Presence(dir, { env: here, builtIn, times: { gap: 30, clear: 200, settle: 1500, greet: 300, retry: 40, ...times },
        connect: (place) => { tried.push(place); return net.connect(real(place)); }, ...more });
      made.push(p); return p;
    },
    discord: async (n = 0, options) => { const s = standInDiscord(options); await s.listen(places(here).map(real)[n]); servers.push(s); return s; },
  };
}

test('it is off by default: no file is made and Discord is not looked for', async (t) => {
  const r = rig(t), d = await r.discord(), p = r.make();
  await soon();
  assert.deepEqual(p.view().prefs, { on: false, world: false });
  assert.equal(p.view().state, 'off');
  assert.equal(p.showing, false);
  assert.deepEqual(r.tried, []); assert.deepEqual(d.seen, []);
  assert.equal(fs.existsSync(path.join(r.dir, FILE)), false);
});

test('an application ID is 17 to 20 digits, and this build has none of its own', () => {
  assert.equal(applicationId({}), null);
  assert.equal(applicationId({ LIMINAL_DISCORD_APPLICATION_ID: ID }), ID);
  for (const bad of ['1234567890123456', '123456789012345678901', ID + '\n', 'x' + ID, ' ' + ID]) assert.equal(applicationId({ LIMINAL_DISCORD_APPLICATION_ID: bad }), null, JSON.stringify(bad));
});

test('without an application ID nothing can be switched on, and a saved choice starts nothing', async (t) => {
  const r = rig(t, { env: { LIMINAL_DISCORD_APPLICATION_ID: '' } }), d = await r.discord();
  fs.writeFileSync(path.join(r.dir, FILE), '{"on":true,"world":true}');
  const p = r.make();
  await soon();
  assert.equal(p.view().available, false);
  await assert.rejects(p.set({ on: true }), /no Discord application ID/);
  assert.deepEqual(r.tried, []); assert.deepEqual(d.seen, []);
  assert.equal((await p.set({ on: false })).prefs.on, false, 'it can still be switched off');
});

test('what is sent is exactly what the preview shows, and nothing else', async (t) => {
  const r = rig(t), d = await r.discord(), p = r.make();
  const { preview } = p.view();
  assert.deepEqual(preview, { plain: ['Playing LIMINAL OS', 'Has the app open'], world: ['Playing LIMINAL OS', 'Has the app open', 'World: Closing Shift'] });
  assert.equal((await p.set({ on: true })).state, 'shown');
  assert.deepEqual(d.seen[0], { op: 0, body: { v: 1, client_id: ID } });
  const { nonce, ...rest } = d.seen[1].body;
  assert.match(nonce, /^[0-9a-f-]{36}$/);
  assert.deepEqual(rest, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: { type: 0, details: 'Has the app open' } } });
  await p.set({ world: true });
  await until(() => d.activities().length === 2, 'the world line');
  assert.deepEqual(d.activities()[1], { type: 0, details: 'Has the app open', state: 'World: Closing Shift' });
  assert.equal(d.seen.length, 3, 'one greeting and two texts');
  assert.deepEqual([d.activities()[0].details], preview.plain.slice(1));
  assert.deepEqual([d.activities()[1].details, d.activities()[1].state], preview.world.slice(1));
});

test('the world line needs its own switch and the built-in world', async (t) => {
  assert.equal(activityFor({ on: false, world: true }, true), null);
  assert.equal(activityFor({ on: true, world: false }, true), PLAIN);
  assert.equal(activityFor({ on: true, world: true }, false), PLAIN);
  assert.equal(activityFor({ on: true, world: true }, true), IN_WORLD);
  const r = rig(t, { builtIn: false }), d = await r.discord(), p = r.make();
  await p.set({ on: true, world: true });
  assert.deepEqual(d.activities(), [{ ...PLAIN }], 'a world the user made is never named');
  p.world(true);
  await until(() => d.activities().length === 2, 'back in the built-in world');
  p.world('My secret project');
  await until(() => d.activities().length === 3, 'in a named world');
  assert.deepEqual(d.activities().slice(1), [{ ...IN_WORLD }, { ...PLAIN }]);
  assert.equal(JSON.stringify(d.seen).includes('secret'), false);
});

test('only the two switches are taken, only as true or false', async (t) => {
  const r = rig(t), p = r.make();
  for (const bad of [undefined, null, {}, [], 'on', { on: 'yes' }, { on: 1 }, { details: true }, { on: true, state: 'x' }]) await assert.rejects(p.set(bad), /Choose on or off/, JSON.stringify(bad));
  assert.equal(fs.existsSync(path.join(r.dir, FILE)), false);
});

test('the choice is kept for the next start, and a damaged file means off', async (t) => {
  const r = rig(t), d = await r.discord(), p = r.make();
  await p.set({ on: true, world: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(r.dir, FILE), 'utf8')), { on: true, world: true });
  if (!WIN) assert.equal(fs.statSync(path.join(r.dir, FILE)).mode & 0o777, 0o600);
  await p.close();
  assert.deepEqual(load(r.dir), { on: true, world: true }, 'quitting does not switch it off');
  const before = d.activities().length, again = r.make();
  await until(() => again.view().state === 'shown', 'shown again after a start');
  assert.deepEqual(d.activities()[before], { ...IN_WORLD });
  for (const bad of ['', '{', 'null', '[]', '{"on":1,"world":"true"}']) { fs.writeFileSync(path.join(r.dir, FILE), bad); assert.deepEqual(load(r.dir), { on: false, world: false }, bad); }
});

test('switching off and quitting take the text back before hanging up', async (t) => {
  for (const way of ['off', 'quit']) {
    const r = rig(t, { times: { clear: 5000 } }), d = await r.discord(), p = r.make();
    await p.set({ on: true });
    assert.equal(p.showing, true);
    const from = Date.now();
    if (way === 'off') assert.equal((await p.set({ on: false })).state, 'off'); else await p.close();
    assert.ok(Date.now() - from < 2000, 'as soon as Discord answers, not at the limit');
    assert.equal(p.showing, false);
    await until(() => d.seen.some((m) => m.gone), 'the connection ends');
    const last = d.seen.at(-2);
    assert.equal(last.body.cmd, 'SET_ACTIVITY'); assert.deepEqual(last.body.args, { pid: process.pid }, 'no activity: it is cleared');
    assert.deepEqual(d.seen.at(-1), { gone: true }, 'and only then the connection ends');
    await soon();
    assert.equal(d.seen.filter((m) => m.op === 0).length, 1, 'it is not opened again');
  }
});

test('a Discord that never answers the clearing cannot hold up quitting', async (t) => {
  const r = rig(t), p = r.make();
  await r.discord(0, { on: (op, body) => op === 1 && !body.args.activity });
  await p.set({ on: true });
  const from = Date.now();
  await p.close();
  assert.ok(Date.now() - from >= 150 && Date.now() - from < 1500, 'about the 200 ms limit');
});

test('off and on again quickly ends with one connection and the text shown', async (t) => {
  const r = rig(t), d = await r.discord(), p = r.make();
  p.set({ on: true }); p.set({ on: false }); p.set({ on: true }); await p.set({ on: false });
  const view = await p.set({ on: true });
  await until(() => p.view().state === 'shown', 'shown, not ' + view.state);
  await soon();
  assert.equal(d.seen.filter((m) => m.op === 0).length - d.seen.filter((m) => m.gone).length, 1);
  assert.deepEqual(d.activities().at(-1), { ...PLAIN });
});

test('switching while the connection is being made leaves none behind', async (t) => {
  for (const back of [false, true]) {
    const r = rig(t), d = await r.discord();
    let once = true;
    const p = r.make({ connect: (place) => {
      const socket = net.connect(WIN ? r.places[places().indexOf(place)] : place);
      if (once) { once = false; p.set({ on: false }); if (back) p.set({ on: true }); }
      return socket;
    } });
    p.set({ on: true });
    // A busy machine may take longer over the connection than any fixed wait. A second one would follow the first closely.
    if (back) await until(() => p.view().state === 'shown', 'the status after switching back on');
    await soon(150);
    assert.equal(p.view().state, back ? 'shown' : 'off');
    assert.equal(d.seen.filter((m) => m.op === 0).length, back ? 1 : 0);
    assert.deepEqual(d.activities(), back ? [{ ...PLAIN }] : []);
  }
});

test('the same text is not sent twice', async (t) => {
  const r = rig(t), d = await r.discord(), p = r.make();
  await p.set({ on: true, world: true });
  p.world(true); await p.set({ on: true }); await p.set({ world: true });
  await soon(120);
  assert.deepEqual(d.activities(), [{ ...IN_WORLD }]);
});

test('changes close together are spaced out, and the last one wins', async (t) => {
  const r = rig(t, { times: { gap: 150 } }), d = await r.discord(), p = r.make();
  await p.set({ on: true, world: true });
  const from = Date.now();
  p.world(false); p.world(true); p.world(false);
  await until(() => d.activities().length === 2, 'the second text');
  assert.ok(Date.now() - from >= 100, 'not at once');
  await soon(250);
  assert.deepEqual(d.activities(), [{ ...IN_WORLD }, { ...PLAIN }]);
});

test('without Discord the app goes on, looks again, and finds it later at any of the ten names', async (t) => {
  const r = rig(t), p = r.make();
  assert.equal((await p.set({ on: true })).state, 'waiting');
  assert.equal(p.showing, false);
  const d = await r.discord(9);
  await until(() => p.view().state === 'shown', 'found at the last name');
  d.drop();
  await until(() => p.view().state !== 'shown', 'Discord went away');
  await until(() => p.view().state === 'shown', 'and came back');
  assert.deepEqual(d.activities(), [{ ...PLAIN }, { ...PLAIN }]);
});

test('Discord saying no is told with its code and not asked again until the switch is used', async (t) => {
  const r = rig(t), p = r.make();
  let no = true;
  const d = await r.discord(0, { on: (op, _body, socket, answer) => { if (op !== 0 || !no) return false; answer(2, { code: 4000, message: 'Invalid Client ID' }); return true; } });
  const view = await p.set({ on: true });
  assert.deepEqual([view.state, view.code], ['refused', 4000]);
  await soon(150);
  await p.set({ world: true });
  await soon(100);
  assert.equal(d.seen.filter((m) => m.op === 0).length, 1);
  no = false;
  await p.set({ on: false });
  assert.equal((await p.set({ on: true })).state, 'shown');
});

test('an error to the text itself is told too', async (t) => {
  const r = rig(t), p = r.make();
  await r.discord(0, { on: (op, body, _s, answer) => { if (op !== 1) return false; answer(1, { cmd: 'SET_ACTIVITY', evt: 'ERROR', nonce: body.nonce, data: { code: 4002, message: 'x' } }); return true; } });
  const view = await p.set({ on: true });
  assert.deepEqual([view.state, view.code], ['refused', 4002]);
});

test('an ID registered under another name is taken back, because the preview promised this one', async (t) => {
  const r = rig(t), d = await r.discord(0, { name: 'Something Else' }), p = r.make();
  assert.equal((await p.set({ on: true })).state, 'refused');
  await until(() => d.activities().length === 2, 'taken back');
  assert.equal(d.activities()[1], null);
});

test('the account in the greeting is not kept, shown or saved', async (t) => {
  const r = rig(t), p = r.make();
  await r.discord();
  await p.set({ on: true });
  assert.equal(/stand-in-account|80351110224678912/.test(JSON.stringify(p.view()) + fs.readFileSync(path.join(r.dir, FILE), 'utf8')), false);
  // Private fields cannot be looked into from here, so the source itself: an answer is read for a code or this app's name.
  const source = fs.readFileSync(path.join(__dirname, '../src/core/presence.js'), 'utf8');
  assert.deepEqual([...new Set([...source.matchAll(/\bdata\b(?:\?)?\.\w+|body\.data\b(?!\??\.)/g)].map((m) => m[0].replace('?', '')))].sort(), ['data.code', 'data.length', 'data.name']);
});

test('a ping is answered with the same body, also when a message comes in pieces', async (t) => {
  const r = rig(t), p = r.make();
  const d = await r.discord(0, { on: (op, _body, socket) => {
    if (op !== 0) return op === 4;
    const all = Buffer.concat([pack(3, { beat: 7 }), pack(1, { cmd: 'DISPATCH', evt: 'READY', data: {} })]);
    [...all].forEach((byte, i) => setTimeout(() => socket.write(Buffer.from([byte])), i / 4));
    return true;
  } });
  assert.equal((await p.set({ on: true })).state, 'shown');
  assert.deepEqual(d.seen.find((m) => m.op === 4).body, { beat: 7 });
});

test('something else on that name is hung up on: too long, not JSON, not a message, or silent', async (t) => {
  const huge = Buffer.alloc(8); huge.writeUInt32LE(1, 0); huge.writeUInt32LE(64 * 1024 + 1, 4);
  const cases = { huge, notJson: pack(1, '{oops'), notObject: pack(1, 'null'), text: pack(1, '"READY"'), silent: Buffer.alloc(0) };
  for (const [what, bytes] of Object.entries(cases)) {
    const r = rig(t, { times: { retry: 60000, greet: what === 'silent' ? 150 : 60000 } }), p = r.make();
    const d = await r.discord(0, { on: (_op, _b, socket) => { socket.write(bytes); return true; } });
    assert.equal((await p.set({ on: true })).state, 'waiting', what);
    await until(() => d.seen.some((m) => m.gone), what);
    assert.deepEqual(d.activities(), [], what + ': nothing was told');
  }
});

test('Discord is looked for in the documented places', () => {
  assert.equal(places({}, 'win32')[0], '\\\\?\\pipe\\discord-ipc-0'); assert.equal(places({}, 'win32')[9], '\\\\?\\pipe\\discord-ipc-9');
  assert.equal(places({}, 'win32').length, 10);
  const all = { XDG_RUNTIME_DIR: '/run/user/1/', TMPDIR: '/a', TMP: '/b', TEMP: '/c' };
  for (const want of ['/run/user/1/', '/a/', '/b/', '/c/', '/tmp/']) { assert.equal(places(all, 'linux')[3], want + 'discord-ipc-3'); delete all[Object.keys(all)[0]]; }
});

test('on Linux and macOS only a socket of this account is used', { skip: WIN }, async (t) => {
  const r = rig(t), p = r.make();
  fs.writeFileSync(r.places[0], ''); fs.symlinkSync(path.join(r.dir, 'real'), r.places[1]);
  const d = standInDiscord(); await d.listen(path.join(r.dir, 'real')); t.after(() => d.close());
  assert.equal((await p.set({ on: true })).state, 'waiting');
  assert.deepEqual(r.tried, [], 'a plain file and a link are passed by');
  const own = process.getuid;
  t.after(() => { process.getuid = own; });
  process.getuid = () => own.call(process) + 1;
  assert.equal(ours(path.join(r.dir, 'real')), false, 'the socket of another account');
  process.getuid = own;
  assert.equal(ours(path.join(r.dir, 'real')), true);
});

test('the file that talks to Discord reads no project, task, agent, memory or key', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/core/presence.js'), 'utf8');
  assert.deepEqual([...source.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]).sort(), ['./multiverse', './net-log', 'node:crypto', 'node:fs', 'node:net', 'node:path']);
  assert.ok(source.includes("const { DEFAULT_LABEL } = require('./multiverse');"), 'only the built-in name comes from there');
  const main = fs.readFileSync(path.join(__dirname, '../src/desktop/main.js'), 'utf8');
  assert.deepEqual([...main.matchAll(/presence\??\.(\w+)\(([^)]*)\)/g)].map((m) => `${m[1]}(${m[2]})`).sort(),
    ['close()', 'close()', 'set(change)', 'view()', 'world(worlds.activeId === DEFAULT_WORLD)']);
});
