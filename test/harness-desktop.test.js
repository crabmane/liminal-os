'use strict';
// The desktop door into the harness: provider rules for the window, per-world open/close,
// Stop All and Resume, and the scripted demo running through approval to a written file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { HarnessHub, desktopProvider, STARTERS } = require('../src/harness/desktop');
const { Harness } = require('../src/harness');
const { Multiverse } = require('../src/core/multiverse');
const { removeLater } = require('./tempdir');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-hub-'));
  removeLater(dir);
  return dir;
}
const until = async (ok, label) => { for (let i = 0; i < 200; i++) { const v = ok(); if (v) return v; await new Promise(r => setTimeout(r, 5)); } assert.fail(label); };

test('the window only offers providers that stay on this computer or use Claude Code', () => {
  assert.equal(desktopProvider({ kind: 'ollama', model: 'qwen3:8b' }).endpoint, 'http://127.0.0.1:11434');
  assert.equal(desktopProvider({ kind: 'openai-compatible', model: 'm', endpoint: 'http://127.0.0.1:8080/v1' }).remote, false);
  assert.throws(() => desktopProvider({ kind: 'openai-compatible', model: 'm', endpoint: 'https://api.example.com/v1', remote: true, keyEnv: 'X_KEY' }), /command line/);
  assert.throws(() => desktopProvider({ kind: 'openai-compatible', model: 'm', endpoint: 'https://api.example.com/v1' }), /another machine/);
  assert.throws(() => desktopProvider({ kind: 'ollama', model: 'gpt-oss:120b-cloud' }), /Cloud models/);
  assert.equal(desktopProvider({ kind: 'claude-code' }).kind, 'claude-code');
  // The renderer cannot send its own script: "scripted" always means the fixed, labelled demo.
  const demo = desktopProvider({ kind: 'scripted', script: [{ say: 'I am definitely an AI' }] });
  assert.equal(demo.script.length, 3);
  assert.doesNotMatch(JSON.stringify(demo), /definitely/);
});

test('the scripted demo crew runs a task through approval and writes one file, with events pushed out', async t => {
  const root = tmp(t), sent = [];
  const hub = new HarnessHub({ send: (worldId, e) => sent.push([worldId, e.type]) });
  t.after(() => hub.closeAll());
  const world = { id: 'w1', root, paused: false };
  const api = hub.actions(() => world);
  const crew = api.harnessStarter({ kind: 'scripted' });
  assert.deepEqual(crew.map(a => [a.name, a.profession, a.scripted]), STARTERS.map(s => [s.name, s.profession, true]));
  assert.equal(api.harnessStarter({ kind: 'scripted' }).length, 0, 'names already taken are skipped');
  const project = api.harnessProjectCreate({ name: 'Moon garden' });
  assert.throws(() => api.harnessTaskCreate({ projectId: project.id, agentId: crew[1].id, title: 'x', goal: 'y', parentId: crew[0].id }), /delegate tool/);
  const task = api.harnessTaskCreate({ projectId: project.id, agentId: crew[1].id, title: 'Start a log', goal: 'Write a colony log.' });
  const pending = await until(() => api.harnessState().approvals[0], 'approval requested');
  assert.equal(pending.tool, 'write_file');
  assert.equal(api.harnessState().agents.find(a => a.id === crew[1].id).state, 'approval');
  api.harnessDecide(pending.id, 'approved');
  await until(() => api.harnessTask(task.id).task.status === 'done', 'task done');
  const file = path.join(root, 'harness', 'workspaces', project.folder, 'colony-log.md');
  assert.match(fs.readFileSync(file, 'utf8'), /scripted demo \(not AI\)/);
  const view = api.harnessTask(task.id);
  assert.ok(view.messages.every(m => m.role !== 'system'), 'the system prompt stays out of the window');
  assert.deepEqual(view.calls.map(c => [c.tool, c.state]), [['list_files', 'done'], ['write_file', 'done']]);
  assert.ok(sent.every(([w]) => w === 'w1'));
  for (const type of ['agent.created', 'task.created', 'approval.requested', 'approval.decided', 'step.tool']) assert.ok(sent.some(([, ty]) => ty === type), type);
  const latest = api.harnessEvents({ latest: 3 });
  assert.equal(latest.length, 3);
  assert.ok(latest[0].id > latest[1].id && latest[1].id > latest[2].id, 'newest first');
  assert.deepEqual(api.harnessEvents({ after: latest[1].id }).map(e => e.id), [latest[0].id]);
});

test('a stopped world opens stopped; Stop All and Resume reach the runner; closing frees the world', async t => {
  const root = tmp(t);
  const hub = new HarnessHub();
  t.after(() => hub.closeAll());
  const world = { id: 'w2', root, paused: true };
  const api = hub.actions(() => world);
  assert.equal(api.harnessState().runner.paused, true);
  const [agent] = api.harnessStarter({ kind: 'scripted' });
  const project = api.harnessProjectCreate({ name: 'Quiet' });
  const task = api.harnessTaskCreate({ projectId: project.id, agentId: agent.id, title: 'Wait', goal: 'Wait for resume.' });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(api.harnessTask(task.id).task.status, 'queued', 'nothing runs while dispatch is stopped');
  hub.resume('w2');
  await until(() => api.harnessState().approvals.length, 'runs after resume');
  hub.stopAll();
  assert.equal(api.harnessState().runner.paused, true);
  assert.deepEqual(api.harnessCancel(task.id), [task.id]);
  assert.equal(api.harnessTask(task.id).task.status, 'cancelled');
  assert.ok(fs.existsSync(path.join(root, 'harness', 'harness.lock')));
  hub.close('w2');
  assert.equal(fs.existsSync(path.join(root, 'harness', 'harness.lock')), false, 'closing releases the lock');
  world.paused = false;
  assert.equal(api.harnessState().agents.length, 3, 'reopens from disk');
});

// The action is the main process's own text, run over real worlds, with stand-ins for the rest of the window.
function archiver(worlds, hub, tellPresence = () => {}) {
  const main = fs.readFileSync(path.join(__dirname, '../src/desktop/main.js'), 'utf8'), from = main.indexOf('  worldsArchive:');
  const source = main.slice(from + '  worldsArchive:'.length, main.indexOf('\n  },\n', from) + 4);
  assert.ok(from > 0 && source.startsWith('(id)=>{'));
  const quiet = { abort() {}, stop() {}, clear() {}, forget() {} };
  return Function('worlds', 'hub', 'modules', 'chatAbort', 'localAi', 'sealedReceipts', 'scout', 'seal', 'station', 'stationWorld', 'tellPresence', 'return (' + source + ')')(
    worlds, hub, new Map(), quiet, quiet, quiet, quiet, quiet, quiet, (id) => id, tellPresence);
}

test('archiving a world ends every access other programs had to it, and only then', t => {
  const worlds = new Multiverse(tmp(t)), hub = new HarnessHub(), archive = archiver(worlds, hub);
  t.after(() => { hub.closeAll(); worlds.close(); });
  const open = (id) => hub.open(id, worlds.get(id).root, {}).harness, make = (h, name) => h.comms.create({ name, capabilities: ['projects.read', 'propose'], allProjects: true });
  const archived = (id) => worlds.list().worlds.find((w) => w.id === id).archived;
  const kept = make(open('default'), 'Stays'), { id } = worlds.create('East Atrium'), h = open(id);
  h.createProject({ name: 'Private plan' });
  const a = make(h, 'Desk helper'), b = make(h, 'Other helper');
  // The connection of a server that is open beside the window.
  const server = new Harness(h.folder, { attach: true });
  t.after(() => server.close());
  assert.match(server.comms.call(a.grant.id, 'propose_memory', { title: 'Late', text: 'x' }).text, /^Waiting for the owner/);
  // A world that is not archived keeps them.
  assert.throws(() => archive('default'), /The original world cannot be archived/);
  assert.equal(open('default').comms.authenticate(kept.secret), kept.grant.id);
  assert.match(server.comms.call(a.grant.id, 'list_projects', {}).text, /Private plan/);

  assert.equal(archive(id).worlds.find((w) => w.id === id).archived, true);
  assert.throws(() => server.comms.call(a.grant.id, 'list_projects', {}), { code: 'refused' });
  assert.deepEqual([a, b].map((x) => server.comms.authenticate(x.secret)), [null, null]);
  assert.deepEqual(server.all('SELECT status FROM mcp_requests').map((r) => r.status), ['void']);
  assert.equal(open('default').comms.authenticate(kept.secret), kept.grant.id);
  assert.equal(archive(id).worlds.find((w) => w.id === id).archived, true, 'once more changes nothing');
  worlds.restore(id);
  assert.deepEqual(open(id).comms.grants().map((g) => g.status), ['revoked', 'revoked']);

  // A world that never had a crew gets none by this, and what could not be ended is said.
  const bare = worlds.create('Bare').id, bareRoot = worlds.get(bare).root;
  archive(bare);
  assert.equal(fs.existsSync(path.join(bareRoot, 'harness')), false);
  const broken = worlds.create('Broken').id, folder = path.join(worlds.get(broken).root, 'harness');
  fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'harness.db'), 'not a database, and longer than nothing');
  assert.throws(() => archive(broken), /^Error: The world is archived, but other programs may still have access to it\. Restore it and revoke them in the Communications Center\. \(/);
  assert.equal(archived(broken), true);
});

// Archiving again does nothing, so an access that outlived a stop half way would stay open for good.
test('a stop at any moment of archiving leaves no archived world with an open access', t => {
  const worlds = new Multiverse(tmp(t)), hub = new HarnessHub(), { id } = worlds.create('East Atrium'), root = worlds.get(id).root;
  t.after(() => { hub.closeAll(); worlds.close(); });
  const { harness } = hub.open(id, root, {}), { secret } = harness.comms.create({ name: 'Desk helper', capabilities: ['projects.read'], allProjects: true });
  const server = new Harness(harness.folder, { attach: true }), seen = [];
  t.after(() => server.close());
  const look = (when) => seen.push([when, worlds.list().worlds.find((w) => w.id === id).archived, server.comms.authenticate(secret)]);
  const watched = { list: () => worlds.list(), get: (x) => worlds.get(x), archive: (x) => { look('before'); const next = worlds.archive(x); look('after'); return next; } };
  assert.throws(() => archiver(watched, hub, () => { throw Error('stopped here'); })(id), /stopped here/);
  assert.deepEqual(seen, [['before', false, null], ['after', true, null]]);
});

test('the newest events the window lists are not pushed out by the calls of an outside client, and what follows a cursor is complete', t => {
  const root = tmp(t), hub = new HarnessHub(), api = hub.actions(() => ({ id: 'w3', root, paused: true }));
  t.after(() => hub.closeAll());
  api.harnessProjectCreate({ name: 'Atlas' });
  const { harness } = hub.worlds.get('w3');
  const { id } = harness.comms.create({ name: 'Desk', capabilities: ['projects.read'], allProjects: true }).grant, at = Date.now();
  // One event an hour is kept for each way the calls of an access end, so a working day makes a list full of them.
  for (let i = 0; i < 12; i++) { harness.now = () => at + i * 3660000; harness.comms.call(id, 'list_projects', {}); }
  const all = harness.events.list({ after: 0, limit: 1000 }), calls = all.filter(e => e.type === 'mcp.call').length;
  assert.equal(calls, 12);
  const latest = api.harnessEvents({ latest: 12 });
  assert.equal(latest.filter(e => e.type === 'mcp.call').length, 0);
  assert.ok(latest.some(e => e.type === 'project.created' && e.data.name === 'Atlas'), 'the owner’s own work is still in the list');
  assert.deepEqual(api.harnessEvents({ after: 0, limit: 1000 }).map(e => e.id), all.map(e => e.id));
});

test('the connections say whether this window listens for outside calls, and on which port', async t => {
  const root = tmp(t), hub = new HarnessHub(), api = hub.actions(() => ({ id: 'w4', root, paused: false }));
  t.after(() => hub.closeAll());
  const hooks = () => api.harnessConnections().items.find(x => x.id === 'hooks').now;
  const before = hooks();
  await hub.listenHooks('w4', root, {});
  const { port } = hub.hooksView('w4');
  assert.ok(port > 0);
  assert.notEqual(hooks(), before); assert.ok(hooks().includes(String(port)), hooks());
  await hub.unlistenHooks('w4');
  assert.equal(hooks(), before);
});

test('a world that is closed is not looked into any more, and what a client does there is told to nobody', t => {
  const root = tmp(t), sent = [], timers = new Map(), { setInterval: start, clearInterval: stop } = globalThis;
  t.mock.method(globalThis, 'setInterval', (fn, ms, ...args) => { const x = start(fn, ms, ...args); timers.set(x, [fn, ms]); return x; });
  t.mock.method(globalThis, 'clearInterval', x => { timers.delete(x); stop(x); });
  const hub = new HarnessHub({ send: (id, e) => sent.push(e.type) });
  t.after(() => hub.closeAll());
  const { harness, tail } = hub.open('w5', root, { paused: true }), { id } = harness.comms.create({ name: 'Desk', capabilities: ['projects.read'], allProjects: true }).grant;
  const other = new Harness(harness.folder, { attach: true });
  t.after(() => other.close());
  other.comms.call(id, 'list_projects', {}); tail.look();
  assert.equal(sent.at(-1), 'mcp.call');
  const looks = [...timers].filter(([, [fn]]) => fn === tail.look), before = sent.length;
  assert.equal(looks.length, 1);
  hub.close('w5');
  assert.equal(timers.has(looks[0][0]), false, 'the look into the record has stopped');
  other.comms.revoke(id); looks[0][1][0]();
  assert.equal(sent.length, before);
});
